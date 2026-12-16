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
// sections: [start seconds, kind]. Kinds: intro, verse, build, chorus, drop, bridge, break, outro.
// colours: [main, accent] as RGB (the scene colours and the cue list's colour chips follow them).
export const SONGS = [
  {
    file: 'Placeholder 1.m4a', name: 'Song 1', bpm: 120, colours: [[255, 60, 0], [0, 90, 255]],
    sections: [[0, 'intro'], [8, 'verse'], [24, 'build'], [32, 'chorus'], [48, 'verse'], [56, 'chorus'], [72, 'outro']],
    notes: 'Opener. The lights follow the song by themselves: just press GO.',
  },
  {
    file: 'Placeholder 2.m4a', name: 'Song 2', bpm: 90, colours: [[120, 0, 255], [255, 0, 120]],
    sections: [[0, 'intro'], [10.67, 'verse'], [32, 'chorus'], [53.33, 'bridge'], [64, 'chorus'], [85.33, 'outro']],
    notes: 'Slow one. Watch the moving heads cross on the bridge.',
  },
  {
    file: 'Placeholder 3.m4a', name: 'Song 3', bpm: 128, colours: [[0, 255, 140], [255, 200, 0]],
    sections: [[0, 'intro'], [7.5, 'build'], [15, 'drop'], [37.5, 'break'], [45, 'build'], [52.5, 'drop'], [75, 'outro']],
    notes: 'Closer. Strobe and blinders on the drops.',
  },
];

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
  add('fx-mh-l', 'Mover L', 'mover', { x: 0.17, y: 0.15, shape: 'moverbeam', truss: 'tr-back', mount: 'hang' });
  ['Back 1', 'Back 2', 'Back 3', 'Back 4'].forEach((n, i) => add(`fx-back-${i + 1}`, n, 'drgbw', { x: 0.3 + i * 0.1333, y: 0.15, shape: 'par', truss: 'tr-back', mount: 'hang' }));
  add('fx-mh-r', 'Mover R', 'mover', { x: 0.83, y: 0.15, shape: 'moverbeam', truss: 'tr-back', mount: 'hang' });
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

// The looks every song shares, plus each song's own set made from its two colours.
function buildLooks(rig) {
  const g = groups(rig);
  const scenes = [
    scene('sc-preshow', 'Preshow', [40, 60, 160], rig, { back: [20, 40, 160], backLevel: 0.35, up: [60, 0, 160], upLevel: 0.5, front: 0, movers: { aim: 'up', rgb: [40, 60, 255], level: 0.3 }, blinders: 0, strobe: 0 }),
    scene('sc-bows', 'Bows', WARM, rig, { back: WARM, front: 1, up: WARM, movers: { aim: 'crowd', rgb: WHITE }, blinders: 0, strobe: 0 }),
    scene('sc-house', 'House lights', WHITE, rig, { back: WARM, backLevel: 0.6, front: 0.7, up: WARM, upLevel: 0.6, movers: { aim: 'centre', rgb: WHITE, level: 0 }, blinders: 0, strobe: 0 }),
    scene('sc-hit', 'Blinder hit', WHITE, rig, { blinders: 1, strobe: 1 }),
  ];
  const chases = [];
  const effects = [
    { id: 'ef-strobe', name: 'Strobe all', type: 'strobe', color: '#ffffff', fixtures: [], bpm: 120, beats: 0.25, useTempo: true, colors: [], spread: 0, depth: 1, duty: 0.3, dimmerFull: true },
    { id: 'ef-rainbow', name: 'Rainbow back', type: 'rainbow', color: '#9b59b6', fixtures: g.back.map((f) => f.id).concat(g.up.map((f) => f.id)), bpm: 120, beats: 16, useTempo: true, colors: [], spread: 1, depth: 1, duty: 0.5, dimmerFull: true },
  ];
  return { scenes, chases, effects };
}

