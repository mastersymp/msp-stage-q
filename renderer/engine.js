// Pure lighting logic: fixtures, scenes, timelines -> DMX frames, 512 channels per universe.
// No DOM or Electron here so it can be unit-tested in Node.

export const PROFILES = {
  dimmer: { name: 'Dimmer', channels: ['Dimmer'] },
  rgb: { name: 'RGB', channels: ['Red', 'Green', 'Blue'] },
  rgbw: { name: 'RGBW', channels: ['Red', 'Green', 'Blue', 'White'] },
  drgb: { name: 'Dimmer + RGB', channels: ['Dimmer', 'Red', 'Green', 'Blue'] },
  drgbw: { name: 'Dimmer + RGBW', channels: ['Dimmer', 'Red', 'Green', 'Blue', 'White'] },
  drgbws: { name: 'Dimmer + RGBW + Strobe', channels: ['Dimmer', 'Red', 'Green', 'Blue', 'White', 'Strobe'] },
  rgbwauv: { name: 'RGBWA+UV', channels: ['Red', 'Green', 'Blue', 'White', 'Amber', 'UV'] },
  mover: { name: 'Moving head (basic 8ch)', channels: ['Pan', 'Tilt', 'Dimmer', 'Red', 'Green', 'Blue', 'White', 'Strobe'] },
  // Now in the fixture library under Czgor. Kept (but not offered in Patch) so shows and lighting
  // templates that already use it keep working.
  czgor7: {
    legacy: true,
    name: 'Czgor 36W RGB Par (7ch)',
    channels: ['Dimmer', 'Red', 'Green', 'Blue', 'Strobe', 'Mode', 'Speed'],
    ranges: {
      4: [[0, 7, 'No flash'], [8, 255, 'Strobe slow to fast']],
      5: [[0, 10, 'Manual (DMX colour)'], [11, 60, '7 fixed colours (pick with Speed)'], [61, 110, 'Gradient (speed: Speed)'],
        [111, 160, 'Pulse (speed: Speed)'], [161, 210, 'Jump (speed: Speed)'], [211, 255, 'Sound active']],
    },
  },
  custom: { name: 'Custom', channels: [] },
  library: { name: 'Fixture library', channels: [] },
};
Object.setPrototypeOf(PROFILES, null); // a damaged file's profile "constructor" is then just an unknown one

// Display name for a fixture's type.
export function fixtureTypeName(fx) {
  if (fx.profile === 'library' && fx.model) return `${fx.model.manufacturer} ${fx.model.name}${fx.model.mode ? ` (${fx.model.mode})` : ''}`;
  return (PROFILES[fx.profile] || {}).name || fx.profile;
}

const INTENSITY = /^(dimmer|intensity|master)$/i;
const COLOR = /^(red|green|blue|white|amber|uv|lime|cyan|warm ?white|cool ?white)$/i;

export function fixtureChannels(fx) {
  if (fx.profile === 'custom' || fx.profile === 'library') return fx.channels && fx.channels.length ? fx.channels : ['Ch 1'];
  return (PROFILES[fx.profile] || PROFILES.dimmer).channels;
}

export function fixtureFootprint(fx) {
  return fixtureChannels(fx).length;
}

// ---------------------------------------------------------------- universes
// Looks and frames are one flat array: universe 1 is channels 0-511, universe 2 is 512-1023, and
// so on. A show with one universe has exactly 512.
export const MAX_UNIVERSES = 16;
export const universeOf = (fx) => Math.max(1, Math.min(MAX_UNIVERSES, Math.floor(Number(fx.universe)) || 1));

// Where a fixture's channel `i` (0-based) is in a frame, or -1 when it runs off the end of its
// universe (so it never spills into the next one).
export function dmxIndex(fx, i) {
  const a = fx.address - 1 + i;
  return a >= 0 && a < 512 ? (universeOf(fx) - 1) * 512 + a : -1;
}

