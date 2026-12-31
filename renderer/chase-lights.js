// Chases made straight from lights: which lights (or sections of a light bar), what changes on
// them, and a grid of steps. No looks involved. No DOM here, so it can be unit-tested in Node.
//
// A chase with a `change` other than 'looks' is one of these:
//   change   'both' (brightness and colour) | 'brightness' | 'colour' | 'channel' (one named channel)
//   lights   [{ fx: fixture id, sec?: section of a light bar, from 0 }, ...] in running order
//   grid     one row per step, one cell per light. A cell is 0/1, or for 'both' and 'colour' a
//            colour ('#rrggbb') or null.
//   pattern  how the grid was filled (PATTERNS), or 'custom' once it's been edited by hand
//   colors   the colours a pattern uses
//   hi, lo   levels (0-1) of "on" and "off" for brightness and channels
//   param    the channel's name, for 'channel'
// Chases without `change` are the older kind that step through looks (see fx.js).
import { dmxIndex, fixtureChannels } from './engine.js';
import { geometry, placeOn } from './beam-layout.js';
import { colourChannels, extraChannels, fromHex, setColour } from './colorwheel.js';

export const CHANGES = {
  both: { name: 'Brightness + colour', desc: 'Lights that are on show their colour, the rest go dark.' },
  brightness: { name: 'Brightness', desc: 'Only the brightness changes, so the chase runs over whatever colour the lights already have. The preview shows lights with nothing on them in white.' },
  colour: { name: 'Colour', desc: 'Only the colour changes, so the lights keep the brightness they already have. Empty steps leave a light\'s colour alone.' },
  channel: { name: 'Another channel', desc: 'One other channel, such as pan, tilt, zoom or strobe.' },
  looks: { name: 'Whole looks', desc: 'Steps through looks you made under Scenes.' },
};
export const isLightChase = (ch) => !!(ch && ch.change && ch.change !== 'looks' && CHANGES[ch.change]);
export const usesColour = (change) => change === 'both' || change === 'colour';

const DIM = /^(dimmer|intensity|master)$/i;
const infoCache = new Map(); // channel names -> what they are; the same few sets are asked for on every frame
// Asking once per light and frame is cheap; pass the answer on instead of asking for every section.
export function info(fx) {
  const chs = fixtureChannels(fx);
  const key = chs.join('\n');
  let x = infoCache.get(key);
  if (!x) {
    const c = colourChannels(chs, true); // plain names only: see colourNames in engine.js
    x = { chs, dims: chs.map((n, i) => (DIM.test(n) ? i : -1)).filter((i) => i >= 0), mode: c.mode, sections: c.sections, prim: c.prim, extras: Object.keys(c.extras), c };
    if (infoCache.size > 500) infoCache.clear();
    infoCache.set(key, x);
  }
  return x;
}
// Put a colour on one section of a light (or all of it: sec null) in `look`. w: how much of it, 0-1.
export function paintSection(look, fx, sec, rgb, w = 1, x = info(fx)) {
  const v = {};
  setColour(x.chs, v, rgb, { only: sec === null ? null : new Set([sec]), c: x.c, dimmers: x.dims });
  for (const i of x.dims) delete v[i];
  for (const i of Object.keys(v)) { const a = dmxIndex(fx, Number(i)); if (a >= 0) look[a] += (v[i] - look[a]) * w; }
}
// Dim one section by scaling its own colour; a dimmer the whole light shares is left alone.
export function scaleSection(look, fx, sec, level, w = 1, x = info(fx)) {
  const only = new Set([sec]);
  const put = (i, f) => { const a = dmxIndex(fx, i); if (a >= 0) look[a] += (f(look[a]) - look[a]) * w; };
  for (const p of x.prim) put(p[sec], x.mode === 'cmy' ? (v) => 255 - (255 - v) * level : (v) => v * level);
  for (const n of x.extras) for (const i of extraChannels(x.chs, n, only, x.c)) put(i, (v) => v * level);
}
// Where one entry of a chase's lights is along a path (see PATHS in beam-layout.js), or null for a whole light.
function placeOf(byId, l, path) {
  const fx = byId.get(l.fx), n = fx && l.sec != null ? sectionCount(fx) : 1;
  return n > 1 && l.sec < n ? placeOn(geometry(fx.layout, n), path, l.sec) : null;
}
// How many sections a light has that can be chased one by one (1 = none, it's one light).
export const sectionCount = (fx) => Math.max(1, info(fx).sections);

// Can this kind of chase do anything on this light?
export function canChase(fx, change, param) {
  const x = info(fx);
  if (change === 'colour') return !!x.mode;
  if (change === 'channel') return x.chs.some((n) => same(n, param));
  return !!x.mode || x.dims.length > 0 || x.chs.length === 1;
}
const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

