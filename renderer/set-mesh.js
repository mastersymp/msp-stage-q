// The stage set as triangles, for the 3D view: every piece of gear, the deck, the steps and the
// room. Plain arrays, so it can be tested without a graphics chip. All the gear goes in one mesh
// with its colours in the corners, so a full stage costs the graphics chip one draw, not hundreds.
import { insidePoly, polyBox, houseFloor } from './stage-set.js';

const D2R = Math.PI / 180, MAX_NUMBERS = 6e6; // three to a corner
const rgbCache = new Map();
// '#rrggbb' -> linear 0..1, as three.js wants colours on corners.
export function linear(hex) {
  if (!rgbCache.has(hex)) {
    const n = parseInt(String(hex).slice(1), 16) || 0;
    rgbCache.set(hex, [n >> 16, (n >> 8) & 255, n & 255].map((v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }));
  }
  return rgbCache.get(hex);
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mid = (list) => [0, 1, 2].map((k) => list.reduce((s, p) => s + p[k], 0) / list.length);

// Collects triangles. `place` moves and turns everything added after it (gear is built around its own middle).
export class Tris {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.uv = []; this.place(0, 0, 0, 0); }
  place(x, y, z, rot) { this.o = [x, y, z]; this.c = Math.cos(rot * D2R); this.s = Math.sin(rot * D2R); }
  put(p, n, rgb, uv) {
    const { c, s, o } = this;
    this.pos.push(o[0] + p[0] * c - p[2] * s, o[1] + p[1], o[2] + p[0] * s + p[2] * c);
    this.nor.push(n[0] * c - n[2] * s, n[1], n[0] * s + n[2] * c);
    this.col.push(...rgb);
    if (uv) this.uv.push(...uv);
  }
  // A triangle facing the way `out` points.
  tri(a, b, c, out, rgb, uvs) {
    let n = unit(cross(sub(b, a), sub(c, a)));
    if (dot(n, out) < 0) { n = [-n[0], -n[1], -n[2]]; [b, c] = [c, b]; if (uvs) uvs = [uvs[0], uvs[2], uvs[1]]; }
    [a, b, c].forEach((p, i) => this.put(p, n, rgb, uvs && uvs[i]));
  }
  // A flat, convex face facing away from `from`.
  face(pts, from, color) {
    const out = sub(mid(pts), from), rgb = linear(color);
    for (let i = 2; i < pts.length; i++) this.tri(pts[0], pts[i - 1], pts[i], out, rgb);
  }
  sheet(pts, color) { const rgb = linear(color), n = cross(sub(pts[1], pts[0]), sub(pts[2], pts[0])); for (const k of [1, -1]) for (let i = 2; i < pts.length; i++) this.tri(pts[0], pts[i - 1], pts[i], [n[0] * k, n[1] * k, n[2] * k], rgb); }
  // A box around (x, y, z), leaning by `tip` degrees about its left-right line.
  box(w, h, d, color, x = 0, y = 0, z = 0, tip = 0) {
    const c = Math.cos(tip * D2R), s = Math.sin(tip * D2R);
    const P = (i, j, k) => { const a = (j * h) / 2, b = (k * d) / 2; return [x + (i * w) / 2, y + a * c - b * s, z + a * s + b * c]; };
    const m = [x, y, z];
    for (const i of [-1, 1]) {
      this.face([P(i, -1, -1), P(i, 1, -1), P(i, 1, 1), P(i, -1, 1)], m, color);
      this.face([P(-1, i, -1), P(1, i, -1), P(1, i, 1), P(-1, i, 1)], m, color);
      this.face([P(-1, -1, i), P(1, -1, i), P(1, 1, i), P(-1, 1, i)], m, color);
    }
  }
  // A round bar (or a cone or drum) from a to b.
  rod(a, b, r, color, r2 = r, seg = r > 0.06 ? 20 : 6) {
    const ax = unit(sub(b, a)), u = unit(cross(ax, Math.abs(ax[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), v = cross(ax, u), rgb = linear(color);
    const dir = (i) => { const t = (i / seg) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t); return [u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s]; };
    const at = (p, n, k) => [p[0] + n[0] * k, p[1] + n[1] * k, p[2] + n[2] * k];
    const back = [-ax[0], -ax[1], -ax[2]];
    for (let i = 0; i < seg; i++) {
      const n0 = dir(i), n1 = dir(i + 1), a0 = at(a, n0, r), a1 = at(a, n1, r), b0 = at(b, n0, r2), b1 = at(b, n1, r2);
      const flip = dot(cross(sub(a1, a0), sub(b0, a0)), n0) < 0;
      for (const t of [[[a0, n0], [a1, n1], [b0, n0]], [[b0, n0], [a1, n1], [b1, n1]]]) for (const [p, n] of flip ? [t[0], t[2], t[1]] : t) this.put(p, n, rgb);
      this.tri(a, a0, a1, back, rgb); this.tri(b, b0, b1, ax, rgb);
    }
  }
  cyl(r, h, color, x, y, z, seg) { this.rod([x, y - h / 2, z], [x, y + h / 2, z], r, color, r, seg); } // standing, around its middle
  ball(rx, ry, rz, color, x, y, z, seg = 12) {
    const rgb = linear(color), P = (i, j) => { const t = (i / seg) * Math.PI * 2, f = (j / 7) * Math.PI; return [Math.sin(f) * Math.cos(t), Math.cos(f), Math.sin(f) * Math.sin(t)]; };
    const at = (n) => [x + n[0] * rx, y + n[1] * ry, z + n[2] * rz];
    for (let i = 0; i < seg; i++) for (let j = 0; j < 7; j++) {
      const q = [P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)];
      for (const t of [[q[0], q[1], q[2]], [q[0], q[2], q[3]]]) this.put(at(t[0]), unit([t[0][0] / rx, t[0][1] / ry, t[0][2] / rz]), rgb), this.put(at(t[1]), unit([t[1][0] / rx, t[1][1] / ry, t[1][2] / rz]), rgb), this.put(at(t[2]), unit([t[2][0] / rx, t[2][1] / ry, t[2][2] / rz]), rgb);
    }
  }
  // A shape seen from the side ([z, y] corners, convex), as wide as w.
  wedge(side, w, color) {
    const P = (x) => side.map(([z, y]) => [x, y, z]), a = P(-w / 2), b = P(w / 2), m = mid([...a, ...b]);
    this.face(a, m, color); this.face(b, m, color);
    side.forEach((_, i) => { const j = (i + 1) % side.length; this.face([a[i], a[j], b[j], b[i]], m, color); });
  }
  // Any flat shape ([x, z] corners) from height y0 up to y1.
  slab(pts, y0, y1, color, sideColor = color, tops = triangles(pts)) {
    const rgb = linear(color);
    for (const t of tops) this.tri(...t.map(([x, z]) => [x, y1, z]), [0, 1, 0], rgb);
    if (y1 - y0 > 0.005) this.sides(pts, y0, y1, sideColor);
  }
  // Its upright sides, facing out (or in, for the walls of a room).
  sides(pts, y0, y1, color, inward = false) {
    const k = (area(pts) > 0 ? 1 : -1) * (inward ? -1 : 1);
    pts.forEach((p, i) => {
      const q = pts[(i + 1) % pts.length]; if (Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.005) return;
      const out = [(q[1] - p[1]) * k, 0, -(q[0] - p[0]) * k], rgb = linear(typeof color === 'function' ? color(p, q) : color);
      const a = [p[0], y0, p[1]], b = [q[0], y0, q[1]], c = [q[0], y1, q[1]], d = [p[0], y1, p[1]];
      this.tri(a, b, c, out, rgb); this.tri(a, c, d, out, rgb);
    });
  }
}

export function area(pts) { let a = 0; pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; }); return a / 2; }