// A copy of a look or frame with another number of channels; new channels are at 0.
export function resizeLevels(levels, size) {
  const out = new levels.constructor(size);
  out.set(levels.length > size ? levels.subarray(0, size) : levels);
  return out;
}

// The channels effects, brightness lines and the colour tools use as a fixture's brightness. Blackout and
// the grand master reach more lights than this: see outputChannels.
export function masterChannels(fx) {
  const chs = fixtureChannels(fx);
  const dim = chs.map((n, i) => (INTENSITY.test(n) ? i : -1)).filter((i) => i >= 0);
  if (dim.length) return dim;
  return chs.map((n, i) => (COLOR.test(n) ? i : -1)).filter((i) => i >= 0);
}

// ---------------------------------------------------------------- Blackout and grand master
// What a channel does to the light, worked out from its name, for Blackout and the grand master.
//
// Fixtures from the library (and imported ones) don't all call their channels Dimmer, Red, Green...:
// "Dimmer Master", "Red All Zones", "Layer 2 Blue", "Intensity Left". Saved shows keep those names.
// Only names that are nothing but a brightness or a colour, plus which part of the light it is, count.
// "Dimmer Curve", "Strobe Master", "Red Gobo", "Fog Intensity" and "Switch 1" don't.

const COLOUR = /\b(warm ?white|cool ?white|cold ?white|red|green|blue|white|amber|uv|lime|indigo|cyan|magenta|yellow)\b/;
// Which part of the light: a word, or a number such as 3, 1/4, 1+2, 2v or 2h.
const PART = /\b(master|all|zones?|emulated|leds?|lasers?|spot|group|layer|pixels?|pars?|derby|background|cent(er|re)|outer|inner|(top|bottom|middle)-(left|right)|left|right|l|r|\d+[vh]?)\b|[\d+/\-\s]+/g;

function read(name) {
  // "Dimmer / Program Speed" has a second job in some of the light's own modes; the first is what counts.
  const [first, second] = String(name || '').toLowerCase().split(' / ').map((s) => s.trim());
  // "Pars / Derby Red" is one name for two parts, not two jobs.
  const n = second && /^(pars?|derby)$/.test(first) ? second : first;
  if (/^(dimmer|intensity|master)$/.test(n)) return second ? 'shared' : 'dimmer';
  const colour = n.match(COLOUR);
  if (colour) {
    const rest = n.replace(COLOUR, ' ').replace(/\bintensity\b/, ' ').replace(PART, '');
    if (!rest) return /^(cyan|magenta|yellow)$/.test(colour[0]) ? 'cmy' : 'colour';
    return /^(strobe|shutter)$/.test(rest) ? 'closes' : null; // "White Strobe", "Laser Red Shutter"
  }
  if (/\b(dimmer|intensity|master)\b/.test(n)) {
    const part = n.replace(/\b(dimmer|intensity)\b/, ' ');
    if (part === n && !/\d/.test(n)) return null; // a Master that says nothing about brightness
    if (part.replace(PART, '')) return null;
    if (second) return 'shared';
    return /^\s*(master|all)?\s*$/.test(part) ? 'dimmer' : 'part';
  }
  return /^flash light( \d+)? shutter$/.test(n) ? 'closes' : null;
}

// A damaged show can hold a name of any length, and names are read for every frame in a blackout.
const shortName = (n) => String(n ?? '').slice(0, 200);
const known = new Map();
// 'dimmer'  the whole light's brightness          'part'    the brightness of one part of it
// 'shared'  a dimmer that is something else in some modes
// 'colour'  the level of one colour               'cmy'     cyan, magenta or yellow: a level, or a flag in white light
// 'closes'  a shutter or strobe named after what it opens: 0 is off
// null      anything else
export function lightRole(name) {
  name = shortName(name);
  let r = known.get(name);
  if (r === undefined) {
    if (known.size > 5000) known.clear();
    known.set(name, r = read(name));
  }
  return r;
}

