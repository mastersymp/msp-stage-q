// Copying one light's looks to another (Patch → "Copy looks from…"), so a light added to a finished
// show joins every look, chase and effect an existing light is in. No DOM here, so it can be
// unit-tested in Node.
//
// Only the new light's own entries change. Looks keep values by channel number, so they're matched
// by what each channel does when the two lights are different. Pan and tilt are left out: the new
// light hangs somewhere else, so the same numbers would point it at the wrong place.
import { channelRanges, fixtureChannels, lightRole, masterChannels, rangeAt } from './engine.js';
import { colourChannels, readColour, setColour } from './colorwheel.js';
import { PATTERNS, canChase, isLightChase, patternGrid, refill, sectionCount, usesColour } from './chase-lights.js';

const DIM = /^(dimmer|intensity|master)$/;
const PRIMARY = /^(red|green|blue|white|amber|uv|lime|cyan|magenta|yellow|warm ?white|cool ?white)( ?\d+)?( fine( ?\d+)?)?$/;
const MOVE = /\b(pan|tilt)\b/;
const UNNAMED = /^ch(annel)? ?\d+$/;
// Channels that mean the same on any light, even with no value ranges to compare. Others (gobo wheels,
// modes, programmes, resets...) are too different from one model to the next to copy the number.
const COMMON = /^(strobe|zoom|iris|focus|frost|fog|haze|smoke|fan|hue|saturation|value|colour temperature|cct|cto|(dimmer|red|green|blue|white|amber|uv|lime|cyan|magenta|yellow) fine)( speed)?( ?\d+)?( fine)?$/;
const norm = (s) => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ').replace(/\bcolor/g, 'colour');
const byte = (v) => Math.max(0, Math.min(255, Math.round(Number(v) || 0)));
const maxOf = (v, idx) => { const got = idx.filter((i) => v[i] !== undefined).map((i) => byte(v[i])); return got.length ? Math.max(...got) : undefined; };

// What a light's channels are for.
function read(fx) {
  const chs = fixtureChannels(fx), names = chs.map(norm);
  const at = (f) => names.map((n, i) => (f(n) ? i : -1)).filter((i) => i >= 0);
  let dims = at((n) => DIM.test(n));
  if (!dims.length) dims = at((n) => lightRole(n) === 'dimmer'); // "Dimmer Master"
  if (!dims.length && names.length === 1 && UNNAMED.test(names[0])) dims = [0]; // one channel with no name: a dimmer
  // "Red Master" is as good as Red on a light that has no plain Red
  const cols = colourChannels(chs).mode ? chs : chs.map((n) => String(n).replace(/ (master|all zones)$/i, ''));
  const c = colourChannels(cols), seen = new Map();
  // the second "Zoom" on one light goes with the second "Zoom" on the other
  const keys = names.map((n) => { const k = (seen.get(n) || 0) + 1; seen.set(n, k); return `${n}#${k}`; });
  const extras = Object.keys(c.extras);
  return { fx, chs, cols, names, keys, dims, c, extras,
    white: extras.filter((x) => /white/i.test(x)).flatMap((x) => c.extras[x]),
    colour: [...c.prim.flat(), ...Object.values(c.extras).flat()],
    // no colours to mix (just a dimmer, white LEDs or a colour wheel): counts as white
    plain: !c.mode && extras.every((x) => /white/i.test(x)) };
}

const sameModel = (a, b) => a.names.join('\n') === b.names.join('\n')
  && a.names.every((_, i) => JSON.stringify(channelRanges(a.fx, i)) === JSON.stringify(channelRanges(b.fx, i)));

// Are the colours laid out the same way, so the numbers can be used as they are?
const sameColours = (a, b) => a.c.mode === b.c.mode && a.dims.length > 0 === b.dims.length > 0
  && a.c.prim.every((p, j) => p.length === b.c.prim[j].length)
  && a.extras.join() === b.extras.join() && a.extras.every((x) => a.c.extras[x].length === b.c.extras[x].length);

