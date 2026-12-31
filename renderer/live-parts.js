// Which lights, or sections of a light bar, a Live layer works on. No DOM here, so it can be
// unit-tested in Node.
//
// A pick is a Map of fixture id -> null (the whole light) or a Set of sections (from 0).
// A layer has two of them: `only` (what was picked when its button was pressed; missing = every
// light) and `except` (what other buttons have taken over since).
import { colourNames, dmxIndex, fixtureChannels } from './engine.js';
import { colourChannels } from './colorwheel.js';

const DIM = /^(dimmer|intensity|master)$/i, DIM_N = /^(dimmer|intensity|master) ?\d+$/i;
const FINE = /^(red|green|blue|white|amber|uv|lime|cyan|magenta|yellow|warm ?white|cool ?white) fine( \d+)?$/i;

const cache = new Map(); // channel names -> what they are; asked for on every frame
function info(fx) {
  const chs = fixtureChannels(fx), key = chs.join('\n');
  let x = cache.get(key);
  if (x) return x;
  const c = colourChannels(chs), n = c.sections;
  const names = colourNames(chs), at = (re) => names.map((name, i) => (re.test(name) ? i : -1)).filter((i) => i >= 0);
  const exact = at(DIM), numbered = at(DIM_N);
  const own = Array.from({ length: n }, () => []); // each section's channels
  const colours = [...c.prim.flat(), ...Object.values(c.extras).flat()];
  let shared = exact, level = colours; // level: what sets how bright each part is, under the shared dimmer
  if (n > 1) {
    const fine = new Map();
    for (const i of at(FINE)) { const k = names[i].toLowerCase().replace(/ \d+$/, ''); fine.set(k, [...(fine.get(k) || []), i]); }
    const groups = [...c.prim, ...Object.values(c.extras), ...fine.values()].filter((g) => g.length >= n);
    if (numbered.length === n) groups.push(level = numbered);
    else if (exact.length === n) { groups.push(exact); shared = []; }
    for (const g of groups) for (let k = 0; k < n; k++) own[k].push(g[k]);
  }
  // `flags`: cyan, magenta and yellow, where 255 is dark and 0 lets everything through
  const section = chs.map(() => -1); // which section each channel belongs to, -1 = none
  own.forEach((o, k) => { for (const i of o) section[i] = k; });
  x = { n, own, shared, section, isShared: chs.map((_, i) => shared.includes(i)), level: chs.map((_, i) => level.includes(i)), flags: chs.map((_, i) => c.mode === 'cmy' && c.prim.some((p) => p.includes(i))) };
  if (cache.size > 500) cache.clear();
  cache.set(key, x);
  return x;
}

// How many sections of a light can be picked one by one (0 = none, it's one light).
export const liveSections = (fx) => { const { n } = info(fx); return n > 1 ? n : 0; };

// Does a section have a channel of this name to itself?
export function sectionHas(fx, names) {
  const chs = fixtureChannels(fx);
  return info(fx).own.some((o) => o.some((i) => names.has(chs[i])));
}

// The pick for these ticked lights and section numbers. A light without sections is picked whole;
// a light bar with none of these sections isn't picked. null = nothing ticked, so every light.
export function pickOf(fixtures, ids, sections) {
  const on = fixtures.filter((f) => ids.has(f.id));
  if (!on.length) return null;
  const out = new Map();
  for (const f of on) {
    const n = liveSections(f);
    if (!n || !sections.size) { out.set(f.id, null); continue; }
    const secs = [...sections].filter((k) => k < n).sort((a, b) => a - b);
    if (secs.length) out.set(f.id, secs.length === n ? null : new Set(secs));
  }
  return out;
}

// What a layer still works on: null for every light, or [{ fx, secs, rest }]. secs: null for the
// whole light or a Set; rest: it also has what the sections share (strobe, movement and so on).
export function layerParts(L, fixtures) {
  if (!L.only && !(L.except && L.except.size)) return null;
  const out = [];
  for (const fx of fixtures) {
    if (L.only && !L.only.has(fx.id)) continue;
    const mine = L.only ? L.only.get(fx.id) : null;
    const gone = L.except && L.except.has(fx.id) ? L.except.get(fx.id) : undefined;
    if (gone === null) continue;
    if (!mine && !gone) { out.push({ fx, secs: null, rest: true }); continue; }
    const secs = new Set();
    for (let k = 0, n = liveSections(fx); k < n; k++) if ((!mine || mine.has(k)) && !(gone && gone.has(k))) secs.add(k);
    if (secs.size) out.push({ fx, secs, rest: !mine });
  }
  return out;
}

// Take a pick out of a layer (another button has it now). Returns true when nothing is left of it.
export function carve(L, pick, fixtures) {
  L.except = L.except || new Map();
  for (const [id, secs] of pick) {
    const had = L.except.get(id);
    if (had === null) continue;
    L.except.set(id, secs ? new Set([...(had || []), ...secs]) : null);
  }
  const left = layerParts(L, fixtures);
  return !!left && !left.length;
}

// Do these layers together cover everything in the pick?
export function covers(layers, pick, fixtures) {
  const got = new Map(); // fixture id -> null (whole) or its sections
  for (const L of layers) {
    for (const { fx, secs } of layerParts(L, fixtures) || fixtures.map((f) => ({ fx: f, secs: null }))) {
      if (!secs || got.get(fx.id) === null) got.set(fx.id, null);
      else got.set(fx.id, new Set([...(got.get(fx.id) || []), ...secs]));
    }
  }
  const byId = new Map(fixtures.map((f) => [f.id, f]));
  return pick.size > 0 && [...pick].every(([id, secs]) => {
    if (!got.has(id)) return false;
    const g = got.get(id);
    if (g === null) return true;
    return secs ? [...secs].every((k) => g.has(k)) : g.size >= liveSections(byId.get(id));
  });
}

// Copy a layer's parts from `dst` (the look with the layer on every light) to `out` (without it).
//
// Most light bars have one dimmer for all their sections. A section can't have that to itself, so
// the dimmer goes to the brighter of the two looks and the colours make up the difference: the
// picked sections come out as bright as the layer wants, and the others stay as bright as they were.
export function takeParts(out, dst, parts) {
  for (const { fx, secs, rest } of parts) {
    const x = info(fx), count = x.section.length;
    if (!secs) { for (let i = 0; i < count; i++) { const a = dmxIndex(fx, i); if (a >= 0) out[a] = dst[a]; } continue; }
    let was = 0, want = 0;
    for (const i of x.shared) { const a = dmxIndex(fx, i); if (a >= 0) { was = Math.max(was, out[a]); want = Math.max(want, dst[a]); } }
    const now = Math.max(was, want);
    for (let i = 0; i < count; i++) {
      const a = dmxIndex(fx, i);
      if (a < 0) continue;
      if (x.isShared[i]) { out[a] = Math.max(out[a], dst[a]); continue; }
      const take = x.section[i] < 0 ? rest : secs.has(x.section[i]);
      if (take) out[a] = dst[a];
      if (now <= 0 || !x.level[i]) continue;
      const k = (take ? want : was) / now;
      if (k < 1) out[a] = x.flags[i] ? 255 - (255 - out[a]) * k : out[a] * k;
    }
  }
  return out;
}

// "2, 3" for a Set of sections.
export const sectionList = (secs) => [...secs].sort((a, b) => a - b).map((k) => k + 1).join(', ');
