import { tidyShow } from './show-data.js';
import {
  PROFILES, fixtureChannels, fixtureFootprint, timelineLook, fadeLook, targetFor, finalizeFrame,
  patchConflicts, nextFreeAddress, formatTime, parseTime, uid, applyTarget, fixtureTypeName,
  channelRanges, rangeAt, rangeValue, masterChannels, litInBlackout, outputChannels,
  MAX_UNIVERSES, universeOf, dmxIndex, resizeLevels, channelsUsed, nextFreeSlot, planAddresses,
} from './engine.js';
import { AudioEngine } from './audio.js';
import { loopCount, loopLabel } from './loop.js';
import { Timeline, hexA, textOn, isLayer } from './timeline.js';
import { SILENT, addPoint, addDip, applyLightAuto, autoParams, autoTargets, hasLightAuto, laneFixtures, laneName, valueAt, volAutoGain } from './automation.js';
import { EFFECT_TYPES, chaseAt, newEffect, applyChase, applyEffect, applyTimelineLayers, blockFades, tapTempo, beatSeconds, speedOf, SPEED_MIN, SPEED_MAX } from './fx.js';
import { CHASE_PRESETS, EFFECT_PRESETS, SCENE_PRESETS, buildChasePreset, buildEffectPreset, buildScenePreset } from './presets.js';
import { CHANGES, canChase, chaseParams, isLightChase, lightsFor, newLightChase, patternsFor, refill, relayoutChases, sectionCount, setChange, setLights, splitByDefault, swapColour, usesColour, wholeOrSections } from './chase-lights.js';
import { PATHS } from './beam-layout.js';
import { layoutControls, readLayout } from './layout-picker.js';
import { layoutButtons, firstFree, fits, clusterOf, rowsUsed, touchGroupOf, assignTouchGroups } from './livegrid.js';
import { LTC_RATES, parseTimecode, tcAtPosition, formatTc, LtcReader, tcToSeconds, rateInfo, renderLtc } from './ltc.js';
import { parseMidi, midiKey, describeMidiKey, mscForUs } from './midi.js';
import { importFixtureFile } from './fixture-import.js';
import { StageView, SHAPES, DEFAULT_STAGE, defaultPlacement, STAGE_GRID, stageAnimates } from './stage.js';
import { guessType } from './looks.js';
import { Stage3D } from './stage3d.js';
import { TRUSS_TYPES, newTruss, goalpost } from './truss.js';
import { isMover, panTiltChannels, panTiltValues, readPanTilt, aimAt, panTiltDegrees, panRange, tiltRange, stageSize, mountOf, depthOf, onFloor } from './aim.js';
import { ACTIONS, WORKS_WHILE_TYPING, mergeKeymap, defaultKeymap, comboFromEvent, findAction, formatCombo } from './keymap.js';
import { HELP_SECTIONS } from './help.js';
import { PanelResizer } from './resize.js';
import { wireValueEditing, editNumber } from './valueedit.js';
import { bestSource, copyLooks } from './copy-looks.js';
import { NAME_GROUPS, followNames, isPlainName, menuName, namedAs, nameNote } from './channel-names.js';
import { HINTS, nextFrom, rangeWords, rangesOf, rowProblem, rowsOf } from './range-words.js';
import { MAX_FILE, profileFile, profileFileName, readProfileFile } from './profile-file.js';
import { copyDraft, draftFrom, draftOf, draftProblem, dropChannel, findMine, isLight, modeName, guessedType, newDraft, removeMine, saveDraft, sectionBlock, setSections, useModeType } from './my-lights.js';
import { makeSortable, moveItem } from './dragsort.js';
import { sameItem, newLookName, withDraft } from './look-draft.js';
import { MAX_NAME, clickGroup, groupOn, groupOnly, groupsToJoin, joinGroups, nameProblem, suggestName, tidyGroups } from './light-groups.js';
import { detectBpm, bpmFromEnvelope, ENVELOPE_FPS } from './bpm.js';
import { buildRemoteState } from './remote-state.js';
import { scanQr, canScanQr, parseRemoteQr } from './qrscan.js';
import { isPlot, applyPlot, overlapMoves, describeLights, describePlot } from './stage-plot.js';
import { modelsToPick, libraryLight, briefing, contentsOf } from './light-models.js';
import { tidySet, describeSet, colour } from './stage-set.js';
import { makeTemplate, applyTemplate, checkTemplate, hasLighting, describeTemplate, describeLoaded, hasOutput, templateNotes, templateParts } from './rig-template.js';
import { StartScreen } from './start.js';
import { colourChannels, colourFaders, setColour, readColour, extraChannels, linkedChannels, hsToRgb, rgbToHs, pointToHs, hsToPoint, toHex, fromHex } from './colorwheel.js';
import { carve, covers, layerParts, liveSections, pickOf, sectionHas, sectionList, takeParts } from './live-parts.js';
import { PERFORM_ACTIONS, PERFORM_BLOCKED_MENU, PERFORM_TABS, PerformPanel, wireHold } from './perform.js';
let resizer = null;

const IS_MAC = /Mac/i.test(navigator.platform || navigator.userAgent);
// StageQ GO: the same app as a home-screen web app, without lighting (see web-platform.js).
const IS_WEB = !!(window.msp && window.msp.web);
const IS_STORE = !!(window.msp && window.msp.store); // Microsoft Store version: the Store does the updates
if (IS_STORE) document.documentElement.classList.add('store');

// ---------------------------------------------------------------- per-computer preferences

const DEFAULT_PREFS = { goGuardMs: 400, confirmQuit: true, followPlayhead: true, splash: true, dmxRate: 40, autoConnect: true, seenHelp: false, inspectorPos: 'swap', showStage: true, panicLights: true, checkUpdates: true, betaUpdates: false, backupMinutes: 3, midiIn: '', ltcInEnabled: false, ltcInDevice: '', ltcInCh: 1, ltcFreewheel: 1, remoteOn: false, remotePort: 8640, remotePin: '', startScreen: true };
let prefs = { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem('msp-prefs') || '{}') };
// Before 1.4.1 StageQ GO turned the splash off and saved that with any other setting, so
// turn it back on once; after that, Settings → "Show the splash screen" is theirs to change.
if (IS_WEB && !prefs.splashOnGo) { prefs.splash = true; prefs.splashOnGo = true; localStorage.setItem('msp-prefs', JSON.stringify(prefs)); }
if (IS_WEB) { prefs.showStage = false; prefs.panicLights = false; prefs.ltcInEnabled = false; } // no lighting on a tablet
// 1.4.3: "swap with the waveform" became the one standard layout; the others are legacy options
// in Settings → Appearance. Move everyone to it once.
if (!prefs.inspectorSwapStd) { prefs.inspectorPos = 'swap'; prefs.inspectorSwapStd = true; localStorage.setItem('msp-prefs', JSON.stringify(prefs)); }
function savePrefs() { localStorage.setItem('msp-prefs', JSON.stringify(prefs)); }
let keymap = mergeKeymap(JSON.parse(localStorage.getItem('msp-keymap') || 'null'));
function saveKeymap() { localStorage.setItem('msp-keymap', JSON.stringify(keymap)); }

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
// Change an element's text only when it differs: writing the same text still makes the
// window repaint, and the frame loop below runs 60 times a second.
const setText = (el, t) => { if (el && el.textContent !== t) el.textContent = t; };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const basename = (p) => String(p || '').split(/[\\/]/).pop();
const dirname = (p) => String(p || '').replace(/[\\/][^\\/]*$/, '');
const stripExt = (n) => n.replace(/\.[^.]+$/, '');
const SCENE_COLORS = ['#e74c3c', '#3498db', '#2ecc71', '#f1c40f', '#9b59b6', '#e67e22', '#1abc9c', '#ecf0f1', '#e84393', '#00cec9'];

// ---------------------------------------------------------------- state

const NEW_OUTPUT = { type: 'none', serialPath: '', host: '255.255.255.255', universe: 0 };

function newShow() {
  return {
    format: 'msp-show', version: 1,
    cues: [],
    fixtures: [],
    scenes: [],
    chases: [],
    effects: [],
    live: { bpm: 120, columns: 6, buttons: [], touchExclusive: true, backFade: 2 },
    settings: {
      output: { ...NEW_OUTPUT }, // universe 1
      moreOutputs: [], // universe 2, 3...: the same settings for each
      audio: { deviceId: '', musicCh: 1, ltcCh: 0, ltcLevelDb: -10, ltcRate: '30' },
      defaultFade: 1,
      stopFade: 2,
      house: { mode: 'white', sceneId: '', level: 70, fade: 1 },
      midi: { map: {}, mscDevice: 127 },
      chase: { mode: 'lights' },
    },
    stage: { ...DEFAULT_STAGE },
  };
}

const S = {
  show: newShow(),
  filePath: null,
  dirty: false,
  selectedCueId: null,
  selectedEventId: null,
  selectedSceneId: null,
  sceneLive: false,
  draft: null, // { kind, item }: the selected look, chase or effect with changes that aren't saved into it yet (look-draft.js)
  selectedFixtures: new Set(),
  fxFocus: false, // Scenes shows only the ticked lights' cards (after clicking one on the preview)
  runs: new Map(), // cueId -> run
  lightSource: { type: 'static' },
  look: new Float32Array(512),
  lastFrame: new Uint8Array(512),
  master: 1,
  blackout: false,
  cursor: new Map(), // cueId -> cursor time
  record: false,
  preview: false,
  focus: 'cues', // 'cues' | 'timeline'
  undo: [],
  redo: [],
  missing: new Set(),
  loadingCues: new Set(),
  dmxStatus: null,
  sceneCache: new Map(),
  looksMode: 'scenes', // Scenes & FX tab: 'scenes' | 'chases' | 'effects'
  selectedChaseId: null,
  selectedEffectId: null,
  editorStart: performance.now() / 1000, // time base for previewing a chase/effect in its editor
  layers: new Map(), // live button id -> { start, fade, releasedAt, relAmount }
  liveMaster: 1,
  liveEdit: false,
  selectedButtonId: null,
  taps: [],
  beatAnchor: performance.now() / 1000,
  tlSnap: false,
  tlGrid: '0.5',
  performing: false, // Perform mode: the show can be run but not edited (see perform.js)
  autoLane: null, // Automation tab: the lighting line being edited, or 'volume'
};

let audio;
let timeline;
let stageView;
let miniStage;
let liveStage;
let fxStage;
let stageSelected = null;
let stageDual, miniDual, liveDual, fxDual; // 2D / 3D pairs

// ---------------------------------------------------------------- helpers

// Where each DMX universe goes: [universe 1, universe 2, ...]. There are as many universes as outputs.
const outputs = () => [S.show.settings.output, ...(S.show.settings.moreOutputs || [])];
// A fixture's address, with its universe when the show has more than one: "2 / 45".
const addrText = (fx) => (universeCount() > 1 ? `${universeOf(fx)} / ${fx.address}` : `${fx.address}`);
const universeCount = () => 1 + (S.show.settings.moreOutputs || []).length;
const anyOutput = () => outputs().some((o) => o.type && o.type !== 'none');
const cues = () => S.show.cues;
const cueById = (id) => cues().find((c) => c.id === id);
const cueIndex = (id) => cues().findIndex((c) => c.id === id);
const scenesById = () => new Map(S.show.scenes.map((s) => [s.id, s]));
const selectedCue = () => cueById(S.selectedCueId);
// A song that runs lights: looks, chases or effects on its timeline, or lighting automation.
const hasLights = (c) => !!c && (isTimed(c) || (c.type === 'audio' && ((c.events || []).length > 0 || hasLightAuto(c))));
// A lighting cue with a length plays along its own timeline, like a song without sound. Without
// one it's a plain fade to its look.
const isTimed = (c) => !!c && c.type === 'light' && Number(c.length) > 0;
const hasTimeline = (c) => !!c && (c.type === 'audio' || isTimed(c));
// What's on a cue's timeline. A lighting cue's own look comes first, at 0:00 (`fixed`: it's set in Cue info).
const cueEvents = (c) => (isTimed(c) ? [{ id: '__own', time: 0, sceneId: c.sceneId, fade: Number(c.fade) || 0, fixed: true }, ...(c.events || [])] : c.events || []);

const chasesById = () => new Map((S.show.chases || []).map((c) => [c.id, c]));
const effectsById = () => new Map((S.show.effects || []).map((c) => [c.id, c]));
// The master BPM: a playing song's tempo (when "Songs set BPM" is on and the song has one),
// else the live input's tempo (when listening), else the tapped / typed BPM.
const liveBpm = () => {
  const L = S.show.live || {};
  if (L.songBpm) { const c = songTempoCue(); if (c) return Number(c.bpm); }
  if (L.inputBpm && bpmIn.bpm) return bpmIn.bpm;
  return Number(L.bpm) || 120;
};
// The song whose tempo leads: the one driving the lights, else the newest one playing (not paused).
function songTempoCue() {
  const src = S.lightSource;
  if (src && src.type === 'timeline') { const c = cueById(src.cueId); const r = S.runs.get(src.cueId); if (c && Number(c.bpm) > 0 && r && !r.paused) return c; }
  const runs = [...S.runs.values()].filter((r) => !r.paused && !r.stopping);
  for (let i = runs.length - 1; i >= 0; i--) { const c = cueById(runs[i].cueId); if (c && Number(c.bpm) > 0) return c; }
  return null;
}
// What the master BPM is coming from right now (shown on the Live page).
function bpmSource() {
  const L = S.show.live || {};
  if (L.songBpm) { const c = songTempoCue(); if (c) return `song: ${c.name}`; }
  if (L.inputBpm && bpmIn.bpm) return 'live input';
  return 'tap';
}
const followAll = () => !!(S.show.live && S.show.live.followAll);

// A "ref" names anything that can light the stage: a scene id, '__blackout', 'chase:<id>' or 'fx:<id>'.
function refOfEvent(ev) {
  if (ev.kind === 'chase') return `chase:${ev.refId}`;
  if (ev.kind === 'effect') return `fx:${ev.refId}`;
  return ev.sceneId;
}
function refInfo(ref) {
  if (typeof ref === 'string' && ref.startsWith('chase:')) {
    const c = chasesById().get(ref.slice(6));
    return c ? { name: c.name, color: c.color, kind: 'chase' } : { name: '(missing chase)', color: '#666666', kind: 'chase' };
  }
  if (typeof ref === 'string' && ref.startsWith('fx:')) {
    const f = effectsById().get(ref.slice(3));
    return f ? { name: f.name, color: f.color, kind: 'effect' } : { name: '(missing effect)', color: '#666666', kind: 'effect' };
  }
  if (typeof ref === 'string' && ref.startsWith('mode:')) return { name: ref.slice(5), color: '#c08a00', kind: 'mode' };
  return { ...sceneInfo(ref), kind: 'scene' };
}
const eventInfo = (ev) => refInfo(refOfEvent(ev));

// <select> options for anything that can go on a timeline or a live button.
function refOptions(selected, { blackout = true, modes = false } = {}) {
  const sc = S.show.scenes.map((s, i) => `<option value="${s.id}" ${s.id === selected ? 'selected' : ''}>${i < 9 ? `${i + 1}. ` : ''}${esc(s.name)}</option>`);
  if (blackout) sc.push(`<option value="__blackout" ${selected === '__blackout' ? 'selected' : ''}>Blackout</option>`);
  const ch = (S.show.chases || []).map((c) => `<option value="chase:${c.id}" ${`chase:${c.id}` === selected ? 'selected' : ''}>${esc(c.name)}</option>`);
  const fx = (S.show.effects || []).map((c) => `<option value="fx:${c.id}" ${`fx:${c.id}` === selected ? 'selected' : ''}>${esc(c.name)}</option>`);
  return `<optgroup label="Scenes">${sc.join('')}</optgroup>`
    + (ch.length ? `<optgroup label="Chases">${ch.join('')}</optgroup>` : '')
    + (fx.length ? `<optgroup label="Effects">${fx.join('')}</optgroup>` : '')
    + (modes ? modeOptions(selected) : '');
}

// ---------------------------------------------------------------- fixture modes (Live buttons)
// A fixture's own built-in modes (strobe, sound mode, auto programs...) come from its channel value
// ranges (Patch → channel ranges, or the fixture profile). A Live button can fire one by name:
// "mode:Sound mode" sets that range on every fixture that has a range called that (or only on the
// fixtures picked on the Live page). b.modeLevel (0-1) picks where in the range, e.g. strobe speed.
const modeKey = (label) => String(label || '').trim().toLowerCase();
function fixtureModes(fixtures = S.show.fixtures) {
  const out = new Map(); // key -> { label, channel names, widest range }
  for (const fx of fixtures) {
    const names = fixtureChannels(fx);
    for (let i = 0; i < names.length; i++) {
      const rs = channelRanges(fx, i);
      if (!rs) continue;
      for (const [a, b, label] of rs) {
        const k = modeKey(label); if (!k) continue;
        const m = out.get(k) || { label: String(label).trim(), channels: new Set(), span: 0, count: 0 };
        m.channels.add(names[i]); m.span = Math.max(m.span, b - a); m.count += 1;
        out.set(k, m);
      }
    }
  }
  return out;
}
function modeOptions(selected) {
  const ms = [...fixtureModes().values()];
  if (!ms.length) return '';
  const sel = selected && selected.startsWith('mode:') ? modeKey(selected.slice(5)) : null;
  return `<optgroup label="Fixture modes">${ms.map((m) => `<option value="mode:${esc(m.label)}" ${modeKey(m.label) === sel ? 'selected' : ''}>${esc(m.label)} (${esc([...m.channels].join(', '))})</option>`).join('')}</optgroup>`;
}
// Channel values for a mode on these fixtures: { addr: value }.
function modeValues(label, level = 0.5, fixtures = S.show.fixtures) {
  const k = modeKey(label), vals = {};
  const lv = Math.max(0, Math.min(1, Number.isFinite(Number(level)) ? Number(level) : 0.5));
  for (const fx of fixtures) {
    const n = fixtureChannels(fx).length;
    for (let i = 0; i < n; i++) {
      const rs = channelRanges(fx, i);
      const r = rs && rs.find((x) => modeKey(x[2]) === k);
      if (!r) continue;
      const a = dmxIndex(fx, i);
      if (a >= 0) vals[a] = Math.round(r[0] + (r[1] - r[0]) * lv);
    }
  }
  return vals;
}
function applyMode(out, label, level, amt, fixtures) {
  for (const [a, v] of Object.entries(modeValues(label, level, fixtures))) out[a] = out[a] + (v - out[a]) * amt;
  return out;
}

function refExists(ref) {
  if (!ref) return false;
  if (ref === '__blackout') return true;
  if (ref.startsWith('chase:')) return chasesById().has(ref.slice(6));
  if (ref.startsWith('fx:')) return effectsById().has(ref.slice(3));
  if (ref.startsWith('mode:')) return fixtureModes().has(modeKey(ref.slice(5)));
  return S.show.scenes.some((s) => s.id === ref);
}

function sceneInfo(id) {
  if (id === '__blackout') return { name: 'Blackout', color: '#444444' };
  const sc = S.show.scenes.find((s) => s.id === id);
  return sc ? { name: sc.name, color: sc.color || '#888888' } : { name: '(missing look)', color: '#666666' };
}

function toast(msg, kind = 'info') {
  if (kind === 'error' && window.msp.log) window.msp.log('warn', 'message', msg);
  const t = $('#toast');
  t.textContent = msg;
  t.className = `show ${kind}`;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { t.className = ''; }, kind === 'error' ? 5000 : 2500);
}

// Undo steps hold the show, and with it the unsaved changes to a look, chase or effect.
function snapshot() { return JSON.stringify(lookPending() ? { ...S.show, draft: S.draft } : S.show); }
function fromSnapshot(json) {
  const { draft, ...show } = JSON.parse(json);
  S.draft = draft || null;
  return show;
}

// Every new undo step goes through here, so the history keeps the last 100 and no more: a step is a whole copy of the show.
const UNDO_STEPS = 100;
function pushUndo() {
  S.undo.push(snapshot());
  if (S.undo.length > UNDO_STEPS) S.undo.shift();
  S.redo = [];
}

// opts.perform: something you ride during a show (tempo, speed knobs), so it works in Perform too.
// opts.look: a change to the look, chase or effect being edited, which stays out of the show until it's saved.
function mutate(fn, opts = {}) {
  if (S.performing && !opts.perform) { lockedToast(); return; }
  if (!opts.look && !lookPending()) S.draft = null; // an untouched copy, which this may make out of date
  if (!opts.noUndo) pushUndo();
  fn();
  if (opts.look) markLookEdit();
  else { S.sceneCache.clear(); markDirty(); }
  if (opts.render !== false) renderAll();
}

// Autosave: a crash-recovery copy in local storage, written a moment after every change.
let autosavedLook = false; // the copy holds a look's, chase's or effect's unsaved changes
function writeAutosave() {
  autosavedLook = lookPending();
  try { localStorage.setItem('msp-autosave', JSON.stringify({ show: S.show, ...(autosavedLook ? { draft: S.draft } : {}), filePath: S.filePath, dirty: S.dirty, time: Date.now() })); } catch { /* */ }
}

// Rolling backups to disk (Settings → Autosave & backups).
let lastBackupJson = '';
let lastBackupAt = Date.now();
async function backupNow(reason) {
  if (S.sandbox) return;
  if (reason === 'timer' && Date.now() - lastBackupAt < (Number(prefs.backupMinutes) || 3) * 60000) return;
  lastBackupAt = Date.now();
  const show = lookPending() ? withDraft(S.show, S.draft) : S.show;
  const json = JSON.stringify(show);
  if (json === lastBackupJson) return;
  try {
    await window.msp.writeBackup(S.filePath ? stripExt(basename(S.filePath)) : 'Untitled show', show);
    lastBackupJson = json;
  } catch (e) { console.warn('backup failed', reason, e); }
}

function markDirty() {
  S.dirty = true;
  updateTitle();
  autosaveSoon();
}
function autosaveSoon() {
  clearTimeout(autosaveSoon._t);
  autosaveSoon._t = setTimeout(() => {
    if (S.sandbox) return; // trial changes aren't autosaved
    writeAutosave();
  }, 500);
}

function undo() {
  if (!S.undo.length) return;
  S.redo.push(snapshot());
  S.show = stepRig(fromSnapshot(S.undo.pop()), S.redo, true);
  S.sceneCache.clear();
  for (const id of S.runs.keys()) syncRunVolume(cueById(id));
  for (const id of [...S.runs.keys()]) syncRunLength(cueById(id));
  afterHistory('Undo');
}
function redo() {
  if (!S.redo.length) return;
  S.undo.push(snapshot());
  S.show = stepRig(fromSnapshot(S.redo.pop()), S.undo, false);
  S.sceneCache.clear();
  for (const id of S.runs.keys()) syncRunVolume(cueById(id));
  for (const id of [...S.runs.keys()]) syncRunLength(cueById(id));
  afterHistory('Redo');
}
function afterHistory(what) {
  markDirty(); showDraft(); renderAll();
  if ($('#tab-stage').classList.contains('active')) renderStage(); // its controls and panel show the stage that came back
  toast(what);
}

function updateTitle() {
  const name = S.filePath ? stripExt(basename(S.filePath)) : (S.show.name || 'Untitled show');
  // e.g. "test (edited) — MSP StageQ 0.13.1"
  const edited = S.dirty || lookPending();
  document.title = `${name}${edited ? ' (edited)' : ''} — ${IS_WEB ? 'StageQ GO' : window.msp.test ? 'MSP StageQ Test' : 'MSP StageQ'}${window.msp.version ? ` ${window.msp.version}` : ''}`;
  $('#showname').textContent = `${name}${edited ? ' (edited)' : ''}`;
}

function nextCueNumber() {
  let max = 0;
  for (const c of cues()) { const n = parseFloat(c.number); if (!isNaN(n) && n > max) max = n; }
  return String(Math.floor(max) + 1);
}

// ---------------------------------------------------------------- cue creation

async function addAudioFiles(paths) {
  if (!paths.length) return;
  const created = [];
  mutate(() => {
    let insertAt = S.selectedCueId ? cueIndex(S.selectedCueId) + 1 : cues().length;
    for (const p of paths) {
      const cue = {
        id: uid('cue'), number: nextCueNumber(), name: stripExt(basename(p)), type: 'audio', file: p,
        volumeDb: 0, fadeIn: 0, startAt: 0, endAt: 0, follow: 'none', duration: 0,
        timecode: { enabled: true, start: defaultTcStart() }, events: [],
      };
      cues().splice(insertAt++, 0, cue);
      created.push(cue);
    }
    S.selectedCueId = created[0].id;
    S.standbyEnd = false;
  });
  for (const c of created) ensureLoaded(c);
}

function defaultTcStart() {
  // Each new song gets the next hour: 01:00:00:00, 02:00:00:00, ...
  const used = cues().filter((c) => c.type === 'audio').length;
  const h = Math.min(23, used + 1);
  return `${String(h).padStart(2, '0')}:00:00:00`;
}

function addLightCue() {
  mutate(() => {
    const cue = {
      id: uid('cue'), number: nextCueNumber(), name: 'Lights', type: 'light',
      sceneId: S.show.scenes[0] ? S.show.scenes[0].id : '__blackout',
      fade: S.show.settings.defaultFade, follow: 'none',
    };
    if (cue.sceneId !== '__blackout') cue.name = sceneInfo(cue.sceneId).name;
    const at = S.selectedCueId ? cueIndex(S.selectedCueId) + 1 : cues().length;
    cues().splice(at, 0, cue);
    S.selectedCueId = cue.id; S.standbyEnd = false;
  });
}

// Stop, Pause and Resume cues: each works on all audio, or on one target cue.
function addStopCue(opts = {}) {
  const type = ['pause', 'resume'].includes(opts.type) ? opts.type : 'stop';
  mutate(() => {
    const cue = { id: uid('cue'), number: nextCueNumber(), name: '', type, follow: 'none' };
    cue.fade = type === 'stop' ? S.show.settings.stopFade : 1; // Pause / Resume fade too (old shows: none)
    if (opts.target) cue.target = opts.target;
    cue.name = stopCueName(cue);
    const at = S.selectedCueId ? cueIndex(S.selectedCueId) + 1 : cues().length;
    cues().splice(at, 0, cue);
    S.selectedCueId = cue.id; S.standbyEnd = false;
  });
}

// Stop / Pause / Resume cues ("control cues"): what they do, on a target cue or on all audio.
const CONTROL_TYPES = ['stop', 'pause', 'resume'];
const isControlCue = (c) => !!c && CONTROL_TYPES.includes(c.type);
const stopAction = (c) => (isControlCue(c) ? c.type : 'stop');
function stopCueName(c) {
  const verb = { stop: 'Stop', pause: 'Pause', resume: 'Resume' }[stopAction(c)];
  const t = c.target && cueById(c.target);
  return t ? `${verb} ${t.number ? `${t.number} ` : ''}${t.name}` : `${verb} all audio`;
}
function stopCueSummary(c) {
  const t = c.target && cueById(c.target);
  const what = t ? `"${t.name}"` : 'all playing audio';
  const act = stopAction(c);
  const f = Math.max(0, Number(c.fade) || 0);
  if (act === 'pause') return `${f > 0 ? `Fades ${what} down over ${f} s, then pauses it` : `Pauses ${what}`} where it is. Its lighting timeline holds; other cues and Live can take over the lights. Resume it (a Resume cue, its row's ▶ button or right-click) to carry on from the same place.`;
  if (act === 'resume') return `Resumes ${what} from where it was paused${f > 0 ? `, fading back up over ${f} s` : ''}, and its lighting timeline takes the lights back.`;
  return `Fades out and stops ${what}. Lights hold.`;
}

// Cue colours: a stripe on the cue's row in the list (and on the remote).
const CUE_COLORS = [['', 'None'], ['#e74c3c', 'Red'], ['#f39c12', 'Orange'], ['#f1c40f', 'Yellow'], ['#2ecc71', 'Green'], ['#1abc9c', 'Teal'], ['#3498db', 'Blue'], ['#9b59b6', 'Purple'], ['#e84393', 'Pink'], ['#95a5a6', 'Grey']];
function setCueColor(c, hex) {
  if ((c.color || '') === (hex || '')) return;
  mutate(() => { if (hex) c.color = hex; else delete c.color; });
}

function deleteSelectedCue() {
  const c = selectedCue();
  if (!c) return;
  const run = S.runs.get(c.id);
  if (run) audio.stop(run, 0);
  const i = cueIndex(c.id);
  mutate(() => {
    cues().splice(i, 1);
    const n = cues()[Math.min(i, cues().length - 1)];
    S.selectedCueId = n ? n.id : null;
  });
}

function moveSelectedCue(dir) {
  const i = cueIndex(S.selectedCueId);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= cues().length) return;
  mutate(() => { const [c] = cues().splice(i, 1); cues().splice(j, 0, c); });
}

// ---------------------------------------------------------------- audio loading

async function ensureLoaded(cue) {
  if (!cue || cue.type !== 'audio' || !cue.file) return null;
  if (audio.buffers.has(cue.file)) return audio.buffers.get(cue.file);
  S.loadingCues.add(cue.id);
  renderCueListStatus();
  try {
    const exists = await window.msp.fileExists(cue.file);
    if (!exists) { S.missing.add(cue.file); throw new Error(`File not found: ${cue.file}`); }
    S.missing.delete(cue.file);
    const entry = await audio.load(cue.file);
    if (Math.abs((cue.duration || 0) - entry.buffer.duration) > 0.01) {
      cue.duration = entry.buffer.duration; // not an undoable edit
      markDirty();
    }
    return entry;
  } catch (e) {
    console.error(e);
    toast(e.message || String(e), 'error');
    return null;
  } finally {
    S.loadingCues.delete(cue.id);
    renderCueList();
    renderLoadedCue(cue);
  }
}

// A song's waveform or length has just been read.
function renderLoadedCue(cue) {
  if (S.performing || editedCue()?.id !== cue.id) return;
  if (editingCue()) panelsHeld = true; else renderTimelinePanel();
}

// Keep the selected cue and the next two audio cues decoded so GO is instant. One file at a
// time, nearest first, so opening a show with long recordings doesn't swamp the app.
let preloadQueue = [], preloading = false;
function preloadAround() {
  const i = Math.max(0, cueIndex(S.selectedCueId));
  const keep = new Set();
  const want = [];
  for (let j = i; j < cues().length && want.length < 3; j++) {
    const c = cues()[j];
    if (c.type === 'audio' && c.file) { keep.add(c.file); want.push(c.id); }
  }
  for (const r of S.runs.values()) { const c = cueById(r.cueId); if (c) keep.add(c.file); }
  audio.evict(keep, 4); // a 4-minute song is ~90 MB once decoded, so hold only what's needed
  preloadQueue = want;
  if (!preloading) runPreload();
}
async function runPreload() {
  preloading = true;
  try {
    while (preloadQueue.length) {
      const c = cueById(preloadQueue.shift());
      if (c && c.file && !audio.buffers.has(c.file) && !(networkAsk && onNetwork(c.file))) await ensureLoaded(c);
    }
  } finally { preloading = false; }
}
// Waveforms saved from last time: show them straight away, before any decoding.
async function loadCachedWaveforms() {
  for (const c of cues()) {
    if (c.type !== 'audio' || !c.file || audio.peaks.has(c.file)) continue;
    const p = await audio.loadCachedPeaks(c.file);
    if (p) renderLoadedCue(c);
  }
}

// ---------------------------------------------------------------- playback

let lastGo = -Infinity; // so the very first GO is never taken for a double tap
// GO turns red for the GO protection time after each GO, then green again when it can be pressed.
function showGoGuard() {
  const b = $('#go-btn');
  clearTimeout(showGoGuard.t);
  if (!(prefs.goGuardMs > 0)) { b.classList.remove('guard'); return; }
  b.classList.add('guard');
  b.title = 'GO protection: wait a moment';
  showGoGuard.t = setTimeout(() => { b.classList.remove('guard'); b.title = 'GO (Space)'; }, prefs.goGuardMs);
}
async function go() {
  const c = selectedCue();
  if (!c || S.standbyEnd) return;
  const now = performance.now();
  if (prefs.goGuardMs > 0 && now - lastGo < prefs.goGuardMs) { toast('GO ignored (GO protection)'); return; }
  lastGo = now;
  showGoGuard();
  const i = cueIndex(c.id);
  const next = cues()[i + 1];
  if (next) S.selectedCueId = next.id;
  else S.standbyEnd = true; // don't re-fire the last cue on a second GO
  renderAll({ hold: true });
  await fireCue(c);
}

// Pre-wait and post-wait. A cue with a pre-wait counts down before it starts;
// the post-wait is how long after it the next cue fires (auto-continue: after this one
// starts; auto-follow: after it ends). Stop all and Panic cancel any waits.
const waits = new Map(); // cueId -> { kind: 'pre' | 'post', until, timer }
function startWait(cueId, kind, secs, fn) {
  cancelWait(cueId, kind);
  const w = { kind, until: performance.now() + secs * 1000, timer: setTimeout(() => { if (waits.get(`${kind}:${cueId}`) === w) waits.delete(`${kind}:${cueId}`); fn(); }, secs * 1000) };
  waits.set(`${kind}:${cueId}`, w);
}
function cancelWait(cueId, kind) { const k = `${kind}:${cueId}`; const w = waits.get(k); if (w) { clearTimeout(w.timer); waits.delete(k); } }
function cancelAllWaits() { for (const w of waits.values()) clearTimeout(w.timer); waits.clear(); }
const waitLeft = (cueId, kind) => { const w = waits.get(`${kind}:${cueId}`); return w ? Math.max(0, (w.until - performance.now()) / 1000) : null; };

function fireNext(c) {
  const nxt = cues()[cueIndex(c.id) + 1];
  if (!nxt) return;
  if (S.selectedCueId === nxt.id && !S.standbyEnd) {
    const after = cues()[cueIndex(nxt.id) + 1];
    if (after) S.selectedCueId = after.id;
    else S.standbyEnd = true; // the last cue is firing: as after a GO, the next GO mustn't fire it again
    renderStandbyMoved();
  }
  const post = Math.max(0, Number(c.postWait) || 0);
  if (post > 0) startWait(c.id, 'post', post, () => fireCue(nxt));
  else fireCue(nxt);
}

// Standby moved on by itself: show it everywhere, or the next GO fires a cue that isn't the one on
// screen. Drawn once after a whole chain of cues has fired, so the cues and their lights come first.
let standbyDraw = 0;
function renderStandbyMoved() {
  if (standbyDraw) return;
  standbyDraw = setTimeout(() => {
    standbyDraw = 0;
    renderStandby();
    renderCuePanels(true);
    preloadAround();
  });
}

async function fireCue(c, fromPos) {
  const pre = Math.max(0, Number(c.preWait) || 0);
  if (pre > 0 && fromPos == null) { startWait(c.id, 'pre', pre, () => startCue(c)); renderCueListStatus(); return; }
  return startCue(c, fromPos);
}

async function startCue(c, fromPos) {
  if (c.type === 'audio') {
    const stops = stopCount;
    const entry = await ensureLoaded(c);
    if (!entry || stops !== stopCount) return; // Panic or Stop all came while it was still loading
    const existing = S.runs.get(c.id);
    if (existing) audio.stop(existing, 0);
    const from = fromPos != null ? fromPos : (c.startAt || 0);
    const run = audio.start(c, entry, from, onRunEnded);
    S.runs.delete(c.id); // re-insert so the newest run is last ("stop the last cue")
    S.runs.set(c.id, run);
    if (hasLights(c)) {
      endLightRuns(c.id);
      S.lightSource = { type: 'timeline', cueId: c.id, base: Float32Array.from(S.look) };
    }
    renderCueList();
  } else if (isTimed(c)) {
    endLightRuns();
    const run = audio.startSilent(c, Number(c.length), fromPos != null ? fromPos : 0, onRunEnded);
    S.runs.delete(c.id);
    S.runs.set(c.id, run);
    S.lightSource = { type: 'timeline', cueId: c.id, base: Float32Array.from(S.look) };
    renderCueList();
  } else if (c.type === 'light') {
    endLightRuns();
    S.lightSource = {
      type: 'fade', from: Float32Array.from(S.look), target: targetFor(c.sceneId, scenesById(), S.show.fixtures),
      start: performance.now() / 1000, dur: Math.max(0, Number(c.fade) || 0), cueId: c.id,
    };
    flash(c.id);
  } else if (isControlCue(c)) {
    runStopCue(c);
    flash(c.id);
  }
  if (c.follow === 'continue') {
    fireNext(c);
  } else if (c.follow === 'follow' && !hasTimeline(c)) {
    // Light/stop cues "follow" once their fade completes.
    startWait(c.id, 'fade', Math.max(0, Number(c.fade) || 0), () => fireNext(c));
  }
}

const flashing = new Map();
function flash(cueId) {
  flashing.set(cueId, performance.now());
  renderCueListStatus();
  setTimeout(() => { flashing.delete(cueId); renderCueListStatus(); }, 1500);
}

// Something else takes the lights: a lighting cue that was playing along its timeline is done (it
// has nothing left to do, and mustn't fire its auto-follow later). A paused one waits to be resumed.
function endLightRuns(exceptId) {
  for (const r of [...S.runs.values()]) if (r.silent && r.cueId !== exceptId && !r.paused) audio.stop(r);
}

function onRunEnded(run, why) {
  if (S.runs.get(run.cueId) !== run) return;
  const c = cueById(run.cueId);
  S.runs.delete(run.cueId);
  if (S.lightSource.type === 'timeline' && S.lightSource.cueId === run.cueId) {
    // The stage holds the timeline's very last moment until the next lighting change (not
    // wherever the last tick happened to be, a few ms before it).
    if (why === 'ended' && c) {
      S.look = timelineLook(S.lightSource.base, cueEvents(c), run.end, scenesById(), S.show.fixtures, S.sceneCache);
      if (hasLightAuto(c)) S.look = applyLightAuto(S.look, c.lightAuto, run.end, S.show.fixtures);
    }
    S.lightSource = { type: 'static', was: S.lightSource, ended: why === 'ended' };
  }
  renderCueList();
  if (why === 'ended' && c && c.follow === 'follow') fireNext(c);
}

// Stop one cue: its audio fades out (stop fade from Settings unless given) and any wait it has is cancelled.
function stopCue(c, fade) {
  if (!c) return false;
  const run = S.runs.get(c.id);
  const waiting = waitLeft(c.id, 'pre') != null || waitLeft(c.id, 'post') != null || waitLeft(c.id, 'fade') != null;
  for (const k of ['pre', 'post', 'fade']) cancelWait(c.id, k);
  if (run) audio.stop(run, Math.max(0, Number(fade ?? S.show.settings.stopFade) || 0));
  if (run || waiting) { toast(`Stopped ${c.number ? `${c.number} ` : ''}${c.name}`); renderCueListStatus(); return true; }
  return false;
}
// The shortcut: stop the selected (standby) cue if it's playing, otherwise the cue started most recently.
function stopOneCue() {
  const sel = selectedCue();
  if (sel && (S.runs.has(sel.id) || waitLeft(sel.id, 'pre') != null)) return stopCue(sel);
  const ids = [...S.runs.keys()];
  const last = ids.length ? cueById(ids[ids.length - 1]) : null;
  if (last) return stopCue(last);
  toast('Nothing is playing');
  return false;
}

// What a stop cue does when it fires: stop, pause or resume its target (or all audio).
function runStopCue(c) {
  const act = stopAction(c);
  const tgt = c.target ? cueById(c.target) : null;
  if (c.target && !tgt) { toast(`${c.name}: its target cue was deleted`, 'error'); return; }
  const fade = Math.max(0, Number(c.fade) || 0);
  if (act === 'stop') { if (tgt) stopCue(tgt, fade); else stopAll(fade); }
  else if (act === 'pause') { if (tgt) pauseCue(tgt, fade); else for (const r of [...S.runs.values()]) pauseCue(cueById(r.cueId), fade); }
  else if (tgt) resumeCue(tgt, { fade });
  else resumeAll(fade);
}

// Pause / resume ONE cue. Its audio holds its place and its lighting timeline stops moving with it.
// While it's paused anything else (a light cue, another song, Live) can take the lights.
// Resuming carries on from the same place and its timeline takes the lights back.
// `fade`: seconds to fade the audio down before it pauses (Pause cues), or back up as it resumes.
function pauseCue(c, fade = 0) {
  const run = c && S.runs.get(c.id);
  if (!run || run.paused || run.pausing || run.stopping) return false;
  run.onPaused = () => renderCueList();
  audio.pause(run, Math.max(0, Number(fade) || 0));
  renderCueList();
  return true;
}
function resumeCue(c, { reclaim = true, fade = 0 } = {}) {
  const run = c && S.runs.get(c.id);
  if (!run || !(run.paused || run.pausing) || run.stopping) return false;
  audio.resume(run, Math.max(0, Number(fade) || 0));
  if (reclaim) reclaimLights(c);
  renderCueList();
  return true;
}
function resumeAll(fade = 0) {
  const paused = [...S.runs.values()].filter((r) => (r.paused || r.pausing) && !r.stopping);
  for (const r of paused) resumeCue(cueById(r.cueId), { reclaim: false, fade });
  // the newest song with a lighting timeline takes the lights back (unless one already has them)
  const owner = S.lightSource.type === 'timeline' && S.runs.get(S.lightSource.cueId);
  const withLights = paused.map((r) => cueById(r.cueId)).filter((c) => hasLights(c));
  if (!owner && withLights.length) reclaimLights(withLights[withLights.length - 1]);
}
// A song's lighting timeline takes the lights (back), crossfading from what's on stage over the default fade.
function reclaimLights(c) {
  if (!hasLights(c) || !S.runs.get(c.id)) return;
  if (S.lightSource.type === 'timeline' && S.lightSource.cueId === c.id) return;
  endLightRuns(c.id);
  S.lightSource = {
    type: 'timeline', cueId: c.id, base: Float32Array.from(S.look),
    blend: { from: Float32Array.from(S.look), start: performance.now() / 1000, dur: Math.max(0, Number(S.show.settings.defaultFade) || 0) },
  };
}
// Pause / resume one cue from the row button, right-click or the remote.
function togglePauseCue(c) {
  const run = c && S.runs.get(c.id);
  if (!run) return false;
  return run.paused || run.pausing ? resumeCue(c) : pauseCue(c);
}
// The shortcut: the selected cue if it's playing, otherwise the cue started most recently.
function pauseOneCue() {
  const sel = selectedCue();
  if (sel && S.runs.has(sel.id)) return togglePauseCue(sel);
  const ids = [...S.runs.keys()];
  if (ids.length) return togglePauseCue(cueById(ids[ids.length - 1]));
  toast('Nothing is playing');
  return false;
}

// A looping cue plays to the end of this time through, then ends (and auto-follow fires).
function endLoop(c) {
  const run = c && S.runs.get(c.id);
  if (!run || !audio.endLoop(run)) { toast('Nothing is looping'); return false; }
  toast(`${c.number ? `${c.number} ` : ''}${c.name}: ends after this time through`);
  renderCueListStatus();
  return true;
}
// The shortcut: the standby cue if it's looping, otherwise the newest looping cue.
function endLoopShortcut() {
  const looping = (r) => r && r.count - audio.state(r).pass > 1;
  const sel = selectedCue();
  if (sel && looping(S.runs.get(sel.id))) return endLoop(sel);
  const run = [...S.runs.values()].reverse().find(looping);
  if (run) return endLoop(cueById(run.cueId));
  toast('Nothing is looping');
  return false;
}

let stopCount = 0; // goes up with every Stop all / Panic, so a song still loading knows not to start
function stopAll(fade) {
  stopCount++;
  cancelAllWaits();
  if (chase.reader) chase.hold = true; // don't let incoming timecode restart it until the timecode stops
  for (const run of [...S.runs.values()]) audio.stop(run, fade);
}

function panic() {
  stopAll(0.05);
  if (S.lightSource.type === 'chase') S.lightSource = { type: 'static' };
  if (S.lightSource.type === 'fade' || S.lightSource.type === 'timeline') S.lightSource = { type: 'static' };
  if (prefs.panicLights !== false) {
    releaseAllLive(); S.layers.clear();
    setBlackout(true);
    const [msg, kind] = panicMessage();
    toast(msg, kind);
  } else toast('Panic: all audio stopped');
}

// Says what Panic really did to the lights: some can't be turned off by Blackout.
function panicMessage() {
  if (S.sandbox && !S.sandbox.toRig && S.sandbox.held.some((v) => v > 0)) return ['Panic: audio stopped. The real lights are still on: the sandbox is holding their look. Tick Send to rig to black them out.', 'error'];
  if (S.house) return ['Panic: audio stopped, lights blacked out (House lights still on)'];
  const on = litInBlackout(S.show.fixtures, computeShowLook()).map((f) => f.name);
  if (!on.length) return ['Panic: audio stopped and lights blacked out. Press B (Blackout) to bring them back.'];
  const names = on.length > 3 ? `${on.slice(0, 2).join(', ')} and ${on.length - 2} more` : on.join(', ');
  return [`Panic: audio stopped, but Blackout can't turn everything off. May still be on: ${names}`, 'error'];
}

// ---------------------------------------------------------------- house lights
// One press: a safe working light on every fixture that overrides everything,
// including blackout and the grand master. Fades in and out.

function setHouse(on) {
  S.house = on;
  S.houseFrom = { t: performance.now() / 1000, amt: houseAmount() };
  $('#house-btn').classList.toggle('active', on);
  toast(on ? 'House lights on' : 'House lights off');
}
function houseAmount() {
  if (!S.houseFrom) return S.house ? 1 : 0;
  const fade = Math.max(0, Number(S.show.settings.house?.fade) || 0);
  const k = fade > 0 ? Math.min(1, (performance.now() / 1000 - S.houseFrom.t) / fade) : 1;
  return S.houseFrom.amt + ((S.house ? 1 : 0) - S.houseFrom.amt) * k;
}
function houseFrame(base) {
  const h = S.show.settings.house || {};
  const out = Float32Array.from(base);
  if (h.mode === 'scene' && h.sceneId && S.show.scenes.some((x) => x.id === h.sceneId)) {
    applyTarget(out, targetFor(h.sceneId, scenesById(), S.show.fixtures), 1);
    return finalizeFrame(out, S.show.fixtures, 1, false);
  }
  const lv = Math.round((Math.max(0, Math.min(100, Number(h.level) || 0)) / 100) * 255);
  for (const fx of S.show.fixtures) {
    const chs = fixtureChannels(fx);
    const set = (re, v) => chs.forEach((n, i) => { if (re.test(n)) { const a = dmxIndex(fx, i); if (a >= 0) out[a] = v; } });
    const hasW = chs.some((n) => /^(white|warm ?white|cool ?white)$/i.test(n));
    const hasDim = chs.some((n) => /^(dimmer|intensity|master)$/i.test(n));
    set(/^(dimmer|intensity|master)$/i, hasDim ? lv : 255);
    if (hasW) { set(/^(white|warm ?white|cool ?white)$/i, hasDim ? 255 : lv); set(/^(red|green|blue)$/i, 0); }
    else { set(/^red$/i, hasDim ? 255 : lv); set(/^green$/i, hasDim ? 230 : Math.round(lv * 0.9)); set(/^blue$/i, hasDim ? 200 : Math.round(lv * 0.78)); }
    set(/^(amber|uv)$/i, 0);
    set(/^strobe$/i, 0);
  }
  return finalizeFrame(out, S.show.fixtures, 1, false);
}

function togglePauseAll() {
  const runs = [...S.runs.values()];
  if (!runs.length) return;
  const anyPlaying = runs.some((r) => !r.paused);
  if (anyPlaying) for (const r of runs) audio.pause(r);
  else resumeAll();
  renderCueList();
}

function setBlackout(on) {
  S.blackout = on;
  $('#blackout-btn').classList.toggle('active', on);
}

// ---------------------------------------------------------------- lighting tick (runs even when hidden)

// Brightness-only chases and effects need light under them to be seen. While one is being edited,
// lights with nothing on them are previewed in white.
function previewInWhite(levels) {
  for (const fx of S.show.fixtures) {
    const chs = fixtureChannels(fx), v = {};
    const at = masterChannels(fx).concat(colourFaders(chs)).map((i) => dmxIndex(fx, i));
    if (at.some((a) => a >= 0 && levels[a] >= 1)) continue;
    if (!setColour(chs, v, [255, 255, 255])) for (const i of masterChannels(fx)) v[i] = 255;
    if (chs.length === 1) v[0] = 255;
    for (const [i, x] of Object.entries(v)) { const a = dmxIndex(fx, Number(i)); if (a >= 0) levels[a] = x; }
  }
}

function computeShowLook() {
  const src = S.lightSource;
  // Lighting automation works on the finished timeline (looks, then chases and effects). S.look
  // gets it too, because it's what the stage holds when the song ends; `raw` keeps the look as it
  // was before, for the chases and effects to go on top of.
  let raw = null, blendK = 1;
  const automated = (c, t) => {
    if (!hasLightAuto(c)) return null;
    const before = S.look;
    S.look = applyLightAuto(Float32Array.from(before), c.lightAuto, t, S.show.fixtures);
    return before;
  };
  if (src.type === 'fade') {
    const el = performance.now() / 1000 - src.start;
    S.look = fadeLook(src.from, src.target, el, src.dur);
    if (el >= src.dur) S.lightSource = { type: 'static', was: src };
  } else if (src.type === 'timeline') {
    const run = S.runs.get(src.cueId);
    const c = cueById(src.cueId);
    if (run && c) {
      const { pos, pass } = audio.state(run);
      // A looping lighting cue comes back to its first look from where the last time through ended.
      if (run.silent && pass !== (src.pass || 0)) { src.pass = pass; src.base = Float32Array.from(S.look); }
      S.look = timelineLook(src.base, cueEvents(c), pos, scenesById(), S.show.fixtures, S.sceneCache);
      raw = automated(c, pos);
      // taking the lights back (a resumed cue): crossfade from what was on stage
      if (src.blend) {
        const k = src.blend.dur > 0 ? (performance.now() / 1000 - src.blend.start) / src.blend.dur : 1;
        if (k >= 1) src.blend = null;
        else blendK = k;
        if (k < 1) for (let i = 0; i < S.look.length; i++) S.look[i] = src.blend.from[i] + (S.look[i] - src.blend.from[i]) * k;
      }
    }
  } else if (src.type === 'chase') {
    const c = cueById(src.cueId);
    if (c) S.look = timelineLook(src.base, c.events || [], src.pos, scenesById(), S.show.fixtures, S.sceneCache);
    if (c) raw = automated(c, src.pos);
  } else if (src.type === 'preview') {
    const c = cueById(src.cueId);
    if (c) S.look = timelineLook(src.base, cueEvents(c), S.cursor.get(c.id) || 0, scenesById(), S.show.fixtures, S.sceneCache);
    if (c) raw = automated(c, S.cursor.get(c.id) || 0);
  }
  const ctx = fxContext();
  // Chase/effect blocks on the song timeline sit on top of its looks.
  let out = Float32Array.from(S.look);
  if (src.type === 'timeline' || src.type === 'preview' || src.type === 'chase') {
    const c = cueById(src.cueId);
    const run = S.runs.get(src.cueId);
    const t = src.type === 'timeline' ? (run ? audio.position(run) : null) : src.type === 'chase' ? src.pos : (c ? S.cursor.get(c.id) || 0 : null);
    if (c && t != null && raw) {
      out = applyTimelineLayers(Float32Array.from(raw), c.events || [], t, ctx);
      applyLightAuto(out, c.lightAuto, t, S.show.fixtures);
      if (blendK < 1) for (let i = 0; i < out.length; i++) out[i] = src.blend.from[i] + (out[i] - src.blend.from[i]) * blendK;
    } else if (c && t != null) applyTimelineLayers(out, c.events || [], t, ctx);
  }
  // Live buttons on top, in the order they were fired (latest wins).
  applyLiveLayers(out, ctx);
  // Movers aimed by hand on the Live page's stage view win over everything above.
  applyLivePositions(out);
  // Scenes & FX: the stage view there always previews what's being edited;
  // the rig only gets it when "Send to rig" is ticked.
  S.previewFrame = null;
  if ($('#tab-scenes').classList.contains('active')) {
    const pv = Float32Array.from(out);
    const now = performance.now() / 1000;
    if (S.looksMode === 'scenes' && S.selectedSceneId) { const sc = shownLook(); if (sc) applyTarget(pv, targetFor(sc.id, new Map([[sc.id, sc]]), S.show.fixtures), 1); }
    else if (S.looksMode === 'chases' && S.selectedChaseId) { const ch = shown('chases'); if (ch && (ch.change === 'brightness' || ch.change === 'channel')) previewInWhite(pv); if (ch) applyChase(pv, ch, now - S.editorStart, 1, ctx.scenesById, S.show.fixtures, ctx.bpm, ctx.followAll); }
    else if (S.looksMode === 'effects' && S.selectedEffectId) { const ef = shown('effects'); if (ef && ef.type !== 'rainbow' && ef.type !== 'colorfade') previewInWhite(pv); if (ef) applyEffect(pv, ef, now - S.editorStart, 1, S.show.fixtures, ctx.bpm, ctx.followAll); }
    S.previewFrame = finalizeFrame(pv, S.show.fixtures, S.master, S.blackout);
    if (S.sceneLive) return S.previewFrame;
  }
  return finalizeFrame(out, S.show.fixtures, S.master, S.blackout);
}

function computeLook() {
  const frame = computeShowLook();
  const amt = houseAmount();
  if (amt <= 0.001) return frame;
  const hf = houseFrame(S.look);
  if (amt >= 0.999) return hf;
  const out = new Uint8Array(frame.length);
  for (let i = 0; i < out.length; i++) out[i] = Math.round(frame[i] + (hf[i] - frame[i]) * amt);
  if (S.previewFrame) S.previewFrame = out;
  return out;
}

function fxContext() {
  return { scenesById: scenesById(), chasesById: chasesById(), effectsById: effectsById(), fixtures: S.show.fixtures, bpm: liveBpm(), followAll: followAll() };
}

// ---------------------------------------------------------------- live layers (Live page buttons)

const liveButtons = () => S.show.live.buttons;
const buttonById = (id) => liveButtons().find((b) => b.id === id);

function layerAmount(L, now) {
  const fin = L.fade > 0 ? Math.min(1, (now - L.start) / L.fade) : 1;
  if (L.releasedAt == null) return fin;
  const out = L.fade > 0 ? 1 - (now - L.releasedAt) / L.fade : 0;
  return Math.max(0, Math.min(L.relAmount ?? fin, (L.relAmount ?? 1) * out));
}

// Live layers. Each press of a button makes a layer: { btn, start, fade, releasedAt, only, except }.
// `only` / `except` limit it to some fixtures, or some sections of a light bar, when those were
// picked on the Live page (see live-parts.js); without them it works on every fixture its look /
// chase / effect uses.
//
// How Live resolves (per DMX channel, i.e. per fixture attribute):
//   1. the show (cue list / song timeline, with its timeline chases and effects)
//   2. Live looks (scenes): the BASE. The latest one wins, channel by channel.
//   3. Live chases and effects: MODULATION, always above the base whatever order they were fired,
//      so changing the base colour under a running colour chase doesn't stop or hide it, and when
//      the chase is released the new base shows. Latest wins between them; intensity effects
//      (pulse, strobe, sweep) scale what's below instead of replacing it.
//   4. movers aimed by hand on the Live stage view.
// Channels a layer doesn't set are left alone (unset is not the same as 0).
const isModLayer = (b) => /^(chase|fx|mode):/.test((b && b.ref) || '');
const layersOf = (btnId) => [...S.layers.entries()].filter(([, L]) => (L.btn || L.key) === btnId);

function applyLiveLayers(out, ctx) {
  if (!S.layers.size) return out;
  const now = performance.now() / 1000;
  const entries = [...S.layers.entries()];
  for (const mod of [false, true]) {
    for (const [key, L] of entries) {
      const b = buttonById(L.btn || key);
      if (b && isModLayer(b) !== mod) continue;
      const amt = layerAmount(L, now) * S.liveMaster;
      if (!b || (L.releasedAt != null && amt <= 0.0001)) {
        if (!b || L.releasedAt != null) { S.layers.delete(key); markLiveDirty(); }
        continue;
      }
      const parts = layerParts(L, S.show.fixtures);
      if (parts && !parts.length) { S.layers.delete(key); markLiveDirty(); continue; }
      const ref = b.ref || '';
      // The button's speed knob (and the chase's / effect's own) can change while it runs without it jumping:
      // keep a clock that runs at the combined speed.
      const item = ref.startsWith('chase:') ? ctx.chasesById.get(ref.slice(6)) : ref.startsWith('fx:') ? ctx.effectsById.get(ref.slice(3)) : null;
      const isp = speedOf(item);
      L.clock = (L.clock || 0) + Math.max(0, now - (L.last ?? L.start)) * speedOf(b) * isp; L.last = now;
      const t = L.clock / isp;
      // limited to some fixtures or sections: work on a copy, then take only their channels
      const dst = parts ? Float32Array.from(out) : out;
      if (ref.startsWith('chase:')) { if (item) applyChase(dst, item, t, amt, ctx.scenesById, ctx.fixtures, ctx.bpm, ctx.followAll); }
      else if (ref.startsWith('fx:')) { if (item) applyEffect(dst, item, t, amt, ctx.fixtures, ctx.bpm, ctx.followAll); }
      else if (ref.startsWith('mode:')) applyMode(dst, ref.slice(5), b.modeLevel ?? 0.5, amt, ctx.fixtures);
      else if (ref) applyTarget(dst, targetFor(ref, ctx.scenesById, ctx.fixtures), amt);
      if (parts) takeParts(out, dst, parts);
    }
  }
  return out;
}

// Buttons that take turns with `id`: the same group name, or touching it on the grid (saved with
// the show as b.tg, so a different window size, column count or the remote can't change it).
function rivalsOf(id) {
  const b = buttonById(id); if (!b) return [];
  const out = new Set();
  if (b.group) for (const o of liveButtons()) if (o.id !== id && o.group === b.group) out.add(o.id);
  if (S.show.live.touchExclusive !== false) for (const oid of touchGroupOf(liveButtons(), id)) out.add(oid);
  return [...out];
}

// Take some fixtures or sections out of a layer (another button now has them).
function carveLayer(key, L, pick) {
  if (carve(L, pick, S.show.fixtures)) S.layers.delete(key);
}

let layerSeq = 0;
function fireLive(id, sel = liveSelection()) {
  const b = buttonById(id);
  if (!b || !refExists(b.ref)) { if (b) toast(`"${b.label || 'Button'}" has nothing assigned`, 'error'); return; }
  const now = performance.now() / 1000;
  // Exclusive group (same name, or touching): firing one replaces the others, only for the
  // picked fixtures when some are picked (Fixture A red → green leaves Fixture B blue).
  for (const oid of rivalsOf(id)) for (const [key, L] of layersOf(oid)) {
    if (L.releasedAt != null) continue;
    if (sel) carveLayer(key, L, sel); else releaseLive(key);
  }
  // The same button again: the new press replaces it on those fixtures.
  for (const [key, L] of layersOf(id)) {
    if (sel) carveLayer(key, L, sel); else S.layers.delete(key);
  }
  const key = sel ? `${id}~${++layerSeq}` : id;
  S.layers.delete(key); // (re-)insert so it's applied last (latest wins)
  S.layers.set(key, { btn: id, start: now, fade: Math.max(0, Number(b.fade) || 0), releasedAt: null, only: sel ? new Map(sel) : null });
  markLiveDirty();
}

function releaseLive(key, outFade) {
  const L = S.layers.get(key);
  if (!L) { for (const [k] of layersOf(key)) releaseLive(k, outFade); return; } // a button id: all its layers
  if (L.releasedAt != null) return;
  const now = performance.now() / 1000;
  L.relAmount = layerAmount(L, now);
  L.releasedAt = now;
  if (outFade != null) L.fade = Math.max(L.fade || 0, outFade);
  if (!(L.fade > 0)) S.layers.delete(key);
  markLiveDirty();
}

// What's picked on the Live page: fixture id -> null (the whole light) or a Set of sections.
// null = nothing picked, so all fixtures.
const liveSelection = () => pickOf(S.show.fixtures, S.liveSel || new Set(), S.liveSecs || new Set());

// A fixture mode sits on a channel the sections of a light bar usually share, so it can't be fired
// on one section: leave those lights out of the pick.
function modePick(b, sel) {
  if (!sel || !(b.ref || '').startsWith('mode:')) return sel; // a damaged show can hold a button with no ref
  const m = fixtureModes().get(modeKey(b.ref.slice(5)));
  const out = new Map([...sel].filter(([id, secs]) => !secs || (m && sectionHas(S.show.fixtures.find((f) => f.id === id), m.channels))));
  if (!out.size) toast(`"${buttonLabel(b)}" works on the whole light, not on single sections. Click All sections first.`);
  return out;
}

function releaseAllLive() {
  for (const id of [...S.layers.keys()]) releaseLive(id);
  releaseLivePositions();
}

// Back to show: let go of everything on the Live page and fade smoothly back to whatever the show is doing.
function backToShow() {
  const fade = Math.max(0, Number(S.show.live.backFade ?? 2));
  const had = [...S.layers.values()].some((L) => L.releasedAt == null) || (S.livePos && S.livePos.size);
  for (const id of [...S.layers.keys()]) releaseLive(id, fade);
  releaseLivePositions();
  toast(had ? `Back to show (${fade} s fade)` : 'Already following the show');
}

// ---------------------------------------------------------------- mover positions set by hand on the Live page

function applyLivePositions(out) {
  if (!S.livePos || !S.livePos.size) return out;
  for (const [id, pt] of S.livePos) {
    const fx = S.show.fixtures.find((f) => f.id === id);
    if (!fx) { S.livePos.delete(id); continue; }
    for (const [i, v] of Object.entries(panTiltValues(fx, pt.pan, pt.tilt))) {
      const a = dmxIndex(fx, Number(i));
      if (a >= 0) out[a] = v;
    }
  }
  return out;
}

function releaseLivePositions(id) {
  if (!S.livePos || !S.livePos.size) return;
  if (id) S.livePos.delete(id); else S.livePos.clear();
  markLiveDirty();
}

function aimLive(fx, target, phase) {
  if (phase === 'end' || !target) return;
  S.livePos = S.livePos || new Map();
  const cur = S.livePos.get(fx.id) || readPanTilt(fx, S.lastFrame);
  const pt = aimAt(fx, target, S.show.stage, cur);
  if (phase === 'start' && !S.livePos.has(fx.id)) markLiveDirty();
  S.livePos.set(fx.id, { pan: pt.pan, tilt: pt.tilt });
}

// ---------------------------------------------------------------- mover positions in a scene

// Pan / tilt (0..1) stored in a scene for a fixture, or null where it isn't set.
function scenePanTilt(sc, fx) {
  const v = (sc && sc.values && sc.values[fx.id]) || {};
  const c = panTiltChannels(fx);
  const get = (a, f) => (v[a] === undefined ? null : f >= 0 && v[f] !== undefined ? (v[a] * 256 + v[f]) / 65535 : v[a] / 255);
  return { pan: c.pan >= 0 ? get(c.pan, c.panFine) : null, tilt: c.tilt >= 0 ? get(c.tilt, c.tiltFine) : null };
}

function setScenePanTilt(sc, fx, pan, tilt) {
  sc.values = sc.values || {};
  const v = (sc.values[fx.id] = sc.values[fx.id] || {});
  Object.assign(v, panTiltValues(fx, pan, tilt));
}

const sceneMovers = (fx) => (S.selectedFixtures.has(fx.id) ? S.show.fixtures.filter((f) => S.selectedFixtures.has(f.id) && isMover(f)) : [fx]);

// A light clicked on the Scenes & FX preview: tick it and show only its controls. Shift, Cmd or Ctrl adds
// or takes away one. Clicking empty stage goes back to every light.
function pickSceneLight(fx, add) {
  document.activeElement?.blur?.(); // a value still being typed belongs to the lights ticked until now
  if (!fx) {
    if (!S.fxFocus || S.looksMode !== 'scenes') return;
    S.selectedFixtures.clear();
    renderSceneEditor();
    return;
  }
  if (S.looksMode !== 'scenes') { toast('Choose Scenes at the top left to edit one light'); return; }
  if (!S.show.scenes.some((x) => x.id === S.selectedSceneId)) { toast('Create or select a look on the left first'); return; }
  const ids = S.selectedFixtures;
  if (!add) { ids.clear(); ids.add(fx.id); }
  else if (!ids.delete(fx.id)) ids.add(fx.id);
  S.fxFocus = true;
  renderSceneEditor();
  $('#scene-editor').scrollTop = 0;
}

// ---- light groups (light-groups.js): a click picks all of a group's lights

const lightGroups = () => S.show.lightGroups || [];
const addKey = (e) => e.shiftKey || e.metaKey || e.ctrlKey;

const groupChip = (g, picked) => {
  const names = S.show.fixtures.filter((f) => g.lights.includes(f.id)).map((f) => f.name);
  return `<button class="fxchip lgroup ${groupOn(g, picked) ? 'on' : ''}" data-lgroup="${esc(g.id)}" title="${esc(`${names.slice(0, 12).join(', ')}${names.length > 12 ? ` and ${names.length - 12} more` : ''}. Shift-click adds the group to what's picked`)}">${esc(g.name)} <span class="n">${names.length}</span></button>`;
};
// Groups are made and changed from the lights picked where you are: on the Stage tab, or ticked under Scenes.
const onStageTab = () => $('#tab-stage').classList.contains('active');
const lightsPicked = () => (onStageTab() ? S.show.fixtures.filter((f) => stageView.selected.has(f.id)) : tickedFixtures());
const idsOf = (list) => new Set(list.map((f) => f.id));
// Change the groups themselves (renderAll leaves the Stage tab's panel alone).
function changeGroups(fn) { mutate(fn); if (onStageTab()) renderStageProps(); }

// The row of groups in the Scenes & FX editors and on the Stage tab. edit: with the buttons that make and change them.
function groupBar(picked, { edit = false } = {}) {
  const list = lightGroups();
  if (!list.length && !edit) return '';
  return `<div class="group-bar cw-row"><span class="muted">Light groups</span>
      ${list.map((g) => (edit ? `<span class="lg-pair">${groupChip(g, picked)}<button class="lg-more" data-lgmenu="${esc(g.id)}" title="Rename, change or delete this group" aria-label="Change the group ${esc(g.name)}">⋯</button></span>` : groupChip(g, picked))).join('')}
      ${edit ? `<button data-lgnew title="Give the ${onStageTab() ? 'lights picked on the stage' : 'ticked lights'} a name, so one click picks them all. Shift-click lights on the ${onStageTab() ? 'stage' : 'preview'} to pick several">+ New light group…</button>` : ''}</div>`;
}

// A group clicked under Scenes: tick its lights and show only their controls, like clicking lights on the preview.
function pickSceneGroup(g, add) {
  document.activeElement?.blur?.(); // a value still being typed belongs to the lights ticked until now
  S.selectedFixtures = clickGroup(g, idsOf(tickedFixtures()), add);
  S.fxFocus = true;
  renderSceneEditor();
  $('#scene-editor').scrollTop = 0;
}

// A group clicked on the Stage tab: pick its lights there, to line them up or move them together.
function pickStageGroup(g, add) {
  const ids = [...clickGroup(g, idsOf(lightsPicked()), add)];
  stageView.trussSel = null; stageView.labelSel = null;
  stageView.select(ids, ids[0]);
}

// Ask for a group's name. Returns it, or null for Cancel.
async function askGroupName(title, name, id = null) {
  if ($('#group-name')) return null;
  const show = S.show, dlg = document.createElement('dialog');
  dlg.id = 'group-name';
  dlg.className = 'plot-dlg';
  dlg.setAttribute('aria-labelledby', 'group-name-title');
  dlg.innerHTML = `<form method="dialog">
    <h3 id="group-name-title">${esc(title)}</h3>
    <label>Name <input value="${esc(name)}" maxlength="${MAX_NAME}" placeholder="Front wash" autocomplete="off" autofocus /></label>
    <p class="small says" role="status"></p>
    <div class="row-end"><button type="button">Cancel</button> <button type="submit" value="ok" class="primary">Save</button></div>
  </form>`;
  const box = $('input', dlg);
  $('button[type=button]', dlg).addEventListener('click', () => dlg.close(''));
  $('form', dlg).addEventListener('submit', (e) => {
    const bad = nameProblem(lightGroups(), box.value, id);
    if (bad) { e.preventDefault(); $('.says', dlg).textContent = bad; box.focus(); }
  });
  document.body.append(dlg);
  dlg.showModal();
  box.select();
  const pick = await new Promise((done) => dlg.addEventListener('close', () => done(dlg.returnValue), { once: true }));
  dlg.remove();
  if (pick !== 'ok') return null;
  if (S.performing) { lockedToast(); return null; }
  if (S.show !== show) { toast('The show changed, so the group was not saved. Try again.', 'error'); return null; } // Undo, or another show
  return box.value.trim();
}

async function newLightGroup() {
  const picked = lightsPicked();
  if (!picked.length) { toast(onStageTab() ? 'Shift-click the lights for the group first' : 'Tick the lights for the group first, or Shift-click them on the preview'); return; }
  const start = suggestName(picked.map((f) => f.name));
  const name = await askGroupName(`New group of ${lightCount(picked.length)}`, nameProblem(lightGroups(), start) ? '' : start);
  if (!name) return;
  changeGroups(() => { S.show.lightGroups = [...lightGroups(), { id: uid('lg'), name, lights: picked.map((f) => f.id) }]; });
  toast(`Saved the group "${name}"`);
}

function lightGroupMenu(g, x, y) {
  const picked = lightsPicked(), same = groupOnly(g, idsOf(picked));
  openMenu(x, y, [
    { header: `${g.name} (${lightCount(g.lights.length)})` },
    { label: picked.length && !same ? `Change it to the ${lightCount(picked.length)} picked now` : 'Change it to the picked lights', disabled: !picked.length || same,
      run: () => { changeGroups(() => { g.lights = picked.map((f) => f.id); }); toast(`"${g.name}" is now ${lightCount(picked.length)}`); } },
    { label: 'Rename…', run: async () => { const name = await askGroupName('Rename the group', g.name, g.id); if (name && name !== g.name) changeGroups(() => { g.name = name; }); } },
    { label: 'Delete group', danger: true, run: () => { changeGroups(() => { S.show.lightGroups = lightGroups().filter((o) => o !== g); tidyGroups(S.show); }); toast(`Deleted the group "${g.name}". Its lights and looks stay as they are.`); } },
  ]);
}

// Clicks on a row of groups in the Scenes & FX editors or on the Stage tab. Returns true if it was one.
function onGroupBarClick(e) {
  const t = e.target, chip = t.closest('[data-lgroup]'), more = t.closest('[data-lgmenu]');
  if (t.closest('[data-lgnew]')) { newLightGroup(); return true; }
  const g = (chip || more) && lightGroups().find((x) => x.id === (chip ? chip.dataset.lgroup : more.dataset.lgmenu));
  if (!g) return false;
  if (more) { const r = more.getBoundingClientRect(); lightGroupMenu(g, r.left, r.bottom + 4); }
  else if (onStageTab()) pickStageGroup(g, addKey(e));
  else if (S.looksMode === 'scenes') pickSceneGroup(g, addKey(e));
  else pickEditorGroup(g, addKey(e));
  return true;
}

// A group clicked in a chase or an effect: run it on just those lights, or with Shift add them or take them out.
function pickEditorGroup(g, add) {
  const chase = S.looksMode === 'chases', it = work(S.looksMode); if (!it) return;
  const uses = chase && chaseUses(it), was = new Set(chase ? uses.keys() : it.fixtures);
  const can = new Set(S.show.fixtures.filter((f) => !chase || canChase(f, it.change, it.param)).map((f) => f.id));
  const some = { ...g, lights: g.lights.filter((id) => can.has(id)) };
  if (!some.lights.length) { toast(`None of the lights in "${g.name}" can do this`); return; }
  if (!add && groupOnly(some, was)) return;
  const now = clickGroup(some, was, add);
  mutate(() => {
    if (chase) setChaseLights(it, new Map([...now].map((id) => [id, uses.get(id) || 'whole'])));
    else it.fixtures = S.show.fixtures.filter((f) => now.has(f.id)).map((f) => f.id);
  }, { render: false, look: true });
  if (chase) { renderChaseList(); renderChaseEditor(); } else { renderEffectList(); renderEffectEditor(); }
}

let aimUndoPushed = false;
function aimScene(fx, target, phase) {
  const sc = S.looksMode === 'scenes' && workLook();
  if (!sc) { if (phase === 'start') toast('Select a scene to aim movers in it'); return; }
  if (phase === 'end') { aimUndoPushed = false; renderSceneEditor(); return; }
  if (!target) return;
  if (!aimUndoPushed) { pushUndo(); aimUndoPushed = true; }
  // every selected mover points at the same spot
  for (const t of sceneMovers(fx)) {
    const cur = scenePanTilt(sc, t);
    const live = readPanTilt(t, S.previewFrame || S.lastFrame);
    const pt = aimAt(t, target, S.show.stage, { pan: cur.pan ?? live.pan ?? 0.5, tilt: cur.tilt ?? live.tilt ?? 0.5 });
    setScenePanTilt(sc, t, pt.pan, pt.tilt);
  }
  markLookEdit();
  refreshFaderLabels(sc);
}

const isLiveOn = (id) => layersOf(id).some(([, L]) => L.releasedAt == null);
// Is the button on for everything picked (or at all, with nothing picked)?
const liveOnFor = (id, sel) => (sel ? covers(layersOf(id).map(([, L]) => L).filter((L) => L.releasedAt == null), sel, S.show.fixtures) : isLiveOn(id));

// Who is holding each flash button that is on: button id -> 'mouse', 'key', 'midi' or 'remote 3' (one phone).
const flashHolds = new Map();
function pressLive(id, by) {
  const b = buttonById(id); if (!b) return;
  const sel = modePick(b, liveSelection());
  if (sel && !sel.size) return;
  if (b.mode === 'flash') {
    if (!flashHolds.has(id) || !isLiveOn(id)) flashHolds.set(id, new Set()); // it went off some other way: start again
    flashHolds.get(id).add(by);
    fireLive(id, sel);
  }
  else if (liveOnFor(id, sel)) {
    if (!sel) releaseLive(id);
    else { for (const [key, L] of layersOf(id)) if (L.releasedAt == null) carveLayer(key, L, sel); markLiveDirty(); }
  } else fireLive(id, sel);
}
// Letting go turns the look off, whoever else is holding it.
function unpressLive(id) {
  flashHolds.delete(id);
  const b = buttonById(id); if (!b) return;
  if (b.mode === 'flash') releaseLive(id);
}
// A remote has gone (out of range, asleep, or the remote was turned off): it can't let go of its
// flash buttons any more, so do it here. A button someone else still holds stays on.
function dropHolds(by) {
  for (const [id, holds] of [...flashHolds]) {
    if (!holds.has(by)) continue;
    if (holds.size === 1) unpressLive(id); else holds.delete(by);
  }
}

let liveDirty = false;
function markLiveDirty() { liveDirty = true; }

function tap() {
  const r = tapTempo(S.taps, performance.now());
  S.taps = r.taps;
  S.beatAnchor = performance.now() / 1000;
  if (r.bpm) setTempo(r.bpm, { anchor: false });
  const t = $('#tap-btn'); if (t) { t.classList.add('hit'); setTimeout(() => t.classList.remove('hit'), 90); }
}

// Set the Live tempo (TAP, the BPM box or the remote's TAP). Chases and effects that follow tap tempo use it.
function setTempo(bpm, { anchor = true } = {}) {
  if (!Number.isFinite(bpm) || bpm <= 0) return;
  S.show.live.bpm = Math.max(20, Math.min(300, Math.round(bpm * 10) / 10));
  if (anchor) S.beatAnchor = performance.now() / 1000;
  markDirty();
  const inp = $('#live-bpm'); if (inp && document.activeElement !== inp) inp.value = S.show.live.bpm;
}

// Looks and frames hold 512 channels per universe. When the number of universes changes, make
// everything the engine is holding on to the new size (what's on stage stays as it is).
function fitUniverses() {
  let n = universeCount();
  for (const fx of S.show.fixtures) n = Math.max(n, universeOf(fx));
  const size = n * 512;
  if (S.look.length === size) return;
  const fit = (x) => (x && x.length !== size ? resizeLevels(x, size) : x);
  S.look = fit(S.look);
  S.lastFrame = fit(S.lastFrame);
  S.previewFrame = fit(S.previewFrame);
  const src = S.lightSource;
  if (src.from) src.from = fit(src.from);
  if (src.base) src.base = fit(src.base);
  if (src.blend) src.blend.from = fit(src.blend.from);
  if (S.sandbox) S.sandbox.held = fit(S.sandbox.held);
}

let lastSent = 0;
function lightingTick() {
  fitUniverses();
  chaseTick();
  const frame = computeLook();
  let changed = false;
  for (let i = 0; i < frame.length; i++) if (frame[i] !== S.lastFrame[i]) { changed = true; break; }
  const now = performance.now();
  if (changed || now - lastSent > 500) {
    // In the sandbox the rig holds the look it had when you went in (unless "Send to rig").
    const out = S.sandbox && !S.sandbox.toRig ? S.sandbox.held : frame;
    window.msp.sendDmxFrame(out);
    S.lastFrame = frame; // the virtual stage always shows what you're trying
    lastSent = now;
  }
}

// ---------------------------------------------------------------- sandbox

// The grand master and Blackout in what's going out now. House lights override both.
const sentAt = () => (houseAmount() >= 0.999 ? { master: 1, blackout: false } : { master: S.master, blackout: S.blackout });

function enterSandbox() {
  if (S.sandbox) return;
  S.sandbox = { snapshot: snapshot(), held: Uint8Array.from(S.lastFrame), heldAt: sentAt(), toRig: false, dirty: S.dirty, undo: [...S.undo] };
  $('#sandbox-rig').checked = false;
  updateSandboxUi();
  toast('Sandbox on: the rig is held, and nothing is kept unless you choose Keep changes');
}

function leaveSandbox(keep) {
  const sb = S.sandbox;
  if (!sb) return;
  S.sandbox = null;
  if (!keep) {
    releaseAllLive();
    S.layers.clear();
    S.show = fromSnapshot(sb.snapshot);
    S.undo = sb.undo; // the steps from before the sandbox: a full history has dropped some of them since
    S.redo = [];
    S.sceneCache.clear();
    S.sceneLive = false;
    S.dirty = sb.dirty; updateTitle();
    writeAutosave();
    showDraft();
    renderAll();
    if ($('#tab-scenes').classList.contains('active')) renderScenes();
    if ($('#tab-stage').classList.contains('active')) renderStage();
    toast('Sandbox changes thrown away');
  } else {
    toast(S.dirty ? 'Sandbox changes kept (save the show to store them)' : 'Sandbox off');
  }
  updateSandboxUi();
}

function updateSandboxUi() {
  const on = !!S.sandbox;
  document.body.classList.toggle('sandbox', on);
  $('#sandbox-bar').classList.toggle('hidden', !on);
  $('#sandbox-btn').classList.toggle('on', on);
  $('#sandbox-btn').classList.toggle('hidden', !on);
  $('#fx-sandbox').classList.toggle('on', on);
  $('#fx-sandbox').textContent = on ? 'Sandbox on: Keep or Throw away above' : 'Try in sandbox';
  if (on) $('#sandbox-msg').textContent = S.sandbox.toRig
    ? 'Try anything. The real lights follow what you do, but nothing is kept unless you choose Keep changes.'
    : 'Try anything. The rig is holding its last look, and only the virtual stage shows your changes.';
}

// ---------------------------------------------------------------- UI: cue list

function cueDuration(c) {
  if (isTimed(c)) return formatTime(Number(c.length), false);
  if (c.type === 'pause' || c.type === 'resume') return c.target && cueById(c.target) ? `→ ${cueById(c.target).number || ''}` : 'all';
  if (c.type !== 'audio') return c.fade ? `${c.fade}s fade` : '';
  const d = c.duration || 0;
  if (!d) return '';
  const end = c.endAt && c.endAt > 0 ? Math.min(c.endAt, d) : d;
  return formatTime(end - (c.startAt || 0), false);
}

function renderCueList() {
  const tb = $('#cuelist tbody');
  tb.innerHTML = cues().map((c) => {
    const sel = c.id === S.selectedCueId;
    const missing = c.type === 'audio' && S.missing.has(c.file);
    const typeLabel = { audio: 'Audio', light: 'Light', stop: 'Stop', pause: 'Pause', resume: 'Resume' }[c.type];
    const extra = c.type === 'light' ? `<span class="chip" style="background:${sceneInfo(c.sceneId).color};color:${textOn(sceneInfo(c.sceneId).color)}">${esc(sceneInfo(c.sceneId).name)}</span>${isTimed(c) && (c.events || []).length ? ` <span class="chip lt">+${c.events.length}</span>` : ''}`
      : c.type === 'audio' && (c.events || []).length ? `<span class="chip lt">${c.events.length} light${c.events.length === 1 ? '' : 's'}</span>` : '';
    const loopChip = hasTimeline(c) && c.loop ? ` <span class="chip loop" title="Loops ${loopCount(c) === Infinity ? 'until stopped' : `(plays ${loopCount(c)} times)`}">↻${loopCount(c) === Infinity ? '' : ` ×${loopCount(c)}`}</span>` : '';
    return `<tr data-id="${c.id}" class="${sel ? 'sel' : ''} ${missing ? 'missing' : ''} t-${c.type} ${c.color ? 'cc' : ''}" ${c.color ? `style="--cc:${esc(c.color)}"` : ''}>
      <td class="c-sb">${sel ? '▶' : ''}</td>
      <td class="c-num" title="Double-click to change the cue number">${esc(c.number)}</td>
      <td class="c-name">${esc(c.name)} ${extra}${loopChip} ${missing ? '<span class="warn">file missing</span>' : ''}</td>
      <td class="c-type">${typeLabel}</td>
      <td class="c-dur">${cueDuration(c)}</td>
      <td class="c-follow">${c.preWait > 0 ? `<span class="muted small" title="Pre-wait">⏱${c.preWait}s</span> ` : ''}${{ none: '', continue: '↓ with next', follow: '↓ after' }[c.follow || 'none']}${c.follow && c.follow !== 'none' && c.postWait > 0 ? ` +${c.postWait}s` : ''}</td>
      <td class="c-state"><div class="cstate"><div class="prog"><div class="bar"></div><span class="ptxt"></span></div><button class="cpause" data-pause="${c.id}" title="Pause / resume this cue (${esc(keymap.pauseCue && keymap.pauseCue[0] ? formatCombo(keymap.pauseCue[0], IS_MAC) : '')})">❚❚</button><button class="cstop" data-stop="${c.id}" title="Stop this cue (${esc(keymap.stopCue && keymap.stopCue[0] ? formatCombo(keymap.stopCue[0], IS_MAC) : '')})">■</button></div></td>
    </tr>`;
  }).join('');
  $('#drop-hint').style.display = cues().length ? 'none' : 'block';
  if (numEdit && cueById(numEdit.id)) editCueNumber(cueById(numEdit.id), numEdit); else numEdit = null;
  renderStandby();
  renderCueListStatus();
}

// Which cue is on standby: the marker in the cue list, the header and the Perform panel.
function renderStandby() {
  for (const tr of $$('#cuelist tbody tr')) {
    const sel = tr.dataset.id === S.selectedCueId;
    if (tr.classList.contains('sel') === sel) continue;
    tr.classList.toggle('sel', sel);
    $('.c-sb', tr).textContent = sel ? '▶' : '';
  }
  const sc = selectedCue();
  $('#standby-name').textContent = sc && !S.standbyEnd ? `${sc.number}  ${sc.name}` : '— end of list —';
  if (performPanel) performPanel.standby(S.standbyEnd ? null : sc);
  renderStandbyNote();
  const selRow = $(`#cuelist tr.sel`);
  if (selRow) selRow.scrollIntoView({ block: 'nearest' });
}

// Type a cue number straight into the cue list (double-click the number, or right-click → Change number).
// Numbers are labels like 1, 1.5 or 2A; they don't change the order of the list.
let numEdit = null; // { id, value, start, end } while a number is being typed (survives list redraws)
function editCueNumber(c, keep) {
  const td = $(`#cuelist tr[data-id="${c.id}"] .c-num`);
  if (!td) return;
  const inp = document.createElement('input');
  inp.className = 'numedit';
  inp.value = keep ? keep.value : String(c.number ?? '');
  inp.maxLength = 12;
  inp.setAttribute('aria-label', 'Cue number');
  td.textContent = '';
  td.appendChild(inp);
  numEdit = { id: c.id, value: inp.value };
  inp.focus();
  if (keep && keep.start != null) inp.setSelectionRange(keep.start, keep.end); else inp.select();
  let done = false;
  const finish = (save) => {
    if (done) return; done = true;
    numEdit = null;
    const v = inp.value.trim();
    if (save && v !== String(c.number ?? '')) {
      const clash = cues().find((x) => x.id !== c.id && String(x.number).trim() === v && v !== '');
      mutate(() => { c.number = v; });
      if (clash) toast(`Cue ${v} is used twice (${clash.name})`, 'error');
    } else renderCueList();
  };
  inp.addEventListener('input', () => { numEdit = { id: c.id, value: inp.value, start: inp.selectionStart, end: inp.selectionEnd }; });
  inp.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') { e.preventDefault(); finish(true); }
    else if (e.key === 'Escape') { e.preventDefault(); finish(false); }
    else if (e.key === 'Tab') {
      // Tab / Shift+Tab: save and move on to the next / previous cue's number.
      e.preventDefault();
      const nxt = cues()[cueIndex(c.id) + (e.shiftKey ? -1 : 1)];
      finish(true);
      if (nxt) { S.selectedCueId = nxt.id; S.standbyEnd = false; renderAll(); editCueNumber(nxt); }
    }
  });
  inp.addEventListener('blur', () => { if (inp.isConnected) finish(true); });
  inp.addEventListener('mousedown', (e) => e.stopPropagation());
  inp.addEventListener('dblclick', (e) => e.stopPropagation());
}

// Number every cue 1, 2, 3… in list order.
function renumberCues() {
  mutate(() => { cues().forEach((c, i) => { c.number = String(i + 1); }); });
  toast('Cues numbered 1 to ' + cues().length);
}

// The standby cue's note, under its name in the header (the whole note shows on hover).
function renderStandbyNote() {
  const sc = selectedCue();
  const note = sc && !S.standbyEnd ? String(sc.notes || '').trim() : '';
  const el = $('#standby-note');
  el.textContent = note.replace(/\s*\n\s*/g, ' · ');
  el.title = note;
  el.classList.toggle('hidden', !note);
}

function renderCueListStatus() {
  for (const tr of $$('#cuelist tbody tr')) {
    const id = tr.dataset.id;
    const run = S.runs.get(id);
    const bar = $('.bar', tr), txt = $('.ptxt', tr);
    tr.classList.toggle('running', !!run);
    tr.classList.toggle('paused', !!run && !!run.paused);
    const pb = $('.cpause', tr); if (pb) setText(pb, run && (run.paused || run.pausing) ? '▶' : '❚❚');
    tr.classList.toggle('waiting', !run && (waitLeft(id, 'pre') != null || waitLeft(id, 'post') != null));
    tr.classList.toggle('flash', flashing.has(id));
    if (run) {
      const { pos, pass } = audio.state(run);
      const c = cueById(id);
      const st = c.startAt || 0;
      const frac = (pos - st) / Math.max(0.01, run.end - st);
      bar.style.width = `${Math.max(0, Math.min(1, frac)) * 100}%`;
      const lp = loopLabel(run.count, pass);
      setText(txt, `${run.paused ? '❚❚ ' : ''}${lp ? `${lp}  ` : ''}${formatTime(pos, false)} / -${formatTime(run.end - pos, false)}`);
    } else if (waitLeft(id, 'pre') != null) {
      bar.style.width = '0'; setText(txt, `pre-wait ${waitLeft(id, 'pre').toFixed(1)} s`);
    } else if (waitLeft(id, 'post') != null) {
      bar.style.width = '0'; setText(txt, `next in ${waitLeft(id, 'post').toFixed(1)} s`);
    } else if (S.loadingCues.has(id)) {
      bar.style.width = '0'; setText(txt, 'loading…');
    } else { bar.style.width = '0'; setText(txt, flashing.has(id) ? 'fired' : ''); }
  }
}

// ---------------------------------------------------------------- UI: inspector

// Keep the cue info fields in step while a waveform handle is dragged (without rebuilding the panel).
function syncInspectorTrim(c) {
  const set = (f, v) => { const el = $(`#inspector [data-f="${f}"]`); if (el && document.activeElement !== el) el.value = v; };
  set('volumeDb', c.volumeDb);
  set('fadeIn', c.fadeIn || 0);
  set('fadeOut', c.fadeOut || 0);
  set('startAt', formatTime(c.startAt || 0));
  set('endAt', c.endAt ? formatTime(c.endAt) : '');
}

// The cue in Cue info and the timeline is the standby cue, but standby can move while you're part-way
// through a change there (an auto-follow, or GO from the remote or MIDI). They then keep the cue they
// show until you're done: the change goes to that cue, and the keys you type don't turn into shortcuts.
let shownCueId = null;   // the cue drawn there
let panelsHeld = false;  // true: there's something newer to draw
let pointerHeld = false;
let finishingEdit = false;
const editedCue = () => (panelsHeld ? cueById(shownCueId) : selectedCue());
function editingCue() {
  if (timeline.drag || !$('#ctxmenu').classList.contains('hidden')) return true;
  const el = document.activeElement;
  return !!el && el.matches('#inspector :is(input, select, textarea), #tl-events :is(input, select), #tl-length, #tl-value input') && el.getClientRects().length > 0;
}
// hold: standby moved without you choosing a cue here, so wait if you're in the middle of something.
function renderCuePanels(hold) {
  // In Perform the cue info and timeline aren't on screen (they're redrawn when you go back to Edit).
  if (S.performing) { panelsHeld = false; return; }
  if (finishingEdit) return; // drawn below, once what was typed is in
  if (hold && editingCue()) { panelsHeld = true; return; }
  if (shownCueId !== S.selectedCueId && editingCue()) {
    panelsHeld = true; // what you were typing belongs to the cue it was typed for
    finishingEdit = true;
    try { document.activeElement?.blur(); } finally { finishingEdit = false; }
  }
  panelsHeld = false;
  renderInspector();
  renderTimelinePanel();
}
// Done with a change: draw what was waiting. After the current click, so a button you press still gets it.
function catchUpPanels() {
  if (panelsHeld) setTimeout(() => { if (panelsHeld && !pointerHeld && !editingCue()) renderCuePanels(); });
}
function wireCuePanels() {
  window.addEventListener('pointerdown', () => { pointerHeld = true; }, true);
  for (const ev of ['pointerup', 'pointercancel', 'change']) window.addEventListener(ev, () => { pointerHeld = false; catchUpPanels(); }, true);
  window.addEventListener('focusout', catchUpPanels, true);
}

function renderInspector() {
  const el = $('#inspector');
  const c = editedCue();
  shownCueId = c ? c.id : null;
  if (!c) { el.innerHTML = '<div class="empty">Select a cue</div>'; return; }
  const followSel = `<label>Then <select data-f="follow">
      <option value="none" ${c.follow === 'none' ? 'selected' : ''}>Wait for GO</option>
      <option value="continue" ${c.follow === 'continue' ? 'selected' : ''}>Auto-continue (fire next with this)</option>
      <option value="follow" ${c.follow === 'follow' ? 'selected' : ''}>Auto-follow (fire next when this ends)</option>
    </select></label>`;
  let body = '';
  if (c.type === 'audio') {
    const rate = S.show.settings.audio.ltcRate;
    const tcOk = parseTimecode(c.timecode?.start, rate) != null;
    body = `
      <div class="file">${esc(IS_WEB ? basename(c.file) : c.file)} <button data-act="reveal" class="link lighting-only">Show in Finder</button> <button data-act="relink" class="link">Replace file…</button></div>
      <div class="grid">
        <label>Volume <input data-f="volumeDb" type="number" step="0.5" min="-60" max="12" value="${c.volumeDb}" class="num" /> dB</label>
        <label>Fade in <input data-f="fadeIn" type="number" step="0.1" min="0" value="${c.fadeIn}" class="num" /> s</label>
        <label title="Fades out before the end point">Fade out <input data-f="fadeOut" type="number" step="0.1" min="0" value="${c.fadeOut || 0}" class="num" /> s</label>
        <label>Start at <input data-f="startAt" data-time type="text" value="${formatTime(c.startAt)}" class="tm" /></label>
        <label>End at <input data-f="endAt" data-time type="text" value="${c.endAt ? formatTime(c.endAt) : ''}" placeholder="end" class="tm" /></label>
      </div>
      <div class="grid">
        <label title="Play from Start to End, then jump back to Start and play again"><input data-f="loop" type="checkbox" ${c.loop ? 'checked' : ''}/> Loop</label>
        <label title="How many times it plays in all. Leave blank to loop until you stop it (or choose End loop).">Play <input data-f="loopTimes" type="number" step="1" min="2" value="${c.loopTimes || ''}" placeholder="∞" class="num" ${c.loop ? '' : 'disabled'}/> times</label>
        <span class="muted">${c.loop ? (loopCount(c) === Infinity ? 'Loops until stopped' : `Plays ${loopCount(c)} times, then ends`) : ''}</span>
      </div>
      <div class="grid lighting-only">
        <label><input data-f="timecode.enabled" type="checkbox" ${c.timecode?.enabled ? 'checked' : ''}/> Send SMPTE LTC</label>
        <label>TC at file start <input data-f="timecode.start" type="text" value="${esc(c.timecode?.start || '')}" class="tc ${tcOk ? '' : 'bad'}" /></label>
        <span class="muted">${audio.ltcEnabled ? `LTC on output ${S.show.settings.audio.ltcCh}, ${LTC_RATES[rate].label}` : 'LTC output is off (Settings)'}</span>
      </div>
      <div class="grid lighting-only">
        <label title="Used for the Beat / Bar snap grid and for timeline chases that follow the song">Song tempo <input data-f="bpm" type="number" step="0.1" min="20" max="300" value="${c.bpm || ''}" placeholder="${liveBpm()}" class="num" /> BPM
          <button data-act="bpm-detect" title="Work out the tempo from the audio (and where the first beat is)">Detect</button>
          <button data-act="bpm-x2" title="Double it (the detected tempo was half time)" ${c.bpm ? '' : 'disabled'}>×2</button><button data-act="bpm-half" title="Halve it (the detected tempo was double time)" ${c.bpm ? '' : 'disabled'}>÷2</button></label>
        <label title="Where the first downbeat is, so the grid lines up with the music">First beat at <input data-f="beatStart" data-time type="text" value="${formatTime(c.beatStart || 0)}" class="tm" /></label>
      </div>`;
  } else if (c.type === 'light') {
    body = `<div class="grid">
        <label>Look <select data-f="sceneId">${sceneOptions(c.sceneId)}</select></label>
        <label>Fade <input data-f="fade" type="number" step="0.1" min="0" value="${c.fade}" class="num" /> s</label>
        <label class="lighting-only" title="How long the cue plays along its timeline. Leave it blank for a plain fade to the look.">Length <input data-f="length" data-time type="text" value="${isTimed(c) ? formatTime(c.length) : ''}" placeholder="none" class="tm" /></label>
        ${isTimed(c) ? `<label title="Start again from the top when it reaches the end"><input data-f="loop" type="checkbox" ${c.loop ? 'checked' : ''}/> Loop</label>
        <label title="How many times it plays in all. Leave blank to loop until you stop it (or choose End loop).">Play <input data-f="loopTimes" type="number" step="1" min="2" value="${c.loopTimes || ''}" placeholder="∞" class="num" ${c.loop ? '' : 'disabled'}/> times</label>` : ''}
      </div>
      <p class="muted">${isTimed(c) ? 'Fades the stage to this look, then plays the looks, chases, effects and automation on its timeline. At the end the lights stay as they are until the next lighting change.' : 'Fades the stage to this look. It takes over from any song timeline that is running.<span class="lighting-only"> Give it a Length to play more looks and automation along a timeline.</span>'}</p>`;
  } else if (isControlCue(c)) {
    const act = stopAction(c);
    const targets = cues().filter(hasTimeline);
    const tgt = c.target && cueById(c.target);
    body = `<div class="grid">
        <label title="Which cue it works on">Target <select data-f="target">
          <option value="" ${!c.target ? 'selected' : ''}>All audio</option>
          ${targets.map((x) => `<option value="${x.id}" ${x.id === c.target ? 'selected' : ''}>${esc(x.number)}  ${esc(x.name)}</option>`).join('')}
          ${c.target && !tgt ? '<option value="" selected>(deleted cue)</option>' : ''}
        </select></label>
        <label title="${act === 'stop' ? 'Fades the audio out, then stops it' : act === 'pause' ? 'Fades the audio down, then pauses it (0 = pause at once)' : 'Fades the audio back up as it carries on (0 = at full straight away)'}">${act === 'resume' ? 'Fade in' : 'Fade out'} <input data-f="fade" type="number" step="0.1" min="0" value="${Number(c.fade) || 0}" class="num" /> s</label>
      </div>
      <p class="muted">${esc(stopCueSummary(c))}</p>`;
  }
  el.innerHTML = `
    <div class="insp-head">
      <input data-f="number" class="cnum" value="${esc(c.number)}" title="Cue number" />
      <input data-f="name" class="cname" value="${esc(c.name)}" />
      <button data-act="cue-color" class="cue-color-btn" title="Cue colour (shows in the cue list and on the remote)"><span class="msw ${c.color ? '' : 'none'}" style="${c.color ? `background:${esc(c.color)}` : ''}"></span><span class="lbl">Colour</span></button>
      <button data-act="dup-cue" title="Duplicate this cue (${esc(keymap.duplicateCue && keymap.duplicateCue[0] ? formatCombo(keymap.duplicateCue[0], IS_MAC) : '')})" class="dup-btn">⧉<span class="lbl"> Duplicate</span></button>
    </div>
    <label class="notes" title="Notes for this cue. The standby cue's notes show under STANDBY at the top.">Notes <textarea data-f="notes" rows="2" placeholder="Reminders for this cue (shown under Standby)">${esc(c.notes || '')}</textarea></label>
    ${body}
    <div class="grid">
      <label title="How long to wait after GO before this cue starts">Pre-wait <input data-f="preWait" type="number" step="0.1" min="0" value="${c.preWait || 0}" class="num" /> s</label>
      ${followSel}
      <label title="With Auto-continue: how long after this cue starts the next one fires. With Auto-follow: how long after it ends.">Post-wait <input data-f="postWait" type="number" step="0.1" min="0" value="${c.postWait || 0}" class="num" ${(c.follow || 'none') === 'none' ? 'disabled' : ''}/> s</label>
    </div>`;
}

function sceneOptions(selected, withBlackout = true) {
  const opts = S.show.scenes.map((s, i) => `<option value="${s.id}" ${s.id === selected ? 'selected' : ''}>${i < 9 ? `${i + 1}. ` : ''}${esc(s.name)}</option>`);
  if (withBlackout) opts.push(`<option value="__blackout" ${selected === '__blackout' ? 'selected' : ''}>Blackout</option>`);
  return opts.join('');
}

function setPath(obj, path, value) {
  const parts = path.split('.');
  let o = obj;
  for (let i = 0; i < parts.length - 1; i++) { o[parts[i]] = o[parts[i]] || {}; o = o[parts[i]]; }
  o[parts[parts.length - 1]] = value;
}

function onInspectorChange(e) {
  const t = e.target;
  const f = t.dataset.f;
  const c = editedCue();
  if (!f || !c) return;
  let v;
  if (t.type === 'checkbox') v = t.checked;
  else if (t.dataset.time !== undefined) {
    v = t.value.trim() === '' ? 0 : parseTime(t.value);
    if (isNaN(v)) { toast('Use m:ss.xx or seconds', 'error'); renderInspector(); return; }
  } else if (f === 'loopTimes') v = t.value.trim() === '' ? 0 : Math.max(0, Math.floor(Number(t.value) || 0));
  else if (t.type === 'number') v = Number(t.value);
  else v = t.value;
  if (f === 'length') v = Math.min(86400, v);
  mutate(() => {
    const autoStopName = isControlCue(c) && c.name === stopCueName(c);
    setPath(c, f, v);
    if (f === 'sceneId' && c.type === 'light' && (c.name === 'Lights' || S.show.scenes.some((s) => s.name === c.name) || c.name === 'Blackout')) {
      c.name = sceneInfo(v).name;
    }
    if (f === 'target' && (autoStopName || !c.name)) {
      c.name = stopCueName(c);
    }
  });
  const run = S.runs.get(c.id);
  if (f === 'length') syncRunLength(c);
  if (run && f === 'volumeDb') audio.setVolume(run, v);
  if (run && (f === 'fadeIn' || f === 'fadeOut')) audio.setEnvelope(run, { fadeIn: c.fadeIn, fadeOut: c.fadeOut });
  if (run && (f === 'loop' || f === 'loopTimes')) audio.setLoop(run, c);
}

// ---------------------------------------------------------------- UI: timeline panel

function renderTimelinePanel() {
  const c = editedCue();
  shownCueId = c ? c.id : null;
  const panel = $('#timeline-panel');
  const timed = isTimed(c), isAudio = timed || (c && c.type === 'audio'); // has a timeline to edit
  panel.classList.toggle('disabled', !isAudio);
  panel.classList.toggle('timed', timed);
  $('#tl-give-length').classList.toggle('hidden', !c || c.type !== 'light' || timed || IS_WEB);
  $('#tl-view [data-view="wave"]').textContent = c && c.type !== 'audio' && !IS_WEB ? 'Timeline' : 'Waveform';
  if (timed && document.activeElement !== $('#tl-length')) $('#tl-length').value = formatTime(c.length);
  if (!S.tlScene || (!S.tlSceneUser && S.tlScene === '__blackout' && S.show.scenes.length) || !refExists(S.tlScene)) {
    S.tlScene = S.show.scenes[0] ? S.show.scenes[0].id : '__blackout';
  }
  $('#tl-scene').innerHTML = refOptions(S.tlScene);
  applyTimelineSnap();
  if (!isAudio) {
    $('#tl-title').textContent = c ? `${c.number} ${c.name}` : (IS_WEB ? 'Waveform' : 'Lighting timeline');
    timeline._cueId = null;
    timeline.setCue(c ? blankTimelineFor(c) : { peaks: null, duration: 0, events: [] });
    $('#tl-events tbody').innerHTML = '';
    $('#tl-events-scroll').classList.add('empty');
    return;
  }
  $('#tl-title').textContent = `${IS_WEB ? 'Waveform' : tlView === 'auto' ? 'Automation' : 'Lighting timeline'}: ${c.number} ${c.name}`;
  const peaks = timed ? null : audio.peaks.get(c.file);
  const sameCue = timeline._cueId === c.id;
  timeline._cueId = c.id;
  timeline.selectedId = S.selectedEventId;
  timeline.cursor = S.cursor.get(c.id) || 0;
  timeline.setCue({
    peaks, duration: timed ? Number(c.length) : (peaks && peaks.duration) || c.duration || 0, events: cueEvents(c),
    info: eventInfo, startAt: c.startAt, endAt: c.endAt, fadeIn: c.fadeIn, fadeOut: c.fadeOut, volumeDb: c.volumeDb, keepView: sameCue,
    volAuto: timed ? null : c.volAuto, lane: editedLane(c), silent: timed,
    hint: !timed || IS_WEB ? '' : tlView === 'auto' ? 'Double-click here, or use + Lighting line… on the left, to draw a line'
      : (c.events || []).length ? '' : 'Double-click to add a look, chase or effect · right-click to automate',
  });
  renderEventTable();
  renderAutoList();
}

// Stop / pause / resume / light cues have no audio: an empty timeline as long as the cue's fade.
function blankTimelineFor(c) {
  const fade = Math.max(0, Number(c.fade) || 0);
  if (c.type === 'light') {
    const i = sceneInfo(c.sceneId);
    return { peaks: null, events: [], duration: Math.max(1, fade), blank: { ramp: fade > 0 ? 'up' : 'none', color: i.color, label: fade > 0 ? `Fades to ${i.name} over ${fade} s` : `Cuts to ${i.name}` } };
  }
  const act = stopAction(c);
  if (act === 'stop') return { peaks: null, events: [], duration: Math.max(1, fade), blank: { ramp: fade > 0 ? 'down' : 'none', color: '#e74c3c', label: stopCueName(c) + (fade > 0 ? `: ${fade} s fade out` : ': stops at once') } };
  const verb = act === 'pause' ? `: ${fade} s fade down, then pauses` : `: ${fade} s fade back up`;
  return { peaks: null, events: [], duration: Math.max(1, fade), blank: { ramp: fade > 0 ? (act === 'pause' ? 'down' : 'up') : 'none', color: '#d4a800', label: stopCueName(c) + (fade > 0 ? verb : act === 'pause' ? ': pauses at once' : ': carries on at once') } };
}

// ---------------------------------------------------------------- UI: automation
// Volume points sit on the waveform's volume line. Lighting lines have their own tab beside
// Waveform, one line on the canvas at a time, so the song's timeline doesn't fill up.

const LANE_COLORS = { bright: '#f5d33c', red: '#ff5a4d', green: '#4fd16a', blue: '#5b9bff', white: '#f2f2ec', amber: '#ffb03a', uv: '#a06bff', pan: '#4fd6d0', tilt: '#ff8ad1' };
const laneColor = (l) => LANE_COLORS[String(l.param).toLowerCase()] || '#d4a800';
const laneById = (c, id) => ((c && c.lightAuto) || []).find((l) => l.id === id);
// The lighting line on the canvas now, or null (Waveform tab, or Volume picked in the Automation tab).
function editedLane(c) {
  if (tlView !== 'auto' || IS_WEB || (S.autoLane === 'volume' && !isTimed(c))) return null;
  const l = laneById(c, S.autoLane) || (c.lightAuto || [])[0];
  return l ? { ...l, label: laneName(l, S.show.fixtures), color: laneColor(l) } : null;
}
function renderAutoList() {
  const c = editedCue();
  if (!hasTimeline(c) || IS_WEB) return;
  const cur = timeline.lane ? timeline.lane.id : 'volume';
  const row = (id, name, color, n) => `<div class="al-row ${id === cur ? 'on' : ''}" data-lane="${esc(id)}"><button class="al-pick" title="${esc(name)}"><span class="swatch" style="background:${color};margin:0"></span><span class="nm">${esc(name)}</span><span class="n">${n || ''}</span></button>${id === 'volume' ? '' : '<button class="al-del" title="Delete this line">✕</button>'}</div>`;
  $('#auto-list').innerHTML = (isTimed(c) ? '' : row('volume', 'Volume', '#8cd2ff', (c.volAuto || []).length))
    + (c.lightAuto || []).map((l) => row(l.id, laneName(l, S.show.fixtures), laneColor(l), l.points.length)).join('')
    + '<button class="al-add">+ Lighting line…</button>';
}
// Pick what a new lighting line moves: which lights, then brightness or one of their channels.
function addLaneMenu(x, y, at) {
  if (!S.show.fixtures.length) { toast('Add your lights in Patch first', 'error'); return; }
  openMenu(x, y, [{ header: 'Automate which lights?' }, ...autoTargets(S.show.fixtures).map((tg) => ({
    label: tg.label,
    run: () => openMenu(x, y, [{ header: tg.label }, ...autoParams(tg.target, S.show.fixtures).map((p) => ({
      label: p === 'bright' ? 'Brightness' : p, swatch: laneColor({ param: p }), run: () => openLane(tg.target, p, at),
    }))]),
  }))]);
}
// Show the line for these lights and this parameter, making it if this song hasn't got one. `at`: a first point there.
function openLane(target, param, at) {
  const c = editedCue(); if (!hasTimeline(c)) return;
  let l = (c.lightAuto || []).find((o) => o.target === target && o.param === param);
  if (!l || (at != null && !l.points.length)) {
    mutate(() => {
      if (!l) { l = { id: uid('la'), target, param, points: [] }; c.lightAuto = [...(c.lightAuto || []), l]; }
      if (at != null) l.points = [{ t: Math.round(at * 1000) / 1000, v: param === 'bright' ? 1 : laneStartValue(l) }];
    }, { render: false });
  }
  S.autoLane = l.id;
  setTlView('auto');
  renderCueList();
}
// A channel line starts from what that channel is at now, so adding it doesn't make the lights jump.
function laneStartValue(l) {
  const fx = laneFixtures(l, S.show.fixtures)[0];
  const i = fx ? fixtureChannels(fx).indexOf(l.param) : -1;
  return i < 0 ? 0 : Math.max(0, Math.min(255, S.look[dmxIndex(fx, i)] || 0)) / 255;
}
function deleteLane(id) {
  const c = editedCue(), l = laneById(c, id); if (!l) return;
  mutate(() => { c.lightAuto = c.lightAuto.filter((x) => x.id !== id); });
  toast(`Deleted "${laneName(l, S.show.fixtures)}" (Undo brings it back)`);
}
// Put new points on the line being edited (one undo step) and on the song if it's playing.
function setPoints(points, { volumeDb } = {}) {
  const c = editedCue(); if (!c) return;
  const lane = timeline.lane && laneById(c, timeline.lane.id);
  if (!lane && isTimed(c)) return; // a lighting cue has no volume line
  mutate(() => {
    if (lane) lane.points = points;
    else { c.volAuto = points; if (volumeDb != null) c.volumeDb = volumeDb; }
  }, { render: false });
  if (!lane) syncRunVolume(c);
  if (lane) claimLights(c);
  renderTimelinePanel(); renderCueList();
  if (volumeDb != null) syncInspectorTrim(c);
}
// A lighting cue's length changed (or was taken away) while it plays.
function syncRunLength(c) {
  const run = c && S.runs.get(c.id); if (!run || !run.silent) return;
  if (!isTimed(c) || !audio.setLength(run, Number(c.length))) audio.stop(run);
}
function syncRunVolume(c) {
  const run = c && S.runs.get(c.id); if (!run || run.stopping || run.silent) return;
  audio.setVolume(run, Number(c.volumeDb) || 0);
  audio.setAutomation(run, c.volAuto);
}
// A playing song that has just been given its first lighting starts running the lights.
function claimLights(c) {
  if (hasLights(c) && S.lightSource.type !== 'timeline' && S.runs.get(c.id)) S.lightSource = { type: 'timeline', cueId: c.id, base: Float32Array.from(S.look) };
}
function addAutoPoint(p) {
  const pts = timeline.points.map((q) => ({ ...q }));
  let volumeDb;
  // From a cue that's silent: its volume goes to 0 dB with the new point holding it silent.
  if (!timeline.lane && !(editedCue().volumeDb > -60)) { volumeDb = 0; p = { ...p, db: SILENT }; }
  const i = addPoint(pts, p);
  setPoints(pts, { volumeDb });
  timeline.selPoint = i; S.selectedEventId = null; S.focus = 'timeline';
  timeline.draw();
  return i;
}
function deletePoint(i) { setPoints(timeline.points.filter((_, k) => k !== i)); timeline.selPoint = -1; timeline.draw(); }
function setPointValue(i, val) { setPoints(timeline.points.map((q, k) => (k === i ? { ...q, ...val } : { ...q }))); }

// Type an exact value for a point, in a small box beside it.
function typePointValue(i) {
  const p = timeline.points[i]; if (!p) return;
  const lane = timeline.lane, base = Number(editedCue().volumeDb) || 0;
  const max = !lane ? 12 : lane.param === 'bright' ? 100 : 255;
  let host = $('#tl-value'); if (host) host.remove();
  host = document.createElement('span'); host.id = 'tl-value';
  const [x, y] = timeline.pointXY(p), cv = timeline.canvas;
  host.style.left = `${cv.offsetLeft + Math.max(4, Math.min(timeline.w - 80, x - 30))}px`; host.style.top = `${Math.max(24, y - 32)}px`;
  $('#tl-wrap').appendChild(host);
  editNumber(host, {
    value: lane ? Math.round(p.v * max) : p.db <= -100 ? -60 : Math.round((base + p.db) * 10) / 10, min: lane ? 0 : -60, max, step: lane ? 1 : 0.5, width: 72,
    onSet: (n) => setPointValue(i, lane ? { v: n / max } : { db: n <= -60 ? SILENT : n - base }),
  });
  new MutationObserver((_, mo) => { if (!host.querySelector('input')) { mo.disconnect(); host.remove(); } }).observe(host, { childList: true });
}

function pointMenu(i, at) {
  const lane = timeline.lane, base = Number(editedCue().volumeDb) || 0;
  const presets = !lane ? [['0 dB', { db: -base }], ['Silent', { db: SILENT }]]
    : lane.param === 'bright' ? [['100%', { v: 1 }], ['50%', { v: 0.5 }], ['0%', { v: 0 }]] : [['255', { v: 1 }], ['0', { v: 0 }]];
  openMenu(at.x, at.y, [
    { label: 'Type a value…', run: () => typePointValue(i) },
    ...presets.map(([label, v]) => ({ label: `Set to ${label}`, run: () => setPointValue(i, v) })),
    '-',
    { label: 'Delete point', danger: true, run: () => deletePoint(i) },
    { label: lane ? 'Delete all points on this line' : 'Clear volume automation', danger: true, run: () => setPoints([]) },
  ]);
}
// Right-click on the line (or, on a lighting line, anywhere over the waveform).
function lineMenu(p, at) {
  const c = editedCue(), lane = timeline.lane, pts = timeline.points;
  if (!lane && isTimed(c)) {
    openMenu(at.x, at.y, [
      { header: 'Lighting' },
      { label: `Add "${refInfo(S.tlScene).name}" here`, run: () => addEventAt(p.t) },
      '-',
      { label: 'Automate brightness from here', run: () => openLane('all', 'bright', p.t) },
      { label: 'Automate other lighting…', run: () => addLaneMenu(at.x, at.y, p.t) },
    ]);
    return;
  }
  const dip = (ramp, hold) => {
    const val = (t, low) => (lane ? { t, v: (pts.length ? valueAt(pts, t) : 1) * (low ? 0.25 : 1) }
      : { t, db: Math.max(SILENT, 20 * Math.log10(Math.max(1e-6, volAutoGain(pts, t))) - (low ? 12 : 0)) });
    setPoints(addDip(pts, { t: p.t, hold, ramp, duration: timeline.duration, make: val }));
  };
  openMenu(at.x, at.y, [
    { header: lane ? lane.label : 'Volume' },
    { label: lane ? 'Add point here' : 'Add volume point here', run: () => addAutoPoint(p) },
    ...(!lane ? [{ label: 'Dip the volume here (−12 dB for 4 s)', disabled: !(c.volumeDb > -60), run: () => dip(1, 4) }]
      : lane.param === 'bright' ? [{ label: 'Dip here (to a quarter for 4 s)', run: () => dip(1, 4) }] : []),
    ...(pts.length ? [{ label: lane ? 'Delete all points on this line' : 'Clear volume automation', danger: true, run: () => setPoints([]) }] : []),
    ...(!lane && !IS_WEB ? ['-', { label: 'Automate brightness from here', run: () => openLane('all', 'bright', p.t) }, { label: 'Automate other lighting…', run: () => addLaneMenu(at.x, at.y, p.t) }] : []),
  ]);
}
// Right-click on a look, chase or effect on the timeline.
function eventMenu(ev, at) {
  openMenu(at.x, at.y, [
    { header: eventInfo(ev).name },
    { label: 'Automate brightness from here', run: () => openLane('all', 'bright', ev.time) },
    { label: 'Automate other lighting…', run: () => addLaneMenu(at.x, at.y, ev.time) },
    ...(isLayer(ev) ? [{ label: 'Same fade in and fade out', checked: blockFades(ev).linked, run: () => toggleFadeLink(ev) }] : []),
    '-',
    { label: 'Delete', danger: true, key: keymap.deleteItem && keymap.deleteItem[0] ? formatCombo(keymap.deleteItem[0], IS_MAC) : '', run: () => deleteEvent(ev.id) },
  ]);
}

function applyTimelineSnap() {
  const c = editedCue();
  const g = S.tlGrid;
  let step = 0;
  if (S.tlSnap) {
    const bpm = Number(c && c.bpm) || liveBpm();
    step = g === 'beat' ? beatSeconds(bpm) : g === 'bar' ? beatSeconds(bpm) * 4 : Number(g) || 0.5;
  }
  timeline.snapStep = step;
  timeline.gridOrigin = (c && Number(c.beatStart)) || 0;
  $('#tl-snap').checked = S.tlSnap;
  $('#tl-grid').value = g;
}

const LINK_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2"/></svg>';
// Link a block's fades (one time for both ends) or let them be set separately.
function toggleFadeLink(ev) {
  mutate(() => { if (blockFades(ev).linked) ev.fadeOut = blockFades(ev).fadeIn; else delete ev.fadeOut; }, { render: false });
  renderTimelinePanel();
}

function renderEventTable() {
  const c = editedCue();
  if (!hasTimeline(c)) return;
  const evs = [...(c.events || [])].sort((a, b) => a.time - b.time);
  // no lighting on this cue yet: no empty table under the waveform
  $('#tl-events-scroll').classList.toggle('empty', !evs.length);
  $('#tl-events tbody').innerHTML = evs.map((ev) => {
    const info = eventInfo(ev);
    const layer = isLayer(ev);
    return `<tr data-ev="${ev.id}" class="${ev.id === S.selectedEventId ? 'sel' : ''}">
      <td><input data-ef="time" value="${formatTime(ev.time)}" class="tm" /></td>
      <td><span class="swatch" style="background:${info.color}"></span><select data-ef="ref">${refOptions(refOfEvent(ev))}</select></td>
      <td><input data-ef="fade" type="number" min="0" step="0.1" value="${ev.fade}" class="num" /></td>
      <td>${layer ? `<button data-act="link-fades" class="fade-link ${blockFades(ev).linked ? 'on' : ''}" aria-pressed="${blockFades(ev).linked}" title="${blockFades(ev).linked ? 'Linked: both fades are the same, and changing one changes both. Click to set them separately.' : 'Click to link the fades (fade out becomes the same as fade in)'}">${LINK_ICON}</button><input data-ef="fadeOut" type="number" min="0" step="0.1" value="${blockFades(ev).fadeOut}" class="num" />` : ''}</td>
      <td>${layer ? `<input data-ef="length" type="number" min="0.1" step="0.1" value="${ev.length}" class="num" />` : '<span class="muted">until next</span>'}</td>
      <td><button data-act="del-ev" class="link">Delete</button> <button data-act="jump-ev" class="link">Go to</button></td>
    </tr>`;
  }).join('') || '<tr><td colspan="6" class="muted">No lighting yet. Pick a look, chase or effect and double-click the waveform, press M, or arm ● Rec and hit 1-9 while the song plays.</td></tr>';
}

// Apply a ref ('scene id' | '__blackout' | 'chase:id' | 'fx:id') to a timeline event.
function setEventRef(ev, ref, cue) {
  delete ev.sceneId; delete ev.kind; delete ev.refId;
  if (ref.startsWith('chase:') || ref.startsWith('fx:')) {
    ev.kind = ref.startsWith('chase:') ? 'chase' : 'effect';
    ev.refId = ref.slice(ref.indexOf(':') + 1);
    if (!(Number(ev.length) > 0)) {
      // default block: 8 beats of the song's tempo, or 8 s
      const bpm = Number(cue && cue.bpm) || liveBpm();
      ev.length = Math.round(beatSeconds(bpm) * 8 * 100) / 100;
    }
  } else {
    ev.sceneId = ref;
    delete ev.length;
    delete ev.fadeOut;
  }
}

function addEventAt(time, ref) {
  const c = editedCue();
  if (!hasTimeline(c)) return;
  const r = ref || S.tlScene || (S.show.scenes[0] && S.show.scenes[0].id);
  if (!r || (!refExists(r))) { toast('Create a look in the Scenes & FX tab first', 'error'); return; }
  const fade = Math.max(0, Number($('#tl-fade').value) || 0);
  if (S.tlSnap && timeline.snapStep > 0) time = timeline.snap(time, null).t;
  const ev = { id: uid('ev'), time: Math.round(time * 1000) / 1000, fade };
  setEventRef(ev, r, c);
  mutate(() => { c.events = c.events || []; c.events.push(ev); S.selectedEventId = ev.id; }, { render: false });
  renderTimelinePanel(); renderCueList();
  if (S.lightSource.type !== 'timeline' && S.runs.get(c.id)) {
    S.lightSource = { type: 'timeline', cueId: c.id, base: Float32Array.from(S.look) };
  }
}

function currentTimeForCue(c) {
  const run = S.runs.get(c.id);
  return run ? audio.position(run) : (S.cursor.get(c.id) || 0);
}

function deleteEvent(id) {
  const c = editedCue();
  if (!c) return;
  mutate(() => { c.events = (c.events || []).filter((e) => e.id !== id); if (S.selectedEventId === id) S.selectedEventId = null; }, { render: false });
  renderTimelinePanel(); renderCueList();
}

function setPreview(on) {
  S.preview = on;
  $('#tl-preview').checked = on;
  const c = editedCue();
  if (on && hasTimeline(c) && !S.runs.size) {
    S.lightSource = { type: 'preview', cueId: c.id, base: new Float32Array(S.look.length) };
  } else if (!on && S.lightSource.type === 'preview') {
    S.lightSource = { type: 'static' };
  }
}

// ---------------------------------------------------------------- UI: scenes

function renderScenes() {
  $$('#looks-mode button').forEach((b) => b.classList.toggle('on', b.dataset.mode === S.looksMode));
  const pre = $('#looks-preset');
  if (pre.dataset.mode !== S.looksMode) {
    pre.dataset.mode = S.looksMode;
    const list = { scenes: SCENE_PRESETS, chases: CHASE_PRESETS, effects: EFFECT_PRESETS }[S.looksMode];
    const groups = [...new Set(list.map((p) => p.group || ''))];
    pre.innerHTML = `<option value="">+ Preset…</option>${groups.map((g) => `<optgroup label="${esc(g || 'Presets')}">${list.filter((p) => (p.group || '') === g).map((p) => `<option value="${p.key}">${esc(p.name)}</option>`).join('')}</optgroup>`).join('')}`;
  }
  if (S.looksMode === 'chases') { renderChaseList(); renderChaseEditor(); return; }
  if (S.looksMode === 'effects') { renderEffectList(); renderEffectEditor(); return; }
  const list = $('#scene-list');
  list.innerHTML = S.show.scenes.map((s, i) => `<li data-id="${s.id}" class="${s.id === S.selectedSceneId ? 'sel' : ''}">
      <span class="swatch" style="background:${s.color}"></span>
      <span class="key">${i < 9 ? i + 1 : ''}</span>${esc(s.name)} <span class="li-edited">edited</span>
    </li>`).join('') || '<li class="muted">No looks yet</li>';
  renderSceneEditor();
  refreshLookBar();
}

// ---------------------------------------------------------------- unsaved changes to a look, chase or effect (look-draft.js)

// kind is the Scenes & FX mode, which is also the name of its list in the show.
const KINDS = {
  scenes: { one: 'look', selected: 'selectedSceneId', prefix: 'sc', where: 'cues, songs, chases and Live' },
  chases: { one: 'chase', selected: 'selectedChaseId', prefix: 'ch', where: 'songs, cues and Live' },
  effects: { one: 'effect', selected: 'selectedEffectId', prefix: 'ef', where: 'songs, cues and Live' },
};
const savedItem = (kind) => (S.show[kind] || []).find((x) => x.id === S[KINDS[kind].selected]);
// The selected look, chase or effect as the editor and its preview show it: with its unsaved changes.
const shown = (kind) => { const it = savedItem(kind); return it && S.draft?.kind === kind && S.draft.item.id === it.id ? S.draft.item : it; };
// The same, to change: the item itself is only written by Save changes.
function work(kind) {
  const it = savedItem(kind);
  if (it && (S.draft?.kind !== kind || S.draft.item.id !== it.id)) S.draft = { kind, item: structuredClone(it) };
  return it && S.draft.item;
}
const shownLook = () => shown('scenes'), workLook = () => work('scenes');
// The look, chase or effect that has unsaved changes, if there is one.
function pendingLook() {
  const d = S.draft, it = d && (S.show[d.kind] || []).find((x) => x.id === d.item.id);
  return it && !sameItem(d.kind, it, d.item) ? it : null;
}
const lookPending = () => !!pendingLook();

function markLookEdit() { updateTitle(); refreshLookBar(); autosaveSoon(); }
function refreshLookBar() {
  const it = S.draft?.kind === S.looksMode ? pendingLook() : null, bar = $('#look-bar');
  for (const li of $$('#scene-list li[data-id]')) li.classList.toggle('edited', !!it && li.dataset.id === it.id);
  if (!bar) return;
  bar.classList.toggle('hidden', !it);
  if (it) { setText($('b', bar), it.name); setText($('#look-new', bar), `Save as new ${KINDS[S.draft.kind].one}`); }
}
// The editor's part above the bar. The bar stays the same element while that part is drawn again: finishing
// a typed value by clicking Save changes redraws it halfway through the click.
function editorBody() {
  if (!$('#look-bar')) {
    $('#scene-editor').innerHTML = `<div id="look-body"></div><div id="look-bar" class="hidden">
      <span role="status"><b></b> has changes you haven't saved. Cues and Live still use it as it was.</span>
      <button id="look-discard">Discard</button><button id="look-new"></button><button id="look-save" class="primary">Save changes</button></div>`;
  }
  return $('#look-body');
}
// Undo, Redo and recovery can bring unsaved changes back: go to them, so they're never out of sight.
function showDraft() {
  if (!lookPending()) return;
  S.looksMode = S.draft.kind; S[KINDS[S.draft.kind].selected] = S.draft.item.id;
  if (!$('#tab-scenes').classList.contains('active')) showTab('scenes');
}

function saveLook() {
  const it = pendingLook(); if (!it) return;
  const { item } = S.draft;
  mutate(() => {
    for (const k of Object.keys(it)) if (!Object.hasOwn(item, k)) delete it[k];
    Object.assign(it, item); S.draft = null;
  });
  toast(`Saved the changes to "${it.name}"`);
}
function saveLookAsNew() {
  const it = pendingLook(); if (!it) return;
  const { kind, item } = S.draft, { one, selected, prefix } = KINDS[kind], list = S.show[kind];
  const made = { ...item, id: uid(prefix), name: newLookName(item, it, list) };
  mutate(() => { list.splice(list.indexOf(it) + 1, 0, made); S[selected] = made.id; S.draft = null; });
  $('#scene-list li.sel')?.scrollIntoView({ block: 'nearest' });
  toast(`Saved as a new ${one}, "${made.name}". "${it.name}" is as it was.`);
}
function discardLook() {
  const it = pendingLook(); if (!it) return;
  mutate(() => { S.draft = null; }, { look: true });
  if (!S.sandbox) writeAutosave(); // now: StageQ may be about to close, and mustn't offer them back
  toast(`"${it.name}" is back as it was. Undo brings your changes back.`);
}

// Ask what to do with the unsaved changes before going on to something else. Returns 'save', 'new' or
// 'discard' once that's done, true if there was nothing to ask, or false to stay.
async function settleLook() {
  if (!lookPending()) { S.draft = null; return true; }
  if ($('#look-ask')) return false;
  document.activeElement?.blur?.(); // a value still being typed is one of the changes
  const it = pendingLook(); if (!it) { S.draft = null; return true; }
  const { one, where } = KINDS[S.draft.kind];
  const dlg = document.createElement('dialog');
  dlg.id = 'look-ask';
  dlg.className = 'plot-dlg';
  dlg.setAttribute('aria-labelledby', 'look-ask-title');
  dlg.innerHTML = `<form method="dialog">
    <h3 id="look-ask-title">Save your changes to "${esc(it.name)}"?</h3>
    <p class="muted small"><b>Save changes</b> updates this ${one} everywhere it's used: ${where}. <b>Save as new ${one}</b> leaves "${esc(it.name)}" as it was.</p>
    <div class="row-end"><button type="submit" value="" autofocus>Keep editing</button> <button type="submit" value="discard">Discard</button> <button type="submit" value="new">Save as new ${one}</button> <button type="submit" value="save" class="primary">Save changes</button></div>
  </form>`;
  document.body.append(dlg);
  dlg.showModal();
  const pick = await new Promise((done) => dlg.addEventListener('close', () => done(dlg.returnValue), { once: true }));
  dlg.remove();
  if (!pick) return false;
  ({ save: saveLook, new: saveLookAsNew, discard: discardLook })[pick]();
  return pick;
}
// For a click that leaves what's being edited: true if it has to wait for that question. `then` runs once it's answered.
function asksFirst(then) {
  if (!lookPending()) { S.draft = null; return false; }
  settleLook().then((done) => { if (done) then(done); });
  return true;
}

// One undo step for a whole drag of a slider or colour, taken before its first change.
let faderUndoPushed = false;
function dragStep() {
  if (faderUndoPushed) return;
  pushUndo(); faderUndoPushed = true;
}

// ---------------------------------------------------------------- UI: chases & effects

const liveToggle = () => `<label class="live ${S.sceneLive ? 'on' : ''}" title="Also send this to the real lights (the stage view on the right always shows it)"><input type="checkbox" id="scene-live" ${S.sceneLive ? 'checked' : ''}/> Send to rig</label>`;

const stepCount = (ch) => (isLightChase(ch) ? (ch.grid || []).length : ch.steps.filter((id) => S.show.scenes.some((s) => s.id === id)).length);

function renderChaseList() {
  $('#scene-list').innerHTML = (S.show.chases || []).map((c) => `<li data-id="${c.id}" class="${c.id === S.selectedChaseId ? 'sel' : ''}">
      <span class="swatch" style="background:${c.color}"></span>↻ ${esc(c.name)} <span class="muted small">${stepCount(c)} step${stepCount(c) === 1 ? '' : 's'}</span> <span class="li-edited">edited</span></li>`).join('')
    || '<li class="muted">No chases yet. Click + New, or pick a preset.</li>';
}

function renderChaseEditor() {
  const el = $('#scene-editor');
  const ch = shown('chases');
  if (!ch) { el.innerHTML = '<div class="empty">Click <b>+ New</b> to make a chase: pick the lights, what changes on them, and a pattern. Or start from <b>+ Preset…</b></div>'; return; }
  const lights = isLightChase(ch);
  const scroll = [el.scrollTop, $('.chg', el)?.scrollLeft || 0, $('.chg', el)?.scrollTop || 0];
  const scenes = scenesById();
  editorBody().innerHTML = `
    <div class="scene-head">
      <input id="ch-name" value="${esc(ch.name)}" class="cname" />
      <input id="ch-color" type="color" value="${ch.color}" title="Colour on the timeline and Live page" />
      ${liveToggle()}
    </div>
    <div class="seg" id="ch-change">${Object.entries(CHANGES).map(([k, c]) => `<button data-change="${k}" class="${(ch.change || 'looks') === k ? 'on' : ''}" title="${esc(c.desc)}">${c.name}</button>`).join('')}</div>
    <p class="muted small ch-desc">${esc(CHANGES[ch.change || 'looks'].desc)}</p>
    ${lights ? lightChaseEditor(ch) : ''}
    <h3>Timing</h3>
    <div class="grid">
      ${followAll() ? `<span class="chip follow">Follow BPM is on (Live page): runs at ${liveBpm()} BPM</span>` : ''}
      <label>Speed <input id="ch-bpm" type="number" min="20" max="300" step="0.1" value="${ch.bpm}" class="num" ${ch.useTempo || followAll() ? 'disabled' : ''}/> BPM</label>
      <label title="Follow the tap tempo on the Live page"><input id="ch-tempo" type="checkbox" ${ch.useTempo ? 'checked' : ''}/> Follow tap tempo (${liveBpm()} BPM)</label>
      <label title="Its own speed, on top of the BPM or tap tempo: drag up or down, double-click for 1×">Speed knob <span class="knob-row">${knobHtml(`data-knob="ch" data-id="${ch.id}"`, speedOf(ch))}<span class="muted small knob-bpm" data-bpm="${ch.useTempo ? liveBpm() : ch.bpm}">${Math.round((ch.useTempo ? liveBpm() : ch.bpm) * speedOf(ch) * 10) / 10} BPM</span></span></label>
      <label>Beats per step <select id="ch-beats">${[0.25, 0.5, 1, 2, 4, 8].map((v) => `<option value="${v}" ${Number(ch.beatsPerStep) === v ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <label>Crossfade <input id="ch-fade" type="range" min="0" max="100" data-default="0" value="${Math.round((ch.fade || 0) * 100)}" /> <span>${Math.round((ch.fade || 0) * 100)}%</span></label>
      <label>Order <select id="ch-mode">${[['loop', 'Loop'], ['bounce', 'Bounce'], ['random', 'Random']].map(([v, n]) => `<option value="${v}" ${ch.mode === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      ${lights && ch.change !== 'colour' ? '' : `<label title="For a colour-only chase: fixtures whose dimmer is off (nothing under the chase sets it) come up so you can see the chase. A dimmer that's set keeps its level."><input id="ch-dimup" type="checkbox" ${ch.dimmerUp ? 'checked' : ''}/> Bring dimmers up if they're off</label>`}
    </div>
    ${lights ? '' : `<h3>Steps</h3>
    <ol class="chase-steps">
      ${ch.steps.map((id, i) => `<li class="chase-step" data-i="${i}">
        <span class="swatch" style="background:${(scenes.get(id) || {}).color || '#666'}"></span>
        <select data-step="${i}">${sceneOptions(id, false)}</select>
        <button data-act="up" title="Move up">↑</button><button data-act="down" title="Move down">↓</button><button data-act="rm" title="Remove step">✕</button>
      </li>`).join('') || '<li class="muted">No steps yet. Add the scenes you want it to step through.</li>'}
    </ol>
    <div class="grid">
      ${S.show.scenes.length ? `<label>Add step <select id="ch-add-scene">${sceneOptions(S.show.scenes[0].id, false)}</select></label><button id="ch-add">+ Add</button><button id="ch-add-all">Add every scene</button>` : '<span class="muted">Make some scenes first (Scenes tab).</span>'}
    </div>`}
    <p class="muted small">Each step lasts ${ch.beatsPerStep} beat${Number(ch.beatsPerStep) === 1 ? '' : 's'} at ${ch.useTempo ? liveBpm() : ch.bpm} BPM${speedOf(ch) !== 1 ? `, ${fmtSpeed(speedOf(ch))}` : ''} (${(beatSeconds(ch.useTempo ? liveBpm() : ch.bpm) * ch.beatsPerStep / speedOf(ch)).toFixed(2)} s). ${lights ? 'Everything the chase doesn\'t change is left to whatever is under it.' : 'Channels used by any step belong to the chase while it runs; channels no step uses (say the dimmer, in a colour chase) are left to whatever is under it.'}</p>`;
  el.scrollTop = scroll[0];
  const grid = $('.chg', el); if (grid) { grid.scrollLeft = scroll[1]; grid.scrollTop = scroll[2]; }
  refreshLookBar();
}

// ---- a chase made from lights: which lights, the pattern, and the grid of steps (chase-lights.js)

const chBrush = (ch) => Math.min(S.chBrush || 0, ch.colors.length - 1); // the colour that clicking the grid paints
const chStep = (ch) => Math.max(0, Math.min(S.chStep || 0, ch.grid.length - 1)); // the step the step buttons work on
const chCellStyle = (v) => (typeof v === 'string' ? `background:${esc(v)}` : '');

function lightChaseEditor(ch) {
  const byId = new Map(S.show.fixtures.map((f) => [f.id, f]));
  const uses = new Map();
  for (const l of ch.lights) uses.set(l.fx, l.sec == null ? 'whole' : 'sections');
  const colours = usesColour(ch.change), brush = chBrush(ch), step = chStep(ch);
  const params = ch.change === 'channel' ? chaseParams(S.show.fixtures) : [];
  const able = S.show.fixtures.filter((f) => canChase(f, ch.change, ch.param));
  const skipped = S.show.fixtures.length - able.length;
  const pct = (id, label, v, title) => `<label title="${title}">${label} <input id="${id}" type="range" min="0" max="100" data-default="${id === 'ch-hi' ? 100 : 0}" value="${Math.round(v * 100)}" /> <span>${Math.round(v * 100)}%</span></label>`;
  return `
    ${ch.change === 'channel' ? `<div class="grid"><label>Channel <select id="ch-param">${params.includes(ch.param) ? '' : `<option value="${esc(ch.param)}" selected>${esc(ch.param) || 'Choose…'}</option>`}${params.map((n) => `<option value="${esc(n)}" ${n === ch.param ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label></div>` : ''}
    <h3>Lights</h3>
    ${able.length ? groupBar(new Set(uses.keys())) : ''}
    <div class="fx-fixtures" id="ch-lights">
      ${able.length ? `<button data-act="lights-all">All</button><button data-act="lights-none">None</button>` : ''}
      ${able.map((f) => {
        const n = ch.change === 'channel' ? 1 : sectionCount(f), use = uses.get(f.id);
        return `<span class="ch-light"><label><input type="checkbox" data-chfx="${f.id}" ${use ? 'checked' : ''}/> ${esc(f.name)}</label>${n > 1 && use ? `<select data-chsplit="${f.id}" title="Chase the bar as one light, or each of its sections separately"><option value="whole">as one light</option><option value="sections" ${use === 'sections' ? 'selected' : ''}>${n} sections</option></select>` : ''}</span>`;
      }).join('') || `<span class="muted">${S.show.fixtures.length ? (ch.change === 'channel' && !ch.param ? 'Choose a channel first.' : 'None of the patched lights can do this.') : 'Patch some lights first (Patch tab).'}</span>`}
    </div>
    ${skipped && able.length ? `<p class="muted small">${skipped} light${skipped === 1 ? " isn't" : "s aren't"} listed because ${skipped === 1 ? "it doesn't" : "they don't"} have ${ch.change === 'channel' ? 'that channel' : ch.change === 'colour' ? 'colours to mix' : 'a dimmer or colours'}.</p>` : ''}
    <h3>Steps</h3>
    <div class="grid">
      <label>Pattern <select id="ch-pattern">${ch.pattern === 'custom' ? '<option value="custom" selected>Your own</option>' : ''}${patternsFor(ch.change, ch.lights.some((l) => l.sec != null)).map(([k, p]) => `<option value="${k}" ${ch.pattern === k ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
      ${colours ? `<span class="ch-colours" title="The chase's colours. Click one, then click steps in the grid to paint them with it">Colours
        ${ch.colors.map((c, i) => `<button class="ch-brush ${i === brush ? 'on' : ''}" data-brush="${i}" style="background:${esc(c)}" aria-label="Colour ${i + 1}"></button>`).join('')}
        <button data-act="colour-add" title="Add a colour">+</button></span>
        <label title="Change the picked colour wherever the chase uses it">Change it <input type="color" id="ch-brush-colour" value="${esc(ch.colors[brush])}" /></label>
        ${ch.colors.length > 1 ? '<button data-act="colour-rm" title="Take the picked colour out of the chase">Remove it</button>' : ''}` : ''}
      ${ch.change === 'colour' ? '' : pct('ch-hi', ch.change === 'channel' ? 'On value' : 'Level', ch.hi ?? 1, 'The level of a light when its step is on')}
      ${colours ? '' : pct('ch-lo', ch.change === 'channel' ? 'Off value' : 'Off level', ch.lo ?? 0, "The level of a light when its step is off. Raise it to keep lights from going dark")}
    </div>
    ${ch.lights.length ? `<div class="chg">
      <div class="chg-head"><span class="chg-name muted small">Click or drag to set steps</span>${ch.grid.map((_, s) => `<button class="chg-n ${s === step ? 'sel' : ''}" data-chstep="${s}" title="Step ${s + 1}: click to pick it">${s + 1}</button>`).join('')}</div>
      ${ch.lights.map((l, r) => { const fx = byId.get(l.fx); const name = `${fx ? fx.name : '(missing light)'}${l.sec == null ? '' : ` · ${l.sec + 1}`}`; return `<div class="chg-row"><span class="chg-name" title="${esc(name)} (drag to reorder)"><button class="link" data-chrm="${r}" title="Take ${esc(name)} out of the chase">✕</button> ${esc(name)}</span>${ch.grid.map((row, s) => `<button class="chg-c ${row[r] ? 'on' : ''}" data-r="${r}" data-s="${s}" style="${chCellStyle(row[r])}" aria-label="${esc(name)}, step ${s + 1}" aria-pressed="${!!row[r]}"></button>`).join('')}</div>`; }).join('')}
    </div>
    <div class="grid">
      <button data-act="step-add">+ Step</button>${ch.grid.length ? `<span class="muted">Step ${step + 1}</span><button data-act="step-copy">Duplicate</button><button data-act="step-left" ${step ? '' : 'disabled'} title="Move this step earlier">←</button><button data-act="step-right" ${step < ch.grid.length - 1 ? '' : 'disabled'} title="Move this step later">→</button><button data-act="step-rm">Delete</button>` : ''}
    </div>` : `<p class="muted small">${able.length ? 'Tick the lights this chase runs on.' : ''}</p>`}`;
}

// Run the chase on these lights: a Map of fixture id to 'whole' or 'sections'.
function setChaseLights(ch, uses) {
  const byStage = lightsFor(S.show.fixtures, ch.change, { param: ch.param }).map((l) => l.fx);
  // an order set by dragging is kept, and lights added later go at the end
  const mine = [...new Set(ch.lights.map((l) => l.fx))].filter((id) => byStage.includes(id));
  const sorted = mine.every((id, i) => !i || byStage.indexOf(mine[i - 1]) < byStage.indexOf(id));
  const order = (sorted ? byStage : [...mine, ...byStage.filter((id) => !mine.includes(id))]).map((id) => S.show.fixtures.find((f) => f.id === id));
  setLights(ch, order.filter((f) => uses.get(f.id)).flatMap((f) => wholeOrSections(f, uses.get(f.id) === 'sections' && ch.change !== 'channel')), S.show.fixtures);
}
const chaseUses = (ch) => new Map(ch.lights.map((l) => [l.fx, l.sec == null ? 'whole' : 'sections']));
function changeChase(ch, change) {
  const before = chaseUses(ch.lights ? ch : { lights: [] });
  setChange(ch, change, S.show.fixtures);
  if (change === 'looks') return;
  if (change === 'channel' && !ch.param) ch.param = chaseParams(S.show.fixtures)[0] || '';
  // keep the lights that can do it; with none left, take every light that can
  const can = S.show.fixtures.filter((f) => canChase(f, change, ch.param));
  if (can.some((f) => before.has(f.id))) {
    const lost = [...before.keys()].some((id) => !can.some((f) => f.id === id)) || (change === 'channel' && ch.lights.some((l) => l.sec != null));
    if (lost) setChaseLights(ch, before);
  } else setLights(ch, lightsFor(S.show.fixtures, change, { split: splitByDefault(S.show.fixtures, change), param: ch.param }), S.show.fixtures);
}

// Painting the grid: press on a cell to turn it on or off, drag to do the same to more cells.
let chPaint = null;
function chasePaintStart(e) {
  const cell = S.looksMode === 'chases' && e.button === 0 && e.target.closest('.chg-c'); if (!cell) return;
  const ch = work('chases'); if (!isLightChase(ch)) return;
  const on = usesColour(ch.change) ? ch.colors[chBrush(ch)] : 1;
  const value = ch.grid[Number(cell.dataset.s)][Number(cell.dataset.r)] === on ? (usesColour(ch.change) ? null : 0) : on;
  e.preventDefault();
  mutate(() => { ch.pattern = 'custom'; }, { render: false, look: true });
  if (ch.pattern !== 'custom') return; // locked (Perform mode)
  chPaint = { ch, value };
  chasePaintCell(cell);
}
function chasePaintCell(cell) {
  const { ch, value } = chPaint;
  const row = ch.grid[Number(cell.dataset.s)]; if (!row) return;
  row[Number(cell.dataset.r)] = value;
  cell.classList.toggle('on', !!value);
  cell.style.cssText = chCellStyle(value);
}
window.addEventListener('pointermove', (e) => {
  if (!chPaint) return;
  const cell = document.elementFromPoint(e.clientX, e.clientY)?.closest('.chg-c');
  if (cell) chasePaintCell(cell);
});
for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, () => { if (!chPaint) return; chPaint = null; markLookEdit(); renderChaseEditor(); });

// The step that's playing in the preview, marked above the grid.
function markChaseStep() {
  const el = $('.chg-head'); if (!el || S.looksMode !== 'chases') return;
  const ch = shown('chases'); if (!isLightChase(ch) || !ch.grid.length) return;
  const { cur } = chaseAt(ch, ch.grid.length, performance.now() / 1000 - S.editorStart, liveBpm(), followAll());
  const was = $('.chg-n.cur', el), now = el.children[cur + 1];
  if (was === now) return;
  if (was) was.classList.remove('cur');
  if (now) now.classList.add('cur');
}

function renderEffectList() {
  $('#scene-list').innerHTML = (S.show.effects || []).map((c) => `<li data-id="${c.id}" class="${c.id === S.selectedEffectId ? 'sel' : ''}">
      <span class="swatch" style="background:${c.color}"></span>✦ ${esc(c.name)} <span class="muted small">${EFFECT_TYPES[c.type]?.name || c.type}</span> <span class="li-edited">edited</span></li>`).join('')
    || '<li class="muted">No effects yet. Effects are strobes, pulses, colour fades, rainbows and sweeps.</li>';
}

function renderEffectEditor() {
  const el = $('#scene-editor');
  const ef = shown('effects');
  if (!ef) { el.innerHTML = '<div class="empty">Click <b>+ New</b> to make an effect: strobe, pulse, colour fade, rainbow or sweep.</div>'; return; }
  const colourType = ef.type === 'rainbow' || ef.type === 'colorfade';
  editorBody().innerHTML = `
    <div class="scene-head">
      <input id="ef-name" value="${esc(ef.name)}" class="cname" />
      <input id="ef-color" type="color" value="${ef.color}" title="Colour on the timeline and Live page" />
      ${liveToggle()}
    </div>
    <div class="grid">
      <label>Effect <select id="ef-type">${Object.entries(EFFECT_TYPES).map(([k, v]) => `<option value="${k}" ${ef.type === k ? 'selected' : ''}>${v.name}</option>`).join('')}</select></label>
      <span class="muted">${esc(EFFECT_TYPES[ef.type]?.desc || '')}</span>
    </div>
    <div class="grid">
      ${followAll() ? `<span class="chip follow">Follow BPM is on (Live page): runs at ${liveBpm()} BPM</span>` : ''}
      <label>Speed <input id="ef-bpm" type="number" min="20" max="300" step="0.1" value="${ef.bpm}" class="num" ${ef.useTempo || followAll() ? 'disabled' : ''}/> BPM</label>
      <label><input id="ef-tempo" type="checkbox" ${ef.useTempo ? 'checked' : ''}/> Follow tap tempo (${liveBpm()} BPM)</label>
      <label title="Its own speed, on top of the BPM or tap tempo: drag up or down, double-click for 1×">Speed knob <span class="knob-row">${knobHtml(`data-knob="ef" data-id="${ef.id}"`, speedOf(ef))}<span class="muted small knob-bpm" data-bpm="${ef.useTempo ? liveBpm() : ef.bpm}">${Math.round((ef.useTempo ? liveBpm() : ef.bpm) * speedOf(ef) * 10) / 10} BPM</span></span></label>
      <label>One cycle every <select id="ef-beats">${[0.25, 0.5, 1, 2, 4, 8, 16].map((v) => `<option value="${v}" ${Number(ef.beats) === v ? 'selected' : ''}>${v}</option>`).join('')}</select> beats</label>
    </div>
    <div class="grid">
      ${colourType ? '' : `<label>Depth <input id="ef-depth" type="range" min="0" max="100" data-default="100" value="${Math.round((ef.depth ?? 1) * 100)}" /> <span>${Math.round((ef.depth ?? 1) * 100)}%</span></label>`}
      ${ef.type === 'strobe' || ef.type === 'twinkle' ? `<label>${ef.type === 'twinkle' ? 'How many' : 'On time'} <input id="ef-duty" type="range" min="5" max="95" data-default="50" value="${Math.round((ef.duty ?? 0.5) * 100)}" /> <span>${Math.round((ef.duty ?? 0.5) * 100)}%</span></label>` : ''}
      ${ef.type !== 'strobe' && ef.type !== 'sweep' ? `<label title="0% = all fixtures together, 100% = spread evenly across fixtures">Spread <input id="ef-spread" type="range" min="0" max="100" data-default="100" value="${Math.round((ef.spread ?? 1) * 100)}" /> <span>${Math.round((ef.spread ?? 1) * 100)}%</span></label>` : ''}
      ${ef.type !== 'strobe' && (ef.path || S.show.fixtures.some((f) => sectionCount(f) > 1)) ? `<label title="Light by light: each light is one colour or brightness. The others run over the sections of lights that have them, where their beam layout puts them (Stage tab)">Moves <select id="ef-path"><option value="">Light by light</option>${Object.entries(PATHS).map(([k, name]) => `<option value="${k}" ${ef.path === k ? 'selected' : ''}>${name}</option>`).join('')}</select></label>` : ''}
      ${colourType ? `<label><input id="ef-dimfull" type="checkbox" ${ef.dimmerFull !== false ? 'checked' : ''}/> Bring dimmers up if they're off</label> <span class="muted small">Colour only: a dimmer that's already set keeps its level</span>` : ''}
    </div>
    ${ef.type === 'colorfade' ? `<h3>Colours</h3><div class="colors-row">
      ${(ef.colors || []).map((c, i) => `<span class="cc"><input type="color" data-ci="${i}" value="${c}" />${(ef.colors || []).length > 2 ? `<button data-act="rm-color" data-ci="${i}" class="link" title="Remove">✕</button>` : ''}</span>`).join('')}
      <button id="ef-add-color">+ Colour</button></div>` : ''}
    <h3>Fixtures</h3>
    <p class="muted small">${ef.fixtures.length ? `${ef.fixtures.length} ticked.` : 'None ticked, so it runs on every fixture.'} ${!colourType ? 'Brightness effects work on top of whatever look is on stage.' : 'Colour effects replace the colour of the ticked fixtures.'}</p>
    ${groupBar(new Set(ef.fixtures))}
    <div class="fx-fixtures">
      ${S.show.fixtures.map((f) => `<label><input type="checkbox" data-efx="${f.id}" ${ef.fixtures.includes(f.id) ? 'checked' : ''}/> ${esc(f.name)}</label>`).join('') || '<span class="muted">Patch fixtures first.</span>'}
    </div>`;
  refreshLookBar();
}

function onChaseEffectInput(e) {
  const t = e.target;
  if (S.looksMode === 'chases') {
    const ch = work('chases'); if (!ch) return;
    if (t.id === 'ch-fade') { dragStep(); ch.fade = Number(t.value) / 100; t.nextElementSibling.textContent = `${t.value}%`; markLookEdit(); }
    if (t.id === 'ch-color') { dragStep(); ch.color = t.value; markLookEdit(); }
    if (t.id === 'ch-hi' || t.id === 'ch-lo') { dragStep(); ch[t.id.slice(3)] = Number(t.value) / 100; t.nextElementSibling.textContent = `${t.value}%`; markLookEdit(); }
    if (t.id === 'ch-brush-colour') {
      const from = ch.colors[chBrush(ch)];
      dragStep(); swapColour(ch, chBrush(ch), t.value); markLookEdit();
      $('.ch-brush.on').style.background = t.value;
      if (from !== t.value) for (const c of $$('.chg-c.on')) c.style.cssText = chCellStyle(ch.grid[Number(c.dataset.s)][Number(c.dataset.r)]);
    }
  } else if (S.looksMode === 'effects') {
    const ef = work('effects'); if (!ef) return;
    const pct = { 'ef-depth': 'depth', 'ef-duty': 'duty', 'ef-spread': 'spread' }[t.id];
    if (pct) { dragStep(); ef[pct] = Number(t.value) / 100; t.nextElementSibling.textContent = `${t.value}%`; markLookEdit(); }
    if (t.id === 'ef-color') { dragStep(); ef.color = t.value; markLookEdit(); }
    if (t.dataset.ci !== undefined && t.type === 'color') { dragStep(); ef.colors[Number(t.dataset.ci)] = t.value; markLookEdit(); }
  }
}

function onChaseEffectChange(e) {
  const t = e.target;
  if (t.id === 'scene-live') { S.sceneLive = t.checked; S.editorStart = performance.now() / 1000; t.closest('label').classList.toggle('on', t.checked); return; }
  if (S.looksMode === 'chases') {
    const ch = work('chases'); if (!ch) return;
    const set = (fn) => { mutate(fn, { render: false, look: true }); renderChaseList(); renderChaseEditor(); };
    if (t.id === 'ch-name') set(() => { ch.name = t.value || 'Chase'; });
    else if (t.id === 'ch-bpm') set(() => { ch.bpm = Math.max(20, Math.min(300, Number(t.value) || 120)); });
    else if (t.id === 'ch-tempo') set(() => { ch.useTempo = t.checked; });
    else if (t.id === 'ch-beats') set(() => { ch.beatsPerStep = Number(t.value); });
    else if (t.id === 'ch-mode') set(() => { ch.mode = t.value; });
    else if (t.id === 'ch-dimup') set(() => { ch.dimmerUp = t.checked; });
    else if (['ch-fade', 'ch-color', 'ch-hi', 'ch-lo', 'ch-brush-colour'].includes(t.id)) renderChaseEditor(); // changed, and its undo step taken, while it was dragged
    else if (t.id === 'ch-pattern') set(() => { ch.pattern = t.value; refill(ch, S.show.fixtures); });
    else if (t.id === 'ch-param') set(() => { ch.param = t.value; setLights(ch, lightsFor(S.show.fixtures, 'channel', { param: ch.param }), S.show.fixtures); });
    else if (t.dataset.chfx) set(() => { const u = chaseUses(ch); if (t.checked) u.set(t.dataset.chfx, 'whole'); else u.delete(t.dataset.chfx); setChaseLights(ch, u); });
    else if (t.dataset.chsplit) set(() => setChaseLights(ch, chaseUses(ch).set(t.dataset.chsplit, t.value)));
    else if (t.dataset.step !== undefined) set(() => { ch.steps[Number(t.dataset.step)] = t.value; });
  } else if (S.looksMode === 'effects') {
    const ef = work('effects'); if (!ef) return;
    const set = (fn) => { mutate(fn, { render: false, look: true }); renderEffectList(); renderEffectEditor(); };
    if (t.id === 'ef-name') set(() => { ef.name = t.value || 'Effect'; });
    else if (t.id === 'ef-type') set(() => { ef.type = t.value; });
    else if (t.id === 'ef-bpm') set(() => { ef.bpm = Math.max(20, Math.min(300, Number(t.value) || 120)); });
    else if (t.id === 'ef-tempo') set(() => { ef.useTempo = t.checked; });
    else if (t.id === 'ef-path') set(() => { if (t.value) ef.path = t.value; else delete ef.path; });
    else if (t.id === 'ef-beats') set(() => { ef.beats = Number(t.value); });
    else if (t.id === 'ef-dimfull') set(() => { ef.dimmerFull = t.checked; });
    else if (t.dataset.efx) set(() => { ef.fixtures = t.checked ? [...new Set([...ef.fixtures, t.dataset.efx])] : ef.fixtures.filter((x) => x !== t.dataset.efx); });
    else if (t.type === 'range' || t.type === 'color') renderEffectEditor();
  }
}

function onChaseEffectClick(e) {
  const t = e.target;
  if (S.looksMode === 'chases') {
    const ch = work('chases'); if (!ch) return;
    const set = (fn) => { mutate(fn, { render: false, look: true }); renderChaseList(); renderChaseEditor(); };
    const li = t.closest('.chase-step');
    if (li && t.dataset.act) {
      const i = Number(li.dataset.i);
      if (t.dataset.act === 'rm') set(() => ch.steps.splice(i, 1));
      if (t.dataset.act === 'up' && i > 0) set(() => ch.steps.splice(i - 1, 0, ch.steps.splice(i, 1)[0]));
      if (t.dataset.act === 'down' && i < ch.steps.length - 1) set(() => ch.steps.splice(i + 1, 0, ch.steps.splice(i, 1)[0]));
    } else if (t.dataset.change) {
      if (t.dataset.change !== (ch.change || 'looks')) set(() => changeChase(ch, t.dataset.change));
    } else if (isLightChase(ch)) onLightChaseClick(e, ch, set);
    else if (t.id === 'ch-add') set(() => ch.steps.push($('#ch-add-scene').value));
    else if (t.id === 'ch-add-all') set(() => { ch.steps.push(...S.show.scenes.map((s) => s.id)); });
  } else if (S.looksMode === 'effects') {
    const ef = work('effects'); if (!ef) return;
    const set = (fn) => { mutate(fn, { render: false, look: true }); renderEffectEditor(); };
    if (t.id === 'ef-add-color') set(() => { ef.colors = [...(ef.colors || []), SCENE_COLORS[(ef.colors || []).length % SCENE_COLORS.length]]; });
    if (t.dataset.act === 'rm-color') set(() => ef.colors.splice(Number(t.dataset.ci), 1));
  }
}

function onLightChaseClick(e, ch, set) {
  const t = e.target, act = t.dataset.act;
  const steps = (fn) => set(() => { ch.pattern = 'custom'; fn(chStep(ch)); });
  const blank = () => ch.lights.map(() => (usesColour(ch.change) ? null : 0));
  if (t.classList.contains('chg-c')) {
    // the mouse has painted it already (chasePaintStart); this is Space or Enter
    if (e.detail === 0) {
      const { r, s } = t.dataset, on = usesColour(ch.change) ? ch.colors[chBrush(ch)] : 1;
      steps(() => { ch.grid[s][r] = ch.grid[s][r] === on ? (usesColour(ch.change) ? null : 0) : on; });
      $(`.chg-c[data-r="${r}"][data-s="${s}"]`)?.focus();
    }
  } else if (t.dataset.brush) { S.chBrush = Number(t.dataset.brush); renderChaseEditor(); }
  else if (t.dataset.chstep) { S.chStep = Number(t.dataset.chstep); renderChaseEditor(); }
  else if (t.dataset.chrm) set(() => setLights(ch, ch.lights.filter((_, i) => i !== Number(t.dataset.chrm)), S.show.fixtures));
  else if (act === 'lights-all') set(() => { const u = chaseUses(ch); for (const f of S.show.fixtures) if (!u.has(f.id)) u.set(f.id, 'whole'); setChaseLights(ch, u); });
  else if (act === 'lights-none') set(() => setLights(ch, []));
  else if (act === 'colour-add') set(() => { ch.colors.push(SCENE_COLORS.find((c) => !ch.colors.includes(c)) || '#ffffff'); S.chBrush = ch.colors.length - 1; refill(ch, S.show.fixtures); });
  else if (act === 'colour-rm') set(() => { const i = chBrush(ch); swapColour(ch, i, ch.colors[i ? 0 : 1]); ch.colors.splice(i, 1); S.chBrush = 0; refill(ch, S.show.fixtures); });
  else if (act === 'step-add') steps(() => { ch.grid.push(blank()); S.chStep = ch.grid.length - 1; });
  else if (act === 'step-copy') steps((i) => { ch.grid.splice(i + 1, 0, [...ch.grid[i]]); S.chStep = i + 1; });
  else if (act === 'step-rm') steps((i) => ch.grid.splice(i, 1));
  else if (act === 'step-left') steps((i) => { if (i > 0) { moveItem(ch.grid, i, i - 1); S.chStep = i - 1; } });
  else if (act === 'step-right') steps((i) => { if (i < ch.grid.length - 1) { moveItem(ch.grid, i, i + 1); S.chStep = i + 1; } });
}

function looksNew() {
  if (S.looksMode === 'chases') {
    mutate(() => {
      const lights = lightsFor(S.show.fixtures, 'both', { split: splitByDefault(S.show.fixtures, 'both') });
      const ch = newLightChase(uid('ch'), `Chase ${(S.show.chases || []).length + 1}`, { lights, bpm: liveBpm(), fixtures: S.show.fixtures, pattern: lights.some((l) => l.sec != null && S.show.fixtures.find((f) => f.id === l.fx)?.layout) ? 'cols' : 'each' });
      S.show.chases.push(ch); S.selectedChaseId = ch.id;
    }, { render: false });
  } else if (S.looksMode === 'effects') {
    mutate(() => {
      const ef = newEffect(uid('ef'), `Effect ${(S.show.effects || []).length + 1}`, 'rainbow');
      ef.bpm = liveBpm();
      S.show.effects.push(ef); S.selectedEffectId = ef.id;
    }, { render: false });
  }
  renderScenes();
}

function looksDup() {
  const [arr, key, prefix] = S.looksMode === 'chases' ? [S.show.chases, 'selectedChaseId', 'ch'] : [S.show.effects, 'selectedEffectId', 'ef'];
  const it = arr.find((x) => x.id === S[key]); if (!it) return;
  mutate(() => { const copy = { ...JSON.parse(JSON.stringify(it)), id: uid(prefix), name: `${it.name} copy` }; arr.splice(arr.indexOf(it) + 1, 0, copy); S[key] = copy.id; }, { render: false });
  renderScenes();
}

function looksDel() {
  const chase = S.looksMode === 'chases';
  const [arr, key] = chase ? [S.show.chases, 'selectedChaseId'] : [S.show.effects, 'selectedEffectId'];
  const it = arr.find((x) => x.id === S[key]); if (!it) return;
  const ref = `${chase ? 'chase' : 'fx'}:${it.id}`;
  const uses = cues().reduce((n, c) => n + (c.events || []).filter((e) => refOfEvent(e) === ref).length, 0) + liveButtons().filter((b) => b.ref === ref).length;
  if (uses && !confirm(`"${it.name}" is used ${uses} time(s) on timelines or Live buttons. Delete anyway?`)) return;
  mutate(() => { const i = arr.indexOf(it); arr.splice(i, 1); S.draft = null; S[key] = (arr[i] || arr[i - 1] || {}).id || null; }, { render: false }); // Undo brings the unsaved changes back too
  renderScenes();
}

function renderSceneEditor() {
  if (!tickedFixtures().length) S.fxFocus = false;
  const el = $('#scene-editor');
  const sc = shownLook();
  if (!sc) { el.innerHTML = '<div class="empty">Create or select a look on the left.</div>'; return; }
  if (!S.show.fixtures.length) {
    el.innerHTML = `<div class="empty">Patch some fixtures first (Patch tab), then build looks here.</div>`;
    return;
  }
  editorBody().innerHTML = `
    <div class="scene-head">
      <input id="scene-name" value="${esc(sc.name)}" class="cname" />
      <input id="scene-color" type="color" value="${sc.color}" title="Look colour on the timeline" />
      <label class="live ${S.sceneLive ? 'on' : ''}" title="Also send this to the real lights (the stage view on the right always shows it)"><input type="checkbox" id="scene-live" ${S.sceneLive ? 'checked' : ''}/> Send to rig</label>
      <button id="scene-clear">Clear look</button>
    </div>
    ${groupBar(S.selectedFixtures, { edit: true })}
    ${tickTools()}
    ${colourPanel(sc)}
    ${S.fxFocus ? '' : `<div class="muted small">Faders you touch become part of the look. Grey faders aren't in the look ("–"), so those channels are left to whatever else is running; that's different from 0, which sets the channel to 0. Click a value to type an exact number (leave it empty, or Alt-click, to take it out of the look); the ✕ under a fader takes just that one out. Dimmers show as ${prefs.dimmerRaw ? 'DMX 0-255 (Settings → Appearance switches to %)' : '% (0% = DMX 0, 100% = DMX 255)'}. Double-click a fader to reset it. With several fixtures selected, moving one fader moves the same channel on all of them.</div>`}
    <div id="param-edit" class="param-edit muted small"></div>
    <div id="fixture-cards" class="${S.fxFocus ? 'focus' : ''}">
      ${(S.fxFocus ? tickedFixtures() : S.show.fixtures).map((fx) => fixtureCard(fx, sc)).join('')}
    </div>`;
  refreshFaderLabels(sc);
  refreshLookBar();
}

// ---- colour picker: colour and dimmer for the ticked fixtures and light bar sections. It stays at
// the top of the editor while the fixture cards scroll under it.

const tickedFixtures = () => S.show.fixtures.filter((f) => S.selectedFixtures.has(f.id));
const barSections = new Map(); // fixture id -> Set of ticked sections (from 0); none or empty = all of them together
const everyFader = new Set();  // light bars showing each section's own faders instead of one set (fixture ids)

const colourSections = (fx) => colourChannels(fixtureChannels(fx)).sections;
const sectionsIn = (list) => Math.max(0, ...list.map(colourSections));
// The ticked sections of one light as a Set, or null for the whole light.
function pickedSections(fx) {
  const ticked = barSections.get(fx.id);
  if (!ticked || !ticked.size) return null;
  const n = colourSections(fx), on = n > 1 ? [...ticked].filter((k) => k < n) : [];
  return on.length ? new Set(on) : null;
}
// Click section `k` ('all' for the whole light) on every light in `list`: on for all of them, or off if it is on already.
function tickSection(list, k) {
  const bars = list.filter((f) => colourSections(f) > (k === 'all' ? 1 : Math.max(k, 1)));
  if (k === 'all') { for (const f of bars) barSections.delete(f.id); return; }
  const off = bars.every((f) => pickedSections(f)?.has(k));
  for (const f of bars) {
    const on = new Set(pickedSections(f));
    if (off) on.delete(k); else on.add(k);
    barSections.set(f.id, on);
  }
}
const lookValues = (sc, fx) => (sc.values && sc.values[fx.id]) || {};

// A light bar shows one set of colour faders for its ticked sections. Which channels fader `i` of
// `fx` moves on fixture `to`, or null when it only moves itself. Each bar moves its own ticked sections;
// one with none ticked moves the same sections as `fx`.
const togetherChannels = (fx, i, to = fx) => (everyFader.has(fx.id) ? null
  : linkedChannels(fixtureChannels(fx), i, fixtureChannels(to), pickedSections(to) || pickedSections(fx)));
// The set's faders are the first picked section's; the other sections' are hidden.
const faderHidden = (fx, i) => { const at = togetherChannels(fx, i); return !!at && at[0] !== i; };
// on: how many of the lights have section k ticked, out of `of`. Some but not all shows as a dashed outline.
const sectionButtons = (n, on, of = 1) => `<button data-sec="all" class="${Array.from({ length: n }, (_, k) => on(k)).some(Boolean) ? '' : 'on'}">All</button>
          ${Array.from({ length: n }, (_, k) => `<button data-sec="${k}" class="${!on(k) ? '' : on(k) < of ? 'some' : 'on'}"><i></i>${k + 1}</button>`).join('')}`;

// What the picker shows: the colour of the first ticked light with ticked sections, else of the first that mixes colours.
function wheelColour(sc, list) {
  const mixers = list.filter(colourSections);
  const fx = mixers.find(pickedSections) || mixers[0]; if (!fx) return null;
  const only = pickedSections(fx);
  return readColour(fixtureChannels(fx), lookValues(sc, fx), only ? Math.min(...only) : 0);
}
// Section k's colour on the first ticked light bar where it's ticked, else on the first that has it.
function sectionColour(sc, list, k) {
  const bars = list.filter((f) => colourSections(f) > Math.max(k, 1));
  const fx = bars.find((f) => pickedSections(f)?.has(k)) || bars[0];
  return fx ? readColour(fixtureChannels(fx), lookValues(sc, fx), k) : null;
}
// readColour's colour at the brightness it is set to: what the RGB and hex boxes show.
const atLevel = (c) => c.rgb.map((x) => Math.round((x * c.level) / 255));
// Dimmer slider position: the first ticked fixture's dimmer, or its brightest colour if it has none.
function wheelDimmer(sc, list) {
  for (const fx of list) {
    const chs = fixtureChannels(fx), v = lookValues(sc, fx);
    const dim = chs.findIndex(isDimmerChannel);
    const at = dim >= 0 ? [dim] : colourChannels(chs).mode === 'rgb' ? colourFaders(chs) : [];
    const set = at.filter((i) => v[i] !== undefined);
    if (set.length) return dmxToPct(Math.max(...set.map((i) => v[i])));
  }
  return 100;
}
const tickedExtra = (fx, name) => extraChannels(fixtureChannels(fx), name, pickedSections(fx));
function wheelExtra(sc, list, name) {
  for (const fx of list) { const i = tickedExtra(fx, name)[0]; if (i !== undefined) return lookValues(sc, fx)[i] ?? 0; }
  return 0;
}
// "Par 1, Light bar 2 (section 3)": what the picker is about to colour.
const colourTargets = (list) => list.filter(colourSections).map((f) => {
  const on = pickedSections(f);
  return on ? `${f.name} (section${on.size > 1 ? 's' : ''} ${[...on].sort((a, b) => a - b).map((k) => k + 1).join(', ')})` : f.name;
}).join(', ');

function tickTools() {
  const list = tickedFixtures(), n = list.length;
  // with only the clicked lights showing, offer to remove only what they have
  const has = (attr) => !S.fxFocus || list.some((f) => fixtureChannels(f).some((c) => ATTR_RE[attr].test(c.trim())));
  const rm = (attr, label) => (has(attr) ? `<button data-rm="${attr}">${label}</button>` : '');
  return `<div id="tick-tools" class="cw-row">
      ${S.fxFocus ? `<button id="fx-show-all" title="Go back to the cards of every light (or click an empty part of the preview)">← All lights</button>
      <span class="muted">Editing ${n} light${n === 1 ? '' : 's'}. Shift-click another on the preview to add it</span>`
    : `<label><input type="checkbox" id="fx-all" ${n === S.show.fixtures.length ? 'checked' : ''}/> Select all</label>
      <span class="muted">${n} of ${S.show.fixtures.length} ticked</span>`}
      <span class="rm-group" title="Take one thing out of the look for the selected fixtures; everything else stays">Remove
        ${rm('colour', 'Colour')}${rm('dimmer', 'Dimmer')}${rm('position', 'Position')}<button data-rm="all" class="danger">All</button></span>
    </div>`;
}

// The slider's number, drawn right away: added a moment later (valueedit.js), it can wrap a row and shift the cards.
const readout = (text) => `<span class="rv rv-auto">${text}</span>`;

function colourPanel(sc) {
  const list = tickedFixtures();
  const mixers = list.filter(colourSections).length;
  const n = sectionsIn(list), bars = list.filter((f) => colourSections(f) > 1);
  const barPicks = bars.map(pickedSections);
  const extras = ['White', 'Amber', 'UV', 'Lime', 'Warm white', 'Cool white'].filter((x) => list.some((f) => tickedExtra(f, x).length));
  const targets = colourTargets(list), off = mixers ? '' : 'disabled';
  // With only the clicked lights showing, leave out what none of them has.
  const dims = extras.length || list.some((f) => { const chs = fixtureChannels(f); return chs.some(isDimmerChannel) || colourFaders(chs).length; });
  const shape = !S.fxFocus || mixers ? '' : dims ? 'no-wheel' : 'hidden';
  const note = shape ? '' : !list.length ? 'Tick the fixtures you want to colour, below.'
    : !mixers ? `${list.length === 1 ? "This light doesn't" : "These lights don't"} mix colours, so the wheel is off.`
      : mixers < list.length ? `${list.length - mixers} of the ${list.length} ticked don't mix colours, so the wheel skips ${list.length - mixers === 1 ? 'it' : 'them'}.` : '';
  return `<div id="colour-panel" class="${mixers ? '' : 'off'} ${shape}">
      <div class="cw-wheel" tabindex="${mixers ? 0 : -1}" role="group" aria-label="Colour wheel" title="Drag to pick a colour: round for the colour, towards the middle for white. Arrow keys nudge it."><span class="cw-dot hidden"></span></div>
      <div class="cw-side">
        ${mixers ? `<div class="cw-target" title="${esc(targets)}"><span class="muted">Colouring</span> ${esc(targets)}</div>` : ''}
        <div class="cw-row cw-now">
          <span class="cw-chip"></span>
          ${['Red', 'Green', 'Blue'].map((c, i) => `<label title="${c}, 0-255. Up and down arrows change it by 1, or by 10 with Shift">${c[0]} <input class="cw-rgb" data-c="${i}" aria-label="${c}" inputmode="numeric" maxlength="3" autocomplete="off" ${off} /></label>`).join('')}
          <input class="cw-hex" aria-label="Colour code" size="8" maxlength="7" spellcheck="false" placeholder="#rrggbb" title="Type a colour code, such as #ff7a00" ${off} />
        </div>
        ${bars.length ? `<div class="cw-row cw-secs" title="Which sections the picker colours, on every ticked light bar. Click several to colour them together. To pick different sections on one bar, use the numbers on its card."><span class="muted">Sections</span>
          ${sectionButtons(n, (k) => barPicks.filter((on) => on?.has(k)).length, bars.length)}</div>` : ''}
        <div class="cw-row cw-extras">
          <label title="Sets only the dimmer of the selected fixtures (fixtures with no dimmer channel: their colour, kept the same hue)">Dimmer <input type="range" id="sel-int" min="0" max="100" value="${wheelDimmer(sc, list)}" data-default="100" data-unit="%" />${readout(`${wheelDimmer(sc, list)}%`)}</label>
          <span><button id="sel-full">Full</button> <button id="sel-off">Off</button></span>
          ${extras.map((x) => `<label title="${x === 'White' ? 'The white LEDs. The wheel sets this for pale colours; move it to add more or less' : `Adds the ${x} LEDs to the colour. The wheel leaves this where you put it`}">${x} <input type="range" class="cw-x" data-x="${x}" min="0" max="255" value="${wheelExtra(sc, list, x)}" data-default="0" />${readout(wheelExtra(sc, list, x))}</label>`).join('')}
        </div>
        ${note ? `<div class="muted small cw-note">${note}</div>` : ''}
      </div>
    </div>`;
}

// Move the wheel's dot, code, sliders and section colours to match the look.
// typed: a box was just typed in, so show what the look really holds there too.
function refreshColourPanel(sc, typed = false) {
  const el = $('#colour-panel'); if (!el) return;
  const list = tickedFixtures();
  const c = wheelColour(sc, list);
  const lit = !!c && c.level > 0;
  const dot = $('.cw-dot', el);
  dot.classList.toggle('hidden', !lit);
  if (lit) {
    const p = hsToPoint(rgbToHs(c.rgb));
    dot.style.left = `${50 + p.x * 50}%`; dot.style.top = `${50 + p.y * 50}%`; dot.style.background = toHex(c.rgb);
  }
  const now = c && atLevel(c);
  $('.cw-chip', el).style.background = now ? toHex(now) : '';
  const box = (b, v) => { if (typed || document.activeElement !== b) b.value = v; };
  box($('.cw-hex', el), now ? toHex(now) : '');
  $$('.cw-rgb', el).forEach((b, i) => box(b, now ? now[i] : ''));
  const slide = (r, v) => { if (r && document.activeElement !== r) r.value = v; };
  slide($('#sel-int', el), wheelDimmer(sc, list));
  for (const r of $$('.cw-x', el)) slide(r, wheelExtra(sc, list, r.dataset.x));
  for (const b of $$('.cw-secs [data-sec] i', el)) {
    const s = sectionColour(sc, list, Number(b.parentElement.dataset.sec));
    b.style.background = s && s.level ? toHex(s.rgb) : '';
  }
  for (const card of $$('#fixture-cards .fx-card')) {
    const fx = S.show.fixtures.find((f) => f.id === card.dataset.fx); if (!fx) continue;
    const chs = fixtureChannels(fx), v = lookValues(sc, fx);
    $$('.cw-secs i', card).forEach((i, k) => { const s = readColour(chs, v, k); i.style.background = s && s.level ? toHex(s.rgb) : ''; });
    const pick = $('.fx-color', card); if (pick && document.activeElement !== pick) pick.value = cardColour(chs, v);
  }
}
function redrawColourPanel(sc) {
  const el = $('#colour-panel'); if (!el) return;
  el.outerHTML = colourPanel(sc);
  $('#tick-tools').outerHTML = tickTools();
  $('.group-bar').outerHTML = groupBar(S.selectedFixtures, { edit: true });
  refreshColourPanel(sc);
}
// The colour button on a fixture's card: its colour at the brightness its faders are at.
function cardColour(chs, v) {
  const c = readColour(chs, v);
  return c ? toHex(atLevel(c)) : '#000000';
}

function fixtureCard(fx, sc) {
  const chs = fixtureChannels(fx);
  const vals = (sc.values && sc.values[fx.id]) || {};
  const col = colourChannels(chs);
  const sel = S.selectedFixtures.has(fx.id), picks = pickedSections(fx);
  return `<div class="fx-card ${sel ? 'sel' : ''}" data-fx="${fx.id}">
    <div class="fx-head">
      <label><input type="checkbox" class="fx-sel" ${sel ? 'checked' : ''}/> <b>${esc(fx.name)}</b></label>
      <span class="muted">@${addrText(fx)}</span>
      ${col.mode ? `<input type="color" class="fx-color" value="${cardColour(chs, vals)}" title="Set colour" />` : ''}
    </div>
    ${col.sections > 1 ? `<div class="cw-secs" title="Which of this light's sections the colour faders and the picker change. All moves every section together; click several numbers to move just those.">
      <span class="muted">Sections</span> ${sectionButtons(col.sections, (k) => (picks?.has(k) ? 1 : 0))}
      <button class="link fx-every">${everyFader.has(fx.id) ? 'One set of faders' : `Show all ${colourFaders(chs).length} faders`}</button></div>` : ''}
    <div class="faders">
      ${isMover(fx) ? positionPad(fx, sc) : ''}
      ${chs.map((n, i) => {
        const inc = vals[i] !== undefined;
        const rg = channelRanges(fx, i);
        const cur = inc ? rangeAt(rg, vals[i]) : -1;
        const pct = isDimmerChannel(n) && !prefs.dimmerRaw;
        return `<div class="fader ${inc ? 'inc' : ''} ${rg ? 'ranged' : ''} ${faderHidden(fx, i) ? 'hidden' : ''}" data-name="${esc(n)}">
          <span class="fval" data-ch="${i}" title="Click to type a value (${pct ? '0-100%' : '0-255'}). Leave it empty, or Alt-click, to take it out of the look">${inc ? chValueText(n, vals[i]) : '–'}</span>
          <input type="range" orient="vertical" min="0" max="255" value="${vals[i] ?? 0}" data-ch="${i}" data-default="${(fx.defaults && fx.defaults[i]) ?? 0}" ${rg ? `title="${esc(rg.map(([a, b, l]) => `${a}-${b} ${l}`).join('\n'))}"` : ''} />
          <span class="fname" title="${esc(n)}">${esc(n)}</span>
          <button class="frm" data-ch="${i}" title="Take ${esc(n)} out of this look (other channels stay)" ${inc ? '' : 'disabled'}>✕</button>
          ${rg ? `<select class="frange" data-ch="${i}" title="What this channel does at each value">
            <option value="" ${cur < 0 ? 'selected' : ''}>${inc ? 'Other value' : 'Choose…'}</option>
            ${rg.map(([a, b, l], k) => `<option value="${k}" ${k === cur ? 'selected' : ''}>${esc(l)} (${a}${b !== a ? `–${b}` : ''})</option>`).join('')}
          </select>` : ''}
        </div>`;
      }).join('')}
    </div>
  </div>`;
}

// Pan / tilt pad for moving heads: drag the dot (pan across, tilt up / down).
function positionPad(fx, sc) {
  const pt = scenePanTilt(sc, fx);
  const set = pt.pan !== null || pt.tilt !== null;
  const d = panTiltDegrees(fx, { pan: pt.pan ?? 0.5, tilt: pt.tilt ?? 0.5 });
  return `<div class="pos-pad-wrap ${set ? 'inc' : ''}">
    <div class="pos-pad" data-fx="${fx.id}" title="Drag to set Pan (across) and Tilt (up / down). Double-click to centre.">
      <span class="pos-cross"></span>
      <span class="pos-dot" style="left:${((pt.pan ?? 0.5) * 100).toFixed(2)}%;top:${((1 - (pt.tilt ?? 0.5)) * 100).toFixed(2)}%"></span>
    </div>
    <span class="pos-read">${set ? `P ${d.pan}° T ${d.tilt}°` : 'Position'}</span>
  </div>`;
}

function refreshPositionPads(sc) {
  for (const pad of $$('#fixture-cards .pos-pad')) {
    const fx = S.show.fixtures.find((f) => f.id === pad.dataset.fx); if (!fx) continue;
    const pt = scenePanTilt(sc, fx);
    const set = pt.pan !== null || pt.tilt !== null;
    const dot = $('.pos-dot', pad);
    dot.style.left = `${((pt.pan ?? 0.5) * 100).toFixed(2)}%`; dot.style.top = `${((1 - (pt.tilt ?? 0.5)) * 100).toFixed(2)}%`;
    pad.parentElement.classList.toggle('inc', set);
    const d = panTiltDegrees(fx, { pan: pt.pan ?? 0.5, tilt: pt.tilt ?? 0.5 });
    $('.pos-read', pad.parentElement).textContent = set ? `P ${d.pan}° T ${d.tilt}°` : 'Position';
  }
}

// Set channel `ci` (by name match) on the fixture and, if it's selected, all selected fixtures.
function setSceneChannel(sc, fx, ci, value, opts = {}) {
  const name = fixtureChannels(fx)[ci];
  const targets = S.selectedFixtures.has(fx.id) && !opts.only ? S.show.fixtures.filter((f) => S.selectedFixtures.has(f.id)) : [fx];
  for (const t of targets) {
    const together = togetherChannels(fx, ci, t);
    if (together) { // one fader for several sections of a light bar
      if (!together.length) continue;
      const v = ((sc.values = sc.values || {})[t.id] = sc.values[t.id] || {});
      for (const i of together) { if (value === null) delete v[i]; else v[i] = value; }
      continue;
    }
    // same place first, so section 3's Red moves section 3 on the other bars too
    const same = (n) => String(n || '').toLowerCase() === name.toLowerCase();
    const chs = fixtureChannels(t);
    const idx = same(chs[ci]) ? ci : chs.findIndex(same);
    if (idx < 0) continue;
    sc.values = sc.values || {};
    sc.values[t.id] = sc.values[t.id] || {};
    if (value === null) delete sc.values[t.id][idx];
    else sc.values[t.id][idx] = value;
  }
}

// rgb: [r, g, b], 0-255. opts: see setColour. Lights that can't mix colours are left alone.
function applyColorToFixtures(sc, fxList, rgb, opts) {
  sc.values = sc.values || {};
  for (const fx of fxList) {
    const v = sc.values[fx.id] || {};
    if (setColour(fixtureChannels(fx), v, rgb, opts)) sc.values[fx.id] = v;
  }
}

// The picker: colours every ticked light, and on a light bar only its ticked sections.
function colourTicked(sc, rgb, opts) {
  for (const fx of tickedFixtures()) applyColorToFixtures(sc, [fx], rgb, { ...opts, only: pickedSections(fx) });
}

// Dimmer for the selected fixtures. Only the dimmer changes; a fixture with no dimmer channel keeps
// its colour's hue and gets brighter / darker (white if it has no colour in the look yet).
function setIntensity(sc, fxList, val) {
  for (const fx of fxList) {
    const chs = fixtureChannels(fx);
    sc.values = sc.values || {};
    const v = (sc.values[fx.id] = sc.values[fx.id] || {});
    const hasDim = chs.some((c) => isDimmerChannel(c));
    if (hasDim) { chs.forEach((c, i) => { if (isDimmerChannel(c)) v[i] = val; }); continue; }
    const col = chs.map((c, i) => (/^(red|green|blue|white|amber|uv)$/i.test(c) ? i : -1)).filter((i) => i >= 0);
    const peak = Math.max(0, ...col.map((i) => v[i] ?? 0));
    if (peak > 0) for (const i of col) v[i] = Math.round(((v[i] ?? 0) / peak) * val);
    else for (const i of col) v[i] = /^(amber|uv)$/i.test(chs[i]) ? 0 : val;
  }
}

// Take one attribute (colour, dimmer, position) or everything out of a look for some fixtures.
const ATTR_RE = { colour: /^(red|green|blue|white|amber|uv|lime|cyan|magenta|yellow|warm ?white|cool ?white|colou?r.*|cto|ctb)$/i, dimmer: /^(dimmer|intensity|master)$/i, position: /^(pan|tilt)( ?fine)?$/i };
function removeAttribute(sc, fxList, attr) {
  for (const fx of fxList) {
    const v = sc.values && sc.values[fx.id]; if (!v) continue;
    if (attr === 'all') { delete sc.values[fx.id]; continue; }
    fixtureChannels(fx).forEach((n, i) => { if (ATTR_RE[attr].test(n.trim())) delete v[i]; });
    if (!Object.keys(v).length) delete sc.values[fx.id];
  }
}

// Dimmer channels show as % (0% = DMX 0, 100% = DMX 255) unless Settings says raw DMX.
const isDimmerChannel = (n) => /^(dimmer|intensity|master)$/i.test(String(n || '').trim());
const dmxToPct = (v) => Math.round((Number(v) / 255) * 100);
const pctToDmx = (p) => Math.max(0, Math.min(255, Math.round((Number(p) / 100) * 255)));
const chValueText = (name, v) => (isDimmerChannel(name) && !prefs.dimmerRaw ? `${dmxToPct(v)}%` : String(v));

// ---------------------------------------------------------------- UI: live page

let liveCapture = null; // button id while recording its key

function newButton(ref) {
  return { id: uid('lb'), w: 1, h: 1, speed: 1, label: '', ref: ref || (S.show.scenes[0] ? S.show.scenes[0].id : '__blackout'), color: '', mode: 'toggle', fade: 0, key: '', group: '' };
}

function buttonColor(b) { return b.color || refInfo(b.ref).color || '#888888'; }
function buttonLabel(b) { return b.label || refInfo(b.ref).name; }

// Button size (Live toolbar): how tall a 1 x 1 button is and how far apart buttons sit.
// Large keeps the old shape (row height follows the column width); the others are fixed heights
// so you can fit more buttons on screen. Long names wrap onto a second line.
const LIVE_SIZES = {
  large: { label: 'Large', gap: 12, ratio: 1.35, min: 48 },
  medium: { label: 'Medium', gap: 8, h: 64 },
  small: { label: 'Small', gap: 6, h: 46 },
  slim: { label: 'Slim', gap: 4, h: 32 },
};
const liveSize = () => LIVE_SIZES[S.show.live.size] || LIVE_SIZES.large;
const liveGap = () => liveSize().gap;
const LIVE_PAD = 14;
function sizeLiveRows() {
  const grid = $('#live-grid'); if (!grid) return;
  const cols = Number(S.show.live.columns) || 6;
  const z = liveSize(), gap = z.gap;
  grid.style.gap = `${gap}px`;
  if (z.h) { grid.style.gridAutoRows = `${z.h}px`; return; }
  const w = grid.clientWidth - LIVE_PAD * 2;
  if (w <= 0) return;
  const cell = (w - gap * (cols - 1)) / cols;
  grid.style.gridAutoRows = `${Math.max(z.min, Math.round(cell / z.ratio))}px`;
}

// A speed knob: drag up / down to change, double-click to go back to 1x. 1x sits at the top.
function knobHtml(attrs, v, size = '') {
  const f = (Math.log2(v) - Math.log2(SPEED_MIN)) / (Math.log2(SPEED_MAX) - Math.log2(SPEED_MIN));
  const a0 = -135, a1 = a0 + f * 270;
  const pt = (deg) => { const r = (deg - 90) * Math.PI / 180; return `${(18 + 13 * Math.cos(r)).toFixed(2)} ${(18 + 13 * Math.sin(r)).toFixed(2)}`; };
  const arc = (from, to) => `M ${pt(from)} A 13 13 0 ${Math.abs(to - from) > 180 ? 1 : 0} ${to > from ? 1 : 0} ${pt(to)}`;
  return `<span class="knob ${size}" ${attrs} title="Speed ${fmtSpeed(v)}: drag up or down, double-click for 1×"><svg viewBox="0 0 36 36"><path class="kt" d="${arc(-135, 135)}"/>${Math.abs(a1) > 0.5 ? `<path class="kv" d="${arc(0, a1)}"/>` : ''}<circle class="kd" cx="${pt(a1).split(' ')[0]}" cy="${pt(a1).split(' ')[1]}" r="2.6"/></svg><b>${fmtSpeed(v)}</b></span>`;
}
const fmtSpeed = (v) => `${v >= 1 ? v.toFixed(v >= 2 ? 1 : 2) : v.toFixed(2)}×`.replace('.00×', '×');

function knobTarget(el) {
  const id = el.dataset.id;
  if (el.dataset.knob === 'lb') return buttonById(id);
  if (el.dataset.knob === 'ch') return work('chases');
  if (el.dataset.knob === 'ef') return work('effects');
  return null;
}
// A chase's or effect's own knob is one of its unsaved changes; a Live button's works in Perform too.
const knobOpts = (el) => ({ render: false, ...(el.dataset.knob === 'lb' ? { perform: true } : { look: true }) });
let knobMovedAt = 0;
function setKnob(el, v) {
  const tmp = document.createElement('span');
  tmp.innerHTML = knobHtml('', v, el.classList.contains('small') ? 'small' : '');
  el.innerHTML = tmp.firstChild.innerHTML; el.title = tmp.firstChild.title;
  const out = el.parentElement && el.parentElement.querySelector('.knob-bpm');
  if (out) out.textContent = out.dataset.bpm ? `${Math.round(Number(out.dataset.bpm) * v * 10) / 10} BPM` : '';
}
function wireKnobs() {
  let drag = null;
  document.addEventListener('mousedown', (e) => {
    if (e.target.closest('input.rv-edit')) return;
    const el = e.target.closest('.knob[data-knob]'); if (!el || e.button !== 0) return;
    const t = knobTarget(el); if (!t) return;
    e.preventDefault(); e.stopPropagation();
    drag = { el, t, y: e.clientY, v0: speedOf(t) };
  }, true);
  window.addEventListener('mousemove', (e) => {
    if (!drag) return;
    let v = drag.v0 * 2 ** ((drag.y - e.clientY) / (e.shiftKey ? 240 : 60));
    v = Math.max(SPEED_MIN, Math.min(SPEED_MAX, v));
    if (Math.abs(v - 1) < 0.04) v = 1; // a soft detent at 1x
    drag.t = knobTarget(drag.el) || drag.t;
    drag.t.speed = Math.round(v * 100) / 100; drag.moved = true;
    setKnob(drag.el, drag.t.speed);
  });
  window.addEventListener('mouseup', () => {
    if (!drag) return;
    const d = drag; drag = null;
    if (!d.moved) return;
    knobMovedAt = Date.now();
    const v = d.t.speed; d.t.speed = d.v0;
    mutate(() => { d.t.speed = v; }, knobOpts(d.el));
  });
  // click the knob's number to type a speed
  document.addEventListener('click', (e) => {
    const b = e.target.closest('.knob[data-knob] b'); if (!b || Date.now() - (knobMovedAt || 0) < 300) return;
    const el = b.closest('.knob'); const t = knobTarget(el); if (!t) return;
    e.stopPropagation(); e.preventDefault();
    editNumber(b, { value: speedOf(t), min: SPEED_MIN, max: SPEED_MAX, step: 0.01, width: 58,
      onSet: (v) => { const to = knobTarget(el); if (!to) return; mutate(() => { to.speed = Math.round(v * 100) / 100; }, knobOpts(el)); setKnob(el, to.speed); } });
  }, true);
  document.addEventListener('dblclick', (e) => {
    if (e.target.closest('input.rv-edit')) return;
    const el = e.target.closest('.knob[data-knob]'); if (!el) return;
    const t = knobTarget(el); if (!t) return;
    e.stopPropagation();
    mutate(() => { t.speed = 1; }, knobOpts(el));
    setKnob(el, 1);
  }, true);
}

function renderLive() {
  const L = S.show.live;
  $('#live-bpm').value = L.bpm;
  if (document.activeElement !== $('#back-fade')) $('#back-fade').value = L.backFade ?? 2;
  $('#live-size').innerHTML = Object.entries(LIVE_SIZES).map(([k, z]) => `<option value="${k}" ${(L.size || 'large') === k ? 'selected' : ''}>${z.label}</option>`).join('');
  $('#live-cols').innerHTML = [3, 4, 5, 6, 7, 8, 10, 12, 14, 16].map((n) => `<option value="${n}" ${Number(L.columns) === n ? 'selected' : ''}>${n}</option>`).join('');
  $('#live-edit').checked = S.liveEdit;
  $('#live-edit').closest('label').classList.toggle('on', S.liveEdit);
  $('#live-master').value = Math.round(S.liveMaster * 100);
  $('#live-touch').checked = L.touchExclusive !== false;
  $('#live-follow-all').checked = !!L.followAll;
  $('#live-song-bpm').checked = !!L.songBpm;
  $('#live-input-bpm').checked = !!L.inputBpm;
  $('#bpm-in-wrap').classList.toggle('hidden', !L.inputBpm);
  if (!!L.inputBpm !== bpmIn.on) { if (L.inputBpm) startBpmInput(); else stopBpmInput(); }
  refreshDeviceLists();
  updateTempoUi();
  const cols = Number(L.columns) || 6;
  layoutButtons(L.buttons, cols);
  // While editing, the groups follow what you see; otherwise the saved groups stand.
  if (S.liveEdit || L.buttons.some((b) => b.tg == null)) assignTouchGroups(L.buttons);
  const grid = $('#live-grid');
  grid.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
  grid.classList.toggle('editing', S.liveEdit);
  grid.dataset.size = L.size || 'large';
  sizeLiveRows();
  const place = (c, r, w = 1, h = 1) => `grid-column:${c + 1} / span ${w};grid-row:${r + 1} / span ${h}`;
  const touchOn = L.touchExclusive !== false;
  let html = '';
  // In edit mode the empty cells show, so you can see which buttons touch; click one to add a button there.
  if (S.liveEdit || (!L.buttons.length && !S.performing)) {
    const occ = new Set(L.buttons.flatMap((b) => { const o = []; for (let r = b.row; r < b.row + b.h; r++) for (let c = b.col; c < b.col + b.w; c++) o.push(`${c},${r}`); return o; }));
    const rows = Math.max(rowsUsed(L.buttons) + 1, 2);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (!occ.has(`${c},${r}`)) html += `<button class="lcell" data-c="${c}" data-r="${r}" style="${place(c, r)}" title="Add a button here">+</button>`;
  }
  html += L.buttons.map((b) => {
    const info = refInfo(b.ref);
    const missing = !refExists(b.ref);
    const linked = touchOn && touchGroupOf(L.buttons, b.id).length > 0;
    const knob = info.kind === 'chase' || info.kind === 'effect' ? knobHtml(`data-knob="lb" data-id="${b.id}"`, speedOf(b), 'small') : '';
    return `<button class="lbtn ${isLiveOn(b.id) ? 'on' : ''} ${S.liveEdit && b.id === S.selectedButtonId ? 'sel' : ''} ${missing ? 'missing' : ''}" data-lb="${b.id}" style="--c:${buttonColor(b)};${place(b.col, b.row, b.w, b.h)}">
      <span class="bar" style="background:${buttonColor(b)}"></span>
      <span class="mode">${b.mode === 'flash' ? 'FLASH' : ''}${b.group ? ` · ${esc(b.group)}` : ''}${linked ? `<span class="linked" title="Group ${b.tg || ''}: touches other buttons, so only one of them is on at a time (per fixture, when fixtures are picked)">⇋${S.liveEdit && b.tg ? ` ${b.tg}` : ''}</span>` : ''}</span>
      ${b.key ? `<span class="key kbd">${esc(formatCombo(b.key, IS_MAC))}</span>` : ''}
      ${knob}
      <span class="kind">${missing ? 'missing' : { scene: b.ref === '__blackout' ? 'blackout' : 'scene', chase: 'chase', effect: 'effect', mode: 'fixture mode' }[info.kind]}</span>
      <span class="name">${esc(buttonLabel(b))}</span>
      <span class="lvl"></span>
      ${S.liveEdit ? '<span class="rs" title="Drag to resize"></span>' : ''}
    </button>`;
  }).join('');
  grid.innerHTML = html;
  renderLiveFixtures();
  renderLiveSide();
}

// The fixture strip on the Live page: pick fixtures so the next button press only works on them.
function renderLiveFixtures() {
  const bar = $('#live-fx-bar'); if (!bar) return;
  S.liveSel = S.liveSel || new Set();
  const fx = S.show.fixtures;
  bar.classList.toggle('hidden', !fx.length);
  const sel = S.liveSel;
  // Sections: only while a picked light has some. The numbers work on every picked light bar.
  const n = Math.max(0, ...fx.filter((f) => sel.has(f.id)).map(liveSections));
  S.liveSecs = new Set([...(S.liveSecs || [])].filter((k) => k < n));
  const secs = S.liveSecs, pick = liveSelection();
  const chip = (f) => {
    const has = liveSections(f), some = secs.size && has && sel.has(f.id), mine = some && pick.get(f.id);
    const none = some && !pick.has(f.id);
    return `<button class="fxchip ${sel.has(f.id) ? 'on' : ''} ${none ? 'none' : ''}" data-livefx="${f.id}" title="${none ? `${esc(f.name)} has only ${has} sections, so buttons leave it alone` : `Pick ${esc(f.name)}${has ? ` (then choose which of its ${has} sections)` : ''}`}">${esc(f.name)}${mine ? ` · ${sectionList(mine)}` : ''}</button>`;
  };
  bar.innerHTML = `<span class="muted small">Buttons work on</span>
    <button class="fxchip ${sel.size ? '' : 'on'}" data-livefx="" title="Every fixture (pick some to work on just them)">All fixtures</button>
    ${lightGroups().length ? `<span class="muted small">Groups</span>${lightGroups().map((g) => groupChip(g, sel)).join('')}<span class="muted small">Lights</span>` : ''}
    ${fx.map(chip).join('')}
    ${n ? `<div class="fxsecs" title="Which sections of the picked light bars the buttons work on. Click several to change them together. Lights without sections are always changed whole."><span class="muted small">Sections</span>
      <button class="fxchip ${secs.size ? '' : 'on'}" data-livesec="all">All sections</button>
      ${Array.from({ length: n }, (_, k) => `<button class="fxchip sec ${secs.has(k) ? 'on' : ''}" data-livesec="${k}" aria-label="Section ${k + 1}">${k + 1}</button>`).join('')}</div>` : ''}`;
}

function renderLiveSide() {
  const el = $('#live-side');
  const b = S.liveEdit && buttonById(S.selectedButtonId);
  if (b) {
    el.innerHTML = `
      <h3>Button</h3>
      <div class="grid col">
        <label>Fires <select data-lf="ref">${refOptions(b.ref, { modes: true })}</select></label>
        ${refInfo(b.ref).kind === 'mode' ? (() => { const m = fixtureModes().get(modeKey(b.ref.slice(5))); return m && m.span > 0 ? `<label title="Where in the fixture's range to sit, e.g. strobe slow (0%) to fast (100%)">Setting in its range <span><input data-lf="modeLevel" type="range" min="0" max="100" step="1" value="${Math.round((b.modeLevel ?? 0.5) * 100)}" data-default="50" data-unit="%" /> <span class="muted small">${Math.round((b.modeLevel ?? 0.5) * 100)}%</span></span></label>` : ''; })() : ''}
        ${refInfo(b.ref).kind === 'mode' ? '<p class="muted small">Sets this mode on every fixture that has it (or just the fixtures picked above the buttons). It runs on top of looks, and letting go hands the channel back.</p>' : ''}
        <label>Label <input data-lf="label" value="${esc(b.label)}" placeholder="${esc(refInfo(b.ref).name)}" /></label>
        <label>Colour <span><input data-lf="color" type="color" value="${buttonColor(b)}" /> <button data-act="color-auto" class="link">use its own</button></span></label>
        <label>When pressed <select data-lf="mode">
          <option value="toggle" ${b.mode !== 'flash' ? 'selected' : ''}>Toggle: on until pressed again</option>
          <option value="flash" ${b.mode === 'flash' ? 'selected' : ''}>Flash: on only while held</option>
        </select></label>
        <label>Fade in / out <span><input data-lf="fade" type="number" min="0" step="0.1" value="${b.fade}" class="num" /> s</span></label>
        <label>Size <span><input data-lf="w" type="number" min="1" max="${Number(S.show.live.columns) || 6}" step="1" value="${b.w || 1}" class="num" /> wide × <input data-lf="h" type="number" min="1" max="8" step="1" value="${b.h || 1}" class="num" /> tall</span></label>
        ${refInfo(b.ref).kind === 'chase' || refInfo(b.ref).kind === 'effect' ? `<label>Speed <span class="knob-row">${knobHtml(`data-knob="lb" data-id="${b.id}"`, speedOf(b))}<span class="muted small">this button only, on top of the ${refInfo(b.ref).kind}'s own speed</span></span></label>` : ''}
        <label title="Buttons with the same group name replace each other, like radio buttons">Group <input data-lf="group" value="${esc(b.group || '')}" placeholder="none" /></label>
        <label>Key or foot pedal <span>${b.key ? `<span class="kbd">${esc(formatCombo(b.key, IS_MAC))}</span>` : '<span class="muted">none</span>'}
          <button data-act="set-key" class="kbd ${liveCapture === b.id ? 'capturing' : ''}">${liveCapture === b.id ? 'Press a key…' : 'Set'}</button>
          ${b.key ? '<button data-act="clear-key" class="link">clear</button>' : ''}</span></label>
        <label>MIDI <span>${midiKeysFor(`live:${b.id}`).map((k) => `<span class="kbd">${esc(describeMidiKey(k))}</span>`).join(' ') || '<span class="muted">none</span>'}
          <button data-act="midi-learn" class="kbd ${midi.learn === `live:${b.id}` ? 'capturing' : ''}">${midi.learn === `live:${b.id}` ? 'Play a note or pad…' : 'Learn'}</button>
          ${midiKeysFor(`live:${b.id}`).length ? '<button data-act="midi-clear" class="link">clear</button>' : ''}</span></label>
      </div>
      <p class="muted small">Most USB foot pedals type a key (often Page Down, an arrow or Space). Click Set and press the pedal. On the Live page, button keys take priority over the normal shortcuts.</p>
      <p><button data-act="dup">Duplicate</button> <button data-act="del" class="danger">Delete button</button></p>`;
    return;
  }
  const active = liveButtons().filter((b) => isLiveOn(b.id));
  const scopeOf = (b) => { const fx = new Set(); let all = false; for (const [, L] of layersOf(b.id)) if (L.releasedAt == null) { const l = layerParts(L, S.show.fixtures); if (!l) all = true; else l.forEach((p) => fx.add(p.secs ? `${p.fx.name} · ${sectionList(p.secs)}` : p.fx.name)); } return all ? '' : ` <span class="muted small">(${esc([...fx].join(', '))})</span>`; };
  el.innerHTML = `
    <h3>On stage now</h3>
    <div class="active-list">${active.map((x) => `<div><span class="swatch" style="background:${buttonColor(x)}"></span>${esc(buttonLabel(x))}${scopeOf(x)} <span class="muted small">${isModLayer(x) ? 'on top' : 'base'}</span> <button class="link" data-act="rel" data-id="${x.id}">release</button></div>`).join('') || '<span class="muted">Nothing live. The song timeline or last cue is in control.</span>'}</div>
    ${S.livePos && S.livePos.size ? `<h3>Movers aimed by hand</h3>
    <div class="active-list">${[...S.livePos.keys()].map((id) => S.show.fixtures.find((f) => f.id === id)).filter(Boolean).map((f) => `<div>${esc(f.name)} <button class="link" data-act="rel-pos" data-id="${f.id}">release</button></div>`).join('')}
      <div><button class="link" data-act="rel-pos-all">release all positions</button></div></div>` : ''}
    <h3>How it works</h3>
    <p class="muted small">Drag a moving head (or its target ring) on the stage view to aim it by hand. It holds that position over everything until you release it or press <b>Release all</b>.</p>
    <p class="muted small">Live buttons sit on top of whatever the cue list or song timeline is doing. <b>Looks are the base</b>: the last one you fire wins on the channels it sets. <b>Chases and effects always run on top</b> of the base, so changing the colour under a running colour chase keeps the chase going, and when you release the chase you see the new colour. Release a button to hand its channels back.</p>
    <p class="muted small"><b>Pick fixtures</b> (the strip above the buttons) and a button only works on them: Fixture A red, then Fixture B blue. Pick none to work on everything. Pick a light bar and its <b>Sections</b> show too: click 2, then a button, to change just section 2.</p>
    <p class="muted small">${S.show.live.touchExclusive !== false ? '<b>Touching buttons take turns:</b> buttons side by side or one above the other (⇋) work as a group, so only one of them is on at a time. Leave an empty cell between buttons you want to stack.' : 'Tick <b>Touching buttons take turns</b> to make buttons that touch work as a group, so only one of them is on at a time.'}</p>
    <p class="muted small">Chase and effect buttons have a speed knob: drag it up or down (double-click for 1×). It works on top of the chase's own speed and the tap tempo.</p>
    <p class="muted small">Tick <b>Edit buttons</b> to add (click an empty cell), move (drag), resize (drag the corner), colour and set keys or a foot pedal for buttons. <b>TAP</b> (or T) sets the tempo for chases and effects that follow tap tempo. <b>Release all</b> (X) clears every live button. <b>Back to show</b> (⇧X) lets go of every button and hand-aimed mover and fades back to the show over the time next to it.</p>`;
}

function updateLiveUi() {
  if (!$('#tab-live').classList.contains('active')) return;
  const now = performance.now() / 1000;
  for (const el of $$('#live-grid .lbtn[data-lb]')) {
    const ls = layersOf(el.dataset.lb);
    const amt = ls.reduce((m, [, L]) => Math.max(m, layerAmount(L, now)), 0);
    el.classList.toggle('on', ls.some(([, L]) => L.releasedAt == null));
    el.style.setProperty('--lvl', amt.toFixed(3));
  }
  updateTempoUi();
  const ph = ((now - S.beatAnchor) / beatSeconds(liveBpm())) % 1;
  $('#beat-dot').classList.toggle('on', ph < 0.15);
  if (liveDirty) { liveDirty = false; if (!S.liveEdit) renderLiveSide(); }
}

function captureLiveKey(e) {
  e.preventDefault();
  const combo = comboFromEvent(e);
  if (!combo) return;
  const b = buttonById(liveCapture);
  liveCapture = null;
  if (!b || combo === 'Escape') { renderLiveSide(); return; }
  const other = liveButtons().find((x) => x.key === combo && x !== b);
  mutate(() => { if (other) other.key = ''; b.key = combo; }, { render: false });
  const action = findAction(keymap, combo);
  if (other) toast(`${formatCombo(combo, IS_MAC)} moved from "${buttonLabel(other)}"`);
  else if (action) toast(`${formatCombo(combo, IS_MAC)} is also "${ACTIONS.find((a) => a.id === action).label}". On the Live page it fires this button instead.`);
  renderLive();
}

function wireLive() {
  const grid = $('#live-grid');
  // Which grid cell is under the pointer.
  const cellAt = (e) => {
    const r = grid.getBoundingClientRect(), cols = Number(S.show.live.columns) || 6;
    const rowH = parseFloat(grid.style.gridAutoRows) || 100, gap = liveGap();
    const cw = (grid.clientWidth - LIVE_PAD * 2 - gap * (cols - 1)) / cols;
    const x = e.clientX - r.left - LIVE_PAD, y = e.clientY - r.top - LIVE_PAD + grid.scrollTop;
    return { c: Math.max(0, Math.min(cols - 1, Math.floor(x / (cw + gap)))), r: Math.max(0, Math.floor(y / (rowH + gap))), cols };
  };
  grid.addEventListener('mousedown', (e) => {
    const el = e.target.closest('.lbtn[data-lb]');
    if (!el || e.button !== 0) return;
    const id = el.dataset.lb;
    if (S.liveEdit) {
      // Edit mode: click selects; drag moves it to another free place; the corner handle resizes it.
      const b = buttonById(id); if (!b) return;
      if (S.selectedButtonId !== id) { S.selectedButtonId = id; renderLive(); }
      const resize = !!e.target.closest('.rs');
      const start = cellAt(e), orig = { col: b.col, row: b.row, w: b.w, h: b.h };
      const btnEl = () => grid.querySelector(`.lbtn[data-lb="${id}"]`);
      let moved = false;
      const mv = (ev) => {
        const c = cellAt(ev);
        let n = { ...orig };
        if (resize) { n.w = Math.max(1, orig.w + c.c - start.c); n.h = Math.max(1, Math.min(8, orig.h + c.r - start.r)); }
        else { n.col = Math.max(0, Math.min(c.cols - orig.w, orig.col + c.c - start.c)); n.row = Math.max(0, orig.row + c.r - start.r); }
        if (n.col === b.col && n.row === b.row && n.w === b.w && n.h === b.h) return;
        if (!fits(liveButtons(), id, n.col, n.row, n.w, n.h, c.cols)) return;
        Object.assign(b, n); moved = true;
        const be = btnEl(); if (be) { be.style.gridColumn = `${n.col + 1} / span ${n.w}`; be.style.gridRow = `${n.row + 1} / span ${n.h}`; be.classList.add('moving'); }
      };
      const up = () => {
        window.removeEventListener('mousemove', mv); window.removeEventListener('mouseup', up);
        if (!moved) return;
        const end = { col: b.col, row: b.row, w: b.w, h: b.h };
        Object.assign(b, orig);
        mutate(() => { const x = buttonById(id); if (x) Object.assign(x, end); }, { render: false });
        renderLive();
      };
      window.addEventListener('mousemove', mv); window.addEventListener('mouseup', up);
      return;
    }
    pressLive(id, 'mouse');
    const up = () => { unpressLive(id); window.removeEventListener('mouseup', up); };
    window.addEventListener('mouseup', up);
  });
  $('#live-fx-bar').addEventListener('click', (e) => {
    const s = e.target.closest('[data-livesec]');
    if (s) {
      const k = Number(s.dataset.livesec);
      if (s.dataset.livesec === 'all') S.liveSecs.clear();
      else if (!S.liveSecs.delete(k)) S.liveSecs.add(k);
      renderLiveFixtures();
      return;
    }
    const lg = e.target.closest('[data-lgroup]'), g = lg && lightGroups().find((x) => x.id === lg.dataset.lgroup);
    if (g) {
      S.liveSel = clickGroup(g, idsOf(S.show.fixtures.filter((f) => S.liveSel.has(f.id))), addKey(e));
      if (!addKey(e)) S.liveSecs.clear(); // whole lights, not the sections picked for others
      renderLiveFixtures();
      return;
    }
    const b = e.target.closest('[data-livefx]'); if (!b) return;
    S.liveSel = S.liveSel || new Set();
    const id = b.dataset.livefx;
    if (!id) S.liveSel.clear();
    else if (S.liveSel.has(id)) S.liveSel.delete(id); else S.liveSel.add(id);
    renderLiveFixtures();
  });
  grid.addEventListener('click', (e) => {
    const cell = e.target.closest('.lcell');
    if (cell) addLiveButton({ col: Number(cell.dataset.c), row: Number(cell.dataset.r) });
  });
  new ResizeObserver(() => sizeLiveRows()).observe(grid);
  $('#live-touch').addEventListener('change', (e) => { mutate(() => { S.show.live.touchExclusive = e.target.checked; }, { render: false }); renderLive(); });

  $('#live-add').addEventListener('click', () => addLiveButton());
  $('#tap-btn').addEventListener('mousedown', (e) => { e.preventDefault(); tap(); });
  $('#release-all').addEventListener('click', releaseAllLive);
  $('#back-to-show').addEventListener('click', backToShow);
  $('#back-fade').addEventListener('change', (e) => { mutate(() => { S.show.live.backFade = Math.max(0, Math.min(30, Number(e.target.value) || 0)); }, { render: false, perform: true }); });
  $('#live-master').addEventListener('input', (e) => { S.liveMaster = e.target.value / 100; });
  $('#live-follow-all').addEventListener('change', (e) => { mutate(() => { S.show.live.followAll = e.target.checked; }, { render: false, perform: true }); renderLive(); });
  $('#live-song-bpm').addEventListener('change', (e) => { mutate(() => { S.show.live.songBpm = e.target.checked; }, { render: false, perform: true }); updateTempoUi(); });
  $('#live-input-bpm').addEventListener('change', (e) => {
    mutate(() => { S.show.live.inputBpm = e.target.checked; }, { render: false, perform: true });
    if (e.target.checked) startBpmInput(); else stopBpmInput();
    updateTempoUi();
  });
  $('#bpm-in-device').addEventListener('change', (e) => { prefs.bpmInDevice = e.target.value; savePrefs(); if (S.show.live.inputBpm) startBpmInput(); });
  $('#live-bpm').addEventListener('change', (e) => { mutate(() => { S.show.live.bpm = Math.max(20, Math.min(300, Number(e.target.value) || 120)); }, { render: false, perform: true }); S.beatAnchor = performance.now() / 1000; });
  $('#live-size').addEventListener('change', (e) => { mutate(() => { S.show.live.size = e.target.value; }, { render: false }); renderLive(); });
  $('#live-cols').addEventListener('change', (e) => { mutate(() => { S.show.live.columns = Number(e.target.value); layoutButtons(liveButtons(), S.show.live.columns); }, { render: false }); renderLive(); });
  $('#live-edit').addEventListener('change', (e) => { S.liveEdit = e.target.checked; if (S.liveEdit && !S.selectedButtonId && liveButtons()[0]) S.selectedButtonId = liveButtons()[0].id; liveCapture = null; renderLive(); });

  const side = $('#live-side');
  side.addEventListener('change', (e) => {
    const b = buttonById(S.selectedButtonId); const f = e.target.dataset.lf;
    if (!b || !f) return;
    let v = e.target.value;
    if (f === 'fade') v = Math.max(0, Number(v) || 0);
    if (f === 'modeLevel') v = Math.max(0, Math.min(1, (Number(v) || 0) / 100));
    if (f === 'w' || f === 'h') {
      const cols = Number(S.show.live.columns) || 6, n = Math.max(1, Math.min(f === 'w' ? cols : 8, Math.round(Number(v) || 1)));
      const w = f === 'w' ? n : b.w, h = f === 'h' ? n : b.h;
      let col = Math.min(b.col, cols - w), row = b.row;
      if (!fits(liveButtons(), b.id, col, row, w, h, cols)) { toast('No room there: move it or the buttons around it first', 'error'); renderLiveSide(); return; }
      mutate(() => { Object.assign(b, { w, h, col, row }); }, { render: false });
      renderLive(); return;
    }
    if (f === 'label' || f === 'group') v = v.trim();
    mutate(() => { b[f] = v; }, { render: false });
    renderLive();
  });
  side.addEventListener('click', (e) => {
    const act = e.target.dataset.act; if (!act) return;
    if (act === 'rel') { releaseLive(e.target.dataset.id); return; } // a button id: all its layers
    if (act === 'rel-pos') { releaseLivePositions(e.target.dataset.id); return; }
    if (act === 'rel-pos-all') { releaseLivePositions(); return; }
    const b = buttonById(S.selectedButtonId); if (!b) return;
    if (act === 'set-key') { liveCapture = b.id; renderLiveSide(); }
    if (act === 'clear-key') { mutate(() => { b.key = ''; }, { render: false }); renderLive(); }
    if (act === 'midi-learn') { const a = `live:${b.id}`; midi.learn = midi.learn === a ? null : a; if (midi.learn) startMidi(); renderLiveSide(); }
    if (act === 'midi-clear') { mutate(() => { for (const k of midiKeysFor(`live:${b.id}`)) delete midiMap().map[k]; }, { render: false }); renderLiveSide(); }
    if (act === 'color-auto') { mutate(() => { b.color = ''; }, { render: false }); renderLive(); }
    if (act === 'dup') { mutate(() => { const c = { ...b, id: uid('lb'), key: '' }; Object.assign(c, firstFree(liveButtons(), Number(S.show.live.columns) || 6, b.w, b.h)); liveButtons().splice(liveButtons().indexOf(b) + 1, 0, c); S.selectedButtonId = c.id; }, { render: false }); renderLive(); }
    if (act === 'del') { releaseLive(b.id); mutate(() => { const i = liveButtons().indexOf(b); liveButtons().splice(i, 1); S.selectedButtonId = (liveButtons()[i] || liveButtons()[i - 1] || {}).id || null; }, { render: false }); renderLive(); }
  });
}

function addLiveButton(at) {
  if (S.performing) { lockedToast(); return; }
  // Suggest the next scene/chase/effect that doesn't have a button yet.
  const used = new Set(liveButtons().map((b) => b.ref));
  const all = [...S.show.scenes.map((s) => s.id), ...S.show.chases.map((c) => `chase:${c.id}`), ...S.show.effects.map((f) => `fx:${f.id}`), '__blackout'];
  const ref = all.find((r) => !used.has(r)) || all[0];
  mutate(() => {
    const b = newButton(ref);
    Object.assign(b, at && at.col != null ? at : firstFree(liveButtons(), Number(S.show.live.columns) || 6));
    liveButtons().push(b); S.selectedButtonId = b.id;
  }, { render: false });
  S.liveEdit = true;
  renderLive();
}

// ---------------------------------------------------------------- UI: patch

function renderPatch() {
  const el = $('#patch-panel');
  const conflicts = patchConflicts(S.show.fixtures);
  const nU = universeCount(), many = nU > 1;
  const uOpts = (sel) => Array.from({ length: Math.max(nU, sel) }, (_, i) => `<option value="${i + 1}" ${sel === i + 1 ? 'selected' : ''}>${i + 1}</option>`).join('');
  const slot = nextFreeSlot(S.show.fixtures, 4, nU);
  // Universes with lights on them but nowhere to send them (not worth saying for a show with no DMX at all).
  const unsent = anyOutput() ? outputs().map((o, i) => (o.type === 'none' && S.show.fixtures.some((f) => universeOf(f) === i + 1) ? i + 1 : 0)).filter(Boolean) : [];
  el.innerHTML = `
    ${window.msp.saveRig ? `<div class="rig-tpl"><span class="muted small">Lighting template: your patch, stage, looks and live page, to reuse in other shows.</span>
      <button id="rig-save">Save as template…</button> <button id="rig-load">Load template…</button></div>` : ''}
    <h3>Add fixtures</h3>
    <div class="grid add-fx">
      <label>Name <input id="fx-name" value="Par" /></label>
      <label>Type <select id="fx-profile">
        <option value="library" ${patchUi.profile === 'library' ? 'selected' : ''}>From the fixture library (real models)…</option>
        <optgroup label="Generic">${Object.entries(PROFILES).filter(([k, p]) => k !== 'library' && !p.legacy).map(([k, p]) => `<option value="${k}" ${patchUi.profile === k ? 'selected' : ''}>${k === 'custom' ? 'Another light: make a profile…' : `${esc(p.name)} (${p.channels.length}ch)`}</option>`).join('')}</optgroup>
      </select></label>
      <label>How many <input id="fx-count" type="number" min="1" max="64" value="4" class="num" /></label>
      ${many ? `<label>Universe <select id="fx-univ">${uOpts(slot.universe)}</select></label>` : ''}
      <label>Start address <input id="fx-addr" type="number" min="1" max="512" value="${slot.address}" class="num" /></label>
      <button id="fx-add" class="primary">Add</button>
    </div>
    <div id="lib-picker" class="${patchUi.profile === 'library' ? '' : 'hidden'}">
      <div class="grid">
        <label>Search <input id="lib-q" placeholder="e.g. Chauvet SlimPAR, ADJ Mega, Martin MAC" size="34" value="${esc(patchUi.q)}" /></label>
        <label>Kind <select id="lib-cat"><option value="">Any</option>${['Color Changer', 'Moving Head', 'Dimmer', 'Strobe', 'Pixel Bar', 'Blinder', 'Effect', 'Scanner', 'Laser', 'Smoke', 'Hazer'].map((c) => `<option ${patchUi.cat === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
        <span class="muted small" id="lib-count"></span>
        <button id="lib-new" title="Set up a light that isn't in the library, from its manual">New light profile…</button>
        <button id="lib-import" title="A light profile exported from StageQ, an Open Fixture Library .json or a QLC+ .qxf">Import profile or fixture file…</button>
        <input type="file" id="lib-import-file" accept=".json,.qxf,application/json,text/xml" class="hidden" />
      </div>
      <div class="lib-row">
        <select id="lib-results" size="9"></select>
        <div id="lib-detail" class="muted small"></div>
      </div>
    </div>
    ${conflicts.length ? `<div class="banner error">Address clash: ${conflicts.map(([a, b]) => `${esc(a)} / ${esc(b)}`).join(', ')}</div>` : ''}
    ${unsent.length ? `<div class="banner error">Universe ${unsent.join(', ')} has fixtures but no DMX output yet. <button class="link" id="patch-dmx">Choose where it goes…</button></div>` : ''}
    <h3>Patch</h3>
    <p class="muted small" id="patch-universes">${Array.from({ length: nU }, (_, i) => `Universe ${i + 1}: ${channelsUsed(S.show.fixtures, i + 1)} of 512 channels used`).join(' · ')}
      ${nU < MAX_UNIVERSES ? '<button class="link" id="patch-add-univ">+ Add a universe</button>' : ''}</p>
    <table class="patch">
      <thead><tr><th>Name</th><th>Type</th>${many ? '<th>Universe</th>' : ''}<th>Address</th><th>Uses</th><th>Channels</th><th></th></tr></thead>
      <tbody>
      ${S.show.fixtures.map((fx) => `<tr data-fx="${fx.id}">
        <td><input data-pf="name" value="${esc(fx.name)}" /></td>
        <td>${esc(fixtureTypeName(fx))}</td>
        ${many ? `<td><select data-pf="universe">${uOpts(universeOf(fx))}</select></td>` : ''}
        <td><input data-pf="address" type="number" min="1" max="512" value="${fx.address}" class="num" /></td>
        <td>${fx.address}–${fx.address + fixtureFootprint(fx) - 1}</td>
        <td class="muted">${fixtureChannels(fx).map(esc).join(', ')}</td>
        <td><button data-act="edit-ch" class="link">${fx.ranges && Object.keys(fx.ranges).length ? 'Channels ✓' : 'Channels…'}</button> ${S.show.fixtures.length > 1 ? `<button data-act="copy-looks" class="link" title="Give this light the looks, chases and effects of another one">Copy looks from…</button> ` : ''}<button data-act="del-fx" class="link">Remove</button></td>
      </tr>`).join('') || '<tr><td colspan="7" class="muted">No fixtures patched</td></tr>'}
      </tbody>
    </table>
    ${renderChannelEditor()}`;
  if (patchUi.profile === 'library') renderLibResults();
  renderNameEffects();
}

// Patch → "Copy looks from…": put this light in every look, chase and effect another one is in.
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const listed = (names, max = 6) => names.slice(0, max).join(', ') + (names.length > max ? ` and ${names.length - max} more` : '');
const copyText = (r) => [r.looks && plural(r.looks, 'look'), r.chases && plural(r.chases, 'chase'), r.effects && plural(r.effects, 'effect')].filter(Boolean).join(', ').replace(/, ([^,]*)$/, ' and $1');
function openCopyLooks(id) {
  if (S.performing) { lockedToast(); return; }
  const show = S.show, to = show.fixtures.find((f) => f.id === id), best = bestSource(show, id);
  if (!to || !best) return;
  const dlg = document.createElement('dialog');
  dlg.id = 'copy-looks';
  dlg.className = 'plot-dlg';
  dlg.setAttribute('aria-labelledby', 'copy-looks-title');
  dlg.innerHTML = `<form method="dialog">
    <h3 id="copy-looks-title">Copy looks to ${esc(to.name)}</h3>
    <label>From <select id="copy-from">${S.show.fixtures.filter((f) => f !== to).map((f) => `<option value="${esc(f.id)}" ${f === best ? 'selected' : ''}>${esc(f.name)} · ${esc(fixtureTypeName(f))}</option>`).join('')}</select></label>
    <div class="model-rows" id="copy-says" role="status"></div>
    <div id="copy-groups"></div>
    <div class="row-end"><button type="submit" value="">Cancel</button> <button type="submit" value="copy" class="primary" id="copy-go">Copy looks</button></div>
  </form>`;
  const from = $('#copy-from', dlg);
  let any = false;
  const ready = () => { $('#copy-go', dlg).disabled = !any && !$('#copy-groups input', dlg)?.checked; };
  const preview = () => { // try it on a copy of the show, to say what will happen
    const { fixtures, scenes, chases, effects } = S.show, src = fixtures.find((f) => f.id === from.value);
    const r = copyLooks(structuredClone({ fixtures, scenes, chases, effects }), src.id, to.id), groups = groupsToJoin(S.show, src.id, to.id);
    any = r.looks + r.chases + r.effects > 0;
    const lines = S.show.cues.filter((c) => (c.lightAuto || []).some((l) => l.target === `fx:${src.id}`)).length;
    const a = esc(src.name), b = esc(to.name);
    $('#copy-says', dlg).innerHTML = [
      any ? `<b>${b} joins ${copyText(r)}.</b> Live buttons, songs and cues that use them will light it too.` : `<b>Nothing to copy.</b> ${r.skipped.length ? `${b} can't do what ${a} does.` : `${a} isn't in any look, chase or effect that ${b} isn't already in.`}`,
      any && r.replaced ? `${b} already has its own settings in ${r.replaced} of these looks. The copied ones replace them.` : '',
      any && r.missed.length ? `Not copied, because ${b} has nothing that matches: ${esc(listed(r.missed))}.` : '',
      any && r.skipped.length ? `Left out, because ${b} can't do them: ${esc(listed(r.skipped))}.` : '',
      r.aims ? `Pan and tilt in looks aren't copied. Aim ${b} yourself in Scenes &amp; FX.` : '',
      lines ? `${plural(lines, 'song has', 'songs have')} automation for ${a} alone. That isn't copied.` : '',
      any ? `Your other lights keep their settings. ${r.effects ? "In effects, the other lights' timing shifts to make room for it. " : ''}One Undo takes it all back.` : '',
    ].filter(Boolean).map((x, i) => `<p class="${i ? 'muted small' : ''}">${x}</p>`).join('');
    $('#copy-groups', dlg).innerHTML = groups.length ? `<label class="tick"><input type="checkbox" checked /> <span>Also add ${b} to the light group${groups.length === 1 ? '' : 's'} ${a} is in: ${esc(listed(groups.map((g) => g.name)))}</span></label>` : '';
    ready();
  };
  from.addEventListener('change', preview);
  dlg.addEventListener('change', ready);
  preview();
  document.body.append(dlg);
  dlg.showModal();
  dlg.addEventListener('close', () => {
    dlg.remove();
    if (dlg.returnValue !== 'copy') return;
    if (S.show !== show) { toast('The show changed, so nothing was copied. Click Copy looks from… again.', 'error'); return; } // Undo, or another show
    let r = null, n = 0;
    mutate(() => { r = copyLooks(S.show, from.value, id); if ($('#copy-groups input', dlg)?.checked) n = joinGroups(S.show, from.value, id); }, { render: false });
    renderPatch();
    if (r) toast(`${to.name} joined ${[any && copyText(r), n && plural(n, 'light group')].filter(Boolean).join(', and ')}`);
  }, { once: true });
}

// ---------------------------------------------------------------- fixture library (Open Fixture Library data, bundled)

const patchUi = { profile: 'library', q: '', cat: '', key: '', mode: 0, edit: null };

// Fixtures that are the same type as fx (same model/profile and channel list).
const sameTypeAs = (fx) => S.show.fixtures.filter((f) => fixtureTypeName(f) === fixtureTypeName(fx) && fixtureChannels(f).join('|') === fixtureChannels(fx).join('|'));

// ---- choosing a channel's name from a menu, so StageQ always understands it
// `was` is the name it has now. A name that isn't in the menu shows under Other, just as it is.
const NOT_NAMED = ' none', OTHER = ' other'; // no name in the menu starts with a space
function nameMenu(was, i) {
  const known = menuName(was), plain = isPlainName(was), other = !known && !plain;
  return `<select class="ce-name" data-ch="${i}" aria-label="What channel ${i + 1} does">
      <option value="${NOT_NAMED}" ${plain ? 'selected' : ''}>Not named (${esc(plain && String(was).trim() ? was : `Ch ${i + 1}`)})</option>
      ${NAME_GROUPS.map(([g, names]) => `<optgroup label="${esc(g)}">${names.map((n) => `<option value="${esc(n)}" ${n === known ? 'selected' : ''}>${esc(n)}</option>`).join('')}</optgroup>`).join('')}
      <option value="${OTHER}" ${other ? 'selected' : ''}>Other…</option>
    </select><input class="ce-other ${other ? '' : 'hidden'}" data-ch="${i}" value="${esc(other ? was : '')}" placeholder="e.g. Pattern size" size="14" aria-label="Name of channel ${i + 1}" />
    <div class="ce-note muted small ${other ? '' : 'hidden'}">${other ? esc(nameNote(was)) : ''}</div>`;
}
// The names chosen in the menus inside `el`. One nobody touched stays exactly as it was, spelling and all.
function chosenNames(el, was) {
  return $$('.ce-name', el).map((sel, i) => {
    const old = was[i], typed = sel.parentElement.querySelector('.ce-other');
    if (sel.value === NOT_NAMED) return old !== undefined && isPlainName(old) ? old : `Ch ${i + 1}`;
    if (sel.value !== OTHER) return sel.value === menuName(old) ? old : sel.value;
    const flat = (x) => String(x ?? '').replace(/[\r\n]/g, '').trim(); // as a text box shows it
    if (old !== undefined && flat(typed.value) === flat(old)) return old;
    return typed.value.trim() || `Ch ${i + 1}`;
  });
}
// A menu or an Other box changed: show or hide the box and what StageQ makes of the name.
function nameMenuChanged(t) {
  const cell = t.parentElement, other = $('.ce-name', cell).value === OTHER, box = $('.ce-other', cell), note = $('.ce-note', cell);
  box.classList.toggle('hidden', !other); note.classList.toggle('hidden', !other);
  note.textContent = other ? nameNote(box.value) : '';
  if (other && t !== box) box.focus();
}

// ---- light profiles: a light the person sets up from its manual, once, in one window
// Value ranges: a row for each, and the next one appears by itself until the channel reaches 255.
const OWN_WORDS = ' other';
const rangeOption = (w, on) => `<option value="${esc(w)}" ${on ? 'selected' : ''}>${esc(HINTS[w] || w)}</option>`;
const rangeRow = ({ from, to, label }) => `<div class="rg-row" ${to === '' ? '' : `data-was="${esc(JSON.stringify([from, to, label]))}"`}><input type="number" class="rg-from num" min="0" max="255" value="${from}" aria-label="From" /><span>to</span><input type="number" class="rg-to num" min="0" max="255" value="${to}" placeholder="end" aria-label="To" />
  <select class="rg-what" aria-label="What it does"><option value="">What it does…</option>${label ? rangeOption(label, true) : ''}</select><input class="rg-own hidden" maxlength="120" placeholder="Type what it does" aria-label="What it does" />
  <button type="button" class="link rg-del" aria-label="Remove this range">✕</button></div>`;
function rangeBox(ranges, i) {
  const rows = rowsOf(ranges), next = nextFrom(rows);
  if (next !== null) rows.push({ from: next, to: '', label: '' });
  return `<div class="ce-ranges" data-ch="${i}" role="group" aria-label="Value ranges of channel ${i + 1}">${rows.map(rangeRow).join('')}<div class="rg-says" role="status"></div></div>`;
}
const readRow = (el) => {
  const n = (q) => { const b = $(q, el); return b.value.trim() === '' ? (b.validity.badInput ? NaN : '') : Number(b.value); };
  const what = $('.rg-what', el).value;
  const row = { from: n('.rg-from'), to: n('.rg-to'), label: what === OWN_WORDS ? $('.rg-own', el).value.trim() : what };
  const was = el.dataset.was && JSON.parse(el.dataset.was);
  if (was && was[0] === row.from && was[1] === row.to && String(was[2] ?? '') === row.label) row.kept = was;
  return row;
};
const rowsIn = (box) => $$('.rg-row', box).map(readRow);
const rangesIn = (el) => {
  const ranges = {};
  for (const box of $$('.ce-ranges', el)) { const r = rangesOf(rowsIn(box)); if (r.length) ranges[box.dataset.ch] = r; }
  return ranges;
};
// Why the ranges in `el` can't be saved yet, or ''.
const rangeProblem = (el) => {
  for (const box of $$('.ce-ranges', el)) for (const x of rowsIn(box)) { const why = rowProblem(x); if (why) return `Channel ${Number(box.dataset.ch) + 1}, range from ${x.from}: ${why}.`; }
  return '';
};
// All the words go in the menu when it's first used: a big light can have hundreds of ranges.
function fillRangeMenu(sel) {
  if (sel.dataset.full) return;
  sel.dataset.full = '1';
  const now = sel.value, tr = sel.closest('tr'), name = $('.ce-name', tr), words = rangeWords(name.value === OTHER ? $('.ce-other', tr).value : name.value);
  const known = words.some(([, list]) => list.includes(now));
  let picked = false;
  const opt = (w) => { const on = w === now && !picked; picked ||= on; return rangeOption(w, on); };
  sel.innerHTML = `<option value="">What it does…</option>${now && !known ? opt(now) : ''}${words.map(([g, list]) => `<optgroup label="${esc(g)}">${list.map(opt).join('')}</optgroup>`).join('')}<option value="${OWN_WORDS}">Other…</option>`;
}
// A number or word changed, or a row went (`cut`: the number it started at): keep the rows joined up, one after
// the other, and ask for the next one until 255.
function rangesChanged(box, was = [], cut = null) {
  const rows = $$('.rg-row', box);
  rows.forEach((el, i) => { // a row that followed on from the one before still does
    const before = i ? readRow(rows[i - 1]).to : null, had = i ? was[i - 1]?.to : undefined;
    if (i && Number.isInteger(before) && (had === '' || readRow(el).from === had + 1) && before < 255) $('.rg-from', el).value = before + 1;
  });
  if (cut !== null && rows[cut.at]) $('.rg-from', rows[cut.at]).value = cut.from;
  const blank = (x) => x && x.to === '' && !x.label;
  let now = rowsIn(box);
  while (now.length > 1 && blank(now.at(-1)) && nextFrom(now.slice(0, -1)) === null) { $$('.rg-row', box).at(-1).remove(); now = rowsIn(box); }
  const next = nextFrom(now);
  if (next !== null) $('.rg-says', box).insertAdjacentHTML('beforebegin', rangeRow({ from: next, to: '', label: '' }));
  const bad = now.map(rowProblem);
  $$('.rg-row', box).forEach((el, i) => $('.rg-to', el).classList.toggle('bad', !!bad[i]));
  const why = now.findIndex((_, i) => bad[i]);
  $('.rg-says', box).textContent = why >= 0 ? `From ${now[why].from}: ${bad[why]}.` : next ? `Goes up to ${next - 1} so far. Carry on until 255.` : '';
  box._rows = rowsIn(box);
}
function wireRanges(el) {
  const open = (e) => { if (e.target.classList.contains('rg-what')) fillRangeMenu(e.target); };
  el.addEventListener('pointerdown', open); el.addEventListener('focusin', open);
  el.addEventListener('beforeinput', (e) => { const b = e.target.closest('.ce-ranges'); if (b) b._rows = rowsIn(b); });
  el.addEventListener('focusin', (e) => { const b = e.target.closest('.ce-ranges'); if (b) b._rows = rowsIn(b); });
  el.addEventListener('input', (e) => { const b = e.target.closest('.ce-ranges'); if (b) rangesChanged(b, b._rows); });
  el.addEventListener('change', (e) => {
    const t = e.target, own = t.classList.contains('rg-what') && t.parentElement.querySelector('.rg-own');
    if (!own) return;
    own.classList.toggle('hidden', t.value !== OWN_WORDS);
    if (t.value === OWN_WORDS) own.focus();
    rangesChanged(t.closest('.ce-ranges'), t.closest('.ce-ranges')._rows);
  });
  el.addEventListener('click', (e) => {
    if (!e.target.classList.contains('rg-del')) return;
    const row = e.target.parentElement, box = row.parentElement, at = $$('.rg-row', box).indexOf(row), from = $('.rg-from', row).value;
    row.remove();
    if (!$('.rg-row', box)) $('.rg-says', box).insertAdjacentHTML('beforebegin', rangeRow({ from: 0, to: '', label: '' }));
    rangesChanged(box, rowsIn(box), { at, from });
    box.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
const channelRow = (name, i, ranges, dmx = '', end = '') => `<tr>
        <td>${i + 1}</td>${dmx}
        <td class="ce-cell">${nameMenu(name, i)}</td>
        <td>${rangeBox(ranges, i)}</td>${end}
      </tr>`;

// Make or change a profile. onSaved gets the saved light and the mode that was showing.
function openProfile(draft, at = 0, onSaved = () => {}) {
  const dlg = document.createElement('dialog'), start = JSON.stringify(draft);
  dlg.id = 'profile-dlg';
  dlg.className = 'plot-dlg';
  dlg.setAttribute('aria-labelledby', 'pf-title');
  dlg.innerHTML = `<form method="dialog">
    <h3 id="pf-title">${draft.k ? 'Change light profile' : 'New light profile'}</h3>
    <div class="grid"><label>Brand <input id="pf-brand" maxlength="60" value="${esc(draft.brand)}" placeholder="Generic" /></label>
      <label>Model <input id="pf-model" maxlength="60" value="${esc(draft.model)}" placeholder="e.g. LED Par 54x3" /></label></div>
    <div class="pf-modes" id="pf-modes" role="group" aria-label="Channel modes"></div>
    <div class="model-rows" id="pf-mode"></div>
    <div id="pf-warn"></div>
    <p class="small" id="pf-says" role="status"></p>
    <div class="row-end"><button type="button" id="pf-cancel">Cancel</button> <button type="button" class="primary" id="pf-save">Save profile</button></div>
  </form>`;
  const mode = () => draft.modes[at], el = (q) => $(q, dlg);
  const take = () => { // what's in the window, into the draft
    draft.brand = el('#pf-brand').value; draft.model = el('#pf-model').value;
    const m = mode();
    m.n = el('#pf-mode-name').value;
    m.c = chosenNames(el('#pf-mode'), m.c);
    m.ranges = rangesIn(el('#pf-mode'));
    if (el('#pf-type').value) m.type = el('#pf-type').value; else delete m.type;
  };
  const says = () => {
    const why = draftProblem(userFixtures(), draft) || rangeProblem(dlg);
    el('#pf-save').disabled = !!why;
    el('#pf-says').textContent = why || (draft.k ? "Lights already in a show keep the channels they have. Only lights you add from now on use the changes." : 'Saved on this computer, for any show.');
    el('#pf-warn').innerHTML = mode().c.every(isPlainName) ? '' : blackoutWarning({ profile: 'custom', channels: mode().c, ranges: mode().ranges, defaults: mode().d });
    el('#pf-modes').innerHTML = `<span class="small">Channel modes</span>${draft.modes.map((m, i) => `<button type="button" data-pfm="${i}" class="${i === at ? 'on' : ''}" aria-pressed="${i === at}">${esc(modeName(m))}</button>`).join('')}<button type="button" class="link" id="pf-add-mode" title="Starts as a copy of the mode you're in">+ Add a mode</button>`;
    const m = mode(), { sections, size } = sectionBlock(m.c), box = el('#pf-sections'), guess = guessedType(draft, m);
    el('#pf-type').options[0].textContent = `Automatic (${SHAPES[guess]})`;
    box.disabled = !size;
    if (document.activeElement !== box) box.value = Math.max(1, sections);
    el('#pf-sec-says').textContent = !sections ? 'For a light with sections, choose Red, Green and Blue for the first section, then type how many there are.'
      : !size ? `${sections} section${sections === 1 ? '' : 's'}, from how often Red, Green and Blue repeat. Their channels aren't in even blocks, so add or remove them below.`
        : sections > 1 && !m.layout && (m.type || guess) !== 'pixel' ? `The stage view only draws the ${sections} sections with the type ${SHAPES.pixel} or a beam layout.` : '';
    const lay = el('#pf-layout');
    if (lay.dataset.n !== String(sections)) { lay.dataset.n = sections; lay.innerHTML = sections > 1 ? layoutControls(m.layout, sections) : ''; }
    el('#pf-mode-name').placeholder = `${mode().c.length}-channel`;
  };
  const render = () => {
    const m = mode();
    el('#pf-mode').innerHTML = `<div class="grid"><label>Name of this mode <input id="pf-mode-name" maxlength="60" value="${esc(m.n)}" /></label>
        <label title="How it looks in the 2D and 3D stage views">Beam type <select id="pf-type"><option value="">Automatic</option>${Object.entries(SHAPES).map(([k, n]) => `<option value="${k}" ${m.type === k ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
        <label title="Parts of the light that can each be another colour">Sections <input id="pf-sections" type="number" min="1" max="170" class="num" /></label>
        ${draft.modes.length > 1 ? '<button type="button" class="link" id="pf-del-mode">Remove this mode</button>' : ''}</div>
      <p class="muted small" id="pf-sec-says"></p>
      <div id="pf-layout"></div>
      <p class="muted small">Go down the channel table in the light's manual and choose what each channel does. Where one channel does different things across 0-255, fill in where each one ends and choose what it does. The next one appears until you reach 255. In Scenes &amp; FX it then gets a menu of them.</p>
      <table class="patch ch-table"><thead><tr><th>Ch</th><th>What it does</th><th>Value ranges (optional)</th><th></th></tr></thead><tbody>
      ${m.c.map((n, i) => channelRow(n, i, m.ranges[i], '', `<td>${m.c.length > 1 ? `<button type="button" class="link" data-pfd="${i}" aria-label="Remove channel ${i + 1}">Remove</button>` : ''}</td>`)).join('')}</tbody></table>
      <p><button type="button" class="link" id="pf-add">+ Add a channel</button></p>`;
    says();
  };
  wireRanges(dlg);
  dlg.addEventListener('input', (e) => { if (e.target.classList.contains('ce-other')) nameMenuChanged(e.target); take(); says(); });
  dlg.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.bl) {
      take();
      const m = mode(), layout = readLayout(m.layout, sectionBlock(m.c).sections, t);
      if (layout) m.layout = layout; else delete m.layout;
      delete el('#pf-layout').dataset.n; // draw it again
      says(); el(`[data-bl="${t.dataset.bl}"]`)?.focus();
    } else if (t.id === 'pf-sections') {
      take();
      const m = mode(), n = Math.max(1, Math.min(170, Math.round(Number(t.value)) || 1));
      if (!setSections(m, n)) toast("That's more channels than a universe has", 'error');
      else if (n > 1 && !m.type && guessedType(draft, m) !== 'pixel') m.type = 'pixel'; // the type that shows them
      render(); el('#pf-sections').focus();
    } else if (t.matches('.ce-name, .rg-what, #pf-type')) { if (t.classList.contains('ce-name')) nameMenuChanged(t); take(); says(); }
  });
  dlg.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('input')) e.preventDefault(); }); // Enter in a box doesn't save half a light
  const close = () => { take(); if (JSON.stringify(draft) === start || confirm('Close without saving this light profile?')) dlg.close(); };
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  // The browser lets a page hold off Esc only once, and then closes the window by itself. So Esc is handled here every time.
  dlg.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (!e.repeat) close(); } });
  dlg.addEventListener('click', async (e) => {
    const t = e.target;
    if (t.id === 'pf-cancel') close();
    else if (t.dataset.pfm) { take(); at = Number(t.dataset.pfm); render(); el(`[data-pfm="${at}"]`).focus(); }
    else if (t.id === 'pf-add-mode') { take(); draft.modes.push({ ...structuredClone(mode()), n: '' }); at = draft.modes.length - 1; render(); el('#pf-mode-name').focus(); }
    else if (t.id === 'pf-del-mode') { draft.modes.splice(at, 1); at = Math.max(0, at - 1); render(); }
    else if (t.id === 'pf-add') { take(); if (mode().c.length < 512) mode().c.push(`Ch ${mode().c.length + 1}`); render(); const last = $$('.ce-name', dlg).at(-1); last.focus(); last.scrollIntoView({ block: 'nearest' }); }
    else if (t.dataset.pfd) { take(); dropChannel(mode(), Number(t.dataset.pfd)); render(); }
    else if (t.id === 'pf-save') {
      take();
      if (draftProblem(userFixtures(), draft) || rangeProblem(dlg)) { says(); return; }
      const r = saveDraft(userFixtures(), draft, `mine/${uid('light')}`);
      t.disabled = true;
      if (!(await storeUserFixtures(r.list))) { t.disabled = false; return; }
      dlg.close();
      onSaved(r.light, at);
      toast(`Saved ${r.light.m} ${r.light.n} to your user profiles`);
    }
  });
  dlg.addEventListener('close', () => dlg.remove(), { once: true });
  document.body.append(dlg);
  render();
  dlg.showModal();
  el(draft.model ? '#pf-mode .ce-name' : '#pf-brand').focus();
}
const newProfile = () => loadFixtureLib().then(() => openProfile(newDraft(), 0, pickProfile));
function saveFile(name, text) { // asks where to put it
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
// Show a profile in the library list, ready to add.
function pickProfile(light, mode = 0) {
  Object.assign(patchUi, { profile: 'library', q: '', cat: '', key: light.k, mode });
  renderPatch();
}

const blackoutWarning = (fx) => (outputChannels(fx).off.length ? '' : `<p class="small"><b>Blackout and Panic can't turn this one off</b>, because no channel is named as brightness or colour. If it's a light, choose <b>Dimmer</b> for its brightness channel, or <b>Red</b>, <b>Green</b> and <b>Blue</b> if it has none.</p>`);

const editorTargets = (fx) => ($('#ce-all') && $('#ce-all').checked ? sameTypeAs(fx) : [fx]);
// Under the channel editor: whether Blackout can turn the light off with these names, and what happens to
// automation and chases that go by the old ones.
function renderNameEffects() {
  const fx = S.show.fixtures.find((f) => f.id === patchUi.edit), el = $('#ce-effects');
  if (!fx || !el) return;
  const names = chosenNames($('#ch-editor'), fixtureChannels(fx)), { follow, lost, gained } = followNames(S.show, editorTargets(fx).map((f) => f.id), names);
  const n = (list, kind) => list.filter((x) => x.kind === kind).length;
  const both = [n(follow, 'line') && plural(n(follow, 'line'), 'automation line'), n(follow, 'chase') && plural(n(follow, 'chase'), 'chase')].filter(Boolean).join(' and ');
  el.innerHTML = [
    blackoutWarning({ ...fx, ...namedAs(fx, names) }),
    both ? `<p class="muted small">${both} will follow the new names.</p>` : '',
    lost.length ? `<p class="small"><b>These go by the old names and will stop working on the channels you rename:</b> ${esc(listed(lost.map((x) => x.name)))}. Set them up again after you save.</p>` : '',
    gained.length ? `<p class="small"><b>Because of the new names, these will also move channels they leave alone now:</b> ${esc(listed(gained.map((x) => x.name)))}.</p>` : '',
  ].join('');
}

// Channel names, and what each value range does, typed in from the fixture's manual.
function renderChannelEditor() {
  const fx = S.show.fixtures.find((f) => f.id === patchUi.edit);
  if (!fx) return '';
  const same = sameTypeAs(fx);
  return `<div class="panel ch-editor" id="ch-editor">
    <h3>Channels: ${esc(fx.name)} <span class="muted small">${esc(fixtureTypeName(fx))}</span></h3>
    <p class="muted small">Choose what each channel does. StageQ uses the names under Brightness and Colour for the colour wheel, effects, Blackout and the GM. For anything that isn't in the menu, such as a laser pattern, choose <b>Other…</b> and type a name. Where one channel does different things across 0-255 (like a budget par's strobe or mode channel), fill in where each range in the manual ends and choose what it does. The next one appears until you reach 255. In Scenes &amp; FX that channel then gets a menu of its functions.</p>
    <table class="patch ch-table"><thead><tr><th>Ch</th><th>DMX</th><th>Name</th><th>Value ranges (optional)</th></tr></thead><tbody>
      ${fixtureChannels(fx).map((n, i) => channelRow(n, i, channelRanges(fx, i), `<td class="muted">${fx.address + i}</td>`)).join('')}
    </tbody></table>
    <p><button class="link" id="ce-addch">+ Add a channel</button></p>
    <div id="ce-effects" role="status"></div>
    <p>${same.length > 1 ? `<label><input type="checkbox" id="ce-all" checked /> Apply to all ${same.length} fixtures of this type</label> ` : ''}
      <button id="ce-save" class="primary">Save channels</button> <button id="ce-profile" title="Keep this light on this computer, to add it again in any show">Save as a user profile…</button> <button id="ce-cancel">Close</button></p>
  </div>`;
}

function saveChannelEditor() {
  const fx = S.show.fixtures.find((f) => f.id === patchUi.edit);
  if (!fx) return;
  const names = chosenNames($('#ch-editor'), fixtureChannels(fx));
  const wrong = rangeProblem($('#ch-editor'));
  if (wrong) { toast(wrong, 'error'); return; }
  const ranges = rangesIn($('#ch-editor'));
  const targets = editorTargets(fx);
  mutate(() => {
    for (const x of followNames(S.show, targets.map((f) => f.id), names).follow) Object.assign(x.on, x.set);
    for (const f of targets) {
      Object.assign(f, namedAs(f, names));
      f.ranges = JSON.parse(JSON.stringify(ranges));
      if (!Object.keys(f.ranges).length) delete f.ranges;
    }
  }, { render: false });
  toast(`Saved channels for ${targets.length} fixture${targets.length === 1 ? '' : 's'}`);
  S.sceneCache.clear();
  renderPatch();
}
let fixtureLib = null; // the person's own profiles, then the built-in ones
let userLights = [], damagedLights = [];
async function loadFixtureLib() {
  if (fixtureLib) return fixtureLib;
  const [mod] = await Promise.all([import('./fixtures/library.json', { with: { type: 'json' } }), loadUserFixtures()]);
  if (fixtureLib) return fixtureLib; // asked for twice at once
  fixtureLib = [...userLights, ...mod.default.fixtures];
  // Fixtures patched before the library had value ranges: fill them in.
  for (const fx of S.show.fixtures) {
    if (fx.profile !== 'library' || !fx.model) continue;
    const f = fixtureLib.find((x) => x.k === fx.model.key);
    if (userLights.includes(f)) continue; // it got all its profile had when it was added, and the profile may have changed since
    if (f && f.pt && !fx.pt) fx.pt = [...f.pt];
    if (f && f.ba && !fx.beamDeg) fx.beamDeg = f.ba;
    if (fx.ranges) continue;
    const m = f && f.modes.find((x) => (x.s || x.n) === fx.model.mode && x.c.length === (fx.channels || []).length);
    if (m && m.r && f.rt) fx.ranges = libRanges(f, m);
  }
  return fixtureLib;
}
// User profiles: lights the person made or imported, kept on this computer apart from the app, so updates
// leave them alone (src/user-profiles.js; the tablet app keeps them in the browser's storage). Up to 1.15.0
// they were in the browser's storage everywhere: those are copied over the first time.
const userFixtures = () => userLights;
const isUserLight = (f) => userLights.includes(f);
let userLoading = null;
function loadUserFixtures() {
  return (userLoading ||= (async () => {
    const before = () => { try { const a = JSON.parse(localStorage.getItem('msp-user-fixtures') || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } };
    let all = null;
    if (window.msp.loadProfiles) {
      const r = await window.msp.loadProfiles().catch(() => ({ lights: [], unreadable: true }));
      all = r.lights;
      if (r.damaged) toast(`Your user profiles file is damaged. StageQ kept a copy (${r.damaged}) and started a new one.`, 'error');
      else if (r.unreadable) toast("Your user profiles can't be read right now. They aren't lost: close StageQ and open it again.", 'error');
    }
    const move = !all && window.msp.loadProfiles;
    all = all || before();
    userLights = all.filter(isLight); damagedLights = all.filter((f) => !isLight(f));
    if (move && all.length) await window.msp.saveProfiles(all).catch(() => {}); // the old copy stays where it was
  })());
}
async function storeUserFixtures(list) {
  try {
    if (window.msp.saveProfiles) await window.msp.saveProfiles([...list, ...damagedLights]);
    else localStorage.setItem('msp-user-fixtures', JSON.stringify([...list, ...damagedLights]));
  } catch (e) { toast(`Couldn't save your user profiles: ${String(e.message || e).replace(/^Error invoking.*?Error: /, '')}`, 'error'); return false; }
  if (fixtureLib) fixtureLib = [...list, ...fixtureLib.filter((f) => !isUserLight(f))];
  userLights = list;
  return true;
}
// Read a light profile or another program's fixture file. Null when the person keeps the one they have.
async function importFixtureText(name, text) {
  const f = readProfileFile(text, `mine/${uid('light')}`) || importFixtureFile(name, text);
  if (!isLight(f) || f.modes.some((m) => m.c.length > 512)) throw new Error("StageQ can't use the light in it");
  for (const m of f.modes) if (m.d) m.d = Object.fromEntries(Object.entries(m.d).map(([i, v]) => [i, Number(v) || 0]));
  await loadFixtureLib();
  const had = userFixtures().find((x) => x.k === f.k) || findMine(userFixtures(), { brand: f.m, model: f.n });
  if (had && !confirm(`You already have ${had.m} ${had.n} in your user profiles. Replace it with the one in this file? Lights already in a show stay as they are.`)) return null;
  if (had) f.k = had.k;
  if (!(await storeUserFixtures([f, ...userFixtures().filter((x) => x.k !== f.k)]))) throw new Error("it couldn't be saved");
  patchUi.profile = 'library'; patchUi.q = ''; patchUi.cat = ''; patchUi.key = f.k; patchUi.mode = 0;
  return f;
}
const libRanges = (f, m) => Object.fromEntries(Object.entries(m.r).map(([i, id]) => [i, f.rt[id]]));

async function renderLibResults() {
  const sel = $('#lib-results'); if (!sel) return;
  const lib = await loadFixtureLib();
  const words = patchUi.q.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = lib.filter((f) => (!patchUi.cat || f.cat.includes(patchUi.cat) || (isUserLight(f) && !f.cat.length))
    && words.every((w) => `${f.m} ${f.n}`.toLowerCase().includes(w)));
  $('#lib-count').textContent = `${hits.length} of ${lib.length} fixtures`;
  if (!hits.some((f) => f.k === patchUi.key)) { patchUi.key = hits[0] ? hits[0].k : ''; patchUi.mode = 0; }
  const own = hits.filter(isUserLight), opts = (list) => list.map((f) => `<option value="${esc(f.k)}" ${f.k === patchUi.key ? 'selected' : ''}>${esc(f.m)} · ${esc(f.n)}</option>`).join('');
  sel.innerHTML = `${own.length || !words.length ? `<optgroup label="User profiles">${opts(own) || '<option disabled>None yet. New light profile… makes one.</option>'}</optgroup>` : ''}
    ${hits.length > own.length ? `<optgroup label="Built-in library">${opts(hits.slice(own.length))}</optgroup>` : ''}`;
  renderLibDetail();
}

function renderLibDetail() {
  const el = $('#lib-detail'); if (!el) return;
  const f = fixtureLib && fixtureLib.find((x) => x.k === patchUi.key);
  if (!f) { el.innerHTML = 'No match. Try fewer words, or use a Generic type.'; return; }
  const m = f.modes[Math.min(patchUi.mode, f.modes.length - 1)];
  el.innerHTML = `<b class="lib-name">${esc(f.m)} ${esc(f.n)}</b>
    <label>Mode <select id="lib-mode">${f.modes.map((x, i) => `<option value="${i}" ${i === patchUi.mode ? 'selected' : ''}>${esc(x.n || x.s)} (${x.c.length}ch)</option>`).join('')}</select></label>
    <ol class="lib-chs">${m.c.map((c) => `<li>${esc(c)}</li>`).join('')}</ol>
    <span>Check the mode matches the one set on the fixture itself.</span>
    ${isUserLight(f) ? '<p id="lib-own"><button data-act="pf-edit">Change…</button> <button data-act="pf-copy" title="Make another profile that starts as this one">Copy…</button> <button data-act="pf-export" title="A file to import on another computer">Export…</button> <button data-act="pf-remove" class="link">Remove</button></p>' : ''}`;
  if ($('#fx-name') && !$('#fx-name').dataset.touched) $('#fx-name').value = f.n.replace(/\s*\(.*\)$/, '');
  if ($('#fx-addr') && !$('#fx-addr').dataset.touched) suggestSlot(m.c.length);
}

// Channels per fixture for what's chosen in "Add fixtures".
function newFootprint() {
  const k = $('#fx-profile').value;
  if (k === 'library') return selectedLibMode()?.m.c.length || 4;
  return PROFILES[k].channels.length || 1;
}
// Fill in the first free address for a new fixture: in universe `u` if given, else wherever there's room.
function suggestSlot(footprint, u) {
  const slot = u ? { universe: u, address: nextFreeAddress(S.show.fixtures, footprint, u) } : nextFreeSlot(S.show.fixtures, footprint, universeCount());
  if ($('#fx-univ')) $('#fx-univ').value = slot.universe;
  $('#fx-addr').value = slot.address;
}
// Where `count` new fixtures go, from the universe and address typed in. Says so when they don't all fit.
function slotsForNew(footprint, count) {
  const start = { universe: Number($('#fx-univ')?.value) || 1, address: Math.max(1, Math.round(Number($('#fx-addr').value)) || 1) };
  const slots = planAddresses(S.show.fixtures, footprint, count, start, universeCount());
  if (slots.length < count) toast(`${slots.length ? `Only ${slots.length} of ${count} fit` : 'No room for these'}. Add a universe on this page for more.`, 'error');
  return slots;
}
const addedText = (slots, what) => { const u = [...new Set(slots.map((x) => x.universe))]; return `Added ${what}${universeCount() > 1 ? ` on universe ${u.join(' and ')}` : ''}`; };

function selectedLibMode() {
  const f = fixtureLib && fixtureLib.find((x) => x.k === patchUi.key);
  if (!f) return null;
  const m = f.modes[Math.min(patchUi.mode, f.modes.length - 1)];
  return { f, m };
}

// ---------------------------------------------------------------- UI: settings

// Settings for where one universe goes. Universe 1 keeps the plain ids; the others end in -2, -3...
function outputBlock(o, i, ports) {
  const id = (n) => `out-${n}${i ? `-${i + 1}` : ''}`;
  const show = (on) => (on ? '' : 'hidden');
  const net = o.type === 'artnet' || o.type === 'sacn';
  const last = i > 0 && i === universeCount() - 1;
  return `<div class="grid col out-block" data-out="${i}">
        ${universeCount() > 1 ? `<h3>Universe ${i + 1} <span class="muted small" id="${id('state')}"></span>${last ? ` <button class="link" id="univ-del">Remove universe ${i + 1}</button>` : ''}</h3>` : ''}
        <label>Interface <select id="${id('type')}">
          <option value="none" ${o.type === 'none' ? 'selected' : ''}>None</option>
          <option value="enttec" ${o.type === 'enttec' ? 'selected' : ''}>USB: DMXking ultraDMX / Enttec DMX USB Pro</option>
          <option value="artnet" ${o.type === 'artnet' ? 'selected' : ''}>Network: Art-Net (DMXking eDMX etc.)</option>
          <option value="sacn" ${o.type === 'sacn' ? 'selected' : ''}>Network: sACN / E1.31</option>
        </select></label>
        <div id="${id('enttec')}" class="${show(o.type === 'enttec')}">
          <label>USB port <select id="${id('serial')}">
            <option value="">— choose —</option>
            ${ports.map((p) => `<option value="${esc(p.path)}" ${p.path === o.serialPath ? 'selected' : ''}>${p.name ? `${esc(p.name)} · ` : ''}${esc(basename(p.path))}${!p.name && p.manufacturer ? ` (${esc(p.manufacturer)})` : ''}${p.likelyEnttec ? ' ★' : ''}</option>`).join('')}
          </select></label>
          ${universeCount() > 1 ? `<label title="Output 2 is for DMXking interfaces with two DMX outputs">DMX output <select id="${id('usbport')}"><option value="1" ${Number(o.usbPort) === 2 ? '' : 'selected'}>1</option><option value="2" ${Number(o.usbPort) === 2 ? 'selected' : ''}>2 (two-output DMXking)</option></select></label>` : ''}
          ${i ? '' : `<button id="out-rescan" class="link">Rescan</button>
          <p class="muted small">Pick your interface by name. ★ marks FTDI-based devices such as the ultraDMX Micro / Pro and Enttec Pro. You can also click the DMX status at the top of the window to pick, rescan or reconnect.</p>`}
        </div>
        <div id="${id('net')}" class="${show(net)}">
          <label>Destination IP <input id="${id('host')}" value="${esc(o.host || '')}" placeholder="${o.type === 'sacn' ? 'blank = multicast' : '255.255.255.255 or node IP'}" /></label>
          <label>${universeCount() > 1 ? `${o.type === 'sacn' ? 'sACN' : 'Art-Net'} universe` : 'Universe'} <input id="${id('univ')}" type="number" min="0" max="32767" value="${o.universe}" class="num" /></label>
          ${i ? '' : '<p class="muted small">Art-Net universes start at 0, sACN at 1. A unicast IP to your node is best.</p>'}
        </div>
      </div>`;
}

// A new universe starts out like the one before it: on a network box, the same address and the next universe.
function addUniverse() {
  const n = universeCount();
  if (n >= MAX_UNIVERSES) return;
  const prev = outputs()[n - 1];
  const net = prev.type === 'artnet' || prev.type === 'sacn';
  mutate(() => {
    S.show.settings.moreOutputs = [...(S.show.settings.moreOutputs || []), { ...NEW_OUTPUT, ...(net ? { type: prev.type, host: prev.host, universe: (Number(prev.universe) || 0) + 1 } : {}) }];
  }, { render: false });
  toast(net ? `Added universe ${n + 1}. Press Connect in Settings → DMX output to start sending it.` : `Added universe ${n + 1}. Choose where it goes in Settings → DMX output.`);
}
async function removeLastUniverse() {
  const n = universeCount();
  if (n < 2) return;
  const on = S.show.fixtures.filter((f) => universeOf(f) === n).length;
  if (on) { toast(`Universe ${n} still has ${on} fixture${on === 1 ? '' : 's'}. Move or remove ${on === 1 ? 'it' : 'them'} on the Patch page first.`, 'error'); return; }
  mutate(() => { S.show.settings.moreOutputs = S.show.settings.moreOutputs.slice(0, -1); }, { render: false });
  if (S.dmxStatus) await connectOutput();
  renderSettings();
}

async function renderSettings() {
  const el = $('#settings-panel');
  const a = S.show.settings.audio;
  const [ports, devices, chaseHtml] = await Promise.all([window.msp.listSerialPorts(), AudioEngine.listOutputDevices(), renderChaseSection()]);
  settingsPorts = ports;
  const max = audio.maxChannels;
  const chOpts = (sel, withOff) => (withOff ? [`<option value="0" ${!Number(sel) ? 'selected' : ''}>Off</option>`] : [])
    .concat(Array.from({ length: max }, (_, i) => `<option value="${i + 1}" ${Number(sel) === i + 1 ? 'selected' : ''}>${i + 1}</option>`)).join('');
  const P = prefs;
  const sec = (id, title, body, note = '') => `<section class="set-sec" id="set-${id}"><h2>${title}</h2>${note ? `<p class="muted small">${note}</p>` : ''}${body}</section>`;
  el.innerHTML = `
    <div class="settings-layout">
    <nav class="set-nav">
      ${[['dmx', 'DMX output'], ['audio', IS_WEB ? 'Audio' : 'Audio & timecode'], ['midi', 'MIDI'], ['remote', IS_WEB ? 'StageQ Remote' : 'Remote control'], ['show', 'Show defaults'], ['backups', 'Autosave & backups'], ['live', 'Live show'], ['appearance', 'Appearance'], ['keys', 'Keyboard shortcuts'], ['about', 'About']]
        .map(([id, n]) => `<button data-sec="${id}">${n}</button>`).join('')}
    </nav>
    <div class="set-body">
    ${sec('dmx', 'DMX output', `
      ${outputs().map((x, i) => outputBlock(x, i, ports)).join('')}
      ${universeCount() < MAX_UNIVERSES ? '<p><button id="univ-add">+ Add a universe</button> <span class="muted small">Another 512 channels, on its own output.</span></p>' : ''}
      <div class="grid col">
        <label>Refresh rate <select id="pref-dmxRate">${[25, 30, 40, 44].map((r) => `<option value="${r}" ${P.dmxRate === r ? 'selected' : ''}>${r} Hz</option>`).join('')}</select></label>
        <label><input type="checkbox" id="pref-autoConnect" ${P.autoConnect ? 'checked' : ''}/> Connect automatically when a show opens</label>
        <div><button id="out-connect" class="primary">Connect</button> <span id="out-msg" class="muted"></span></div>
      </div>
      <h3>DMX monitor${universeCount() > 1 ? ` <select id="mon-univ">${outputs().map((_, i) => `<option value="${i + 1}" ${monitorUniverse() === i + 1 ? 'selected' : ''}>Universe ${i + 1}</option>`).join('')}</select>` : ''}</h3>
      <div id="dmx-monitor"></div>`, 'Saved with the show, so each venue file can remember its own interface.')}
    ${sec('audio', IS_WEB ? 'Audio' : 'Audio & timecode', `
      <div class="grid col">
        <label>Device <select id="au-device">
          <option value="">System default</option>
          ${devices.map((d) => `<option value="${esc(d.id)}" ${d.id === a.deviceId ? 'selected' : ''}>${esc(d.label)}</option>`).join('')}
        </select></label>
        <span class="muted small">This device has ${max} output channel${max === 1 ? '' : 's'}.</span>
        <label>Music on outputs <select id="au-music">${chOpts(a.musicCh, false)}</select> + next</label>
      </div>
      <div class="lighting-only">
      <h3>SMPTE timecode (LTC)</h3>
      <div class="grid col">
        <label>LTC on output <select id="au-ltc">${chOpts(a.ltcCh, true)}</select></label>
        <label>Frame rate <select id="au-rate">${Object.entries(LTC_RATES).map(([k, r]) => `<option value="${k}" ${k === a.ltcRate ? 'selected' : ''}>${r.label}</option>`).join('')}</select></label>
        <label>Level <input id="au-ltclevel" type="number" min="-40" max="0" step="1" value="${a.ltcLevelDb}" class="num" /> dBFS</label>
        <p class="muted small">Each audio cue sends LTC that is sample-locked to the song. Set each cue's start timecode in its inspector. Keep LTC on its own output, never on the PA.</p>
      </div>
      ${chaseHtml}
      </div>`)}
    ${sec('midi', 'MIDI', `<div class="midi-body">${renderMidiSection()}</div>`, 'Notes, CCs and program changes can fire GO, cues, live buttons and more. MIDI Show Control (MSC) GO / STOP / RESUME works with no setup. The input choice is saved on this computer; mappings are saved with the show.')}
    ${sec('remote', IS_WEB ? 'StageQ Remote' : 'Remote control', `<div class="remote-body">${renderRemoteSection()}</div>`, IS_WEB ? 'Use this phone or tablet as a remote for StageQ on a Mac or PC.' : 'Run the show from a tablet or phone over WiFi or LAN. Saved on this computer.')}
    ${sec('show', 'Show defaults', `
      <div class="grid col">
        <label class="lighting-only">New look fade <input id="def-fade" type="number" min="0" step="0.1" value="${S.show.settings.defaultFade}" class="num" /> s</label>
        <label>Stop cue / Stop all fade <input id="def-stop" type="number" min="0" step="0.1" value="${S.show.settings.stopFade}" class="num" /> s</label>
      </div>
      <div class="lighting-only">
      <h3>House lights</h3>
      <div class="grid col">
        <label>House lights are <select id="house-mode">
          <option value="white" ${(S.show.settings.house?.mode || 'white') === 'white' ? 'selected' : ''}>Every fixture warm white</option>
          <option value="scene" ${S.show.settings.house?.mode === 'scene' ? 'selected' : ''}>A scene</option>
        </select></label>
        ${S.show.settings.house?.mode === 'scene' ? `<label>Scene <select id="house-scene">${sceneOptions(S.show.settings.house?.sceneId || '', false)}</select></label>`
          : `<label>Level <input id="house-level" type="range" min="5" max="100" data-default="70" value="${S.show.settings.house?.level ?? 70}" /> <span>${S.show.settings.house?.level ?? 70}%</span></label>`}
        <label>Fade <input id="house-fade" type="number" min="0" step="0.1" value="${S.show.settings.house?.fade ?? 1}" class="num" /> s</label>
        <p class="muted small">House lights (H, or the House button at the top) override everything, including Blackout and the GM, so you always have light to work by.</p>
      </div>
      </div>`, 'Saved with the show.')}
    ${sec('backups', 'Autosave & backups', `
      <div class="grid col">
        <label>Back up the show every <select id="pref-backupMinutes">${[1, 3, 5, 10].map((m) => `<option value="${m}" ${Number(P.backupMinutes) === m ? 'selected' : ''}>${m} min</option>`).join('')}</select> while it has changes</label>
        <p class="muted small">Your work is also autosaved every few seconds. If the app or computer crashes, MSP StageQ offers to recover your unsaved changes next time it opens. Backups are kept for every save and every few minutes (the newest 30 per show).</p>
        <p><button id="bk-restore">Restore from backup…</button> <button id="bk-reveal">Show backups folder</button></p>
      </div>`, 'Saved on this computer.')}
    ${sec('live', 'Live show', `
      <div class="grid col">
        <label><input type="checkbox" id="pref-goGuard" ${P.goGuardMs > 0 ? 'checked' : ''}/> GO protection: ignore a second GO within
          <input id="pref-goGuardMs" type="number" min="0.1" max="5" step="0.05" value="${(P.goGuardMs || 400) / 1000}" class="num" /> s</label>
        <label class="lighting-only"><input type="checkbox" id="pref-panicLights" ${P.panicLights !== false ? 'checked' : ''}/> Panic (Esc) also blacks out the lights</label>
        <label><input type="checkbox" id="pref-confirmQuit" ${P.confirmQuit ? 'checked' : ''}/> Ask before quitting while audio is playing</label>
        <label><input type="checkbox" id="pref-followPlayhead" ${P.followPlayhead ? 'checked' : ''}/> Timeline follows the playhead</label>
        <label><input type="checkbox" id="pref-splash" ${P.splash ? 'checked' : ''}/> Show the splash screen at launch</label>
        <label class="desktop-only"><input type="checkbox" id="pref-startScreen" ${P.startScreen !== false ? 'checked' : ''}/> Show the start screen (recent shows) at launch. When off, StageQ reopens the last show.</label>
      </div>`, 'Saved on this computer.')}
    ${sec('appearance', 'Appearance', `
      <div class="grid col">
        <label>Theme <select id="ui-theme">
          ${[['system', 'Match my computer'], ['dark', 'Dark'], ['light', 'Light']].map(([v, n]) => `<option value="${v}" ${uiTheme() === v ? 'selected' : ''}>${n}</option>`).join('')}
        </select></label>
        <label class="lighting-only"><input type="checkbox" id="pref-showStage" ${prefs.showStage !== false ? 'checked' : ''}/> Show the stage view on the Show page</label>
        <label title="Swap with the waveform is the standard layout. The other two are the older layouts, kept for anyone who prefers them.">Cue info <select id="pref-inspectorPos">
          ${[['swap', 'Swap with the waveform (Waveform / Cue info buttons)'], ['under', 'Legacy: full width under the waveform'], ['side', 'Legacy: beside the cue list']].map(([v, n]) => `<option value="${v}" ${prefs.inspectorPos === v ? 'selected' : ''}>${n}</option>`).join('')}
        </select></label>
        <label class="lighting-only" title="Dimmers normally show as a percentage (0% = DMX 0, 100% = DMX 255)"><input type="checkbox" id="pref-dimmerRaw" ${prefs.dimmerRaw ? 'checked' : ''}/> Show dimmer values as raw DMX (0-255) instead of %</label>
        <button id="pref-resetLayout" title="Show every hidden panel again and put all panels back to their usual sizes">Reset panel layout</button>
      </div>`, 'Saved on this computer.')}
    ${sec('keys', 'Keyboard shortcuts', renderKeymapTable(), 'Click a shortcut to remove it, or <b>+</b> to add a new key. Saved on this computer. While ● Rec is armed, keys 1-9 always drop scenes 1-9.')}
    ${sec('about', 'About', `
      <p><b>${IS_WEB ? 'MSP StageQ GO' : 'MSP StageQ'}</b> ${esc(window.msp.version || '')}<span id="about-beta">${betaTag()}</span> by MasterSym Productions</p>
      <p class="muted small">${IS_WEB ? 'Audio cue playback for tablets and phones, and a Remote for StageQ on your computer.' : 'Audio cue playback, DMX lighting synced to the playhead, and SMPTE LTC.'} <button class="link" id="open-help">Open the How to Use guide</button></p>
      <p class="muted small lighting-only">The fixture library comes from the Open Fixture Library, open-fixture-library.org (MIT licence).</p>
      <label class="not-store"><input type="checkbox" id="pref-checkUpdates" ${P.checkUpdates !== false ? 'checked' : ''}/> Tell me when a new version is available</label>
      <br class="lighting-only not-store" /><label class="lighting-only not-store" title="Betas have the newest features but haven't been through a full show yet. Turn this off to be offered stable versions only."><input type="checkbox" id="pref-betaUpdates" ${P.betaUpdates ? 'checked' : ''}/> Get beta updates (newest features, not yet proven in a show)</label>
      <br class="lighting-only" /><label class="lighting-only" title="Sends a random ID, the StageQ version and Mac or Windows. No names, no show details."><input type="checkbox" id="pref-usageCount" ${P.usageCount === true ? 'checked' : ''}/> Count this computer as using StageQ (anonymous, about once a day)</label>
      <p class="store-only">This version came from the Microsoft Store, which keeps it up to date. <button id="store-updates">Check for updates in Microsoft Store</button></p>
      <p class="not-store"><button id="check-updates">Check for updates now</button> <span id="update-msg" class="muted small"></span></p>
      <p><button id="set-report-bug">Report a bug…</button> <button id="set-show-log" class="link lighting-only">Show log file</button></p>
      <p class="muted small lighting-only not-store">When an update is available, <b>Install update</b> downloads it inside StageQ and restarts on the new version, so there's no Terminal or Open Anyway step on a Mac.</p>
      <h3>Support StageQ</h3>
      <p class="muted small">StageQ is free. If it helps your shows, you can support it with a PayPal donation.</p>
      <p><button data-ext="https://paypal.me/OJSymister">Donate in US dollars</button> <button data-ext="https://paypal.me/OSymister">Donate in Jamaican dollars</button></p>`)}
    </div>
    </div>`;
  updateOutStatus();
  buildMonitor();
  // The computer's address can change after StageQ starts (new WiFi, DHCP), so show it fresh.
  if (!IS_WEB && prefs.remoteOn && window.msp.remoteStatus) {
    window.msp.remoteStatus().then((st) => { if (st) { remote.status = st; remote.clients = st.clients || remote.clients; refreshRemoteSection(); } }).catch(() => {});
  }
}

function buildMonitor() {
  const m = $('#dmx-monitor');
  if (!m) return;
  m.innerHTML = Array.from({ length: 512 }, (_, i) => `<div class="cell"><span class="a">${i + 1}</span><span class="v"></span></div>`).join('');
}

const monitorUniverse = () => Math.min(universeCount(), S.monitorUniverse || 1);
function updateMonitor() {
  const m = $('#dmx-monitor');
  if (!m || !$('#tab-settings').classList.contains('active')) return;
  const cells = m.children;
  const from = (monitorUniverse() - 1) * 512;
  for (let i = 0; i < 512; i++) {
    const v = S.lastFrame[from + i];
    const cell = cells[i];
    const vs = cell.lastChild;
    const txt = v ? String(v) : '';
    if (vs.textContent !== txt) { vs.textContent = txt; cell.style.background = v ? `rgba(95,168,211,${0.15 + (v / 255) * 0.6})` : ''; }
  }
}

// Start sending to every universe's output. Universes that are already connected with the same
// settings carry on without a blink, unless `force` (Reconnect).
async function connectOutput({ force = false } = {}) {
  $('#out-msg') && ($('#out-msg').textContent = 'Connecting…');
  const st = await window.msp.configureDmx({ outputs: outputs().map((o) => ({ ...o })), rateHz: prefs.dmxRate, force });
  S.dmxStatus = st;
  updateOutStatus();
  if (st.error === 'Not connected' && st.type === 'enttec') toast(`DMX: ${badOutName(st)} isn't plugged in. StageQ will connect when it is.`, 'error');
  else if (st.error) toast(`DMX: ${universeCount() > 1 ? `${badOutName(st)}: ` : ''}${st.error}`, 'error');
  return st;
}

// The status of universe i + 1.
const outStatus = (st, i) => (st && st.outputs ? st.outputs[i] : i ? null : st);
function outName(st, i = 0) {
  const o = outputs()[i] || NEW_OUTPUT, x = outStatus(st, i);
  const t = (x && x.type) || o.type;
  if (t === 'enttec') return `${(x && x.deviceName) || o.deviceName || 'USB DMX interface'}${Number(o.usbPort) === 2 ? ' output 2' : ''}`;
  if (t === 'artnet') return `Art-Net ${o.host} u${o.universe}`;
  if (t === 'sacn') return `sACN u${o.universe}`;
  return 'No DMX output';
}
// The first universe that's set up but not going out (-1 = all fine).
const badOut = (st) => outputs().findIndex((o, i) => o.type && o.type !== 'none' && !(outStatus(st, i) || {}).connected);
// What to call the output that has a problem, with its universe when there's more than one.
function badOutName(st) {
  const i = Math.max(0, badOut(st));
  return universeCount() > 1 ? `Universe ${i + 1}, ${outName(st, i)}` : outName(st, i);
}
const errText = (x) => ((x && x.error) || 'not connected').replace(/^Not connected$/, 'not connected');

function updateOutStatus() {
  const st = S.dmxStatus;
  const list = outputs();
  const dot = $('#outstatus .dot');
  const used = list.map((o, i) => i).filter((i) => list[i].type && list[i].type !== 'none');
  let text = 'No DMX output', cls = '';
  if (used.length) {
    const bad = badOut(st);
    if (bad >= 0) { text = `${list.length > 1 ? `Universe ${bad + 1}` : outName(st, bad)}: ${st ? errText(outStatus(st, bad)) : 'not connected'}`; cls = 'err'; }
    else { text = used.length > 1 ? `DMX: ${used.length} universes` : outName(st, used[0]); cls = 'ok'; }
  }
  dot.className = `dot ${cls}`;
  $('#outstatus-text').textContent = text;
  const lines = used.map((i) => `${list.length > 1 ? `Universe ${i + 1}: ` : 'DMX output: '}${outName(st, i)}${list[i].type === 'enttec' && list[i].serialPath ? `, port ${list[i].serialPath}` : ''}`);
  $('#outstatus').title = `${lines.length ? lines.join('\n') : 'DMX output'}. Click to choose or reconnect.`;
  const msg = (i) => { const x = outStatus(st, i); return list[i].type === 'none' ? '' : !x ? (list.length > 1 ? 'Not connected' : '') : x.connected ? 'Connected' : x.error || 'Not connected'; };
  if ($('#out-msg')) $('#out-msg').textContent = list.length > 1 ? '' : msg(0);
  if (list.length > 1) list.forEach((_, i) => setText($(`#out-state${i ? `-${i + 1}` : ''}`), msg(i)));
  if (!$('#dmx-menu').classList.contains('hidden')) renderDmxMenu();
}

// Click the DMX status in the header: see what's plugged in, pick it, rescan, reconnect, disconnect.
let dmxPorts = null;
let settingsPorts = [];
async function rescanDmxPorts() {
  dmxPorts = null; renderDmxMenu();
  dmxPorts = await window.msp.listSerialPorts();
  renderDmxMenu();
}
function renderDmxMenu() {
  const st = S.dmxStatus, all = outputs(), many = all.length > 1;
  const ui = Math.min(all.length - 1, S.dmxMenuOut || 0); // the universe a USB interface is being picked for
  const o = all[ui], x = outStatus(st, ui);
  const on = !!(x && x.connected), anyOn = all.some((_, i) => (outStatus(st, i) || {}).connected);
  const now = (i) => { const a = all[i], y = outStatus(st, i), ok = !!(y && y.connected), none = a.type === 'none';
    return `<span class="dot ${none ? '' : ok ? 'ok' : 'err'}"></span>${many ? `<b>Universe ${i + 1}</b> ` : ''}${esc(none ? 'No DMX output' : outName(st, i))}${!none && !ok ? ` <span class="muted">(${esc(errText(y))})</span>` : ''}`; };
  const list = dmxPorts == null ? '<div class="muted small">Looking for USB interfaces…</div>'
    : !dmxPorts.length ? '<div class="muted small">No USB interfaces found. Plug one in and press Rescan.</div>'
    : dmxPorts.map((p) => {
      const cur = o.type === 'enttec' && p.path === o.serialPath;
      return `<button class="dm-port ${cur ? 'cur' : ''}" data-port="${esc(p.path)}" title="${esc(p.path)}"><b>${esc(p.name || 'USB serial device')}</b><span class="muted small">${esc(basename(p.path))}${p.likelyEnttec ? ' ★' : ''}</span>${cur ? `<span class="dm-tag ${on ? 'ok' : 'err'}">${on ? 'Connected' : 'Chosen'}</span>` : ''}</button>`;
    }).join('');
  $('#dmx-menu').innerHTML = `<div class="pm-title">DMX output</div>
    ${many ? all.map((_, i) => `<button class="dm-now dm-univ ${i === ui ? 'cur' : ''}" data-u="${i}" title="Pick the USB interface for universe ${i + 1}">${now(i)}</button>`).join('') : `<div class="dm-now">${now(0)}</div>`}
    <div class="pm-title">USB interfaces${many ? ` for universe ${ui + 1}` : ''}</div>
    <div class="dm-ports">${list}</div>
    <div class="dm-acts">
      <button data-act="rescan">Rescan</button>
      ${anyOutput() ? `<button data-act="reconnect" class="primary">${badOut(st) < 0 ? 'Reconnect' : 'Connect'}</button>` : ''}
      ${anyOn ? '<button data-act="disconnect">Disconnect</button>' : ''}
      <button class="link" data-act="settings">DMX settings…</button>
    </div>
    ${all.some((a) => a.type === 'enttec') ? '<div class="muted small">Unplugged? StageQ reconnects by itself when the interface comes back.</div>' : ''}`;
}
async function chooseDmxPort(path) {
  const p = (dmxPorts || []).find((x) => x.path === path);
  mutate(() => {
    const o = outputs()[Math.min(universeCount() - 1, S.dmxMenuOut || 0)];
    o.type = 'enttec'; o.serialPath = path;
    o.deviceName = (p && p.name) || ''; o.serialNumber = (p && p.serialNumber) || '';
  }, { render: false, perform: true }); // getting the lights back mid-show has to work in Perform
  await connectOutput();
  if ($('#tab-settings').classList.contains('active')) renderSettings();
}
function wireDmxMenu() {
  const menu = $('#dmx-menu');
  $('#outstatus').addEventListener('click', (e) => {
    e.stopPropagation();
    const open = menu.classList.toggle('hidden') === false;
    if (open) {
      const r = $('#outstatus').getBoundingClientRect();
      menu.style.top = `${r.bottom + 6}px`; menu.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - 340))}px`;
      rescanDmxPorts();
    }
  });
  menu.addEventListener('click', async (e) => {
    e.stopPropagation();
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.port) return chooseDmxPort(b.dataset.port);
    if (b.dataset.u) { S.dmxMenuOut = Number(b.dataset.u); renderDmxMenu(); return; }
    const act = b.dataset.act;
    if (act === 'rescan') rescanDmxPorts();
    else if (act === 'reconnect') { await connectOutput({ force: badOut(S.dmxStatus) < 0 }); rescanDmxPorts(); }
    else if (act === 'disconnect') { S.dmxStatus = await window.msp.dmxDisconnect(); updateOutStatus(); }
    else if (act === 'settings') { menu.classList.add('hidden'); openSettingsSection('dmx'); }
  });
  document.addEventListener('click', () => menu.classList.add('hidden'));
  if (window.msp.onDmxStatus) window.msp.onDmxStatus((st) => {
    const before = S.dmxStatus;
    S.dmxStatus = st; updateOutStatus();
    if (st.newNames && dmxPorts) window.msp.listSerialPorts().then((ports) => { dmxPorts = ports; updateOutStatus(); });
    outputs().forEach((_, i) => {
      const x = outStatus(st, i) || {}, was = !!(outStatus(before, i) || {}).connected;
      const name = `${universeCount() > 1 ? `Universe ${i + 1}, ` : ''}${outName(st, i)}`;
      if (x.connected && !was) toast(`DMX: ${name} connected`);
      else if (!x.connected && was) toast(`DMX: ${name} ${x.error === 'Device disconnected' ? 'unplugged' : 'lost'}. It will reconnect when it's back.`, 'error');
    });
  });
}

// ---------------------------------------------------------------- render all

function renderAll({ hold = false } = {}) {
  stageNudge();
  renderCueList();
  renderCuePanels(hold);
  if ($('#tab-scenes').classList.contains('active')) renderScenes();
  if ($('#tab-patch').classList.contains('active')) renderPatch();
  if ($('#tab-live').classList.contains('active')) renderLive();
  updateTitle();
  preloadAround();
}

// ---------------------------------------------------------------- MIDI input

// Things a MIDI note / CC / program change can do (besides live buttons and cues).
const MIDI_ACTIONS = [
  ['go', 'GO'], ['panic', 'Panic'], ['pause', 'Pause / resume all audio'], ['stopAll', 'Fade out all audio'], ['stopCue', 'Stop one cue (selected, or the last started)'], ['endLoop', 'End loop (finish this time through)'],
  ['blackout', 'Blackout on / off'], ['house', 'House lights on / off'], ['standbyUp', 'Move standby up'],
  ['standbyDown', 'Move standby down'], ['tapTempo', 'Tap tempo'], ['releaseLive', 'Release all live buttons'], ['backToShow', 'Back to show'],
  ['sandbox', 'Sandbox on / off'], ['gm', 'Grand master (CC fader)'], ['liveMaster', 'Live master (CC fader)'],
];
const midi = { access: null, learn: null, last: '', ccState: new Map(), error: '' };
const midiMap = () => { const s = S.show.settings; if (!s.midi) s.midi = { map: {}, mscDevice: 127 }; if (!s.midi.map) s.midi.map = {}; return s.midi; };
const midiKeysFor = (action) => Object.entries(midiMap().map).filter(([, a]) => a === action).map(([k]) => k);
function midiActionLabel(a) {
  if (a.startsWith('live:')) { const b = buttonById(a.slice(5)); return b ? `Live button: ${b.label || refInfo(b.ref).name}` : 'Live button (deleted)'; }
  if (a.startsWith('cue:')) { const c = cueById(a.slice(4)); return c ? `Fire cue ${c.number} ${c.name}` : 'Cue (deleted)'; }
  return (MIDI_ACTIONS.find(([id]) => id === a) || [a, a])[1];
}

async function startMidi() {
  if (midi.access) { attachMidiInputs(); return; }
  if (!navigator.requestMIDIAccess) { midi.error = 'MIDI is not available on this computer'; return; }
  try {
    midi.access = await navigator.requestMIDIAccess({ sysex: true });
    midi.error = '';
    midi.access.onstatechange = () => { attachMidiInputs(); if ($('#tab-settings').classList.contains('active')) refreshMidiSection(); };
    attachMidiInputs();
  } catch (e) { midi.error = `MIDI could not start: ${e.message || e}`; }
}
function attachMidiInputs() {
  if (!midi.access) return;
  for (const inp of midi.access.inputs.values()) {
    const use = prefs.midiIn !== 'off' && (!prefs.midiIn || prefs.midiIn === inp.name);
    inp.onmidimessage = use ? (ev) => handleMidi(ev.data, inp.name) : null;
  }
}
const midiInputNames = () => (midi.access ? [...midi.access.inputs.values()].map((i) => i.name) : []);

function handleMidi(bytes, from = '') {
  const m = parseMidi(bytes);
  if (!m) return;
  const key = midiKey(m);
  midi.last = m.type === 'msc' ? `MSC ${m.command.toUpperCase()}${m.cue ? ` cue ${m.cue}` : ''} (device ${m.device})` : `${describeMidiKey(key)}${m.type === 'noteoff' ? ' off' : ''} = ${m.value}`;
  const lastEl = $('#midi-last'); if (lastEl) lastEl.textContent = `${midi.last}${from ? ` from ${from}` : ''}`;
  if (m.type === 'msc') { handleMsc(m); return; }
  if (midi.learn && m.type !== 'noteoff') {
    const action = midi.learn;
    midi.learn = null;
    mutate(() => { midiMap().map[key] = action; }, { render: false });
    toast(`${describeMidiKey(key)} now does "${midiActionLabel(action)}"`);
    refreshMidiSection(); if (action.startsWith('live:')) renderLiveSide();
    return;
  }
  const action = midiMap().map[key];
  if (!action) return;
  // Note on / program change = press. CC: crossing the middle = press / release.
  let edge = null;
  if (m.type === 'note' || m.type === 'pc') edge = 'down';
  else if (m.type === 'noteoff') edge = 'up';
  else if (m.type === 'cc') {
    const was = midi.ccState.get(key) ?? 0; midi.ccState.set(key, m.value);
    if (was < 64 && m.value >= 64) edge = 'down'; else if (was >= 64 && m.value < 64) edge = 'up';
  }
  if (action === 'gm' || action === 'liveMaster') {
    if (m.type !== 'cc') return;
    const v = Math.round((m.value / 127) * 100);
    if (action === 'gm') { S.master = v / 100; $('#gm').value = v; $('#gm-val').textContent = `${v}%`; }
    else { S.liveMaster = v / 100; const lm = $('#live-master'); if (lm) lm.value = v; }
    return;
  }
  if (action.startsWith('live:')) {
    const id = action.slice(5);
    if (edge === 'down') pressLive(id, 'midi'); else if (edge === 'up') unpressLive(id);
    return;
  }
  if (edge !== 'down') return;
  if (action.startsWith('cue:')) { const c = cueById(action.slice(4)); if (c) fireCue(c); return; }
  runAction(action);
}

function handleMsc(m) {
  if (!mscForUs(m, Number(midiMap().mscDevice ?? 127))) return;
  const c = m.cue ? cues().find((x) => String(x.number) === m.cue || parseFloat(x.number) === parseFloat(m.cue)) : null;
  if (m.cue && !c) { toast(`MSC: there is no cue ${m.cue}`, 'error'); return; }
  if (m.command === 'go') {
    if (!c) { go(); return; }
    const nxt = cues()[cueIndex(c.id) + 1];
    S.selectedCueId = nxt ? nxt.id : c.id; S.standbyEnd = !nxt;
    renderAll({ hold: true }); fireCue(c);
  } else if (m.command === 'stop') {
    if (c) { const r = S.runs.get(c.id); if (r) audio.stop(r, 0.05); }
    else for (const r of S.runs.values()) audio.pause(r);
    renderCueList();
  } else if (m.command === 'resume') {
    for (const r of S.runs.values()) if (!c || r.cueId === c.id) audio.resume(r);
    renderCueList();
  } else if (m.command === 'all_off' || m.command === 'reset') panic();
}

function renderMidiSection() {
  const mm = midiMap();
  const names = midiInputNames();
  const rows = Object.entries(mm.map).sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }));
  const cueOpts = cues().map((c) => `<option value="cue:${c.id}">Fire cue ${esc(c.number)} ${esc(c.name)}</option>`).join('');
  const liveOpts = liveButtons().map((b) => `<option value="live:${b.id}">Live button: ${esc(b.label || refInfo(b.ref).name)}</option>`).join('');
  return `
    <div class="grid col">
      <label>Listen to <select id="pref-midiIn">
        <option value="" ${!prefs.midiIn ? 'selected' : ''}>All MIDI inputs</option>
        ${names.map((n) => `<option value="${esc(n)}" ${prefs.midiIn === n ? 'selected' : ''}>${esc(n)}</option>`).join('')}
        ${prefs.midiIn && prefs.midiIn !== 'off' && !names.includes(prefs.midiIn) ? `<option value="${esc(prefs.midiIn)}" selected>${esc(prefs.midiIn)} (not connected)</option>` : ''}
        <option value="off" ${prefs.midiIn === 'off' ? 'selected' : ''}>Off</option>
      </select></label>
      <span class="muted small">${midi.error ? esc(midi.error) : names.length ? `${names.length} MIDI input${names.length === 1 ? '' : 's'} found.` : 'No MIDI inputs found. Plug one in and it shows up here.'}</span>
      <span class="small">Last received: <span id="midi-last" class="mono">${esc(midi.last || 'nothing yet')}</span></span>
      <label>MIDI Show Control device ID <input id="midi-msc" type="number" min="0" max="127" value="${Number(mm.mscDevice ?? 127)}" class="num" /> <span class="muted small">127 = respond to all</span></label>
    </div>
    <h3>Mappings</h3>
    <table class="keys">${rows.length ? rows.map(([k, a]) => `<tr><td class="kl">${esc(describeMidiKey(k))}</td><td>${esc(midiActionLabel(a))}</td><td><button class="link" data-midi-del="${esc(k)}">remove</button></td></tr>`).join('') : '<tr><td class="muted">No mappings yet</td></tr>'}</table>
    <p><select id="midi-learn-action">
      <optgroup label="Show">${MIDI_ACTIONS.map(([id, n]) => `<option value="${id}">${esc(n)}</option>`).join('')}</optgroup>
      ${liveOpts ? `<optgroup label="Live buttons">${liveOpts}</optgroup>` : ''}
      ${cueOpts ? `<optgroup label="Cues">${cueOpts}</optgroup>` : ''}
    </select> <button id="midi-learn" class="${midi.learn ? 'capturing' : ''}">${midi.learn ? 'Waiting for MIDI… (click to cancel)' : 'Learn'}</button></p>`;
}
function refreshMidiSection() {
  const body = $('#set-midi .midi-body');
  if (body) body.innerHTML = renderMidiSection();
}

// ---------------------------------------------------------------- remote control (tablet / phone)
// StageQ serves a remote page over WiFi / LAN (src/remote-server.js). Here we send it the
// cue list and what's playing, and run the commands it sends back.

const remote = { status: null, clients: [] };

async function startRemote() {
  // 8 numbers (older versions had 4: those get a new code, and remotes pair once more).
  if (!/^\d{8}$/.test(prefs.remotePin || '')) { prefs.remotePin = String(10000000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 90000000)); savePrefs(); }
  remote.status = await window.msp.remoteStart({ port: Number(prefs.remotePort) || 8640, pin: prefs.remotePin, addr: prefs.remoteAddr || '' });
  remote.clients = remote.status.clients || [];
  lastRemoteJson = '';
  if (remote.status.error) toast(`Remote control: ${remote.status.error}`, 'error');
}
async function stopRemote() {
  remote.status = await window.msp.remoteStop();
  remote.clients = [];
}

// What a cue does to the lights, as the remote shows it in the cue list.
function remoteLightOf(c) {
  if (c.type === 'light') { const i = refInfo(c.sceneId); return { look: i.name, color: i.color || '#888888', kind: i.kind, fade: Math.round((Number(c.fade) || 0) * 10) / 10 }; }
  if (c.type === 'audio' && (c.events || []).length) {
    const names = [];
    for (const ev of c.events) { const n = eventInfo(ev).name; if (!names.includes(n)) names.push(n); }
    return { changes: c.events.length, looks: names.slice(0, 4), more: Math.max(0, names.length - 4) };
  }
  return null;
}

// The remote's stage view draws the same picture as StageQ (renderer/stage.js, served to it),
// from the fixtures + stage (sent when they change) and the live DMX frame (sent ~15 times a second).
let lastRemoteStage = '', lastRemoteStageAt = 0, lastRemoteFrame = '';
function pushRemoteStage(force = false) {
  if (!remote.status || !remote.status.running || !remote.clients.length || !window.msp.remoteState) return;
  const now = performance.now();
  if (force || now - lastRemoteStageAt > 1000) {
    lastRemoteStageAt = now;
    const json = JSON.stringify({ t: 'stage', fixtures: S.show.fixtures.filter((f) => f.stage), stage: S.show.stage || DEFAULT_STAGE });
    if (json !== lastRemoteStage) { lastRemoteStage = json; window.msp.remoteState(json, 'stage'); }
  }
  const f = S.lastFrame;
  if (!f) return;
  let bin = '';
  for (let i = 0; i < f.length; i++) bin += String.fromCharCode(f[i] & 255);
  const b64 = btoa(bin);
  if (b64 === lastRemoteFrame) return;
  lastRemoteFrame = b64;
  window.msp.remoteState(`{"t":"frame","d":"${b64}"}`, 'frame');
}

function remoteStateJson() {
  const runs = [...S.runs.values()].map((r) => { const st = audio.state(r); return { cueId: r.cueId, pos: st.pos, end: r.end, paused: !!r.paused, loopStart: r.loopStart, loopsLeft: r.count === Infinity ? -1 : Math.max(0, r.count - st.pass - 1), pass: st.pass }; });
  const ws = [];
  for (const c of cues()) for (const kind of ['pre', 'post']) { const left = waitLeft(c.id, kind); if (left != null) ws.push({ cueId: c.id, kind, left }); }
  return JSON.stringify(buildRemoteState({
    show: S.show, standbyId: S.selectedCueId, standbyEnd: S.standbyEnd, runs, waits: ws,
    liveOn: new Set(liveButtons().filter((b) => isLiveOn(b.id)).map((b) => b.id)),
    labelOf: buttonLabel, colorOf: buttonColor, lightOf: remoteLightOf,
    extra: {
      title: S.filePath ? stripExt(basename(S.filePath)) : 'Untitled show',
      version: window.msp.version || '',
      house: !!S.house, blackout: !!S.blackout, guardMs: Number(prefs.goGuardMs) || 0, bpm: liveBpm(),
      lighting: true,
    },
  }));
}
let lastRemoteJson = '';
function pushRemoteState() {
  // Nobody to tell: skip building the whole show as JSON 8 times a second (sent when one joins).
  if (!remote.status || !remote.status.running || !remote.clients.length) return;
  const json = remoteStateJson();
  if (json === lastRemoteJson) return;
  lastRemoteJson = json;
  window.msp.remoteState(json);
}

function onRemoteCommand(c, from, remoteId) {
  const cue = c.id ? cueById(c.id) : null;
  switch (c.cmd) {
    case 'go': go(); break;
    case 'stopAll': stopAll(S.show.settings.stopFade); break;
    case 'stopCue': stopOneCue(); break;
    case 'endLoop': if (cue) endLoop(cue); else endLoopShortcut(); break;
    case 'pause': togglePauseAll(); break;
    case 'panic': panic(); break;
    case 'house': setHouse(!S.house); break;
    case 'blackout': setBlackout(!S.blackout); break;
    case 'releaseLive': releaseAllLive(); break;
    case 'standbyUp': case 'standbyDown': {
      const i = (S.standbyEnd ? cues().length : cueIndex(S.selectedCueId)) + (c.cmd === 'standbyUp' ? -1 : 1);
      if (cues()[i]) { S.selectedCueId = cues()[i].id; S.standbyEnd = false; S.selectedEventId = null; renderAll({ hold: true }); }
      break;
    }
    case 'standby': if (cue) { S.selectedCueId = cue.id; S.standbyEnd = false; S.selectedEventId = null; renderAll({ hold: true }); } break;
    case 'fire': if (cue) fireCue(cue); break;
    case 'stop': if (cue) stopCue(cue); break;
    case 'pauseCue': if (cue) togglePauseCue(cue); else pauseOneCue(); break;
    case 'tempo': setTempo(Number(c.bpm)); break;
    case 'seek': {
      // jump a playing (or paused) song to a new position, in seconds from the file's start
      const run = cue && S.runs.get(cue.id);
      const pos = Number(c.pos);
      if (run && !run.stopping && Number.isFinite(pos)) audio.seek(run, pos);
      break;
    }
    case 'livePress': pressLive(c.id, `remote ${remoteId}`); break;
    case 'liveRelease': unpressLive(c.id); break;
    default: return;
  }
  window.msp.log('info', 'remote', `${c.cmd}${cue ? ` ${cue.number} ${cue.name}` : ''} from ${from || 'remote'}`);
  pushRemoteState();
}

// On a tablet: control StageQ on a computer. The computer serves the remote page, so we open it
// (it lives on the computer's own address, on this network).
function remoteComputers() { return Array.isArray(prefs.remoteComputers) ? prefs.remoteComputers : []; }
function remoteUrl(addr, pin) {
  let a = String(addr || '').trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
  if (!a) return '';
  if (!/:\d+$/.test(a)) a += ':8640';
  return `http://${a}/${pin ? `?pin=${encodeURIComponent(pin)}` : ''}`;
}
function connectToComputer(addr, pin) {
  const url = remoteUrl(addr, pin);
  if (!url) { toast('Type the address shown in StageQ on the computer (Settings, Remote control)', 'error'); return; }
  const list = remoteComputers().filter((c) => c.addr !== addr);
  list.unshift({ addr: String(addr).trim(), pin: String(pin || '').trim() });
  prefs.remoteComputers = list.slice(0, 5); savePrefs();
  if (S.runs.size) stopAll(S.show.settings.stopFade);
  window.location.href = url;
}
async function scanRemoteQr() {
  let text;
  try { text = await scanQr({ hint: 'Point the camera at the QR code in StageQ on the computer (Settings, Remote control)' }); }
  catch (e) { toast(e.message || String(e), 'error'); return; }
  if (!text) return;
  const r = parseRemoteQr(text);
  if (!r) { toast('That isn\'t a StageQ remote code. Scan the QR code in StageQ\'s Settings, Remote control.', 'error'); return; }
  connectToComputer(r.addr, r.pin);
}
function renderWebRemoteSection() {
  const list = remoteComputers();
  return `
    <div class="grid col">
      <p>Run StageQ on a Mac or PC from here. On the computer, turn on <b>Settings → Remote control</b>, then scan the QR code it shows, or type its address and pairing code.</p>
      ${canScanQr() ? '<p><button id="rc-scan" class="primary">Scan QR code</button></p>' : ''}
      <label>Computer address <input id="rc-addr" type="text" inputmode="url" autocapitalize="off" autocorrect="off" placeholder="192.168.1.20:8640" value="${esc(list[0]?.addr || '')}" /></label>
      <label>Pairing code <input id="rc-pin" type="text" inputmode="numeric" maxlength="9" class="num" value="${esc(list[0]?.pin || '')}" /></label>
      <p><button id="rc-connect" class="${canScanQr() ? '' : 'primary'}">Connect</button></p>
      ${list.length > 1 ? `<p class="small">Recent: ${list.map((c, i) => `<button class="link" data-rc="${i}">${esc(c.addr)}</button>`).join(' ')}</p>` : ''}
      <p class="muted small">This device and the computer must be on the same network. Anything playing here stops when you switch. To come back, open StageQ from the home screen again.</p>
      <p class="muted small">Bluetooth MIDI: on Android, pair a MIDI device and it shows up under MIDI above. iPad web apps can't use MIDI.</p>
    </div>`;
}
function renderRemoteSection() {
  if (IS_WEB) return renderWebRemoteSection();
  const st = remote.status || {};
  const on = !!prefs.remoteOn;
  const url = (st.urls || [])[0];
  return `
    <div class="grid col">
      <label><input type="checkbox" id="remote-on" ${on ? 'checked' : ''}/> Let tablets and phones on this network control the show</label>
      ${on && st.running ? `
        <div class="remote-pair">
          ${st.qr ? `<img class="remote-qr" src="${st.qr}" alt="QR code for the remote" />` : ''}
          <div>
            <p>Scan the code with the tablet's camera, or open this in its browser:</p>
            <p class="mono remote-url">${url ? esc(url) : 'No network found. Connect this computer to WiFi or a network cable.'}</p>
            ${(st.addrs || []).length > 1 ? `<label class="small">This computer is on ${st.addrs.length} networks. Use: <select id="remote-addr">${st.addrs.map((a) => `<option value="${esc(a.address)}" ${a.address === st.addrs[0].address ? 'selected' : ''}>${esc(a.address)} (${esc(a.label || a.name)}${a.label && a.label !== a.name ? `, ${esc(a.name)}` : ''})</option>`).join('')}</select></label><p class="muted small">Pick the one on the same WiFi as the tablet. Its address starts with the same first three numbers as the tablet's.</p>` : (st.addrs?.[0] ? `<p class="muted small">Network: ${esc(st.addrs[0].label || st.addrs[0].name)}</p>` : '')}
            <p>Pairing code: <b class="mono remote-pin">${esc(st.pin.slice(0, 4))}<i></i>${esc(st.pin.slice(4))}</b> <button id="remote-newpin" class="link">new code</button></p>
            <p class="small">${remote.clients.length ? `Connected: ${remote.clients.map((c) => esc(c.name)).join(', ')}` : '<span class="muted">No remotes connected</span>'}</p>
          </div>
        </div>` : ''}
      ${on && st.error ? `<p class="warn">${esc(st.error)}</p>` : ''}
      <label>Port <input id="remote-port" type="number" min="1024" max="65535" value="${Number(prefs.remotePort) || 8640}" class="num" /></label>
      <p class="muted small">The tablet and this computer must be on the same network. The first time, your computer may ask whether MSP StageQ can accept incoming connections: allow it. A new code signs out every remote.</p>
      <details class="small"><summary>Tablet can't connect?</summary>
        <ul>
          <li><b>"Address unreachable"</b> or nothing loads: the tablet isn't on the same network as this computer. Put both on the same WiFi (not a guest network, not mobile data). Compare the tablet's IP address (Android: Settings, Wi-Fi, the network's ⚙; iPad: Settings, Wi-Fi, ⓘ) with the address above. The first three numbers must match.</li>
          <li>Same WiFi but still unreachable: the router may keep devices apart ("AP isolation", "client isolation" or "guest mode"). Turn it off in the router, or use a phone hotspot or a small travel router for both.</li>
          <li>WiFi extenders and mesh points often block this too, even with the same network name and address range. Join both the tablet and this computer to the main router's WiFi.</li>
          <li><b>Times out</b> or <b>"Connection was reset"</b>: the computer's firewall is probably blocking it. Mac: System Settings, Network, Firewall, Options: set MSP StageQ to allow incoming connections. Windows: allow MSP StageQ on private networks.</li>
          <li>Already allowed on the Mac, but still blocked (this can happen after an update): in that same list, select MSP StageQ and click −. Quit StageQ, restart the Mac, open StageQ and choose Allow if it asks. To check that it's the firewall, turn it off, try the tablet once, then turn it back on.</li>
          <li>Test on this computer first: open <b>http://localhost:${Number(st.port) || Number(prefs.remotePort) || 8640}</b> in a browser. If that loads, StageQ is fine and the problem is the network. (On a Mac, Chrome needs System Settings, Privacy &amp; Security, Local Network turned on to open this computer's own network address.)</li>
          <li>The page loads but says wrong code: type the pairing code shown here.</li>
        </ul>
      </details>
      <p class="muted small">Bluetooth MIDI: pair the tablet with this computer (Mac: Audio MIDI Setup, then Window, Show MIDI Studio, then the Bluetooth button), then map its notes under MIDI above, or send MIDI Show Control GO.</p>
    </div>`;
}
function refreshRemoteSection() {
  const body = $('#set-remote .remote-body');
  if (body) body.innerHTML = renderRemoteSection();
}

// ---------------------------------------------------------------- incoming timecode (LTC chase)

// Lights (and optionally audio) follow SMPTE LTC arriving on an audio input.
// The audio cue whose "TC at file start" range covers the incoming time is the one followed.
const chase = { hold: false, ctx: null, stream: null, node: null, reader: null, lastSec: null, lastAt: 0, tc: null, cueId: null, starting: false, error: '', level: 0 };

async function startChase() {
  stopChase();
  if (!prefs.ltcInEnabled) return;
  chase.error = '';
  try {
    chase.stream = await navigator.mediaDevices.getUserMedia({ audio: {
      deviceId: prefs.ltcInDevice ? { exact: prefs.ltcInDevice } : undefined,
      echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: { ideal: Math.max(2, Number(prefs.ltcInCh) || 1) },
    } });
  } catch (e) { chase.error = `Can't open the timecode input: ${e.message || e.name}`; toast(chase.error, 'error'); refreshChaseStatus(); return; }
  chase.ctx = new AudioContext({ latencyHint: 'interactive' });
  const src = chase.ctx.createMediaStreamSource(chase.stream);
  const n = Math.max(1, src.channelCount || 2);
  const splitter = chase.ctx.createChannelSplitter(Math.max(n, Number(prefs.ltcInCh) || 1));
  src.connect(splitter);
  // ScriptProcessor is deprecated but runs everywhere with no extra file; 1024 samples is ~21 ms.
  chase.node = chase.ctx.createScriptProcessor(1024, 1, 1);
  splitter.connect(chase.node, Math.min(n, Number(prefs.ltcInCh) || 1) - 1, 0);
  const mute = chase.ctx.createGain(); mute.gain.value = 0;
  chase.node.connect(mute).connect(chase.ctx.destination);
  chase.reader = new LtcReader(onChaseFrame);
  chase.node.onaudioprocess = (ev) => {
    const d = ev.inputBuffer.getChannelData(0);
    let pk = 0; for (let i = 0; i < d.length; i += 8) pk = Math.max(pk, Math.abs(d[i]));
    chase.level = pk;
    chase.reader.push(d);
  };
}

function stopChase() {
  if (chase.node) { chase.node.onaudioprocess = null; try { chase.node.disconnect(); } catch {} }
  if (chase.stream) for (const t of chase.stream.getTracks()) t.stop();
  if (chase.ctx) chase.ctx.close().catch(() => {});
  Object.assign(chase, { ctx: null, stream: null, node: null, reader: null, lastSec: null, tc: null });
  if (S.lightSource.type === 'chase') S.lightSource = { type: 'static' };
}

function onChaseFrame(tc) {
  const rate = S.show.settings.audio.ltcRate;
  const sec = tcToSeconds(tc, rate);
  if (sec == null) return;
  // A frame is decoded as its last bit arrives, so it's one frame old by now.
  chase.lastSec = sec + 1 / rateInfo(rate).real;
  chase.lastAt = performance.now() / 1000;
  chase.tc = tc;
}

const chaseMode = () => S.show.settings.chase?.mode || 'lights';
// Incoming time now (extrapolated between frames), or null once timecode has stopped.
function chaseTime() {
  if (chase.lastSec == null) return null;
  const age = performance.now() / 1000 - chase.lastAt;
  return age > (Number(prefs.ltcFreewheel) || 1) ? null : chase.lastSec + age;
}

function cueAtTimecode(t) {
  const rate = S.show.settings.audio.ltcRate;
  const real = rateInfo(rate).real;
  for (const c of cues()) {
    if (c.type !== 'audio') continue;
    const st = parseTimecode(c.timecode?.start, rate);
    if (st == null) continue;
    const pos = t - st / real;
    const end = c.endAt || c.duration || 0;
    if (pos >= (c.startAt || 0) && (end ? pos < end : pos < 24 * 3600)) return { c, pos };
  }
  return null;
}

function chaseTick() {
  if (!prefs.ltcInEnabled || !chase.reader) return;
  const t = chaseTime();
  if (t == null) chase.hold = false;
  if (chase.hold) return;
  const hit = t == null ? null : cueAtTimecode(t);
  if (chaseMode() === 'audio') {
    if (!hit) {
      // Timecode stopped or left every cue: stop what chase started.
      if (chase.cueId) { const r = S.runs.get(chase.cueId); if (r) audio.stop(r, 0.1); chase.cueId = null; }
      return;
    }
    if (chase.cueId && chase.cueId !== hit.c.id) { const r = S.runs.get(chase.cueId); if (r) audio.stop(r, 0.1); }
    chase.cueId = hit.c.id;
    const run = S.runs.get(hit.c.id);
    if (!run) { if (!chase.starting) { chase.starting = true; fireCue(hit.c, hit.pos).finally(() => { chase.starting = false; }); } }
    else if (run.paused) audio.resume(run);
    else if (Math.abs(audio.position(run) - hit.pos) > 0.15) audio.seek(run, hit.pos);
    return;
  }
  // Lights only: hold the last look when timecode stops.
  if (!hit) { if (S.lightSource.type === 'chase' && t == null) S.lightSource = { type: 'static' }; return; }
  if (S.lightSource.type !== 'chase' || S.lightSource.cueId !== hit.c.id) {
    endLightRuns();
    S.lightSource = { type: 'chase', cueId: hit.c.id, base: Float32Array.from(S.look), pos: hit.pos };
  } else S.lightSource.pos = hit.pos;
}

function refreshChaseStatus() {
  const el = $('#ltcin-status'); if (!el) return;
  if (!prefs.ltcInEnabled) { el.textContent = 'Off'; return; }
  if (chase.error) { el.textContent = chase.error; return; }
  const t = chaseTime();
  const rate = S.show.settings.audio.ltcRate;
  if (t == null) { el.textContent = `Waiting for timecode… (input level ${Math.round(chase.level * 100)}%)`; return; }
  const hit = cueAtTimecode(t);
  el.textContent = `Receiving ${formatTc(chase.tc, rate)}${hit ? `: following cue ${hit.c.number} ${hit.c.name} at ${formatTime(hit.pos)}` : ': no cue at this time'}`;
}

async function renderChaseSection() {
  let inputs = [];
  try { inputs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput' && d.deviceId !== 'default' && d.deviceId !== 'communications'); } catch {}
  return `
    <h3>Timecode in (chase)</h3>
    <div class="grid col">
      <label><input type="checkbox" id="pref-ltcInEnabled" ${prefs.ltcInEnabled ? 'checked' : ''}/> Follow incoming SMPTE LTC</label>
      <label>Input device <select id="pref-ltcInDevice">
        <option value="">System default input</option>
        ${inputs.map((d) => `<option value="${esc(d.deviceId)}" ${d.deviceId === prefs.ltcInDevice ? 'selected' : ''}>${esc(d.label || 'Input device')}</option>`).join('')}
      </select></label>
      <label>On input <select id="pref-ltcInCh">${Array.from({ length: 16 }, (_, i) => `<option value="${i + 1}" ${Number(prefs.ltcInCh) === i + 1 ? 'selected' : ''}>${i + 1}</option>`).join('')}</select></label>
      <label>When timecode arrives <select id="chase-mode">
        <option value="lights" ${chaseMode() === 'lights' ? 'selected' : ''}>Lights follow it (audio plays elsewhere)</option>
        <option value="audio" ${chaseMode() === 'audio' ? 'selected' : ''}>Play the audio cue too, locked to it</option>
      </select></label>
      <label>Keep going for <select id="pref-ltcFreewheel">${[0.25, 0.5, 1, 2, 4].map((s) => `<option value="${s}" ${Number(prefs.ltcFreewheel) === s ? 'selected' : ''}>${s} s</option>`).join('')}</select> after timecode drops out</label>
      <span class="small">Status: <span id="ltcin-status" class="mono"></span></span>
      <p class="muted small">Uses the frame rate above. Each audio cue covers the time from its "TC at file start" to its end, so give every song its own timecode range (for example song 1 at 01:00:00:00, song 2 at 02:00:00:00). Device and input are saved on this computer; the mode is saved with the show.</p>
    </div>`;
}

// ---------------------------------------------------------------- BPM from a live input (band, DJ, desk feed)
// Listens to the input chosen on the Live page, builds the same loudness envelope the song
// analyser uses, and every second works out the tempo of the last ~10 s. Steady readings are
// smoothed (middle of the last 5) so one odd bar doesn't jump the tempo.
const bpmIn = { on: false, stream: null, ctx: null, node: null, env: [], est: [], bpm: null, level: 0, error: '', timer: 0, acc: 0, n: 0, prev: 0 };
async function startBpmInput() {
  stopBpmInput();
  bpmIn.on = true; bpmIn.error = '';
  try {
    const id = prefs.bpmInDevice || '';
    bpmIn.stream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: id ? { exact: id } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    bpmIn.ctx = new AudioContext();
    const src = bpmIn.ctx.createMediaStreamSource(bpmIn.stream);
    const node = bpmIn.ctx.createScriptProcessor(1024, 1, 1);
    const hop = Math.round(bpmIn.ctx.sampleRate / ENVELOPE_FPS);
    node.onaudioprocess = (e) => {
      const x = e.inputBuffer.getChannelData(0);
      let peak = 0;
      for (let i = 0; i < x.length; i++) {
        const d = x[i] - bpmIn.prev; bpmIn.prev = x[i];
        bpmIn.acc += d * d; bpmIn.n += 1;
        if (Math.abs(x[i]) > peak) peak = Math.abs(x[i]);
        if (bpmIn.n >= hop) { bpmIn.env.push(Math.log1p((1000 * bpmIn.acc) / bpmIn.n)); bpmIn.acc = 0; bpmIn.n = 0; }
      }
      bpmIn.level = Math.max(peak, bpmIn.level * 0.9);
      if (bpmIn.env.length > ENVELOPE_FPS * 12) bpmIn.env.splice(0, bpmIn.env.length - ENVELOPE_FPS * 12);
    };
    const mute = bpmIn.ctx.createGain(); mute.gain.value = 0;
    src.connect(node); node.connect(mute); mute.connect(bpmIn.ctx.destination);
    bpmIn.node = node;
    bpmIn.timer = setInterval(() => {
      const r = bpmIn.env.length >= ENVELOPE_FPS * 6 ? bpmFromEnvelope(Float32Array.from(bpmIn.env)) : null;
      if (r && r.confidence >= 0.1) {
        bpmIn.est.push(r.bpm); if (bpmIn.est.length > 5) bpmIn.est.shift();
        const sorted = [...bpmIn.est].sort((a, b) => a - b);
        bpmIn.bpm = Math.round(sorted[sorted.length >> 1] * 10) / 10;
      }
      updateTempoUi();
    }, 1000);
  } catch (e) {
    bpmIn.error = e && e.name === 'NotAllowedError' ? 'StageQ isn\'t allowed to use the microphone / input (check System Settings → Privacy → Microphone)' : `Can't open that input: ${e.message || e}`;
    toast(bpmIn.error, 'error');
    stopBpmInput(); bpmIn.on = false;
  }
  updateTempoUi();
}
function stopBpmInput() {
  clearInterval(bpmIn.timer); bpmIn.timer = 0;
  if (bpmIn.node) { try { bpmIn.node.disconnect(); } catch { /* */ } bpmIn.node.onaudioprocess = null; }
  if (bpmIn.stream) for (const t of bpmIn.stream.getTracks()) t.stop();
  if (bpmIn.ctx) bpmIn.ctx.close().catch(() => {});
  Object.assign(bpmIn, { stream: null, ctx: null, node: null, env: [], est: [], bpm: null, level: 0, on: false });
}

// Song tempo from the audio file ("Detect" in an audio cue's info).
async function detectSongBpm(c) {
  const entry = await ensureLoaded(c);
  if (!entry) return;
  toast(`Listening to "${c.name}" for its tempo…`);
  await new Promise((r) => setTimeout(r, 30));
  const b = entry.buffer;
  const chans = Array.from({ length: Math.min(2, b.numberOfChannels) }, (_, i) => b.getChannelData(i));
  const start = Number(c.startAt) || 0;
  const end = c.endAt > 0 ? c.endAt : b.duration;
  // skip a quiet intro: start a little way in when the song is long enough
  const from = end - start > 60 ? start + Math.min(20, (end - start) * 0.15) : start;
  const r = detectBpm(chans, b.sampleRate, { from, to: end });
  if (!r) { toast(`Couldn't find a steady beat in "${c.name}". Type the tempo, or tap it on the Live page.`, 'error'); return; }
  // line the first beat up with the start of the song
  const beat = 60 / r.bpm;
  let first = r.firstBeat;
  while (first - beat >= start - 0.001) first -= beat;
  mutate(() => { c.bpm = r.bpm; c.beatStart = Math.round(first * 1000) / 1000; });
  toast(`${c.name}: ${r.bpm} BPM${r.confidence < 0.25 ? ' (not sure: check it, and use ×2 or ÷2 if it is double or half)' : ''}`);
}

// Live page tempo row: where the BPM comes from right now.
function updateTempoUi() {
  const L = S.show.live || {};
  const out = $('#bpm-now'); if (!out) return;
  const inp = $('#live-bpm');
  const src = bpmSource();
  setText(out, src === 'tap' ? '' : `${liveBpm()} BPM from ${src}`);
  if (inp && document.activeElement !== inp && src === 'tap' && Number(inp.value) !== Number(L.bpm)) inp.value = L.bpm;
  const lv = $('#bpm-in-level'); if (lv) lv.style.width = `${Math.min(100, Math.round(bpmIn.level * 140))}%`;
  const st = $('#bpm-in-status');
  if (st) setText(st, !L.inputBpm ? '' : bpmIn.error ? bpmIn.error : bpmIn.bpm ? `hearing ${bpmIn.bpm} BPM` : 'listening…');
}

// ---------------------------------------------------------------- device lists that follow plugging in / out
// Audio outputs and inputs (and MIDI, which has its own statechange) update when the system says
// a device came or went; USB DMX ports are checked every few seconds while Settings is open.
// Only the <option>s change, so a list you're looking at keeps its selection.
const portLabel = (p) => `${p.name ? `${p.name} · ` : ''}${basename(p.path)}${!p.name && p.manufacturer ? ` (${p.manufacturer})` : ''}${p.likelyEnttec ? ' ★' : ''}`;
function fillSelect(sel, first, items, current) {
  if (!sel || document.activeElement === sel) return;
  const opts = [...first, ...items];
  if (current && !items.some(([v]) => v === current)) opts.push([current, '(not connected)']);
  const html = opts.map(([v, l]) => `<option value="${esc(v)}" ${v === (current || '') ? 'selected' : ''}>${esc(l)}</option>`).join('');
  if (sel.dataset.opts !== html) { sel.dataset.opts = html; sel.innerHTML = html; }
}
let deviceListsBusy = false;
async function refreshDeviceLists() {
  if (deviceListsBusy) return;
  deviceListsBusy = true;
  try {
    let devs = [];
    try { devs = await navigator.mediaDevices.enumerateDevices(); } catch { /* */ }
    const real = (d) => d.deviceId !== 'default' && d.deviceId !== 'communications';
    fillSelect($('#au-device'), [['', 'System default']], devs.filter((d) => d.kind === 'audiooutput' && real(d)).map((d) => [d.deviceId, d.label || 'Output device']), S.show.settings.audio.deviceId);
    const ins = devs.filter((d) => d.kind === 'audioinput' && real(d)).map((d) => [d.deviceId, d.label || 'Input device']);
    fillSelect($('#pref-ltcInDevice'), [['', 'System default input']], ins, prefs.ltcInDevice);
    fillSelect($('#bpm-in-device'), [['', 'System default input']], ins, prefs.bpmInDevice);
    if ($('#out-serial') && window.msp.listSerialPorts) {
      const ports = await window.msp.listSerialPorts();
      settingsPorts = ports;
      outputs().forEach((o, i) => fillSelect($(`#out-serial${i ? `-${i + 1}` : ''}`), [['', '— choose —']], ports.map((p) => [p.path, portLabel(p)]), o.serialPath));
    }
  } finally { deviceListsBusy = false; }
}
function watchDeviceLists() {
  try { navigator.mediaDevices.addEventListener('devicechange', () => { refreshDeviceLists(); if (typeof dmxPorts !== 'undefined') rescanDmxPorts(); }); } catch { /* */ }
  setInterval(() => { if ($('#tab-settings').classList.contains('active') || $('#tab-live').classList.contains('active')) refreshDeviceLists(); }, 3000);
}

// ---------------------------------------------------------------- frame UI loop (visual only)

function uiLoop() {
  // clock + timeline playhead
  let shown = null;
  const sel = editedCue(); // whose timeline is on screen
  // Prefer the timeline-driving cue, else most recent run.
  const runs = [...S.runs.values()];
  if (S.lightSource.type === 'timeline' && S.runs.get(S.lightSource.cueId)) shown = S.runs.get(S.lightSource.cueId);
  else if (runs.length) shown = runs[runs.length - 1];
  if (shown) {
    const pos = audio.position(shown);
    const c = cueById(shown.cueId);
    // click the clock to swap: big = elapsed (small = remaining), or big = remaining
    const el = formatTime(pos - (c ? c.startAt || 0 : 0)), rem = `-${formatTime(Math.max(0, shown.end - pos))}`;
    setText($('#clock-pos'), prefs.clockRemain ? rem : el);
    setText($('#clock-remain'), prefs.clockRemain ? el.replace(/\.\d+$/, '') : rem.replace(/\.\d+$/, ''));
    const rate = S.show.settings.audio.ltcRate;
    const st = c && c.timecode && c.timecode.enabled ? parseTimecode(c.timecode.start, rate) : null;
    setText($('#clock-tc'), st != null && audio.ltcEnabled ? formatTc(tcAtPosition(st, pos, rate), rate) : '--:--:--:--');
  } else {
    setText($('#clock-pos'), prefs.clockRemain ? '-0:00.00' : '0:00.00');
    setText($('#clock-remain'), '');
    setText($('#clock-tc'), '--:--:--:--');
  }
  // Incoming timecode wins the TC display while it's arriving.
  const chasing = prefs.ltcInEnabled && chase.tc && chaseTime() != null;
  $('#clock-tc').classList.toggle('chasing', !!chasing);
  if (chasing) {
    setText($('#clock-tc'), formatTc(chase.tc, S.show.settings.audio.ltcRate));
    if (!shown && S.lightSource.type === 'chase') { setText($('#clock-pos'), formatTime(S.lightSource.pos)); }
  }
  // the waveform and Cue info follow the selected cue (StageQ GO too)
  if (S.performing) tickPerform();
  else if (hasTimeline(sel)) {
    const run = S.runs.get(sel.id);
    timeline.setPlayhead(run ? audio.position(run) : S.lightSource.type === 'chase' && S.lightSource.cueId === sel.id ? S.lightSource.pos : null);
  }
  setText($('#pause-btn'), runs.length && runs.every((r) => r.paused) ? 'Resume' : 'Pause');
  $('#tl-record').classList.toggle('armed', S.record);
  // Live preview only applies while nothing plays; say so instead of looking broken.
  // A paused song still owns the lights: clicking moves its position and the lights follow it.
  const songLoaded = runs.length > 0;
  $('#tl-preview-wrap').classList.toggle('dim', songLoaded);
  $('#tl-following').classList.toggle('hidden', !songLoaded);
  if (songLoaded) setText($('#tl-following'), runs.every((r) => r.silent) ? (runs.every((r) => r.paused) ? 'Paused: lights follow the position' : 'Playing: lights follow the timeline') : runs.every((r) => r.paused) ? 'Paused: lights follow the song position' : 'Playing: lights follow the song');
  if (S.looksMode === 'chases' && $('#tab-scenes').classList.contains('active')) markChaseStep();
  renderCueListStatus();
  updateMonitor();
  updateLiveUi();
  const stg = S.show.stage || DEFAULT_STAGE;
  if (S.show.fixtures.some((f) => !f.stage)) { if (S.show.fixtures.some((f) => f.stage)) defaultPlacementAppend(); else defaultPlacement(S.show.fixtures); }
  if ($('#tab-stage').classList.contains('active')) stageDual.draw(S.show.fixtures, S.lastFrame, stg);
  else if ($('#tab-show').classList.contains('active') && prefs.showStage !== false) miniDual.draw(S.show.fixtures, S.lastFrame, stg);
  else if ($('#tab-live').classList.contains('active')) liveDual.draw(S.show.fixtures, S.lastFrame, stg);
  else if ($('#tab-scenes').classList.contains('active')) {
    fxDual.v2.selected = S.looksMode === 'scenes' ? S.selectedFixtures : new Set();
    fxDual.draw(S.show.fixtures, S.previewFrame || S.lastFrame, stg);
  }
  requestAnimationFrame(uiLoop);
}

// ---------------------------------------------------------------- file ops

// Universe 2 and up from a show file (older shows have none).
const moreOutputsFrom = (settings) => (Array.isArray(settings?.moreOutputs) ? settings.moreOutputs : []).slice(0, MAX_UNIVERSES - 1).map((o) => ({ ...NEW_OUTPUT, ...o }));

// Another show (or a lighting template) takes over: let go of the look the old one left on stage, a fade
// under way and movers aimed by hand. Cues only set their own channels, so anything left would stay lit
// and mix into the new show. `playing`: a song that carries on keeps its lighting, from dark.
// Returns what it let go of, for Undo.
function clearOldLights({ playing = false } = {}) {
  const src = S.lightSource, held = { look: S.look, source: src, layers: new Map(S.layers), livePos: new Map(S.livePos || []) };
  S.look = new Float32Array(S.look.length);
  S.lightSource = playing && src.base ? { ...src, base: new Float32Array(src.base.length), blend: null } : { type: 'static' };
  S.layers.clear();
  releaseLivePositions();
  return { ...held, dark: S.lightSource };
}

// Undo after a lighting template came into the open show brings back the lights it cleared; Redo clears them
// again. The undo step carries `rigSwap`, the number of the change in rigSwaps.
const rigSwaps = new Map();
let rigSwapSeq = 0;
const markSwap = (list, n) => { list[list.length - 1] = JSON.stringify({ ...JSON.parse(list[list.length - 1]), rigSwap: n }); };
function stepRig(show, other, back) {
  const n = show.rigSwap, held = rigSwaps.get(n);
  delete show.rigSwap;
  if (!n) return show;
  markSwap(other, n);
  const outs = (s) => JSON.stringify([s.settings.output, s.settings.moreOutputs || []]);
  const moved = outs(show) !== outs(S.show);
  if (held?.stay) { // the lights weren't replaced, so what's on stays on; Live buttons that had gone come back
    if (!back) rigSwaps.set(n, { layers: new Map(S.layers), stay: true });
    else if (!S.layers.size && held.layers.size) { S.layers = new Map(held.layers); markLiveDirty(); }
    if (moved && prefs.autoConnect) setTimeout(() => connectOutput());
    return show;
  }
  // The lights still come from `src`: it's running, or it's over and its last look holds.
  const from = (src) => !!src && (S.lightSource === src || S.lightSource.was === src);
  if (!back) { if (!held || !from(held.left)) rigSwaps.set(n, clearOldLights({ playing: true })); } // Undo left them to a cue: so does Redo
  else if (held && (!from(held.dark) || S.lightSource.ended)) rigSwaps.set(n, { left: S.lightSource.was || S.lightSource }); // a cue has taken the lights since
  else if (held) {
    S.look = held.look;
    S.lightSource = held.source.type === 'timeline' && !S.runs.has(held.source.cueId) ? { type: 'static' } : held.source; // stopped since: hold its look
    if (!S.layers.size) S.layers = held.layers;
    if (!S.livePos || !S.livePos.size) S.livePos = held.livePos;
    markLiveDirty();
  }
  if (moved && prefs.autoConnect) setTimeout(() => connectOutput()); // once S.show is the other one
  return show;
}

function loadShowData(data, filePath) {
  if (!data || data.format !== 'msp-show') { toast('Not an MSP StageQ show file', 'error'); return; }
  data = tidyShow(data);
  for (const d of $$('#copy-looks, #tpl-parts')) d.close(''); // about the show that was open
  stopAll(0);
  const base = newShow();
  S.show = { ...base, ...data, chases: data.chases || [], effects: data.effects || [], live: { ...base.live, ...(data.live || {}) }, stage: cleanStage(data.stage), settings: { ...base.settings, ...data.settings, output: { ...base.settings.output, ...(data.settings?.output || {}) }, moreOutputs: moreOutputsFrom(data.settings), audio: { ...base.settings.audio, ...(data.settings?.audio || {}) } } };
  tidyGroups(S.show);
  // Shows from before the button grid: every button touched its neighbours, so don't make them take turns.
  if (data.live && data.live.touchExclusive === undefined && (data.live.buttons || []).length > 1) S.show.live.touchExclusive = false;
  layoutButtons(S.show.live.buttons, Number(S.show.live.columns) || 6);
  S.filePath = filePath || null;
  S.dirty = false;
  S.draft = null;
  S.undo = []; S.redo = [];
  S.selectedCueId = cues()[0]?.id || null;
  S.selectedSceneId = S.show.scenes[0]?.id || null;
  S.selectedChaseId = S.show.chases[0]?.id || null;
  S.selectedEffectId = S.show.effects[0]?.id || null;
  S.selectedButtonId = null;
  S.fxFocus = false;
  clearOldLights();
  rigSwaps.clear();
  if (S.sandbox) { S.sandbox = null; updateSandboxUi(); }
  S.missing.clear();
  S.sceneCache.clear();
  audio.applySettings(S.show.settings.audio);
  askAboutNetworkSongs(); // before anything looks for the songs
  renderAll();
  loadCachedWaveforms();
  if (anyOutput() && prefs.autoConnect) connectOutput();
  else { S.dmxStatus = null; updateOutStatus(); }
  if (startScreen) startScreen.hide();
}

// Songs on another computer on the network: StageQ asks before it connects to one it doesn't know
// (src/network-files.js). Until the answer they count as missing: they aren't loaded, and GO doesn't start them.
let networkAsk = null;
const onNetwork = (file) => typeof file === 'string' && /^\s*[\\/]{2}/.test(file);
async function askAboutNetworkSongs() {
  const mine = networkAsk = window.msp.checkNetwork ? {} : null;
  const files = cues().filter((c) => c && c.type === 'audio' && onNetwork(c.file)).map((c) => c.file);
  if (!mine || !files.length) { networkAsk = null; return; }
  const yes = await window.msp.checkNetwork(files).catch(() => false);
  if (networkAsk !== mine) return; // another show since
  networkAsk = null;
  if (yes) { for (const f of files) S.missing.delete(f); renderCueList(); }
  loadCachedWaveforms();
  preloadAround();
}

// ---------------------------------------------------------------- start screen + recent shows

let startScreen = null; // renderer/start.js (computer only)

// Open a show by its path (start screen, File → Open Recent, a show double-clicked in Finder).
// Returns { ok } or why not ({ error, state }) so the start screen can explain.
async function openShowPath(p, { ask = true } = {}) {
  if (ask && !((await askGoDark()) && (await confirmDiscard()))) return { cancelled: true };
  const r = await window.msp.openShowPath(p);
  if (!r || r.error) return r || { error: 'unknown' };
  openedShow(r);
  return { ok: true };
}
function openedShow(r) {
  loadShowData(r.data, r.path);
  if (r.relinked) { S.dirty = true; updateTitle(); toast(`Found ${r.relinked} moved audio file${r.relinked > 1 ? 's' : ''} in the show's Audio folder. Save to keep the new locations.`); }
}
async function openRecentFromMenu(p) {
  if (S.performing) { lockedToast(); return; }
  // The question about the lights going dark, which comes next, covers this one too.
  if (S.runs.size && !(await goesDark()) && !(await window.msp.confirmStop())) return;
  // The start screen can only open shows on its list; one double-clicked for the first time isn't there yet.
  if (startScreen && startScreen.isOpen() && startScreen.entry(p)) { startScreen.open(p); return; }
  const r = await openShowPath(p);
  if (r.ok || r.cancelled) return;
  const name = stripExt(basename(p));
  if (r.state === 'drive') toast(`"${name}" is on the drive "${r.drive}", which isn't connected`, 'error');
  else if (r.error === 'not-found') toast(`"${name}" isn't where it was saved (moved, renamed or deleted)`, 'error');
  else if (r.error === 'not-a-show') toast(`"${name}" is not a StageQ show, or it is damaged`, 'error');
  else toast(`Could not open "${name}": ${r.error}`, 'error');
}
async function openShowDialog() {
  const dark = await askGoDark();
  if (!dark || !(await confirmDiscard())) return false;
  let r;
  try { r = await window.msp.openShow(); } catch (e) {
    toast(String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''), 'error');
    return false;
  }
  if (!r || !(await askGoDark(dark))) return false; // a cue may have been started from the phone meanwhile
  openedShow(r);
  return true;
}
// The DMX outputs that are going out now, and what to call them in a question.
async function liveOutputs() {
  const list = (await window.msp.dmxStatus()).outputs || [];
  // An unplugged USB interface counts too: StageQ reconnects it by itself.
  const live = list.filter((x) => x.type && x.type !== 'none' && !x.manualOff && (x.connected || x.type === 'enttec'));
  const first = live[0], name = !first ? '' : first.type === 'enttec' ? first.deviceName || 'USB DMX interface' : first.type === 'artnet' ? 'Art-Net' : 'sACN';
  return { list, live, name: live.length > 1 ? `${live.length} universes` : name };
}
// Something is on, or about to be: any channel away from its resting value (it can be a light with plain
// channels, a hazer or a relay), a cue with lighting is playing, or a Live button is on.
function lightsOn() {
  const held = S.sandbox && !S.sandbox.toRig, sent = held ? S.sandbox.held : S.lastFrame;
  // Blackout and the grand master at 0 close a shutter that rests open, so rest is with the same ones.
  const at = held ? S.sandbox.heldAt : sentAt();
  const rest = finalizeFrame(new Float32Array(sent.length), S.show.fixtures, at.master, at.blackout);
  return S.layers.size > 0 || [...S.runs.keys()].some((id) => hasLights(cueById(id))) || sent.some((v, i) => v !== rest[i]);
}
// What the real lights are on, if opening another show would make them go dark (clearOldLights); else ''.
async function goesDark() {
  if (IS_WEB || !lightsOn()) return '';
  return (await liveOutputs()).name;
}
// Ask first if they would. Returns false (cancelled), 'asked', or true when there was nothing to ask.
async function askGoDark(before) {
  if (before === 'asked') return before;
  const output = await goesDark();
  return !output || ((await window.msp.confirmRealLights({ dark: true, playing: S.runs.size > 0, output })) && 'asked');
}
// The demo and a new show have no DMX setup of their own, so what is connected now would carry on and get
// their lighting. Ask first. Returns false (cancelled), or the DMX setup to keep: null when nothing is connected.
async function askRealLights(demo) {
  if (IS_WEB) return null;
  const { list, live, name: output } = await liveOutputs();
  if (!live.length) return null;
  return (await window.msp.confirmRealLights({ demo, output })) && list.map((x) => ({ ...NEW_OUTPUT, ...x.config }));
}
// The show keeps that DMX setup, so the status at the top is true and Disconnect works.
const withOutputs = (show, keep) => (keep ? { ...show, settings: { ...show.settings, output: keep[0], moreOutputs: keep.slice(1) } } : show);
async function startNewShow() {
  const keep = await askRealLights(false);
  if (keep === false || !(await confirmDiscard())) return false;
  loadShowData(withOutputs(newShow(), keep), null);
  return true;
}
// The demo show that comes with StageQ. It opens untitled, so Save asks where to keep your own copy.
async function openDemoShow() {
  if (!window.msp.openDemo) return false;
  const keep = await askRealLights(true);
  if (keep === false || !(await confirmDiscard())) return false;
  let r;
  try { r = await window.msp.openDemo(); } catch (e) {
    toast(`Could not open the demo show: ${String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')}`, 'error');
    return false;
  }
  loadShowData(withOutputs({ ...r.data, name: r.data.name || 'Demo Show' }, keep), null);
  toast('Demo show opened. Press GO (Space) to run each cue. Save to keep your own copy.');
  return true;
}
// Help → Test StageQ: the diagnostic show, on its own on-screen lights or made for the lights in the open show.
const lightCount = (n) => `${n} light${n === 1 ? '' : 's'}`;
async function openTestDialog() {
  if (IS_WEB) return;
  if (!$('#help').classList.contains('hidden')) closeHelp();
  const { can, testable } = await import('./diagnostic/lights.js');
  const mine = S.show.fixtures.filter((f) => testable(f) && can.brightness(f)).length, out = S.show.fixtures.length - mine;
  $('#test-mine').textContent = mine ? `Makes the tests for the ${lightCount(mine)} in the open show, at their own addresses, and sends them to your DMX output. Moving heads will move. Fog machines, fans and lasers are left out${out ? ` (${out} here)` : ''}.`
    : 'Open the show with your lights first, or patch them, then come back here.';
  const pick = (v) => $(`#test-dlg input[value="${v}"]`);
  pick('mine').disabled = !mine;
  pick('screen').checked = true;
  $('#test-dlg').classList.remove('hidden');
  $('#test-open').focus();
}
function closeTestDialog() { $('#test-dlg').classList.add('hidden'); }
async function openDiagnostic(rig) {
  if ((rig === 'mine' && !(await askGoDark())) || !(await confirmDiscard())) return false;
  try {
    const [{ buildDiagnostic, buildUniverses }, { MAIN_RIG, STAGE, TWO_UNIVERSES }, tones] = await Promise.all([import('./diagnostic/show.js'), import('./diagnostic/rig.js'), window.msp.diagnosticAudio()]);
    const mine = structuredClone({ fixtures: S.show.fixtures, stage: S.show.stage, settings: S.show.settings });
    const { output, moreOutputs, audio: sound } = mine.settings;
    const show = rig === 'universes' ? buildUniverses({ fixtures: TWO_UNIVERSES, stage: STAGE })
      : rig === 'mine' ? buildDiagnostic({ ...mine, settings: { output, moreOutputs } })
        : buildDiagnostic({ fixtures: MAIN_RIG, stage: STAGE });
    show.settings.audio = { ...sound };
    for (const c of show.cues) if (c.file) c.file = tones[basename(c.file)];
    delete show.audioFolder; // the tones stay in the app; the first Save asks what to do with them, as usual
    if (rig !== 'mine') await window.msp.dmxDisconnect(); // the test lights share addresses with real ones
    loadShowData(show, null);
  } catch (e) {
    toast(`Could not open the test show: ${String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')}`, 'error');
    return false;
  }
  showTab('show');
  toast('Test show opened. Read the note at the top, then press GO (Space).');
  return true;
}
function wireTestDialog() {
  $('#test-close').addEventListener('click', closeTestDialog);
  $('#test-dlg').addEventListener('click', (e) => { if (e.target.id === 'test-dlg') closeTestDialog(); });
  $('#test-byhand').addEventListener('click', () => { closeTestDialog(); openHelp('test'); });
  $('#test-open').addEventListener('click', () => { const rig = $('#test-dlg input:checked').value; closeTestDialog(); openDiagnostic(rig); });
}
async function restoreBackup() {
  const dark = await askGoDark();
  if (!dark || !(await confirmDiscard())) return false;
  const r = await window.msp.openBackup();
  if (!r || !(await askGoDark(dark))) return false;
  loadShowData(r.data, null); S.dirty = true; updateTitle(); toast('Backup opened as an untitled show. Use Save As to keep it.');
  return true;
}
function wireStartScreen() {
  if (IS_WEB || !window.msp.recentShows) return;
  startScreen = new StartScreen({
    root: $('#start'),
    api: window.msp,
    version: window.msp.version,
    prefs: { get: () => prefs.startScreen !== false, set: (on) => { prefs.startScreen = on; savePrefs(); const c = $('#pref-startScreen'); if (c) c.checked = on; } },
    actions: {
      newShow: startNewShow,
      openShow: openShowDialog,
      newFromTemplate: () => loadLightingTemplate(true),
      openDemo: openDemoShow,
      restoreBackup,
      openPath: (p) => openShowPath(p),
      reveal: (p) => window.msp.reveal(p),
      menu: (x, y, items) => openMenu(x, y, items),
    },
  });
  if (window.msp.onOpenRecent) window.msp.onOpenRecent(openRecentFromMenu);
}

async function saveShow(saveAs) {
  if (S.sandbox) { toast('You are in the sandbox. Choose Keep changes or Throw away first, then save.', 'error'); return false; }
  if (!(await settleLook())) return false;
  const firstSave = saveAs || !S.filePath;
  if (firstSave && !IS_WEB) {
    const n = new Set(cues().filter((c) => c.type === 'audio' && c.file).map((c) => c.file)).size;
    toast(n ? `Name the show. StageQ makes a folder for it, then asks whether to copy or move its ${n} audio file${n > 1 ? 's' : ''} in.` : 'Name the show. StageQ makes a folder for it and its audio.');
  }
  let r;
  try { r = await window.msp.saveShow(S.filePath, S.show, saveAs); } catch (e) {
    toast(`Could not save: ${String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')}`, 'error');
    return false;
  }
  if (!r) return false;
  if (r.audioFolder !== undefined) S.show.audioFolder = r.audioFolder;
  applyAudioMoves(r.audio ? r.audio.map : {});
  S.filePath = r.path; S.dirty = false;
  delete S.show.name; // the demo's name was only the suggested file name
  updateTitle();
  writeAutosave();
  backupNow('save');
  renderAll();
  const a = r.audio;
  const where = firstSave && r.audioFolder !== undefined ? ` in the folder "${basename(dirname(r.path))}"` : '';
  if (a && a.missing.length) toast(`Saved ${basename(r.path)}${where}, but ${a.missing.length} audio file${a.missing.length > 1 ? 's were' : ' was'} missing and not copied`, 'error');
  else if (a && a.copied) toast(`Saved ${basename(r.path)}${where} with ${a.copied} audio file${a.copied > 1 ? 's' : ''} ${a.moved ? 'moved' : 'copied'} into its Audio folder`);
  else toast(`Saved ${basename(r.path)}${where}`);
  return true;
}

// After audio was copied into the show folder: point cues at the copies, and keep what is
// already loaded (decoded audio, waveforms) under the new paths so nothing has to reload.
function applyAudioMoves(map) {
  const moves = Object.entries(map || {});
  const fix = (show) => { for (const c of show.cues || []) if (c.type === 'audio' && map[c.file]) c.file = map[c.file]; };
  fix(S.show);
  // Undo must not take the show out of its folder or back to files that were moved away.
  const fixSnap = (j) => { try { const o = JSON.parse(j); fix(o); o.audioFolder = S.show.audioFolder; return JSON.stringify(o); } catch { return j; } };
  S.undo = S.undo.map(fixSnap); S.redo = S.redo.map(fixSnap);
  for (const [from, to] of moves) {
    const entry = audio.buffers.get(from);
    if (entry) audio.buffers.set(to, entry);
    const peaks = audio.peaks.get(from) || entry?.peaks;
    if (peaks) { audio.peaks.set(to, peaks); if (window.msp.savePeaks) window.msp.savePeaks(to, peaks).catch(() => {}); }
  }
}

// ---------------------------------------------------------------- lighting templates

async function saveLightingTemplate() {
  if (!window.msp.saveRig) return;
  if (!S.show.fixtures.length) { toast('Patch some fixtures first: a lighting template saves your rig and looks', 'error'); return; }
  if (!(await settleLook())) return;
  const name = S.filePath ? `${stripExt(basename(S.filePath))} lighting` : 'Lighting';
  const tpl = makeTemplate(S.show, { name, appVersion: window.msp.version });
  let r;
  try { r = await window.msp.saveRig(tpl, name); } catch (e) { toast(`Could not save the template: ${e.message || e}`, 'error'); return; }
  if (!r) return;
  toast(`Saved lighting template ${basename(r.path)} (${describeTemplate({ fixtures: tpl.fixtures.length, scenes: tpl.scenes.length, chases: tpl.chases.length, effects: tpl.effects.length, buttons: (tpl.live.buttons || []).length })})`);
}

// The stage of a show or template as the views want it.
const cleanStage = (stage) => ({
  ...DEFAULT_STAGE, ...(stage || {}),
  trusses: Array.isArray(stage?.trusses) ? stage.trusses : [], labels: Array.isArray(stage?.labels) ? stage.labels : [],
  ...(stage?.set ? { set: tidySet(stage.set) } : {}),
  // The picture is always stored in the file itself, never an address to fetch it from.
  backdrop: /^data:image\//.test(stage?.backdrop) ? stage.backdrop : '',
  // A damaged colour would stop the stage views from drawing.
  ...Object.fromEntries(['background', 'wall', 'floorTone'].map((k) => [k, colour(stage?.[k]) || DEFAULT_STAGE[k]])),
});

// A whole StageM plot: the gear and room, and where the lights are. Unlike a template it keeps
// the show's own lights (see stage-plot.js), so cues, looks and automation go on working.
async function openPlot(data, name, intoNewShow, sent, keep = null) {
  const title = String(data.plot.name || name).slice(0, 80), bar = plotProgress(title, 5);
  try {
    await bar.step('Reading the plot');
    const plan = applyPlot(intoNewShow ? newShow() : S.show, data);
    if (!plan.show.stage.set) { toast('This StageM plot is damaged (no stage in it).', 'error'); return false; }
    if (!intoNewShow && (hasLighting(S.show) || S.show.stage.set)) {
      const spread = plan.counts.added ? S.show.effects.filter((e) => !(e.fixtures || []).length).length : 0; // effects with no lights picked run on all of them
      const detail = [`It brings ${describePlot(plan.show, plan.counts)}.`, '', ...describeLights(plan.counts), "Trusses and stage size change to the plot's.",
        ...(spread ? [`${spread} effect${spread === 1 ? ' runs' : 's run'} on all lights, so ${spread === 1 ? 'it' : 'they'} will spread over the new ones too and look different. To prevent that, choose the lights for ${spread === 1 ? 'it' : 'them'} on the Scenes & FX page first.`] : []), '', 'Cues, songs, scenes, chases, effects, automation and the Live page stay as they are. You can undo this with Undo (Cmd/Ctrl+Z).'].join('\n');
      if (!(await window.msp.confirmRigReplace(title, detail))) return false;
    }
    await bar.step("Looking up the lights' models");
    const lib = await loadFixtureLib();
    const models = await pickModels(title, intoNewShow ? newShow() : S.show, data, lib);
    if (!models) return false;
    await bar.step('Placing the lights');
    const trial = applyPlot(intoNewShow ? newShow() : S.show, data, models), moves = await pickMoves(overlapMoves(trial.show, trial.added, data));
    if (!moves) return false;
    if (intoNewShow) loadShowData(withOutputs(newShow(), keep), null);
    const was = JSON.stringify(S.show.stage.set ? S.show.stage.size : 0);
    const { show, counts, added, given } = applyPlot(S.show, data, models), to = new Map(moves.map((m) => [m.id, m.to]));
    for (const f of show.fixtures) if (to.has(String(f.id))) [f.universe, f.address] = to.get(String(f.id));
    if (JSON.stringify(show.stage.size) !== was) for (const d of [stageDual, miniDual, fxDual, liveDual]) if (d) d.refit(); // another stage: look at all of it
    mutate(() => {
      S.show = { ...show, stage: cleanStage(show.stage) };
      stageSelected = null; // what's on from the Live page stays on: its lights and looks are still here
    }, { noUndo: intoNewShow });
    if (intoNewShow) { S.undo = []; S.redo = []; }
    await bar.step(stageDual.mode === '3d' ? 'Building the stage in 3D' : 'Drawing the stage');
    $('#tabs button[data-tab="stage"]').click();
    stageDual.draw(S.show.fixtures, S.lastFrame, S.show.stage);
    await bar.step('Checking what came in');
    const brief = briefing(S.show, data, lib, { sent, moves, byAddress: counts.byAddress, added, given });
    await bar.done();
    showBriefing(title, counts, brief);
    return true;
  } finally { bar.close(); }
}

// New lights that run into another light's channels, often because the mode picked is longer than the plot allowed.
// Returns the moves to make (none, if the person keeps the plot's addresses), or null to stop opening.
async function pickMoves(moves) {
  if (!moves.length) return [];
  const one = moves.length === 1, dlg = document.createElement('dialog');
  const place = ([u, a]) => `Universe ${u}, address ${a}`;
  dlg.id = 'plot-moves';
  dlg.className = 'plot-dlg';
  dlg.setAttribute('aria-labelledby', 'plot-moves-title');
  dlg.innerHTML = `<form method="dialog">
    <h3 id="plot-moves-title">${one ? 'A new light runs' : `${moves.length} new lights run`} into other DMX channels</h3>
    <p class="muted small">StageQ can move ${one ? 'it to a free address' : 'them to free addresses'}. Then set the new ${one ? 'address on the real light' : 'addresses on the real lights'}, and in StageM. Lights that were already in your show don't change.</p>
    <div class="model-rows"><table class="patch"><thead><tr><th>New light</th><th>Channels</th><th>On the plot</th><th>Free address</th></tr></thead><tbody>${moves.slice(0, 500).map((m) => `<tr><td>${esc(m.name)}</td><td>${m.channels}</td><td>${place(m.from)}</td><td><b>${place(m.to)}</b></td></tr>`).join('')}</tbody></table>
      ${moves.length > 500 ? `<p class="muted small">${moves.length - 500} more are not listed.</p>` : ''}</div>
    <div class="row-end"><button type="submit" value="">Cancel</button> <button type="submit" value="keep">Keep the plot's</button> <button type="submit" value="move" class="primary">Move to free addresses</button></div>
  </form>`;
  document.body.append(dlg);
  dlg.showModal();
  const pick = await new Promise((done) => dlg.addEventListener('close', () => done(dlg.returnValue), { once: true }));
  dlg.remove();
  return pick === 'move' ? moves : pick === 'keep' ? [] : null;
}

// The bar shown while a plot opens. It moves when a step has really finished, so a small plot goes by in a moment.
function plotProgress(title, steps) {
  const dlg = document.createElement('dialog');
  dlg.id = 'plot-progress';
  dlg.className = 'plot-dlg';
  dlg.setAttribute('aria-labelledby', 'plot-progress-title');
  dlg.innerHTML = `<form><h3 id="plot-progress-title">Opening ${esc(title)}</h3><progress max="${steps}" value="0" aria-labelledby="plot-progress-title"></progress><p class="small" role="status"></p></form>`;
  dlg.addEventListener('cancel', (e) => e.preventDefault()); // each step is short, and stopping halfway would leave half a plot
  document.body.append(dlg);
  dlg.showModal();
  let n = -1;
  // Let the window draw before the next step keeps it busy (a hidden window never draws, so don't wait for long).
  const painted = () => new Promise((go) => { const t = setTimeout(go, 100); requestAnimationFrame(() => setTimeout(() => { clearTimeout(t); go(); })); });
  const show = (text) => { n++; $('progress', dlg).value = n; $('[role="status"]', dlg).textContent = text; return painted(); };
  return { step: (what) => show(`Step ${n + 2} of ${steps}: ${what}…`), done: () => show('Done'), close: () => dlg.remove() };
}

// Models typed in StageM: which real fixture each is. Returns plot light id -> what to set, or null to stop opening.
const MODEL_ROWS = 40;
async function pickModels(title, show, data, lib) {
  if (!data.plot.models) return new Map();
  const all = modelsToPick(show, data, lib), rows = all.slice(0, MODEL_ROWS);
  if (!rows.length) return new Map();
  const byKey = new Map(lib.map((f) => [f.k, f]));
  const option = (f, g) => `<option value="${esc(f.k)}" ${g.f === f ? 'selected' : ''}>${esc(f.m)} ${esc(f.n)}</option>`;
  const every = [...lib].sort((a, b) => `${a.m} ${a.n}`.localeCompare(`${b.m} ${b.n}`));
  const dlg = document.createElement('dialog');
  dlg.id = 'model-pick';
  dlg.className = 'plot-dlg';
  dlg.setAttribute('aria-labelledby', 'model-pick-title');
  dlg.innerHTML = `<form method="dialog">
    <h3 id="model-pick-title">Which lights are these?</h3>
    <p class="muted small">${esc(title)} names these lights' models. Check each model, and pick the mode set on the light itself. The wrong one sends the wrong DMX. Lights you leave out get plain numbered channels, and Blackout and Panic can leave them on.</p>
    <div class="model-rows">${rows.map((g, i) => `<fieldset data-row="${i}">
      <legend>${esc(g.text)}</legend>
      <p class="muted small">${g.ids.length} light${g.ids.length === 1 ? '' : 's'} with ${g.channels} channel${g.channels === 1 ? '' : 's'}: ${esc(g.names.slice(0, 4).join(', '))}${g.names.length > 4 ? '…' : ''}${g.ids.length > 1 ? `<br><b>Your choice applies to all ${g.ids.length}.</b> If they need different modes, give them different DMX channel counts in StageM.` : ''}</p>
      <label>Model <select data-pick="model" ${i ? '' : 'autofocus'}><option value="">Leave as plain channels</option>
        ${g.found.length ? `<optgroup label="Closest">${g.found.map((x) => option(x.f, g)).join('')}</optgroup>` : ''}
        <optgroup label="All fixtures" data-all></optgroup></select></label>
      <label>Mode <select data-pick="mode"></select></label>
      <p class="small model-note" role="status"></p>
    </fieldset>`).join('')}</div>
    ${all.length > rows.length ? `<p class="muted small">${all.length - rows.length} more kinds of light get plain channels.</p>` : ''}
    <div class="row-end"><button type="button" id="model-cancel">Cancel</button> <button type="submit" value="ok" class="primary">Open plot</button></div>
  </form>`;
  const note = (el, g) => {
    const f = byKey.get($('[data-pick="model"]', el).value), mode = $('[data-pick="mode"]', el).value, n = f && mode !== '' ? f.modes[mode].c.length : 0;
    $('.model-note', el).classList.toggle('differs', n > 0 && n !== g.channels);
    $('.model-note', el).textContent = !f ? (g.found.length ? 'The closest matches are at the top of the list.' : 'Not found in the fixture library. Pick it from the list, or leave it.')
      : mode === '' ? 'Pick the mode, or these lights get plain channels.'
        : n > g.channels ? `This mode uses ${n} channels and the plot allows ${g.channels}. If that makes lights overlap, StageQ offers free addresses next.`
          : n < g.channels ? `This mode uses ${n} channels and the plot has ${g.channels}.` : '';
  };
  const modes = (el, g, chosen) => {
    const f = byKey.get($('[data-pick="model"]', el).value), sel = $('[data-pick="mode"]', el);
    sel.disabled = !f;
    sel.innerHTML = f ? `<option value="">Choose the mode…</option>${f.modes.map((m, i) => `<option value="${i}" ${i === chosen ? 'selected' : ''}>${esc(m.n || m.s)} (${m.c.length}ch)</option>`).join('')}` : '<option value="">No model picked</option>';
    note(el, g);
  };
  for (const el of $$('[data-row]', dlg)) {
    const g = rows[el.dataset.row], model = $('[data-pick="model"]', el);
    modes(el, g, g.mode);
    // The whole library goes in when the list is first used: hundreds of names in every row is slow to build.
    const fill = () => { const box = $('[data-all]', el); if (!box.children.length) box.innerHTML = every.map((f) => option(f, {})).join(''); };
    model.addEventListener('pointerdown', fill); model.addEventListener('focus', fill);
    model.addEventListener('change', () => modes(el, g, suggestMode(byKey.get(model.value), g.channels)));
    $('[data-pick="mode"]', el).addEventListener('change', () => note(el, g));
  }
  document.body.append(dlg);
  $('#model-cancel', dlg).onclick = () => dlg.close('');
  dlg.showModal();
  const ok = await new Promise((done) => dlg.addEventListener('close', () => done(dlg.returnValue === 'ok'), { once: true }));
  const out = new Map();
  if (ok) for (const el of $$('[data-row]', dlg)) {
    const f = byKey.get($('[data-pick="model"]', el).value), mode = $('[data-pick="mode"]', el).value;
    if (f && mode !== '') for (const id of rows[el.dataset.row].ids) out.set(id, libraryLight(f, f.modes[mode]));
  }
  dlg.remove();
  return ok ? out : null;
}
// After a plot is opened: what came in, what to check before running lights from it, and what didn't come in.
function showBriefing(title, counts, b) {
  const dlg = document.createElement('dialog');
  dlg.id = 'plot-brief';
  dlg.className = 'plot-dlg';
  dlg.setAttribute('aria-labelledby', 'plot-brief-title');
  // "Universe 1, address 1, 15, 29; universe 2, address 1"
  const where = (at) => { const first = at.slice(0, 6), by = [...new Set(first.map(([u]) => u))]; return `${by.map((u, i) => `${i ? 'u' : 'U'}niverse ${u}, address ${first.filter((x) => x[0] === u).map((x) => x[1]).join(', ')}`).join('; ')}${at.length > 6 ? '…' : ''}`; };
  const part = (cls, mark, head, rows) => (rows.length ? `<section class="brief ${cls}"><h4><span aria-hidden="true">${mark}</span> ${head}</h4><ul>${rows.slice(0, 40).join('')}</ul></section>` : '');
  const item = (c) => `<li><b>${esc(c.title)}</b> ${esc(c.text)}</li>`;
  dlg.innerHTML = `<form method="dialog">
    <h3 id="plot-brief-title">Opened ${esc(title)}</h3>
    <div class="model-rows">
      ${part('bad', '✗', "Didn't come in right", b.bad.map(item))}
      ${part('check', '!', 'Check these', b.check.map(item))}
      ${part('ok', '✓', 'Came in correctly', [...b.ok, ...describeLights(counts)].map((x) => `<li>${esc(x)}</li>`))}
      ${b.stays ? `<p class="muted small">${esc(b.stays)}</p>` : ''}
      ${b.lights.length ? `<table class="patch"><thead><tr><th>Lights on the plot</th><th>Model</th><th>Channels</th><th>DMX start</th></tr></thead><tbody>${b.lights.slice(0, 60).map((g) => `<tr><td>${g.n} × ${esc(g.names.slice(0, 3).join(', '))}${g.names.length > 3 ? '…' : ''}</td><td>${esc(g.type)}</td><td>${g.channels}</td><td>${esc(where(g.at))}</td></tr>`).join('')}</tbody></table>` : ''}
    </div>
    <div class="row-end">${b.lights.length ? '<button type="submit" value="patch">Go to Patch</button>' : ''} <button type="submit" value="ok" class="primary" autofocus>Done</button></div>
  </form>`;
  document.body.append(dlg);
  dlg.addEventListener('close', () => { dlg.remove(); if (dlg.returnValue === 'patch') $('#tabs button[data-tab="patch"]').click(); }, { once: true });
  dlg.showModal();
}
// The only mode with this many channels, or none.
const suggestMode = (f, n) => { const fits = (f?.modes || []).map((m, i) => (m.c.length === n ? i : -1)).filter((i) => i >= 0); return fits.length === 1 ? fits[0] : -1; };

// Loading a template into the open show: choose which of its parts to bring in. Returns { lights: true, ... }, or null to stop.
async function pickTemplateParts(name, tpl) {
  const show = S.show, list = templateParts(show, tpl), dlg = document.createElement('dialog');
  if (!list.length) { toast('This lighting template is empty.', 'error'); return null; }
  dlg.id = 'tpl-parts';
  dlg.className = 'plot-dlg';
  dlg.setAttribute('aria-labelledby', 'tpl-parts-title');
  dlg.innerHTML = `<form method="dialog">
    <h3 id="tpl-parts-title">Load ${esc(name)} into this show</h3>
    <p class="muted small">Tick what to bring in. Anything you leave out stays as it is. Cues, songs and MIDI pads never change.</p>
    <div class="model-rows">${list.map((p) => `<label class="tpl-part"><input type="checkbox" data-part="${p.id}" ${p.on ? 'checked' : ''} aria-describedby="tpl-${p.id}" /> <span><b>${esc(p.title)}</b><span class="muted small" id="tpl-${p.id}">${esc(p.text)}</span></span></label>`).join('')}
      <div id="tpl-notes" role="status"></div></div>
    <p class="muted small">One Undo takes it all back.</p>
    <div class="row-end"><button type="submit" value="">Cancel</button> <button type="submit" value="load" class="primary" id="tpl-go">Load</button></div>
  </form>`;
  const picked = () => Object.fromEntries($$('[data-part]', dlg).filter((x) => x.checked).map((x) => [x.dataset.part, true]));
  const says = () => {
    const parts = picked(), notes = templateNotes(show, tpl, parts);
    $('#tpl-notes', dlg).innerHTML = notes.length ? `<b>Check these</b><ul>${notes.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
    $('#tpl-go', dlg).disabled = !Object.keys(parts).length;
  };
  dlg.addEventListener('change', says);
  says();
  document.body.append(dlg);
  dlg.showModal();
  await new Promise((done) => dlg.addEventListener('close', done, { once: true }));
  const parts = picked();
  dlg.remove();
  if (dlg.returnValue !== 'load') return null;
  if (S.performing) { lockedToast(); return null; }
  if (S.show !== show) { toast('The show changed, so nothing was loaded. Load the template again.', 'error'); return null; } // Undo, or another show
  return parts;
}

async function loadLightingTemplate(...how) {
  const was = S.show;
  try { return await readLightingFile(...how); } catch (e) { // a damaged file nothing above it noticed
    if (window.msp.log) window.msp.log('error', 'show', `lighting file: ${String(e?.stack || e).slice(0, 2000)}`);
    toast(S.show === was ? "This file is damaged and couldn't be opened. Your show hasn't changed." : 'This file is damaged and only partly opened. Press Undo, or open your show again.', 'error');
    return false;
  }
}
async function readLightingFile(intoNewShow = false, plotWanted = false) {
  if (!window.msp.openRig) return;
  if (S.sandbox) { toast('You are in the sandbox. Choose Keep changes or Throw away first.', 'error'); return; }
  if (!(await settleLook())) return false;
  const keep = intoNewShow ? await askRealLights(false) : null;
  if (keep === false || (intoNewShow && !(await confirmDiscard()))) return false;
  const r = await window.msp.openRig(plotWanted);
  if (!r) return false;
  const sent = contentsOf(r.data);
  const bad = r.error || checkTemplate(r.data);
  if (bad) { toast(bad, 'error'); return false; }
  r.data = tidyShow(r.data);
  const name = stripExt(basename(r.path));
  if (isPlot(r.data)) return openPlot(r.data, name, intoNewShow, sent, keep);
  const parts = intoNewShow ? null : await pickTemplateParts(name, r.data), all = !parts;
  if (!intoNewShow && !parts) return false;
  if (intoNewShow) loadShowData(withOutputs(newShow(), keep), null);
  const { show, counts } = applyTemplate(S.show, r.data, parts);
  let held;
  mutate(() => {
    const base = newShow();
    S.show = { ...show, live: { ...base.live, ...show.live }, stage: cleanStage(show.stage), settings: { ...show.settings, moreOutputs: moreOutputsFrom(show.settings) } };
    layoutButtons(S.show.live.buttons, Number(S.show.live.columns) || 6);
    if (all || parts.lights) S.selectedFixtures.clear();
    if (!S.show.scenes.some((x) => x.id === S.selectedSceneId)) S.selectedSceneId = S.show.scenes[0]?.id || null;
    if (!S.show.chases.some((x) => x.id === S.selectedChaseId)) S.selectedChaseId = S.show.chases[0]?.id || null;
    if (!S.show.effects.some((x) => x.id === S.selectedEffectId)) S.selectedEffectId = S.show.effects[0]?.id || null;
    if (all || parts.live) S.selectedButtonId = null;
    held = all || parts.lights ? clearOldLights({ playing: true }) : { layers: new Map(S.layers), stay: true }; // other lights: the look that is on isn't theirs
  }, { noUndo: intoNewShow });
  if (intoNewShow) { S.undo = []; S.redo = []; } else { rigSwaps.set(++rigSwapSeq, held); markSwap(S.undo, rigSwapSeq); }
  if (hasOutput(r.data) && (all || parts.output) && prefs.autoConnect) connectOutput();
  toast(`Loaded ${all ? `lighting template ${name}: ${describeTemplate(counts)}` : `from lighting template ${name}: ${describeLoaded(counts, parts)}`}`);
  return true;
}

async function confirmDiscard() {
  if (!(await settleLook())) return false;
  if (!S.dirty) return true;
  const r = await window.msp.confirmDiscard();
  if (r === 'save') return saveShow(false);
  return r === 'discard';
}

async function onMenu(cmd) {
  if (S.performing && PERFORM_BLOCKED_MENU.has(cmd)) { lockedToast(); return; }
  if ($('#look-ask') && ['save', 'save-as', 'save-rig', 'request-close', 'settings', 'shortcuts'].includes(cmd)) { toast('Choose what to do with your unsaved changes first.'); return; }
  if ($('.plot-dlg') && ['new', 'open', 'open-demo', 'load-rig', 'open-plot', 'new-from-rig', 'restore-backup', 'test-stageq'].includes(cmd)) { toast($('#look-ask') ? 'Choose what to do with your unsaved changes first.' : $('#tpl-parts') ? 'Finish loading the lighting template first.' : $('#copy-looks') ? 'Finish copying looks first.' : $('#profile-dlg') ? 'Finish the light profile first.' : 'Finish opening the plot first.'); return; }
  if (cmd === 'new') startNewShow();
  else if (cmd === 'open') openShowDialog();
  else if (cmd === 'start-screen') { if (startScreen) startScreen.show(); }
  else if (cmd === 'open-demo') openDemoShow();
  else if (cmd === 'save') saveShow(false);
  else if (cmd === 'save-as') saveShow(true);
  else if (cmd === 'save-rig') saveLightingTemplate();
  else if (cmd === 'load-rig') loadLightingTemplate(false);
  else if (cmd === 'open-plot') loadLightingTemplate(false, true);
  else if (cmd === 'new-from-rig') loadLightingTemplate(true);
  else if (cmd === 'add-audio') addAudioFiles(await window.msp.openAudioDialog());
  else if (cmd === 'panic') panic();
  else if (cmd === 'blackout') setBlackout(!S.blackout);
  else if (cmd === 'house') setHouse(!S.house);
  else if (cmd === 'restore-backup') restoreBackup();
  else if (cmd === 'check-updates') checkForUpdates(true);
  else if (cmd === 'support') openHelp('support');
  else if (cmd === 'test-stageq') openTestDialog();
  else if (cmd === 'report-bug') openBugReport();
  else if (cmd === 'request-close') {
    if (S.runs.size && prefs.confirmQuit && !confirm('Audio is still playing. Quit MSP StageQ anyway?')) return;
    if (await confirmDiscard()) {
      // Closing without saving: don't offer those changes back as a "recovery" next time.
      if (S.dirty || autosavedLook) { try { localStorage.setItem('msp-autosave', JSON.stringify({ show: null, filePath: S.filePath, dirty: false, time: Date.now() })); } catch { /* */ } }
      window.msp.forceClose();
    }
  }
  else if (cmd === 'settings') showTab('settings');
  else if (cmd === 'help') openHelp();
  else if (cmd === 'shortcuts') { showTab('settings'); setTimeout(() => $('#set-keys') && $('#set-keys').scrollIntoView(), 50); }
}

// ---------------------------------------------------------------- events

function isTyping(e) {
  const t = e.target;
  return t && (t.tagName === 'INPUT' && !['checkbox', 'range', 'color', 'button'].includes(t.type) || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');
}

let capturing = null; // { action } while recording a new shortcut

function runAction(id, e) {
  const c = selectedCue();
  const showTabActive = $('#tab-show').classList.contains('active');
  if (S.performing && !PERFORM_ACTIONS.has(id)) { lockedToast(); return true; }
  switch (id) {
    case 'go': if (document.activeElement) document.activeElement.blur(); go(); return true;
    case 'panic': if (document.activeElement) document.activeElement.blur(); panic(); return true;
    case 'pause': togglePauseAll(); return true;
    case 'stopAll': stopAll(S.show.settings.stopFade); return true;
    case 'stopCue': stopOneCue(); return true;
    case 'pauseCue': pauseOneCue(); return true;
    case 'duplicateCue': if (c && showTabActive) { duplicateCue(c); return true; } return false;
    case 'endLoop': endLoopShortcut(); return true;
    case 'blackout': setBlackout(!S.blackout); return true;
    case 'undo': undo(); return true;
    case 'redo': redo(); return true;
    case 'tabShow': showTab('show'); return true;
    case 'tabLive': showTab('live'); return true;
    case 'tapTempo': tap(); return true;
    case 'house': setHouse(!S.house); return true;
    case 'toggleInfo':
      if (prefs.inspectorPos !== 'swap') return false;
      setTlView(tlView === 'info' ? 'wave' : 'info'); return true;
    case 'sandbox': S.sandbox ? leaveSandbox(true) : enterSandbox(); return true;
    case 'releaseLive': releaseAllLive(); return true;
    case 'backToShow': backToShow(); return true;
    case 'tabScenes': showTab('scenes'); return true;
    case 'tabStage': showTab('stage'); return true;
    case 'tabPatch': showTab('patch'); return true;
    case 'tabSettings': showTab('settings'); return true;
    case 'help': openHelp(); return true;
    case 'moveCueUp': moveSelectedCue(-1); return true;
    case 'moveCueDown': moveSelectedCue(1); return true;
    case 'record': S.record = !S.record; toast(S.record ? 'Record armed: press 1-9 to drop looks at the playhead' : 'Record off'); return true;
  }
  if (!showTabActive) return false;
  switch (id) {
    case 'standbyUp': case 'standbyDown': {
      const i = cueIndex(S.selectedCueId) + (id === 'standbyUp' ? -1 : 1);
      if (cues()[i]) { S.selectedCueId = cues()[i].id; S.standbyEnd = false; S.selectedEventId = null; S.focus = 'cues'; renderAll({ hold: true }); }
      return true;
    }
    case 'nudgeLeft': case 'nudgeRight': case 'nudgeLeftBig': case 'nudgeRightBig': {
      const ev = c && S.selectedEventId && (c.events || []).find((x) => x.id === S.selectedEventId);
      if (!ev) return false;
      const d = (id.includes('Left') ? -1 : 1) * (id.endsWith('Big') ? 1 : 0.1);
      mutate(() => { ev.time = Math.max(0, Math.round((ev.time + d) * 100) / 100); }, { render: false });
      renderTimelinePanel();
      return true;
    }
    case 'deleteItem':
      if (S.focus === 'timeline' && timeline.selPoint >= 0) deletePoint(timeline.selPoint);
      else if (S.focus === 'timeline' && S.selectedEventId) deleteEvent(S.selectedEventId);
      else deleteSelectedCue();
      return true;
    case 'addLook':
      if (hasTimeline(c)) addEventAt(currentTimeForCue(c));
      return true;
  }
  return false;
}

function liveButtonForKey(e) {
  const combo = comboFromEvent(e);
  if (!combo) return null;
  const b = liveButtons().find((x) => x.key === combo);
  if (!b) return null;
  // On the Live page a button key beats the normal shortcut; elsewhere only unbound keys fire buttons.
  if ($('#tab-live').classList.contains('active') || !findAction(keymap, combo)) return b;
  return null;
}

function onKeyUp(e) {
  if (startScreen && startScreen.isOpen()) return;
  if (capturing || liveCapture || isTyping(e)) return;
  const b = liveButtonForKey(e);
  if (b) { e.preventDefault(); unpressLive(b.id); }
}

function onKey(e) {
  if (capturing) { captureKey(e); return; }
  if (!$('#ctxmenu').classList.contains('hidden')) { if (e.key === 'Escape') { e.preventDefault(); closeMenu(); return; } closeMenu(); }
  if (liveCapture) { captureLiveKey(e); return; }
  // Report a Bug is open: typing goes to it (Esc closes it; press Esc again to panic).
  if (!$('#bug-dlg').classList.contains('hidden')) { if (e.key === 'Escape') { e.preventDefault(); closeBugReport(); } return; }
  if (!$('#test-dlg').classList.contains('hidden')) { if (e.key === 'Escape') { e.preventDefault(); closeTestDialog(); } return; }
  if ($('.plot-dlg')) { // a plot's lights are being picked or listed: typing goes there, and Esc closes it (press Esc again to panic)
    const asking = $$('.plot-dlg').some((d) => d.id !== 'plot-progress'), combo = comboFromEvent(e);
    if (findAction(keymap, combo) === 'panic' && !(asking && combo === 'Escape')) { e.preventDefault(); panic(); }
    return;
  }
  if (!$('#help').classList.contains('hidden') && e.key === 'Escape' && !e.repeat) { e.preventDefault(); closeHelp(); return; }
  if (startScreen && startScreen.isOpen()) { startScreen.onKey(e); return; }
  if (/^Arrow/.test(e.key) && e.target.classList && e.target.classList.contains('cw-wheel') && !e.metaKey && !e.ctrlKey && !e.altKey) return; // nudges the colour wheel
  const combo = comboFromEvent(e);
  const action = findAction(keymap, combo);
  if (isTyping(e)) {
    if (action && WORKS_WHILE_TYPING.has(action)) { e.preventDefault(); runAction(action, e); }
    else if (e.key === 'Enter') e.target.blur();
    return;
  }
  const lb = liveButtonForKey(e);
  if (lb && !S.record) {
    e.preventDefault();
    if (!e.repeat) pressLive(lb.id, 'key');
    return;
  }
  if (action) {
    if (e.repeat && ['go', 'record', 'blackout', 'house', 'pause', 'tapTempo'].includes(action)) { e.preventDefault(); return; }
    if (runAction(action, e)) { e.preventDefault(); return; }
  }
  if (S.record && /^Digit[1-9]$/.test(e.code) && !e.metaKey && !e.ctrlKey) {
    const sc = S.show.scenes[Number(e.code.slice(5)) - 1];
    const c = selectedCue();
    // Drop on the cue that's driving the lights, else the selected one.
    const target = S.lightSource.type === 'timeline' ? cueById(S.lightSource.cueId) : c;
    if (sc && hasTimeline(target)) {
      if (target.id !== S.selectedCueId) { S.selectedCueId = target.id; renderAll(); }
      addEventAt(currentTimeForCue(target), sc.id);
      toast(`${sc.name} @ ${formatTime(currentTimeForCue(target))}`);
    }
  }
}

// ---------------------------------------------------------------- shortcuts editor

function renderKeymapTable() {
  const groups = [...new Set(ACTIONS.map((a) => a.group))];
  return `<div class="keymap">${groups.map((g) => `
    <h3>${g}</h3>
    <table class="keys">${ACTIONS.filter((a) => a.group === g).map((a) => `
      <tr data-action="${a.id}"><td class="kl">${esc(a.label)}</td><td>
        ${(keymap[a.id] || []).map((k) => `<button class="kbd" data-combo="${esc(k)}" title="Click to remove">${esc(formatCombo(k, IS_MAC))}</button>`).join('')}
        <button class="kbd add" data-add="1" title="Add a shortcut">+</button>
      </td></tr>`).join('')}
    </table>`).join('')}
    <p><button id="keys-reset">Reset all shortcuts to defaults</button></p></div>`;
}

function startCapture(action, btn) {
  capturing = { action, btn };
  btn.textContent = 'Press keys…';
  btn.classList.add('capturing');
}

function captureKey(e) {
  e.preventDefault();
  const combo = comboFromEvent(e);
  if (!combo) return; // modifier only, keep waiting
  const { action } = capturing;
  capturing = null;
  if (combo === 'Escape' && action !== 'panic') { refreshKeymapSection(); return; }
  const other = findAction(keymap, combo);
  if (other && other !== action) {
    keymap[other] = keymap[other].filter((k) => k !== combo);
    toast(`${formatCombo(combo, IS_MAC)} moved from "${ACTIONS.find((a) => a.id === other).label}"`);
  }
  if (!keymap[action].includes(combo)) keymap[action].push(combo);
  saveKeymap();
  refreshKeymapSection();
}

function refreshKeymapSection() {
  const sec = $('#set-keys');
  if (!sec) return;
  const old = $('.keymap', sec);
  old.outerHTML = renderKeymapTable();
}

// ---------------------------------------------------------------- help

function openHelp(sectionId) {
  const h = $('#help');
  const sections = HELP_SECTIONS.filter((s) => !(IS_WEB && s.computerOnly));
  if (!h.dataset.built) {
    $('#help-toc').innerHTML = sections.map((s) => `<button data-help="${s.id}">${esc(s.title)}</button>`).join('')
      + `<button data-help="__keys">Keyboard shortcuts</button>`;
    h.dataset.built = '1';
  }
  const keysHtml = `<h2 id="help-__keys">Keyboard shortcuts</h2><p class="muted">Change these in Settings → Keyboard shortcuts.</p>
    <table class="keys">${ACTIONS.map((a) => `<tr><td class="kl">${esc(a.label)}</td><td>${(keymap[a.id] || []).map((k) => `<span class="kbd">${esc(formatCombo(k, IS_MAC))}</span>`).join(' ') || '<span class="muted">none</span>'}</td></tr>`).join('')}</table>`;
  $('#help-body').innerHTML = sections.map((s) => `<h2 id="help-${s.id}">${esc(s.title)}</h2>${s.html}`).join('') + keysHtml;
  h.classList.remove('hidden');
  if (sectionId) $(`#help-${sectionId}`)?.scrollIntoView();
  else $('#help-body').scrollTop = 0;
}
function closeHelp() { $('#help').classList.add('hidden'); }

function showTab(name) {
  const b = $(`#tabs button[data-tab="${name}"]`);
  if (b) b.click();
}
function openSettingsSection(id) {
  showTab('settings');
  let tries = 0;
  const go = () => { const el = $(`#set-${id}`); if (el) el.scrollIntoView(); else if (tries++ < 20) setTimeout(go, 50); };
  go();
}

function wireEvents() {
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('keyup', onKeyUp, true);
  window.msp.onMenu(onMenu);
  if (window.msp.onCopyProgress) window.msp.onCopyProgress((p) => toast(`${p.moving ? 'Moving' : 'Copying'} audio into the show folder… ${p.done + 1} of ${p.total}: ${p.name}`));

  $('#help-btn').addEventListener('click', () => openHelp());
  $('#fx-sandbox').addEventListener('click', () => (S.sandbox ? leaveSandbox(true) : enterSandbox()));
  $('#sandbox-btn').addEventListener('click', () => (S.sandbox ? leaveSandbox(true) : enterSandbox()));
  $('#sandbox-keep').addEventListener('click', () => leaveSandbox(true));
  $('#sandbox-discard').addEventListener('click', () => leaveSandbox(false));
  $('#sandbox-rig').addEventListener('change', (e) => { if (S.sandbox) { S.sandbox.toRig = e.target.checked; if (!e.target.checked) { S.sandbox.held = Uint8Array.from(S.lastFrame); S.sandbox.heldAt = sentAt(); } updateSandboxUi(); } });
  $('#help-close').addEventListener('click', closeHelp);
  // Support (donation) links: only these exact links open in the browser.
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-ext]'); if (b) { e.preventDefault(); window.msp.openExternal(b.dataset.ext); } });
  $('#help').addEventListener('click', (e) => {
    if (e.target.id === 'help') closeHelp();
    if (e.target.dataset.act === 'report-bug') { openBugReport(); return; }
    if (e.target.dataset.act === 'test-stageq') { onMenu('test-stageq'); return; }
    const id = e.target.dataset.help;
    if (id) $(`#help-${id}`)?.scrollIntoView({ behavior: 'smooth' });
  });

  $$('#tabs button[data-tab]').forEach((b) => b.addEventListener('click', () => {
    if (S.performing && !PERFORM_TABS.has(b.dataset.tab)) { lockedToast(); return; }
    if (b.dataset.tab !== 'scenes' && asksFirst(() => b.click())) return;
    $$('#tabs button').forEach((x) => x.classList.toggle('active', x === b));
    $$('.tab').forEach((t) => t.classList.toggle('active', t.id === `tab-${b.dataset.tab}`));
    if (b.dataset.tab === 'scenes') { if (!S.selectedSceneId && S.show.scenes[0]) S.selectedSceneId = S.show.scenes[0].id; renderScenes(); }
    if (b.dataset.tab === 'patch') renderPatch();
    if (b.dataset.tab === 'live') renderLive();
    if (b.dataset.tab === 'stage') renderStage();
    if (b.dataset.tab === 'settings') renderSettings();
    if (b.dataset.tab === 'show') renderAll();
  }));

  // top bar
  $('#go-btn').addEventListener('click', (e) => { e.currentTarget.blur(); go(); });
  $('#pause-btn').addEventListener('click', togglePauseAll);
  $('#stopall-btn').addEventListener('click', () => stopAll(S.show.settings.stopFade));
  $('#panic-btn').addEventListener('click', panic);
  $('#gm').addEventListener('input', (e) => { S.master = e.target.value / 100; $('#gm-val').textContent = `${e.target.value}%`; });
  $('#blackout-btn').addEventListener('click', () => setBlackout(!S.blackout));
  $('#house-btn').addEventListener('click', () => setHouse(!S.house));

  // cue list
  $('#add-audio').addEventListener('click', async () => addAudioFiles(await window.msp.openAudioDialog()));
  $('#add-light').addEventListener('click', addLightCue);
  $('#add-stop').addEventListener('click', () => addStopCue());
  $('#add-pause').addEventListener('click', () => addStopCue({ type: 'pause' }));
  $('#add-resume').addEventListener('click', () => addStopCue({ type: 'resume' }));
  $('#cue-del').addEventListener('click', deleteSelectedCue);
  $('#cue-up').addEventListener('click', () => moveSelectedCue(-1));
  $('#cue-down').addEventListener('click', () => moveSelectedCue(1));
  $('#cuelist tbody').addEventListener('mousedown', (e) => {
    const stopBtn = e.target.closest('.cstop');
    if (stopBtn) { e.stopPropagation(); e.preventDefault(); stopCue(cueById(stopBtn.dataset.stop)); return; }
    const pauseBtn = e.target.closest('.cpause');
    if (pauseBtn) { e.stopPropagation(); e.preventDefault(); togglePauseCue(cueById(pauseBtn.dataset.pause)); return; }
    const tr = e.target.closest('tr[data-id]');
    if (!tr) return;
    S.focus = 'cues';
    const wasEnd = S.standbyEnd;
    S.standbyEnd = false;
    if (S.selectedCueId !== tr.dataset.id) { S.selectedCueId = tr.dataset.id; S.selectedEventId = null; if (S.preview) setPreview(true); renderAll(); }
    else if (wasEnd) renderStandby(); // the last cue again, after the end of the list
  });
  // drag a cue up or down the list
  makeSortable($('#cuelist tbody'), 'tr[data-id]', (from, to) => {
    mutate(() => moveItem(cues(), from, to));
  }, { enabled: () => !S.performing, ignore: 'input, select, textarea, button, .cstop, .cpause, .numedit' });
  $('#cuelist-scroll').addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const tr = e.target.closest('tr[data-id]');
    if (!tr) { if (!S.performing) emptyListMenu(e); return; }
    const c = cueById(tr.dataset.id); if (!c) return;
    if (S.selectedCueId !== c.id) { S.selectedCueId = c.id; S.selectedEventId = null; S.standbyEnd = false; renderAll(); }
    cueMenu(e, c);
  });
  window.addEventListener('mousedown', (e) => { if (!e.target.closest('#ctxmenu')) closeMenu(); }, true);
  window.addEventListener('blur', closeMenu);
  window.addEventListener('resize', closeMenu);
  $('#cuelist tbody').addEventListener('dblclick', (e) => {
    if (e.target.closest('.cstop') || e.target.closest('.cpause') || e.target.closest('.numedit')) return;
    const tr = e.target.closest('tr[data-id]');
    const c = tr && cueById(tr.dataset.id);
    if (!c) return;
    if (e.target.closest('.c-num')) { if (S.performing) lockedToast(); else editCueNumber(c); return; }
    fireCue(c);
  });
  const dropZone = $('#cuelist-panel');
  dropZone.addEventListener('dragover', (e) => { e.preventDefault(); if (!S.performing) dropZone.classList.add('drag'); });
  dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag'));
  dropZone.addEventListener('drop', (e) => {
    e.preventDefault(); dropZone.classList.remove('drag');
    if (S.performing) { lockedToast(); return; }
    const paths = [...e.dataTransfer.files].map((f) => window.msp.pathForFile(f)).filter((p) => /\.(wav|aiff?|mp3|m4a|aac|flac|ogg|caf)$/i.test(p));
    addAudioFiles(paths);
  });

  // inspector
  wireCuePanels();
  $('#inspector').addEventListener('change', onInspectorChange);
  $('#inspector').addEventListener('input', (e) => {
    const c = editedCue();
    if (e.target.dataset.f !== 'notes' || !c || c.id !== S.selectedCueId) return;
    const prev = c.notes; c.notes = e.target.value; renderStandbyNote(); c.notes = prev;
  });
  $('#inspector').addEventListener('click', async (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    const c = editedCue();
    if (!c) return;
    if (act === 'reveal') window.msp.reveal(c.file);
    if (act === 'dup-cue') duplicateCue(c);
    if (act === 'bpm-detect') detectSongBpm(c);
    if ((act === 'bpm-x2' || act === 'bpm-half') && Number(c.bpm) > 0) mutate(() => { c.bpm = Math.max(20, Math.min(300, Math.round(c.bpm * (act === 'bpm-x2' ? 2 : 0.5) * 10) / 10)); });
    const cb = e.target.closest('[data-act="cue-color"]');
    if (cb) { const r = cb.getBoundingClientRect(); openMenu(r.left, r.bottom + 4, [{ header: 'Cue colour' }, ...CUE_COLORS.map(([hex, name]) => ({ label: name, swatch: hex, checked: (c.color || '') === hex, run: () => setCueColor(c, hex) }))]); }
    if (act === 'relink') {
      const [p] = await window.msp.openAudioDialog();
      if (p) { mutate(() => { c.file = p; c.duration = 0; }); ensureLoaded(c); }
    }
  });

  // timeline
  let scrubRun = null; // the song that was playing when the press began
  timeline = new Timeline($('#tl-canvas'), {
    onScrub: (t, press) => {
      const c = editedCue(); if (!c) return;
      S.focus = 'timeline';
      const run = S.runs.get(c.id);
      if (press) scrubRun = run;
      // Holding the cursor while the song starts by itself still only moves the cursor: it mustn't make it jump.
      if (run && run === scrubRun) {
        audio.seek(run, t);
        // seeking a cue makes its timeline drive the lights again
        if (hasLights(c) && !(S.lightSource.type === 'timeline' && S.lightSource.cueId === c.id)) {
          endLightRuns(c.id);
          S.lightSource = { type: 'timeline', cueId: c.id, base: Float32Array.from(S.look) };
        }
      } else {
        S.cursor.set(c.id, t); timeline.cursor = t; timeline.draw();
      }
    },
    onSelectEvent: (id) => { S.selectedEventId = id; S.focus = 'timeline'; renderEventTable(); },
    onDragging: () => {},
    onCommit: (ev, before) => {
      // The widget already moved the event live; put it back so undo records the pre-drag state.
      const after = { time: ev.time, length: ev.length };
      ev.time = before.time; if (before.length !== undefined) ev.length = before.length;
      mutate(() => { ev.time = after.time; if (after.length !== undefined) ev.length = after.length; }, { render: false });
      renderEventTable();
    },
    // Start / end / fade / volume handles on the waveform: live while dragging, one undo step at the end.
    onTrimming: (v, what) => {
      const c = editedCue(); if (!c || c.type !== 'audio') return;
      Object.assign(c, v);
      const run = S.runs.get(c.id);
      if (run) {
        if (what === 'vol' || v.volumeDb !== run.lastDb) { audio.setVolume(run, v.volumeDb); run.lastDb = v.volumeDb; }
        if (what === 'fadeIn' || what === 'fadeOut') audio.setEnvelope(run, { fadeIn: v.fadeIn, fadeOut: v.fadeOut });
      }
      syncInspectorTrim(c);
    },
    onTrimCommit: (v, before) => {
      const c = editedCue(); if (!c) return;
      Object.assign(c, before);
      mutate(() => { Object.assign(c, v); });
      const run = S.runs.get(c.id);
      if (run && !run.stopping) {
        // a new end point applies to the song that's playing too
        const end = c.endAt && c.endAt > 0 ? Math.min(c.endAt, run.entry.buffer.duration) : run.entry.buffer.duration;
        const ls = Math.max(0, Math.min(end, c.startAt || 0));
        if (Math.abs(end - run.end) > 0.001 || Math.abs(ls - run.loopStart) > 0.001) {
          const pos = audio.position(run); run.end = end; run.loopStart = ls; if (run.env) run.env.startAt = ls;
          if (pos < end - 0.05) audio.seek(run, pos); else audio.stop(run, 0.3);
        }
      }
    },
    onEventMenu: eventMenu,
    onLineMenu: lineMenu,
    onPointMenu: pointMenu,
    onAddPoint: (p) => addAutoPoint(p),
    onEditPoint: (i) => typePointValue(i),
    onSelectPoint: () => { S.selectedEventId = null; S.focus = 'timeline'; renderEventTable(); },
    onPointsLive: (pts) => {
      const c = editedCue(); if (!c) return;
      if (timeline.lane) { const l = laneById(c, timeline.lane.id); if (l) l.points = pts; return; }
      c.volAuto = pts;
      const run = S.runs.get(c.id); if (run) audio.setAutomation(run, pts);
    },
    onPointsCommit: (pts, before) => {
      const c = editedCue(); if (!c) return;
      if (timeline.lane) { const l = laneById(c, timeline.lane.id); if (l) l.points = before; } else c.volAuto = before; // so undo records the line before the drag
      setPoints(pts);
    },
    onAddAt: (t, e) => {
      if (tlView === 'auto' && isTimed(editedCue())) addLaneMenu(e.clientX, e.clientY, t); // no line yet: pick one
      else addEventAt(t);
    },
    onEditEvent: (id) => { S.selectedEventId = id; renderEventTable(); const inp = $(`#tl-events tr[data-ev="${id}"] select`); inp && inp.focus(); },
  });
  timeline.follow = timeline.followPref = prefs.followPlayhead;
  $('#tl-scene').addEventListener('change', (e) => { S.tlScene = e.target.value; S.tlSceneUser = true; });
  $('#insp-pos').addEventListener('change', (e) => setInspectorPos(e.target.value));
  $('#auto-list').addEventListener('click', (e) => {
    if (e.target.closest('.al-add')) { const r = e.target.getBoundingClientRect(); addLaneMenu(r.right + 4, r.top); return; }
    const row = e.target.closest('.al-row'); if (!row) return;
    if (e.target.closest('.al-del')) { deleteLane(row.dataset.lane); return; }
    S.autoLane = row.dataset.lane; renderTimelinePanel();
  });
  const setLength = (v) => {
    const c = editedCue(); if (!c || c.type !== 'light') return;
    mutate(() => { c.length = Math.min(86400, v); });
    syncRunLength(c);
  };
  $('#tl-give-length').addEventListener('click', () => {
    const c = editedCue(); if (!c || c.type !== 'light') return;
    setLength(Math.max(30, Math.ceil((Number(c.fade) || 0) * 2)));
    if (tlView === 'info') return;
    $('#tl-length').focus(); $('#tl-length').select();
  });
  $('#tl-length').addEventListener('change', (e) => {
    const v = e.target.value.trim() === '' ? 0 : parseTime(e.target.value);
    if (isNaN(v)) { toast('Use m:ss.xx or seconds', 'error'); e.target.value = formatTime(editedCue().length); return; }
    setLength(v);
    if (v) e.target.value = formatTime(v);
  });
  $('#tl-view').addEventListener('click', (e) => { if (e.target.dataset.view) setTlView(e.target.dataset.view); });
  applyInspectorPos();
  applyShowStage();
  $('#show-stage-toggle').addEventListener('change', (e) => { prefs.showStage = e.target.checked; savePrefs(); applyShowStage(); });
  S.tlSnap = localStorage.getItem('msp-tl-snap') === '1';
  S.tlGrid = localStorage.getItem('msp-tl-grid') || '0.5';
  $('#tl-snap').addEventListener('change', (e) => { S.tlSnap = e.target.checked; localStorage.setItem('msp-tl-snap', S.tlSnap ? '1' : '0'); applyTimelineSnap(); timeline.draw(); });
  $('#tl-grid').addEventListener('change', (e) => {
    S.tlGrid = e.target.value; localStorage.setItem('msp-tl-grid', S.tlGrid);
    if (!S.tlSnap) { S.tlSnap = true; localStorage.setItem('msp-tl-snap', '1'); }
    applyTimelineSnap(); timeline.draw();
  });
  $('#tl-add').addEventListener('click', () => { const c = editedCue(); if (c) addEventAt(currentTimeForCue(c)); });
  $('#tl-record').addEventListener('click', () => { S.record = !S.record; toast(S.record ? 'Record armed: press 1-9 to drop looks at the playhead' : 'Record off'); });
  $('#tl-preview').addEventListener('change', (e) => setPreview(e.target.checked));
  $('#tl-play-cursor').addEventListener('click', () => { const c = editedCue(); if (hasTimeline(c)) fireCue(c, S.cursor.get(c.id) || 0); });
  $('#tl-zoom-in').addEventListener('click', () => timeline.zoom(1 / 1.5, timeline.playhead ?? undefined));
  $('#tl-zoom-out').addEventListener('click', () => timeline.zoom(1.5, timeline.playhead ?? undefined));
  $('#tl-fit').addEventListener('click', () => timeline.fit());
  $('#tl-fade').value = S.show.settings.defaultFade;

  $('#tl-events').addEventListener('change', (e) => {
    const tr = e.target.closest('tr[data-ev]'); const c = editedCue();
    if (!tr || !c) return;
    const ev = (c.events || []).find((x) => x.id === tr.dataset.ev);
    let f = e.target.dataset.ef;
    if (!ev || !f) return;
    let v = e.target.value;
    if (f === 'time') { v = parseTime(v); if (isNaN(v)) { toast('Use m:ss.xx or seconds', 'error'); renderEventTable(); return; } }
    if (f === 'fade' || f === 'fadeOut') v = Math.max(0, Number(v) || 0);
    if (f === 'fadeOut' && blockFades(ev).linked) f = 'fade'; // linked: either one changes both
    if (f === 'length') v = Math.max(0.1, Number(v) || 1);
    if (f === 'ref') mutate(() => setEventRef(ev, v, c), { render: false });
    else mutate(() => { ev[f] = v; }, { render: false });
    renderTimelinePanel(); renderCueList();
  });
  $('#tl-events').addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-ev]'); const c = editedCue();
    if (!tr || !c) return;
    S.selectedEventId = tr.dataset.ev; S.focus = 'timeline';
    const ev = (c.events || []).find((x) => x.id === tr.dataset.ev);
    if (e.target.closest('[data-act="link-fades"]')) { if (ev) toggleFadeLink(ev); return; }
    if (e.target.dataset.act === 'del-ev') { deleteEvent(tr.dataset.ev); return; }
    if (e.target.dataset.act === 'jump-ev' && ev) {
      const run = S.runs.get(c.id);
      if (run) audio.seek(run, ev.time); else S.cursor.set(c.id, ev.time);
    }
    $$('#tl-events tr').forEach((r) => r.classList.toggle('sel', r === tr));
    timeline.selectedId = S.selectedEventId; timeline.cursor = S.cursor.get(c.id) || 0; timeline.draw();
  });

  // scenes
  $('#looks-mode').addEventListener('click', (e) => {
    const m = e.target.dataset.mode; if (!m) return;
    if (m !== S.looksMode && asksFirst(() => e.target.click())) return;
    S.looksMode = m;
    if (m === 'chases' && !S.selectedChaseId && S.show.chases[0]) S.selectedChaseId = S.show.chases[0].id;
    if (m === 'effects' && !S.selectedEffectId && S.show.effects[0]) S.selectedEffectId = S.show.effects[0].id;
    S.editorStart = performance.now() / 1000;
    renderScenes();
  });
  $('#looks-preset').addEventListener('change', (e) => {
    const key = e.target.value; e.target.value = '';
    if (key && !asksFirst(() => addPreset(key))) addPreset(key);
  });
  const addPreset = (key) => {
    if (S.looksMode === 'chases') {
      const ch = buildChasePreset(key, { fixtures: S.show.fixtures, uid, bpm: liveBpm() });
      if (!ch) { toast(S.show.fixtures.length ? 'None of the patched lights can do that chase' : 'Patch some lights first: chase presets are made for your rig', 'error'); return; }
      mutate(() => { S.show.chases.push(ch); S.selectedChaseId = ch.id; }, { render: false });
      S.editorStart = performance.now() / 1000;
      toast(`Added "${ch.name}"`);
    } else if (S.looksMode === 'scenes') {
      const sc = buildScenePreset(key, { fixtures: S.show.fixtures, uid });
      if (!sc) { toast('Patch some lights first: ready-made looks are made for your rig', 'error'); return; }
      mutate(() => { S.show.scenes.push(sc); S.selectedSceneId = sc.id; });
      toast(`Added "${sc.name}"`);
    } else if (S.looksMode === 'effects') {
      const ef = buildEffectPreset(key, { uid, bpm: liveBpm() });
      if (!ef) return;
      mutate(() => { S.show.effects.push(ef); S.selectedEffectId = ef.id; }, { render: false });
      toast(`Added "${ef.name}"`);
    }
    renderScenes();
  };
  $('#scene-new').addEventListener('click', () => {
    // Save as new has already made one
    if (asksFirst((done) => { if (done !== 'new') $('#scene-new').click(); })) return;
    if (S.looksMode !== 'scenes') { looksNew(); return; }
    // a new look starts as a copy of the selected one, ready to change (Clear look empties it)
    const from = S.show.scenes.find((s) => s.id === S.selectedSceneId);
    mutate(() => {
      const values = JSON.parse(JSON.stringify((from && from.values) || {}));
      const sc = { id: uid('sc'), name: `Look ${S.show.scenes.length + 1}`, color: SCENE_COLORS[S.show.scenes.length % SCENE_COLORS.length], values };
      S.show.scenes.push(sc); S.selectedSceneId = sc.id;
    });
    renderScenes();
  });
  $('#scene-dup').addEventListener('click', () => {
    if (asksFirst((done) => { if (done !== 'new') $('#scene-dup').click(); })) return;
    if (S.looksMode !== 'scenes') { looksDup(); return; }
    const sc = S.show.scenes.find((s) => s.id === S.selectedSceneId); if (!sc) return;
    mutate(() => {
      const copy = { ...JSON.parse(JSON.stringify(sc)), id: uid('sc'), name: `${sc.name} copy` };
      S.show.scenes.splice(S.show.scenes.indexOf(sc) + 1, 0, copy); S.selectedSceneId = copy.id;
    });
    renderScenes();
  });
  $('#scene-del').addEventListener('click', () => {
    if (S.looksMode !== 'scenes') { looksDel(); return; }
    const sc = S.show.scenes.find((s) => s.id === S.selectedSceneId); if (!sc) return;
    const uses = cues().reduce((n, c) => n + (c.sceneId === sc.id ? 1 : 0) + (c.events || []).filter((e) => e.sceneId === sc.id).length, 0);
    if (uses && !confirm(`"${sc.name}" is used ${uses} time(s) in your cues. Delete anyway?`)) return;
    mutate(() => {
      const i = S.show.scenes.indexOf(sc);
      S.show.scenes.splice(i, 1);
      S.draft = null; // Undo brings both back
      S.selectedSceneId = (S.show.scenes[i] || S.show.scenes[i - 1] || {}).id || null;
    });
    renderScenes();
  });
  // drag to reorder: looks, chases and effects (whichever the list shows), and a chase's steps
  makeSortable($('#auto-list'), '.al-row:not([data-lane="volume"])', (from, to) => {
    const c = editedCue(); if (!c) return;
    mutate(() => { moveItem(c.lightAuto, from, to); }, { render: false });
    renderAutoList();
  }, { ignore: '.al-del' });
  makeSortable($('#scene-list'), 'li[data-id]', (from, to) => {
    const arr = S.looksMode === 'chases' ? S.show.chases : S.looksMode === 'effects' ? S.show.effects : S.show.scenes;
    mutate(() => moveItem(arr, from, to), { render: false });
    renderScenes();
  });
  makeSortable($('#scene-editor'), '.chase-step', (from, to) => {
    const ch = S.looksMode === 'chases' && work('chases'); if (!ch) return;
    mutate(() => moveItem(ch.steps, from, to), { render: false, look: true });
    renderChaseList(); renderChaseEditor();
  }, { enabled: () => S.looksMode === 'chases' });
  makeSortable($('#scene-editor'), '.chg-row', (from, to) => {
    const ch = work('chases'); if (!isLightChase(ch)) return;
    mutate(() => { const l = [...ch.lights]; moveItem(l, from, to); setLights(ch, l, S.show.fixtures); }, { render: false, look: true });
    renderChaseEditor();
  }, { enabled: () => S.looksMode === 'chases' });
  $('#scene-editor').addEventListener('pointerdown', chasePaintStart);
  $('#scene-list').addEventListener('click', (e) => {
    const li = e.target.closest('li[data-id]'); if (!li) return;
    const id = li.dataset.id;
    const { selected } = KINDS[S.looksMode];
    const open = () => { S[selected] = id; S.editorStart = performance.now() / 1000; renderScenes(); };
    if (id === S[selected] || !asksFirst(open)) open();
  });

  const ed = $('#scene-editor');
  let padDrag = null;
  const padSet = (e) => {
    const sc = workLook(); if (!sc || !padDrag) return;
    const r = padDrag.pad.getBoundingClientRect();
    const pan = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    const tilt = Math.max(0, Math.min(1, 1 - (e.clientY - r.top) / r.height));
    for (const t of sceneMovers(padDrag.fx)) setScenePanTilt(sc, t, pan, tilt);
    markLookEdit(); refreshFaderLabels(sc);
  };
  ed.addEventListener('pointerdown', (e) => {
    const pad = e.target.closest('.pos-pad'); if (!pad || S.looksMode !== 'scenes') return;
    const fx = S.show.fixtures.find((f) => f.id === pad.dataset.fx); if (!fx) return;
    e.preventDefault();
    pushUndo();
    padDrag = { pad, fx };
    try { pad.setPointerCapture(e.pointerId); } catch { /* synthetic events */ }
    padSet(e);
  });
  ed.addEventListener('pointermove', (e) => { if (padDrag) padSet(e); });
  ed.addEventListener('pointerup', () => { if (padDrag) { padDrag = null; renderSceneEditor(); } });
  ed.addEventListener('dblclick', (e) => {
    const pad = e.target.closest('.pos-pad'); if (!pad) return;
    const sc = workLook(); const fx = S.show.fixtures.find((f) => f.id === pad.dataset.fx);
    if (!sc || !fx) return;
    mutate(() => { for (const t of sceneMovers(fx)) setScenePanTilt(sc, t, 0.5, 0.5); }, { render: false, look: true });
    renderSceneEditor();
  });
  // colour wheel: drag to colour the ticked fixtures
  let wheelDrag = null;
  const wheelSet = (e) => {
    const sc = workLook(); if (!sc || !wheelDrag) return;
    const r = wheelDrag.getBoundingClientRect();
    const { h, s } = pointToHs(((e.clientX - r.left) / r.width) * 2 - 1, ((e.clientY - r.top) / r.height) * 2 - 1);
    colourTicked(sc, hsToRgb(h, s), { keepLevel: true });
    markLookEdit(); refreshFaderLabels(sc);
  };
  ed.addEventListener('pointerdown', (e) => {
    const wheel = e.target.closest('.cw-wheel'); if (!wheel || e.button || S.looksMode !== 'scenes') return;
    e.preventDefault();
    if (!sectionsIn(tickedFixtures())) { toast(S.selectedFixtures.size ? "The ticked fixtures don't mix colours" : 'Tick some fixtures first'); return; }
    pushUndo();
    wheelDrag = wheel; wheel.focus();
    try { wheel.setPointerCapture(e.pointerId); } catch { /* synthetic events */ }
    wheelSet(e);
  });
  ed.addEventListener('pointermove', (e) => { if (wheelDrag) wheelSet(e); });
  for (const end of ['pointerup', 'pointercancel']) ed.addEventListener(end, () => { wheelDrag = null; });
  // the picker's R, G, B and hex boxes
  const typeColour = (sc, rgb) => {
    mutate(() => colourTicked(sc, rgb), { render: false, look: true });
    refreshFaderLabels(sc);
  };
  const rgbBoxes = () => $$('.cw-rgb', ed).map((b) => Math.max(0, Math.min(255, Math.round(Number(b.value)) || 0)));
  ed.addEventListener('keydown', (e) => {
    const by = { ArrowUp: 1, ArrowDown: -1 }[e.key];
    if (!by || !e.target.classList.contains('cw-rgb') || e.metaKey || e.ctrlKey || e.altKey) return;
    const sc = workLook(); if (!sc) return;
    e.preventDefault(); e.stopPropagation();
    const rgb = rgbBoxes(), i = Number(e.target.dataset.c);
    rgb[i] = Math.max(0, Math.min(255, rgb[i] + by * (e.shiftKey ? 10 : 1)));
    typeColour(sc, rgb); refreshColourPanel(sc, true);
  });
  ed.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, 0.05], ArrowDown: [0, -0.05] }[e.key];
    if (!step || !e.target.classList.contains('cw-wheel') || e.metaKey || e.ctrlKey || e.altKey) return;
    const sc = workLook(); if (!sc) return;
    e.preventDefault(); e.stopPropagation();
    const c = wheelColour(sc, tickedFixtures());
    const at = c && c.level ? rgbToHs(c.rgb) : { h: 0, s: 0 };
    const rgb = hsToRgb((at.h + step[0] + 360) % 360, Math.max(0, Math.min(1, at.s + step[1])));
    mutate(() => colourTicked(sc, rgb, { keepLevel: true }), { render: false, look: true });
    refreshFaderLabels(sc);
  });
  // say which fixture + parameter the fader you're on changes
  const showParam = (e) => {
    const f = e.target.closest && e.target.closest('.fader'); const card = f && f.closest('.fx-card');
    const out = $('#param-edit'); if (!out || !f || !card) return;
    const fx = S.show.fixtures.find((x) => x.id === card.dataset.fx); if (!fx) return;
    const many = S.selectedFixtures.has(fx.id) && S.selectedFixtures.size > 1;
    const secs = togetherChannels(fx, $$('.fader', card).indexOf(f)), only = pickedSections(fx);
    const where = !secs ? '' : only ? ` · section${only.size > 1 ? 's' : ''} ${[...only].sort((a, b) => a - b).map((k) => k + 1).join(', ')}` : ` · all ${secs.length} sections together`;
    out.textContent = `Editing: ${fx.name} · ${f.dataset.name}${where}${many ? ` (and the same channel on ${S.selectedFixtures.size - 1} other selected fixture${S.selectedFixtures.size === 2 ? '' : 's'})` : ''}`;
  };
  ed.addEventListener('focusin', showParam);
  ed.addEventListener('pointerdown', showParam);
  ed.addEventListener('input', (e) => {
    if (S.looksMode !== 'scenes') { onChaseEffectInput(e); return; }
    const sc = workLook(); if (!sc) return;
    const t = e.target;
    const card = t.closest('.fx-card');
    if (t.type === 'range' && card && t.dataset.ch !== undefined) {
      const fx = S.show.fixtures.find((f) => f.id === card.dataset.fx);
      dragStep();
      setSceneChannel(sc, fx, Number(t.dataset.ch), Number(t.value));
      markLookEdit();
      // update labels of affected faders without a full re-render (keeps drag smooth)
      refreshFaderLabels(sc);
    } else if (t.classList.contains('fx-color') && card) {
      const fx = S.show.fixtures.find((f) => f.id === card.dataset.fx);
      dragStep();
      const list = S.selectedFixtures.has(fx.id) ? S.show.fixtures.filter((f) => S.selectedFixtures.has(f.id)) : [fx];
      applyColorToFixtures(sc, list, fromHex(t.value));
      markLookEdit(); refreshFaderLabels(sc);
    } else if (t.id === 'sel-int') {
      dragStep();
      setIntensity(sc, S.show.fixtures.filter((f) => S.selectedFixtures.has(f.id)), pctToDmx(t.value));
      markLookEdit(); refreshFaderLabels(sc);
    } else if (t.classList.contains('cw-x')) {
      dragStep();
      sc.values = sc.values || {};
      for (const fx of tickedFixtures()) {
        const at = tickedExtra(fx, t.dataset.x);
        if (at.length) { const v = (sc.values[fx.id] = sc.values[fx.id] || {}); for (const i of at) v[i] = Number(t.value); }
      }
      markLookEdit(); refreshFaderLabels(sc);
    } else if (t.id === 'scene-color') {
      dragStep();
      sc.color = t.value; markLookEdit();
    }
  });
  ed.addEventListener('change', (e) => {
    faderUndoPushed = false;
    if (S.looksMode !== 'scenes') { onChaseEffectChange(e); return; }
    const sc = workLook(); if (!sc) return;
    const t = e.target;
    if (t.id === 'scene-name') { mutate(() => { sc.name = t.value || 'Look'; }, { render: false, look: true }); renderScenes(); }
    else if (t.id === 'scene-live') { S.sceneLive = t.checked; t.closest('label').classList.toggle('on', t.checked); }
    else if (t.id === 'fx-all') { S.show.fixtures.forEach((f) => (t.checked ? S.selectedFixtures.add(f.id) : S.selectedFixtures.delete(f.id))); renderSceneEditor(); }
    else if (t.classList.contains('fx-sel')) {
      const id = t.closest('.fx-card').dataset.fx; t.checked ? S.selectedFixtures.add(id) : S.selectedFixtures.delete(id);
      if (S.fxFocus) { renderSceneEditor(); return; }
      t.closest('.fx-card').classList.toggle('sel', t.checked);
      redrawColourPanel(sc);
    } else if (t.classList.contains('cw-hex')) {
      const rgb = fromHex(t.value);
      if (rgb) typeColour(sc, rgb);
      else if (t.value.trim()) toast('Type a colour code such as #ff7a00');
      refreshColourPanel(sc, true);
    } else if (t.classList.contains('cw-rgb')) {
      // no redraw, so Tab still goes on to the next box
      if (/^\s*\d+\s*$/.test(t.value)) typeColour(sc, rgbBoxes());
      else if (t.value.trim()) toast('Type a number from 0 to 255');
      refreshColourPanel(sc, true);
    } else if (t.id === 'scene-color') { renderScenes(); }
    else if (t.classList.contains('frange') && t.value !== '') {
      const fx = S.show.fixtures.find((f) => f.id === t.closest('.fx-card').dataset.fx);
      const r = channelRanges(fx, Number(t.dataset.ch))[Number(t.value)];
      mutate(() => setSceneChannel(sc, fx, Number(t.dataset.ch), rangeValue(r)), { render: false, look: true });
      renderSceneEditor();
    }
    else if (t.type === 'range' || t.type === 'color') renderSceneEditor();
  });
  ed.addEventListener('click', (e) => {
    const t = e.target;
    const bar = { 'look-save': saveLook, 'look-new': saveLookAsNew, 'look-discard': discardLook }[t.id];
    if (bar) { bar(); return; }
    if (onGroupBarClick(e)) return;
    if (S.looksMode !== 'scenes') { onChaseEffectClick(e); return; }
    const sc = workLook(); if (!sc) return;
    const selList = S.show.fixtures.filter((f) => S.selectedFixtures.has(f.id));
    const sec = t.closest('[data-sec]');
    if (t.id === 'fx-show-all') {
      S.fxFocus = false;
      renderSceneEditor();
      $('#fixture-cards .fx-card.sel')?.scrollIntoView({ block: 'center' });
    } else if (sec) {
      const k = sec.dataset.sec === 'all' ? 'all' : Number(sec.dataset.sec);
      const card = sec.closest('.fx-card'), fx = card && S.show.fixtures.find((f) => f.id === card.dataset.fx);
      tickSection(fx ? [fx] : tickedFixtures(), k);
      if (fx && pickedSections(fx)) S.selectedFixtures.add(fx.id); // ticking a section ticks its light, so the picker colours it
      renderSceneEditor();
    } else if (t.classList.contains('fx-every')) {
      const id = t.closest('.fx-card').dataset.fx;
      if (!everyFader.delete(id)) everyFader.add(id);
      renderSceneEditor();
    } else if (t.id === 'sel-full' || t.id === 'sel-off') {
      if (!selList.length) { toast('Tick some fixtures first'); return; }
      mutate(() => setIntensity(sc, selList, t.id === 'sel-full' ? 255 : 0), { render: false, look: true }); renderSceneEditor();
    } else if (t.dataset.rm) {
      if (!selList.length) { toast('Tick some fixtures first'); return; }
      mutate(() => removeAttribute(sc, selList, t.dataset.rm), { render: false, look: true }); renderSceneEditor();
      toast(t.dataset.rm === 'all' ? `Took ${selList.length} fixture${selList.length === 1 ? '' : 's'} out of the look` : `Removed ${t.dataset.rm} from ${selList.length} fixture${selList.length === 1 ? '' : 's'}; everything else stays`);
    } else if (t.classList.contains('frm')) {
      const fx = S.show.fixtures.find((f) => f.id === t.closest('.fx-card').dataset.fx);
      mutate(() => setSceneChannel(sc, fx, Number(t.dataset.ch), null), { render: false, look: true }); renderSceneEditor();
    } else if (t.id === 'scene-clear') {
      mutate(() => { sc.values = {}; }, { render: false, look: true }); renderSceneEditor();
    } else if (t.classList.contains('fval') && !t.classList.contains('rv-editing')) {
      const fx = S.show.fixtures.find((f) => f.id === t.closest('.fx-card').dataset.fx);
      const ch = Number(t.dataset.ch);
      const remove = () => { mutate(() => setSceneChannel(sc, fx, ch, null, { only: true }), { render: false, look: true }); renderSceneEditor(); };
      if (e.altKey) { remove(); return; } // Alt-click: take it out of the look
      const cur = sc.values && sc.values[fx.id] && sc.values[fx.id][ch];
      const raw = cur ?? Number($('input[type=range]', t.closest('.fader')).value);
      const pct = isDimmerChannel(fixtureChannels(fx)[ch]) && !prefs.dimmerRaw;
      editNumber(t, { value: pct ? dmxToPct(raw) : raw, min: 0, max: pct ? 100 : 255, step: 1, width: 46,
        onSet: (v) => { mutate(() => setSceneChannel(sc, fx, ch, pct ? pctToDmx(v) : Math.round(v)), { render: false, look: true }); renderSceneEditor(); },
        onEmpty: remove });
    }
  });

  // patch
  const pp = $('#patch-panel');
  wireRanges(pp);
  pp.addEventListener('input', (e) => {
    if (e.target.classList.contains('ce-other')) { nameMenuChanged(e.target); renderNameEffects(); return; }
    if (e.target.id === 'lib-q') { patchUi.q = e.target.value; clearTimeout(pp._qt); pp._qt = setTimeout(renderLibResults, 120); }
  });
  pp.addEventListener('change', (e) => {
    const t = e.target;
    if (t.classList.contains('ce-name')) { nameMenuChanged(t); renderNameEffects(); return; }
    if (t.id === 'ce-all') { renderNameEffects(); return; }
    if (t.id === 'lib-cat') { patchUi.cat = t.value; renderLibResults(); return; }
    if (t.id === 'lib-import-file') {
      const file = t.files && t.files[0]; t.value = '';
      if (!file) return;
      if (file.size > MAX_FILE) { toast(`Couldn't import ${file.name}: it's too big to be a fixture file`, 'error'); return; }
      file.text().then((text) => importFixtureText(file.name, text)).then((f) => {
        if (!f) return;
        renderPatch();
        toast(`Imported ${f.m} ${f.n} (${f.modes.length} mode${f.modes.length === 1 ? '' : 's'}). It's selected below; pick the mode and click Add.`);
      }).catch((err) => toast(`Couldn't import ${file.name}: ${err.message}`, 'error'));
      return;
    }
    if (t.id === 'lib-results') { patchUi.key = t.value; patchUi.mode = 0; renderLibDetail(); return; }
    if (t.id === 'lib-mode') { patchUi.mode = Number(t.value); renderLibDetail(); return; }
    if (t.id === 'fx-name' || t.id === 'fx-addr') { t.dataset.touched = '1'; return; }
    if (t.id === 'fx-univ') { suggestSlot(newFootprint(), Number(t.value)); return; }
    if (t.id === 'fx-profile') {
      if (t.value === 'custom') { t.value = patchUi.profile; newProfile(); return; }
      patchUi.profile = t.value;
      $('#lib-picker').classList.toggle('hidden', t.value !== 'library');
      if (t.value === 'library') { renderLibResults(); return; }
      suggestSlot(newFootprint());
      $('#fx-name').value = { dimmer: 'Dimmer', mover: 'Mover' }[t.value] || 'Par';
      return;
    }
    const tr = t.closest('tr[data-fx]'); if (!tr) return;
    const fx = S.show.fixtures.find((f) => f.id === tr.dataset.fx);
    if (t.dataset.pf === 'address') {
      const v = Math.max(1, Math.min(512, Math.round(Number(t.value) || 1)));
      mutate(() => { fx.address = v; }, { render: false });
    } else if (t.dataset.pf === 'universe') {
      const u = Number(t.value);
      // keep its address if that's free over there, else the first gap
      const others = S.show.fixtures.filter((f) => f !== fx);
      const clash = patchConflicts([...others.filter((f) => universeOf(f) === u), { ...fx, universe: u }]).some((c) => c[1] === fx.name || c[0] === fx.name);
      mutate(() => { fx.universe = u; if (clash) fx.address = nextFreeAddress(others, fixtureFootprint(fx), u); }, { render: false });
    } else if (t.dataset.pf === 'name') mutate(() => { fx.name = t.value; }, { render: false });
    renderPatch();
  });
  // drag fixtures up or down the patch list (the order chases, presets and lists use)
  makeSortable(pp, 'table.patch tbody tr[data-fx]', (from, to) => {
    mutate(() => moveItem(S.show.fixtures, from, to), { render: false });
    renderPatch();
  });
  pp.addEventListener('click', (e) => {
    const t = e.target;
    if (t.id === 'rig-save') { saveLightingTemplate(); return; }
    if (t.id === 'patch-dmx') { openSettingsSection('dmx'); return; }
    if (t.id === 'patch-add-univ') { addUniverse(); renderPatch(); return; }
    if (t.id === 'rig-load') { loadLightingTemplate(false); return; }
    if (t.id === 'fx-add') {
      const profile = $('#fx-profile').value;
      if (profile === 'library') {
        const pick = selectedLibMode();
        if (!pick) { toast('Pick a fixture from the list first', 'error'); return; }
        const count = Math.max(1, Math.min(64, Number($('#fx-count').value) || 1));
        const slots = slotsForNew(pick.m.c.length, count);
        if (!slots.length) return;
        const prefix = $('#fx-name').value.trim() || pick.f.n;
        mutate(() => {
          const existing = S.show.fixtures.filter((f) => f.name.startsWith(prefix)).length;
          for (const [i, at] of slots.entries()) {
            const fx = { id: uid('fx'), name: `${prefix} ${existing + i + 1}`, ...at, ...libraryLight(pick.f, pick.m) };
            S.show.fixtures.push(fx);
          }
          defaultPlacementAppend();
          for (const fx of S.show.fixtures.slice(-slots.length)) useModeType(fx, pick.m);
        }, { render: false });
        renderPatch();
        if (slots.length === count) toast(addedText(slots, `${count} × ${pick.f.m} ${pick.f.n}`));
        return;
      }
      const count = Math.max(1, Math.min(64, Number($('#fx-count').value) || 1));
      const slots = slotsForNew(newFootprint(), count);
      if (!slots.length) return;
      const prefix = $('#fx-name').value.trim() || 'Fixture';
      mutate(() => {
        const existing = S.show.fixtures.filter((f) => f.name.startsWith(prefix)).length;
        for (const [i, at] of slots.entries()) {
          const fx = { id: uid('fx'), name: `${prefix} ${existing + i + 1}`, profile, ...at };
          S.show.fixtures.push(fx);
        }
        defaultPlacementAppend();
      }, { render: false });
      renderPatch();
      if (slots.length === count) toast(addedText(slots, `${count} fixture${count > 1 ? 's' : ''}`));
    } else if (t.id === 'lib-import') { $('#lib-import-file').click();
    } else if (t.dataset.act === 'edit-ch') {
      patchUi.edit = t.closest('tr').dataset.fx; renderPatch();
      $('#ch-editor')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } else if (t.dataset.act === 'copy-looks') { openCopyLooks(t.closest('tr').dataset.fx);
    } else if (t.id === 'ce-save') { saveChannelEditor();
    } else if (t.id === 'ce-cancel') { patchUi.edit = null; renderPatch();
    } else if (t.id === 'ce-addch') {
      const tb = $('#ch-editor tbody'); const i = tb.children.length; const fx = S.show.fixtures.find((f) => f.id === patchUi.edit);
      tb.insertAdjacentHTML('beforeend', channelRow(`Ch ${i + 1}`, i, null, `<td class="muted">${fx.address + i}</td>`));
      renderNameEffects();
    } else if (t.id === 'lib-new') { newProfile();
    } else if (t.id === 'ce-profile') {
      const fx = S.show.fixtures.find((f) => f.id === patchUi.edit);
      if (!fx) return;
      if (rangeProblem($('#ch-editor'))) { toast(rangeProblem($('#ch-editor')), 'error'); return; }
      const names = chosenNames($('#ch-editor'), fixtureChannels(fx)), ranges = rangesIn($('#ch-editor'));
      loadFixtureLib().then(() => { const { draft, at } = draftFrom(userFixtures(), fx, names, ranges, { ...(fx.stage?.shape ? { type: fx.stage.shape } : {}), layout: fx.layout }); openProfile(draft, at, () => { if (patchUi.profile === 'library') renderLibResults(); }); });
    } else if (['pf-edit', 'pf-copy', 'pf-export', 'pf-remove'].includes(t.dataset.act)) {
      const { f } = selectedLibMode() || {}, mode = Math.min(patchUi.mode, (f?.modes.length || 1) - 1);
      if (!f) return;
      if (t.dataset.act === 'pf-export') { saveFile(profileFileName(f), JSON.stringify(profileFile(f), null, 1)); return; }
      if (t.dataset.act !== 'pf-remove') { openProfile(t.dataset.act === 'pf-copy' ? copyDraft(f) : draftOf(f), mode, pickProfile); return; }
      if (confirm(`Remove ${f.m} ${f.n} from your user profiles? Lights already in a show stay as they are.`)) storeUserFixtures(removeMine(userFixtures(), f.k)).then(renderLibResults);
    } else if (t.dataset.act === 'del-fx') {
      const id = t.closest('tr').dataset.fx;
      mutate(() => {
        S.show.fixtures = S.show.fixtures.filter((f) => f.id !== id);
        for (const sc of S.show.scenes) if (sc.values) delete sc.values[id];
        tidyGroups(S.show);
      }, { render: false });
      renderPatch();
    }
  });

  // settings
  const sp = $('#settings-panel');
  sp.addEventListener('change', async (e) => {
    const t = e.target;
    const a = S.show.settings.audio;
    const out = /^out-(type|serial|usbport|host|univ)(?:-(\d+))?$/.exec(t.id); // which universe's settings
    if (out) {
      const o = outputs()[out[2] ? Number(out[2]) - 1 : 0], what = out[1];
      if (!o) return;
      if (what === 'type') {
        mutate(() => { o.type = t.value; if (t.value === 'sacn' && !o.universe) o.universe = 1; if (t.value === 'sacn' && o.host === '255.255.255.255') o.host = ''; if (t.value === 'artnet' && !o.host) o.host = '255.255.255.255'; }, { render: false });
        if (t.value === 'none') await connectOutput();
        renderSettings();
      } else if (what === 'serial') {
        const p = (settingsPorts || []).find((x) => x.path === t.value);
        mutate(() => { o.serialPath = t.value; o.deviceName = (p && p.name) || ''; o.serialNumber = (p && p.serialNumber) || ''; }, { render: false });
        if (t.value) connectOutput();
      } else if (what === 'usbport') { mutate(() => { o.usbPort = Number(t.value); }, { render: false }); if (o.serialPath) connectOutput(); }
      else if (what === 'host') mutate(() => { o.host = t.value.trim(); }, { render: false });
      else mutate(() => { o.universe = Math.max(0, Number(t.value) || 0); }, { render: false });
    }
    else if (t.id === 'mon-univ') { S.monitorUniverse = Number(t.value); updateMonitor(); }
    else if (t.id === 'au-device') { mutate(() => { a.deviceId = t.value; }, { render: false }); await audio.applySettings({ deviceId: t.value }); renderSettings(); }
    else if (t.id === 'au-music') { mutate(() => { a.musicCh = Number(t.value); }, { render: false }); audio.applySettings({ musicCh: a.musicCh }); }
    else if (t.id === 'au-ltc') { mutate(() => { a.ltcCh = Number(t.value); }, { render: false }); audio.applySettings({ ltcCh: a.ltcCh }); toast('LTC routing applies to cues started from now on'); }
    else if (t.id === 'au-rate') { mutate(() => { a.ltcRate = t.value; }, { render: false }); audio.applySettings({ ltcRate: t.value }); }
    else if (t.id === 'au-ltclevel') { mutate(() => { a.ltcLevelDb = Number(t.value); }, { render: false }); audio.applySettings({ ltcLevelDb: a.ltcLevelDb }); }
    else if (t.id === 'def-fade') { mutate(() => { S.show.settings.defaultFade = Math.max(0, Number(t.value) || 0); }, { render: false }); $('#tl-fade').value = S.show.settings.defaultFade; }
    else if (t.id === 'ui-theme') setUiTheme(t.value);
    else if (t.id === 'pref-inspectorPos') setInspectorPos(t.value);
    else if (t.id === 'pref-backupMinutes') { prefs.backupMinutes = Number(t.value); savePrefs(); }
    else if (t.id === 'house-mode') { mutate(() => { S.show.settings.house = { ...(S.show.settings.house || {}), mode: t.value, sceneId: S.show.settings.house?.sceneId || S.show.scenes[0]?.id || '' }; }, { render: false }); renderSettings(); }
    else if (t.id === 'house-scene') mutate(() => { S.show.settings.house.sceneId = t.value; }, { render: false });
    else if (t.id === 'house-level') mutate(() => { S.show.settings.house.level = Number(t.value); }, { render: false });
    else if (t.id === 'house-fade') mutate(() => { S.show.settings.house.fade = Math.max(0, Number(t.value) || 0); }, { render: false });
    else if (t.id === 'pref-midiIn') { prefs.midiIn = t.value; savePrefs(); attachMidiInputs(); }
    else if (t.id === 'pref-ltcInDevice' || t.id === 'pref-ltcInCh' || t.id === 'pref-ltcFreewheel') {
      prefs[t.id.slice(5)] = t.id === 'pref-ltcInDevice' ? t.value : Number(t.value); savePrefs();
      if (t.id !== 'pref-ltcFreewheel') startChase();
    }
    else if (t.id === 'chase-mode') { mutate(() => { S.show.settings.chase = { ...(S.show.settings.chase || {}), mode: t.value }; }, { render: false }); if (S.lightSource.type === 'chase') S.lightSource = { type: 'static' }; }
    else if (t.id === 'remote-on') { prefs.remoteOn = t.checked; savePrefs(); await (t.checked ? startRemote() : stopRemote()); refreshRemoteSection(); }
    else if (t.id === 'remote-addr') { prefs.remoteAddr = t.value; savePrefs(); remote.status = await window.msp.remoteStatus(t.value); refreshRemoteSection(); }
    else if (t.id === 'remote-port') { prefs.remotePort = Math.max(1024, Math.min(65535, Number(t.value) || 8640)); savePrefs(); if (prefs.remoteOn) { await startRemote(); refreshRemoteSection(); } }
    else if (t.id === 'midi-msc') mutate(() => { midiMap().mscDevice = Math.max(0, Math.min(127, Number(t.value) || 0)); }, { render: false });
    else if (t.id === 'midi-learn-action') { if (midi.learn) { midi.learn = t.value; } }
    else if (t.id === 'pref-usageCount') setUsageCount(t.checked);
    else if (t.id && t.id.startsWith('pref-')) {
      const k = t.id.slice(5);
      if (k === 'goGuard') prefs.goGuardMs = t.checked ? Math.max(100, Math.round((Number($('#pref-goGuardMs').value) || 0.4) * 1000)) : 0;
      else if (k === 'goGuardMs') { if ($('#pref-goGuard').checked) prefs.goGuardMs = Math.max(100, Math.round((Number(t.value) || 0.4) * 1000)); }
      else if (k === 'dmxRate') { prefs.dmxRate = Number(t.value); if (anyOutput()) connectOutput(); }
      else prefs[k] = t.checked;
      savePrefs();
      if (k === 'showStage') applyShowStage();
      if (k === 'betaUpdates') checkForUpdates(true);
      if (k === 'ltcInEnabled') { if (t.checked) startChase(); else stopChase(); refreshChaseStatus(); }
      if (k === 'followPlayhead') timeline.follow = timeline.followPref = prefs.followPlayhead;
      if (k === 'dimmerRaw' && S.looksMode === 'scenes') renderSceneEditor();
    }
    else if (t.id === 'def-stop') mutate(() => { S.show.settings.stopFade = Math.max(0, Number(t.value) || 0); }, { render: false });
  });
  sp.addEventListener('input', (e) => { if (e.target.id === 'house-level') e.target.nextElementSibling.textContent = `${e.target.value}%`; });
  sp.addEventListener('click', async (e) => {
    const t = e.target;
    if (t.id === 'out-connect') connectOutput({ force: badOut(S.dmxStatus) < 0 });
    if (t.id === 'univ-add') { addUniverse(); renderSettings(); }
    if (t.id === 'univ-del') removeLastUniverse();
    if (t.id === 'pref-resetLayout') { prefs.hiddenPanels = []; prefs.showStage = !IS_WEB; prefs.panelSizes = {}; savePrefs(); applyPanels(); toast('Panels are back to their usual layout'); }
    if (t.id === 'midi-learn') { midi.learn = midi.learn ? null : $('#midi-learn-action').value; if (midi.learn) startMidi(); refreshMidiSection(); if (midi.learn) $('#midi-learn-action').value = midi.learn; }
    if (t.dataset.midiDel) { const k = t.dataset.midiDel; mutate(() => { delete midiMap().map[k]; }, { render: false }); refreshMidiSection(); }
    if (t.id === 'rc-connect') connectToComputer($('#rc-addr').value, $('#rc-pin').value.replace(/\s/g, ''));
    if (t.id === 'rc-scan') scanRemoteQr();
    if (t.dataset.rc) { const c = remoteComputers()[Number(t.dataset.rc)]; if (c) connectToComputer(c.addr, c.pin); }
    if (t.id === 'remote-newpin') { prefs.remotePin = ''; savePrefs(); await startRemote(); refreshRemoteSection(); toast('New pairing code. Remotes need to pair again.'); }
    if (t.id === 'bk-restore') onMenu('restore-backup');
    if (t.id === 'bk-reveal') window.msp.revealBackups();
    if (t.id === 'check-updates') checkForUpdates(true);
    if (t.id === 'store-updates') window.msp.openStoreUpdates();
    if (t.id === 'set-report-bug') openBugReport();
    if (t.id === 'set-show-log') window.msp.revealLog();
    if (t.id === 'out-rescan') renderSettings();
    if (t.id === 'open-help') openHelp();
    if (t.dataset.sec) $(`#set-${t.dataset.sec}`)?.scrollIntoView({ behavior: 'smooth' });
    if (t.id === 'keys-reset') { keymap = defaultKeymap(); saveKeymap(); refreshKeymapSection(); toast('Shortcuts reset'); }
    const row = t.closest('tr[data-action]');
    if (row && t.classList.contains('kbd')) {
      const action = row.dataset.action;
      if (t.dataset.add) startCapture(action, t);
      else if (t.dataset.combo) { keymap[action] = keymap[action].filter((k) => k !== t.dataset.combo); saveKeymap(); refreshKeymapSection(); }
    }
  });
}

// Place newly patched fixtures on the truss next to the ones already there.
function defaultPlacementAppend() {
  const placed = S.show.fixtures.filter((f) => f.stage);
  if (!placed.length) { defaultPlacement(S.show.fixtures); return; }
  const fresh = S.show.fixtures.filter((f) => !f.stage);
  fresh.forEach((f, i) => {
    f.stage = { x: Math.min(0.97, 0.06 + ((i + 1) / (fresh.length + 1)) * 0.88), y: 0.3, shape: guessType(f), angle: 0, beam: 1 };
  });
}

function refreshFaderLabels(sc) {
  refreshPositionPads(sc);
  refreshColourPanel(sc);
  for (const card of $$('#fixture-cards .fx-card')) {
    const vals = (sc.values && sc.values[card.dataset.fx]) || {};
    const owner = S.show.fixtures.find((x) => x.id === card.dataset.fx);
    $$('.fader', card).forEach((f, i) => {
      // a fader for several sections says "mixed" when they aren't all at the same level
      const set = ((owner && !f.classList.contains('hidden') && togetherChannels(owner, i)) || [i]).map((k) => vals[k]);
      const inc = set.some((v) => v !== undefined);
      f.classList.toggle('inc', inc);
      const lab = $('.fval', f);
      if (!lab.classList.contains('rv-editing')) lab.textContent = set.some((v) => v !== set[0]) ? 'mixed' : inc ? chValueText(f.dataset.name, vals[i]) : '–';
      const rm = $('.frm', f); if (rm) rm.disabled = !inc;
      const r = $('input[type=range]', f);
      if (vals[i] !== undefined && Number(r.value) !== vals[i] && document.activeElement !== r) r.value = vals[i];
      const sel = $('select.frange', f);
      if (sel) { const fx = S.show.fixtures.find((x) => x.id === card.dataset.fx); const k = inc ? rangeAt(channelRanges(fx, i), vals[i]) : -1; sel.value = k < 0 ? '' : String(k); }
    });
  }
}

// ---------------------------------------------------------------- UI: stage

function renderStage() {
  if (S.show.fixtures.some((f) => !f.stage)) { defaultPlacement(S.show.fixtures); markDirty(); }
  const st = S.show.stage;
  $('#stage-bg').value = st.background;
  $('#stage-floor').value = Math.round(st.floor * 100);
  $('#stage-haze').value = Math.round(st.haze * 100);
  $('#stage-labels').checked = st.showLabels !== false;
  $('#stage-real').checked = st.realistic !== false;
  $('#stage-wall').value = st.wall || DEFAULT_STAGE.wall;
  $('#stage-floortone').value = st.floorTone || DEFAULT_STAGE.floorTone;
  $('#stage-wall').disabled = !!st.backdrop;
  $('#stage-backdrop-clear').classList.toggle('hidden', !st.backdrop);
  $('#stage-set-wrap').classList.toggle('hidden', !st.set);
  $('#stage-set').checked = st.showSet !== false;
  $('#stage-backdrop').textContent = st.backdrop ? 'Change image…' : 'Backdrop image…';
  renderStageProps();
}

function selectedLabel() {
  const id = stageView && stageView.labelSel;
  return id ? (S.show.stage.labels || []).find((l) => l.id === id) || null : null;
}
function selectLabel(id) {
  if (!stageView) return;
  stageView.labelSel = id;
  if (id) { stageSelected = null; stageView.trussSel = null; stageView.select([]); stageView.labelSel = id; if (stageDual && stageDual.mode === '3d') stageDual.set('2d'); }
  renderStageProps();
}
function renderLabelProps(el, l) {
  el.innerHTML = `
    <h3 style="margin-top:0">Text label</h3>
    <div class="grid col">
      <label>Text <input data-lp="text" value="${esc(l.text || '')}" maxlength="60" /></label>
      <label>Size <input data-lp="size" type="range" min="2" max="15" data-default="5" value="${Math.round((l.size || 0.045) * 100)}" /></label>
      <label>Colour <input data-lp="color" type="color" value="${esc(l.color || '#f2f2ee')}" /></label>
      <label><input data-lp="bold" type="checkbox" ${l.bold === false ? '' : 'checked'} /> Bold</label>
    </div>
    <div class="row" style="gap:8px;margin-top:10px"><button data-label="dup">Duplicate</button><button data-label="delete" class="danger">Delete text</button></div>
    <p class="muted small">Drag the text in the 2D view to move it. Labels show in the 2D stage views (not in 3D).</p>`;
}

function selectedTruss() {
  const id = stageView && stageView.trussSel;
  return id ? (S.show.stage.trusses || []).find((t) => t.id === id) || null : null;
}
function selectTruss(id) {
  if (!stageView) return;
  stageView.trussSel = id;
  if (id) { stageSelected = null; stageView.select([]); stageView.trussSel = id; if (stageDual && stageDual.mode === '3d') stageDual.set('2d'); }
  renderStageProps();
}

function renderTrussProps(el, t) {
  const st = S.show.stage, size = stageSize(st), fl = st.floor ?? 0.86;
  const hung = S.show.fixtures.filter((f) => f.stage && f.stage.truss === t.id).length;
  const height = Math.round(((fl - t.y) / fl) * size.h * 10) / 10;
  el.innerHTML = `
    <h3 style="margin-top:0">${esc(TRUSS_TYPES[t.type] || 'Truss')}</h3>
    <div class="muted small">${hung ? `${hung} light${hung === 1 ? '' : 's'} hung on it (they move with it)` : 'Drag lights onto it in the 2D view to hang them on it.'}</div>
    <div class="grid col">
      ${t.type === 'tower' && t.under && st.trusses.some((x) => x.id === t.under) ? `
      <label>Tower height <span class="muted">reaches up to its truss</span></label>`
      : t.type === 'tower' ? `
      <label>Tower height <span><input data-tp="h" type="number" min="0.5" max="25" step="0.1" value="${t.h}" class="num" /> m</span></label>`
      : `
      <label>${t.type === 'circle' ? 'Diameter' : 'Length'} <span><input data-tp="len" type="number" min="0.5" max="40" step="0.5" value="${t.len}" class="num" /> m</span></label>
      <label>Height above the floor <span><input data-tp="height" type="number" min="0" max="${size.h}" step="0.1" value="${height}" class="num" /> m</span></label>`}
      <label title="How far it is from the back wall (left) to the front edge of the stage (right)">Downstage <input data-tp="z" type="range" min="0" max="100" value="${Math.round(t.z * 100)}" data-scale="${size.d / 100}" /> <span>${Math.round(t.z * size.d * 10) / 10} m</span></label>
      ${t.type === 'tower' || t.type === 'circle' ? '' : `<label title="0° runs across the stage; 90° runs from the back wall to the front">Turn <input data-tp="rot" type="range" min="-90" max="90" data-default="0" value="${t.rot || 0}" /> <span>${t.rot || 0}°</span></label>`}
      ${t.type === 'pipe' ? '' : `<label>Truss size <select data-tp="size">${[[20, '20 cm'], [30, '30 cm'], [40, '40 cm'], [52, '52 cm']].map(([v, n]) => `<option value="${v}" ${Math.round((t.size || 0.3) * 100) === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`}
    </div>
    <div class="row" style="gap:8px;margin-top:10px"><button data-truss="dup">Duplicate</button><button data-truss="delete" class="danger">Delete truss</button></div>
    <p class="muted small">Drag the truss in the 2D view to move it (its lights come too). Depth and turn show in the 3D view.</p>`;
}

function setBeamLayout(list, layout) {
  const moved = new Set();
  mutate(() => {
    for (const f of list) {
      if (layout) f.layout = { ...layout }; else delete f.layout;
      for (const ch of relayoutChases(S.show.chases, f.id, S.show.fixtures)) moved.add(ch.name);
    }
  }, { render: false });
  if (moved.size) toast(`${moved.size === 1 ? `Chase “${[...moved][0]}” has` : `${moved.size} chases have`} new steps to match. Undo puts them back.`);
  renderStageProps();
}

function renderStageProps() {
  const el = $('#stage-props');
  const lsel = !stageSelected && selectedLabel();
  if (lsel) { renderLabelProps(el, lsel); return; }
  const tsel = !stageSelected && selectedTruss();
  if (tsel) { renderTrussProps(el, tsel); return; }
  const fx = S.show.fixtures.find((f) => f.id === stageSelected);
  const st = S.show.stage;
  const size = stageSize(st);
  const picked = stageView ? idsOf(lightsPicked()) : new Set();
  const groups = S.show.fixtures.length ? `<div class="stage-groups">${groupBar(picked, { edit: true })}
      <p class="muted small">${picked.size > 1 ? `${lightCount(picked.size)} picked.` : 'Shift-click lights on the stage to pick several, then give them a name.'}</p></div>` : '';
  if (!fx) {
    el.innerHTML = `${groups}<div class="muted">Click a fixture to set its type, aim and beam width.</div>
      ${st.set ? `<h3>${st.set.from === 'MSP StageQ' ? 'Stage set' : 'From StageM'}</h3><p class="muted small"><b>${esc(st.set.name || 'Stage plot')}</b>: ${esc(describeSet(st.set))}. ${st.set.from === 'MSP StageQ' ? 'It comes with this show. To use your own stage, draw it in StageM and open the plot here.' : 'To change it, edit the plot in StageM and open it here again.'}</p><button data-set="remove">Remove the stage set</button>` : ''}
      <h3>Stage size</h3>
      <div class="grid col">
        <label>Width <span><input data-ss="w" type="number" min="2" max="60" step="0.5" value="${size.w}" class="num" /> m</span></label>
        <label>Depth <span><input data-ss="d" type="number" min="2" max="40" step="0.5" value="${size.d}" class="num" /> m</span></label>
        <label>Height <span><input data-ss="h" type="number" min="2" max="25" step="0.5" value="${size.h}" class="num" /> m</span></label>
      </div>
      <p class="muted small">${(st.trusses || []).length ? `${st.trusses.length} truss piece${st.trusses.length === 1 ? '' : 's'}. Click one to change it.` : 'Use <b>Add truss</b> to build your rig: box or triangle truss, pipes, towers, circles or a goalpost.'}</p>
      <p class="muted small">Used by the 3D view and for where moving heads land. To stand a light on the floor, drag it below the floor line in 2D (lower = further downstage) or choose <i>On the floor</i>. In 3D, drag a fixture to slide it across the stage, or Alt-drag (Option-drag) to raise it or lower it to the floor.</p>`;
    return;
  }
  const s = fx.stage;
  const mover = isMover(fx);
  const mount = s.mount || '';
  el.innerHTML = `${groups}
    <h3>${esc(fx.name)}</h3>
    <div class="muted small">DMX ${addrText(fx)}, ${esc(PROFILES[fx.profile]?.name || fx.profile)}${fx.model ? ` · ${esc(fx.model.name)}` : ''}</div>
    <div class="grid col">
      <label title="What kind of light it is. Each type looks like itself on the stage: washes soft, beams tight, gobos show their pattern…">Type <select data-sp="shape">${Object.entries(SHAPES).map(([k, n]) => `<option value="${k}" ${s.shape === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <label>Mounted <select data-sp="mount">
        <option value="" ${!mount && !onFloor(s, S.show.stage) ? 'selected' : ''}>Automatic (${mountOf(s, S.show.stage) === 'hang' ? 'hung' : 'on the floor'})</option>
        <option value="hang" ${mount === 'hang' ? 'selected' : ''}>Hung from the truss</option>
        <option value="floor" ${mount === 'floor' || onFloor(s, S.show.stage) ? 'selected' : ''}>On the floor</option></select></label>
      <label title="How far it is from the back wall (left) to the front edge of the stage (right)">Downstage <input data-sp="z" type="range" min="0" max="100" value="${Math.round(depthOf(s, S.show.stage) * 100)}" data-scale="${size.d / 100}" data-default="${mountOf(s, S.show.stage) === 'hang' ? 45 : 20}" /> <span>${Math.round(depthOf(s, S.show.stage) * size.d * 10) / 10} m</span></label>
      ${mover ? `
      <label title="Which way the beam goes with Pan at its centre value">Pan centre faces <select data-sp="rot">
        ${[[0, 'The audience'], [180, 'The back wall'], [-90, 'Stage left (audience view)'], [90, 'Stage right (audience view)']].map(([v, n]) => `<option value="${v}" ${Number(s.rot || 0) === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <label>Pan range <span><input data-sp="panRange" type="number" min="90" max="720" step="1" value="${panRange(fx)}" class="num" />°</span></label>
      <label>Tilt range <span><input data-sp="tiltRange" type="number" min="45" max="360" step="1" value="${tiltRange(fx)}" class="num" />°</span></label>
      <label><input type="checkbox" data-sp="invPan" ${s.invPan ? 'checked' : ''} /> Invert pan</label>
      <label><input type="checkbox" data-sp="invTilt" ${s.invTilt ? 'checked' : ''} /> Invert tilt</label>`
      : `
      <label>Lean left / right <input data-sp="angle" type="range" min="-70" max="70" data-default="0" value="${s.angle || 0}" /> <span>${s.angle || 0}°</span></label>
      <label>Tilt toward audience <input data-sp="pitch" type="range" min="-60" max="80" data-default="0" value="${s.pitch || 0}" /> <span>${s.pitch || 0}°</span></label>`}
      <label>Beam width <input data-sp="beam" type="range" min="20" max="250" data-default="100" data-unit="%" value="${Math.round((s.beam || 1) * 100)}" /></label>
    </div>
    ${sectionCount(fx) > 1 ? `${layoutControls(fx.layout, sectionCount(fx))}
    ${sameTypeAs(fx).some((f) => JSON.stringify(f.layout) !== JSON.stringify(fx.layout)) ? `<button data-bl-all title="Gives every light of this model and mode the same beam layout">Use on all ${sameTypeAs(fx).length} of these lights</button>` : ''}` : ''}
    <p class="muted small">${mover ? 'Moving heads aim with their Pan and Tilt channels. If one moves the wrong way on the real rig, tick Invert or change which way it faces. Aim them by dragging them (or their target ring) in the Scenes & FX preview or on the Live page.' : 'Fixed fixtures point straight down (or up, on the floor) until you lean or tilt them.'}</p>`;
}

// Backdrop photos are stored in the show file, so shrink them to a sensible size first.
function loadBackdrop(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const sc = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * sc); c.height = Math.round(img.naturalHeight * sc);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('bad image')); };
    img.src = url;
  });
}

// The stage views are the most expensive thing StageQ draws (and the 3D one keeps the graphics
// chip busy), so a view only redraws when: the DMX levels changed, its size or 2D/3D mode
// changed, the person is using the app (mouse, keys, edits: for a second afterwards), the
// look moves by itself (strobe, gobo spin, rays, haze), or a second has passed.
let stageBusyUntil = 0;
function stageNudge(ms = 1000) { stageBusyUntil = Math.max(stageBusyUntil, performance.now() + ms); }
function wireStageNudges() {
  for (const t of ['pointerdown', 'pointerup', 'wheel', 'keydown', 'keyup', 'input', 'change']) window.addEventListener(t, () => stageNudge(), { capture: true, passive: true });
  // Hovering only matters over a stage (highlights), or while dragging anything.
  window.addEventListener('pointermove', (e) => { if (e.buttons || (e.target.closest && e.target.closest('.stage-wrap'))) stageNudge(); }, { capture: true, passive: true });
  window.addEventListener('resize', () => stageNudge());
}
function stageNeedsDraw(dual, view, fixtures, frame) {
  const now = performance.now();
  const c = view.canvas;
  const shape = `${dual.mode}|${c.clientWidth}x${c.clientHeight}|${window.devicePixelRatio}|${fixtures.length}`;
  const last = dual.drawn;
  let same = !!last && last.shape === shape && last.frame.length === frame.length;
  if (same) for (let i = 0; i < frame.length; i++) if (frame[i] !== last.frame[i]) { same = false; break; }
  if (same && now >= stageBusyUntil && now - last.at < 1000 && !last.anim) return false;
  if (last && last.frame.length === frame.length) last.frame.set(frame);
  // Worked out once per drawn look, not every frame.
  dual.drawn = { shape, frame: last && last.frame.length === frame.length ? last.frame : Uint8Array.from(frame), at: now, anim: stageAnimates(fixtures, frame) };
  return true;
}

// A stage view that can switch between the 2D front view and the 3D view (per view, remembered on this computer).
function makeStageDual(v2, key, opts3d) {
  const canvas = v2.canvas;
  const wrap = document.createElement('div');
  wrap.className = 'stage-wrap';
  wrap.id = `${canvas.id}-wrap`;
  canvas.parentNode.insertBefore(wrap, canvas);
  wrap.appendChild(canvas);
  const c3 = document.createElement('canvas');
  c3.className = 'stage3d hidden';
  c3.id = `${canvas.id}-3d`;
  c3.title = 'Drag empty space to orbit, right-drag or Shift-drag to pan, scroll to zoom, double-click to reset';
  wrap.appendChild(c3);
  const bar = document.createElement('div');
  bar.className = 'view-toggle';
  bar.innerHTML = '<button data-m="2d" title="Front view (2D)">2D</button><button data-m="3d" title="3D view: orbit around the stage">3D</button><button data-m="reset" class="hidden" title="Back to the audience view (or double-click empty space)">↺</button>';
  wrap.appendChild(bar);
  let v3 = null;
  const dual = {
    v2, key, wrap,
    get v3() { return v3; },
    mode: localStorage.getItem(`msp-stage-mode-${key}`) === '3d' ? '3d' : '2d',
    refit() { localStorage.removeItem(`msp-3d-cam-${key}`); if (v3) v3.cam = null; }, // back to the audience view, for whatever stage is drawn next
    view() { return this.mode === '3d' && v3 && !v3.failed ? v3 : v2; },
    set(mode) {
      this.mode = mode;
      localStorage.setItem(`msp-stage-mode-${key}`, mode);
      if (mode === '3d' && !v3) v3 = new Stage3D(c3, { ...opts3d, key });
      if (v3) { v3.selected = v2.selected; v3.selectedId = v2.selectedId; }
      else v2.selected = v2.selected || new Set();
      canvas.classList.toggle('hidden', mode === '3d');
      c3.classList.toggle('hidden', mode !== '3d');
      $$('button', bar).forEach((b) => b.classList.toggle('on', b.dataset.m === mode));
      $('button[data-m="reset"]', bar).classList.toggle('hidden', mode !== '3d');
      if (v3 && v3.readoutEl && mode !== '3d') v3.readoutEl.style.display = 'none';
    },
    draw(fixtures, frame, stage) {
      if (this.mode === '3d' && v3) { v3.selectedId = key === 'stage' ? stageSelected : v3.selectedId; v3.selected = v2.selected; }
      // Skip the redraw when nothing on it can have changed (see stageNeedsDraw).
      const v = this.view();
      if (!stageNeedsDraw(this, v, fixtures, frame)) return;
      v.draw(fixtures, frame, stage);
      if (this.mode === '3d' && v3 && v3.failed) { this.set('2d'); toast("The 3D view isn't available on this computer's graphics", 'error'); }
    },
  };
  bar.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-m]'); if (!b) return;
    if (b.dataset.m === 'reset') { v3 && v3.resetView(); return; }
    dual.set(b.dataset.m);
  });
  dual.set(dual.mode);
  return dual;
}

// Time of day in the header (12 / 24-hour remembered on this computer; default follows the system).
// The playing clock: click to show elapsed or remaining time big (remembered on this computer).
function wirePlayClock() {
  const el = $('#clock'); if (!el) return;
  const title = () => { el.title = prefs.clockRemain ? 'Remaining time (click for elapsed)' : 'Elapsed time (click for remaining)'; el.classList.toggle('remain', !!prefs.clockRemain); };
  el.addEventListener('click', () => { prefs.clockRemain = !prefs.clockRemain; savePrefs(); title(); });
  title();
}

function startWallClock() {
  wirePlayClock();
  const el = $('#wallclock'); if (!el) return;
  const tick = () => {
    const now = new Date();
    const pref = localStorage.getItem('msp-clock-24');
    const opts = { hour: '2-digit', minute: '2-digit', second: '2-digit' };
    if (pref) opts.hour12 = pref === '12';
    setText($('#wall-time'), now.toLocaleTimeString([], opts));
    setText($('#wall-date'), now.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }));
  };
  el.addEventListener('click', () => {
    const is12 = new Intl.DateTimeFormat([], { hour: 'numeric', hour12: localStorage.getItem('msp-clock-24') ? localStorage.getItem('msp-clock-24') === '12' : undefined }).resolvedOptions().hour12;
    localStorage.setItem('msp-clock-24', is12 ? '24' : '12');
    tick();
  });
  tick();
  setInterval(tick, 250);
}

function wireStage() {
  stageView = new StageView($('#stage-canvas'), {
    editable: true,
    onSelect: (id) => { stageSelected = id; renderStageProps(); },
    onTruss: () => { stageSelected = null; if (stageView) stageView.labelSel = null; renderStageProps(); },
    onLabel: () => { stageSelected = null; renderStageProps(); },
    onLabelMove: ({ label, start }) => {
      const end = { x: label.x, y: label.y };
      Object.assign(label, { x: start.x, y: start.y });
      mutate(() => { const l = (S.show.stage.labels || []).find((x) => x.id === label.id); if (l) Object.assign(l, end); }, { render: false });
    },
    onTrussMove: ({ truss, start, fixtures, towers = [] }) => {
      const end = { ...truss }, ends = fixtures.map(({ fx }) => ({ ...fx.stage }));
      const towerEnds = towers.map((x) => ({ ...x.t }));
      Object.assign(truss, start);
      for (const x of towers) Object.assign(x.t, x.start);
      for (const { fx, start: fs } of fixtures) fx.stage = fs;
      mutate(() => {
        for (const e of [end, ...towerEnds]) { const t = (S.show.stage.trusses || []).find((x) => x.id === e.id); if (t) Object.assign(t, e); }
        fixtures.forEach(({ fx }, i) => { const f = S.show.fixtures.find((x) => x.id === fx.id); if (f) f.stage = ends[i]; });
      }, { render: false });
      renderStageProps();
    },
    onMove: (moves) => {
      const ends = moves.map(({ fx }) => ({ ...fx.stage }));
      for (const { fx, start } of moves) fx.stage = start;
      mutate(() => { moves.forEach(({ fx }, i) => { fx.stage = ends[i]; }); }, { render: false });
    },
  });
  miniStage = new StageView($('#mini-stage'));
  liveStage = new StageView($('#live-stage'), { onAim: aimLive });
  fxStage = new StageView($('#fx-stage'), { onAim: aimScene, onPick: pickSceneLight });
  const onMove3d = (moves) => {
    const ends = moves.map(({ fx }) => ({ ...fx.stage }));
    for (const { fx, start } of moves) fx.stage = start;
    mutate(() => { moves.forEach(({ fx }, i) => { fx.stage = ends[i]; }); }, { render: false });
    renderStageProps();
  };
  stageDual = makeStageDual(stageView, 'stage', { editable: true, onSelect: (id, ids) => { stageView.trussSel = null; stageView.labelSel = null; stageView.select(ids, id); }, onMove: onMove3d });
  miniDual = makeStageDual(miniStage, 'mini', {});
  liveDual = makeStageDual(liveStage, 'live', { onAim: aimLive });
  fxDual = makeStageDual(fxStage, 'fx', { onAim: aimScene, onPick: pickSceneLight });
  $('#fx-stage-3d').title = `Click a light to edit it. ${$('#fx-stage-3d').title}`;
  $('#fx-stage').addEventListener('dblclick', (e) => { if (!fxStage.lightAt(e)) $('#tabs button[data-tab="stage"]').click(); });
  $('#live-stage').addEventListener('dblclick', () => $('#tabs button[data-tab="stage"]').click());
  const setLiveBig = (big) => { $('#live-left').classList.toggle('big', big); if (resizer && prefs.panelSizes) { delete prefs.panelSizes['live-stage-top']; savePrefs(); resizer.apply(); } $('#live-stage-size').textContent = big ? 'Smaller' : 'Bigger'; localStorage.setItem('msp-live-stage-big', big ? '1' : '0'); };
  setLiveBig(localStorage.getItem('msp-live-stage-big') === '1');
  $('#live-stage-size').addEventListener('click', () => setLiveBig(!$('#live-left').classList.contains('big')));
  $('#mini-stage').addEventListener('dblclick', () => $('#tabs button[data-tab="stage"]').click());
  const tb = $('#stage-panel .toolbar');
  tb.addEventListener('input', (e) => {
    const st = S.show.stage;
    if (e.target.id === 'stage-bg') st.background = e.target.value;
    if (e.target.id === 'stage-floor') st.floor = e.target.value / 100;
    if (e.target.id === 'stage-haze') st.haze = e.target.value / 100;
    if (e.target.id === 'stage-wall') st.wall = e.target.value;
    if (e.target.id === 'stage-floortone') st.floorTone = e.target.value;
    markDirty();
  });
  tb.addEventListener('change', (e) => {
    if (e.target.id === 'stage-labels') { S.show.stage.showLabels = e.target.checked; markDirty(); }
    if (e.target.id === 'stage-set') { S.show.stage.showSet = e.target.checked; markDirty(); }
    if (e.target.id === 'stage-real') { S.show.stage.realistic = e.target.checked; markDirty(); }
    if (e.target.id === 'stage-backdrop-file') {
      const f = e.target.files && e.target.files[0]; e.target.value = '';
      if (f) loadBackdrop(f).then((url) => { mutate(() => { S.show.stage.backdrop = url; S.show.stage.realistic = true; }, { render: false }); renderStage(); })
        .catch(() => toast("That image couldn't be opened", 'error'));
    }
    if (e.target.id === 'stage-snap') { stageView.snap = e.target.checked; localStorage.setItem('msp-stage-snap', e.target.checked ? '1' : '0'); }
    if (e.target.id === 'stage-guides') { stageView.guides = e.target.checked; localStorage.setItem('msp-stage-guides', e.target.checked ? '1' : '0'); }
  });
  stageView.snap = $('#stage-snap').checked = localStorage.getItem('msp-stage-snap') === '1';
  stageView.guides = $('#stage-guides').checked = localStorage.getItem('msp-stage-guides') !== '0';
  const selectedOnStage = () => S.show.fixtures.filter((f) => f.stage && stageView.selected.has(f.id));
  const lineUp = (kind) => {
    const list = selectedOnStage();
    if (list.length < 2) { toast('Shift-click two or more fixtures first'); return; }
    mutate(() => {
      if (kind === 'row') { const y = list.reduce((a, f) => a + f.stage.y, 0) / list.length; list.forEach((f) => { f.stage.y = y; }); }
      if (kind === 'col') { const x = list.reduce((a, f) => a + f.stage.x, 0) / list.length; list.forEach((f) => { f.stage.x = x; }); }
      if (kind === 'space') {
        const sorted = [...list].sort((a, b) => a.stage.x - b.stage.x);
        const x0 = sorted[0].stage.x, x1 = sorted[sorted.length - 1].stage.x;
        if (x1 - x0 < 0.02) { // stacked in a column: space vertically instead
          const v = [...list].sort((a, b) => a.stage.y - b.stage.y);
          const y0 = v[0].stage.y, y1 = v[v.length - 1].stage.y;
          v.forEach((f, i) => { f.stage.y = y0 + ((y1 - y0) * i) / (v.length - 1); });
        } else sorted.forEach((f, i) => { f.stage.x = x0 + ((x1 - x0) * i) / (sorted.length - 1); });
      }
      if (stageView.snap) list.forEach((f) => { f.stage.x = Math.round(f.stage.x * STAGE_GRID) / STAGE_GRID; f.stage.y = Math.round(f.stage.y * STAGE_GRID) / STAGE_GRID; });
    }, { render: false });
  };
  $('#stage-align-row').addEventListener('click', () => lineUp('row'));
  $('#stage-align-col').addEventListener('click', () => lineUp('col'));
  $('#stage-distribute').addEventListener('click', () => lineUp('space'));
  $('#stage-backdrop').addEventListener('click', () => $('#stage-backdrop-file').click());
  $('#stage-backdrop-clear').addEventListener('click', () => { mutate(() => { S.show.stage.backdrop = ''; }, { render: false }); renderStage(); });
  $('#stage-arrange').addEventListener('click', () => {
    mutate(() => { for (const f of S.show.fixtures) delete f.stage; defaultPlacement(S.show.fixtures); }, { render: false });
  });
  $('#stage-add-text').addEventListener('click', () => {
    const l = { id: `lbl${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, text: 'Text', x: 0.5, y: 0.5, size: 0.045, color: '#f2f2ee' };
    mutate(() => { S.show.stage.labels = [...(S.show.stage.labels || []), l]; }, { render: false });
    selectLabel(l.id);
    setTimeout(() => { const i = $('#stage-props [data-lp="text"]'); if (i) { i.focus(); i.select(); } }, 30);
  });
  $('#stage-add-truss').addEventListener('change', (e) => {
    const type = e.target.value; e.target.value = '';
    if (!type) return;
    const st = S.show.stage;
    const add = type === 'goalpost' ? goalpost(st) : [newTruss(type, st)];
    mutate(() => { S.show.stage.trusses = [...(S.show.stage.trusses || []), ...add]; }, { render: false });
    selectTruss(add[add.length - 1].id);
  });
  $('#stage-props').addEventListener('click', (e) => {
    if (e.target.closest('button[data-set]')) { mutate(() => { delete S.show.stage.set; }, { render: false }); renderStage(); return; }
    const lb = e.target.closest('button[data-label]');
    if (lb) {
      const l = selectedLabel(); if (!l) return;
      if (lb.dataset.label === 'delete') { mutate(() => { S.show.stage.labels = S.show.stage.labels.filter((x) => x.id !== l.id); }, { render: false }); selectLabel(null); }
      else { const copy = { ...l, id: `lbl${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, y: Math.min(0.98, l.y + 0.08) }; mutate(() => { S.show.stage.labels.push(copy); }, { render: false }); selectLabel(copy.id); }
      return;
    }
    if (e.target.closest('[data-bl-all]')) {
      const fx = S.show.fixtures.find((f) => f.id === stageSelected); if (fx) setBeamLayout(sameTypeAs(fx), fx.layout);
      return;
    }
    const b = e.target.closest('button[data-truss]'); if (!b) return;
    const t = selectedTruss(); if (!t) return;
    if (b.dataset.truss === 'delete') {
      mutate(() => {
        S.show.stage.trusses = S.show.stage.trusses.filter((x) => x.id !== t.id);
        for (const f of S.show.fixtures) if (f.stage && f.stage.truss === t.id) delete f.stage.truss;
      }, { render: false });
      selectTruss(null);
    } else if (b.dataset.truss === 'dup') {
      const copy = { ...t, id: newTruss(t.type, S.show.stage).id };
      if (t.type === 'tower') copy.x = Math.min(0.98, t.x + 0.1); else copy.z = Math.min(1, t.z + 0.15);
      mutate(() => { S.show.stage.trusses.push(copy); }, { render: false });
      selectTruss(copy.id);
    }
  });
  $('#stage-props').addEventListener('input', (e) => {
    const lk = e.target.dataset.lp;
    if (lk) {
      const l = selectedLabel(); if (!l) return;
      if (lk === 'text') l.text = e.target.value.slice(0, 60);
      if (lk === 'size') l.size = Number(e.target.value) / 100;
      if (lk === 'color') l.color = e.target.value;
      if (lk === 'bold') l.bold = e.target.checked;
      markDirty();
      return;
    }
    const tk = e.target.dataset.tp;
    if (tk) {
      const t = selectedTruss(); if (!t) return;
      const v = Number(e.target.value), size = stageSize(S.show.stage), fl = S.show.stage.floor ?? 0.86;
      const label = (x) => { if (e.target.nextElementSibling) e.target.nextElementSibling.textContent = x; };
      if (tk === 'len' && v > 0) t.len = v;
      if (tk === 'h' && v > 0) t.h = v;
      if (tk === 'size') t.size = v / 100;
      if (tk === 'rot') { t.rot = v; label(`${v}°`); }
      if (tk === 'z') { t.z = v / 100; label(`${Math.round(t.z * size.d * 10) / 10} m`); }
      if (tk === 'x') t.x = v / 100;
      if (tk === 'height' && v >= 0) {
        // raise or lower it; the lights hung on it go with it
        const ny = Math.max(0.01, Math.min(fl - 0.01, fl * (1 - Math.min(v, size.h) / size.h)));
        const dy = ny - t.y; t.y = ny;
        for (const f of S.show.fixtures) if (f.stage && f.stage.truss === t.id) f.stage.y = Math.max(0.02, Math.min(fl, f.stage.y + dy));
      }
      markDirty();
      return;
    }
    const ss = e.target.dataset.ss;
    if (ss) {
      const v = Number(e.target.value);
      if (Number.isFinite(v) && v >= 1) { S.show.stage.size = { ...stageSize(S.show.stage), [ss]: v }; markDirty(); }
      return;
    }
    const fx = S.show.fixtures.find((f) => f.id === stageSelected);
    const k = e.target.dataset.sp;
    if (!fx || !k) return;
    const label = (t) => { if (e.target.nextElementSibling) e.target.nextElementSibling.textContent = t; };
    if (k === 'angle' || k === 'pitch') { fx.stage[k] = Number(e.target.value); label(`${e.target.value}°`); }
    if (k === 'beam') fx.stage.beam = Number(e.target.value) / 100;
    if (k === 'shape') fx.stage.shape = e.target.value;
    if (k === 'z' && onFloor(fx.stage, S.show.stage)) { const fl = S.show.stage.floor ?? 0.86; fx.stage.y = fl + Math.max(0.01, Number(e.target.value) / 100) * (1 - fl); }
    if (k === 'z') { fx.stage.z = Number(e.target.value) / 100; label(`${Math.round(fx.stage.z * stageSize(S.show.stage).d * 10) / 10} m`); }
    if (k === 'panRange' || k === 'tiltRange') { const v = Number(e.target.value); if (v >= 20) fx.stage[k] = v; }
    markDirty();
  });
  $('#stage-props').addEventListener('click', onGroupBarClick);
  $('#stage-props').addEventListener('change', (e) => {
    const fx = S.show.fixtures.find((f) => f.id === stageSelected);
    const k = e.target.dataset.sp;
    if (fx && e.target.dataset.bl) {
      const key = e.target.dataset.bl;
      setBeamLayout([fx], readLayout(fx.layout, sectionCount(fx), e.target));
      $(`#stage-props [data-bl="${key}"]`)?.focus();
      return;
    }
    if (!fx || !k) return;
    if (k === 'mount') {
      const fl = S.show.stage.floor ?? 0.86;
      const z = depthOf(fx.stage, S.show.stage);
      if (e.target.value === 'floor') { fx.stage.y = fl + Math.max(0.05, z) * (1 - fl); delete fx.stage.mount; } // stand it on the floor
      else if (e.target.value === 'hang') { if (fx.stage.y > fl - 0.25) { fx.stage.y = 0.14; fx.stage.z = z; } fx.stage.mount = 'hang'; }
      else delete fx.stage.mount;
    }
    else if (k === 'rot') fx.stage.rot = Number(e.target.value);
    else if (k === 'invPan' || k === 'invTilt') fx.stage[k] = e.target.checked;
    else return;
    markDirty(); renderStageProps();
  });
}

// ---------------------------------------------------------------- crash recovery + update alerts

function showBanner(id, html, actions) {
  const bar = $('#notice-bar');
  bar.dataset.id = id;
  bar.innerHTML = `${html}<div class="spacer"></div>${actions.map((a, i) => `<button data-i="${i}" class="${a.primary ? 'primary' : ''}">${esc(a.label)}</button>`).join('')}`;
  bar.classList.remove('hidden');
  bar.onclick = (e) => { const b = e.target.closest('button[data-i]'); if (!b) return; const a = actions[Number(b.dataset.i)]; bar.classList.add('hidden'); a.run && a.run(); };
}

// Counting how many computers use StageQ (src/usage-count.js). prefs.usageCount: true = yes,
// false = turned off, not set = notice not answered yet. Nothing is sent until the person has answered.
// The notice and the sending both wait while a cue is running, and the notice also waits for Perform mode to end.
async function usageTick() {
  if (IS_WEB || prefs.usageCount === false || S.runs.size) return;
  if (!(await window.msp.usageAvailable())) return;
  if (prefs.usageCount === true) { await window.msp.usagePing(); return; }
  const free = $('#notice-bar').classList.contains('hidden') && $('#help').classList.contains('hidden') && !(startScreen && startScreen.isOpen());
  if (!free || S.performing) return;
  showBanner('usage', '<b>Usage</b> <span>So we know how many computers use StageQ, it sends a random ID, its version and Mac or Windows about once a day. No names, no show details.</span>', [
    { label: 'OK', primary: true, run: () => setUsageCount(true) },
    { label: 'Turn off', run: () => setUsageCount(false) },
    { label: 'More about this', run: () => openHelp('usage') },
  ]);
}
function setUsageCount(on) {
  prefs.usageCount = on; savePrefs();
  const c = $('#pref-usageCount'); if (c) c.checked = on;
  if ($('#notice-bar').dataset.id === 'usage') $('#notice-bar').classList.add('hidden');
  if (on) usageTick(); else window.msp.usageOff();
}

function showRecovery(saved) {
  const when = new Date(saved.time || Date.now()).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' });
  const name = saved.filePath ? basename(saved.filePath) : 'Untitled show';
  showBanner('recovery', `<b>Recovered</b> <span>unsaved changes to <b>${esc(name)}</b> from ${esc(when)}. They aren't saved to the file yet.</span>`, [
    { label: 'Keep and save', primary: true, run: () => saveShow(false) },
    { label: 'Keep for now', run: () => {} },
    ...(saved.filePath ? [{ label: 'Open the last saved version', run: async () => {
      if (!(await askGoDark())) return showRecovery(saved);
      const data = await window.msp.readShow(saved.filePath);
      if (data) { backupNow('recovered'); loadShowData(data, saved.filePath); toast('Opened the last saved version. The recovered changes are in your backups.'); }
    } }] : []),
  ]);
}

const verParts = (v) => String(v || '').replace(/^v/, '').split(/[.-]/).slice(0, 3).map((n) => parseInt(n, 10) || 0);
function isNewer(a, b) { const x = verParts(a), y = verParts(b); for (let i = 0; i < 3; i++) { if (x[i] !== y[i]) return x[i] > y[i]; } return false; }
// Every new version starts as a beta and is later marked stable without a new build, so
// this compares with the newest stable version we know of: the one from when this was
// built, or the one the last update check found.
function isBeta() {
  const cur = window.msp.version;
  if (IS_WEB || !cur || !window.msp.stableVersion) return false;
  return isNewer(cur, window.msp.stableVersion) && isNewer(cur, localStorage.getItem('msp-stable-version') || window.msp.stableVersion);
}
const betaTag = () => (window.msp.test ? '<span class="beta-tag">Test</span>' : isBeta() ? '<span class="beta-tag">Beta</span>' : '');
function showVersion() {
  if (!window.msp.version) return;
  if ($('#sp-ver')) $('#sp-ver').textContent = `Version ${window.msp.version}${window.msp.test ? ' test' : isBeta() ? ' beta' : ''}`;
  if ($('#hdr-ver')) $('#hdr-ver').innerHTML = `v${esc(window.msp.version)}${betaTag()}`;
  if ($('#about-beta')) $('#about-beta').innerHTML = betaTag();
}
const DOWNLOAD_PAGE = 'https://mastersymp.github.io/msp-stage-q/';
const changeLog = (tag) => `${DOWNLOAD_PAGE}#${encodeURIComponent(tag)}`; // that version's notes on the download page

// Install update: the app downloads the new version itself (so a Mac doesn't need the
// Terminal / Open Anyway step), then restarts on it. Unsaved changes are offered a save first.
async function installUpdate() {
  if (!(await confirmDiscard())) return;
  const bar = $('#notice-bar');
  bar.dataset.id = 'updating';
  bar.innerHTML = '<b>Update</b> <span id="upd-text">Getting ready…</span><div class="upd-prog"><div id="upd-fill"></div></div>';
  bar.onclick = null;
  bar.classList.remove('hidden');
  const r = await window.msp.installUpdate(!!prefs.betaUpdates);
  if (r && r.ok) { $('#upd-text').textContent = `Installed ${r.version}. Restarting…`; return; }
  const err = (r && r.error) || 'Something went wrong.';
  showBanner('update', `<b>Update</b> <span>${esc(err)}</span>`, [
    { label: 'Try again', primary: true, run: () => installUpdate() },
    { label: 'Download page', run: () => window.msp.openExternal(DOWNLOAD_PAGE) },
    { label: 'Close', run: () => {} },
  ]);
}
function onUpdateProgress(p) {
  const t = $('#upd-text'), f = $('#upd-fill'); if (!t) return;
  if (p.phase === 'download') {
    const pct = p.total ? Math.round((p.received / p.total) * 100) : 0;
    t.textContent = `Downloading ${p.version}… ${pct}% (${(p.received / 1048576).toFixed(0)} of ${(p.total / 1048576).toFixed(0)} MB)`;
    if (f) f.style.width = `${pct}%`;
  } else if (p.phase === 'install') {
    t.textContent = `Installing ${p.version}. StageQ will restart in a moment…`;
    if (f) f.style.width = '100%';
  }
}

// People on stable are told once about each new beta; it only installs if they ask for betas.
function offerBeta(b, manual) {
  if (!b || prefs.betaUpdates || !isNewer(b.tag_name, window.msp.version)) return false;
  if (!manual && (S.runs.size || prefs.betaNotice === false || localStorage.getItem('msp-beta-told') === b.tag_name)) return false;
  localStorage.setItem('msp-beta-told', b.tag_name);
  showBanner('beta', `<span class="beta-tag">Beta</span> <span>StageQ ${esc(b.tag_name)} is ready to try. It has the newest features, but hasn't been through a real show yet.</span>`, [
    { label: 'Get beta updates', run: () => {
      prefs.betaUpdates = true; savePrefs();
      if ($('#pref-betaUpdates')) $('#pref-betaUpdates').checked = true;
      checkForUpdates(true);
    } },
    { label: "What's new", run: () => window.msp.openExternal(changeLog(b.tag_name)) },
    { label: 'Stay on stable', run: () => {} },
    { label: "Don't tell me about betas", run: () => { prefs.betaNotice = false; savePrefs(); toast('You can still turn on beta updates in Settings → About'); } },
  ]);
  return true;
}

async function checkForUpdates(manual) {
  if (IS_STORE) return null;
  const msg = (t) => { if ($('#update-msg')) $('#update-msg').textContent = t; };
  if (window.msp.test) { msg('This is a test version. It does not update.'); return null; }
  if (IS_WEB) {
    // StageQ GO: ask the download site which version is newest.
    msg('Checking…');
    const r = await window.msp.checkWebUpdate();
    if (!r) { msg('Could not check. Connect to the internet and try again.'); return null; }
    if (!r.newer) { msg(`You have the newest version (${r.current}).`); return r; }
    msg(`${r.latest} is available. Downloading…`);
    showBanner('update', `<b>Update</b> <span>StageQ GO ${esc(r.latest)} is available (you have ${esc(r.current)}).</span>`, [
      { label: S.runs.size ? 'Update after the show' : 'Update now', primary: true, run: () => { if (!S.runs.size || confirm('Audio is playing. Update and reload anyway?')) setTimeout(() => window.msp.reloadForUpdate(), 600); } },
      { label: 'Not now', run: () => {} },
    ]);
    return r;
  }
  msg('Checking…');
  try {
    const rel = await window.msp.latestRelease(!!prefs.betaUpdates);
    if (!rel || rel.error) throw new Error(rel ? rel.error : 'no answer');
    const cur = window.msp.version || '0.0.0';
    if (rel.stable) { localStorage.setItem('msp-stable-version', rel.stable); showVersion(); }
    const kind = rel.prerelease ? ' beta' : '';
    if (isNewer(rel.tag_name, cur)) {
      msg(`${rel.tag_name}${kind} is available.`);
      if (!manual && localStorage.getItem('msp-update-skip') === rel.tag_name) return rel;
      showBanner('update', `<b>Update</b> <span>MSP StageQ ${esc(rel.tag_name)}${kind} is available (you have v${esc(cur)}).</span>`, [
        { label: 'Install update', primary: true, run: () => installUpdate() },
        { label: 'Download page', run: () => window.msp.openExternal(DOWNLOAD_PAGE) },
        { label: "What's new", run: () => window.msp.openExternal(changeLog(rel.tag_name)) },
        { label: 'Not now', run: () => {} },
        { label: 'Skip this version', run: () => localStorage.setItem('msp-update-skip', rel.tag_name) },
      ]);
    } else {
      const t = isBeta() && !prefs.betaUpdates ? `You have a beta (v${cur}). The stable version is ${rel.stable}` : `You're up to date (v${cur}${isBeta() ? ' beta' : ''})`;
      msg(`${t}.`);
      if (manual) toast(t);
      offerBeta(rel.newestBeta, manual);
    }
    return rel;
  } catch (e) {
    msg("Couldn't check (no internet?).");
    if (manual) toast("Couldn't check for updates. Are you online?", 'error');
    return null;
  }
}

// ---------------------------------------------------------------- right-click menu

function openMenu(x, y, items) {
  const m = $('#ctxmenu');
  m.innerHTML = items.map((it, i) => {
    if (it === '-') return '<hr />';
    if (it.header) return `<div class="hd">${esc(it.header)}</div>`;
    return `<button data-i="${i}" ${it.disabled ? 'disabled' : ''} class="${it.danger ? 'danger' : ''}"><span class="ck">${it.checked ? '✓' : ''}</span>${it.swatch !== undefined ? `<span class="msw ${it.swatch ? '' : 'none'}" style="${it.swatch ? `background:${it.swatch}` : ''}"></span>` : ''}${esc(it.label)}${it.key ? `<span class="kb">${esc(it.key)}</span>` : ''}</button>`;
  }).join('');
  m.classList.remove('hidden');
  const r = m.getBoundingClientRect();
  m.style.left = `${Math.min(x, window.innerWidth - r.width - 6)}px`;
  m.style.top = `${Math.min(y, window.innerHeight - r.height - 6)}px`;
  m.onclick = (e) => {
    const b = e.target.closest('button[data-i]'); if (!b) return;
    closeMenu();
    items[Number(b.dataset.i)].run();
  };
}
function closeMenu() { $('#ctxmenu').classList.add('hidden'); catchUpPanels(); }

function duplicateCue(c) {
  mutate(() => {
    const copy = JSON.parse(JSON.stringify(c));
    copy.id = uid('cue'); copy.number = nextCueNumber(); copy.name = `${c.name} copy`;
    (copy.events || []).forEach((e) => { e.id = uid('ev'); });
    cues().splice(cueIndex(c.id) + 1, 0, copy);
    S.selectedCueId = copy.id; S.standbyEnd = false;
  });
}

function cueMenu(e, c) {
  const k = (id) => (keymap[id] && keymap[id][0] ? formatCombo(keymap[id][0], IS_MAC) : '');
  const audioCue = c.type === 'audio';
  const playing = S.runs.has(c.id);
  const items = [
    { label: playing ? 'Restart now' : 'Fire now', run: () => fireCue(c) },
    ...(hasTimeline(c) && !S.performing ? [{ label: 'Play from cursor', run: () => fireCue(c, S.cursor.get(c.id) || 0), disabled: !(S.cursor.get(c.id) > 0) }] : []),
    ...(playing ? [{ label: S.runs.get(c.id).paused ? 'Resume this cue' : 'Pause this cue', key: k('pauseCue'), run: () => togglePauseCue(c) }] : []),
    ...(playing ? [{ label: 'Stop this cue', key: k('stopCue'), run: () => stopCue(c) }] : []),
    ...(playing && S.runs.get(c.id).count - audio.state(S.runs.get(c.id)).pass > 1 ? [{ label: `End loop (finish this time through)${k('endLoop') ? `\t${k('endLoop')}` : ''}`, run: () => endLoop(c) }] : []),
    { label: 'Set as standby', run: () => { S.selectedCueId = c.id; S.standbyEnd = false; renderAll(); } },
    // Perform: just the items above, which run the show.
    ...(S.performing ? [] : cueEditItems(c, k)),
  ];
  openMenu(e.clientX, e.clientY, items);
}
// The rest of the cue's right-click menu: everything that changes the show.
function cueEditItems(c, k) {
  const i = cueIndex(c.id), audioCue = c.type === 'audio';
  return [
    '-',
    { label: 'Change number', run: () => editCueNumber(c) },
    { label: 'Number all cues 1, 2, 3…', run: () => { if (confirm('Number every cue 1, 2, 3… in list order? (Undo puts the old numbers back.)')) renumberCues(); } },
    { label: 'Rename', run: () => { S.selectedCueId = c.id; renderAll(); setTimeout(() => { const inp = $('#inspector .cname'); if (inp) { if (prefs.inspectorPos === 'swap') setTlView('info'); inp.focus(); inp.select(); } }, 30); } },
    { label: 'Duplicate', key: k('duplicateCue'), run: () => duplicateCue(c) },
    { header: 'Colour' },
    ...CUE_COLORS.map(([hex, name]) => ({ label: name, swatch: hex, checked: (c.color || '') === hex, run: () => setCueColor(c, hex) })),
    '-',
    ...(audioCue ? [
      { label: 'Replace file…', run: async () => { const [p] = await window.msp.openAudioDialog(); if (p) { mutate(() => { c.file = p; c.duration = 0; }); ensureLoaded(c); } } },
      ...(IS_WEB ? [] : [{ label: IS_MAC ? 'Show in Finder' : 'Show in Explorer', run: () => window.msp.reveal(c.file) }]),
      { label: 'Loop', checked: !!c.loop, run: () => { mutate(() => { c.loop = !c.loop; }); const r = S.runs.get(c.id); if (r) audio.setLoop(r, c); } },
      { label: 'Send SMPTE timecode', checked: !!c.timecode?.enabled, run: () => mutate(() => { c.timecode = { ...(c.timecode || {}), enabled: !c.timecode?.enabled }; }) },
    ] : []),
    ...(isTimed(c) ? [{ label: 'Loop', checked: !!c.loop, run: () => { mutate(() => { c.loop = !c.loop; }); const r = S.runs.get(c.id); if (r) audio.setLoop(r, c); } }] : []),
    ...(hasTimeline(c) ? [
      { label: 'Clear automation', disabled: !(c.volAuto || []).length && !(c.lightAuto || []).length, run: () => { if (confirm(`Remove the ${audioCue ? 'volume and ' : ''}lighting automation from "${c.name}"?`)) { mutate(() => { delete c.volAuto; delete c.lightAuto; }); syncRunVolume(c); } } },
      { label: 'Clear lighting timeline', disabled: !(c.events || []).length, run: () => { if (confirm(`Remove all ${c.events.length} lighting markers from "${c.name}"?`)) mutate(() => { c.events = []; S.selectedEventId = null; }); } },
    ] : []),
    '-',
    { header: 'Then' },
    ...[['none', 'Wait for GO'], ['continue', 'Auto-continue (with next)'], ['follow', 'Auto-follow (after this)']]
      .map(([v, n]) => ({ label: n, checked: (c.follow || 'none') === v, run: () => mutate(() => { c.follow = v; }) })),
    '-',
    { header: 'Insert after' },
    { label: 'Audio cue…', run: async () => { S.selectedCueId = c.id; addAudioFiles(await window.msp.openAudioDialog()); } },
    { label: 'Light cue', run: () => { S.selectedCueId = c.id; addLightCue(); } },
    { label: 'Stop cue', run: () => { S.selectedCueId = c.id; addStopCue(); } },
    { label: 'Pause cue', run: () => { S.selectedCueId = c.id; addStopCue({ type: 'pause' }); } },
    { label: 'Resume cue', run: () => { S.selectedCueId = c.id; addStopCue({ type: 'resume' }); } },
    ...(hasTimeline(c) ? [
      { label: `Stop cue for "${c.name}"`, run: () => { S.selectedCueId = c.id; addStopCue({ target: c.id }); } },
      { label: `Pause cue for "${c.name}"`, run: () => { S.selectedCueId = c.id; addStopCue({ type: 'pause', target: c.id }); } },
      { label: `Resume cue for "${c.name}"`, run: () => { S.selectedCueId = c.id; addStopCue({ type: 'resume', target: c.id }); } },
    ] : []),
    '-',
    { label: 'Move up', key: k('moveCueUp'), disabled: i <= 0, run: () => { S.selectedCueId = c.id; moveSelectedCue(-1); } },
    { label: 'Move down', key: k('moveCueDown'), disabled: i >= cues().length - 1, run: () => { S.selectedCueId = c.id; moveSelectedCue(1); } },
    { label: 'Delete', danger: true, key: k('deleteItem'), run: () => { S.selectedCueId = c.id; deleteSelectedCue(); } },
  ];
}

function emptyListMenu(e) {
  openMenu(e.clientX, e.clientY, [
    { label: 'Add audio cue…', run: async () => addAudioFiles(await window.msp.openAudioDialog()) },
    { label: 'Add light cue', run: addLightCue },
    { label: 'Add stop cue', run: () => addStopCue() },
    { label: 'Add pause cue', run: () => addStopCue({ type: 'pause' }) },
    { label: 'Add resume cue', run: () => addStopCue({ type: 'resume' }) },
  ]);
}

// ---------------------------------------------------------------- cue info placement (per computer)

let tlView = 'wave';
function applyInspectorPos() {
  let pos = ['under', 'swap', 'side'].includes(prefs.inspectorPos) ? prefs.inspectorPos : 'swap';
  const chosen = pos;
  // With the timeline hidden, cue info runs full width along the bottom (as it does under the
  // waveform) so it doesn't vanish with it. "Beside the cue list" stays where it is.
  if (panelHidden('timeline-panel') && pos !== 'side') pos = 'bottom';
  const insp = $('#inspector');
  $(`#insp-slot-${pos}`).appendChild(insp);
  document.body.classList.remove('insp-under', 'insp-swap', 'insp-side', 'insp-bottom');
  document.body.classList.add(`insp-${pos}`);
  $('#insp-pos').value = chosen;
  if ($('#pref-inspectorPos')) $('#pref-inspectorPos').value = chosen;
  // the older layouts show the cue info elsewhere, so there's no Cue info button here
  $('#tl-view').classList.toggle('hidden', pos !== 'swap' && IS_WEB);
  $('#tl-view [data-view="info"]').classList.toggle('hidden', pos !== 'swap');
  setTlView(pos === 'swap' || tlView !== 'info' ? tlView : 'wave');  if (resizer) resizer.apply();
}
function setTlView(v) {
  tlView = v;
  $('#timeline-panel').classList.toggle('view-info', v === 'info');
  $('#timeline-panel').classList.toggle('view-auto', v === 'auto');
  const hint = $('#tl-hint'); hint.dataset.wave = hint.dataset.wave || hint.textContent;
  hint.textContent = v === 'auto' ? 'Double-click to add a point · drag points · double-click a point to type its value · right-click for more' : hint.dataset.wave;
  $$('#tl-view button').forEach((b) => b.classList.toggle('on', b.dataset.view === v));
  if (timeline && v !== 'info') { renderTimelinePanel(); requestAnimationFrame(() => timeline.draw()); }
}
// ---------------------------------------------------------------- show / hide panels (per page, remembered on this computer)
const PANELS = {
  show: [['cuelist-panel', 'Cue list'], ['inspector', 'Cue info'], ['mini-stage-panel', 'Stage view'], ['timeline-panel', 'Lighting timeline']],
  live: [['live-panel', 'Buttons'], ['live-stage-panel', 'Stage view'], ['live-side', 'Side panel']],
  scenes: [['scene-list-panel', 'List'], ['scene-editor', 'Editor'], ['fx-stage-panel', 'Stage preview'], ['fx-sandbox-panel', 'Sandbox']],
  stage: [['stage-toolbar', 'Toolbar'], ['stage-panel', 'Stage view'], ['stage-props', 'Properties']],
};
const panelHidden = (id) => (id === 'mini-stage-panel' ? prefs.showStage === false : (prefs.hiddenPanels || []).includes(id));
function setPanelHidden(id, hidden) {
  if (id === 'mini-stage-panel') prefs.showStage = !hidden;
  else prefs.hiddenPanels = [...new Set([...(prefs.hiddenPanels || []).filter((x) => x !== id), ...(hidden ? [id] : [])])];
  savePrefs();
  applyPanels();
}
// One tap hides the bottom panel (waveform + cue info) so the cue list fills the page.
function setBottomPanelHidden(hidden) {
  prefs.hiddenPanels = [...new Set([...(prefs.hiddenPanels || []).filter((x) => x !== 'timeline-panel' && x !== 'inspector'), ...(hidden ? ['timeline-panel', 'inspector'] : [])])];
  savePrefs();
  applyPanels();
}
function applyPanels() {
  if ($('#inspector') && typeof applyInspectorPos === 'function' && !applyPanels.busy) { applyPanels.busy = true; try { applyInspectorPos(); } finally { applyPanels.busy = false; } }
  for (const list of Object.values(PANELS)) for (const [id] of list) { const el = document.getElementById(id); if (el) el.classList.toggle('panel-off', panelHidden(id)); }
  // a column with nothing left in it goes too, so the rest can use the room
  for (const id of ['right-col', 'show-top', 'live-left', 'live-right', 'fx-right']) {
    const el = document.getElementById(id); if (!el) continue;
    const kids = [...el.querySelectorAll('.panel')];
    el.classList.toggle('panel-off', kids.length > 0 && kids.every((k) => k.closest('.panel-off')  && k.closest('.panel-off') !== el));
  }
  document.body.classList.toggle('no-stage', prefs.showStage === false);
  if ($('#show-stage-toggle')) $('#show-stage-toggle').checked = prefs.showStage !== false;
  if ($('#pref-showStage')) $('#pref-showStage').checked = prefs.showStage !== false;
  if (!$('#panels-menu').classList.contains('hidden')) renderPanelsMenu();
  if ($('#tl-show')) $('#tl-show').classList.toggle('hidden', !panelHidden('timeline-panel'));
  if (resizer) resizer.apply();
  window.dispatchEvent(new Event('resize'));
}
const currentTab = () => ($('#tabs button.active[data-tab]') || {}).dataset?.tab || 'show';
function renderPanelsMenu() {
  const list = PANELS[currentTab()];
  $('#panels-menu').innerHTML = list
    ? `<div class="pm-title">Panels on this page</div>${list.map(([id, name]) => `<label><input type="checkbox" data-panel="${id}" ${panelHidden(id) ? '' : 'checked'}/> ${esc(name)}</label>`).join('')}
       <button class="link" data-act="all">Show all</button>
       <button class="link" data-act="sizes" title="Put every panel back to its usual size">Reset panel sizes</button>
       <div class="muted small">Drag the gaps between panels to resize them.</div>`
    : '<div class="muted small">This page has just one panel.</div>';
}
function wirePanels() {
  const menu = $('#panels-menu');
  $('#panels-btn').addEventListener('click', (e) => {
    e.stopPropagation();
    const open = menu.classList.toggle('hidden') === false;
    if (open) { renderPanelsMenu(); const r = $('#panels-btn').getBoundingClientRect(); menu.style.top = `${r.bottom + 4}px`; menu.style.right = `${Math.max(8, window.innerWidth - r.right)}px`; }
  });
  $('#tl-hide').addEventListener('click', () => setBottomPanelHidden(true));
  $('#tl-show').addEventListener('click', () => setBottomPanelHidden(false));
  menu.addEventListener('click', (e) => e.stopPropagation());
  menu.addEventListener('change', (e) => { const id = e.target.dataset.panel; if (id) setPanelHidden(id, !e.target.checked); });
  menu.addEventListener('click', (e) => {
    if (e.target.dataset.act === 'sizes') { prefs.panelSizes = {}; savePrefs(); applyPanels(); return; }
    if (e.target.dataset.act !== 'all') return;
    for (const [id] of PANELS[currentTab()] || []) if (panelHidden(id)) { if (id === 'mini-stage-panel') prefs.showStage = true; else prefs.hiddenPanels = (prefs.hiddenPanels || []).filter((x) => x !== id); }
    savePrefs(); applyPanels();
  });
  document.addEventListener('click', () => menu.classList.add('hidden'));
  $$('#tabs button[data-tab]').forEach((b) => b.addEventListener('click', () => { menu.classList.add('hidden'); requestAnimationFrame(() => resizer && resizer.apply()); }));
  resizer = new PanelResizer({ get: () => prefs.panelSizes || {}, set: (z) => { prefs.panelSizes = z; savePrefs(); } });
  applyPanels();
}

function applyShowStage() {
  applyPanels();
  document.body.classList.toggle('no-stage', prefs.showStage === false);
  $('#show-stage-toggle').checked = prefs.showStage !== false;
  if ($('#pref-showStage')) $('#pref-showStage').checked = prefs.showStage !== false;
}
function setInspectorPos(pos) { prefs.inspectorPos = pos; savePrefs(); applyInspectorPos(); }

// ---------------------------------------------------------------- Edit / Perform (renderer/perform.js)

let performPanel = null;
function lockedToast() { toast('Editing is locked in Perform. Hold Edit for a second to unlock.'); }

function setPerform(on) {
  if (on === S.performing) return;
  if (on) {
    if (S.sandbox) { toast('You are in the sandbox. Choose Keep changes or Throw away first, then switch to Perform.', 'error'); return; }
    if (asksFirst(() => setPerform(true))) return;
    if (document.activeElement) document.activeElement.blur(); // finishes anything being typed
    closeMenu();
    $('#panels-menu').classList.add('hidden');
    // Put down everything that was part-way through being edited, including edit previews that drive the rig.
    capturing = null; liveCapture = null; midi.learn = null;
    S.record = false; S.liveEdit = false; S.sceneLive = false;
    if (S.preview) setPreview(false);
  }
  S.performing = on;
  document.body.classList.toggle('performing', on);
  $('#mode-edit').classList.toggle('on', !on); $('#mode-edit').setAttribute('aria-pressed', String(!on));
  $('#mode-perform').classList.toggle('on', on); $('#mode-perform').setAttribute('aria-pressed', String(on));
  $('#mode-edit').title = on ? 'Hold for a second to unlock editing' : 'Editing is on';
  if (on && !PERFORM_TABS.has(currentTab())) showTab('show'); // draws everything
  else renderAll();
  applyPanels();
}

function wirePerform() {
  performPanel = new PerformPanel($('#perform-panel'), { formatTime, onRide: (run, db) => audio.setRide(run, db) });
  $('#mode-perform').addEventListener('click', (e) => { e.currentTarget.blur(); setPerform(true); });
  // One click locks; unlocking takes a one-second hold, so a stray click can't do it mid-show.
  wireHold($('#mode-edit'), { enabled: () => S.performing, onDone: () => setPerform(false), onShort: lockedToast });
}

function tickPerform() {
  if (!$('#tab-show').classList.contains('active')) return;
  performPanel.tick([...S.runs.values()].map((run) => ({ run, cue: cueById(run.cueId), ...audio.state(run) })).filter((x) => x.cue));
}

// ---------------------------------------------------------------- appearance (per computer, not per show)

function uiTheme() { return localStorage.getItem('msp-theme') || 'system'; }
function setUiTheme(v) {
  localStorage.setItem('msp-theme', v);
  if (v === 'system') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = v;
}

// ---------------------------------------------------------------- report a bug

function bugDmxText() {
  if (!anyOutput()) return 'off';
  return outputs().map((o, i) => {
    const x = outStatus(S.dmxStatus, i);
    const text = !o.type || o.type === 'none' ? 'off' : `${outName(S.dmxStatus, i)}${x && x.connected ? ' (connected)' : ` (not connected${x && x.error ? `: ${x.error}` : ''})`}`;
    return universeCount() > 1 ? `universe ${i + 1}: ${text}` : text;
  }).join(', ');
}
const bugOpts = () => ({ what: $('#bug-what').value, contact: $('#bug-contact').value, includeLog: $('#bug-log').checked, dmx: bugDmxText() });
async function refreshBugPreview() {
  const r = await window.msp.bugPreview(bugOpts());
  $('#bug-preview').textContent = r.text;
  $('#bug-send').classList.toggle('hidden', !r.canSend);
  if (!r.canSend && !$('#bug-msg').textContent) $('#bug-msg').textContent = "Sending isn't set up in this version yet. Use Copy report and send it to MSP another way.";
  return r.text;
}
function openBugReport() {
  if (!$('#help').classList.contains('hidden')) closeHelp();
  $('#bug-msg').textContent = '';
  $('#bug-send').disabled = false;
  $('#bug-dlg').classList.remove('hidden');
  refreshBugPreview();
  setTimeout(() => $('#bug-what').focus(), 30);
}
function closeBugReport() { $('#bug-dlg').classList.add('hidden'); }
function wireBugReport() {
  let t = null;
  const later = () => { clearTimeout(t); t = setTimeout(refreshBugPreview, 250); };
  $('#bug-what').addEventListener('input', later);
  $('#bug-contact').addEventListener('input', later);
  $('#bug-log').addEventListener('change', refreshBugPreview);
  $('#bug-close').addEventListener('click', closeBugReport);
  $('#bug-dlg').addEventListener('click', (e) => { if (e.target.id === 'bug-dlg') closeBugReport(); });
  $('#bug-reveal').addEventListener('click', () => window.msp.revealLog());
  $('#bug-copy').addEventListener('click', async () => { await window.msp.bugCopy(await refreshBugPreview()); $('#bug-msg').textContent = 'Copied.'; });
  $('#bug-send').addEventListener('click', async () => {
    if (!$('#bug-what').value.trim()) { $('#bug-msg').textContent = 'Please say what happened first.'; $('#bug-what').focus(); return; }
    const btn = $('#bug-send');
    btn.disabled = true; $('#bug-msg').textContent = 'Sending…';
    const r = await window.msp.bugSend(bugOpts());
    if (r && r.ok) {
      $('#bug-msg').textContent = '';
      closeBugReport();
      $('#bug-what').value = '';
      toast('Bug report sent. Thank you!');
    } else {
      btn.disabled = false;
      $('#bug-msg').textContent = `Not sent: ${(r && r.error) || 'something went wrong'}. You can try again, or use Copy report.`;
    }
  });
  // Errors in the window go to the log too (a few per minute at most).
  let n = 0, since = Date.now();
  const note = (msg) => { if (Date.now() - since > 60000) { n = 0; since = Date.now(); } if (++n <= 20) window.msp.log('error', 'script', msg); };
  window.addEventListener('error', (e) => note(`${e.message} at ${(e.filename || '').split('/').pop()}:${e.lineno}`));
  window.addEventListener('unhandledrejection', (e) => note(`unhandled: ${(e.reason && (e.reason.stack || e.reason.message)) || e.reason}`));
}

// ---------------------------------------------------------------- boot

async function boot() {
  showVersion();
  setUiTheme(uiTheme());
  audio = new AudioEngine();
  wireEvents();
  wireStage();
  startWallClock();
  watchDeviceLists();
  wireStageNudges();
  wireLive();
  if (window.msp.onUpdateProgress) window.msp.onUpdateProgress(onUpdateProgress);
  wireKnobs();
  wirePanels();
  wirePerform();
  wireValueEditing();
  wireDmxMenu();
  wireBugReport();
  if (!IS_WEB) wireTestDialog();
  wireStartScreen();
  let restored = false, recovered = false;
  let showStart = false;
  // A show double-clicked in Finder / Explorer to start StageQ.
  const launchFile = window.msp.launchFile ? await window.msp.launchFile().catch(() => null) : null;
  try {
    const saved = JSON.parse(localStorage.getItem('msp-autosave') || 'null');
    const usable = saved && saved.show && saved.show.format === 'msp-show';
    if (usable && (saved.dirty || saved.draft)) {
      // Unsaved changes from last time (crash, power cut, force quit): recover them.
      // These come from this computer, so they open even if the show's drive isn't connected.
      loadShowData(saved.show, saved.filePath);
      S.dirty = !!saved.dirty;
      const kind = Object.hasOwn(KINDS, saved.draft?.kind) && saved.draft.kind;
      const item = kind && tidyShow({ [kind]: [saved.draft.item] })[kind][0];
      if (item && S.show[kind].some((x) => x.id === item.id)) { S.draft = { kind, item }; showDraft(); }
      updateTitle();
      showRecovery(saved);
      restored = recovered = true;
    } else if (launchFile) {
      const r = await openShowPath(launchFile, { ask: false });
      restored = !!r.ok;
      if (!r.ok) { toast(`Could not open ${basename(launchFile)}`, 'error'); showStart = !!startScreen; }
    } else if (startScreen && prefs.startScreen !== false) {
      // Pick a recent show or start a new one, rather than reopening the last one
      // (which may be on a drive that isn't plugged in).
      showStart = true;
    } else if (saved && saved.filePath && (await window.msp.fileExists(saved.filePath))) {
      const data = await window.msp.readShow(saved.filePath);
      if (data && data.format === 'msp-show') { loadShowData(data, saved.filePath); restored = true; }
    }
    if (!restored && usable) { loadShowData(saved.show, saved.filePath); restored = true; }
  } catch (e) { console.warn(e); }
  if (!restored) loadShowData(newShow(), null);
  if (showStart) startScreen.show();
  if (!recovered) lastBackupJson = JSON.stringify(S.show); // recovered changes aren't in the backups yet
  setInterval(() => { if (S.dirty || lookPending()) backupNow('timer'); }, 60 * 1000 * 0.25); // checks often, writes per the chosen interval
  if (prefs.checkUpdates !== false) setTimeout(() => checkForUpdates(false), 4000);
  if (!IS_WEB) setInterval(usageTick, 60 * 1000);
  if (IS_WEB) wireWeb();
  setInterval(lightingTick, 1000 / 60);
  startMidi();
  startChase();
  window.msp.onRemoteCmd(onRemoteCommand);
  window.msp.onRemoteClients((clients, change) => {
    remote.clients = clients || [];
    if (change && change.joined) { toast(`Remote connected: ${change.joined}`); lastRemoteJson = ''; pushRemoteState(); lastRemoteStage = ''; pushRemoteStage(true); }
    if (change && change.left) { dropHolds(`remote ${change.id}`); toast(`Remote disconnected: ${change.left}`); }
    refreshRemoteSection();
  });
  if (prefs.remoteOn) startRemote();
  setInterval(pushRemoteState, 125);
  setInterval(pushRemoteStage, 66);
  setInterval(() => { if ($('#tab-settings').classList.contains('active')) refreshChaseStatus(); }, 250);
  setInterval(async () => { if (anyOutput()) { S.dmxStatus = await window.msp.dmxStatus(); updateOutStatus(); } }, 2000);
  requestAnimationFrame(uiLoop);
  // Splash: a moment on screen (shorter in StageQ GO), click or tap to skip.
  const splashMs = prefs.splash ? (IS_WEB ? 2400 : 3000) : 0;
  const bar = $('#splash .sp-load i'); if (bar && splashMs) bar.style.animationDuration = `${splashMs - 400}ms`; // the bar fills just as it goes
  const hideSplash = () => { const sp = $('#splash'); if (!sp || sp.classList.contains('hide')) return; sp.classList.add('hide'); setTimeout(() => sp.remove(), 600); };
  $('#splash')?.addEventListener('pointerdown', hideSplash);
  setTimeout(hideSplash, splashMs);
  if (!prefs.seenHelp) setTimeout(() => { openHelp(); prefs.seenHelp = true; savePrefs(); }, splashMs + 200);
  // Browsers start AudioContext suspended until a user gesture.
  const resume = () => { if (audio.ctx.state !== 'running') audio.ctx.resume(); };
  window.addEventListener('mousedown', resume);
  window.addEventListener('keydown', resume);
}

// ---------------------------------------------------------------- tablet (web app) only

let phone = null; // StageQ GO on a phone (renderer/phone.js)
function wireWeb() {
  // No menu bar on a tablet: the File button holds what the menu bar does on a computer.
  $('#file-btn').addEventListener('click', (e) => {
    e.stopPropagation();
    const r = e.currentTarget.getBoundingClientRect();
    openWebFileMenu(r.left, r.bottom + 4);
  });
  function openWebFileMenu(x, y) {
    openMenu(x, y, [
      { label: 'New show', run: () => onMenu('new') },
      { label: 'Open show and audio from Files…', run: () => onMenu('open') },
      { label: 'Open a show on this tablet…', run: async () => { if (!(await confirmDiscard())) return; const r2 = await window.msp.openStoredShow(); if (r2 && r2.data) loadShowData(r2.data, r2.path); } },
      '-',
      { label: 'Save', run: () => onMenu('save') },
      { label: 'Save As…', run: () => onMenu('save-as') },
      { label: 'Export show file to Files…', run: () => window.msp.exportShow(S.filePath ? stripExt(basename(S.filePath)) : 'Untitled show', S.show) },
      '-',
      { label: 'Add audio cues…', run: () => onMenu('add-audio') },
      { label: 'Restore from backup…', run: () => onMenu('restore-backup') },
    ]);
  }
  $('#remote-btn').addEventListener('click', () => { showTab('settings'); setTimeout(() => $('#set-remote')?.scrollIntoView(), 50); });
  // Phones: a Perform screen like StageQ Remote, everything else in a sidebar (renderer/phone.js).
  import('./phone.js').then(({ initPhone }) => {
    phone = initPhone({
      stateJson: remoteStateJson,
      command: (c) => onRemoteCommand(c, 'this phone'),
      showTab,
      openFileMenu: (anchor) => { const r = anchor.getBoundingClientRect(); openWebFileMenu(r.left, r.bottom + 4); },
      openHelp: () => openHelp(),
      onEnter: () => setPerform(false), // a phone has its own Perform screen
      onLeave: () => showTab('show'),
    });
  }).catch((e) => window.msp.log && window.msp.log('warn', 'phone', String(e)));
  // Tap anywhere to let audio start (browsers keep sound off until the first touch).
  const resume = () => { if (audio.ctx.state !== 'running') audio.ctx.resume(); };
  window.addEventListener('touchend', resume, { passive: true });
  window.addEventListener('pointerdown', resume, { passive: true });
  // iPad: tell them once about the silent switch, in case this iPad's Safari is too old to
  // play through it (StageQ GO asks to play like a music app; see web-platform.js).
  if (window.msp.ios && !localStorage.getItem('stageq-silent-tip')) {
    showBanner('silent', `<b>Sound check</b> <span>${window.msp.iosAudioSession ? 'StageQ GO plays even when the silent switch is on.' : 'If you hear nothing, check the silent switch (or Control Centre bell) and the volume.'} Turn off Focus / Do Not Disturb during a show so notifications don't interrupt.</span>`, [
      { label: 'Got it', primary: true, run: () => localStorage.setItem('stageq-silent-tip', '1') },
    ]);
  }
  // Keep the screen awake during a show (where the browser allows it).
  let lock = null;
  const wake = async () => { try { if (navigator.wakeLock && document.visibilityState === 'visible' && !lock) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } } catch { /* */ } };
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('pointerdown', wake, { once: true });
  // A new version of the web app was downloaded in the background.
  window.addEventListener('stageq-update-ready', () => {
    showBanner('update', '<b>Update</b> <span>A new version of StageQ is ready.</span>', [
      { label: S.runs.size ? 'Reload after the show' : 'Reload now', primary: true, run: () => { if (!S.runs.size || confirm('Audio is playing. Reload anyway?')) location.reload(); } },
      { label: 'Not now', run: () => {} },
    ]);
  });
}

boot();

// Debug/test hook (used by the automated end-to-end test).
// Test hook: feed generated LTC (startSec..startSec+durSec) through the real reader, as if it came in on the input.
function feedLtc(startSec, durSec) {
  const rate = S.show.settings.audio.ltcRate;
  if (!chase.reader) chase.reader = new LtcReader(onChaseFrame);
  chase.reader.push(renderLtc({ startFrames: Math.round(startSec * rateInfo(rate).real), durationSec: durSec, sampleRate: 48000, rate }));
}
window.__msp = { S, lookPending, saveLook, saveLookAsNew, discardLook, shownLook, shown, usageTick, isBeta, offerBeta, checkForUpdates, setPerform, loadShowData, openLane, setTlView, lineMenu, computeLook, onMenu, pauseCue, resumeCue, togglePauseCue, addStopCue, duplicateCue, setTempo, renderInspector, renderTimelinePanel, get startScreen() { return startScreen; }, openShowPath, undo, redo, remoteStateJson, onRemoteCommand, endLoop, endLoopShortcut, editCueNumber, renumberCues, get remote() { return remote; }, openBugReport, installUpdate, stopCue, stopOneCue, backToShow, importFixtureText, renderPatch, StageView, get stageDual() { return stageDual; }, get fxDual() { return fxDual; }, get liveDual() { return liveDual; }, aimScene, aimLive, scenePanTilt, renderStageProps, renderSceneEditor, handleMidi, chase, chaseTime, feedLtc, midiMap, get prefs() { return prefs; }, panic, setHouse, backupNow, checkForUpdates, isNewer, enterSandbox, leaveSandbox, go, fireCue, addAudioFiles, addEventAt, stopAll, connectOutput, renderAll, mutate, pressLive, unpressLive, releaseAllLive, renderLive, get audio() { return audio; }, get timeline() { return timeline; } };
