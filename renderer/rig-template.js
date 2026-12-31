// Lighting templates: the lighting half of a show (patch, stage layout, looks, live page),
// saved on its own so it can be loaded into other shows. No audio cues or timelines.

import { channelRanges, fixtureChannels, universeOf } from './engine.js';
import { tidyGroups } from './light-groups.js';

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
    ...(s.lightGroups?.length ? { lightGroups: copy(s.lightGroups) } : {}),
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
// `parts` says which parts to load ({ lights: true, scenes: true... }, see templateParts); without it, all of them.
// A part left out stays as it is in the show. The rig (patch, light groups and stage) is replaced by the template's. Scenes,
// chases and effects are merged: the template's replace ones with the same id and are added to the rest, so
// cues already using this template's looks keep working. The live page is replaced when the template has
// buttons. Audio cues, timelines and MIDI mapping are never touched.
export function applyTemplate(show, tpl, parts = null) {
  const t = copy(tpl);
  const out = copy(show);
  const take = (id) => !parts || !!parts[id];
  if (take('lights')) {
    out.fixtures = t.fixtures || []; out.stage = { ...(t.stage || {}) };
    // Light groups come with the lights. The show's own stay only if they still have lights: the same rig loaded again.
    const groups = (s) => (Array.isArray(s.lightGroups) ? s.lightGroups : []);
    out.lightGroups = mergeById(groups(out), groups(t));
    tidyGroups(out);
  }
  for (const k of ['scenes', 'chases', 'effects']) if (take(k)) out[k] = mergeById(out[k], t[k]);
  if (take('live') && (t.live?.buttons || []).length) out.live = { ...(out.live || {}), ...t.live };
  out.settings = { ...(out.settings || {}) };
  const ts = t.settings || {};
  if (hasOutput(t)) {
    if (take('output')) {
      out.settings.output = { ...(out.settings.output || {}), ...ts.output };
      out.settings.moreOutputs = ts.moreOutputs || []; // universe 2 and up belong to the rig too
    }
    // The lights of one with the outputs of the other: every light's universe still has a place, with no output yet.
    if (take('output') !== take('lights')) {
      const more = [...(out.settings.moreOutputs || [])], need = Math.max(1, ...(out.fixtures || []).map(universeOf));
      while (more.length < need - 1) more.push({ type: 'none' });
      out.settings.moreOutputs = more;
    }
  } else if (ts.moreOutputs && take('lights')) {
    // Saved with no DMX output: the show keeps its own, plus any universes only the template's lights use.
    const own = out.settings.moreOutputs || [];
    out.settings.moreOutputs = [...own, ...ts.moreOutputs.slice(own.length)];
  }
  if (ts.house && take('house')) out.settings.house = { ...(out.settings.house || {}), ...ts.house };
  if (ts.defaultFade !== undefined && take('fade')) out.settings.defaultFade = ts.defaultFade;
  const n = (id, list) => (take(id) ? (list || []).length : 0);
  return {
    show: out,
    counts: { fixtures: n('lights', t.fixtures), scenes: n('scenes', t.scenes), chases: n('chases', t.chases), effects: n('effects', t.effects), buttons: n('live', t.live?.buttons) },
  };
}

const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
const anded = (list) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : list[0] || '');

