// Builds the demo show that ships with StageQ: demo/Demo Show.stageq.
//
//   node tools/build-demo.mjs                 # rebuild the show from the songs in SONGS
//   node tools/build-demo.mjs --placeholders  # first make stand-in audio for any song that's missing
//
// The rig, looks and every song's lighting are made here, from code, so the show can be
// rebuilt in one go when a song or the rig changes. Each song lists its tempo and where its
// sections start; the lighting for each kind of section (intro, verse, chorus...) comes
// from the song's two colours. Everything fits on one DMX universe, so the show runs with any
// single DMX interface (test/demo.test.mjs checks it). Audio lives in demo/Audio and is referred to by a path
// relative to the show; the app turns that into a real path when it opens the demo.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { aimAt, panTiltValues } from '../renderer/aim.js';
import { newLightChase, wholeOrSections } from '../renderer/chase-lights.js';
import { fixtureFootprint } from '../renderer/engine.js';
import { CHASE_PRESETS } from '../renderer/presets.js';
import { tidySet } from '../renderer/stage-set.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEMO = path.join(ROOT, 'demo');
const AUDIO = path.join(DEMO, 'Audio');
export const DEMO_FILE = 'Demo Show.stageq';

// ---------------------------------------------------------------- the songs
// The demo songs are by Omar Symister Music, produced by MasterSym Productions, who hold the
// rights and gave them to ship with StageQ as its demo.
//
// sections: [start seconds, kind, { hit: false }?], found from each song's energy and snapped to its beats.
//   intro, verse, groove (verse with a pulse), build (chase), rise (fade up into the next part),
//   chorus, drop (chorus with the heads out over the crowd), bridge, break, stop (a bar of near-dark),
//   hit (a blinder flash on top of whatever is up), outro.
// end: where the music stops (the lights go out there).
// volume: [[seconds, dB]...], a volume line on the waveform (0 = the cue's own volume).
// auto: lines on the Automation tab: { target, param, points: [[seconds, 0-1]...] }.
// style: soft = slow fades, no blinders or strobe; strobe = strobe on drops; lightning = hits are white flashes.
// colours: [main, second, bright] as RGB; bright (white if left out) is for beams and the lightest parts.
// accent: a colour for the uplights in the quieter parts. beam: the moving heads' colour in a chorus.
// panel: the panel light's rings in a chorus, from the middle out.
// timeline: a song with its own lighting, written out in TIMELINES, instead of one made from its sections.
const NIGHT = [0, 24, 150], STEEL = [70, 130, 210], ICE = [215, 235, 255];
const AMBER = [255, 105, 5], OCEAN = [0, 95, 130], SUN = [255, 190, 70];
export const SONGS = [
  {
    file: 'Stormy Nights.mp3', name: 'Stormy Nights', cueColor: '#5b84b8', bpm: 125, end: 229.0,
    colours: [NIGHT, STEEL, ICE], style: {}, timeline: 'storm',
    auto: [{ target: 'all', param: 'bright', points: [[0, 1], [43.0, 1], [43.21, 0.4], [58.2, 0.9], [58.57, 1], [138.4, 1], [138.6, 0.4], [150.6, 0.9], [150.73, 1]] }],
    notes: 'Opener: a storm at night, in navy, steel and ice white. Lightning you see before the thunder, rain running down the panel light, wind along the light bars, and a dark, still moment in the middle. The lights follow the song by themselves. Open the Automation tab to see the line that swells all the lights as the storm comes in. Try this: open Scenes & FX and click one light on the Stage preview to edit just that light. Click ← All lights to get the rest back.',
  },
  {
    file: 'Coriolis.mp3', name: 'Coriolis', cueColor: '#e08a2e', bpm: 130, end: 137.5,
    colours: [AMBER, OCEAN, SUN], style: {}, timeline: 'coriolis',
    notes: 'Sunset over deep water: amber from above, ocean blue-green below, and one gold point of light in the middle of the panel light. Everything turns. Open the Automation tab to see the Pan and Tilt lines that circle the two moving heads.',
  },
  {
    file: 'Sweet Pea.mp3', name: 'Sweet Pea', cueColor: '#e84393', bpm: 80, end: 103.29,
    colours: [[255, 70, 150], [150, 90, 255]], style: { soft: true },
    sections: [[0, 'intro'], [14.33, 'break'], [21.04, 'rise'], [23.29, 'chorus'], [36.06, 'verse'], [48.81, 'chorus'],
      [60.05, 'bridge'], [70.54, 'chorus'], [93.04, 'outro']],
    volume: [[0, 0], [93.04, 0], [103.2, -18]],
    auto: [{ target: 'type:Dimmer + RGBW', param: 'bright', points: [[0, 1], [60.05, 1], [65.0, 0.55], [70.0, 0.6], [70.54, 1]] }],
    notes: 'Bring it down. Pinks and lavender, slow fades, no strobe. The volume line on the waveform eases the ending out. Try this: in Scenes & FX, choose the look Sweet Pea: Chorus, tick a light and drag on the colour picker. A bar at the bottom offers Save changes, Save as new look and Discard. The song keeps the old look until you save.',
  },
  {
    file: 'Neon Daze.mp3', name: 'Neon Daze', cueColor: '#ff2fa8', bpm: 118, end: 162.81,
    colours: [[255, 0, 140], [8, 24, 170], [255, 205, 240]], beam: [255, 205, 240], panel: [[255, 205, 240], [8, 24, 170], [255, 0, 140]], style: { strobe: true },
    sections: [[0, 'intro'], [6.15, 'verse'], [22.41, 'build'], [38.68, 'chorus'], [62.07, 'drop'], [90.56, 'bridge'],
      [106.84, 'build'], [111.9, 'chorus'], [123.09, 'groove'], [139.37, 'build'], [146.47, 'break'], [153.09, 'drop']],
    volume: [[0, 0], [146.47, 0], [147.5, -7], [152.6, -7], [153.09, 0]],
    auto: [{ target: 'type:Moving head (basic 8ch)', param: 'White', points: [[0, 0], [62.07, 0], [74.0, 0.8], [90.0, 0.8], [90.56, 0], [153.09, 0], [160.0, 1]] }],
    notes: 'The peak. A hot pink neon ring with a near-white middle, on deep navy, chases along the light bars, strobe on the drops. The volume dips before the last drop, and an automation line adds white to the moving heads. Try this on the Live page: pick Bar 2 above the buttons, click section 2, then press Blue. Only that part of the bar changes. Back to show lets go of it.',
  },
  {
    file: 'Shy King.mp3', name: 'Shy King', cueColor: '#f1c40f', bpm: 90, end: 123.17,
    colours: [[255, 150, 15], [205, 45, 5], [255, 185, 85]], accent: [70, 150, 10], style: {},
    sections: [[0, 'intro'], [2.04, 'verse'], [16.02, 'groove'], [37.38, 'stop'], [40.05, 'chorus'], [52.71, 'drop', { hit: false }],
      [72.38, 'break'], [77.23, 'build'], [82.71, 'chorus'], [90.05, 'stop'], [93.37, 'drop'], [108.72, 'stop'],
      [111.39, 'drop'], [119.37, 'outro']],
    notes: 'Closer. Gold, warm wood and brick, with a little leaf green. Watch the stops: dark for a bar, then the blinders. Look at the panel light too: its 25 squares are laid out as a grid, so chases and effects can run in rings, rows or around it.',
  },
];
export const CREDIT = 'Demo songs by Omar Symister Music, produced by MasterSym Productions.';

// ---------------------------------------------------------------- helpers

const STAGE = {
  background: '#0e0e0b', floor: 0.86, showLabels: true, haze: 0.6, realistic: true, wall: '#2a2a30', floorTone: '#3a3833', ambient: 0.04, backdrop: '',
  size: { w: 12, d: 8, h: 6 },
  trusses: [
    { id: 'tr-back', type: 'box', x: 0.5, y: 0.12, z: 0.3, len: 10, rot: 0, size: 0.3, h: 4.8 },
    { id: 'tr-twl', type: 'tower', x: 0.0833, y: 0.86, z: 0.3, len: 0, rot: 0, size: 0.3, h: 5.16, under: 'tr-back' },
    { id: 'tr-twr', type: 'tower', x: 0.9167, y: 0.86, z: 0.3, len: 0, rot: 0, size: 0.3, h: 5.16, under: 'tr-back' },
    { id: 'tr-front', type: 'pipe', x: 0.5, y: 0.06, z: 0.95, len: 9, rot: 0, size: 0.05, h: 4.8 },
  ],
  labels: [{ id: 'lb-demo', text: 'MSP StageQ demo', x: 0.5, y: 0.965, size: 0.026, color: '#d4a800', bold: true }],
};