function songLooks(song, n, rig, looks) {
  const [A, B] = song.colours;
  const g = groups(rig);
  const id = (k) => `s${n}-${k}`;
  const nm = (k) => `${song.name}: ${k}`;
  const add = (k, label, color, spec) => { looks.scenes.push(scene(id(k), nm(label), color, rig, { blinders: 0, strobe: 0, ...spec })); return id(k); };
  const s = {
    intro: add('intro', 'Intro', mix(A, [0, 0, 0], 0.4), { back: A, backLevel: 0.35, up: B, upLevel: 0.4, front: 0, movers: { aim: 'up', rgb: A, level: 0.4 } }),
    verse: add('verse', 'Verse', A, { back: A, backLevel: 0.7, up: mix(A, B, 0.5), upLevel: 0.6, front: 0.65, movers: { aim: 'centre', rgb: A, level: 0.6 } }),
    chorus: add('chorus', 'Chorus', B, { back: (i) => (i % 2 ? A : B), up: A, front: 0.85, movers: { aim: 'fan', rgb: B } }),
    chorusHit: add('chorus-hit', 'Chorus hit', WHITE, { back: (i) => (i % 2 ? A : B), up: A, front: 0.85, movers: { aim: 'fan', rgb: B }, blinders: 1 }),
    bridge: add('bridge', 'Bridge', mix(A, B, 0.5), { back: mix(A, B, 0.5), backLevel: 0.6, up: B, upLevel: 0.7, front: 0.4, movers: { aim: 'cross', rgb: WHITE, level: 0.8 } }),
    break: add('break', 'Break', mix(B, [0, 0, 0], 0.5), { back: B, backLevel: 0.2, up: B, upLevel: 0.3, front: 0.15, movers: { aim: 'up', rgb: B, level: 0.5 } }),
    drop: add('drop', 'Drop', B, { back: WHITE, up: B, front: 1, movers: { aim: 'crowd', rgb: A } }),
    dropHit: add('drop-hit', 'Drop hit', WHITE, { back: WHITE, up: B, front: 1, movers: { aim: 'crowd', rgb: A }, blinders: 1, strobe: 1 }),
    stepA: add('step-a', 'Step A', A, { back: (i) => (i % 2 ? [0, 0, 0] : A), backLevel: 1 }),
    stepB: add('step-b', 'Step B', B, { back: (i) => (i % 2 ? B : [0, 0, 0]), backLevel: 1 }),
  };
  s.build = `chase:${id('build')}`;
  looks.chases.push({ id: id('build'), name: nm('Build chase'), color: hex(A), steps: [s.stepA, s.stepB], bpm: song.bpm, beatsPerStep: 1, fade: 0.2, mode: 'loop', useTempo: false });
  looks.effects.push({ id: id('sweep'), name: nm('Sweep'), type: 'sweep', color: hex(B), fixtures: g.back.map((f) => f.id), bpm: song.bpm, beats: 4, useTempo: false, colors: [], spread: 1, depth: 0.8, duty: 0.5, dimmerFull: false });
  looks.effects.push({ id: id('pulse'), name: nm('Pulse'), type: 'pulse', color: hex(A), fixtures: g.back.map((f) => f.id).concat(g.up.map((f) => f.id)), bpm: song.bpm, beats: 2, useTempo: false, colors: [], spread: 0.5, depth: 0.6, duty: 0.5, dimmerFull: false });
  looks.effects.push({ id: id('fade'), name: nm('Colour fade'), type: 'colorfade', color: hex(mix(A, B, 0.5)), fixtures: g.back.map((f) => f.id), bpm: song.bpm, beats: 16, useTempo: false, colors: [hex(A), hex(B)], spread: 1, depth: 1, duty: 0.5, dimmerFull: false });
  return s;
}

// ---------------------------------------------------------------- song timelines