// The parts this template holds, to choose from when loading it into `show`:
// [{ id, title, text (what loading it does), on (ticked to begin with) }]
export function templateParts(show, tpl) {
  const ts = tpl.settings || {}, mine = (show.fixtures || []).length, buttons = (tpl.live?.buttons || []).length;
  const added = (k, title) => {
    const has = new Set((show[k] || []).map((x) => x.id)), all = (tpl[k] || []).length, same = (tpl[k] || []).filter((x) => has.has(x.id)).length;
    return all && { id: k, title: `${title} (${all})`, on: true, text: !same ? "Added to this show's."
      : same === all ? "This show already has them all. The template's copies replace those." : `${all - same} added to this show's. The other ${same} replace the copies this show already has.` };
  };
  return [
    ((tpl.fixtures || []).length || (tpl.stage?.trusses || []).length) && { id: 'lights', title: `Lights, ${tpl.lightGroups?.length ? 'light groups, ' : ''}DMX addresses and stage layout (${plural((tpl.fixtures || []).length, 'light')})`, on: true,
      text: `${mine ? `Replaces this show's ${plural(mine, 'light')} and stage layout.` : "Replaces this show's stage layout."} The lights that are on now go dark until a cue or a Live button sets them.` },
    added('scenes', 'Scenes'), added('chases', 'Chases'), added('effects', 'Effects'),
    buttons && { id: 'live', title: `Live page (${plural(buttons, 'button')})`, on: true, text: "Replaces this show's Live buttons and Live page settings." },
    ts.house && { id: 'house', title: 'House lights settings', on: true, text: "Replaces this show's." },
    ts.defaultFade !== undefined && { id: 'fade', title: `New look fade (${Number(ts.defaultFade) || 0} s)`, on: true, text: "Replaces this show's." },
    // The interface belongs to the place, not the show: one that is already set up stays unless it's asked for.
    hasOutput(tpl) && { id: 'output', title: 'DMX output', on: !hasOutput(show), text: hasOutput(show) ? "This show already has a DMX output. Tick this to replace it with the template's." : 'This show has no DMX output set up yet.' },
  ].filter(Boolean);
}

// Which lights, and which looks, something needs.
const lightsOf = {
  scenes: (x) => Object.keys(x.values || {}),
  chases: (x) => (x.lights || []).map((l) => l.fx),
  effects: (x) => x.fixtures || [],
};
const refKind = (ref) => (ref.startsWith('chase:') ? ['chases', ref.slice(6)] : ref.startsWith('fx:') ? ['effects', ref.slice(3)] : ['scenes', ref]);
const ids = (list) => new Set((list || []).map((x) => x.id));
const modesOf = (fixtures) => new Set((fixtures || []).flatMap((fx) => fixtureChannels(fx).flatMap((_, i) => (channelRanges(fx, i) || []).map((r) => String(r[2] || '').trim().toLowerCase()))));

// What won't work after loading only these parts, because it needs something that isn't coming (or is being
// replaced). Things that were already missing in the show, or in the template itself, aren't mentioned.
export function templateNotes(show, tpl, parts) {
  const out = applyTemplate(show, tpl, parts).show, notes = [];
  const ONE = { scenes: 'scene', chases: 'chase', effects: 'effect' }, TITLE = { scenes: 'Scenes', chases: 'Chases', effects: 'Effects' };
  const now = ids(out.fixtures), lost = (home, list) => { const had = ids(home.fixtures); return list.some((id) => had.has(id) && !now.has(id)); };
  const incoming = [], kept = [];
  for (const k of Object.keys(ONE)) {
    const from = parts[k] ? ids(tpl[k]) : new Set();
    let a = 0, b = 0;
    for (const x of out[k] || []) if (from.has(x.id) ? lost(tpl, lightsOf[k](x)) : lost(show, lightsOf[k](x))) { if (from.has(x.id)) a++; else b++; }
    if (a) incoming.push(plural(a, ONE[k])); if (b) kept.push(plural(b, ONE[k]));
  }
  if (incoming.length) notes.push(`${anded(incoming)} from the template ${incoming.length === 1 && incoming[0].startsWith('1 ') ? 'uses' : 'use'} lights this show doesn't have, and can't light them. Tick Lights to bring them in.`);
  if (kept.length) notes.push(`${anded(kept)} of this show's ${kept.length === 1 && kept[0].startsWith('1 ') ? 'uses' : 'use'} lights that are being replaced, and can't light them any more.`);
  const songs = (show.cues || []).filter((c) => lost(show, (c.lightAuto || []).filter((l) => String(l.target).startsWith('fx:')).map((l) => l.target.slice(3)))).length;
  if (songs) notes.push(`${plural(songs, 'cue')} ${songs === 1 ? 'has' : 'have'} automation for lights that are being replaced. It will do nothing.`);
  // Looks that were left behind
  const gone = (refs) => refs.filter((r) => r && typeof r === 'string').map(refKind).filter(([k, id]) => ids(tpl[k]).has(id) && !ids(out[k]).has(id)).map(([k]) => k);
  const tick = (kinds) => `Tick ${anded([...new Set(kinds)].map((k) => TITLE[k]))} to bring them in.`;
  if (parts.chases) {
    const short = (tpl.chases || []).map((c) => gone(c.steps || [])).filter((g) => g.length);
    if (short.length) notes.push(`${plural(short.length, 'chase')} from the template ${short.length === 1 ? 'steps' : 'step'} through scenes this show doesn't have, and will skip them. ${tick(['scenes'])}`);
  }
  if (parts.live) {
    const dead = (tpl.live?.buttons || []).map((b) => gone([b.ref])).filter((g) => g.length);
    if (dead.length) notes.push(`${plural(dead.length, 'Live button')} from the template will do nothing, because what ${dead.length === 1 ? 'it plays isn' : 'they play isn'}'t in this show. ${tick(dead.flat())}`);
  }
  // Live buttons for a light's own mode ("Strobe slow to fast") need a light that has it
  const home = parts.live ? tpl : show, had = modesOf(home.fixtures), have = modesOf(out.fixtures);
  const modes = (out.live?.buttons || []).filter((b) => { const m = String(b.ref || ''); if (!m.startsWith('mode:')) return false; const k = m.slice(5).trim().toLowerCase(); return had.has(k) && !have.has(k); }).length;
  if (modes) notes.push(`${plural(modes, 'Live button')} for a light's own mode will do nothing, because no light in the show will have that mode.`);
  if (parts.house && tpl.settings?.house?.mode === 'scene' && gone([tpl.settings.house.sceneId]).length) notes.push(`House lights use a scene this show doesn't have, so every light will come on warm white instead. ${tick(['scenes'])}`);
  if (hasOutput(tpl) && !!parts.lights !== !!parts.output) {
    const outs = [out.settings.output, ...(out.settings.moreOutputs || [])];
    const dark = [...new Set((out.fixtures || []).map(universeOf))].filter((u) => !outs[u - 1]?.type || outs[u - 1].type === 'none').sort((a, b) => a - b);
    if (dark.length) notes.push(`Lights on universe ${anded(dark.map(String))} will have no DMX output. Set one in Settings → DMX output.`);
  }
  return notes;
}

// What was loaded, for the message afterwards.
export function describeLoaded(counts, parts) {
  const some = Object.values(counts).some(Boolean);
  return anded([some && describeTemplate(counts), parts.house && 'House lights settings', parts.fade && 'New look fade', parts.output && 'DMX output'].filter(Boolean));
}

// "12 fixtures, 8 scenes, 2 chases" for messages.
export function describeTemplate(c) {
  const n = (k, one) => (c[k] ? `${c[k]} ${one}${c[k] === 1 ? '' : 's'}` : '');
  return [n('fixtures', 'fixture'), n('scenes', 'scene'), n('chases', 'chase'), n('effects', 'effect'), n('buttons', 'live button')].filter(Boolean).join(', ') || 'no fixtures';
}