// The rest of the stage, in metres: x from the middle, y up from the deck, z from the back wall towards the audience.
const item = (kind, type, group, name, [x, y, z], [w, d, h], color, extra) => ({ kind, type, group, name, x, y, z, w, d, h, rot: 0, color, ...extra });
const SPEAKER = '#3d4657';
STAGE.set = tidySet({
  from: 'MSP StageQ', name: 'Demo stage',
  deck: { pts: [[-6, 0], [6, 0], [6, 8], [-6, 8]], h: 0.9 },
  room: { pts: [[-9, 0], [9, 0], [9, 20], [-9, 20]], top: 6.5, walls: true },
  items: [
    item('ledwall', 'LED wall', 'Video', 'STAGEQ', [0, 1, 0.3], [5, 0.15, 2.5], '#20242b', { rot: 180 }),
    item('riser', 'Riser', 'Staging', 'Drum riser', [-2.9, 0, 2.4], [2.6, 2.2, 0.4], '#8a93a3'),
    item('riser', 'Riser', 'Staging', 'Keys riser', [2.9, 0, 2.4], [2.6, 2.2, 0.4], '#8a93a3'),
    item('kit', 'Drum kit', 'Band', 'Drums', [-2.9, 0.4, 2.4], [2.2, 1.8, 1.4], '#8a2a34'),
    item('keys', 'Keyboard', 'Band', 'Keys', [2.9, 0.4, 2.6], [1.4, 0.5, 1], '#2c3340'),
    item('amp', 'Bass amp', 'Band', 'Bass amp', [-4.9, 0, 3.6], [0.7, 0.5, 1.1], SPEAKER, { rot: 180 }),
    item('amp', 'Guitar amp', 'Band', 'Guitar amp', [4.9, 0, 3.6], [0.7, 0.4, 0.6], SPEAKER, { rot: 180 }),
    ...[['Vocal L', -2.2], ['Lead vocal', 0], ['Vocal R', 2.2]].map(([name, x]) => item('mic', 'Vocal mic', 'Inputs', name, [x, 0, 6], [0.32, 0.32, 1.6], '#2c3340', { stand: 'boom' })),
    ...[-2.2, 0, 2.2].map((x, i) => item('wedge', 'Wedge', 'Monitors', `Wedge ${i + 1}`, [x, 0, 7.2], [0.7, 0.5, 0.36], SPEAKER)),
    ...[-1, 1].map((side) => item('flown', 'Main (flown)', 'PA', side < 0 ? 'Main L' : 'Main R', [side * 5.6, 3.2, 7.7], [0.6, 0.5, 1.6], SPEAKER, { rot: 180, hung: true })),
    ...[-1, 1].map((side) => item('sub', 'Subwoofer', 'PA', side < 0 ? 'Sub L' : 'Sub R', [side * 5.4, -0.9, 8.6], [0.9, 0.7, 0.75], SPEAKER, { rot: 180 })),
  ],
});

const hex = (rgb) => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const WARM = [255, 170, 90];
const WHITE = [255, 255, 255];
const r2 = (x) => Math.round(x * 100) / 100;
const r3 = (x) => Math.round(x * 1000) / 1000;

// ---------------------------------------------------------------- the rig

const BAR_SECTIONS = 4;
const BAR_CHANNELS = ['Dimmer', ...Array.from({ length: BAR_SECTIONS }, () => ['Red', 'Green', 'Blue']).flat()];
// A panel light: 25 squares, each with its own colour. Its beam layout says they sit in a 5 x 5 grid.
const PANEL_COLS = 5;
const PANEL_CHANNELS = ['Dimmer', ...Array.from({ length: PANEL_COLS ** 2 }, () => ['Red', 'Green', 'Blue']).flat()];
// Which ring of the panel a square is in: 0 in the middle, 2 at the edge.
const panelRing = (sec) => Math.max(Math.abs((sec % PANEL_COLS) - 2), Math.abs(Math.floor(sec / PANEL_COLS) - 2));

function buildRig() {
  const fixtures = [];
  let addr = 1;
  const add = (id, name, profile, stage, channels) => {
    const fx = { id, name, profile, universe: 1, address: addr, ...(channels ? { channels: [...channels] } : {}), stage: { angle: 0, beam: 1, ...stage } };
    addr += fixtureFootprint(fx);
    fixtures.push(fx);
    return fx;
  };
  // Back truss: four wash pars with two moving heads outside them.
  // The movers' strobe channel has value ranges, so a Live button can fire it as a fixture mode.
  const MOVER_RANGES = { 7: [[0, 9, 'Shutter open'], [10, 255, 'Strobe slow to fast']] };
  add('fx-mh-l', 'Mover L', 'mover', { x: 0.17, y: 0.15, shape: 'moverbeam', truss: 'tr-back', mount: 'hang' }).ranges = MOVER_RANGES;
  ['Back 1', 'Back 2', 'Back 3', 'Back 4'].forEach((n, i) => add(`fx-back-${i + 1}`, n, 'drgbw', { x: 0.3 + i * 0.1333, y: 0.15, shape: 'par', truss: 'tr-back', mount: 'hang' }));
  add('fx-mh-r', 'Mover R', 'mover', { x: 0.83, y: 0.15, shape: 'moverbeam', truss: 'tr-back', mount: 'hang' }).ranges = MOVER_RANGES;
  // Front pipe: two warm front washes for faces, and two blinders.
  add('fx-front-l', 'Front L', 'drgbw', { x: 0.36, y: 0.08, shape: 'par', truss: 'tr-front', mount: 'hang', pitch: -25 });
  add('fx-front-r', 'Front R', 'drgbw', { x: 0.64, y: 0.08, shape: 'par', truss: 'tr-front', mount: 'hang', pitch: -25 });
  add('fx-blind-l', 'Blinder L', 'dimmer', { x: 0.2, y: 0.08, shape: 'blinder', truss: 'tr-front', mount: 'hang' });
  add('fx-blind-r', 'Blinder R', 'dimmer', { x: 0.8, y: 0.08, shape: 'blinder', truss: 'tr-front', mount: 'hang' });
  // Floor: two uplights on the back wall and a strobe in the middle.
  add('fx-up-l', 'Uplight L', 'drgbw', { x: 0.06, y: 0.88, z: 0.1, shape: 'par', angle: 10 });
  add('fx-up-r', 'Uplight R', 'drgbw', { x: 0.94, y: 0.88, z: 0.1, shape: 'par', angle: -10 });
  // Four light bars along the back, four colour sections each, facing up.
  for (let i = 0; i < 4; i++) add(`fx-bar-${i + 1}`, `Bar ${i + 1}`, 'custom', { x: 0.2 + i * 0.2, y: 0.875, z: 0.1, shape: 'pixel' }, BAR_CHANNELS);
  add('fx-strobe', 'Strobe', 'dimmer', { x: 0.5, y: 0.9, z: 0.15, shape: 'strobe' });
  // The panel light hangs in the middle of the back truss, tipped towards the audience.
  add('fx-panel', 'Panel', 'custom', { x: 0.5, y: 0.15, shape: 'pixel', truss: 'tr-back', mount: 'hang', pitch: 55 }, PANEL_CHANNELS).layout = { kind: 'grid', cols: PANEL_COLS };
  return fixtures;
}

const groups = (fixtures) => ({
  back: fixtures.filter((f) => f.id.startsWith('fx-back-')),
  movers: fixtures.filter((f) => f.id.startsWith('fx-mh-')),
  front: fixtures.filter((f) => f.id.startsWith('fx-front-')),
  blinders: fixtures.filter((f) => f.id.startsWith('fx-blind-')),
  up: fixtures.filter((f) => f.id.startsWith('fx-up-')),
  bars: fixtures.filter((f) => f.id.startsWith('fx-bar-')),
  strobe: fixtures.filter((f) => f.id === 'fx-strobe'),
  panel: fixtures.filter((f) => f.id === 'fx-panel'),
});
// Every section of every light bar as its own light, left to right, for chases.
const barSections = (rig) => groups(rig).bars.flatMap((f) => wholeOrSections(f, true));

// Every square of the panel light, for chases that follow its beam layout.
const panelSections = (rig) => groups(rig).panel.flatMap((f) => wholeOrSections(f, true));