// Channels worth offering for 'channel': everything that isn't brightness, colour or a fine channel.
export function chaseParams(fixtures) {
  const out = new Map();
  for (const fx of fixtures) {
    const x = info(fx);
    const colour = new Set([...x.prim.flat(), ...x.extras.flatMap((n) => extraChannels(x.chs, n, null, x.c))]);
    x.chs.forEach((n, i) => { if (!DIM.test(n) && !colour.has(i) && !/\bfine\b|unused/i.test(n) && !out.has(n.toLowerCase())) out.set(n.toLowerCase(), n); });
  }
  return [...out.values()];
}

// Left to right as the lights stand on the stage. Lights at the same spot keep their Patch order.
export const leftToRight = (fixtures) => [...fixtures].sort((a, b) => (a.stage?.x ?? 0) - (b.stage?.x ?? 0));
// Lights in running order. split: a light bar counts as
// one light per section.
export function lightsFor(fixtures, change, { split = false, param } = {}) {
  return leftToRight(fixtures.filter((f) => canChase(f, change, param)))
    .flatMap((f) => (split && change !== 'channel' ? wholeOrSections(f, true) : [{ fx: f.id }]));
}
export function wholeOrSections(fx, split) {
  const n = sectionCount(fx);
  return split && n > 1 ? Array.from({ length: n }, (_, sec) => ({ fx: fx.id, sec })) : [{ fx: fx.id }];
}
// With only a few lights, a chase along them is dull: run it along the sections of light bars instead.
export const splitByDefault = (fixtures, change) => lightsFor(fixtures, change).length < 4;

// ---------------------------------------------------------------- patterns

const ALL = ['both', 'brightness', 'channel'];
// at(step, light, lights, colours) -> is the light on, and in which colour (an index into the colours)
const range = (n, f) => Array.from({ length: n }, (_, i) => f(i));
export const PATTERNS = {
  each: { name: 'One at a time, left to right', for: [...ALL, 'colour'], steps: (n) => n, at: (s, i) => i === s && i },
  back: { name: 'One at a time, right to left', for: [...ALL, 'colour'], steps: (n) => n, at: (s, i, n) => i === n - 1 - s && i },
  pairs: { name: 'Two at a time', for: [...ALL, 'colour'], steps: (n) => Math.ceil(n / 2), at: (s, i) => Math.floor(i / 2) === s && s },
  trio: { name: 'Every third light', for: [...ALL, 'colour'], steps: () => 3, at: (s, i) => i % 3 === s && s },
  oddeven: { name: 'Odd / even', for: ALL, steps: () => 2, at: (s, i) => i % 2 === s && s },
  halves: { name: 'Left half / right half', for: ALL, steps: () => 2, at: (s, i, n) => (i < n / 2 ? 0 : 1) === s && s },
  build: { name: 'Build up, left to right', for: [...ALL, 'colour'], steps: (n) => n, at: (s, i) => i <= s && i },
  gap: { name: 'All on, a dark gap runs across', for: ALL, steps: (n) => n, at: (s, i) => i !== s && i },
  inout: { name: 'Outside in', for: [...ALL, 'colour'], steps: (n) => Math.ceil(n / 2), at: (s, i, n) => Math.min(i, n - 1 - i) === s && s },
  outin: { name: 'Middle out', for: [...ALL, 'colour'], steps: (n) => Math.ceil(n / 2), at: (s, i, n) => Math.min(i, n - 1 - i) === Math.ceil(n / 2) - 1 - s && s },
  blink: { name: 'All on / off', for: ALL, steps: (n, m) => 2 * m, at: (s) => s % 2 === 0 && s / 2 },
  together: { name: 'All together, colour by colour', for: ['both', 'colour'], steps: (n, m) => m, at: (s) => s },
  move: { name: 'Colours move along the lights', for: ['both', 'colour'], steps: (n, m) => m, at: (s, i, n, m) => (((i - s) % m) + m) % m },
  // These follow the lights' beam layouts, on every light at once. A light run as a whole is on in the first step.
  cols: { name: 'Column by column, left to right', path: 'right' },
  colsback: { name: 'Column by column, right to left', path: 'left' },
  rows: { name: 'Row by row, top to bottom', path: 'down' },
  rowsup: { name: 'Row by row, bottom to top', path: 'up' },
  ringsout: { name: 'Ring by ring, from the middle out', path: 'out' },
  ringsin: { name: 'Ring by ring, from the outside in', path: 'in' },
  around: { name: 'Around, clockwise', path: 'clock' },
};
// Which step a place is in. The little extra is for places worked out as a fraction of a turn, where 3 can come out as 2.9999999.
const stepOf = (x) => Math.floor(x.at + 1e-6);
// Steps with no light in them are left out, so a chase never goes dark part way (seven sections in a grid
// have no light a third of the way round, say).
function closeUp(places) {
  const used = [...new Set(places.map(stepOf))].sort((a, b) => a - b), to = new Map(used.map((s, i) => [s, i]));
  return places.map((x) => ({ at: to.get(stepOf(x)), count: used.length }));
}
for (const p of Object.values(PATTERNS)) {
  if (p.path) Object.assign(p, { for: [...ALL.slice(0, 2), 'colour'], steps: (n, m, places) => Math.max(1, ...places.map((x) => x.count)), at: (s, i, n, m, places) => stepOf(places[i]) === s && s });
}
export const patternsFor = (change, sections = false) => Object.entries(PATTERNS).filter(([, p]) => p.for.includes(change) && (sections || !p.path));

