// Finds the real fixture for a light whose model was typed in MSP StageM ("Chauvet SlimPAR 56").
//
// The wrong model sends the wrong DMX, so nothing here decides on its own. It lists what the text
// could mean, and suggests a model and mode only when there is a single answer. The person sees
// every suggestion before the plot opens. A light nobody picks a model for keeps plain channels.
import { fixtureChannels, fixtureFootprint, fixtureTypeName, blackoutReach, outputChannels, universeOf } from './engine.js';
import { describeSet } from './stage-set.js';
import { knownKind } from './set-mesh.js';
import { matchLights, tidyPlot, sameLight, inWords } from './stage-plot.js';

const words = (s) => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().match(/[a-z]+|\d+/g) || [];
// How people shorten makers' names. Both sides go through this, so either way of writing it matches.
const maker = (s) => words(String(s || '').replace(/\bADJ\b/gi, 'American DJ'));
const LOOSE = new Set(['dj', 'professional', 'lighting', 'light', 'lights', 'pro', 'the', 'systems']); // often left out of a maker's name

const count = (list) => list.reduce((m, w) => m.set(w, (m.get(w) || 0) + 1), new Map());
// The words of `a` that are left once those of `b` are taken out.
function without(a, b) {
  const n = count(b);
  return a.filter((w) => { const k = n.get(w) || 0; if (k) n.set(w, k - 1); return !k; });
}

// What the text could be, best first: { f, exact }. Exact means it names this maker and this model and nothing else.
export function findModels(text, lib) {
  const said = maker(String(text || '').slice(0, 200)), out = [];
  if (!said.length) return out;
  for (const f of lib) {
    const m = maker(f.m), n = words(f.n);
    let rest = without(said, n), whole = said.length - rest.length === n.length; // every word of the model's name is there
    const bare = without(said, m); // "MegaBar" for "Mega Bar"
    if (!whole && bare.length && bare.join('') === n.join('')) { rest = without(said, bare); whole = true; }
    const named = m.some((w) => !LOOSE.has(w) && rest.includes(w));
    const extra = without(rest, m);
    if (whole && !extra.length && (named || !rest.length)) out.push({ f, exact: named, score: named ? 100 : 80 });
    else if (whole && n.join('').length > 2) out.push({ f, exact: false, score: (named ? 60 : 30) + n.length - extra.length });
    else {
      // Part of a name: "Intimidator Spot".
      if (bare.length && bare.join('').length > 2 && !without(bare, n).length) out.push({ f, exact: false, score: (named || m.some((w) => said.includes(w) && !LOOSE.has(w)) ? 50 : 20) - (n.length - bare.length) });
    }
  }
  return out.sort((a, b) => b.score - a.score || `${a.f.m} ${a.f.n}`.localeCompare(`${b.f.m} ${b.f.n}`)).slice(0, 12).map(({ f, exact }) => ({ f, exact }));
}

// The one model and mode it must be, as far as there is one: a single exact model, and a single mode with that many channels.
export function suggest(found, channels) {
  const exact = found.filter((x) => x.exact);
  if (exact.length !== 1) return { f: null, mode: -1 };
  const f = exact[0].f, fits = f.modes.map((m, i) => (m.c.length === channels ? i : -1)).filter((i) => i >= 0);
  return { f, mode: fits.length === 1 ? fits[0] : -1 };
}

// What makes a patched light this model: used for lights added on the Patch page and for a plot's.
export function libraryLight(f, m) {
  const fx = { profile: 'library', channels: [...m.c], model: { manufacturer: f.m, name: f.n, mode: m.s || m.n, key: f.k, ...(f.cat ? { cat: [...f.cat] } : {}) } };
  if (m.d) fx.defaults = { ...m.d };
  if (m.r && f.rt) fx.ranges = Object.fromEntries(Object.entries(m.r).map(([i, id]) => [i, f.rt[id]]));
  if (f.pt) fx.pt = [...f.pt];
  if (f.ba) fx.beamDeg = f.ba;
  return fx;
}

// A light that never got a model: its channels are still just numbered.
const plain = (f) => f.profile === 'custom' && !f.model && fixtureChannels(f).every((c) => /^Ch \d+$/.test(c));

function search(make, name, lib) {
  let any = [];
  for (const text of [make, make && name && `${make} ${name}`, name]) {
    const found = text ? findModels(text, lib) : [];
    if (found.some((x) => x.exact)) return found;
    if (!any.length) any = found;
  }
  return any;
}