function songEvents(song, n, s, duration) {
  const beat = 60 / song.bpm, bar = beat * 4;
  const evs = [];
  let k = 0;
  const ev = (time, ref, fade, length) => {
    if (time >= duration) return;
    const e = { id: `ev${n}-${++k}`, time: r2(time), fade: r2(fade) };
    if (ref.startsWith('chase:')) { e.kind = 'chase'; e.refId = ref.slice(6); e.length = r2(Math.min(length, duration - time)); } else if (ref.startsWith('fx:')) { e.kind = 'effect'; e.refId = ref.slice(3); e.length = r2(Math.min(length, duration - time)); } else e.sceneId = ref;
    evs.push(e);
  };
  const secs = song.sections.map(([t, kind], i) => ({ t, kind, end: i + 1 < song.sections.length ? song.sections[i + 1][0] : duration }));
  for (const { t, kind, end } of secs) {
    const len = end - t;
    switch (kind) {
      case 'intro': ev(t, s.intro, Math.min(3, len)); ev(t, `fx:s${n}-pulse`, bar / 2, len); break;
      case 'verse': ev(t, s.verse, 2); break;
      case 'build': ev(t, s.verse, 0.5); ev(t, s.build, beat / 2, len); break;
      case 'chorus':
        // blinders punch in on the downbeat, then fade out over half a bar
        ev(t, s.chorusHit, 0); ev(t + beat / 2, s.chorus, bar / 2); ev(t + bar, `fx:s${n}-sweep`, bar, len - bar);
        break;
      case 'drop':
        ev(t, s.dropHit, 0); ev(t + beat / 2, s.drop, bar / 2); ev(t, 'fx:ef-strobe', 0, Math.min(bar, len)); ev(t + bar, `fx:s${n}-sweep`, beat, len - bar);
        break;
      case 'bridge': ev(t, s.bridge, bar); ev(t, `fx:s${n}-fade`, bar, len); break;
      case 'break': ev(t, s.break, beat); ev(t, `fx:s${n}-pulse`, beat, len); break;
      case 'outro': ev(t, s.intro, Math.min(4, len / 2)); ev(Math.max(t, duration - 4), '__blackout', 4); break;
      default: break;
    }
  }
  return evs.sort((a, b) => a.time - b.time);
}

// ---------------------------------------------------------------- audio

function probeDuration(file) {
  const out = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).toString().trim();
  return Number(out);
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
  cues.push({ id: 'cue-preshow', number: '1', name: 'Preshow look', type: 'light', sceneId: 'sc-preshow', fade: 3, follow: 'none',
    notes: 'Welcome to the StageQ demo! Press GO (Space) to run each cue. Every song has its lighting on the timeline under the waveform.' });
  SONGS.forEach((song, i) => {
    const n = i + 1;
    const s = songLooks(song, n, rig, looks);
    const duration = durations[i];
    cues.push({
      id: `cue-song-${n}`, number: String(n + 1), name: song.name, type: 'audio', file: `Audio/${song.file}`,
      volumeDb: 0, fadeIn: 0, startAt: 0, endAt: 0, follow: 'none', duration: r2(duration), bpm: song.bpm,
      timecode: { enabled: true, start: `${String(n).padStart(2, '0')}:00:00:00` },
      notes: song.notes || '', events: songEvents(song, n, s, duration),
    });
  });
  cues.push({ id: 'cue-bows', number: String(SONGS.length + 2), name: 'Bows', type: 'light', sceneId: 'sc-bows', fade: 2, follow: 'none', notes: 'Bows. Next cue brings the house lights up.' });
  cues.push({ id: 'cue-house', number: String(SONGS.length + 3), name: 'House lights', type: 'light', sceneId: 'sc-house', fade: 5, follow: 'none' });

  const btn = (id, label, ref, color, extra = {}) => ({ id, w: 1, h: 1, speed: 1, label, ref, color, mode: 'toggle', fade: 1, key: '', group: '', ...extra });
  const live = {
    bpm: 120, columns: 6, touchExclusive: true, backFade: 2,
    buttons: [
      btn('lb-pre', 'Preshow', 'sc-preshow', '#2840a0', { group: 'look' }),
      ...SONGS.slice(0, 3).map((song, i) => btn(`lb-c${i + 1}`, `${song.name} chorus`, `s${i + 1}-chorus`, hex(song.colours[1]), { group: 'look' })),
      btn('lb-bows', 'Bows', 'sc-bows', hex(WARM), { group: 'look' }),
      btn('lb-house', 'House', 'sc-house', '#ffffff', { group: 'look' }),
      btn('lb-rainbow', 'Rainbow', 'fx:ef-rainbow', '#9b59b6', { w: 2 }),
      btn('lb-strobe', 'Strobe', 'fx:ef-strobe', '#ffffff', { mode: 'flash', fade: 0, w: 2 }),
      btn('lb-hit', 'Blinders', 'sc-hit', '#f1c40f', { mode: 'flash', fade: 0, w: 2 }),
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