// Cuts a flat shape into triangles (ear clipping): [[p, p, p], ...].
export function triangles(pts) {
  const P = area(pts) > 0 ? [...pts] : [...pts].reverse(), out = [];
  const turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const same = (p, q) => Math.abs(p[0] - q[0]) < 1e-9 && Math.abs(p[1] - q[1]) < 1e-9;
  let guard = P.length * P.length;
  while (P.length > 3 && guard-- > 0) {
    let cut = false;
    for (let i = 0; i < P.length; i++) {
      const a = P[(i + P.length - 1) % P.length], b = P[i], c = P[(i + 1) % P.length], t = turn(a, b, c);
      if (t < -1e-9) continue;
      if (t > 1e-9 && P.some((p) => !same(p, a) && !same(p, b) && !same(p, c) && turn(a, b, p) > -1e-9 && turn(b, c, p) > -1e-9 && turn(c, a, p) > -1e-9)) continue;
      if (t > 1e-9) out.push([a, b, c]);
      P.splice(i, 1); cut = true; break;
    }
    if (!cut) break; // crosses itself: leave the rest out
  }
  if (P.length === 3) out.push(P);
  return out;
}

// Triangles with a convex shape cut out of them.
export function cutOut(tris, hole) {
  const H = area(hole) > 0 ? hole : [...hole].reverse(), out = [];
  for (const t of tris) {
    let rest = t;
    for (let i = 0; i < H.length && rest.length > 2; i++) {
      const a = H[i], b = H[(i + 1) % H.length], side = (p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
      const inn = [], off = [];
      rest.forEach((p, k) => {
        const q = rest[(k + 1) % rest.length], s = side(p), e = side(q);
        (s >= 0 ? inn : off).push(p);
        if ((s >= 0) !== (e >= 0)) { const f = s / (s - e), m = [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f]; inn.push(m); off.push(m); }
      });
      for (let k = 2; k < off.length; k++) out.push([off[0], off[k - 1], off[k]]);
      rest = inn;
    }
  }
  return out;
}

const corners = (o) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, k]) => { const c = Math.cos(o.rot * D2R), s = Math.sin(o.rot * D2R), x = (i * o.w) / 2, z = (k * o.d) / 2; return [o.x + x * c - z * s, o.z + x * s + z * c]; });
// Steps and ramps that start below the deck and run into it: the deck is open there.
export const deckHoles = (set) => set.items.filter((o) => (o.kind === 'stairs' || o.kind === 'ramp') && o.y < -0.02 && !o.hung).slice(0, 40).map((o) => ({ o, pts: corners(o) }));

