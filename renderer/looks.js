// What each kind of light looks like on the virtual stage (2D and 3D).
// A fixture's stage "type" (fx.stage.shape) decides its look: washes are soft and washed out,
// beam lights throw a tight defined shaft, spots and gobo lights a hard-edged pool (with the
// gobo's pattern), strobes flash, lasers draw thin lines, derbies throw many coloured rays,
// LED / pixel bars show their cells, hazers make haze.

import { colourNames } from './engine.js';

// type -> label shown in "Type", the look it gets, and its default beam half-angle (radians).
export const TYPES = {
  par:       { name: 'Par / wash',                 kind: 'wash',   half: 0.22 },
  moverwash: { name: 'Moving head (wash)',         kind: 'wash',   half: 0.2,  mover: true },
  bar:       { name: 'LED bar / batten',           kind: 'wash',   half: 0.3 },
  pixel:     { name: 'Pixel bar / matrix',         kind: 'pixel',  half: 0.16 },
  blinder:   { name: 'Blinder / flood',            kind: 'flood',  half: 0.5 },
  strobe:    { name: 'Strobe',                     kind: 'flood',  half: 0.55 },
  spot:      { name: 'Spot / profile',             kind: 'spot',   half: 0.1 },
  mover:     { name: 'Moving head (spot / gobo)',  kind: 'spot',   half: 0.1,  mover: true },
  scanner:   { name: 'Scanner',                    kind: 'spot',   half: 0.09, mover: true },
  gobo:      { name: 'Gobo projector',             kind: 'gobo',   half: 0.13 },
  beam:      { name: 'Beam light',                 kind: 'beam',   half: 0.03 },
  moverbeam: { name: 'Moving head (beam)',         kind: 'beam',   half: 0.025, mover: true },
  laser:     { name: 'Laser',                      kind: 'laser',  half: 0.45 },
  flower:    { name: 'Effect / derby / moonflower', kind: 'flower', half: 0.6 },
  hazer:     { name: 'Hazer / fog machine',        kind: 'haze',   half: 0.3 },
  fan:       { name: 'Fan / other (no light)',     kind: 'none',   half: 0.2 },
};
export const SHAPES = Object.fromEntries(Object.entries(TYPES).map(([k, t]) => [k, t.name]));

export const typeOf = (shape) => TYPES[shape] || TYPES.par;
export const isMoverType = (shape) => !!typeOf(shape).mover;

// The look a fixture has right now: spots and moving heads with a gobo in show the gobo.
export function lookKind(shape, L) {
  const k = typeOf(shape).kind;
  if (k === 'spot' && L && L.gobo > 0) return 'gobo';
  return k;
}

// A sensible type for a fixture from its library categories, name and channels.
export function guessType(fx) {
  const cat = ((fx.model && fx.model.cat) || []).map((c) => String(c).toLowerCase());
  const name = `${(fx.model && fx.model.name) || ''} ${fx.name || ''}`.toLowerCase();
  const chs = (fx.channels || []).map((c) => String(c).toLowerCase());
  const reds = () => colourNames(fx.channels || []).filter((c) => /^red( ?\d+)?$/i.test(c)).length;
  const has = (re) => chs.some((c) => re.test(c));
  const pan = has(/^pan$/) || has(/^tilt$/) || fx.profile === 'mover';
  const any = (...c) => c.some((x) => cat.includes(x));
  if (any('laser') || /laser/.test(name)) return 'laser';
  if (any('hazer', 'smoke') || /\b(hazer?|fog|smoke)\b/.test(name)) return 'hazer';
  if (any('fan')) return 'fan';
  if (any('flower', 'effect') || /derby|moonflower|flower/.test(name)) return 'flower';
  if (pan || any('moving head', 'scanner', 'barrel scanner')) {
    if (any('scanner', 'barrel scanner') && !any('moving head')) return 'scanner';
    if (/beam/.test(name) || (fx.beamDeg && fx.beamDeg <= 6)) return 'moverbeam';
    if (has(/gobo/) || /spot|profile/.test(name)) return 'mover';
    if (/wash/.test(name) || !has(/gobo/)) return 'moverwash';
    return 'mover';
  }
  if (/beam/.test(name)) return 'beam';
  if (/gobo/.test(name)) return 'gobo';
  if (any('strobe') && !any('color changer')) return 'strobe';
  if (any('pixel bar', 'matrix')) return 'pixel';
  if (any('blinder') || fx.profile === 'dimmer') return 'blinder';
  if (any('strobe')) return 'strobe';
  // a bar with a colour per section shows its sections
  if (/\b(bar|batten)\b/.test(name)) return reds() > 1 ? 'pixel' : 'bar';
  if (/profile|ellipsoidal|leko|spot/.test(name)) return 'spot';
  return 'par';
}

