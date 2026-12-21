// Builds the demo show that ships with StageQ: demo/Demo Show.stageq.
//
//   node tools/build-demo.mjs                 # rebuild the show from the songs in SONGS
//   node tools/build-demo.mjs --placeholders  # first make stand-in audio for any song that's missing
//
// The rig, looks and every song's lighting are made here, from code, so the show can be
// rebuilt in one go when a song or the rig changes. Each song lists its tempo and where its
// sections start; the lighting for each kind of section (intro, verse, chorus...) comes
// from the song's two colours. Audio lives in demo/Audio and is referred to by a path
// relative to the show; the app turns that into a real path when it opens the demo.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { aimAt, panTiltValues } from '../renderer/aim.js';
import { fixtureFootprint } from '../renderer/engine.js';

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
// style: soft = slow fades, no blinders or strobe; strobe = strobe on drops; lightning = hits are white flashes.
// colours: [main, accent] as RGB.
export const SONGS = [
  {
    file: 'Stormy Nights.mp3', name: 'Stormy Nights', cueColor: '#3498db', bpm: 123, end: 229.0,
    colours: [[0, 40, 255], [110, 0, 255]], style: { strobe: true, lightning: true },
    sections: [[0, 'intro'], [9.62, 'hit'], [11.85, 'break'], [28.0, 'verse'], [44.3, 'build'], [58.12, 'drop'], [88.84, 'chorus'],
      [121.0, 'break'], [134.4, 'hit'], [143.57, 'build'], [154.6, 'drop'], [169.02, 'chorus'], [184.37, 'drop'], [199.74, 'chorus'],
      [218.94, 'outro'], [225.8, 'hit']],
    notes: 'Opener. Storm blues, lightning on the hits. The lights follow the song by themselves.',
  },
  {
    file: 'Sweet Pea.mp3', name: 'Sweet Pea', cueColor: '#e84393', bpm: 80.75, end: 103.29,
    colours: [[255, 70, 150], [150, 90, 255]], style: { soft: true },
    sections: [[0, 'intro'], [14.33, 'break'], [21.04, 'rise'], [23.29, 'chorus'], [36.06, 'verse'], [48.81, 'chorus'],
      [60.05, 'bridge'], [70.54, 'chorus'], [93.04, 'outro']],
    notes: 'Bring it down. Pinks and lavender, slow fades, no strobe.',
  },
  {
    file: 'Neon Daze.mp3', name: 'Neon Daze', cueColor: '#9b59b6', bpm: 117.45, end: 162.81,
    colours: [[255, 0, 200], [0, 230, 255]], style: { strobe: true },
    sections: [[0, 'intro'], [6.15, 'verse'], [22.41, 'build'], [38.68, 'chorus'], [62.07, 'drop'], [90.56, 'bridge'],
      [106.84, 'build'], [111.9, 'chorus'], [123.09, 'groove'], [139.37, 'build'], [146.47, 'break'], [153.09, 'drop']],
    notes: 'The peak. Neon magenta and cyan, chases on the builds, strobe on the drops.',
  },
  {
    file: 'Shy King.mp3', name: 'Shy King', cueColor: '#f1c40f', bpm: 89.1, end: 123.17,
    colours: [[255, 160, 0], [120, 0, 255]], style: {},
    sections: [[0, 'intro'], [2.04, 'verse'], [16.02, 'groove'], [37.38, 'stop'], [40.05, 'chorus'], [52.71, 'drop', { hit: false }],
      [72.38, 'break'], [77.23, 'build'], [82.71, 'chorus'], [90.05, 'stop'], [93.37, 'drop'], [108.72, 'stop'],
      [111.39, 'drop'], [119.37, 'outro']],
    notes: 'Closer. Royal gold and purple. Watch the stops: dark for a bar, then the blinders.',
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

const hex = (rgb) => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const WARM = [255, 170, 90];
const WHITE = [255, 255, 255];
const r2 = (x) => Math.round(x * 100) / 100;

// ---------------------------------------------------------------- the rig

function buildRig() {
  const fixtures = [];
  let addr = 1;
  const add = (id, name, profile, stage) => {
    const fx = { id, name, profile, universe: 1, address: addr, stage: { angle: 0, beam: 1, ...stage } };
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
  add('fx-strobe', 'Strobe', 'dimmer', { x: 0.5, y: 0.9, z: 0.15, shape: 'strobe' });
  return fixtures;
}

const groups = (fixtures) => ({
  back: fixtures.filter((f) => f.id.startsWith('fx-back-')),
  movers: fixtures.filter((f) => f.id.startsWith('fx-mh-')),
  front: fixtures.filter((f) => f.id.startsWith('fx-front-')),
  blinders: fixtures.filter((f) => f.id.startsWith('fx-blind-')),
  up: fixtures.filter((f) => f.id.startsWith('fx-up-')),
  strobe: fixtures.filter((f) => f.id === 'fx-strobe'),
});

// Where the moving heads point, in stage metres [x right, y up, z from the back wall].
const AIMS = {
  centre: () => [0, 0, 4.5],             // centre stage, where the singer stands
  crowd: (side) => [side * 3, 1.5, 10],  // out over the audience
  cross: (side) => [-side * 3, 0, 5],    // each across to the other side
  fan: (side) => [side * 6, 3, 7],       // fanned wide and high
  up: (side) => [side * 1.5, 6, 3.5],    // straight up into the haze
};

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

// The looks every song shares, plus each song's own set made from its two colours.
function buildLooks(rig) {
  const g = groups(rig);
  const scenes = [
    scene('sc-preshow', 'Preshow', [40, 60, 160], rig, { back: [20, 40, 160], backLevel: 0.35, up: [60, 0, 160], upLevel: 0.5, front: 0, movers: { aim: 'up', rgb: [40, 60, 255], level: 0.3 }, blinders: 0, strobe: 0 }),
    scene('sc-bows', 'Bows', WARM, rig, { back: WARM, front: 1, up: WARM, movers: { aim: 'crowd', rgb: WHITE }, blinders: 0, strobe: 0 }),
    scene('sc-house', 'House lights', WHITE, rig, { back: WARM, backLevel: 0.6, front: 0.7, up: WARM, upLevel: 0.6, movers: { aim: 'centre', rgb: WHITE, level: 0 }, blinders: 0, strobe: 0 }),
    scene('sc-hit', 'Blinder hit', WHITE, rig, { blinders: 1, strobe: 1 }),
    scene('sc-hit-out', 'Blinders out', [70, 70, 70], rig, { blinders: 0, strobe: 0 }),
    ...['crowd', 'fan', 'cross', 'centre', 'up'].map((aim) => moverPos(`mv-${aim}`, `Aim ${aim}`, rig, aim)),
    // colour only (no dimmer), for the Live colour chase: it brings the dimmers up only if they're off
    { id: 'sc-col-a', name: 'Colour: magenta / cyan', color: '#ff00c8', values: Object.fromEntries(g.back.concat(g.up).map((f, i) => [f.id, i % 2 ? { 1: 0, 2: 230, 3: 255, 4: 0 } : { 1: 255, 2: 0, 3: 200, 4: 0 }])) },
    { id: 'sc-col-b', name: 'Colour: cyan / magenta', color: '#00e6ff', values: Object.fromEntries(g.back.concat(g.up).map((f, i) => [f.id, i % 2 ? { 1: 255, 2: 0, 3: 200, 4: 0 } : { 1: 0, 2: 230, 3: 255, 4: 0 }])) },
  ];
  const chases = [
    { id: 'ch-colswap', name: 'Colour swap', color: '#ff00c8', steps: ['sc-col-a', 'sc-col-b'], bpm: 120, beatsPerStep: 2, fade: 0.3, mode: 'loop', useTempo: true, dimmerUp: true },
  ];
  const effects = [
    { id: 'ef-lightning', name: 'Lightning', type: 'strobe', color: '#dfe8ff', fixtures: [], bpm: 123, beats: 0.375, useTempo: false, colors: [], spread: 0, depth: 0.9, duty: 0.25, dimmerFull: true },
    { id: 'ef-strobe', name: 'Strobe all', type: 'strobe', color: '#ffffff', fixtures: [], bpm: 120, beats: 0.25, useTempo: true, colors: [], spread: 0, depth: 1, duty: 0.3, dimmerFull: true },
    { id: 'ef-rainbow', name: 'Rainbow back', type: 'rainbow', color: '#9b59b6', fixtures: g.back.map((f) => f.id).concat(g.up.map((f) => f.id)), bpm: 120, beats: 16, useTempo: true, colors: [], spread: 1, depth: 1, duty: 0.5, dimmerFull: true },
  ];
  return { scenes, chases, effects };
}

function songLooks(song, n, rig, looks) {
  const [A, B] = song.colours;
  const g = groups(rig);
  const soft = !!song.style.soft;
  const id = (k) => `s${n}-${k}`;
  const nm = (k) => `${song.name}: ${k}`;
  const add = (k, label, color, spec) => { looks.scenes.push(scene(id(k), nm(label), color, rig, { blinders: 0, strobe: 0, ...spec })); return id(k); };
  const dark = (c, k) => mix(c, [0, 0, 0], k);
  const s = {
    intro: add('intro', 'Intro', dark(A, 0.4), { back: A, backLevel: 0.3, up: B, upLevel: 0.35, front: 0, movers: { aim: 'up', rgb: A, level: 0.35 } }),
    verse: add('verse', 'Verse', A, { back: A, backLevel: 0.65, up: mix(A, B, 0.5), upLevel: 0.6, front: 0.6, movers: { aim: 'centre', rgb: soft ? mix(A, WHITE, 0.5) : A, level: 0.55 } }),
    chorus: add('chorus', 'Chorus', B, { back: (i) => (i % 2 ? A : B), up: A, front: 0.85, movers: { aim: soft ? 'cross' : 'fan', rgb: B, level: soft ? 0.8 : 1 } }),
    drop: add('drop', 'Drop', B, { back: soft ? B : mix(B, WHITE, 0.35), up: A, front: 1, movers: { aim: 'crowd', rgb: A } }),
    bridge: add('bridge', 'Bridge', mix(A, B, 0.5), { back: mix(A, B, 0.5), backLevel: 0.55, up: B, upLevel: 0.65, front: 0.35, movers: { aim: 'cross', rgb: WHITE, level: 0.7 } }),
    break: add('break', 'Break', dark(B, 0.5), { back: B, backLevel: 0.18, up: B, upLevel: 0.3, front: 0.12, movers: { aim: 'up', rgb: B, level: 0.45 } }),
    stop: add('stop', 'Stop', [60, 60, 60], { back: B, backLevel: 0, up: B, upLevel: 0, front: 0, movers: { aim: 'centre', rgb: WHITE, level: 0.7 } }),
    outro: add('outro', 'Outro', dark(A, 0.5), { back: A, backLevel: 0.25, up: B, upLevel: 0.3, front: 0.2, movers: { aim: 'up', rgb: B, level: 0.3 } }),
    stepA: add('step-a', 'Step A', A, { back: (i) => (i % 2 ? [0, 0, 0] : A), backLevel: 1 }),
    stepB: add('step-b', 'Step B', B, { back: (i) => (i % 2 ? B : [0, 0, 0]), backLevel: 1 }),
  };
  s.build = `chase:${id('build')}`;
  looks.chases.push({ id: id('build'), name: nm('Build chase'), color: hex(A), steps: [s.stepA, s.stepB], bpm: song.bpm, beatsPerStep: soft ? 2 : 1, fade: soft ? 0.6 : 0.15, mode: 'loop', useTempo: false });
  const backUp = g.back.map((f) => f.id).concat(g.up.map((f) => f.id));
  looks.effects.push({ id: id('sweep'), name: nm('Sweep'), type: 'sweep', color: hex(B), fixtures: g.back.map((f) => f.id), bpm: song.bpm, beats: soft ? 8 : 4, useTempo: false, colors: [], spread: 1, depth: 0.8, duty: 0.5, dimmerFull: false });
  looks.effects.push({ id: id('pulse'), name: nm('Pulse'), type: 'pulse', color: hex(A), fixtures: backUp, bpm: song.bpm, beats: soft ? 4 : 2, useTempo: false, colors: [], spread: 0.5, depth: soft ? 0.4 : 0.6, duty: 0.5, dimmerFull: false });
  looks.effects.push({ id: id('fade'), name: nm('Colour fade'), type: 'colorfade', color: hex(mix(A, B, 0.5)), fixtures: g.back.map((f) => f.id), bpm: song.bpm, beats: 16, useTempo: false, colors: [hex(A), hex(B)], spread: 1, depth: 1, duty: 0.5, dimmerFull: false });
  return s;
}

// ---------------------------------------------------------------- song timelines

function songEvents(song, n, s, duration) {
  const beat = 60 / song.bpm, bar = beat * 4;
  const { soft = false, strobe = false, lightning = false } = song.style || {};
  const F = soft ? 2.5 : 1; // soft songs fade slower
  const end = Math.min(duration, song.end || duration);
  const evs = [];
  let k = 0;
  const ev = (time, ref, fade, length) => {
    if (time >= end) return;
    const e = { id: `ev${n}-${++k}`, time: r2(time), fade: r2(fade) };
    if (ref.startsWith('chase:') || ref.startsWith('fx:')) {
      e.kind = ref.startsWith('chase:') ? 'chase' : 'effect';
      e.refId = ref.slice(ref.indexOf(':') + 1);
      e.length = r2(Math.min(length, end - time));
      if (e.length < 0.5) return;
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
  const secs = song.sections.map(([t, kind, opt], i) => ({ t, kind, opt: opt || {}, end: i + 1 < song.sections.length ? song.sections[i + 1][0] : end }));
  let prev = '';
  for (const { t, kind, opt, end: e } of secs) {
    const len = e - t;
    switch (kind) {
      case 'intro': ev(t, s.intro, Math.min(3 * F, len)); ev(t, `fx:s${n}-pulse`, bar / 2, len); break;
      case 'verse': ev(t, s.verse, (prev === 'stop' ? 0 : 1.5) * F); break;
      case 'groove': ev(t, s.verse, F); ev(t, `fx:s${n}-pulse`, beat, len); break;
      case 'build': ev(t, s.verse, 0.5); ev(t, s.build, beat / 2, len); if (!soft) moves(t + bar, t + len, bar * 2); break;
      case 'rise': ev(t, s.chorus, len); break;
      case 'chorus':
        ev(t, s.chorus, prev === 'rise' ? 0 : (soft ? 1.5 : 0)); if (prev !== 'rise' && prev !== 'chorus') hit(t);
        ev(t + bar, `fx:s${n}-sweep`, bar, len - bar);
        if (soft) { for (let m = t + bar * 2; m < t + len - bar; m += bar * 4) move(m, bar); } else moves(t + bar * 2, t + len, bar * 2);
        break;
      case 'drop':
        ev(t, s.drop, soft ? 1.5 : 0); if (opt.hit !== false) hit(t);
        if (strobe) ev(t, 'fx:ef-strobe', 0, Math.min(bar, len));
        ev(t + bar, `fx:s${n}-sweep`, beat, len - bar);
        if (!soft) moves(t + bar, t + len, bar * 2);
        break;
      case 'bridge': ev(t, s.bridge, bar); ev(t, `fx:s${n}-fade`, bar, len); break;
      case 'break': ev(t, s.break, beat * F); ev(t, `fx:s${n}-pulse`, beat, len); break;
      case 'stop': ev(t, s.stop, 0); break;
      case 'hit': hit(t); break;
      case 'outro': ev(t, s.outro, Math.min(4, len / 2) * F); break;
      default: break;
    }
    if (kind !== 'hit') prev = kind;
  }
  // the lights go out with the music
  ev(Math.max(0, end - (soft ? 3 : 1.5)), '__blackout', soft ? 3 : 1.5);
  return evs.sort((a, b) => a.time - b.time);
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
  const end = song.sections[song.sections.length - 1][0] + 16 * (60 / song.bpm);
  const beat = 60 / song.bpm;
  const expr = `0.25*sin(2*PI*220*t)*0.5+0.15*sin(2*PI*277*t)+0.12*sin(2*PI*330*t)+0.6*sin(2*PI*55*t)*exp(-12*mod(t\\,${beat.toFixed(4)}))`;
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `aevalsrc=${expr}:s=44100:d=${end.toFixed(2)}`, '-af', 'volume=0.5', '-ac', '1', '-c:a', 'aac', '-b:a', '32k', file]);
}

// ---------------------------------------------------------------- the show

export function buildShow({ durations }) {
  const rig = buildRig();
  const looks = buildLooks(rig);
  const cues = [];
  cues.push({ id: 'cue-preshow', number: '1', name: 'Preshow look', type: 'light', sceneId: 'sc-preshow', fade: 3, follow: 'none', color: '#3498db',
    notes: `Welcome to the StageQ demo! Press GO (Space) to run each cue. Every song has its lighting on the timeline under the waveform. ${CREDIT}` });
  SONGS.forEach((song, i) => {
    const n = i + 1;
    const s = songLooks(song, n, rig, looks);
    const duration = durations[i];
    cues.push({
      id: `cue-song-${n}`, number: String(n + 1), name: song.name, type: 'audio', file: `Audio/${song.file}`,
      volumeDb: 0, fadeIn: 0, startAt: 0, endAt: 0, follow: 'none', duration: Math.round(duration * 1000) / 1000, bpm: song.bpm,
      color: song.cueColor,
      timecode: { enabled: true, start: `${String(n).padStart(2, '0')}:00:00:00` },
      notes: song.notes || '', events: songEvents(song, n, s, duration),
    });
  });
  cues.push({ id: 'cue-stop', number: String(SONGS.length + 2), name: 'Stop all audio', type: 'stop', fade: 3, follow: 'none', color: '#95a5a6',
    notes: 'A Stop cue: fades out anything still playing. Stop, Pause and Resume cues can work on all audio or on one cue.' });
  cues.push({ id: 'cue-bows', number: String(SONGS.length + 3), name: 'Bows', type: 'light', sceneId: 'sc-bows', fade: 2, follow: 'none', color: '#f39c12', notes: 'Bows. Next cue brings the house lights up.' });
  cues.push({ id: 'cue-house', number: String(SONGS.length + 4), name: 'House lights', type: 'light', sceneId: 'sc-house', fade: 5, follow: 'none', color: '#95a5a6' });

  const btn = (id, label, ref, color, extra = {}) => ({ id, w: 1, h: 1, speed: 1, label, ref, color, mode: 'toggle', fade: 1, key: '', group: '', ...extra });
  // Live page: small buttons on an 8-column grid. Looks along the top take turns; chases and effects
  // below run on top of them and follow the playing song's tempo (Follow BPM + Songs set the BPM).
  const live = {
    bpm: 120, columns: 8, size: 'small', touchExclusive: true, backFade: 2, followAll: true, songBpm: true,
    buttons: [
      btn('lb-pre', 'Preshow', 'sc-preshow', '#2840a0', { group: 'look', row: 0, col: 0 }),
      ...SONGS.map((song, i) => btn(`lb-c${i + 1}`, song.name, `s${i + 1}-chorus`, hex(song.colours[1]), { group: 'look', row: 0, col: i + 1 })),
      btn('lb-bows', 'Bows', 'sc-bows', hex(WARM), { group: 'look', row: 0, col: 5 }),
      btn('lb-house', 'House', 'sc-house', '#ffffff', { group: 'look', row: 0, col: 6 }),
      btn('lb-rainbow', 'Rainbow', 'fx:ef-rainbow', '#9b59b6', { w: 2, row: 2, col: 0 }),
      btn('lb-colswap', 'Colour swap', 'chase:ch-colswap', '#ff00c8', { row: 2, col: 2 }),
      btn('lb-light', 'Lightning', 'fx:ef-lightning', '#dfe8ff', { mode: 'flash', fade: 0, row: 2, col: 4 }),
      btn('lb-strobe', 'Strobe', 'fx:ef-strobe', '#ffffff', { mode: 'flash', fade: 0, row: 2, col: 5 }),
      btn('lb-hit', 'Blinders', 'sc-hit', '#f1c40f', { mode: 'flash', fade: 0, w: 2, row: 2, col: 6 }),
      btn('lb-mvstrobe', 'Mover strobe', 'mode:Strobe slow to fast', '#c08a00', { row: 3, col: 4, modeLevel: 0.6, fade: 0 }),
      btn('lb-mvcrowd', 'Aim at crowd', 'mv-crowd', '#8a8a80', { group: 'aim', row: 4, col: 0 }),
      btn('lb-mvfan', 'Aim fanned', 'mv-fan', '#8a8a80', { group: 'aim', row: 4, col: 1 }),
      btn('lb-mvcentre', 'Aim centre', 'mv-centre', '#8a8a80', { group: 'aim', row: 4, col: 2 }),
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
  writeFileSync(path.join(DEMO, DEMO_FILE), `${JSON.stringify(show, null, 2)}\n`);
  const evs = show.cues.reduce((n, c) => n + (c.events || []).length, 0);
  console.log(`Wrote demo/${DEMO_FILE}: ${show.cues.length} cues, ${show.fixtures.length} lights, ${show.scenes.length} scenes, ${show.chases.length} chases, ${show.effects.length} effects, ${evs} timeline events`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