// The top of the deck, with its own place on the light map (see Stage3D.paintWall). S = StageQ's stage size.
export function deckTop(set, S) {
  const g = new Tris(), white = [1, 1, 1];
  let tops = triangles(set.deck.pts);
  for (const h of deckHoles(set)) tops = cutOut(tops, h.pts);
  for (const t of tops) g.tri(...t.map(([x, z]) => [x, 0, z]), [0, 1, 0], white, t.map(([x, z]) => [x / S.w + 0.5, 1 - z / S.d]));
  return g;
}

const DARK = '#24262b', STEEL = '#8a93a3', LEG = '#4a5160', SKIN = '#a5744f', CYMBAL = '#c9992f';
const stand = (g, h, color, boom) => {
  g.rod([0, 0, 0], [0, h * 0.93, 0], 0.012, '#4a5160'); g.cyl(0.13, 0.02, '#22262c', 0, 0.01, 0, 12);
  if (boom) { g.rod([0, h * 0.9, 0.18], [0, h, -0.22], 0.009, '#4a5160'); g.ball(0.035, 0.035, 0.035, color, 0, h, -0.24, 8); } else g.ball(0.035, 0.035, 0.035, color, 0, h, 0, 8);
};
const cymbal = (g, r, h, x, z, color = CYMBAL) => { g.rod([x, 0, z], [x, h, z], 0.01, STEEL); g.rod([x, h - 0.018, z], [x, h + 0.018, z], r, color, 0.02, 20); };
const person = (g, h, color) => {
  const k = h / 1.72, y = (v) => v * k;
  for (const s of [-1, 1]) {
    g.rod([0.095 * s * k, 0, 0], [0.095 * s * k, y(0.85), 0], 0.085 * k, '#23272f', 0.09 * k, 10);
    g.rod([0.22 * s * k, y(1.33), 0], [0.27 * s * k, y(1.02), -0.12 * k], 0.045 * k, color, 0.045 * k, 8);
    g.rod([0.27 * s * k, y(1.02), -0.12 * k], [0.14 * s * k, y(1.08), -0.34 * k], 0.036 * k, SKIN, 0.036 * k, 8);
  }
  g.ball(0.2 * k, y(0.36), 0.13 * k, color, 0, y(1.13), 0); g.rod([0, y(1.42), 0], [0, y(1.53), 0], 0.05 * k, SKIN, 0.05 * k, 8); g.ball(0.105 * k, 0.12 * k, 0.11 * k, SKIN, 0, y(1.6), 0);
};
const legs = (g, w, d, h, color = '#4a4238') => { for (const [i, k] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.rod([i * w * 0.45, 0, k * d * 0.42], [i * w * 0.45, h, k * d * 0.42], 0.02, color); };
const rail = (g, a, b, r, color) => g.rod(a, b, r, color);

// How each kind of piece is built, around the middle of its base with its front towards -z (upstage) before it is turned.
const BUILD = {
  mic(g, o) { if (o.stand === 'clip') g.ball(0.045, 0.045, 0.045, o.color, 0, o.h, 0, 8); else if (o.stand === 'head') g.ball(0.03, 0.03, 0.03, o.color, 0, o.h, -0.08, 8); else if (o.stand === 'hand') { g.rod([0, o.h - 0.2, 0], [0, o.h, 0], 0.02, '#22262c'); g.ball(0.035, 0.035, 0.035, o.color, 0, o.h + 0.02, 0, 8); } else stand(g, o.h, o.color, o.stand === 'boom'); },
  laptop(g, { w, d, h, color }) { g.box(w, 0.02, d * 0.7, STEEL, 0, 0.01, 0.05); g.box(w, h, 0.015, color, 0, h / 2, -d * 0.3, -14); },
  wedge(g, { w, d, h, color }) { g.wedge([[-d / 2, 0], [d / 2, 0], [d / 2, h], [d * 0.2, h], [-d / 2, h * 0.3]], w, DARK); g.box(w * 1.01, 0.03, d * 1.01, color, 0, 0.016, 0); },
  speaker(g, { w, d, h, color, kind }) {
    g.box(w, h, d, DARK, 0, h / 2, 0); g.box(w * 0.9, h * 0.92, 0.012, '#3a3d44', 0, h / 2, -d / 2);
    const n = kind === 'sub' || h < 0.8 ? 1 : 2;
    for (let i = 0; i < n; i++) { const y = h * (n === 1 ? 0.5 : 0.28 + i * 0.36), r = Math.min(w * 0.36, (h / n) * 0.36); g.rod([0, y, -d / 2 + 0.01], [0, y, -d / 2 - 0.02], r, '#121316'); }
    g.box(w * 1.01, 0.03, d * 1.01, color, 0, h - 0.012, 0);
  },
  flown(g, { w, d, h, color, hung }) {
    if (!hung) for (const i of [-1, 1]) g.rod([i * w * 0.4, 0, 0], [i * w * 0.4, h, 0], 0.05, LEG);
    const hh = hung ? h : Math.min(h * 0.4, 1.8), y0 = h - hh, n = Math.max(2, Math.min(24, Math.round(hh / 0.3)));
    for (let i = 0; i < n; i++) { const k = n - 1 - i, y = y0 + (hh * (i + 0.5)) / n, z = k * k * 0.004; g.box(w, (hh / n) * 0.93, d, DARK, 0, y, z, -k * 1.7); g.box(w * 0.94, (hh / n) * 0.6, 0.02, color, 0, y, z - d / 2 - 0.004, -k * 1.7); }
    if (hung) for (const i of [-1, 1]) g.rod([i * w * 0.3, h, 0], [i * w * 0.3, h + 0.6, 0], 0.008, STEEL);
  },
  tv(g, { w, h, color }) { g.rod([0, 0, 0], [0, h * 0.6, 0], 0.03, LEG); g.box(w * 0.5, 0.03, 0.4, '#33373d', 0, 0.015, 0); g.box(w, h * 0.46, 0.05, color, 0, h * 0.76, 0); },
  kit(g, { w, d, h, color }) {
    const k = Math.min(w / 2.2, d / 1.8), v = h / 1.4, S = (x, y, z) => [x * k, y * v, z * k];
    const drum = (r, tall, x, y, z, c) => { g.rod(S(x, y - tall / 2, z), S(x, y + tall / 2, z), r * k, c); g.rod(S(x, y + tall / 2, z), S(x, y + tall / 2 + 0.012, z), r * k * 0.97, '#efece4'); };
    const kr = Math.min(0.3 * k, 0.31 * v); g.rod(S(0, 0.31, 0.11), S(0, 0.31, 0.53), kr, color); g.rod(S(0, 0.31, 0.53), S(0, 0.31, 0.55), kr, '#e9e4d8');
    drum(0.24, 0.4, -0.58, 0.44, -0.18, '#2b3e66'); drum(0.15, 0.24, -0.18, 0.86, 0.06, '#2b3e66'); drum(0.15, 0.24, 0.18, 0.86, 0.06, '#2b3e66'); drum(0.18, 0.15, 0.48, 0.62, -0.24, '#ece7dc');
    for (const [x, z] of [[-0.75, -0.3], [-0.42, -0.3], [-0.58, 0.04]]) g.rod(S(x, 0, z), S(x, 0.3, z), 0.01, STEEL);
    g.rod(S(0.48, 0, -0.24), S(0.48, 0.55, -0.24), 0.015, STEEL);
    g.rod(S(0, 0, -0.68), S(0, 0.46, -0.68), 0.03 * k, STEEL); g.cyl(0.17 * k, 0.08 * v, '#1b1c20', 0, 0.5 * v, -0.68 * k);
    for (const [r, y, x, z] of [[0.25, 1.38, 0.7, 0.2], [0.27, 1.32, -0.8, 0.3], [0.18, 0.92, 0.86, -0.3]]) cymbal(g, r * k, y * v, x * k, z * k);
  },
  kick(g, { d, h, color }) { g.rod([0, h / 2, -d * 0.33], [0, h / 2, d * 0.33], h / 2, color); g.rod([0, h / 2, d * 0.33], [0, h / 2, d * 0.345], h * 0.47, '#e9e4d8'); },
  drum(g, { w, h, color }) { const b = Math.min(h * 0.6, w * 0.7); g.cyl(w / 2, b, color, 0, h - b / 2, 0); g.cyl(w * 0.49, 0.012, '#efece4', 0, h, 0); for (let i = 0; i < 3; i++) { const a = i * 2.1; g.rod([Math.cos(a) * w * 0.45, 0, Math.sin(a) * w * 0.45], [Math.cos(a) * w * 0.3, h - b, Math.sin(a) * w * 0.3], 0.01, STEEL); } },
  cym(g, { w, h, color }) { cymbal(g, w / 2, h, 0, 0, color); },
  throne(g, { w, h }) { g.rod([0, 0, 0], [0, h, 0], 0.02, STEEL); g.cyl(w / 2, 0.09, '#1b1c20', 0, h - 0.04, 0); },
  keys(g, { w, d, h, color }) { for (const z of [-d * 0.3, d * 0.3]) for (const s of [-1, 1]) g.rod([-s * w * 0.35, 0, z], [s * w * 0.35, h - 0.1, z], 0.018, LEG); g.box(w, 0.1, d, color, 0, h - 0.05, 0); g.box(w * 0.9, 0.02, d * 0.42, '#f2f0ea', 0, h + 0.005, -d * 0.22); },
  piano(g, { w, d, h, color }) {
    g.slab([[-w / 2, d / 2], [w / 2, d / 2], [w / 2, -d * 0.05], [w * 0.4, -d * 0.2], [w * 0.1, -d * 0.3], [-w * 0.05, -d * 0.44], [-w * 0.3, -d / 2], [-w / 2, -d * 0.42]], h - 0.32, h, color);
    g.box(w * 0.92, 0.02, 0.16, '#f2f0ea', 0, h * 0.78, d / 2 + 0.06); g.box(w, 0.05, 0.3, color, 0, h * 0.72, d / 2);
    for (const [i, k] of [[-0.4, 0.4], [0.4, 0.4], [-0.3, -0.38]]) g.rod([i * w, 0, k * d], [i * w, h * 0.7, k * d], 0.045, color);
  },
  perc(g, { w, h, color }) { for (const s of [-1, 1]) { g.rod([s * w * 0.24, h * 0.25, 0], [s * w * 0.24, h, 0], w * 0.12, color, w * 0.17); g.cyl(w * 0.165, 0.02, '#efe6d2', s * w * 0.24, h, 0); g.rod([s * w * 0.24, 0, 0], [s * w * 0.24, h * 0.28, 0], 0.02, LEG); } },
  person(g, o) { person(g, o.h, o.color); },
  riser(g, { w, d, h, color }) { g.box(w, h - 0.02, d, '#2c2e33', 0, (h - 0.02) / 2, 0); g.box(w, 0.02, d, color, 0, h - 0.01, 0); },
  balcony(g, { w, d, h, color }) { g.box(w, h, d, color, 0, h / 2, 0); g.rod([-w / 2, h + 0.95, -d / 2], [w / 2, h + 0.95, -d / 2], 0.025, LEG); g.box(w, 0.6, 0.03, color, 0, h + 0.35, -d / 2); },
  round(g, { w, d, h, color }) { const n = 28, pts = Array.from({ length: n }, (_, i) => [(Math.cos((i / n) * 2 * Math.PI) * w) / 2, (Math.sin((i / n) * 2 * Math.PI) * d) / 2]); g.slab(pts, 0, h, color); },
  stairs(g, { w, d, h, color, count = 3, up = true, rails = '' }) {
    for (let i = 0; i < count; i++) { const f = (up ? count - i : i + 1) / count; g.box(w, h * f, d / count, color, 0, (h * f) / 2, -d / 2 + (d * (i + 0.5)) / count); }
    const y0 = up ? h : 0, y1 = up ? 0 : h, at = { left: [-w / 2 + 0.04], right: [w / 2 - 0.04], both: [-w / 2 + 0.04, w / 2 - 0.04], center: [0] }[rails] || [];
    for (const x of at) { rail(g, [x, y0 + 0.9, -d / 2], [x, y1 + 0.9, d / 2], 0.025, '#5b6470'); rail(g, [x, y0, -d / 2], [x, y0 + 0.9, -d / 2], 0.02, '#5b6470'); rail(g, [x, y1, d / 2], [x, y1 + 0.9, d / 2], 0.02, '#5b6470'); }
  },
  ramp(g, { w, d, h, color, up = true }) { g.wedge([[-d / 2, 0.004], [d / 2, 0.004], [up ? -d / 2 : d / 2, h + 0.004]], w, color); },
  pulpit(g, { w, d, h, color }) { const a = [[-0.42, -0.42], [0.42, -0.42], [0.42, 0.42], [-0.42, 0.42]].map(([i, k]) => [i * w, 0, k * d]), b = a.map(([x, , z]) => [x * 1.19, h * 0.92, z * 1.19]), m = [0, h / 2, 0]; g.face(b, m, color); a.forEach((_, i) => { const j = (i + 1) % 4; g.face([a[i], a[j], b[j], b[i]], m, color); }); g.box(w, 0.05, d * 0.9, color, 0, h * 0.96, 0, 8); },
  chair(g, { w, d, h, color }) { g.box(w, 0.06, d * 0.85, color, 0, h * 0.52, d * 0.05); g.box(w, h * 0.45, 0.05, color, 0, h * 0.78, -d * 0.45); legs(g, w, d, h * 0.52); },
  mstand(g, { w, h, color }) { g.rod([0, 0, 0], [0, h * 0.85, 0], 0.012, LEG); g.cyl(0.14, 0.02, LEG, 0, 0.01, 0, 12); g.box(w, 0.28, 0.015, color, 0, h * 0.9, 0, -29); },
  table(g, { w, d, h, color }) { g.box(w, 0.05, d, color, 0, h - 0.025, 0); legs(g, w, d, h); },
  rail(g, { w, h, color }) { rail(g, [-w / 2, h, 0], [w / 2, h, 0], 0.025, color); rail(g, [-w / 2, h * 0.5, 0], [w / 2, h * 0.5, 0], 0.015, color); const n = Math.max(1, Math.min(60, Math.round(w))); for (let i = 0; i <= n; i++) rail(g, [-w / 2 + (w * i) / n, 0, 0], [-w / 2 + (w * i) / n, h, 0], 0.02, color); },
  seats(g, { w, d, h, color, kind, gap = 0.9, flip, rows = [] }) {
    const ph = Math.min(0.45, gap * 0.55), cols = kind === 'seats' ? Math.max(1, Math.min(60, Math.floor(w / 0.55))) : 1, sw = cols === 1 ? w : 0.46;
    rows.forEach((y, r) => { const z = -d / 2 + r * gap + ph / 2; for (let k = 0; k < cols; k++) { const x = cols === 1 ? 0 : -w / 2 + (w * (k + 0.5)) / cols; g.box(sw, 0.06, ph, color, x, y + h * 0.5, z); g.box(sw, h * 0.5, 0.05, color, x, y + h * 0.75, z + (flip ? 1 : -1) * ph * 0.45); g.box(sw * 0.92, h * 0.48, 0.04, '#4a3b2d', x, y + h * 0.24, z); } });
  },
  door(g, { w, d, h, color }) { const t = Math.max(d, 0.06); g.box(w, h, t, '#8a6f52', 0, h / 2, 0); g.ball(0.03, 0.03, 0.03, '#d4a800', w * 0.38, h * 0.48, t / 2 + 0.03, 8); for (const s of [-1, 1]) g.box(0.06, h + 0.06, t + 0.05, color, s * (w / 2 + 0.03), h / 2, 0); },
  window(g, { w, d, h, color }) { g.box(w, h, Math.max(d, 0.05), '#bcd8ea', 0, h / 2, 0); g.box(0.04, h, d + 0.05, color, 0, h / 2, 0); for (const y of [0, h]) g.box(w + 0.08, 0.05, d + 0.06, color, 0, y, 0); },
  desk(g, { w, d, h, color, kind }) { const t = h * 0.72; g.box(w, 0.05, d * 0.6, '#4a4238', 0, t, 0); g.box(w * 0.95, t, 0.04, '#23262c', 0, t / 2, -d * 0.28); g.box(w * 0.66, 0.14, d * 0.4, color, 0, t + 0.12, 0, 8); if (kind === 'foh') { const o = g.o; g.o = [o[0] - d * 0.55 * g.s, o[1], o[2] + d * 0.55 * g.c]; person(g, 1.72, '#3b4350'); g.o = o; } },
  camera(g, { w, d, h, color }) { for (const [x, z] of [[-w * 0.7, d * 0.6], [w * 0.7, d * 0.6], [0, -d * 0.8]]) g.rod([x, 0, z], [0, h * 0.8, 0], 0.015, LEG); g.box(w * 0.5, 0.18, d, color, 0, h * 0.92, 0); },
  fence(g, { w, h, color }) { rail(g, [-w / 2, h, 0], [w / 2, h, 0], 0.02, color); rail(g, [-w / 2, 0.12, 0], [w / 2, 0.12, 0], 0.02, color); const n = Math.min(80, Math.max(2, Math.round(w / 0.18))); for (let i = 0; i <= n; i++) g.box(0.018, h, 0.018, color, -w / 2 + (w * i) / n, h / 2, 0); },
  tent(g, { w, d, h, color }) { const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, k]) => [(i * w) / 2, h * 0.72, (k * d) / 2]); c.forEach((p, i) => { g.sheet([p, c[(i + 1) % 4], [0, h, 0]], color); g.rod([p[0] * 0.98, 0, p[2] * 0.98], [p[0] * 0.98, h * 0.73, p[2] * 0.98], 0.03, '#d9dde2'); }); },
  tree(g, { w, d, h, color }) { g.rod([0, 0, 0], [0, h * 0.5, 0], Math.max(0.08, w * 0.045), '#6b4a2f'); for (const [x, y, z, r] of [[0, 0.72, 0, 0.62], [0.22, 0.6, 0.12, 0.42], [-0.24, 0.62, -0.06, 0.44], [0.05, 0.58, -0.24, 0.4], [-0.05, 0.64, 0.24, 0.4]]) g.ball((w * r) / 2, (h * r) / 2.2, (d * r) / 2, color, x * w, y * h, z * d); },
  flat(g, { w, d, color }) { g.box(w, 0.015, d, color, 0, 0.008, 0); },
  building(g, { w, d, h, color }) { g.box(w, h, d, color, 0, h / 2, 0); const e = [[-d * 0.55, h], [d * 0.55, h], [0, h * 1.3]]; g.wedge(e, w * 1.05, '#6e4a3a'); const n = Math.max(1, Math.min(20, Math.floor(w / 1.8))); for (const z of [-1, 1]) for (let i = 0; i < n; i++) g.box(0.8, 0.9, 0.04, '#cfe0ea', -w / 2 + (w * (i + 0.5)) / n, h * 0.55, z * (d / 2 + 0.01)); },
  vehicle(g, { w, d, h, color }) { g.box(w, h * 0.84, d * 0.72, color, 0, h * 0.56, d * 0.13); g.box(w * 0.96, h * 0.62, d * 0.24, '#3b4350', 0, h * 0.45, -d * 0.37); g.box(w * 0.86, h * 0.24, 0.03, '#cfe6ff', 0, h * 0.6, -d * 0.492); for (const [i, k] of [[-1, -0.35], [1, -0.35], [-1, 0.32], [1, 0.32]]) g.rod([i * w * 0.45 - 0.12, h * 0.15, k * d], [i * w * 0.45 + 0.12, h * 0.15, k * d], h * 0.15, '#17181a'); },
  lamp(g, { h, color }) { g.rod([0, 0, 0], [0, h * 0.95, 0], 0.05, color); g.ball(0.17, 0.17, 0.17, '#ffe9a8', 0, h * 0.97, 0); },
  distro(g, { w, d, h, color }) { g.box(w, h, d, color, 0, h / 2, 0); g.box(w * 0.5, h * 0.4, 0.02, '#d9dde2', 0, h * 0.6, -d / 2 - 0.005); },
  lstand(g, { w, d, h, color }) { g.rod([0, 0, 0], [0, h, 0], 0.025, color); g.rod([-w / 2, h, 0], [w / 2, h, 0], 0.025, color); for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.5; g.rod([0, 0.55, 0], [Math.cos(a) * d * 0.6, 0, Math.sin(a) * d * 0.6], 0.018, color); } },
  drape(g, { w, d, h, color }) { const n = Math.min(400, Math.max(12, Math.round(w * 9))), P = (i, y) => [-w / 2 + (w * i) / n, y, Math.sin(i * 1.25) * Math.max(d, 0.08) * (y ? 0.28 : 0.4)]; for (let i = 0; i < n; i++) g.sheet([P(i, 0), P(i + 1, 0), P(i + 1, h), P(i, h)], color); },
  banner(g, { w, d, h, color }) { g.box(w, h, Math.max(0.02, d * 0.4), color, 0, h / 2, 0); },
  projector(g, { w, d, h, color }) { g.box(w, h, d, color, 0, h / 2, 0); g.ball(0.05, 0.05, 0.05, '#dff0ff', 0, h / 2, -d / 2, 8); g.rod([0, h, 0], [0, h + 0.4, 0], 0.012, STEEL); },
  screen(g, { w, h }) { g.box(w, h, 0.03, '#15171a', 0, h / 2, 0); },
  block(g, { w, d, h, color }) { g.box(w, h, d, color, 0, h / 2, 0); },
};
const SAME = { pmic: 'mic', wmic: 'mic', spk: 'speaker', sub: 'speaker', amp: 'speaker', hh: 'cym', pews: 'seats', foh: 'desk', ldesk: 'desk', barricade: 'fence', area: 'flat', water: 'flat', gen: 'distro' };

