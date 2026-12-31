// Colour wheel maths: which of a fixture's channels make its colour, and what to send them for a
// picked colour. No DOM here, so it can be unit-tested in Node.
//
// A light bar with sections repeats Red / Green / Blue (/ White) once per section, in order along
// the bar; section numbers here start at 0.
//   - A white LED does the pale part of a colour: pink is red + white, not red + green + blue.
//   - The strongest LED is always at the picked level, so pale colours aren't dimmer than pure ones.
//   - Lights that mix with cyan / magenta / yellow flags get the same colour the other way round.
//   - "Red Master", "Red 1/4" and the like count as Red on a light with no plain Red (colourNames in engine.js).
//   - Amber, UV, lime and so on have their own sliders. The wheel leaves them where they are, or
//     puts them at 0 if the look doesn't set them yet, so the colour is the one that was picked.

import { colourNames } from './engine.js';

const nth = (name) => new RegExp(`^${name}( ?\\d+)?$`, 'i');
const RGB = ['red', 'green', 'blue'].map(nth);
const CMY = ['cyan', 'magenta', 'yellow'].map(nth);
const WHITE = nth('white');
const EXTRAS = [['Amber', nth('amber')], ['UV', nth('uv')], ['Lime', nth('lime')], ['Warm white', nth('warm ?white')], ['Cool white', nth('cool ?white')]];
const DIMMER = /^(dimmer|intensity|master)$/i;

const find = (chs, re) => chs.map((n, i) => (re.test(String(n || '').trim()) ? i : -1)).filter((i) => i >= 0);

// { mode: 'rgb' | 'cmy' | null, sections, prim: [[...], [...], [...]], extras: { White: [...], Amber: [...] } }
// plainOnly: just the names Red, Red 2 and so on, which is all that chases and effects go by.
export function colourChannels(chs, plainOnly = false) {
  if (!plainOnly) chs = colourNames(chs);
  let mode = 'rgb', prim = RGB.map((re) => find(chs, re));
  if (prim.some((p) => !p.length)) { mode = 'cmy'; prim = CMY.map((re) => find(chs, re)); }
  if (prim.some((p) => !p.length)) { mode = null; prim = [[], [], []]; }
  const extras = {};
  for (const [name, re] of [['White', WHITE], ...EXTRAS]) { const at = find(chs, re); if (at.length) extras[name] = at; }
  return { mode, sections: mode ? Math.min(...prim.map((p) => p.length)) : 0, prim, extras };
}

// Every channel index the wheel and its sliders cover.
export function colourFaders(chs, plainOnly = false) {
  const c = colourChannels(chs, plainOnly);
  return [...c.prim.flat(), ...Object.values(c.extras).flat()].sort((a, b) => a - b);
}

// Does this fixture take part when only some sections are picked? (null = the whole light)
const picked = (n, only) => (!only ? Array.from({ length: n }, (_, k) => k) : n > 1 ? [...only].filter((k) => k >= 0 && k < n) : []);

// Put a colour ([r, g, b], 0-255) on a fixture's values `v`. only: a Set of sections, or null for all.
// keepLevel: a light with no dimmer stays as bright as it is now (the wheel picks colour, not brightness).
// c: what colourChannels(chs) says, and dimmers, for callers that already have them.
// Returns false when the light can't mix colours or has none of those sections.
export function setColour(chs, v, rgb, { only = null, keepLevel = false, c = colourChannels(chs), dimmers = find(colourNames(chs), DIMMER) } = {}) {
  const secs = picked(c.sections, only);
  if (!secs.length) return false;
  const top = Math.max(...rgb);
  const white = c.mode === 'rgb' ? c.extras.White || [] : [];
  const own = white.length === c.sections;        // each section has its own white
  const useWhite = white.length > 0 && (own || !only); // one white for the whole bar: only when colouring all of it
  for (const k of secs) {
    const at = c.prim.map((p) => p[k]);
    if (c.mode === 'cmy') { at.forEach((i, j) => { v[i] = 255 - Math.round(rgb[j]); }); continue; }
    const whites = own ? [white[k]] : white;
    let level = top;
    if (keepLevel && !dimmers.length && top > 0) level = Math.max(0, ...at.map((i) => v[i] ?? 0), ...(useWhite ? whites.map((i) => v[i] ?? 0) : [])) || 255;
    const w = useWhite ? Math.min(...rgb) : 0;
    const mix = [...rgb.map((x) => x - w), w];
    const scale = level / Math.max(...mix, 1);
    at.forEach((i, j) => { v[i] = Math.round(mix[j] * scale); });
    if (useWhite) for (const i of whites) v[i] = Math.round(w * scale);
  }
  for (const [name, idx] of Object.entries(c.extras)) {
    if (name === 'White' && useWhite) continue;
    for (const i of forSections(idx, c.sections, only)) if (v[i] === undefined) v[i] = 0;
  }
  for (const i of dimmers) if (v[i] === undefined) v[i] = 255; // so the colour can be seen
  return true;
}