// Shutters and the like that turn the light off at 0, going by what the fixture says 0 does. Channels
// that pick a mode or a programme are left alone even when their 0 is off.
function closesAtZero(fx, name, i) {
  if (!/^(shutter|strobe|lasers?|.*\bleds?|.*\bcolou?rs)$/i.test(name)) return false;
  if (/^shutter$/i.test(name) && fx.defaults && fx.defaults[i] > 0) return true; // the library opens it because it's closed at 0
  const at0 = rangeAt(channelRanges(fx, i), 0);
  return at0 >= 0 && /^(closed|blackout|dimmer$)/i.test(channelRanges(fx, i)[at0][2]);
}

// What StageQ can tell from a fixture's own data about its brightness, as channel indices within it:
//   scale: what the grand master turns down
//   off:   what turns the light off at 0. Empty when StageQ can't tell how to, so it may stay on.
//   whole: `off` turns off the whole light, whatever its other channels are doing
//   flags: cyan, magenta and yellow in front of white light, where 0 is brightest
// Movement, relays, haze and mode channels are in none of them.
export function lightChannels(fx) {
  const chs = fixtureChannels(fx).map(shortName);
  const exact = chs.map((n, i) => (INTENSITY.test(n) ? i : -1)).filter((i) => i >= 0);
  let scale = exact, off = exact, whole = exact.length > 0, flagged = [];
  if (!whole) {
    const at = { dimmer: [], part: [], shared: [], colour: [], cmy: [], closes: [] };
    chs.forEach((n, i) => { const r = lightRole(n); if (r) at[r].push(i); else if (closesAtZero(fx, n, i)) at.closes.push(i); });
    // Lights that mix by hue, saturation and value: the value is the brightness.
    const hsv = ['hue', 'saturation', 'value'].map((c) => chs.findIndex((n) => n.toLowerCase() === c));
    if (hsv.every((i) => i >= 0)) at.dimmer.push(hsv[2]);
    // Cyan, magenta and yellow with no other colour are flags in white light: 0 lets it all out.
    const flags = !at.colour.length && ['cyan', 'magenta', 'yellow'].every((c) => chs.some((n) => n.toLowerCase().startsWith(c)));
    const colours = flags ? at.colour : at.colour.concat(at.cmy);
    if (flags) flagged = at.cmy;
    scale = at.dimmer.length ? at.dimmer : colours.length ? colours.concat(at.part) : at.part.length ? at.part : at.shared;
    off = [...at.dimmer, ...at.part, ...at.shared, ...colours, ...at.closes];
    whole = at.dimmer.length > 0 || (at.closes.length > 0 && chs.length === 1) || at.closes.some((i) => /^shutter$/i.test(chs[i]));
  }
  // The fine half of a 16-bit dimmer or colour would leave a glimmer.
  const fine = chs.map((n, i) => (/ fine( \d+)?( \/ .*)?$/i.test(n) ? i : -1)).filter((i) => i >= 0);
  if (fine.length) {
    const names = new Set(off.map((i) => chs[i].toLowerCase()));
    off = off.concat(fine.filter((i) => names.has(chs[i].toLowerCase().replace(/ fine( \d+)?( \/ .*)?$/, ''))));
  }
  return { scale, off, whole, flags: flagged };
}

const POSITION = /^(pan|tilt)\b(?!.*program)/i;
// Channels that can keep a light going after its brightness and colours are at 0: its own programmes, and
// ones with no real name.
const KEEPS_GOING = /macro|program|preset|\bauto|\bshows?\b|\bmode|function|effect|\bsound|pattern|colou?r|^(ch(annel)? ?\d+)?$/i;

