// Beam layouts: where each separately coloured section of a light sits on its face, so the stage
// views can draw it there and effects and chases can run across it by rows, columns or rings.
// No DOM here, so it can be unit-tested in Node.
//
// A layout is a plain object on the light, fx.layout:
//   kind     'grid' | 'hex' | 'rings' | 'ring' | 'zones' | 'single' (KINDS)
//   cols     for 'grid': sections in each row
//   snake    for 'grid': every second row runs back the other way
//   rings    for 'rings': sections in each ring, from the middle out, such as [1, 6, 12]
//   outside  for 'rings' and 'zones': the numbers start at the outside ring
//   turn     0, 90, 180 or 270: turned clockwise
//   flip     mirrored left to right, before it's turned
// No layout means the sections are in one straight row. Section numbers follow the channels, as
// everywhere else (see colorwheel.js), and a layout never changes which channels a section uses.
// Give the light a new object to change its layout; what's worked out from one is remembered.

export const KINDS = {
  grid: { name: 'Grid', desc: 'Rows and columns, like a matrix panel' },
  rings: { name: 'Rings', desc: 'Rings of sections around the middle' },
  hex: { name: 'Hexagon', desc: 'A honeycomb' },
  ring: { name: 'Outer ring', desc: 'One ring, with nothing in the middle' },
  zones: { name: 'Whole rings', desc: 'Each section is a complete ring of LEDs, as on many moving washes' },
  single: { name: 'Single beam', desc: 'Drawn as one beam in its mixed colour' },
};
const MAX = 512; // a light can't have more sections than a universe has channels
const whole = (v, lo, hi, d) => { const n = typeof v === 'object' ? NaN : Math.round(Number(v)); // a file can hold anything
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
const TAU = Math.PI * 2;

// The nearest to a square that fills whole rows: 12 is 4 across, 25 is 5.
export function squareCols(n) {
  for (let c = Math.ceil(Math.sqrt(n)); c <= Math.min(n, Math.sqrt(n) * 2.5); c++) if (n % c === 0) return c;
  return Math.ceil(Math.sqrt(n));
}
// 1, 6, 12, 18... as far as they go; when that doesn't come out even, the last ring takes the rest.
export function usualRings(n) {
  if (n < 5) return [n];
  const out = [1];
  for (let left = n - 1, k = 1; left > 0; k++) {
    const next = left <= 6 * k || left < 6 * k + 3 * (k + 1) ? left : 6 * k;
    out.push(next); left -= next;
  }
  return out;
}

// A layout from a show file, with anything missing or impossible for `n` sections put right.
// null when there's no layout.
export function tidyLayout(layout, n) {
  if (!layout || typeof layout !== 'object' || !Object.hasOwn(KINDS, layout.kind)) return null;
  const out = { kind: layout.kind };
  if (layout.kind === 'grid') {
    out.cols = whole(layout.cols, 1, Math.max(1, n), squareCols(n));
    if (layout.snake) out.snake = true;
  }
  if (layout.kind === 'rings') {
    const want = Array.isArray(layout.rings) ? layout.rings.slice(0, 32).map((x) => whole(x, 0, MAX, 0)).filter(Boolean) : [];
    const rings = [];
    let left = n;
    for (const r of want) { if (left <= 0) break; rings.push(Math.min(r, left)); left -= Math.min(r, left); }
    if (left > 0 && rings.length) rings.push(left);
    out.rings = rings.length ? rings : usualRings(n);
  }
  if ((layout.kind === 'rings' || layout.kind === 'zones') && layout.outside) out.outside = true;
  const turn = whole(layout.turn, 0, 270, 0);
  if (turn && turn % 90 === 0) out.turn = turn;
  if (layout.flip) out.flip = true;
  return out;
}

const circle = (n, r) => Array.from({ length: n }, (_, i) => { const a = (i / n) * TAU; return { x: Math.sin(a) * r, y: -Math.cos(a) * r }; }); // from the top, clockwise
// How far out each ring is, in LED widths, so neither the LEDs nor the rings overlap.
function radii(sizes) {
  const out = [];
  sizes.forEach((n, i) => {
    const fits = n < 2 ? 0 : 0.5 / Math.sin(Math.PI / n);
    out.push(i ? Math.max(out[i - 1] + 1, fits) : fits);
  });
  return out;
}

// The dots a layout draws, in LED widths from the middle: [{ x, y, sec }], and whether the light is round.
function dotsOf(L, n) {
  if (L.kind === 'single') return { round: true, dots: Array.from({ length: n }, (_, sec) => ({ x: 0, y: 0, sec })) };
  if (L.kind === 'ring') return { round: true, dots: circle(n, radii([n])[0]).map((p, sec) => ({ ...p, sec })) };
  if (L.kind === 'zones') {
    const sizes = Array.from({ length: n }, (_, k) => (k ? Math.min(6 * k, 48) : 1)), r = Array.from({ length: n }, (_, k) => k);
    return { round: true, dots: sizes.flatMap((s, k) => circle(s, r[k]).map((p) => ({ ...p, sec: L.outside ? n - 1 - k : k }))) };
  }
  if (L.kind === 'rings') {
    const r = radii(L.rings);
    let list = L.rings.map((s, k) => circle(s, r[k]));
    if (L.outside) list = list.reverse();
    return { round: true, dots: list.flat().map((p, sec) => ({ ...p, sec })) };
  }
  if (L.kind === 'hex') {
    let k = 0;
    while (3 * k * (k + 1) + 1 < n) k++; // rings a honeycomb needs to hold them
    const all = [];
    for (let row = -k; row <= k; row++) {
      const c = 2 * k + 1 - Math.abs(row);
      for (let i = 0; i < c; i++) all.push({ x: i - (c - 1) / 2, y: row * 0.866 });
    }
    // with sections to spare, leave out the farthest corners
    const keep = new Set([...all].sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y)).slice(0, n));
    return { round: true, dots: all.filter((p) => keep.has(p)).map((p, sec) => ({ ...p, sec })) };
  }
  const cols = L.kind === 'grid' ? L.cols : n, rows = Math.ceil(n / cols);
  return { round: false, dots: Array.from({ length: n }, (_, sec) => {
    const row = Math.floor(sec / cols), i = sec % cols;
    return { x: (L.snake && row % 2 ? cols - 1 - i : i) - (cols - 1) / 2, y: row - (rows - 1) / 2, sec };
  }) };
}

