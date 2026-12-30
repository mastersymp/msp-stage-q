// Lighting templates: the lighting half of a show (patch, stage layout, looks, live page),
// saved on its own so it can be loaded into other shows. No audio cues or timelines.

export const TEMPLATE_FORMAT = 'stageq-lighting';
export const TEMPLATE_EXT = 'stageqlx';

const copy = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

// Does this show already have any lighting a template would replace?
export function hasLighting(show) {
  return !!(show && ((show.fixtures || []).length || (show.scenes || []).length || (show.chases || []).length
    || (show.effects || []).length || (show.live?.buttons || []).length || (show.stage?.trusses || []).length));
}

// The template made from a show.
export function makeTemplate(show, { name = '', appVersion = '' } = {}) {
  const s = show || {};
  const settings = s.settings || {};
  return {
    format: TEMPLATE_FORMAT, version: 1,
    name: String(name || ''),
    app: appVersion ? `MSP StageQ ${appVersion}` : 'MSP StageQ',
    savedAt: new Date().toISOString(),
    fixtures: copy(s.fixtures || []),
    stage: copy(s.stage || {}),
    scenes: copy(s.scenes || []),
    chases: copy(s.chases || []),
    effects: copy(s.effects || []),
    live: copy(s.live || {}),
    settings: {
      ...(settings.output ? { output: copy(settings.output), moreOutputs: copy(settings.moreOutputs || []) } : {}),
      ...(settings.house ? { house: copy(settings.house) } : {}),
      ...(settings.defaultFade !== undefined ? { defaultFade: settings.defaultFade } : {}),
    },
  };
}

// Does the template say where its DMX goes?
export function hasOutput(tpl) {
  const s = (tpl && tpl.settings) || {};
  return [s.output, ...(s.moreOutputs || [])].some((o) => o && o.type && o.type !== 'none');
}

// Is this parsed file a lighting template? Returns an error message, or '' when it is fine.
export function checkTemplate(data) {
  if (!data || typeof data !== 'object') return 'This file is not a lighting template.';
  if (Array.isArray(data.items) && data.stage && data.venue) return 'This is a StageM plot file. In StageM, use Export → StageQ file… and open that one here.';
  if (data.format === 'msp-show') return 'This is a show file, not a lighting template. Open it with File → Open Show.';
  if (data.format !== TEMPLATE_FORMAT) return 'This file is not a MSP StageQ lighting template.';
  if (!Array.isArray(data.fixtures)) return 'This lighting template is damaged (no fixture list).';
  return '';
}

// Put list b's items into list a by id: same id is replaced in place, new ones go on the end.
function mergeById(a, b) {
  const out = (a || []).map((x) => x);
  const at = new Map(out.map((x, i) => [x && x.id, i]));
  for (const item of b || []) {
    if (item && at.has(item.id)) out[at.get(item.id)] = item;
    else { at.set(item && item.id, out.length); out.push(item); }
  }
  return out;
}

// Load a template into a show (returns a new show; the one passed in is left alone).
// The rig (patch + stage) is replaced by the template's. Scenes, chases and effects are
// merged: the template's replace ones with the same id and are added to the rest, so cues
// already using this template's looks keep working. The live page is replaced when the
// template has buttons. Audio cues, timelines and MIDI mapping are never touched.
export function applyTemplate(show, tpl) {
  const t = copy(tpl);
  const out = copy(show);
  out.fixtures = t.fixtures || [];
  out.stage = { ...(t.stage || {}) };
  out.scenes = mergeById(out.scenes, t.scenes);
  out.chases = mergeById(out.chases, t.chases);
  out.effects = mergeById(out.effects, t.effects);
  if ((t.live?.buttons || []).length) out.live = { ...(out.live || {}), ...t.live };
  out.settings = { ...(out.settings || {}) };
  const ts = t.settings || {};
  if (hasOutput(t)) {
    out.settings.output = { ...(out.settings.output || {}), ...ts.output };
    out.settings.moreOutputs = ts.moreOutputs || []; // universe 2 and up belong to the rig too
  } else if (ts.moreOutputs) {
    // Saved with no DMX output: the show keeps its own, plus any universes only the template's lights use.
    const own = out.settings.moreOutputs || [];
    out.settings.moreOutputs = [...own, ...ts.moreOutputs.slice(own.length)];
  }
  if (ts.house) out.settings.house = { ...(out.settings.house || {}), ...ts.house };
  if (ts.defaultFade !== undefined) out.settings.defaultFade = ts.defaultFade;
  return {
    show: out,
    counts: { fixtures: out.fixtures.length, scenes: (t.scenes || []).length, chases: (t.chases || []).length, effects: (t.effects || []).length, buttons: (t.live?.buttons || []).length },
  };
}

// What else of the show applyTemplate replaces with this template's, besides the fixtures and stage:
// "Live page (…), DMX output and House lights settings", or '' when nothing. Keep in step with applyTemplate.
export function alsoReplaced(tpl) {
  const ts = tpl.settings || {};
  const list = [
    (tpl.live?.buttons || []).length && 'Live page (its Live buttons and Live page settings)',
    hasOutput(tpl) && 'DMX output',
    ts.house && 'House lights settings',
    ts.defaultFade !== undefined && 'New look fade',
  ].filter(Boolean);
  return list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : list[0] || '';
}

// "12 fixtures, 8 scenes, 2 chases" for messages.
export function describeTemplate(c) {
  const n = (k, one) => (c[k] ? `${c[k]} ${one}${c[k] === 1 ? '' : 's'}` : '');
  return [n('fixtures', 'fixture'), n('scenes', 'scene'), n('chases', 'chase'), n('effects', 'effect'), n('buttons', 'live button')].filter(Boolean).join(', ') || 'no fixtures';
}