// places: for the patterns that follow a layout, where each light is: [{ at, count }]. Without it the lights count as one row.
export function patternGrid(key, n, change, colors, places = range(n, (at) => ({ at, count: n }))) {
  const p = PATTERNS[key];
  if (!p || !n) return [];
  const cols = usesColour(change) ? (colors && colors.length ? colors : ['#ffffff']) : ['on'];
  const m = cols.length;
  if (p.path) places = closeUp(places);
  return range(p.steps(n, m, places), (s) => range(n, (i) => {
    const hit = p.at(s, i, n, m, places);
    if (!usesColour(change)) return hit === false ? 0 : 1;
    return hit === false ? null : cols[hit % m];
  }));
}

export function newLightChase(id, name, { change = 'both', lights = [], pattern = 'each', colors = ['#ffffff'], fixtures, ...rest } = {}) {
  const ch = { id, name, color: '#f39c12', steps: [], bpm: 120, beatsPerStep: 1, fade: 0, mode: 'loop', useTempo: false,
    change, lights, pattern, colors: [...colors], hi: 1, lo: 0, param: '', dimmerUp: change === 'colour', ...rest };
  return refill(ch, fixtures);
}

// ---------------------------------------------------------------- editing (these change the chase)

// Fill the grid from its pattern again (a grid edited by hand is left alone). fixtures: the show's
// lights, for patterns that follow their beam layouts; without them those keep the grid they have.
export function refill(ch, fixtures) {
  if (ch.pattern !== 'custom') {
    if (!PATTERNS[ch.pattern] || !PATTERNS[ch.pattern].for.includes(ch.change)) ch.pattern = ch.change === 'colour' ? 'move' : 'each';
    const { path } = PATTERNS[ch.pattern];
    if (path && !fixtures && ch.grid && ch.grid.length) return ch;
    const byId = path && fixtures && new Map(fixtures.map((f) => [f.id, f]));
    ch.grid = patternGrid(ch.pattern, ch.lights.length, ch.change, ch.colors, byId ? ch.lights.map((l) => placeOf(byId, l, path) || { at: 0, count: 1 }) : undefined);
  }
  return ch;
}

const keyOf = (l) => `${l.fx}/${l.sec ?? ''}`;
// A light's beam layout changed: fill the chases that follow it again. Returns the ones whose steps changed.
export function relayoutChases(chases, id, fixtures) {
  return (chases || []).filter((ch) => {
    if (!isLightChase(ch) || !PATTERNS[ch.pattern]?.path || !(ch.lights || []).some((l) => l.fx === id)) return false;
    const was = JSON.stringify(ch.grid);
    return JSON.stringify(refill(ch, fixtures).grid) !== was;
  });
}

// Use these lights. In a grid edited by hand each light keeps its own steps and new ones start empty.
export function setLights(ch, lights, fixtures) {
  const was = new Map((ch.lights || []).map((l, i) => [keyOf(l), i]));
  ch.grid = (ch.grid || []).map((row) => lights.map((l) => row[was.get(keyOf(l))] ?? (usesColour(ch.change) ? null : 0)));
  ch.lights = lights;
  return refill(ch, fixtures);
}

// Change what the chase does. Steps set by hand stay on where they were on.
export function setChange(ch, change, fixtures) {
  const from = ch.change;
  ch.change = change;
  if (change === 'looks') return ch;
  Object.assign(ch, { lights: ch.lights || [], grid: ch.grid || [], pattern: ch.pattern || 'each', colors: ch.colors && ch.colors.length ? ch.colors : ['#ffffff'], hi: ch.hi ?? 1, lo: ch.lo ?? 0, param: ch.param || '' });
  if (change === 'colour' && from !== 'colour') ch.dimmerUp = true;
  ch.grid = ch.grid.map((row) => row.map((v) => (usesColour(change) ? (typeof v === 'string' ? v : v ? ch.colors[0] : null) : v ? 1 : 0)));
  return refill(ch, fixtures);
}