// The person's "Goes dark with Blackout" tick on a fixture (Patch): every channel that isn't position goes to 0.
// Not the ones known to be brighter at 0.
function tickedChannels(fx, { flags }) {
  return fixtureChannels(fx).map(shortName).map((n, i) => {
    if (POSITION.test(n) || (flags.length && /^(cyan|magenta|yellow)\b/i.test(n))) return -1;
    const r = channelRanges(fx, i), at0 = rangeAt(r, 0);
    return at0 >= 0 && /^(open|white|on|full)\b/i.test(r[at0][2]) ? -1 : i;
  }).filter((i) => i >= 0);
}

// How much of a fixture Blackout turns off without the tick:
//   'all'   everything that makes light, so the tick has nothing to add
//   'part'  its brightness and colours, but something else on it can keep going
//   'none'  nothing: StageQ can't tell what its channels do
//   'never' nothing, and the tick can't help: no channel of it is known to be off at 0
export function blackoutReach(fx, known = lightChannels(fx)) {
  const chs = fixtureChannels(fx).map(shortName);
  if (known.whole ? !chs.some((n) => /\blaser/i.test(n)) : known.off.length && !chs.some((n, i) => !known.off.includes(i) && KEEPS_GOING.test(n))) return 'all';
  if (known.off.length) return 'part';
  return tickedChannels(fx, known).length ? 'none' : 'never';
}

const isTicked = (fx, known) => fx.darkOnBlackout === true && ['part', 'none'].includes(blackoutReach(fx, known));

// What Blackout and the grand master do to a fixture:
//   scale: what the grand master turns down
//   off:   what goes to 0 for Blackout, or with the grand master at 0
export function outputChannels(fx) {
  const known = lightChannels(fx);
  return { scale: known.scale, off: isTicked(fx, known) ? [...new Set([...known.off, ...tickedChannels(fx, known)])] : known.off };
}

// The fixtures that may still be lit (or running) in `frame`, a frame with Blackout on: the ones Blackout
// can't turn off, and the ones with a programme of their own going. Position doesn't count.
export function litInBlackout(fixtures, frame) {
  return fixtures.filter((fx) => {
    const known = lightChannels(fx), { off, whole } = known, chs = fixtureChannels(fx).map(shortName);
    if (isTicked(fx, known)) { // all off, unless something had to be left alone
      const dark = new Set(outputChannels(fx).off);
      return chs.some((n, i) => !dark.has(i) && !POSITION.test(n) && (!off.length || KEEPS_GOING.test(n)));
    }
    if (whole) return chs.some((n, i) => /\blaser/i.test(n) && frame[dmxIndex(fx, i)] > 0); // the dimmer may not cover it
    return chs.some((n, i) => frame[dmxIndex(fx, i)] > 0 && !/^\(unused\)$|^(pan|tilt)\b|speed|focus|zoom/i.test(n)
      && (!off.length || (!off.includes(i) && KEEPS_GOING.test(n))));
  });
}

// Returns [[dmxIndex0, value], ...] for every channel the scene sets.
export function sceneLevels(scene, fixtures) {
  const out = [];
  if (!scene) return out;
  const byId = new Map(fixtures.map((f) => [f.id, f]));
  for (const [fxId, chans] of Object.entries(scene.values || {})) {
    const fx = byId.get(fxId);
    if (!fx) continue;
    const fp = fixtureFootprint(fx);
    for (const [ci, v] of Object.entries(chans)) {
      const idx = Number(ci);
      if (idx >= fp) continue;
      const addr = dmxIndex(fx, idx);
      if (addr >= 0) out.push([addr, v]);
    }
  }
  return out;
}

// Move `look` toward the scene by `amount` (0..1). Mutates and returns `look`.
// A blackout target (scene === null with blackout flag) pulls every channel to 0.
export function applyTarget(look, target, amount) {
  const a = Math.max(0, Math.min(1, amount));
  if (target.blackout) {
    for (let i = 0; i < look.length; i++) look[i] += (0 - look[i]) * a;
  } else {
    for (const [addr, v] of target.levels) look[addr] += (v - look[addr]) * a;
  }
  return look;
}