// Which lights of a plot need a model picked, as groups of the same text and channel count:
// { text, channels, ids (the plot's lights), names, found, f, mode }. Only new lights are asked about:
// one already in the show keeps its model, mode and address, even when its channels are plain.
export function modelsToPick(show, data, lib) {
  const typed = data.plot?.models;
  if (!typed || typeof typed !== 'object') return [];
  const plot = tidyPlot(JSON.parse(JSON.stringify(data))), { pairs } = matchLights(show, plot); // matched just as applyPlot does
  const groups = new Map(), cache = new Map(); // a plot has a handful of models; a file with hundreds isn't a real one
  for (const p of plot.fixtures) {
    if (pairs.has(p)) continue;
    const own = Object.hasOwn(typed, p.id) && typed[p.id], say = (v) => (typeof v === 'string' ? v.trim().slice(0, 120) : ''), make = own ? say(own.make) : '', name = own ? say(own.name) : '', text = make || name;
    if (!text || p.profile === 'library') continue;
    const key0 = JSON.stringify([make, name]); // the gear's name can hold the model, and its maker be typed apart
    if (!cache.has(key0)) { if (cache.size >= 100) continue; cache.set(key0, search(make, name, lib)); }
    const found = cache.get(key0);
    if (!found.length && !make) continue; // a gear name alone ("Front wash") may not be a model at all
    const channels = fixtureChannels(p).length, key = JSON.stringify([key0, channels]);
    if (!groups.has(key)) groups.set(key, { text, channels, ids: [], names: [], found, ...suggest(found, channels) });
    const g = groups.get(key); g.ids.push(p.id); g.names.push(p.name || 'Light');
  }
  return [...groups.values()];
}

// A light Blackout, Panic and the grand master pass over, because nothing says which channel is its brightness or colour.
// Haze, fog and fans aren't lights, and running on through Blackout is right for them.
const AIR = /\b(haze|hazer|fog|fogger|smoke|fan)\b/i;
const staysLit = (f) => !outputChannels(f).off.length && !(f.model?.cat || []).concat(fixtureChannels(f)).some((c) => AIR.test(c));