// The same setting on another light's channel (strobe, gobo, zoom...), or undefined when it can't be told.
function sameSetting(a, i, b, j, v) {
  const ra = channelRanges(a.fx, i), rb = channelRanges(b.fx, j);
  if (!ra && !rb) return COMMON.test(a.names[i]) || lightRole(a.names[i]) ? v : undefined;
  if (JSON.stringify(ra) === JSON.stringify(rb)) return v;
  const k = ra && rb ? rangeAt(ra, v) : -1;
  if (k < 0) return undefined;
  const to = rb.find((r) => norm(r[2]) === norm(ra[k][2]));
  if (!to) return undefined;
  const [lo, hi] = ra[k];
  return byte(to[0] + (hi > lo ? (v - lo) / (hi - lo) : 0.5) * (to[1] - to[0]));
}

// One look's values for light `b`, made from light `a`'s: { set: { channel: value }, owns: the channels
// of `b` that now follow `a`, missed: channel names of `a` that `b` has no match for }.
function translate(a, b, v) {
  const set = {}, owns = new Set(), missed = new Set();
  const has = Object.keys(v).map(Number).filter((i) => i < a.chs.length && !MOVE.test(a.names[i]));
  const done = { set, owns, missed };
  if (sameModel(a, b)) {
    a.names.forEach((n, i) => { if (!MOVE.test(n)) owns.add(i); });
    for (const i of has) set[i] = v[i];
    return done;
  }
  const light = new Set([...a.dims, ...a.colour]); // channels of `a` handled as brightness and colour
  const dim = maxOf(v, a.dims);
  if (light.size) for (const i of [...b.dims, ...b.colour]) owns.add(i);
  if (light.size && sameColours(a, b)) {
    b.dims.forEach((j, k) => { const x = v[a.dims[Math.min(k, a.dims.length - 1)]]; if (x !== undefined) set[j] = x; });
    const copy = (from, to) => from.forEach((i, k) => { if (v[i] !== undefined) set[to[k]] = v[i]; });
    a.c.prim.forEach((p, k) => copy(p, b.c.prim[k]));
    for (const x of a.extras) copy(a.c.extras[x], b.c.extras[x]);
  } else if (light.size) {
    // A dimmer the other light doesn't have goes into its colours, and the other way round.
    const scale = !b.dims.length && dim !== undefined ? dim / 255 : 1;
    const level = maxOf(v, a.colour.filter((i) => a.c.mode !== 'cmy' || !a.c.prim.flat().includes(i)));
    const parts = Array.from({ length: a.c.sections }, (_, k) => readColour(a.cols, v, k));
    const bright = Math.max(-1, level ?? -1, ...parts.map((p) => (p ? p.level : -1))); // -1: the look sets no colour
    if (b.c.mode) {
      const n = b.c.sections;
      let want = null;
      if (a.c.mode) {
        // sections side by side; when `b` has fewer, each takes the brightest of the ones it stands for
        want = Array.from({ length: n }, (_, k) => {
          const from = Math.floor((k * a.c.sections) / n), to = Math.max(from + 1, Math.ceil(((k + 1) * a.c.sections) / n));
          const p = parts.slice(from, to).filter(Boolean).sort((x, y) => y.level - x.level)[0];
          return p ? p.rgb.map((x) => Math.round((x * p.level * scale) / 255)) : null;
        });
      } else if (a.plain && !a.extras.some((x) => b.c.extras[x])) {
        const l = a.white.length ? maxOf(v, a.white) : dim === undefined ? undefined : 255;
        want = Array(n).fill(l === undefined ? null : Array(3).fill(Math.round(l * scale)));
      }
      if (want && want.some(Boolean)) {
        if (want.every((x) => x && x.join() === want[0].join())) setColour(b.cols, set, want[0]);
        else {
          want.forEach((rgb, k) => { if (rgb) setColour(b.cols, set, rgb, { only: new Set([k]) }); });
          for (const i of Object.values(b.c.extras).flat()) if (set[i] === undefined) set[i] = 0;
        }
      }
    } else if (b.white.length && bright >= 0 && !b.extras.some((x) => a.extras.includes(x) && v[a.c.extras[x][0]] !== undefined)) {
      for (const i of b.white) set[i] = Math.round(bright * scale);
    }
    // White, amber, UV... that both have. (White is part of the colour when both mix colours.)
    for (const x of a.extras) {
      const to = b.c.extras[x] || [];
      if (x === 'White' && a.c.mode && b.c.mode) continue;
      to.forEach((j, k) => { const i = a.c.extras[x][to.length === a.c.extras[x].length ? k : 0]; if (v[i] !== undefined) set[j] = Math.round(byte(v[i]) * scale); });
      if (!to.length && !/white/i.test(x) && maxOf(v, a.c.extras[x])) missed.add(x);
    }
    // Brightness last. A light with no colours takes it from both: red at half is half, black is off.
    let d;
    if (b.colour.length) d = a.dims.length ? dim : bright >= 0 ? 255 : undefined;
    else if (bright < 0) d = dim;
    else if (!a.dims.length) d = bright;
    else if (dim !== undefined) d = Math.round((bright * dim) / 255);
    for (const j of b.dims) { if (d === undefined) delete set[j]; else set[j] = d; }
    if (a.c.mode && !b.c.mode && bright > 0) missed.add('colours');
    a.names.forEach((n, i) => { if (PRIMARY.test(n)) light.add(i); }); // fine colours don't fit another layout
  }
  const miss = (i) => { if (byte(v[i]) && !/ fine\b/.test(a.names[i])) missed.add(a.chs[i]); };
  a.names.forEach((n, i) => {
    if (light.has(i) || MOVE.test(n)) return;
    const j = b.keys.indexOf(a.keys[i]);
    if (j < 0 || b.dims.includes(j) || b.colour.includes(j)) { miss(i); return; }
    if (v[i] === undefined) { owns.add(j); return; }
    const x = sameSetting(a, i, b, j, v[i]);
    if (x === undefined) { miss(i); return; }
    owns.add(j); set[j] = x;
  });
  return done;
}