// Swap one of the chase's colours for another, everywhere it's used.
export function swapColour(ch, i, to) {
  const from = ch.colors[i];
  ch.colors[i] = to;
  ch.grid = (ch.grid || []).map((row) => row.map((v) => (v && v === from ? to : v)));
  return ch;
}

// ---------------------------------------------------------------- output

const lerp = (a, b, k) => a + (b - a) * k;
const num = (v, d) => { const n = Number(v ?? d); return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : d; };

// Put the chase on `look`, part way (k, 0-1) from step `prev` to step `cur`. `amount` blends it in.
export function applyLightSteps(look, ch, { prev, cur, k }, amount, fixtures) {
  const A = (ch.grid && ch.grid[prev]) || [], B = (ch.grid && ch.grid[cur]) || [];
  const hi = num(ch.hi, 1), lo = num(ch.lo, 0);
  const byId = new Map(fixtures.map((f) => [f.id, f]));
  const infos = new Map(); // light -> info
  const opened = new Set(); // lights whose shared dimmer has been opened already
  (ch.lights || []).forEach((L, r) => {
    const fx = byId.get(L.fx); if (!fx) return;
    let x = infos.get(fx);
    if (!x) infos.set(fx, x = info(fx));
    const sec = L.sec != null && x.sections > 1 ? L.sec : null;
    if (sec !== null && sec >= x.sections) return;
    const p = A[r], q = B[r];
    const put = (i, v, w = 1) => { const a = dmxIndex(fx, i); if (a >= 0) look[a] += (v - look[a]) * amount * w; };
    const openDimmer = (v, w = 1, onlyIfOff = false) => {
      if (opened.has(fx.id)) return;
      opened.add(fx.id);
      for (const i of x.dims) { const a = dmxIndex(fx, i); if (a >= 0 && (!onlyIfOff || look[a] < 1)) put(i, v, w); }
    };
    const paint = (rgb, w = 1) => paintSection(look, fx, sec, rgb, amount * w, x);

    if (ch.change === 'channel') {
      const v = 255 * lerp(lo, hi, lerp(p ? 1 : 0, q ? 1 : 0, k));
      x.chs.forEach((n, i) => { if (same(n, ch.param)) put(i, v); });
      return;
    }
    if (ch.change === 'brightness') {
      const level = lerp(lo, hi, lerp(p ? 1 : 0, q ? 1 : 0, k));
      if (sec === null && x.dims.length) { for (const i of x.dims) put(i, 255 * level); return; }
      if (!x.mode) { if (x.chs.length === 1) put(0, 255 * level); return; }
      // No dimmer of its own: scale the colour under it. A light with no dimmer at all and no
      // colour set runs in white, so the chase can be seen.
      const prim = sec === null ? x.prim.flat() : x.prim.map((c) => c[sec]);
      const rest = x.extras.flatMap((n) => extraChannels(x.chs, n, sec === null ? null : new Set([sec]), x.c));
      const at = (i) => { const a = dmxIndex(fx, i); return a >= 0 ? look[a] : 0; };
      const flip = x.mode === 'cmy';
      const dark = !x.dims.length && !flip && [...prim, ...rest].every((i) => at(i) < 1);
      if (dark) { paint([255 * level, 255 * level, 255 * level]); return; }
      for (const i of prim) put(i, flip ? 255 - (255 - at(i)) * level : at(i) * level);
      for (const i of rest) put(i, at(i) * level);
      return;
    }
    const a = fromHex(p), b = fromHex(q);
    const rgb = a && b ? a.map((v, i) => lerp(v, b[i], k)) : a || b;
    const on = lerp(a ? 1 : 0, b ? 1 : 0, k);
    if (ch.change === 'colour') {
      if (!rgb || !x.mode || on <= 0) return;
      paint(rgb, on);
      if (ch.dimmerUp) openDimmer(255, on, true);
      return;
    }
    // both
    const level = hi * on;
    if (sec === null && x.dims.length) { for (const i of x.dims) put(i, 255 * level); if (rgb && x.mode) paint(rgb); return; }
    if (!x.mode) { if (x.chs.length === 1) put(0, 255 * level); return; }
    paint((rgb || [0, 0, 0]).map((v) => v * level));
    openDimmer(255);
  });
  return look;
}