const some = (names, n = 4) => names.slice(0, n).join(', ') + (names.length > n ? ` and ${names.length - n} more` : '');
const chs = (n) => `${n} channel${n === 1 ? '' : 's'}`;
const either = (list) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} or ${list[list.length - 1]}` : String(list[0]));

// The new lights that share channels with another light, or run past 512, as pairs of names. patchConflicts, on the Patch page, stops at
// a light's first clash, so it can pass over a new one where the show's own lights overlap already. New lights come last in the show.
function newClashes(fixtures, fresh) {
  const before = [], out = [];
  for (const f of fixtures) {
    const s = { f, u: universeOf(f), a: Number(f.address), z: Number(f.address) + fixtureFootprint(f) - 1 };
    if (fresh.has(String(f.id))) {
      const hit = before.find((o) => o.u === s.u && o.a <= s.z && o.z >= s.a);
      if (hit) out.push([hit.f.name, f.name]); else if (s.z > 512) out.push([f.name, 'outside universe']);
    }
    before.push(s);
  }
  return out;
}

// How much a file holds, counted before anything in it is tidied, to compare with what came in.
export const contentsOf = (data) => ({
  lights: Array.isArray(data?.fixtures) ? data.fixtures.length : 0,
  gear: Array.isArray(data?.stage?.set?.items) ? data.stage.set.items.length : 0,
  trusses: Array.isArray(data?.stage?.trusses) ? data.stage.trusses.length : 0,
  picture: !!data?.stage?.backdrop,
});

// What the person should know once a plot is open. `show` is the show with the plot in it, `sent` is contentsOf the file.
// `moves` are the new lights that were given another address (see overlapMoves), `byAddress` the lights applyPlot matched by address alone.
// `added` are the ids of the plot's new lights and `given` those of them that got a free address, both from applyPlot. The other lights were in
// the show before and kept their model and address, so nothing here may tell anyone to change those. The rest is worked out by comparing the two,
// not from what opening it was meant to do. Returns
// { ok: [text], check: [{ title, text }], bad: [{ title, text }], stays (what is meant to stay in StageM, or ''), lights: [{ type, n, names, channels, at }] }.
export function briefing(show, data, lib, { sent = contentsOf(data), moves = [], byAddress = [], added = [], given = [] } = {}) {
  const list = (Array.isArray(data.fixtures) ? data.fixtures : []).filter((f) => f && typeof f === 'object');
  const plot = new Map(list.map((f) => [String(f.id), f])), ids = (k) => new Set((Array.isArray(data.plot?.[k]) ? data.plot[k] : []).map(String)), away = ids('notHere'), auto = ids('autoAddress');
  const groups = new Map(), byKey = new Map(lib.map((f) => [f.k, f])), ok = [], check = [], bad = [];
  const differ = [], lit = [], moved = [], readdressed = [], unusable = [], free = [], full = [], kept = [], fresh = new Set(added), got = new Set(given), seen = new Set(), shifted = new Map(moves.map((m) => [m.id, m]));
  const add = (to, title, text) => to.push({ title, text });
  for (const f of show.fixtures) {
    const id = [f.plotId, f.id].map(String).find((x) => plot.has(x));
    if (id === undefined || away.has(id)) continue;
    const p = plot.get(id), n = fixtureChannels(f).length, key = JSON.stringify([fixtureTypeName(f), n, plain(f)]);
    seen.add(id);
    if (!groups.has(key)) groups.set(key, { type: plain(f) ? 'No model' : fixtureTypeName(f), n: 0, names: [], channels: n, at: [], fresh: [], fx: f });
    const g = groups.get(key); g.n++; g.names.push(String(f.name)); g.at.push([universeOf(f), f.address]); g.fresh.push(fresh.has(String(f.id)));
    if (['x', 'y', 'z'].some((k) => p.stage?.[k] !== undefined && !(Math.abs(Number(p.stage[k]) - Number(f.stage?.[k])) < 0.002))) moved.push(String(f.name));
    if (staysLit(f)) lit.push(f);
    if (auto.has(id)) { // the plot's address is made up
      if (got.has(String(f.id))) free.push(`${f.name} (${inWords(universeOf(f), f.address)})`);
      else (fresh.has(String(f.id)) ? full : kept).push(f);
    } else if (!shifted.has(String(f.id)) && (universeOf(f) !== universeOf(p) || Number(f.address) !== Math.round(Number(p.address)))) (fresh.has(String(f.id)) ? unusable : readdressed).push(`${f.name} (${inWords(universeOf(f), f.address)} here; ${inWords(universeOf(p), p.address)} on the plot)`);
    if (f.profile === 'library' && fixtureChannels(p).length !== n && p.profile !== 'library') differ.push(`${f.name} (${n} here, ${fixtureChannels(p).length} on the plot)`);
  }
  const lights = [...groups.values()], bare = lights.filter((g) => g.type === 'No model'), count = (gs) => gs.reduce((n, g) => n + g.n, 0);

  // what came in as it was drawn
  const set = show.stage?.set, gear = set ? set.items.length : 0, boxes = set ? set.items.filter((o) => !knownKind(o.kind)) : [], trusses = (show.stage?.trusses || []).length;
  if (set) ok.push(`${describeSet(set)}.`.replace(/^./, (c) => c.toUpperCase()));
  if (trusses) ok.push(`${trusses} ${trusses === 1 ? 'truss or tower' : 'trusses and towers'}.`);
  if (seen.size > moved.length) ok.push(`${seen.size - moved.length} light${seen.size - moved.length === 1 ? '' : 's'} where the plot has ${seen.size - moved.length === 1 ? 'it' : 'them'}.`);
  if (count(lights) > count(bare)) ok.push(`${count(lights) - count(bare)} of ${count(lights)} light${count(lights) === 1 ? '' : 's'} with a known type.`);
  if (kept.length) ok.push(`${some(kept.map((f) => String(f.name)))} ${kept.length === 1 ? 'has' : 'have'} no address in StageM and kept the ${kept.length === 1 ? 'one' : 'ones'} in your show.`);

  // what only the person can confirm
  for (const g of lights) {
    const lf = g.fx.profile === 'library' && byKey.get(g.fx.model?.key);
    if (!lf || lf.modes.length < 2) continue;
    const now = g.fx.model.mode, others = lf.modes.filter((m) => (m.s || m.n) !== now || m.c.length !== g.channels).map((m) => `${m.n || m.s} (${m.c.length}ch)`);
    add(check, `${g.fx.model.manufacturer} ${g.fx.model.name}: is it in the ${g.channels}-channel mode?`, `${some(g.names)} ${g.n === 1 ? 'is' : 'are'} patched as ${now} with ${chs(g.channels)}. This model can also be set to ${either(others.length > 6 ? [...others.slice(0, 6), 'others'] : others)}. The menu on the light must match.`);
  }
  if (free.length) add(check, `${free.length} new light${free.length === 1 ? ' has' : 's have'} no address in StageM`, `StageQ gave ${free.length === 1 ? 'it a free one' : 'them free ones'}: ${some(free)}. Set the same on the ${free.length === 1 ? 'light' : 'lights'}, or change them on the Patch page.`);
  if (moves.length) add(check, `${moves.length} new light${moves.length === 1 ? '' : 's'} moved to ${moves.length === 1 ? 'a free address' : 'free addresses'}`, `${some(moves.map((m) => `${m.name} (from ${inWords(...m.from)} to ${m.to[0] === m.from[0] ? `address ${m.to[1]}` : inWords(...m.to)})`), 60)}. Set ${moves.length === 1 ? 'it on the real light' : 'them on the real lights'}, and in StageM.`);
  if (readdressed.length) add(check, 'Addresses differ from the plot', `${some(readdressed)}. StageQ kept your show's.`);
  if (byAddress.length) add(check, `${byAddress.length} light${byAddress.length === 1 ? '' : 's'} matched only by DMX address`, `${sameLight(byAddress, 20)}. If ${byAddress.length === 1 ? 'that is' : 'any of them are'} really two lights, press Undo, change the address in StageM and open the plot again.`);
  if (differ.length) add(check, 'Channel counts differ from the plot', `${some(differ)}. StageQ uses the number here.`);

  // what didn't come in, or not as it should
  if (lit.length) add(bad, `Blackout and Panic can leave ${lit.length} light${lit.length === 1 ? '' : 's'} on`, `${some(lit.map((f) => String(f.name)))}: StageQ doesn't know which channel is the brightness, so the grand master doesn't dim ${lit.length === 1 ? 'it' : 'them'} either. On the Patch page, click Channels… and name that channel "Dimmer". If there isn't one, name the colour channels "Red", "Green" and "Blue".${lit.some((f) => f.profile === 'library') ? ' A light with a model may have a brightness channel in another mode.' : ''}${lit.some((f) => blackoutReach(f) === 'none') ? ` If you don't know the channels, tick Goes dark with Blackout for that light instead. It then goes off with Blackout and Panic, but the grand master still can't dim it part of the way. Don't tick a moving light with plain channels, because it could swing.` : ''}`);
  const clash = newClashes(show.fixtures, fresh);
  if (clash.length) add(bad, 'New lights share DMX channels', `${some(clash.map(([a, b]) => `${a} / ${b}`))}. Change the new lights' addresses on the Patch page.`);
  const sizes = new Set(full.map(fixtureFootprint)), one = sizes.size === 1;
  if (full.length) add(bad, `No free address for ${full.length} new light${full.length === 1 ? '' : 's'}`, `${some(full.map((f) => (one ? String(f.name) : `${f.name} (${chs(fixtureFootprint(f))})`)))}: no universe has ${one ? `${[...sizes][0]} free channel${sizes.has(1) ? '' : 's'}` : 'that many free channels'} in a row. Make room on the Patch page, then set ${full.length === 1 ? 'its address' : 'their addresses'} there.`);
  if (unusable.length) add(bad, "Addresses StageQ can't use", `${some(unusable)}. Set the right ones on the Patch page.`);
  const redo = bare.flatMap((g) => g.names.filter((_, i) => g.fresh[i])); // a light that was there before stays: the cues use it
  if (bare.length) add(bad, `${count(bare)} light${count(bare) === 1 ? ' has' : 's have'} no model`, `${some(bare.flatMap((g) => g.names))}: their channels are only numbered, so colour and movement controls won't work yet. Name the channels on the Patch page.${redo.length ? ` Or remove ${redo.length === count(bare) ? (redo.length === 1 ? 'it' : 'them') : `the new ${redo.length === 1 ? 'one' : 'ones'} (${some(redo)})`} there, type the model in StageM and open the plot again.` : ''}`);
  const lost = [[sent.lights - seen.size - list.filter((f) => away.has(String(f.id))).length, 'light', 'lights'], [sent.gear - gear, 'piece of gear', 'pieces of gear'], [sent.trusses - trusses, 'truss', 'trusses']].filter(([n]) => n > 0).map(([n, one, many]) => `${n} ${n === 1 ? one : many}`);
  if (lost.length) add(bad, 'Some of the plot did not come in', `${lost.join(', ')}. The file is damaged there, or holds more than StageQ can open.`);
  if (moved.length) add(bad, 'Lights not quite where the plot has them', `${some(moved)}. They are off the edge of the stage StageQ can show.`);
  if (boxes.length) add(bad, 'Gear shown as plain boxes', `${some(boxes.map((o) => o.name || 'Unnamed'))}. This StageQ has no drawing for ${boxes.length === 1 ? 'it' : 'them'}.`);
  if (sent.picture && !show.stage?.backdrop) add(bad, "The backdrop picture didn't come in", 'Add it again in the Stage page.');
  const notes = Math.round(Number(data.plot?.notes)) || 0;
  const stays = notes > 0 ? `${notes === 1 ? '1 label, area or arrow is only for the drawing, so it stays' : `${notes} labels, areas or arrows are only for the drawing, so they stay`} in StageM.` : '';
  return { ok, check, bad, stays, lights: lights.map(({ fx, fresh: _, ...g }) => g) };
}