export function targetFor(sceneId, scenesById, fixtures) {
  if (sceneId === '__blackout') return { blackout: true, levels: [] };
  return { blackout: false, levels: sceneLevels(scenesById.get(sceneId), fixtures) };
}

// Look at time t (seconds) on an audio cue's timeline, starting from `base`.
// Events are applied in time order; each fades from the look before it over `fade` seconds.
// If an event starts before the previous one's fade finishes, the earlier fade is
// frozen at the moment the later event starts (like an LTP console).
export function timelineLook(base, events, t, scenesById, fixtures, cache) {
  const look = Float32Array.from(base);
  const sorted = events.filter((e) => !e.kind || e.kind === 'look').sort((a, b) => a.time - b.time);
  for (let i = 0; i < sorted.length; i++) {
    const ev = sorted[i];
    if (ev.time > t) break;
    const next = sorted[i + 1];
    const until = next && next.time <= t ? next.time : t;
    const fade = Math.max(0, Number(ev.fade) || 0);
    const amount = fade <= 0 ? 1 : (until - ev.time) / fade;
    const key = ev.sceneId;
    let target = cache && cache.get(key);
    if (!target) {
      target = targetFor(key, scenesById, fixtures);
      if (cache) cache.set(key, target);
    }
    applyTarget(look, target, amount);
  }
  return look;
}

// Apply grand master and blackout, and round to bytes.
export function finalizeFrame(look, fixtures, master, blackout) {
  const out = new Uint8Array(look.length);
  for (let i = 0; i < look.length; i++) out[i] = Math.max(0, Math.min(255, Math.round(look[i])));
  // Channels with a resting value (e.g. a shutter that's closed at 0) get it unless a look sets them.
  for (const fx of fixtures) {
    if (!fx.defaults) continue;
    for (const [ci, v] of Object.entries(fx.defaults)) {
      const a = dmxIndex(fx, Number(ci));
      if (a >= 0 && out[a] === 0) out[a] = v;
    }
  }
  // Both only touch the channels that make light, so movers don't swing home.
  if (blackout || master < 1) {
    const dark = blackout || master <= 0;
    for (const fx of fixtures) {
      const ch = outputChannels(fx);
      for (const ci of dark ? ch.off : ch.scale) {
        const a = dmxIndex(fx, ci); if (a >= 0) out[a] = dark ? 0 : Math.round(out[a] * master);
      }
    }
  }
  return out;
}

// Linear "fade cue" from a starting look to a target over `duration` seconds.
export function fadeLook(from, target, elapsed, duration) {
  const look = Float32Array.from(from);
  const amount = duration <= 0 ? 1 : elapsed / duration;
  return applyTarget(look, target, amount);
}

// Patch overlap check: returns list of [fixtureA, fixtureB] names that overlap.
export function patchConflicts(fixtures) {
  const owner = new Map();
  const conflicts = [];
  for (const fx of fixtures) {
    const fp = fixtureFootprint(fx);
    for (let i = 0; i < fp; i++) {
      const a = dmxIndex(fx, i);
      if (a < 0) { conflicts.push([fx.name, 'outside universe']); break; }
      const o = owner.get(a);
      if (o && o !== fx) { conflicts.push([o.name, fx.name]); break; }
      owner.set(a, fx);
    }
  }
  return conflicts;
}

function usedChannels(fixtures, universe) {
  const used = new Array(512).fill(false);
  for (const fx of fixtures) {
    if (universeOf(fx) !== universe) continue;
    for (let i = 0; i < fixtureFootprint(fx); i++) if (dmxIndex(fx, i) >= 0) used[fx.address - 1 + i] = true;
  }
  return used;
}
export const channelsUsed = (fixtures, universe) => usedChannels(fixtures, universe).filter(Boolean).length;