// Where the moving heads point, in stage metres [x right, y up, z from the back wall].
const AIMS = {
  centre: () => [0, 0, 4.5],             // centre stage, where the singer stands
  crowd: (side) => [side * 3, 1.5, 10],  // out over the audience
  cross: (side) => [-side * 3, 0, 5],    // each across to the other side
  fan: (side) => [side * 6, 3, 7],       // fanned wide and high
  windl: (side) => [side * 1.5 - 4, 1, 7],   // both leaning the same way, as if blown
  windr: (side) => [side * 1.5 + 4, 1, 7],
  up: (side) => [side * 1.5, 6, 3.5],    // straight up into the haze
};

const AIM_NAMES = { windl: 'Aim blown left', windr: 'Aim blown right' };

// ---------------------------------------------------------------- looks

// values for a DRGBW par: dimmer, then colour (+ white for pastels).
const par = (rgb, level = 1, white = 0) => ({ 0: Math.round(255 * level), 1: Math.round(rgb[0]), 2: Math.round(rgb[1]), 3: Math.round(rgb[2]), 4: Math.round(white) });

function moverValues(fx, rig, aim, rgb, level = 1, strobe = 0) {
  const side = fx.id === 'fx-mh-l' ? -1 : 1;
  const pt = aimAt(fx, AIMS[aim](side), STAGE);
  return { ...panTiltValues(fx, pt.pan, pt.tilt), 2: Math.round(255 * level), 3: Math.round(rgb[0]), 4: Math.round(rgb[1]), 5: Math.round(rgb[2]), 6: 0, 7: strobe };
}

function scene(id, name, color, rig, spec) {
  const g = groups(rig);
  const values = {};
  const set = (list, fn) => list.forEach((f, i) => { const v = fn(f, i); if (v) values[f.id] = v; });
  if (spec.back) set(g.back, (f, i) => par(typeof spec.back === 'function' ? spec.back(i) : spec.back, spec.backLevel ?? 1));
  if (spec.up) set(g.up, () => par(spec.up, spec.upLevel ?? 1));
  // bars: one colour, or a colour for each section counted along all the bars
  if (spec.bars) set(g.bars, (f, b) => {
    const v = { 0: Math.round(255 * (spec.barsLevel ?? 1)) };
    for (let sec = 0; sec < BAR_SECTIONS; sec++) {
      const rgb = typeof spec.bars === 'function' ? spec.bars(b * BAR_SECTIONS + sec, g.bars.length * BAR_SECTIONS) : spec.bars;
      rgb.forEach((c, i) => { v[1 + sec * 3 + i] = Math.round(c); });
    }
    return v;
  });
  // panel: one colour, or a colour for each ring from the middle out
  if (spec.panel) set(g.panel, () => {
    const v = { 0: Math.round(255 * (spec.panelLevel ?? 1)) };
    for (let sec = 0; sec < PANEL_COLS ** 2; sec++) {
      const rgb = typeof spec.panel === 'function' ? spec.panel(panelRing(sec)) : spec.panel;
      rgb.forEach((c, i) => { v[1 + sec * 3 + i] = Math.round(c); });
    }
    return v;
  });
  if (spec.front != null) set(g.front, () => par(WARM, spec.front, 180 * spec.front));
  if (spec.movers) set(g.movers, (f) => moverValues(f, rig, spec.movers.aim, spec.movers.rgb, spec.movers.level ?? 1));
  if (spec.blinders != null) set(g.blinders, () => ({ 0: Math.round(255 * spec.blinders) }));
  if (spec.strobe != null) set(g.strobe, () => ({ 0: Math.round(255 * spec.strobe) }));
  return { id, name, color: hex(color), values };
}

// Moving heads to a new place without touching their colour or level (only pan and tilt are set),
// so they can move on the hits while the song's look stays.
function moverPos(id, name, rig, aim) {
  const values = {};
  for (const f of groups(rig).movers) {
    const side = f.id === 'fx-mh-l' ? -1 : 1;
    const pt = aimAt(f, AIMS[aim](side), STAGE);
    values[f.id] = panTiltValues(f, pt.pan, pt.tilt);
  }
  return { id, name, color: '#8a8a80', values };
}

// Chase presets on the Live page, with their button names.
const LIVE_CHASES = { runrainbow: 'Rainbow run', comet: 'Comet', curtain: 'Curtain', burst: 'Burst', confetti: 'Confetti', gap: 'Dark gap', softwave: 'Soft wave' };

const LIVE_COLOURS = [['red', 'Red', [255, 0, 0]], ['green', 'Green', [0, 255, 0]], ['blue', 'Blue', [0, 40, 255]]];

// The looks every song shares, plus each song's own set made from its two colours.
function buildLooks(rig) {
  const g = groups(rig);
  const scenes = [
    scene('sc-preshow', 'Preshow', [40, 60, 160], rig, { back: [20, 40, 160], backLevel: 0.35, up: [60, 0, 160], upLevel: 0.5, bars: (i, n) => mix([0, 40, 255], [110, 0, 255], i / (n - 1)), barsLevel: 0.35, panel: (ring) => mix([0, 40, 255], [110, 0, 255], ring / 2), panelLevel: 0.3, front: 0, movers: { aim: 'up', rgb: [40, 60, 255], level: 0.3 }, blinders: 0, strobe: 0 }),
    scene('sc-bows', 'Bows', WARM, rig, { back: WARM, front: 1, up: WARM, bars: WARM, panel: WARM, panelLevel: 0.7, movers: { aim: 'crowd', rgb: WHITE }, blinders: 0, strobe: 0 }),
    scene('sc-house', 'House lights', WHITE, rig, { back: WARM, backLevel: 0.6, front: 0.7, up: WARM, upLevel: 0.6, bars: WARM, barsLevel: 0.6, panel: WARM, panelLevel: 0.4, movers: { aim: 'centre', rgb: WHITE, level: 0 }, blinders: 0, strobe: 0 }),
    scene('sc-hit', 'Blinder hit', WHITE, rig, { blinders: 1, strobe: 1 }),
    scene('sc-hit-out', 'Blinders out', [70, 70, 70], rig, { blinders: 0, strobe: 0 }),
    ...['crowd', 'fan', 'cross', 'centre', 'up', 'windl', 'windr'].map((aim) => moverPos(`mv-${aim}`, AIM_NAMES[aim] || `Aim ${aim}`, rig, aim)),
    // the opening sequence: a dark stage, then the bars and heads come alive
    scene('sc-open-dark', 'Opening: dark', [20, 20, 40], rig, { back: [0, 40, 255], backLevel: 0, up: [0, 40, 255], upLevel: 0, bars: [0, 0, 0], panel: [0, 40, 255], panelLevel: 0, front: 0, movers: { aim: 'fan', rgb: WHITE, level: 0 }, blinders: 0, strobe: 0 }),
    scene('sc-open-heads', 'Opening: heads up', [170, 200, 255], rig, { back: [0, 40, 255], backLevel: 0.15, up: [110, 0, 255], upLevel: 0.4, panel: (ring) => mix([170, 200, 255], [0, 40, 255], ring / 2), panelLevel: 0.6, movers: { aim: 'fan', rgb: [170, 200, 255], level: 0.9 } }),
  ];
  // Colour buttons for the Live page. They set only the colour, so they work on one light, one section or all of them.
  const plain = (key, name, rgb) => {
    const sc = scene(`sc-col-${key}`, name, rgb, rig, { back: rgb, up: rgb, bars: rgb, panel: rgb });
    for (const v of Object.values(sc.values)) delete v[0];
    return sc;
  };
  scenes.push(...LIVE_COLOURS.map((c) => plain(...c)));
  const pars = g.back.concat(g.up).map((f) => ({ fx: f.id }));
  const sections = barSections(rig);
  // Ready-made chases from the presets, run along the sections of the light bars.
  const preset = (key) => {
    const { key: _k, group: _g, name, ...p } = CHASE_PRESETS.find((x) => x.key === key);
    const ch = newLightChase(`ch-${key}`, name, { ...p, lights: sections, bpm: 120, useTempo: true });
    return { ...ch, color: p.colors ? p.colors[0] : '#c0c0c0' };
  };
  // Steps clicked by hand on the grid: two colours meet in the middle, then one flash.
  const [l, r, o, w] = ['#0040ff', '#8000ff', null, '#ffffff'];
  const half = sections.length / 2;
  const meet = Array.from({ length: half }, (_, step) => sections.map((_s, i) => (i <= step ? l : i >= sections.length - 1 - step ? r : o)));
  const chases = [
    { ...newLightChase('ch-colswap', 'Colour swap', { change: 'colour', pattern: 'move', lights: [...pars, ...sections], colors: ['#ff00c8', '#00e6ff'], beatsPerStep: 2, fade: 0.3, useTempo: true }), color: '#ff00c8' },
    { ...newLightChase('ch-meet', 'Meet in the middle (set by hand)', { change: 'both', pattern: 'custom', lights: sections, colors: [l, r, w], beatsPerStep: 1, fade: 0.4, useTempo: true, grid: [...meet, sections.map(() => w), sections.map(() => o)] }), color: l },
    ...Object.keys(LIVE_CHASES).map(preset),
    { ...newLightChase('ch-rings', 'Panel rings', { change: 'both', pattern: 'ringsout', lights: panelSections(rig), colors: ['#00e6ff', '#ff00c8'], beatsPerStep: 0.5, fade: 0.4, useTempo: true, fixtures: rig }), color: '#00e6ff' },
    { ...newLightChase('ch-around', 'Panel around', { change: 'both', pattern: 'around', lights: panelSections(rig), colors: ['#ffb000'], beatsPerStep: 0.25, fade: 0.6, useTempo: true, fixtures: rig }), color: '#ffb000' },
  ];
  const effects = [
    { id: 'ef-lightning', name: 'Lightning', type: 'strobe', color: '#dfe8ff', fixtures: [], bpm: 123, beats: 0.375, useTempo: false, colors: [], spread: 0, depth: 0.9, duty: 0.25, dimmerFull: true },
    { id: 'ef-strobe', name: 'Strobe all', type: 'strobe', color: '#ffffff', fixtures: [], bpm: 120, beats: 0.25, useTempo: true, colors: [], spread: 0, depth: 1, duty: 0.3, dimmerFull: true },
    { id: 'ef-rainbow', name: 'Rainbow back', type: 'rainbow', color: '#9b59b6', fixtures: g.back.map((f) => f.id).concat(g.up.map((f) => f.id)), bpm: 120, beats: 16, useTempo: true, colors: [], spread: 1, depth: 1, duty: 0.5, dimmerFull: true },
    { id: 'ef-twinkle', name: 'Twinkle', type: 'twinkle', color: '#a0f0ff', fixtures: g.back.concat(g.up, g.bars).map((f) => f.id), bpm: 120, beats: 1, useTempo: true, colors: [], spread: 1, depth: 0.8, duty: 0.4, dimmerFull: true },
    { id: 'ef-panel', name: 'Panel rainbow', type: 'rainbow', color: '#9b59b6', fixtures: g.panel.map((f) => f.id), bpm: 120, beats: 8, useTempo: true, colors: [], spread: 1, depth: 1, duty: 0.5, dimmerFull: true, path: 'out' },
  ];
  return { scenes, chases, effects };
}