// Number each value by its place among the different values there are: [2.0, 0.5, 2.0] is [1, 0, 1].
function ranks(vals) {
  const steps = [];
  for (const v of [...vals].sort((a, b) => a - b)) if (!steps.length || v - steps[steps.length - 1] > 0.3) steps.push(v);
  return { of: vals.map((v) => { let i = steps.length - 1; while (i > 0 && steps[i] > v + 1e-6) i--; return i; }), count: Math.max(1, steps.length) };
}

// Everything about a layout for a light with `n` sections (n > 1):
//   dots    [{ x, y, sec }], x and y from -0.5 to 0.5 of the light's longest side, y down
//   dot     how wide one is, in the same measure; w, h: the light's size (the longest is 1)
//   round   the light is round; size: how many LEDs the longest side is across
//   cols, rows, rings   { of: [per section], count }: which column, row or ring a section is in
//   around  per section, 0 up to 1 clockwise from the top; one in the middle is 0
const EMPTY = {}; // the key a straight row is remembered under
const cache = new WeakMap();
export function geometry(layout, n) {
  const key = layout && typeof layout === 'object' ? layout : EMPTY;
  let byN = cache.get(key);
  if (!byN) cache.set(key, byN = new Map());
  let g = byN.get(n);
  if (!g) byN.set(n, g = build(tidyLayout(layout, n) || { kind: 'row' }, n));
  return g;
}
function build(L, n) {
  const { round, dots } = dotsOf(L, n);
  for (const p of dots) {
    if (L.flip) p.x = -p.x;
    for (let t = (L.turn || 0) / 90; t > 0; t--) [p.x, p.y] = [-p.y, p.x];
  }
  const reach = (k) => 2 * Math.max(...dots.map((p) => Math.abs(p[k]))) + 1;
  let w = reach('x'), h = reach('y');
  if (round) w = h = 2 * Math.max(...dots.map((p) => Math.hypot(p.x, p.y))) + 1;
  const size = Math.max(w, h);
  // a section made of several LEDs (a whole ring) is in the middle, in a ring of its own
  const mid = Array.from({ length: n }, () => ({ x: 0, y: 0, r: 0, n: 0 }));
  for (const p of dots) { const m = mid[p.sec]; m.x += p.x; m.y += p.y; m.r += Math.hypot(p.x, p.y); m.n++; }
  for (const m of mid) { m.x /= m.n; m.y /= m.n; m.r /= m.n; }
  const far = round ? (m) => m.r : (m) => Math.max(Math.abs(m.x), Math.abs(m.y)); // the rings of a grid are square
  return {
    kind: L.kind, round, size, w: w / size, h: h / size, dot: 1 / size,
    dots: dots.map((p) => ({ x: p.x / size, y: p.y / size, sec: p.sec })),
    cols: ranks(mid.map((m) => m.x)), rows: ranks(mid.map((m) => m.y)), rings: ranks(mid.map(far)),
    around: mid.map((m) => (Math.hypot(m.x, m.y) < 0.01 ? 0 : (((Math.atan2(m.x, -m.y) / TAU) % 1) + 1 - 1e-9) % 1)).map((v) => (v > 1 - 1e-6 ? 0 : v)),
    patches: new Map(),
  };
}