// Pictures shown by LED walls and screens: where each one's face is. (x, y, z = its middle.)
export function screens(set) {
  return set.items.filter((o) => ['ledwall', 'screen', 'tv'].includes(o.kind)).map((o) => {
    const tv = o.kind === 'tv', off = tv ? 0.027 : o.kind === 'screen' ? 0.017 : o.d / 2 + 0.005, a = o.rot * D2R;
    return { o, w: o.w * (tv ? 0.95 : 0.98), h: o.h * (tv ? 0.42 : 0.96), x: o.x + Math.sin(a) * off, y: o.y + o.h * (tv ? 0.76 : 0.5), z: o.z - Math.cos(a) * off, turn: Math.PI - a };
  });
}

// Kinds that are a box in real life, or too small to need more. Any other kind drawn as a box is one StageQ doesn't know.
const BOXES = new Set(['block', 'deck', 'wall', 'column', 'post', 'ledwall', 'hedge', 'power', 'strip', 'cramp', 'hazer', 'di', 'sdi', 'snake', 'iem']);
export const knownKind = (kind) => BOXES.has(kind) || Object.hasOwn(BUILD, kind) || Object.hasOwn(SAME, kind);

export function buildItem(g, o) {
  g.place(o.x, o.y, o.z, o.rot);
  const fn = Object.hasOwn(BUILD, o.kind) ? BUILD[o.kind] : Object.hasOwn(SAME, o.kind) ? BUILD[SAME[o.kind]] : BUILD.block;
  fn(g, o);
  g.place(0, 0, 0, 0);
}