function songLooks(song, n, rig, looks) {
  const [A, B, C = WHITE] = song.colours;
  const quiet = song.accent || null;
  const beam = song.beam || B;
  const lit = song.panel ? (ring) => song.panel[ring] : null;
  const g = groups(rig);
  const soft = !!song.style.soft;
  const id = (k) => `s${n}-${k}`;
  const nm = (k) => `${song.name}: ${k}`;
  const add = (k, label, color, spec) => { looks.scenes.push(scene(id(k), nm(label), color, rig, { blinders: 0, strobe: 0, ...spec })); return id(k); };
  const dark = (c, k) => mix(c, [0, 0, 0], k);
  const blend = (i, n) => mix(A, B, i / (n - 1)); // from one colour to the other along the light bars
  const rings = (ring) => mix(A, B, ring / 2); // and from the middle of the panel out
  const s = {
    intro: add('intro', 'Intro', dark(A, 0.4), { back: A, backLevel: 0.3, up: quiet || B, upLevel: 0.35, bars: blend, barsLevel: 0.25, panel: rings, panelLevel: 0.2, front: 0, movers: { aim: 'up', rgb: A, level: 0.35 } }),
    verse: add('verse', 'Verse', A, { back: A, backLevel: 0.65, up: quiet || mix(A, B, 0.5), upLevel: 0.6, bars: blend, barsLevel: 0.5, panel: rings, panelLevel: 0.4, front: 0.6, movers: { aim: 'centre', rgb: soft ? mix(A, C, 0.5) : A, level: 0.55 } }),
    chorus: add('chorus', 'Chorus', B, { back: (i) => (i % 2 ? A : B), up: A, bars: (i) => (i % 2 ? A : B), barsLevel: soft ? 0.7 : 1, panel: lit || ((ring) => (ring % 2 ? A : B)), panelLevel: soft ? 0.6 : 0.9, front: 0.85, movers: { aim: soft ? 'cross' : 'fan', rgb: beam, level: soft ? 0.8 : 1 } }),
    drop: add('drop', 'Drop', B, { back: soft ? B : mix(B, C, 0.35), up: A, bars: (i) => (i % 2 ? B : A), panel: lit || ((ring) => (ring % 2 ? B : A)), panelLevel: 1, front: 1, movers: { aim: 'crowd', rgb: A } }),
    bridge: add('bridge', 'Bridge', mix(A, B, 0.5), { back: mix(A, B, 0.5), backLevel: 0.55, up: B, upLevel: 0.65, bars: (i, n) => blend(n - 1 - i, n), barsLevel: 0.45, panel: (ring) => rings(2 - ring), panelLevel: 0.4, front: 0.35, movers: { aim: 'cross', rgb: C, level: 0.7 } }),
    break: add('break', 'Break', dark(B, 0.5), { back: B, backLevel: 0.18, up: quiet || B, upLevel: 0.3, bars: blend, barsLevel: 0.2, panel: rings, panelLevel: 0.15, front: 0.12, movers: { aim: 'up', rgb: B, level: 0.45 } }),
    stop: add('stop', 'Stop', [60, 60, 60], { back: B, backLevel: 0, up: B, upLevel: 0, bars: (i, n) => (i === n / 2 - 1 || i === n / 2 ? B : [0, 0, 0]), barsLevel: 0.4, panel: (ring) => (ring ? [0, 0, 0] : B), panelLevel: 0.5, front: 0, movers: { aim: 'centre', rgb: C, level: 0.7 } }),
    outro: add('outro', 'Outro', dark(A, 0.5), { back: A, backLevel: 0.25, up: quiet || B, upLevel: 0.3, bars: blend, barsLevel: 0.25, panel: rings, panelLevel: 0.2, front: 0.2, movers: { aim: 'up', rgb: B, level: 0.3 } }),
  };
  // Chases straight on the lights: the bars' sections one by one, and the back pars.
  const chase = (k, label, opts) => {
    looks.chases.push({ ...newLightChase(id(k), nm(label), { lights: barSections(rig), bpm: song.bpm, ...opts }), color: opts.colors ? opts.colors[0] : '#c0c0c0' });
    s[k] = `chase:${id(k)}`;
  };
  const [a, m, b] = [hex(A), hex(mix(A, B, 0.5)), hex(B)];
  chase('wave', 'Soft wave', { change: 'brightness', pattern: 'each', beatsPerStep: 0.5, fade: 1, lo: 0.3, mode: 'bounce' });
  chase('drift', 'Colours drift', { change: 'colour', pattern: 'move', colors: [a, m, b, m], beatsPerStep: soft ? 4 : 2, fade: 1 });
  if (!soft) {
    chase('fill', 'Fill up', { change: 'both', pattern: 'build', colors: [a], beatsPerStep: 0.5, fade: 0.1 });
    chase('pars', 'Back pars odd / even', { change: 'brightness', pattern: 'oddeven', lights: g.back.map((f) => ({ fx: f.id })), beatsPerStep: 1, fade: 0.15, lo: 0.1 });
    chase('swap', 'Colour swap', { change: 'colour', pattern: 'move', colors: [a, b], beatsPerStep: 1, fade: 0.1 });
    chase('run', 'Runner', { change: 'both', pattern: 'each', colors: [a, b], beatsPerStep: 0.25, fade: 0.8, mode: 'bounce' });
    chase('gap', 'Dark gap', { change: 'brightness', pattern: 'gap', beatsPerStep: 0.25, fade: 0.2, mode: 'bounce' });
    chase('burst', 'Burst', { change: 'both', pattern: 'outin', colors: [a, m, b, hex(C)], beatsPerStep: 0.5, fade: 0.3 });
  }
  // The panel light: chases and an effect that follow its beam layout.
  const panel = { lights: panelSections(rig), fixtures: rig };
  if (!soft) {
    chase('rings', 'Panel rings', { ...panel, change: 'both', pattern: 'ringsout', colors: [a, b], beatsPerStep: 0.5, fade: 0.3 });
    chase('around', 'Panel around', { ...panel, change: 'brightness', pattern: 'around', beatsPerStep: 0.25, fade: 0.5, lo: 0.1 });
    chase('rows', 'Panel rows', { ...panel, change: 'brightness', pattern: 'rowsup', beatsPerStep: 0.5, fade: 0.2, lo: 0.1 });
  }
  looks.effects.push({ id: id('glow'), name: nm('Panel glow'), type: 'colorfade', color: a, fixtures: g.panel.map((f) => f.id), bpm: song.bpm, beats: soft ? 16 : 8, useTempo: false, colors: [a, b], spread: 1, depth: 1, duty: 0.5, dimmerFull: false, path: 'out' });
  const backUp = g.back.map((f) => f.id).concat(g.up.map((f) => f.id));
  looks.effects.push({ id: id('sweep'), name: nm('Sweep'), type: 'sweep', color: hex(B), fixtures: g.back.map((f) => f.id), bpm: song.bpm, beats: soft ? 8 : 4, useTempo: false, colors: [], spread: 1, depth: 0.8, duty: 0.5, dimmerFull: false });
  looks.effects.push({ id: id('pulse'), name: nm('Pulse'), type: 'pulse', color: hex(A), fixtures: backUp, bpm: song.bpm, beats: soft ? 4 : 2, useTempo: false, colors: [], spread: 0.5, depth: soft ? 0.4 : 0.6, duty: 0.5, dimmerFull: false });
  looks.effects.push({ id: id('fade'), name: nm('Colour fade'), type: 'colorfade', color: hex(mix(A, B, 0.5)), fixtures: g.back.map((f) => f.id), bpm: song.bpm, beats: 16, useTempo: false, colors: [hex(A), hex(B)], spread: 1, depth: 1, duty: 0.5, dimmerFull: false });
  looks.effects.push({ id: id('ramp'), name: nm('Rise and drop'), type: 'ramp', color: hex(A), fixtures: g.up.map((f) => f.id), bpm: song.bpm, beats: 4, useTempo: false, colors: [], spread: 0, depth: 0.9, duty: 0.5, dimmerFull: false });
  if (song.timeline) SONG_EXTRAS[song.timeline]({ song, rig, g, s, add, chase, colours: [A, B, C] });
  return s;
}