const canEffect = (fx, { type, path }) => (type === 'rainbow' || type === 'colorfade'
  ? (path && sectionCount(fx) > 1) || ['red', 'green', 'blue'].some((c) => fixtureChannels(fx).some((n) => String(n).toLowerCase() === c)) : masterChannels(fx).length > 0);

// Put the new light in a chase, on the same steps as the old one. Returns false when it can't do the chase.
function joinChase(ch, from, to, fixtures) {
  if (!canChase(to, ch.change, ch.param)) return false;
  const mine = ch.lights.map((l, r) => ({ sec: l.sec, r })).filter((x) => ch.lights[x.r].fx === from.id);
  const n = ch.change === 'channel' ? 1 : sectionCount(to), of = sectionCount(from);
  let add = [];
  if (mine.some((x) => x.sec == null) || n < 2) add = [{ light: { fx: to.id }, r: mine[0].r }];
  else {
    for (let sec = 0; sec < n; sec++) {
      const x = mine.find((m) => m.sec === Math.floor((sec * of) / n));
      if (x) add.push({ light: { fx: to.id, sec }, r: x.r });
    }
    if (!add.length) add = [{ light: { fx: to.id }, r: mine[0].r }];
  }
  const off = usesColour(ch.change) ? null : 0, was = ch.lights.length;
  ch.lights = [...ch.lights, ...add.map((x) => x.light)];
  ch.grid = (ch.grid || []).map((row) => [...Array.from({ length: was }, (_, r) => row[r] ?? off), ...add.map((x) => row[x.r] ?? off)]);
  // A pattern that follows the beam layouts goes on doing so, with the new light run by its own layout,
  // as long as that leaves the other lights on the steps they had.
  if (Object.hasOwn(PATTERNS, ch.pattern) && PATTERNS[ch.pattern].path) {
    const { grid } = refill({ ...ch }, fixtures), others = (g) => JSON.stringify(g.map((row) => row.slice(0, was)));
    if (others(grid) === others(ch.grid)) ch.grid = grid; else ch.pattern = 'custom';
    return true;
  }
  // Filling the pattern in again would give every light other steps, so these are now set by hand
  // (unless the pattern comes out the same with the new light in it).
  if (ch.pattern !== 'custom' && !(Object.hasOwn(PATTERNS, ch.pattern) && JSON.stringify(patternGrid(ch.pattern, ch.lights.length, ch.change, ch.colors)) === JSON.stringify(ch.grid))) ch.pattern = 'custom';
  return true;
}