// First address with room for `footprint` channels in one universe, or 0 when it's full.
export function freeAddressIn(fixtures, footprint, universe) {
  const used = usedChannels(fixtures, universe);
  for (let s = 0; s + footprint <= 512; s++) {
    let ok = true;
    for (let i = 0; i < footprint; i++) if (used[s + i]) { ok = false; break; }
    if (ok) return s + 1;
  }
  return 0;
}
export const nextFreeAddress = (fixtures, footprint, universe = 1) => freeAddressIn(fixtures, footprint, universe) || 1;

// First universe (of `count`) with room, and the address there.
export function nextFreeSlot(fixtures, footprint, count = 1) {
  for (let u = 1; u <= count; u++) { const address = freeAddressIn(fixtures, footprint, u); if (address) return { universe: u, address }; }
  return { universe: count, address: 1 };
}

// Addresses for `n` new fixtures in a row from universe/address on. When a universe is full they
// carry on in the free space of the next one. Fewer than `n` come back when there's no room left.
export function planAddresses(fixtures, footprint, n, start, count = 1) {
  const out = [];
  let { universe, address } = start;
  let taken = null; // once past the first universe: everything already there plus what's been placed
  while (out.length < n) {
    if (taken) address = freeAddressIn(taken, footprint, universe) || 513;
    if (address + footprint - 1 > 512) {
      if (++universe > count) break;
      taken = taken || [...fixtures];
      continue;
    }
    out.push({ universe, address });
    if (taken) taken.push({ profile: 'custom', channels: new Array(footprint).fill(''), universe, address });
    address += footprint;
  }
  return out;
}

export function formatTime(sec, withMs = true) {
  if (!isFinite(sec) || sec < 0) sec = 0;
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  const ss = withMs ? s.toFixed(2).padStart(5, '0') : String(Math.floor(s)).padStart(2, '0');
  return `${m}:${ss}`;
}

export function parseTime(str) {
  const t = String(str).trim();
  if (!t) return NaN;
  if (t.includes(':')) {
    const parts = t.split(':').map(Number);
    return parts.reduce((acc, p) => acc * 60 + p, 0);
  }
  return Number(t);
}

export function uid(prefix = 'id') {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36).slice(-3)}`;
}

// ---------------------------------------------------------------- channel value ranges
// Some channels do different things across 0-255 (0-10 off, 11-255 strobe slow→fast...).
// A fixture keeps them as fx.ranges = { [channelIndex]: [[from, to, label], ...] }.

export function channelRanges(fx, i) {
  const own = fx && fx.ranges && fx.ranges[i];
  const r = own || (fx && fx.profile !== 'custom' && PROFILES[fx.profile] && PROFILES[fx.profile].ranges && PROFILES[fx.profile].ranges[i]);
  return Array.isArray(r) && r.length ? r : null;
}

export function rangeAt(ranges, v) {
  if (!ranges || v == null) return -1;
  return ranges.findIndex(([a, b]) => v >= a && v <= b);
}

// A good value to send for a range: its middle (so "strobe slow→fast" lands mid-speed).
export function rangeValue([a, b]) {
  return Math.round((a + b) / 2);
}

// "0-10 Off" / "11 - 255: Strobe slow→fast" / "200 Sound mode", one per line.
export function parseRanges(text) {
  const out = [];
  for (const line of String(text || '').split(/\r?\n/)) {
    const m = line.trim().match(/^(\d{1,3})\s*(?:[-–—~]|to)\s*(\d{1,3})\s*[:=.)\-–—]?\s*(.*)$/i) || line.trim().match(/^(\d{1,3})()\s*[:=.)\-–—]?\s*(.*)$/);
    if (!m) continue;
    let a = Math.min(255, Number(m[1])), b = m[2] === '' ? a : Math.min(255, Number(m[2]));
    if (b < a) [a, b] = [b, a];
    out.push([a, b, (m[3] || '').trim() || `${a}–${b}`]);
  }
  return out.sort((x, y) => x[0] - y[0]);
}

export function formatRanges(ranges) {
  return (ranges || []).map(([a, b, l]) => `${a}-${b} ${l}`).join('\n');
}