// Looks and chases only one song has. s collects them for its timeline.
const SONG_EXTRAS = {
  storm({ rig, g, s, add, chase, colours: [A, B, C] }) {
    const panel = panelSections(rig), bars = barSections(rig);
    s.far = add('far', 'Storm far off', A, { back: A, backLevel: 0, up: A, upLevel: 0.18, bars: A, barsLevel: 0.12, panel: A, panelLevel: 0.1, front: 0, movers: { aim: 'up', rgb: B, level: 0 } });
    s.thunder = add('thunder', 'Thunder', A, { back: A, backLevel: 0.7, up: A, upLevel: 1, bars: A, barsLevel: 0.6 });
    s.eye = add('eye', 'Eye of the storm', A, { back: A, backLevel: 0.08, up: A, upLevel: 0.12, bars: A, barsLevel: 0.08, panel: A, panelLevel: 0.08, front: 0, movers: { aim: 'centre', rgb: C, level: 0.45 } });
    s.night = add('night', 'Searchlights', A, { back: A, backLevel: 0.55, up: A, upLevel: 0.5, bars: A, barsLevel: 0.35, panel: A, panelLevel: 0.25, front: 0.3, movers: { aim: 'cross', rgb: B, level: 0.6 } });
    s.gale = add('gale', 'Gale', B, { back: (i) => (i % 2 ? A : B), up: B, bars: (i) => (i % 2 ? A : B), panel: A, panelLevel: 0.7, front: 0.6, movers: { aim: 'windl', rgb: C, level: 1 } });
    s.dark = add('dark', 'Before the strike', [30, 30, 50], { back: A, backLevel: 0, up: A, upLevel: 0, bars: A, barsLevel: 0.05, panel: A, panelLevel: 0.1, front: 0, movers: { aim: 'up', rgb: B, level: 0.25 } });
    // Lightning, drawn step by step: the bolt on the panel, then that side of the rig flickers with it.
    const half = (list, side) => list.filter((_, i) => (side < 0 ? i < list.length / 2 : i >= list.length / 2));
    const bolt = (k, label, side) => {
      const path = [1, 6, 7, 12, 11, 16, 21].map((c) => (side > 0 ? c - (c % 5) + (4 - (c % 5)) : c)); // jagged, top to bottom
      const wide = side ? [...half(g.back, side), ...half(g.up, side)] : [...g.back, ...g.up];
      const lights = [...panel, ...wide.map((f) => ({ fx: f.id })), ...(side ? half(bars, side) : bars)];
      const c = hex(C), dim = hex(B);
      const step = (onPanel, rest) => lights.map((l) => (l.fx === 'fx-panel' ? (onPanel && path.includes(l.sec) ? c : null) : rest));
      chase(k, label, { change: 'both', pattern: 'custom', lights, colors: [c, dim], beatsPerStep: 0.125, grid: [step(true, null), step(true, c), step(false, null), step(true, c), step(true, dim), step(false, null), step(false, dim), step(false, null)] });
    };
    bolt('boltl', 'Lightning left (set by hand)', -1);
    bolt('boltr', 'Lightning right (set by hand)', 1);
    bolt('bolt', 'Lightning everywhere (set by hand)', 0);
    // Rain: a drop in every column of the panel, each starting at another moment.
    const drops = (len, starts) => Array.from({ length: len }, (_, step) => panel.map(({ sec }) => {
      const fall = (step - starts[sec % PANEL_COLS] + len) % len - Math.floor(sec / PANEL_COLS);
      return fall === 0 ? hex(C) : fall === 1 ? hex(mix(A, B, 0.6)) : fall === 2 ? hex(A) : null;
    }));
    chase('rain', 'Rain (set by hand)', { change: 'both', pattern: 'custom', lights: panel, colors: [hex(C), hex(A)], beatsPerStep: 0.5, fade: 0.3, grid: drops(8, [0, 5, 2, 7, 3]) });
    chase('pour', 'Downpour (set by hand)', { change: 'both', pattern: 'custom', lights: panel, colors: [hex(C), hex(A)], beatsPerStep: 0.25, fade: 0.2, grid: drops(5, [0, 3, 1, 4, 2]) });
    chase('drizzle', 'Drizzle', { change: 'brightness', pattern: 'each', beatsPerStep: 0.5, fade: 0.9, lo: 0.2, mode: 'random' });
    chase('wind', 'Wind', { change: 'both', pattern: 'each', colors: [hex(B), hex(C)], beatsPerStep: 0.125, fade: 0.9 });
  },
  coriolis({ rig, s, add, chase, colours: [A, B, C] }) {
    const deep = [0, 40, 75];
    const point = (ring) => (ring ? [0, 0, 0] : C);
    const sea = (i, n) => mix(B, deep, Math.abs(i / (n - 1) - 0.5) * 2); // lighter in the middle, as under the sun
    s.dusk = add('dusk', 'Dusk', A, { back: A, backLevel: 0.3, up: B, upLevel: 0.35, bars: sea, barsLevel: 0.4, panel: point, panelLevel: 0.7, front: 0, movers: { aim: 'up', rgb: A, level: 0.25 } });
    s.turn = add('turn', 'Turning', A, { back: A, backLevel: 0.7, up: B, upLevel: 0.8, bars: sea, barsLevel: 0.7, panel: (ring) => [C, A, B][ring], panelLevel: 0.6, front: 0.35, movers: { aim: 'cross', rgb: C, level: 0.65 } });
    s.under = add('under', 'Under water', B, { back: B, backLevel: 0.35, up: deep, upLevel: 0.7, bars: sea, barsLevel: 0.5, panel: (ring) => [C, B, deep][ring], panelLevel: 0.5, front: 0.1, movers: { aim: 'cross', rgb: B, level: 0.6 } });
    s.sun = add('sun', 'Sun breaks through', C, { back: (i) => (i % 3 ? C : A), up: A, bars: (i, n) => mix(A, B, Math.abs(i / (n - 1) - 0.5) * 2), panel: (ring) => [C, C, A][ring], front: 0.7, movers: { aim: 'cross', rgb: C } });
    s.point = add('point', 'One point of light', C, { back: A, backLevel: 0, up: deep, upLevel: 0.25, bars: deep, barsLevel: 0.2, panel: point, panelLevel: 0.8, front: 0, movers: { aim: 'up', rgb: A, level: 0 } });
    chase('swell', 'Swell', { change: 'brightness', pattern: 'each', beatsPerStep: 0.5, fade: 1, lo: 0.25 }); // always the same way round
    chase('spiral', 'Panel turning', { change: 'both', pattern: 'around', lights: panelSections(rig), fixtures: rig, colors: [hex(C), hex(A), hex(B)], beatsPerStep: 0.5, fade: 0.7 });
  },
};