// The channels in `idx` that belong to the picked sections. One shared by the whole bar only
// counts when no sections are picked.
function forSections(idx, sections, only) {
  if (!only) return idx;
  return idx.length >= sections && sections > 1 ? picked(idx.length, only).sort((a, b) => a - b).map((k) => idx[k]) : [];
}

// The channels one of the extra sliders (White, Amber, UV...) moves on a fixture.
export function extraChannels(chs, name, only = null, c = colourChannels(chs)) {
  return forSections(c.extras[name] || [], c.sections, only);
}

// Moving section faders together: which channels of `to` do the same job as channel `i` of `from`
// (Red for Red) in the picked sections. null when `i` isn't one section's colour, so it has no partners.
export function linkedChannels(from, i, to = from, only = null) {
  const a = colourChannels(from), b = from === to ? a : colourChannels(to);
  if (a.sections < 2) return null;
  const role = (c) => [...c.prim.map((p, j) => [`${c.mode}${j}`, p]), ...Object.entries(c.extras)];
  const mine = role(a).find(([, idx]) => idx.length >= a.sections && idx.indexOf(i) >= 0);
  if (!mine) return null;
  const theirs = role(b).find(([name]) => name === mine[0]);
  return theirs ? forSections(theirs[1], b.sections, only) : [];
}

// The colour a section shows: { rgb (its strongest part at 255), level 0-255 }, or null when the
// look doesn't set its colour.
export function readColour(chs, v, k = 0) {
  const c = colourChannels(chs);
  if (k >= c.sections || !v) return null;
  const at = c.prim.map((p) => p[k]);
  if (at.every((i) => v[i] === undefined)) return null;
  let rgb = at.map((i) => (c.mode === 'cmy' ? 255 - (v[i] ?? 0) : v[i] ?? 0));
  let level = Math.max(...rgb);
  const white = c.mode === 'rgb' ? c.extras.White || [] : [];
  if (white.length) {
    const w = v[white.length === c.sections ? white[k] : white[0]] ?? 0;
    level = Math.max(level, w);
    rgb = rgb.map((x) => x + w);
  }
  const top = Math.max(...rgb);
  return { rgb: top > 0 ? rgb.map((x) => (x * 255) / top) : [0, 0, 0], level };
}

// Hue 0-360 and saturation 0-1 at full brightness. On the wheel, red is at the top, hue runs
// clockwise and white is in the middle.
export function hsToRgb(h, s) {
  const f = (n) => { const k = (n + h / 60) % 6; return 255 * (1 - s * Math.max(0, Math.min(k, 4 - k, 1))); };
  return [f(5), f(3), f(1)];
}
export function rgbToHs([r, g, b]) {
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  if (!max || !d) return { h: 0, s: 0 };
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s: d / max };
}

// Between the wheel and a point on it: x and y from -1 to 1, y down.
export function pointToHs(x, y) {
  return { h: ((Math.atan2(x, -y) * 180) / Math.PI + 360) % 360, s: Math.min(1, Math.hypot(x, y)) };
}
export function hsToPoint({ h, s }) {
  const a = (h * Math.PI) / 180;
  return { x: Math.sin(a) * s, y: -Math.cos(a) * s };
}

export const toHex = (rgb) => `#${rgb.map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('')}`;
// "#ff7a00", "ff7a00" or "f70" to [r, g, b]; null when it isn't a colour.
export function fromHex(text) {
  let t = String(text || '').trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(t)) t = t.replace(/./g, '$&$&');
  return /^[0-9a-f]{6}$/i.test(t) ? [0, 2, 4].map((i) => parseInt(t.slice(i, i + 2), 16)) : null;
}