// How many looks, chases and effects a light is in by name.
export function usesOf(show, id) {
  return {
    looks: (show.scenes || []).filter((s) => s.values && Object.keys(s.values[id] || {}).length).length,
    chases: (show.chases || []).filter((c) => isLightChase(c) && (c.lights || []).some((l) => l.fx === id)).length,
    effects: (show.effects || []).filter((e) => (e.fixtures || []).includes(id)).length,
  };
}

// Copy light `fromId`'s looks to light `toId`. Changes `show`. Returns what happened, for the message:
// looks, chases, effects: how many the light joined; replaced: looks where it had settings of its own
// that changed; skipped: names of looks, chases and effects it can't do; missed: channel names with no
// match on it; aims: pan or tilt wasn't copied to a light that can move.
export function copyLooks(show, fromId, toId) {
  const out = { looks: 0, chases: 0, effects: 0, replaced: 0, skipped: [], missed: [], aims: false };
  const from = (show.fixtures || []).find((f) => f.id === fromId), to = (show.fixtures || []).find((f) => f.id === toId);
  if (!from || !to || from === to) return out;
  const a = read(from), b = read(to), missed = new Set(), joined = new Set();
  for (const sc of show.scenes || []) {
    const v = sc.values && sc.values[fromId];
    if (!v || !Object.keys(v).length) continue;
    const moves = Object.keys(v).filter((i) => a.names[i] && MOVE.test(a.names[i])).length;
    if (moves && b.names.some((n) => MOVE.test(n))) out.aims = true;
    const t = translate(a, b, v);
    t.missed.forEach((n) => missed.add(n));
    if (!Object.keys(t.set).length) { if (moves < Object.keys(v).length) out.skipped.push(sc.name); continue; }
    const had = sc.values[toId] || {}, next = {};
    for (const [i, x] of Object.entries(had)) if (!t.owns.has(Number(i))) next[i] = x;
    Object.assign(next, t.set);
    if (Object.keys(had).some((i) => next[i] !== had[i])) out.replaced++;
    sc.values[toId] = next;
    joined.add(sc.id);
    out.looks++;
  }
  for (const ch of show.chases || []) {
    // one that steps through looks comes along with them
    if (!isLightChase(ch)) { if ((ch.steps || []).some((id) => joined.has(id))) out.chases++; continue; }
    if (!(ch.lights || []).some((l) => l.fx === fromId) || ch.lights.some((l) => l.fx === toId)) continue;
    if (joinChase(ch, from, to, show.fixtures)) out.chases++; else out.skipped.push(ch.name);
  }
  for (const ef of show.effects || []) {
    if (!(ef.fixtures || []).includes(fromId) || ef.fixtures.includes(toId)) continue; // none ticked: it's on every light already
    if (canEffect(to, ef)) { ef.fixtures = [...ef.fixtures, toId]; out.effects++; } else out.skipped.push(ef.name);
  }
  out.missed = [...missed];
  return out;
}

// The light to offer first: the same kind of light in the most looks, else the light in the most looks.
export function bestSource(show, toId) {
  const to = (show.fixtures || []).find((f) => f.id === toId);
  if (!to) return null;
  const b = read(to), others = show.fixtures.filter((f) => f.id !== toId);
  const score = (f) => { const u = usesOf(show, f.id), n = u.looks + u.chases + u.effects; return n + (n && sameModel(read(f), b) ? 1e6 : 0); };
  return others.reduce((best, f) => (!best || score(f) > score(best) ? f : best), null);
}