// ---------------------------------------------------------------- song timelines

function songEvents(song, n, s, duration) {
  const beat = 60 / song.bpm, bar = beat * 4;
  const { soft = false, strobe = false, lightning = false } = song.style || {};
  const F = soft ? 2.5 : 1; // soft songs fade slower
  const end = Math.min(duration, song.end || duration);
  const evs = [];
  let k = 0;
  const ev = (time, ref, fade, length, fadeOut) => { // fadeOut: only when it isn't the same as the fade in
    if (time >= end) return;
    const e = { id: `ev${n}-${++k}`, time: r2(time), fade: r2(fade) };
    if (ref.startsWith('chase:') || ref.startsWith('fx:')) {
      e.kind = ref.startsWith('chase:') ? 'chase' : 'effect';
      e.refId = ref.slice(ref.indexOf(':') + 1);
      e.length = r2(Math.min(length, end - time));
      if (e.length < 0.5) return;
      if (fadeOut != null) e.fadeOut = r2(fadeOut);
    } else e.sceneId = ref;
    evs.push(e);
  };
  // blinders punch in on the beat and fade out over half a bar; stormy songs flash like lightning
  // Movers move on the transients: a quick snap on a hit, a new place every two bars in the big
  // parts (landing on the downbeat). Soft songs drift slowly instead.
  let mvFlip = 0;
  const MOVES = soft ? ['cross', 'centre'] : ['fan', 'crowd', 'cross', 'crowd'];
  const move = (t, fade) => { ev(t, `mv-${MOVES[mvFlip++ % MOVES.length]}`, fade); };
  const moves = (from, to, every) => { for (let t = from; t < to - beat; t += every) move(t - beat / 3, beat / 3); };
  const hit = (t) => {
    if (soft) return;
    ev(t, 'sc-hit', 0); ev(t + beat / 2, 'sc-hit-out', bar / 2);
    if (lightning) ev(t, 'fx:ef-lightning', 0, beat * 2);
    move(t, 0.12);
  };
  // Chases that take turns along the light bars, a few bars of music each. The last turn runs to the end.
  const turns = (from, to, refs, bars, fade = 0) => {
    for (let t = from, i = 0; to - t > 0.05; i++) {
      let next = t + bars * bar;
      if (next > to - bar * 1.5) next = to;
      ev(t, refs[i % refs.length], fade, next - t);
      t = next;
    }
  };
  // the panel's colours drift from its middle out
  const glow = (t, len) => ev(t, `fx:s${n}-glow`, bar, len);
  if (song.timeline) {
    TIMELINES[song.timeline]({ ev, turns, glow, hit, move, s, n, beat, bar, end });
    ev(Math.max(0, end - 1.5), '__blackout', 1.5);
    return evs.sort((a, b) => a.time - b.time);
  }
  const secs = song.sections.map(([t, kind, opt], i) => ({ t, kind, opt: opt || {}, end: i + 1 < song.sections.length ? song.sections[i + 1][0] : end }));
  let prev = '';
  for (const { t, kind, opt, end: e } of secs) {
    const len = e - t;
    switch (kind) {
      case 'intro': ev(t, s.intro, Math.min(3 * F, len)); ev(t, `fx:s${n}-pulse`, bar / 2, len); glow(t, len); break;
      case 'verse': ev(t, s.verse, (prev === 'stop' ? 0 : 1.5) * F); turns(t, e, [s.drift, s.wave], 4, beat); glow(t, len); break;
      case 'groove': ev(t, s.verse, F); ev(t, `fx:s${n}-pulse`, beat, len); ev(t, s.wave, beat, len); glow(t, len); break;
      // the pars start chasing gently and stop dead on the drop; the bars fill up over the last two bars of music
      case 'build': ev(t, s.verse, 0.5); ev(t, s.pars, Math.min(bar * 2, len / 2), len, 0);
        ev(t, `fx:s${n}-ramp`, bar, len, 0); ev(t, s.rows, bar, len, 0); ev(Math.max(t, e - bar * 2), s.fill, 0, bar * 2); if (!soft) moves(t + bar, t + len, bar * 2); break;
      case 'rise': ev(t, s.chorus, len); break;
      case 'chorus':
        ev(t, s.chorus, prev === 'rise' ? 0 : (soft ? 1.5 : 0)); if (prev !== 'rise' && prev !== 'chorus') hit(t);
        ev(t + bar, `fx:s${n}-sweep`, bar, len - bar);
        if (soft) { ev(t, s.drift, bar, len); glow(t, len); } else { turns(t, e, [s.swap, s.run], 4); turns(t, e, [s.rings, s.around], 4); }
        if (soft) { for (let m = t + bar * 2; m < t + len - bar; m += bar * 4) move(m, bar); } else moves(t + bar * 2, t + len, bar * 2);
        break;
      case 'drop':
        ev(t, s.drop, soft ? 1.5 : 0); if (opt.hit !== false) hit(t);
        if (strobe) ev(t, 'fx:ef-strobe', 0, Math.min(bar, len));
        ev(t + bar, `fx:s${n}-sweep`, beat, len - bar);
        turns(t, e, [s.swap, s.burst, s.gap], 4); turns(t, e, [s.rings, s.rows], 4);
        if (!soft) moves(t + bar, t + len, bar * 2);
        break;
      case 'bridge': ev(t, s.bridge, bar); ev(t, `fx:s${n}-fade`, bar, len); ev(t, s.wave, bar, len); glow(t, len); break;
      case 'break': ev(t, s.break, beat * F); ev(t, 'fx:ef-twinkle', beat, len, Math.min(bar, len / 2)); break;
      case 'stop': ev(t, s.stop, 0); break;
      case 'hit': hit(t); break;
      case 'outro': ev(t, s.outro, Math.min(4, len / 2) * F); ev(t, s.drift, 1, len); break;
      default: break;
    }
    if (kind !== 'hit') prev = kind;
  }
  // the lights go out with the music
  ev(Math.max(0, end - (soft ? 3 : 1.5)), '__blackout', soft ? 3 : 1.5);
  return evs.sort((a, b) => a.time - b.time);
}