// Everything except the top of the deck, the middle of the back wall and the screens' pictures.
export function buildSet(set) {
  const g = new Tris(), { deck, room } = set;
  g.sides(deck.pts, -deck.h, 0, '#26272a');
  for (const s of deck.steps) g.slab(s.pts, -deck.h, s.y, deck.stepColor || '#5f5c56');
  // the walls of the gap where steps or a ramp run into the deck
  for (const { o } of deckHoles(set)) {
    const c = Math.cos(o.rot * D2R), s = Math.sin(o.rot * D2R), n = 24;
    for (const k of [-1, 1]) for (let i = 0; i < n; i++) {
      const lx = (k * o.w) / 2, lz = -o.d / 2 + (o.d * (i + 0.5)) / n, x = o.x + lx * c - lz * s, z = o.z + lx * s + lz * c;
      if (!insidePoly(x + k * c * 0.02, z + k * s * 0.02, deck.pts)) continue;
      g.place(x, 0, z, o.rot); g.box(0.012, deck.h - 0.004, o.d / n + 0.002, '#26272a', 0, -deck.h / 2, 0);
    }
    g.place(0, 0, 0, 0);
  }
  if (room.pts) {
    const b = polyBox(room.pts), y0 = -deck.h, floor = room.floor || (room.outdoor ? '#3c4a2c' : '#4b443b');
    if (room.outdoor) { const R = 40, G = room.ground || '#333d27'; g.slab([[b.x0 - R, b.z0 - R], [b.x1 + R, b.z0 - R], [b.x1 + R, b.z1 + R], [b.x0 - R, b.z1 + R]], y0 - 0.06, y0 - 0.05, G); }
    // the audience floor, sloping up towards the back when it is raked
    let near = triangles(room.pts), far = [];
    if (room.rake) { const L = 1e3, z = room.rakeFrom; far = cutOut(near, [[-L, -L], [L, -L], [L, z], [-L, z]]); near = cutOut(near, [[-L, z], [L, z], [L, L], [-L, L]]); }
    for (const t of [...near, ...far]) g.tri(...t.map(([x, z]) => [x, houseFloor(set, z) - 0.01, z]), [0, 1, 0], linear(floor));
    if (room.walls) {
      const wall = room.wall || '#8c877c';
      g.sides(room.pts, y0, room.top, (p, q) => (Math.max(p[1], q[1]) < 0.3 ? room.back || wall : wall), true);
      for (const t of triangles(room.pts)) g.tri(...t.map(([x, z]) => [x, room.top, z]), [0, -1, 0], linear('#3a3834'));
    }
    if (room.canopy) {
      const d = polyBox(deck.pts), X = [d.x0 - 0.5, d.x1 + 0.5], Z = [d.z0 - 0.5, d.z1 + 0.5], C = '#9aa1a9';
      for (const x of X) { for (const z of Z) g.box(0.28, room.top + deck.h, 0.28, C, x, (room.top - deck.h) / 2, z); g.box(0.28, 0.28, Z[1] - Z[0], C, x, room.top + 0.14, (Z[0] + Z[1]) / 2); }
      for (const z of Z) g.box(X[1] - X[0], 0.28, 0.28, C, 0.5 * (X[0] + X[1]), room.top + 0.14, z);
    }
  }
  // A stage has a few tens of thousands of corners. Past this many, the rest are plain boxes, so no file can fill the memory.
  for (const o of set.items) { if (g.pos.length < MAX_NUMBERS) buildItem(g, o); else { g.place(o.x, o.y, o.z, o.rot); g.box(o.w, o.h, o.d, o.color, 0, o.h / 2, 0); g.place(0, 0, 0, 0); } }
  return g;
}
