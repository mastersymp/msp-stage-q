// Opening a whole MSP StageM plot in a show. The file is a lighting template with two extras:
// `stage.set` (the gear, deck and room, see stage-set.js) and `plot` (which marks it as a plot).
//
// A template replaces the show's lights. A plot must not: scenes, chases, effects and automation
// all point at the show's own lights. So the plot's lights are matched to the show's, and a
// matched light keeps its id, model, channels, DMX address and settings, and only moves to where the plot has it.
import { fixtureChannels, fixtureTypeName, MAX_UNIVERSES } from './engine.js';
import { fixturePos, stageSize, mountOf, isMover } from './aim.js';
import { tidySet, describeSet, colour } from './stage-set.js';

const copy = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const low = (s) => String(s || '').trim().toLowerCase();
const r4 = (v) => Math.round(v * 1e4) / 1e4;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const uni = (f) => Math.floor(Number(f.universe)) || 1;
// An address in words: written as 1.119 it reads like a decimal.
export const inWords = (u, a) => `universe ${u}, address ${a}`;
const at = (f) => `${uni(f)}.${Number(f.address)}`;

export const isPlot = (data) => !!(data && data.plot && typeof data.plot === 'object' && data.stage && data.stage.set);

// The lights, trusses and picture of a plot, with every number usable: the file may be damaged, or not from StageM at all.
const MAX_LIGHTS = 2000;
const num = (v, d, lo, hi) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? clamp(Number(v), lo, hi) : d);
export function tidyPlot(p) {
  const objects = (list, max) => (Array.isArray(list) ? list : []).filter((o) => o && typeof o === 'object' && !Array.isArray(o)).slice(0, max);
  p.fixtures = objects(p.fixtures, MAX_LIGHTS).map((f, i) => {
    const s = f.stage && typeof f.stage === 'object' ? f.stage : {};
    for (const [k, d, lo, hi] of [['x', 0.5, 0, 1], ['y', 0.2, 0, 1], ['z', undefined, -5, 5], ['angle', undefined, -720, 720], ['pitch', undefined, -360, 360]]) { const v = num(s[k], d, lo, hi); if (v === undefined) delete s[k]; else s[k] = v; }
    f.stage = s; f.id = String(f.id ?? `plot-${i}`); f.name = String(f.name ?? 'Light');
    f.universe = Math.round(num(f.universe, 1, 1, MAX_UNIVERSES)); f.address = Math.round(num(f.address, 1, 1, 512));
    if (f.channels !== undefined) f.channels = (Array.isArray(f.channels) ? f.channels : []).slice(0, 512).map(String);
    return f;
  });
  const T = [['x', 0.5, -5, 5], ['y', 0.15, -5, 5], ['z', 0.3, -5, 5], ['len', 4, 0, 200], ['rot', 0, -720, 720], ['size', 0.3, 0.01, 5], ['h', 4, 0, 100]];
  p.stage.trusses = objects(p.stage.trusses, 500).map((t) => { for (const [k, d, lo, hi] of T) t[k] = num(t[k], d, lo, hi); return t; });
  const Z = p.stage.size || {}, D = stageSize(null);
  p.stage.size = { w: num(Z.w, D.w, 2, 60), d: num(Z.d, D.d, 2, 40), h: num(Z.h, D.h, 2, 25) };
  p.stage.floor = num(p.stage.floor, 0.86, 0.5, 0.98);
  for (const k of ['wall', 'floorTone']) if (!colour(p.stage[k])) delete p.stage[k];
  for (const k of ['autoAddress', 'notHere']) p.plot[k] = (Array.isArray(p.plot[k]) ? p.plot[k] : []).map(String);
  if (typeof p.stage.backdrop !== 'string' || !/^data:image\//.test(p.stage.backdrop)) delete p.stage.backdrop;
  return p;
}

// Which of the show's lights each of the plot's lights is. In order: the same light (its id, or the
// plot light it was matched to last time), the same DMX address, the same name. An address StageM
// made up, because the plot had none, says nothing about which light it is.
export function matchLights(show, plot) {
  const auto = new Set((plot.plot?.autoAddress || []).map(String));
  const free = new Set(show.fixtures || []);
  const pairs = new Map(); // plot light -> { fx, by }
  const pass = (by, find) => {
    for (const p of plot.fixtures) {
      if (pairs.has(p)) continue;
      const hits = [...free].filter((f) => find(p, f));
      if (hits.length === 1 || (hits.length && by !== 'name')) { pairs.set(p, { fx: hits[0], by }); free.delete(hits[0]); }
    }
  };
  const once = (list) => { const n = new Map(); for (const f of list) n.set(low(f.name), (n.get(low(f.name)) || 0) + 1); return (f) => low(f.name) && n.get(low(f.name)) === 1; };
  const oneP = once(plot.fixtures), oneS = once(show.fixtures || []);
  pass('id', (p, f) => String(p.id) === String(f.id));
  pass('id', (p, f) => f.plotId !== undefined && String(p.id) === String(f.plotId));
  pass('address', (p, f) => !auto.has(String(p.id)) && Number(p.address) > 0 && at(p) === at(f));
  pass('name', (p, f) => oneP(p) && oneS(f) && low(p.name) === low(f.name));
  return { pairs, left: [...free], auto };
}

// The same place in metres, on a stage of another size.
function replace(fx, from, to) {
  if (!fx.stage) return fx;
  const S = stageSize(to), fl = to.floor ?? 0.86, [X, Y, Z] = fixturePos(fx, from), mount = mountOf(fx.stage, from);
  const s = { ...fx.stage, x: r4(clamp(X / S.w + 0.5, 0.01, 0.99)), z: r4(clamp(Z / S.d, 0, 1)) };
  delete s.truss; // its truss is the old rig's
  if (mount === 'floor' && Y < 0.05) { s.y = r4(fl + Math.max(0.02, s.z) * (1 - fl)); delete s.mount; } else { s.y = r4(clamp(fl * (1 - Y / S.h), 0.06, fl)); s.mount = mount; }
  return { ...fx, stage: s };
}

const PLACE = ['x', 'y', 'z', 'mount', 'truss', 'stand']; // where a light is
const AIM = ['angle', 'pitch']; // which way a fixed one points (movers aim with DMX)

// The first run of `n` free channels in universe `u`, else in the ones already in use, else in a new one.
function freeAddress(taken, u, n) {
  const last = Math.min(MAX_UNIVERSES, taken.reduce((m, t) => Math.max(m, t[0]), u)), order = new Set([u]);
  for (let v = 1; v <= MAX_UNIVERSES; v++) if (v <= last || v > u) order.add(v);
  for (const v of order) {
    for (let a = 1; a + n - 1 <= 512;) {
      const hit = taken.find((t) => t[0] === v && a <= t[2] && a + n - 1 >= t[1]);
      if (!hit) return [v, a];
      a = hit[2] + 1;
    }
  }
  return null;
}

// New lights from a plot whose channels run into another light's, or past 512, and a free address for each:
// [{ id, name, channels, from: [universe, address], to }]. Lights that were in the show before are never on the list.
// New lights of one type at exactly the same address are meant to run together, so they stay together.
// `data` is the plot as it was sent: `from` is the address written there, which can be past 512.
export function overlapMoves(show, added, data) {
  const sent = new Map((Array.isArray(data?.fixtures) ? data.fixtures : []).filter((f) => f && typeof f === 'object').map((f) => [String(f.id), f]));
  const wrote = (f) => { const a = Math.round(num(sent.get(String(f.plotId ?? f.id))?.address, f.address, -Infinity, Infinity)); return [uni(f), a > 512 ? a : Number(f.address)]; };
  const fresh = new Set(added), span = (f) => [uni(f), Number(f.address), Number(f.address) + fixtureChannels(f).length - 1];
  const hits = (s, list) => s[2] > 512 || list.some((t) => t[0] === s[0] && s[1] <= t[2] && s[2] >= t[1]);
  const taken = show.fixtures.filter((f) => !fresh.has(String(f.id))).map(span), units = new Map();
  for (const f of show.fixtures) {
    if (!fresh.has(String(f.id))) continue;
    const s = span(f), key = JSON.stringify([s, wrote(f), fixtureTypeName(f)]);
    if (!units.has(key)) units.set(key, { s, list: [] });
    units.get(key).list.push(f);
  }
  const stuck = [];
  for (const u of [...units.values()].sort((a, b) => a.s[0] - b.s[0] || a.s[1] - b.s[1])) { if (hits(u.s, taken)) stuck.push(u); else taken.push(u.s); }
  return stuck.flatMap(({ s, list }) => {
    const n = s[2] - s[1] + 1, to = freeAddress(taken, s[0], n);
    if (!to) return [];
    taken.push([to[0], to[1], to[1] + n - 1]);
    return list.map((f) => ({ id: String(f.id), name: String(f.name), channels: n, from: wrote(f), to }));
  });
}

// Open a plot in a show: returns a new show (the one passed in is left alone) and what happened.
// `models` are the real fixtures picked for some of the plot's new lights (see light-models.js): plot light id -> what to set.
export function applyPlot(show, data, models = new Map()) {
  const p = tidyPlot(copy(data)), out = copy(show);
  const set = tidySet(p.stage.set);
  const was = { ...(out.stage || {}) };
  const { pairs, left, auto } = matchLights(out, p);
  // Everything about how the stage looks in StageQ (haze, labels, background) stays the show's.
  const stage = { ...was, size: p.stage.size, floor: p.stage.floor, trusses: p.stage.trusses, set, showSet: true };
  for (const k of ['wall', 'floorTone', 'backdrop']) if (p.stage[k]) stage[k] = p.stage[k];
  out.stage = stage;

  const notHere = new Set(p.plot.notHere); // lights StageM was given but that aren't on the plot
  const placed = new Map(), added = [], counts = { matched: 0, added: 0, kept: 0, pieces: set ? set.items.length : 0, byAddress: [] };
  for (const pf of p.fixtures) {
    const hit = pairs.get(pf);
    if (!hit) {
      const model = models.get(String(pf.id));
      if (model) { Object.assign(pf, copy(model)); if (isMover(pf)) for (const k of AIM) delete pf.stage[k]; }
      added.push(pf); continue;
    }
    const f = hit.fx;
    if (notHere.has(String(pf.id))) { left.push(f); continue; }
    const s = { shape: pf.stage?.shape || 'par', beam: 1, ...(f.stage || {}) };
    for (const k of isMover(f) ? PLACE : [...PLACE, ...AIM]) { if (pf.stage?.[k] === undefined) delete s[k]; else s[k] = pf.stage[k]; }
    const o = { ...f, stage: s };
    if (hit.by === 'address' && low(pf.name) !== low(f.name)) counts.byAddress.push({ here: String(f.name), plot: pf.name, at: inWords(uni(f), f.address) });
    if (String(pf.id) !== String(f.id)) o.plotId = String(pf.id);
    if (hit.by === 'id' && !auto.has(String(pf.id)) && pf.name) o.name = pf.name;
    placed.set(f, o); counts.matched++;
  }
  const keep = new Set(left);
  out.fixtures = (out.fixtures || []).map((f) => placed.get(f) || (keep.has(f) ? replace(f, was, stage) : f));
  counts.kept = keep.size;

  // New lights go on the end. Ones without an address in the plot get the next free one in this show.
  const taken = out.fixtures.map((f) => [uni(f), Number(f.address), Number(f.address) + fixtureChannels(f).length - 1]);
  const span = (f) => [uni(f), Number(f.address), Number(f.address) + fixtureChannels(f).length - 1];
  for (const f of added) if (!auto.has(String(f.id))) taken.push(span(f));
  const ids = new Set(out.fixtures.map((f) => String(f.id))), given = []; // given: the new lights that got a free address
  for (const f of added) {
    if (ids.has(String(f.id))) { f.plotId = String(f.id); let n = 2; while (ids.has(`${f.id}-${n}`)) n++; f.id = `${f.id}-${n}`; }
    ids.add(String(f.id));
    if (auto.has(String(f.plotId ?? f.id))) {
      const spot = freeAddress(taken, 1, fixtureChannels(f).length);
      if (spot) { [f.universe, f.address] = spot; given.push(String(f.id)); }
      taken.push(span(f));
    }
    out.fixtures.push(f); counts.added++;
  }
  return { show: out, counts, added: added.map((f) => String(f.id)), given };
}

const lights = (n) => `${n} light${n === 1 ? '' : 's'}`;
// Lights matched only because they share an address: "House wash is Dimmer 3 on the plot (universe 1, address 10)".
export const sameLight = (list, n) => list.slice(0, n).map((m) => `${m.here || 'Unnamed'} is ${m.plot || 'unnamed'} on the plot (${m.at})`).join(', ') + (list.length > n ? ` and ${list.length - n} more` : '');
// What opening it does to the lights, as short sentences.
export function describeLights(c) {
  return [
    c.matched ? `${lights(c.matched)} already in your show move${c.matched === 1 ? 's' : ''} to where the plot has ${c.matched === 1 ? 'it' : 'them'}.` : '',
    c.byAddress?.length ? `${c.byAddress.length === 1 ? 'One is' : `${c.byAddress.length} are`} matched only by DMX address, under another name: ${sameLight(c.byAddress, 4)}.` : '',
    c.added ? `${lights(c.added)} ${c.added === 1 ? 'is' : 'are'} new.` : '',
    c.kept ? `${lights(c.kept)} not on the plot stay${c.kept === 1 ? 's' : ''} in your show.` : '',
  ].filter(Boolean);
}
export const describePlot = (show, c) => `${describeSet(show.stage.set)}${c.matched + c.added ? `, ${lights(c.matched + c.added)}` : ''}`;