// The dots put together into at most `max` neighbouring patches, so that a big panel's beams cost no
// more to draw than a small one's: [{ x, y, dots: [index...] }].
export function patches(g, max) {
  let out = g.patches.get(max);
  if (out) return out;
  if (g.dots.length <= max) out = g.dots.map((p, i) => ({ x: p.x, y: p.y, dots: [i] }));
  else {
    const nx = Math.max(1, Math.min(max, Math.floor(Math.sqrt((max * g.w) / g.h) + 1e-6))), ny = Math.max(1, Math.floor(max / nx));
    const at = (v, side, k) => Math.max(0, Math.min(k - 1, Math.floor((v / side + 0.5) * k)));
    const bins = new Map();
    g.dots.forEach((p, i) => { const k = at(p.y, g.h, ny) * nx + at(p.x, g.w, nx); if (!bins.has(k)) bins.set(k, []); bins.get(k).push(i); });
    out = [...bins.values()].map((dots) => ({ x: dots.reduce((t, i) => t + g.dots[i].x, 0) / dots.length, y: dots.reduce((t, i) => t + g.dots[i].y, 0) / dots.length, dots }));
  }
  g.patches.set(max, out);
  return out;
}

// ---------------------------------------------------------------- moving across the sections

// The ways an effect can run over lights with sections (effect.path). Without one, it runs from
// light to light and each light is one colour, as effects always did.
export const PATHS = {
  across: 'Left to right, light after light',
  back: 'Right to left, light after light',
  right: 'Left to right, on each light',
  left: 'Right to left, on each light',
  down: 'Top to bottom',
  up: 'Bottom to top',
  out: 'From the middle out',
  in: 'From the outside in',
  clock: 'Around, clockwise',
  anti: 'Around, anticlockwise',
  order: 'In number order',
};

// Where section `sec` is along a path on its own light: { at: 0, 1, 2..., count }.
export function placeOn(g, path, sec) {
  const from = (r, flip) => ({ at: flip ? r.count - 1 - r.of[sec] : r.of[sec], count: r.count });
  switch (path) {
    case 'down': return from(g.rows);
    case 'up': return from(g.rows, true);
    case 'out': return from(g.rings);
    case 'in': return from(g.rings, true);
    case 'clock': case 'anti': {
      const count = Math.max(1, ...g.rings.of.reduce((t, r) => { t[r] = (t[r] || 0) + 1; return t; }, []));
      const a = g.around[sec];
      return { at: (path === 'clock' || !a ? a : 1 - a) * count, count };
    }
    case 'order': return { at: sec, count: g.cols.of.length };
    case 'back': case 'left': return from(g.cols, true);
    default: return from(g.cols);
  }
}