// ---- Gobo patterns -------------------------------------------------------------------------
// Each pattern is a list of shapes inside a unit circle: c = circle [x, y, r], p = polygon.
const star = (n, r0, r1, rot = 0) => Array.from({ length: n * 2 }, (_, i) => {
  const a = rot + (i * Math.PI) / n, r = i % 2 ? r0 : r1;
  return [Math.cos(a) * r, Math.sin(a) * r];
});
const ring = (n, rr, r, off = 0) => Array.from({ length: n }, (_, i) => {
  const a = off + (i / n) * Math.PI * 2;
  return { c: [Math.cos(a) * rr, Math.sin(a) * rr, r] };
});
const wedge = (a0, a1, r0, r1) => {
  const pts = [];
  for (let i = 0; i <= 6; i++) { const a = a0 + ((a1 - a0) * i) / 6; pts.push([Math.cos(a) * r1, Math.sin(a) * r1]); }
  for (let i = 6; i >= 0; i--) { const a = a0 + ((a1 - a0) * i) / 6; pts.push([Math.cos(a) * r0, Math.sin(a) * r0]); }
  return { p: pts };
};
export const GOBOS = [
  [...ring(8, 0.68, 0.17), { c: [0, 0, 0.22] }],                                    // dots
  [{ p: star(6, 0.32, 0.98, -Math.PI / 2) }],                                        // star
  Array.from({ length: 6 }, (_, i) => wedge((i / 6) * Math.PI * 2, (i / 6) * Math.PI * 2 + 0.5, 0.25, 0.98)), // spokes
  [...ring(5, 0.6, 0.24, 0.3), ...ring(3, 0.22, 0.12, 1)],                           // breakup
  Array.from({ length: 4 }, (_, i) => ({ p: [[-0.95, -0.85 + i * 0.5], [0.95, -0.85 + i * 0.5], [0.95, -0.6 + i * 0.5], [-0.95, -0.6 + i * 0.5]] })), // bars
  [...ring(12, 0.82, 0.1), ...ring(6, 0.45, 0.12, 0.26)],                            // two rings of dots
  Array.from({ length: 3 }, (_, i) => { const a = (i / 3) * Math.PI * 2; return { p: [[Math.cos(a) * 0.3, Math.sin(a) * 0.3], [Math.cos(a - 0.45) * 0.95, Math.sin(a - 0.45) * 0.95], [Math.cos(a + 0.45) * 0.95, Math.sin(a + 0.45) * 0.95]] }; }), // triangles
];

// Draw gobo number `idx` (1..) centred at (cx, cy), radius r, squashed vertically by sy
// (for the floor), turned by rot. Returns the hole centres in canvas px (for haze shafts).
export function drawGobo(ctx, idx, cx, cy, r, sy, rot, fill) {
  const pat = GOBOS[(Math.max(1, idx) - 1) % GOBOS.length];
  const cs = Math.cos(rot), sn = Math.sin(rot);
  const P = (x, y) => [cx + (x * cs - y * sn) * r, cy + (x * sn + y * cs) * r * sy];
  const holes = [];
  ctx.fillStyle = fill;
  for (const sh of pat) {
    ctx.beginPath();
    if (sh.c) {
      const [x, y] = P(sh.c[0], sh.c[1]);
      ctx.ellipse(x, y, sh.c[2] * r, sh.c[2] * r * sy, 0, 0, Math.PI * 2);
      holes.push([x, y]);
    } else {
      let mx = 0, my = 0;
      sh.p.forEach(([px, py], i) => { const [x, y] = P(px, py); mx += x; my += y; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
      ctx.closePath();
      holes.push([mx / sh.p.length, my / sh.p.length]);
    }
    ctx.fill();
  }
  return holes;
}

// Which gobo (0 = open) from a gobo wheel value, using the fixture's own ranges when it has them.
export function goboIndex(v, ranges) {
  if (v == null) return 0;
  if (!ranges && v < 8) return 0;
  if (ranges) {
    const i = ranges.findIndex(([a, b]) => v >= a && v <= b);
    if (i < 0) return 0;
    const label = String(ranges[i][2] || '');
    if (/open|no gobo|white|off/i.test(label) && !/gobo ?\d/i.test(label)) return 0;
    const n = label.match(/(\d+)/);
    if (n) return Number(n[1]) || 1;
    return i || 1;
  }
  return 1 + Math.floor(((v - 8) / 248) * 7);
}

// Points where a laser's / derby's rays land: angles fanned around the beam direction.
// t = seconds, for movement. Returns radians offsets.
export function rayAngles(kind, n, spread, t, seed = 0) {
  const out = [];
  for (let i = 0; i < n; i++) {
    if (kind === 'laser') out.push(spread * Math.sin(t * 1.3 + i * 0.7 + seed));
    else out.push(spread * Math.sin(i * 2.39996 + t * 0.8 + seed) * (0.35 + 0.65 * ((i * 7) % 5) / 4));
  }
  return out;
}

export const DERBY_COLOURS = [[255, 40, 40], [40, 255, 70], [50, 90, 255], [255, 255, 255], [255, 170, 0], [255, 40, 255]];
export const LASER_COLOURS = [[40, 255, 80], [255, 40, 40], [40, 255, 80], [60, 120, 255]];