// Songs with lighting of their own. Times are where the music changes, on its beats.
// A look stops fading where the next one starts, so a look with a fade needs room before the next.
const TIMELINES = {
  // A storm at night. The kick comes in at 27.85; every 8 bars after 154.57 the music drops out and strikes again.
  storm({ ev, turns, s, n, beat, bar, end }) {
    const flash = (t, side = '') => ev(t, s[`bolt${side}`], 0, beat * 1.25, beat / 2);
    const wind = (from, to, every) => { for (let t = from + every * bar, i = 0; t < to - beat; t += every * bar, i++) ev(t - beat / 2, i % 2 ? 'mv-windl' : 'mv-windr', beat); }; // the gale starts blown left
    const strike = (t) => { flash(t); ev(t, 'sc-hit', 0); ev(t + beat / 2, 'sc-hit-out', bar / 2); };
    // far off: rain, lightning, and the thunder a moment behind it
    ev(0, s.far, 3); ev(1, s.rain, 3, 26.85); ev(3, s.drizzle, 3, 24.85);
    const thunder = (flashAt, peak, back) => { flash(flashAt); ev(peak - 0.7, s.thunder, 0.7); ev(peak + 0.3, back, 2.5); };
    thunder(9.62, 10.4, s.far); flash(17.3, 'l'); flash(23.1, 'r');
    // the storm comes in: searchlights and a pulse, then the swell
    ev(27.85, s.night, 0); ev(27.85, `fx:s${n}-pulse`, bar, 30.7); ev(27.85, s.rain, 1, 30.7); ev(27.85, s.wave, bar, 30.7);
    for (let t = 27.85, i = 0; t < 58; t += bar * 4, i++) ev(t, i % 2 ? 'mv-centre' : 'mv-cross', bar * 3);
    flash(35.53, 'l'); flash(47.05, 'r'); flash(53.77, 'l');
    // the gale
    const gale = (from, to, refs) => { ev(from, s.gale, 0); turns(from, to, refs, 4); wind(from, to, 2); };
    gale(58.57, 120.01, [s.wind, s.gap, s.wind, s.swap]); strike(58.57);
    turns(58.57 + beat, 120.01, [s.rain, s.pour], 8, beat); ev(58.57 + bar, `fx:s${n}-sweep`, bar, 120.01 - 58.57 - bar);
    [73.93, 89.29, 104.65].forEach((t, i) => flash(t, ['l', 'r', ''][i]));
    // the eye: still, one pair of beams
    strike(120.01); ev(121.3, s.eye, 2); ev(123, s.rain, 3, 11, 0.5);
    thunder(134.4, 135.2, s.eye);
    // it comes back
    ev(138.6, s.night, 4); ev(138.6, s.pour, 4, 12.1, 0); ev(138.6, `fx:s${n}-ramp`, bar, 12.1, 0); ev(150.73 - bar * 2, s.fill, 0, bar * 2);
    strike(150.73); ev(152, s.dark, 1.5);
    const rounds = [[154.57, 168.05], [169.93, 183.4], [185.29, 198.75], [200.65, 214.1]];
    rounds.forEach(([from, to], i) => {
      gale(from, to, i % 2 ? [s.swap, s.wind] : [s.wind, s.burst]); strike(from);
      ev(from + beat, s.pour, beat, to - from - beat, 0); ev(from + bar, `fx:s${n}-sweep`, bar, to - from - bar, 0);
      // the music drops out: dark, with lightning from one side
      ev(to, s.dark, 0.2); flash(to + beat * 2, i % 2 ? 'r' : 'l');
    });
    // it moves away
    strike(216.01); ev(217.5, s.far, 3); ev(217.5, s.rain, 3, end - 217.5); flash(221.4, 'r'); flash(225.6, 'l');
  },

  // Everything turns: the heads circle (on the Automation tab), the panel runs around, the bars roll one way.
  coriolis({ ev, glow, s, n, beat, bar, end }) {
    const at = (b) => 0.03 + b * bar; // bars of music, counted from 0
    const until = (a, b) => at(b) - at(a);
    ev(0, s.dusk, 5); ev(at(2), s.swell, bar * 2, until(2, 8));
    ev(at(8), s.turn, 0.5); ev(at(8), s.swell, bar, until(8, 33)); ev(at(8), `fx:s${n}-pulse`, bar, until(8, 24)); ev(at(8), s.spiral, bar, until(8, 24));
    // more light over the sea, then the hats stop and it sinks under water
    ev(at(24), s.chorus, bar); ev(at(24), `fx:s${n}-sweep`, bar, until(24, 32)); glow(at(24), until(24, 32));
    ev(at(32), s.under, bar * 2); ev(at(33), s.drift, bar * 2, until(33, 47)); ev(at(33), s.rings, bar * 2, until(33, 46));
    ev(at(40), s.turn, bar * 6); ev(at(46), s.rows, bar, until(46, 48), 0);
    // the sun breaks through
    ev(at(48), s.sun, 0); ev(at(48), 'sc-hit', 0); ev(at(48) + beat, 'sc-hit-out', bar);
    ev(at(48), s.swell, bar, until(48, 56)); ev(at(48), s.spiral, bar, until(48, 64)); ev(at(48), `fx:s${n}-pulse`, bar, until(48, 64));
    ev(at(56), s.chorus, bar * 2); ev(at(56), s.run, bar, until(56, 60)); ev(at(60), s.sun, bar * 2); ev(at(60), s.swell, bar, until(60, 64));
    // it sets, and one point of light is left
    ev(at(64), s.dusk, bar * 2); ev(at(64), s.swell, bar, until(64, 68), bar * 2);
    ev(at(68), s.point, bar * 2); 
  },
};

// Pan and Tilt lines that take a moving head around a circle, one turn every `turn` seconds, the two of them mirrored.
function circleLines(rig, from, to, turn) {
  return groups(rig).movers.flatMap((f) => {
    const side = f.id === 'fx-mh-l' ? -1 : 1;
    const points = [];
    for (let i = 0; from + (i * turn) / 8 <= to + 0.01; i++) {
      const a = (i / 8) * 2 * Math.PI;
      const pt = aimAt(f, [side * (2.2 + 2.2 * Math.cos(a)), 0, 5 + 2 * Math.sin(a)], STAGE);
      points.push([r2(from + (i * turn) / 8), pt]);
    }
    return ['Pan', 'Tilt'].map((param) => ({ target: `fx:${f.id}`, param, points: points.map(([t, pt]) => [t, r3(pt[param.toLowerCase()])]) }));
  });
}

// ---------------------------------------------------------------- audio

// Length as a player decodes it (MP3 encoder padding trimmed), so it matches what StageQ measures on
// open and the show doesn't come up as edited.
function probeDuration(file) {
  const rate = Number(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=sample_rate', '-of', 'csv=p=0', file]).toString().trim());
  const pcm = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 's16le', '-ac', '1', '-'], { maxBuffer: 1 << 30 });
  return pcm.length / 2 / rate;
}

// Stand-in for a song that hasn't arrived yet: a kick on every beat over a soft chord, as long as the song plan.
function makePlaceholder(song, file) {
  const end = song.end;
  const beat = 60 / song.bpm;
  const expr = `0.25*sin(2*PI*220*t)*0.5+0.15*sin(2*PI*277*t)+0.12*sin(2*PI*330*t)+0.6*sin(2*PI*55*t)*exp(-12*mod(t\\,${beat.toFixed(4)}))`;
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `aevalsrc=${expr}:s=44100:d=${end.toFixed(2)}`, '-af', 'volume=0.5', '-ac', '1', '-c:a', 'aac', '-b:a', '32k', file]);
}

// ---------------------------------------------------------------- the show

// A lighting cue with its own timeline and no sound: the bars meet in the middle while an
// automation line lifts the moving heads off the floor. The first song follows by itself.
function openingCue(rig) {
  const length = 20;
  const [head] = groups(rig).movers;
  const tiltTo = (point) => aimAt(head, point, STAGE).tilt;
  return {
    id: 'cue-opening', number: '2', name: 'Opening sequence', type: 'light', sceneId: 'sc-open-dark', fade: 1.5, follow: 'follow', color: '#8000ff', length, bpm: 120,
    notes: 'A lighting cue with its own timeline and no sound. The chase on the light bars was drawn by hand, and an automation line lifts the moving heads. The panel light\'s rings run out from its middle. The first song starts by itself when it ends.',
    events: [
      { id: 'evo-1', time: 1.5, fade: 0.5, fadeOut: 0, kind: 'chase', refId: 'ch-meet', length: 15 },
      { id: 'evo-2', time: 6, sceneId: 'sc-open-heads', fade: 6 },
      { id: 'evo-4', time: 9, fade: 3, fadeOut: 1, kind: 'chase', refId: 'ch-rings', length: 7.5 },
      { id: 'evo-3', time: 16.5, sceneId: 'sc-open-dark', fade: 2.5 },
    ],
    lightAuto: [{ id: 'lao-1', target: 'type:Moving head (basic 8ch)', param: 'Tilt', points: [
      { t: 0, v: r3(tiltTo(AIMS.centre(-1))) }, { t: 6, v: r3(tiltTo(AIMS.centre(-1))) }, { t: 14, v: r3(tiltTo(AIMS.fan(-1))) }] }],
  };
}

