// Automation lines on a song's timeline: points joined by straight lines, like a DAW.
// No DOM or Web Audio here, so it can be tested in Node. Times are seconds in the audio file,
// so a loop repeats its automation and seeking always lands on the right value.
//
//   cue.volAuto   = [{ t, db }]   on top of the cue's own volume (0 = the cue's volume, SILENT = off)
//   cue.lightAuto = [{ id, target, param, points: [{ t, v }] }]   v is 0-1
//     target: 'all' | 'type:<fixture type name>' | 'fx:<fixture id>'
//     param:  'bright' (scales the lights' brightness, 1 = as programmed)
//             or a channel name such as 'Red' or 'Pan' (sets that channel, 1 = 255)
//
// Before the first point a line holds the first point's value, and after the last one the last's.
import { dmxIndex, fixtureChannels, fixtureTypeName, masterChannels } from './engine.js';

export const SILENT = -120;      // an automation point all the way down
export const POINT_GAP = 0.01;   // points on one line stay at least this far apart (seconds)
const MAX_GAIN = Math.pow(10, 12 / 20);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Value of a line at time t; `get` reads a point's value.
export function valueAt(points, t, get = (p) => p.v) {
  const n = points.length;
  if (!n) return null;
  if (t <= points[0].t) return get(points[0]);
  if (t >= points[n - 1].t) return get(points[n - 1]);
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (points[m].t <= t) lo = m; else hi = m; }
  const a = points[lo], b = points[hi];
  return get(a) + (get(b) - get(a)) * ((t - a.t) / (b.t - a.t));
}

// ---------------------------------------------------------------- volume
// Lines are straight in fader travel (the fourth root of the gain, the same scale the waveform's
// volume line is drawn with), so what you hear moves the way the line looks.
const travel = (p) => (p.db <= -100 ? 0 : Math.pow(10, p.db / 80));

// How much the automation turns the cue's volume up or down at time t (1 = unchanged).
export function volAutoGain(points, t) {
  if (!points || !points.length) return 1;
  return Math.pow(valueAt(points, t, travel), 4);
}
// The cue's volume with its automation, as a gain. Never above the top of the volume line (+12 dB).
export function volumeGainAt(baseGain, points, t) {
  if (!points || !points.length) return baseGain;
  return Math.min(Math.max(MAX_GAIN, baseGain), baseGain * volAutoGain(points, t));
}

// ---------------------------------------------------------------- lights

export const hasLightAuto = (c) => !!(c && (c.lightAuto || []).some((l) => l.points && l.points.length));

export function laneFixtures(lane, fixtures) {
  const tg = String(lane.target || 'all');
  if (tg === 'all') return fixtures;
  if (tg.startsWith('fx:')) return fixtures.filter((f) => f.id === tg.slice(3));
  if (tg.startsWith('type:')) return fixtures.filter((f) => fixtureTypeName(f) === tg.slice(5));
  return [];
}

export function laneName(lane, fixtures) {
  const tg = String(lane.target || 'all');
  const what = lane.param === 'bright' ? 'Brightness' : lane.param;
  let who = 'All lights';
  if (tg.startsWith('type:')) who = `All ${tg.slice(5)}`;
  else if (tg.startsWith('fx:')) { const f = fixtures.find((x) => x.id === tg.slice(3)); who = f ? f.name : '(missing light)'; }
  return `${who}: ${what}`;
}

// What a line can be put on: all the lights, every light of one type (when there are several), or one light.
export function autoTargets(fixtures) {
  const types = new Map();
  for (const f of fixtures) { const n = fixtureTypeName(f); types.set(n, (types.get(n) || 0) + 1); }
  return [
    { target: 'all', label: 'All lights' },
    ...[...types].filter(([, n]) => n > 1 && types.size > 1).map(([n, k]) => ({ target: `type:${n}`, label: `All ${n} (${k})` })),
    ...fixtures.map((f) => ({ target: `fx:${f.id}`, label: f.name })),
  ];
}
// What can be automated on a target: brightness, then each channel its lights have.
export function autoParams(target, fixtures) {
  const names = new Set();
  for (const f of laneFixtures({ target }, fixtures)) for (const n of fixtureChannels(f)) names.add(n);
  return ['bright', ...names];
}

export const laneValueText = (lane, v) => (lane.param === 'bright' ? `${Math.round(v * 100)}%` : String(Math.round(v * 255)));

// Change `look` (the DMX levels) by the cue's light automation at time t. Channel lines go first and
// brightness last, so a brightness line also dims a light whose colour channel is automated.
export function applyLightAuto(look, lanes, t, fixtures) {
  for (const bright of [false, true]) {
    for (const lane of lanes || []) {
      if ((lane.param === 'bright') !== bright || !lane.points || !lane.points.length) continue;
      const v = clamp(valueAt(lane.points, t), 0, 1);
      for (const fx of laneFixtures(lane, fixtures)) {
        const idx = bright ? masterChannels(fx) : fixtureChannels(fx).map((n, i) => (n === lane.param ? i : -1)).filter((i) => i >= 0);
        for (const ci of idx) {
          const a = dmxIndex(fx, ci);
          if (a >= 0) look[a] = bright ? look[a] * v : v * 255;
        }
      }
    }
  }
  return look;
}

// ---------------------------------------------------------------- editing

// Add a point, in time order. One that's already (almost) there is replaced. Returns its index.
export function addPoint(points, p) {
  const near = points.findIndex((q) => Math.abs(q.t - p.t) < POINT_GAP);
  if (near >= 0) { points[near] = { ...p, t: points[near].t }; return near; }
  let i = points.findIndex((q) => q.t > p.t);
  if (i < 0) i = points.length;
  points.splice(i, 0, p);
  return i;
}
// Where point i may go: between its neighbours, inside the song.
export function clampPointTime(points, i, t, duration) {
  const lo = i > 0 ? points[i - 1].t + POINT_GAP : 0;
  const hi = i < points.length - 1 ? points[i + 1].t - POINT_GAP : duration;
  return Math.max(lo, Math.min(hi, t));
}
// Points for a dip: down over `ramp` seconds, held, and back up to where the line was.
// Any points inside the dip are replaced.
export function addDip(points, { t, hold, ramp, duration, make }) {
  const t0 = clamp(t, 0, duration), t1 = Math.min(duration, t0 + ramp), t2 = Math.min(duration, t1 + hold), t3 = Math.min(duration, t2 + ramp);
  const before = make(t0, false), after = make(t3, false), low0 = make(t1, true), low1 = make(t2, true);
  const out = points.filter((p) => p.t < t0 - POINT_GAP || p.t > t3 + POINT_GAP);
  for (const p of [before, low0, low1, after]) if (!out.some((q) => Math.abs(q.t - p.t) < POINT_GAP)) addPoint(out, p);
  return out;
}