export function buildShow({ durations }) {
  const rig = buildRig();
  const looks = buildLooks(rig);
  const cues = [];
  cues.push({ id: 'cue-preshow', number: '1', name: 'Preshow look', type: 'light', sceneId: 'sc-preshow', fade: 3, follow: 'none', color: '#3498db', length: 32, loop: true,
    events: [
      { id: 'evp-1', time: 0, fade: 4, kind: 'chase', refId: 'ch-softwave', length: 32 },
      { id: 'evp-2', time: 8, fade: 4, kind: 'effect', refId: 'ef-twinkle', length: 20 },
    ],
    notes: `Welcome to the StageQ demo! Press GO (Space) to run each cue. This one is lights with no sound: it loops until the next GO. Every song has its lighting on the timeline under the waveform, and the Stage page shows the whole stage in 2D and 3D. Notes that start with “Try this” point out things to click. ${CREDIT}` });
  cues.push(openingCue(rig));
  SONGS.forEach((song, i) => {
    const n = i + 1;
    const s = songLooks(song, n, rig, looks);
    const duration = durations[i];
    const auto = song.timeline === 'coriolis' ? circleLines(rig, 14.8, 125.57, (240 / song.bpm) * 4) : song.auto;
    cues.push({
      id: `cue-song-${n}`, number: String(n + 2), name: song.name, type: 'audio', file: `Audio/${song.file}`,
      volumeDb: 0, fadeIn: 0, startAt: 0, endAt: 0, follow: 'none', duration: Math.round(duration * 1000) / 1000, bpm: song.bpm,
      color: song.cueColor,
      timecode: { enabled: true, start: `${String(n).padStart(2, '0')}:00:00:00` },
      notes: song.notes || '', events: songEvents(song, n, s, duration),
      ...(song.volume ? { volAuto: song.volume.map(([t, db]) => ({ t, db })) } : {}),
      ...(auto ? { lightAuto: auto.map((x, k) => ({ id: `la${n}-${k + 1}`, target: x.target, param: x.param, points: x.points.map(([t, v]) => ({ t, v })) })) } : {}),
    });
  });
  // a song's looks, chases and effects that nothing plays would only fill up the lists
  const used = new Set(cues.flatMap((c) => c.events || []).map((e) => e.sceneId || e.refId));
  for (const k of ['scenes', 'chases', 'effects']) looks[k] = looks[k].filter((x) => used.has(x.id) || !/^s\d+-/.test(x.id) || x.id.endsWith('-chorus'));
  const last = (c) => cues.push({ follow: 'none', ...c, number: String(cues.length + 1) });
  last({ id: 'cue-pause', name: 'Pause the song', type: 'pause', fade: 2, color: '#95a5a6', notes: 'Try this while a song is playing: the sound fades down, then the song and its lights hold their place. Room for a thank-you.' });
  last({ id: 'cue-resume', name: 'Carry on', type: 'resume', fade: 2, color: '#95a5a6', notes: 'Picks the song up where it paused and fades the sound back in.' });
  last({ id: 'cue-stop', name: 'Stop all audio', type: 'stop', fade: 3, color: '#95a5a6', notes: 'A Stop cue: fades out anything still playing. Stop, Pause and Resume cues can work on all audio or on one cue.' });
  last({ id: 'cue-bows', name: 'Bows', type: 'light', sceneId: 'sc-bows', fade: 2, color: '#f39c12', notes: 'Bows. Next cue brings the house lights up.' });
  last({ id: 'cue-house', name: 'House lights', type: 'light', sceneId: 'sc-house', fade: 5, color: '#95a5a6', notes: 'That is the whole show. Switch from Edit to Perform at the top to run it again with nothing to change by accident.' });

  const btn = (id, label, ref, color, extra = {}) => ({ id, w: 1, h: 1, speed: 1, label, ref, color, mode: 'toggle', fade: 1, key: '', group: '', ...extra });
  // Live page: small buttons on an 8-column grid. Looks along the top take turns; chases (the light bars take one at a
  // time) and effects below run on top of them and follow the playing song's tempo (Follow BPM + Songs set the BPM).
  const live = {
    bpm: 120, columns: 8, size: 'small', touchExclusive: true, backFade: 2, followAll: true, songBpm: true,
    buttons: [
      btn('lb-pre', 'Preshow', 'sc-preshow', '#2840a0', { group: 'look', row: 0, col: 0 }),
      ...SONGS.map((song, i) => btn(`lb-c${i + 1}`, song.name, `s${i + 1}-chorus`, song.cueColor, { group: 'look', row: 0, col: i + 1 })),
      btn('lb-bows', 'Bows', 'sc-bows', hex(WARM), { group: 'look', row: 0, col: SONGS.length + 1 }),
      btn('lb-house', 'House', 'sc-house', '#ffffff', { group: 'look', row: 0, col: SONGS.length + 2 }),
      // Row 1 stays empty: touching buttons take turns, and a chase must not switch the song's look off.
      ...Object.entries(LIVE_CHASES).map(([key, label], i) => btn(`lb-${key}`, label, `chase:ch-${key}`, looks.chases.find((c) => c.id === `ch-${key}`).color, { group: 'bars', row: 2, col: i })),
      btn('lb-twinkle', 'Twinkle', 'fx:ef-twinkle', '#a0f0ff', { row: 2, col: 7 }),
      btn('lb-rainbow', 'Rainbow', 'fx:ef-rainbow', '#9b59b6', { w: 2, row: 3, col: 0 }),
      btn('lb-colswap', 'Colour swap', 'chase:ch-colswap', '#ff00c8', { row: 3, col: 2 }),
      btn('lb-light', 'Lightning', 'fx:ef-lightning', '#dfe8ff', { mode: 'flash', fade: 0, row: 3, col: 4 }),
      btn('lb-strobe', 'Strobe', 'fx:ef-strobe', '#ffffff', { mode: 'flash', fade: 0, row: 3, col: 5 }),
      btn('lb-hit', 'Blinders', 'sc-hit', '#f1c40f', { mode: 'flash', fade: 0, w: 2, row: 3, col: 6 }),
      btn('lb-mvstrobe', 'Mover strobe', 'mode:Strobe slow to fast', '#c08a00', { row: 4, col: 4, modeLevel: 0.6, fade: 0 }),
      btn('lb-mvcrowd', 'Aim at crowd', 'mv-crowd', '#8a8a80', { group: 'aim', row: 5, col: 0 }),
      btn('lb-mvfan', 'Aim fanned', 'mv-fan', '#8a8a80', { group: 'aim', row: 5, col: 1 }),
      btn('lb-mvcentre', 'Aim centre', 'mv-centre', '#8a8a80', { group: 'aim', row: 5, col: 2 }),
      // Plain colours, for one light or one section at a time: pick it above the buttons first.
      ...LIVE_COLOURS.map(([key, label, rgb], i) => btn(`lb-col-${key}`, label, `sc-col-${key}`, hex(rgb), { group: 'colour', row: 5, col: 5 + i })),
      btn('lb-rings', 'Panel rings', 'chase:ch-rings', '#00e6ff', { group: 'panel', w: 2, row: 7, col: 0 }),
      btn('lb-around', 'Panel around', 'chase:ch-around', '#ffb000', { group: 'panel', w: 2, row: 7, col: 2 }),
      btn('lb-panel', 'Panel rainbow', 'fx:ef-panel', '#9b59b6', { group: 'panel', w: 2, row: 7, col: 4 }),
    ],
  };

  return {
    format: 'msp-show', version: 1, demo: true, name: 'Demo Show',
    cues,
    fixtures: rig,
    scenes: looks.scenes,
    chases: looks.chases,
    effects: looks.effects,
    live,
    settings: {
      output: { type: 'none', serialPath: '', host: '255.255.255.255', universe: 0 },
      audio: { deviceId: '', musicCh: 1, ltcCh: 0, ltcLevelDb: -10, ltcRate: '30' },
      defaultFade: 1, stopFade: 2,
      house: { mode: 'scene', sceneId: 'sc-house', level: 70, fade: 1 },
      midi: { map: {}, mscDevice: 127 },
      chase: { mode: 'lights' },
    },
    stage: STAGE,
  };
}

function main() {
  const placeholders = process.argv.includes('--placeholders');
  mkdirSync(AUDIO, { recursive: true });
  const durations = SONGS.map((song) => {
    const f = path.join(AUDIO, song.file);
    if (!existsSync(f)) {
      if (!placeholders) throw new Error(`Missing ${path.relative(ROOT, f)} (run with --placeholders for stand-in audio)`);
      makePlaceholder(song, f);
    }
    return probeDuration(f);
  });
  const show = buildShow({ durations });
  // short lists (a chase's steps, a light's channels, a point) stay on one line
  const json = JSON.stringify(show, null, 2).replace(/[[{]\s+(?:(?:"(?:t|v|db|fx|sec)": )?(?:"[^"\n]*"|-?[\d.]+|null),?\s+)+[\]}]/g, (x) => x.replace(/\s+/g, ' '));
  writeFileSync(path.join(DEMO, DEMO_FILE), `${json}\n`);
  const evs = show.cues.reduce((n, c) => n + (c.events || []).length, 0);
  console.log(`Wrote demo/${DEMO_FILE}: ${show.cues.length} cues, ${show.fixtures.length} lights, ${show.scenes.length} scenes, ${show.chases.length} chases, ${show.effects.length} effects, ${evs} timeline events`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
