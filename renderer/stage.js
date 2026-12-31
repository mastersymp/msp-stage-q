// 2D virtual stage: draws every patched fixture with the colour and intensity
// it is receiving in the live DMX frame, as a front view with beams falling to the floor.
import { colourNames, dmxIndex, fixtureChannels, channelRanges, lightRole, outputChannels } from './engine.js';
import { readPanTilt, isMover, fixturePos, beamDir, beamHit, beamHalfAngle, stageSize, panTiltDegrees, mountOf } from './aim.js';
import { trussEnds, towerHeight } from './truss.js';
import { drawFront } from './set-front.js';
import { geometry, patches } from './beam-layout.js';

import { SHAPES, guessType, lookKind, drawGobo, goboIndex, rayAngles, DERBY_COLOURS, LASER_COLOURS } from './looks.js';
export { SHAPES };

// realistic: light the set (backdrop + floor reflect what the fixtures throw at them).
// wall / floorTone: what colour the set is under white light. backdrop: optional image (data URL).
export const DEFAULT_STAGE = { background: '#0e0e0b', floor: 0.86, showLabels: true, haze: 0.5, realistic: true, wall: '#8c877c', floorTone: '#6a655c', ambient: 0.05, backdrop: '' };

const backdropCache = new Map(); // data URL -> HTMLImageElement
function backdropImage(src) {
  if (!src) return null;
  let img = backdropCache.get(src);
  if (!img) { img = new Image(); img.src = src; backdropCache.set(src, img); if (backdropCache.size > 4) backdropCache.delete(backdropCache.keys().next().value); }
  return img.complete && img.naturalWidth ? img : null;
}
const mkCanvas = () => document.createElement('canvas');

// Colour + intensity a fixture is outputting, from its DMX channels.
export function fixtureLight(fx, frame) {
  const own = fixtureChannels(fx), chs = colourNames(own), reread = chs !== own;
  const get = (re) => { const i = chs.findIndex((n) => re.test(n)); return i < 0 ? null : frame[dmxIndex(fx, i)] ?? 0; };
  let r = get(/^red( ?1)?$/i), g = get(/^green( ?1)?$/i), b = get(/^blue( ?1)?$/i);
  const w = get(/^(white|warm ?white|cool ?white)$/i), a = get(/^amber$/i), uv = get(/^uv$/i);
  let dim = get(/^(dimmer|intensity|master)$/i);
  if (dim === null) { const i = chs.findIndex((n) => lightRole(n) === 'dimmer'); if (i >= 0) dim = frame[dmxIndex(fx, i)] ?? 0; } // "Dimmer Master"
  const hasColour = r !== null || g !== null || b !== null || w !== null || a !== null;
  const plain = !hasColour;
  if (!hasColour) { r = g = b = 255; } // plain dimmer: warm white
  r = r || 0; g = g || 0; b = b || 0;
  if (w) { r += w; g += w; b += w * 0.92; }
  if (a) { r += a; g += a * 0.6; }
  if (uv) { r += uv * 0.35; b += uv * 0.8; }
  const max = Math.max(r, g, b, 1);
  let level = Math.min(1, (reread ? Math.max(r, g, b) : max) / 255);
  if (!hasColour) {
    level = 1; r = 255; g = 214; b = 170;
    if (dim === null) {
      // nothing we know how bright it is from (lasers, hazers, effects): on when it's being sent anything
      const fog = get(/fog|haze|smoke|output|pump|volume/i);
      const skip = /^(pan|tilt)|speed|reset|fan|focus|zoom|(^|\s)fine$/i;
      let hi = 0;
      chs.forEach((n, i) => { if (!skip.test(n)) hi = Math.max(hi, frame[dmxIndex(fx, i)] ?? 0); });
      level = fog !== null ? fog / 255 : chs.length === 1 ? hi / 255 : hi > 0 ? 1 : 0;
      // "Red Master" and the like, or only a shutter: as bright as those are, and dark in a blackout
      const { scale, off } = outputChannels(fx);
      if (off.length) { hi = Math.max(0, ...off.map((i) => frame[dmxIndex(fx, i)] ?? 0)); level = scale.length ? hi / 255 : hi > 0 ? 1 : 0; }
    }
  }
  // cyan / magenta / yellow flags take colour out of a white lamp
  const idx = (re) => chs.map((n, i) => (re.test(String(n).trim()) ? i : -1)).filter((i) => i >= 0);
  const mean = (re) => { const at = idx(re); return at.length ? at.reduce((t, i) => t + (frame[dmxIndex(fx, i)] ?? 0), 0) / at.length : null; };
  const cmy = hasColour ? [] : [mean(/^cyan$/i), mean(/^magenta$/i), mean(/^yellow$/i)];
  const flags = cmy.length > 0 && cmy.every((v) => v !== null) && cmy.some((v) => v > 0);
  if (flags) { [r, g, b] = cmy.map((v) => 255 - v); level *= Math.max(r, g, b) / 255; }
  const rs = idx(/^red( ?\d+)?$/i), gs = idx(/^green( ?\d+)?$/i), bs = idx(/^blue( ?\d+)?$/i);
  let cells = null;
  if (rs.length > 1) {
    const at = (i) => (i == null ? 0 : frame[dmxIndex(fx, i)] ?? 0);
    let ws = idx(/^white( ?\d+)?$/i);
    if (reread && !ws.length) ws = idx(/^(warm|cool) white$/i);
    const hasW = ws.length === rs.length; // RGBW sections: each has its own white
    cells = rs.map((ri, k) => {
      const cw = hasW ? at(ws[k]) : 0;
      const c = [at(ri) + cw, at(gs[k]) + cw, at(bs[k]) + cw * 0.92];
      const over = Math.max(1, Math.max(...c) / 255); // brighter than full keeps its tint: red + white is pink
      return c.map((v) => v / over);
    });
    // the fixture's overall colour is its sections mixed, not just the first one
    if (hasW || fx.layout || reread) [r, g, b] = [0, 1, 2].map((c) => cells.reduce((sum, x) => sum + x[c], 0) / cells.length);
  }
  const { pan, tilt } = readPanTilt(fx, frame);
  if (cells) level = Math.max(level, ...cells.map((c) => Math.max(c[0], c[1], c[2]) / 255));
  const norm = 255 / Math.max(r, g, b, 1);
  let master = dim === null ? 1 : dim / 255;
  let intensity = level * master;
  const strobe = get(/^(strobe|shutter)$/i);
  const si = chs.findIndex((n) => /^(strobe|shutter)$/i.test(n));
  const sr = si >= 0 ? channelRanges(fx, si) : null;
  const strobeFrom = sr ? (sr.find(([, , l]) => /strobe|flash/i.test(l) && !/no /i.test(l)) || [11])[0] : 11;
  const strobing = !!(strobe && strobe >= strobeFrom);
  if (strobing) {
    const hz = 1 + (strobe / 255) * 19;
    if (Math.floor(performance.now() / (500 / hz)) % 2) { intensity = 0; master = 0; }
  }
  // gobo in, its spin, a prism, and the colour of each cell on pixel bars
  const gi = chs.findIndex((n) => /^gobo( ?wheel)?( ?1)?$/i.test(String(n).trim()));
  const gobo = gi < 0 ? 0 : goboIndex(frame[dmxIndex(fx, gi)] ?? 0, channelRanges(fx, gi));
  const gobRot = get(/^gobo ?(1 ?)?rot/i);
  const prism = get(/^prism$/i);
  return {
    rgb: [Math.min(255, r * norm), Math.min(255, g * norm), Math.min(255, b * norm)],
    intensity,
    pan,
    tilt,
    plain: plain && !flags,
    master,
    gobo,
    goboSpin: gobRot ? (gobRot / 255) * 2 : 0,
    prism: !!(prism && prism >= 8),
    cells,
    strobing,
  };
}

// Each section of a light with separately coloured sections: its pure colour and brightness (0..1).
export function sectionLights(L) {
  return (L.cells || []).map((c) => {
    const mx = Math.max(c[0], c[1], c[2], 1);
    return { rgb: c.map((v) => (v * 255) / mx), I: (L.master ?? 1) * (Math.max(c[0], c[1], c[2]) / 255) };
  });
}

// The same sections mixed down to at most `max` neighbouring groups, so lights with lots of
// sections stay cheap to draw. o = where the group's middle is along the light, -0.5 to 0.5.
export function sectionGroups(sections, max) {
  const n = sections.length, k = Math.min(n, max);
  return Array.from({ length: k }, (_, j) => {
    const from = Math.round((j * n) / k), to = Math.round(((j + 1) * n) / k);
    const part = sections.slice(from, to);
    const sum = [0, 1, 2].map((c) => part.reduce((t, x) => t + x.rgb[c] * x.I, 0) / part.length);
    const mx = Math.max(...sum);
    return { o: (from + to) / 2 / n - 0.5, rgb: sum.map((v) => (mx > 0 ? (v * 255) / mx : 0)), I: mx / 255 };
  });
}

// How many separately coloured sections a fixture shows (0 = it's one colour).
export function sectionCount(fx) {
  if (!fx.stage || (fx.stage.shape !== 'pixel' && !fx.layout) || fx.layout?.kind === 'single') return 0;
  const n = colourNames(fixtureChannels(fx)).filter((c) => /^red( ?\d+)?$/i.test(c)).length;
  return n > 1 ? n : 0;
}

// The type a fixture is drawn as. A panel drawn as a single beam looks like a wash light.
export const drawnShape = (fx) => (fx.stage.shape === 'pixel' && fx.layout?.kind === 'single' ? 'par' : fx.stage.shape || 'par');

// The face of a light with a beam layout: { g (its geometry), lights (each section's) }, or null
// when it has none and is drawn as before.
export function faceOf(fx, L) {
  if (!fx.layout || !L.cells || !sectionCount(fx)) return null;
  const lights = sectionLights(L);
  return { g: geometry(fx.layout, lights.length), lights };
}
// The face's light in at most `max` patches: { x, y (-0.5 to 0.5, y down), rgb, I }.
export function facePatches({ g, lights }, max) {
  return patches(g, max).map(({ x, y, dots }) => {
    const sum = [0, 0, 0];
    for (const i of dots) { const s = lights[g.dots[i].sec]; for (let c = 0; c < 3; c++) sum[c] += (s.rgb[c] * s.I) / dots.length; }
    const mx = Math.max(...sum);
    return { x, y, rgb: sum.map((v) => (mx > 0 ? (v * 255) / mx : 0)), I: mx / 255 };
  });
}
// How much of a light with a layout is lit, 0 to 1: its one soft beam is dimmer with few sections on.
export function faceShare({ lights }) {
  const top = Math.max(...lights.map((s) => s.I));
  return top > 0 ? lights.reduce((t, s) => t + s.I, 0) / lights.length / top : 1;
}

// True when the picture moves by itself with these DMX levels (strobes flashing, gobos
// spinning, laser and derby rays, hazer puffs), so the views keep drawing every frame.
// Otherwise they only redraw when something changes.
export function stageAnimates(fixtures, frame) {
  for (const fx of fixtures) {
    if (!fx.stage) continue;
    const L = fixtureLight(fx, frame);
    if (L.strobing) return true;
    if (L.intensity <= 0.01) continue;
    if (L.goboSpin > 0 && L.gobo > 0) return true;
    const kind = lookKind(drawnShape(fx), L);
    if (kind === 'laser' || kind === 'flower' || kind === 'haze') return true;
  }
  return false;
}

export function defaultPlacement(fixtures) {
  // Spread unplaced fixtures across an upstage truss line.
  const unplaced = fixtures.filter((f) => !f.stage);
  unplaced.forEach((f, i) => {
    f.stage = { x: (i + 1) / (unplaced.length + 1), y: 0.14, shape: guessShape(f), angle: 0, beam: 1 };
  });
}

function guessShape(fx) {
  return guessType(fx);
}

export const STAGE_GRID = 40;   // grid cells across / down when snapping
const GUIDE_PX = 6;

// Where clicking a light picks it, a press only becomes a drag once the pointer has moved this far (px),
// so a click never nudges a moving head's aim.
const CLICK_PX = 4;
export const pressMoved = (press, e) => Math.hypot(e.clientX - press.cx, e.clientY - press.cy) >= CLICK_PX;
export const addsToPick = (e) => !!(e.shiftKey || e.metaKey || e.ctrlKey);

export class StageView {
  constructor(canvas, { editable = false, onSelect, onMove, onAim, onPick, onTruss, onTrussMove, onLabel, onLabelMove } = {}) {
    this.onLabel = onLabel;         // (labelId | null) when a text label is clicked
    this.onLabelMove = onLabelMove; // ({ label, start }) after dragging one
    this.labelSel = null;
    this.labelBoxes = [];           // [{ id, x0, y0, x1, y1 }] in canvas px, from the last draw
    this.onTruss = onTruss;         // (trussId | null) when a truss is clicked
    this.onTrussMove = onTrussMove; // ({ truss, start, fixtures: [{ fx, start }] }) after dragging one
    this.trussSel = null;
    this.canvas = canvas;
    this.editable = editable;
    this.onSelect = onSelect;
    this.onMove = onMove;
    this.onAim = onAim;         // (fx, targetPointInMetres, 'start' | 'move' | 'end') — drag a mover to aim it
    this.onPick = onPick;       // (fx | null, add) when a light, or empty stage, is clicked without dragging
    this.press = null;          // { cx, cy, fx, aim } while the button is down and it could still be a click
    this.aimDrag = null;
    this.markers = [];          // where each mover is pointing, in canvas px (for hit testing)
    this.readout = null;        // fixture id whose pan / tilt is shown in degrees
    this.selectedId = null;
    this.selected = new Set();
    this.snap = false;
    this.guides = true;
    this.guideLines = null; // { x: [...], y: [...] } in 0..1 while dragging
    this.drag = null;
    if (editable || onAim) {
      canvas.addEventListener('mousedown', (e) => this.down(e));
      window.addEventListener('mousemove', (e) => this.move(e));
      window.addEventListener('mouseup', () => this.up());
      canvas.addEventListener('mousemove', (e) => this.hover(e));
    }
  }

  // Mover (body or beam spot) under the pointer, for aiming.
  hitMover(p) {
    const W = this.canvas.clientWidth, H = this.canvas.clientHeight;
    let best = null, bd = 1e9;
    for (const m of this.markers) {
      for (const [x, y, r] of [[m.ex, m.ey, 16], [m.x, m.y, 14]]) {
        const d = Math.hypot(x - p.x * W, y - p.y * H);
        if (d < r && d < bd) { best = m.fx; bd = d; }
      }
    }
    return best;
  }

  // A truss in canvas px: { a, b } ends for straight pieces and towers, { cx, cy, rx, ry } for a circle.
  trussScreen(t) {
    const st = this.stage || DEFAULT_STAGE, S = stageSize(st);
    const W = this.canvas.clientWidth, H = this.canvas.clientHeight, fl = (st.floor ?? 0.86) * H;
    const depthPx = (dz) => (dz / S.d) * (H - fl);
    if (t.type === 'tower') {
      const x = t.x * W, base = fl + t.z * (H - fl);
      return { a: [x, base], b: [x, base - (towerHeight(t, st) / S.h) * fl] };
    }
    const cx = t.x * W, cy = t.y * H;
    if (t.type === 'circle') { const rx = ((t.len || 4) / 2 / S.w) * W; return { cx, cy, rx, ry: Math.max(3, depthPx((t.len || 4) / 2)) }; }
    const [a, b] = trussEnds(t, st);
    const c = [(a[0] + b[0]) / 2, a[1], (a[2] + b[2]) / 2];
    const p = (q) => [cx + ((q[0] - c[0]) / S.w) * W, cy + depthPx(q[2] - c[2])];
    return { a: p(a), b: p(b) };
  }

  hitLabel(p) {
    const W = this.canvas.clientWidth, H = this.canvas.clientHeight;
    const x = p.x * W, y = p.y * H;
    for (let i = this.labelBoxes.length - 1; i >= 0; i--) {
      const b = this.labelBoxes[i];
      if (x >= b.x0 - 4 && x <= b.x1 + 4 && y >= b.y0 - 4 && y <= b.y1 + 4) return ((this.stage && this.stage.labels) || []).find((l) => l.id === b.id) || null;
    }
    return null;
  }

  hitTruss(p) {
    const W = this.canvas.clientWidth, H = this.canvas.clientHeight;
    const x = p.x * W, y = p.y * H;
    let best = null, bd = 9;
    for (const t of (this.stage && this.stage.trusses) || []) {
      const g = this.trussScreen(t);
      let d;
      if (g.rx) { const e = Math.hypot((x - g.cx) / g.rx, (y - g.cy) / g.ry); d = Math.abs(e - 1) * Math.min(g.rx, g.ry * 3); }
      else d = segDist(x, y, g.a, g.b);
      if (d < bd) { bd = d; best = t; }
    }
    return best;
  }

  // Canvas point -> stage point in metres: the floor below the floor line, the back wall above it.
  toWorld(p) {
    const st = this.stage || DEFAULT_STAGE, S = stageSize(st);
    const fl = st.floor ?? 0.86;
    const X = (p.x - 0.5) * S.w;
    if (p.y > fl) return [X, 0, Math.max(0, (p.y - fl) / (1 - fl)) * S.d];
    return [X, Math.max(0, (1 - p.y / fl)) * S.h, 0];
  }

  hover(e) {
    if (this.drag || this.aimDrag || !this.onAim) return;
    const p = this.pos(e);
    this.canvas.style.cursor = this.onPick && this.hit(p, true) ? 'pointer' : this.hitMover(p) ? 'crosshair' : '';
  }

  pos(e) { const r = this.canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }; }

  // The light a click means: its body, or a mover by its target ring.
  lightAt(e) { const p = this.pos(e); return this.hit(p, true) || this.hitMover(p); }

  // wholeBar: anywhere along a light bar counts, not just its middle.
  hit(p, wholeBar = false) {
    const W = this.canvas.clientWidth, H = this.canvas.clientHeight;
    let best = null, bd = 1e9;
    for (const fx of this.fixtures || []) {
      if (!fx.stage) continue;
      let dx = Math.abs(fx.stage.x - p.x) * W;
      const dy = (fx.stage.y - p.y) * H;
      if (wholeBar && (fx.stage.shape === 'bar' || fx.stage.shape === 'pixel')) dx = Math.max(0, dx - 12);
      const d = Math.hypot(dx, dy);
      if (d < 18 && (d < bd || (d === bd && nearness(fx) > nearness(best)))) { best = fx; bd = d; } // of two in line, the one drawn in front
    }
    return best;
  }

  select(ids, primary) {
    this.selected = new Set(ids);
    this.selectedId = primary ?? (ids[ids.length - 1] || null);
    this.onSelect && this.onSelect(this.selectedId, [...this.selected]);
  }

  down(e) {
    const p = this.pos(e);
    if (this.onPick) {
      if (e.button !== 0) return;
      const aim = this.hitMover(p);
      if (aim) e.preventDefault();
      this.press = { cx: e.clientX, cy: e.clientY, fx: this.lightAt(e), aim, add: addsToPick(e) };
      return;
    }
    if (this.onAim && e.button === 0) {
      const m = this.hitMover(p);
      if (m) {
        e.preventDefault();
        this.aimDrag = { fx: m };
        this.readout = m.id;
        this.onAim(m, this.toWorld(p), 'start');
        return;
      }
    }
    if (!this.editable) return;
    const fx = this.hit(p);
    const lab = !fx && this.hitLabel(p);
    if (lab) {
      this.select([]);
      if (this.trussSel) { this.trussSel = null; }
      this.labelSel = lab.id;
      this.onLabel && this.onLabel(lab.id);
      this.labelDrag = { l: lab, px: p.x, py: p.y, start: { ...lab }, moved: false };
      return;
    }
    if (this.labelSel) { this.labelSel = null; this.onLabel && this.onLabel(null); }
    if (!fx) {
      const t = this.hitTruss(p);
      this.select([]);
      this.trussSel = t ? t.id : null;
      this.onTruss && this.onTruss(this.trussSel);
      if (t) {
        const hung = (this.fixtures || []).filter((f) => f.stage && f.stage.truss === t.id);
        const towers = (this.stage.trusses || []).filter((x) => x.under === t.id).map((x) => ({ t: x, start: { ...x } }));
        this.trussDrag = { t, px: p.x, py: p.y, start: { ...t }, towers, fixtures: hung.map((f) => ({ fx: f, start: { ...f.stage } })), moved: false };
      }
      return;
    }
    if (this.trussSel) { this.trussSel = null; this.onTruss && this.onTruss(null); }
    if (e.shiftKey || e.metaKey || e.ctrlKey) {
      const ids = new Set(this.selected);
      if (ids.has(fx.id)) ids.delete(fx.id); else ids.add(fx.id);
      this.select([...ids], ids.has(fx.id) ? fx.id : [...ids].pop());
      if (!ids.has(fx.id)) return;
    } else if (!this.selected.has(fx.id)) {
      this.select([fx.id], fx.id);
    } else {
      this.selectedId = fx.id;
      this.onSelect && this.onSelect(fx.id, [...this.selected]);
    }
    const group = (this.fixtures || []).filter((f) => this.selected.has(f.id) && f.stage);
    this.drag = { fx, px: p.x, py: p.y, moved: false, starts: group.map((f) => ({ fx: f, start: { ...f.stage } })) };
  }

  move(e) {
    if (this.press) {
      if (!pressMoved(this.press, e)) return;
      const { aim } = this.press;
      this.press = null;
      if (!aim) return;
      this.aimDrag = { fx: aim };
      this.readout = aim.id;
      this.onAim(aim, null, 'start');
    }
    if (this.labelDrag) {
      const p = this.pos(e), d = this.labelDrag;
      let nx = d.start.x + (p.x - d.px), ny = d.start.y + (p.y - d.py);
      if (this.snap !== e.shiftKey) { nx = Math.round(nx * STAGE_GRID) / STAGE_GRID; ny = Math.round(ny * STAGE_GRID) / STAGE_GRID; }
      d.l.x = Math.max(0, Math.min(1, nx)); d.l.y = Math.max(0.02, Math.min(1, ny));
      d.moved = true;
      return;
    }
    if (this.aimDrag) {
      const p = this.pos(e);
      this.onAim(this.aimDrag.fx, this.toWorld({ x: Math.max(0, Math.min(1, p.x)), y: Math.max(0, Math.min(1, p.y)) }), 'move');
      return;
    }
    if (this.trussDrag) {
      const p = this.pos(e), d = this.trussDrag;
      let dx = p.x - d.px, dy = d.t.type === 'tower' ? 0 : p.y - d.py;
      if (this.snap !== e.shiftKey) { dx = Math.round((d.start.x + dx) * STAGE_GRID) / STAGE_GRID - d.start.x; dy = Math.round((d.start.y + dy) * STAGE_GRID) / STAGE_GRID - d.start.y; }
      d.t.x = Math.max(0, Math.min(1, d.start.x + dx));
      d.t.y = Math.max(0.01, Math.min(0.98, d.start.y + dy));
      for (const tw of d.towers) tw.t.x = Math.max(0, Math.min(1, tw.start.x + dx));
      for (const { fx, start } of d.fixtures) { fx.stage.x = Math.max(0.01, Math.min(0.99, start.x + dx)); fx.stage.y = Math.max(0.02, Math.min(0.98, start.y + dy)); }
      d.moved = true;
      return;
    }
    if (!this.drag) return;
    const p = this.pos(e);
    const W = this.canvas.clientWidth || 1, H = this.canvas.clientHeight || 1;
    const d = this.drag;
    const lead = d.starts.find((s) => s.fx === d.fx).start;
    let nx = Math.max(0.01, Math.min(0.99, lead.x + p.x - d.px));
    let ny = Math.max(0.02, Math.min(0.98, lead.y + p.y - d.py));
    const snapGrid = this.snap !== e.shiftKey; // Shift flips snapping for this drag
    if (snapGrid) { nx = Math.round(nx * STAGE_GRID) / STAGE_GRID; ny = Math.round(ny * STAGE_GRID) / STAGE_GRID; }
    const lines = { x: [], y: [] };
    if (this.guides && !e.altKey) {
      const others = (this.fixtures || []).filter((f) => f.stage && !this.selected.has(f.id));
      let bx = null, by = null;
      for (const o of others) {
        const dx = Math.abs(o.stage.x - nx) * W, dy = Math.abs(o.stage.y - ny) * H;
        if (dx <= GUIDE_PX && (!bx || dx < bx.d)) bx = { v: o.stage.x, d: dx };
        if (dy <= GUIDE_PX && (!by || dy < by.d)) by = { v: o.stage.y, d: dy };
      }
      if (bx) { nx = bx.v; lines.x.push(bx.v); }
      if (by) { ny = by.v; lines.y.push(by.v); }
      // centre line of the stage
      if (!bx && Math.abs(nx - 0.5) * W <= GUIDE_PX) { nx = 0.5; lines.x.push(0.5); }
    }
    const dx = nx - lead.x, dy = ny - lead.y;
    for (const { fx, start } of d.starts) {
      fx.stage.x = Math.max(0.01, Math.min(0.99, start.x + dx));
      fx.stage.y = Math.max(0.02, Math.min(0.98, start.y + dy));
      // dropped below the floor line: it stands on the floor, and how far down sets how far downstage
      const fl = (this.stage && this.stage.floor) ?? 0.86;
      if (fx.stage.y > fl) { fx.stage.z = Math.min(1, (fx.stage.y - fl) / (1 - fl)); if (fx.stage.mount === 'hang') delete fx.stage.mount; }
    }
    this.snapToTrusses(d.starts.map((x) => x.fx));
    this.guideLines = lines.x.length || lines.y.length ? lines : null;
    d.moved = true;
  }

  // A light dragged onto a truss hangs on it (and moves with it); dragged away, it comes off.
  snapToTrusses(list) {
    const trusses = (this.stage && this.stage.trusses) || [];
    if (!trusses.length) return;
    const W = this.canvas.clientWidth, H = this.canvas.clientHeight;
    for (const fx of list) {
      const s = fx.stage, x = s.x * W, y = s.y * H;
      let hit = null, best = 12;
      for (const t of trusses) {
        const g = this.trussScreen(t);
        if (g.rx) { if (Math.abs(x - g.cx) <= g.rx) { const ty = g.cy + g.ry * Math.sqrt(Math.max(0, 1 - ((x - g.cx) / g.rx) ** 2)); if (Math.abs(y - ty) < best) { best = Math.abs(y - ty); hit = { t, y: ty }; } } continue; }
        if (t.type === 'tower') { if (Math.abs(x - g.a[0]) < 10 && y <= g.a[1] && y >= g.b[1]) hit = hit || { t, y, x: g.a[0] }; continue; }
        const [a, b] = g.a[0] <= g.b[0] ? [g.a, g.b] : [g.b, g.a];
        if (x < a[0] - 6 || x > b[0] + 6) continue;
        const ty = Math.abs(b[0] - a[0]) < 1 ? a[1] : a[1] + ((x - a[0]) / (b[0] - a[0])) * (b[1] - a[1]);
        if (Math.abs(y - (ty + 8)) < best) { best = Math.abs(y - (ty + 8)); hit = { t, y: ty + 8 }; }
      }
      if (hit) { s.truss = hit.t.id; s.y = hit.y / H; if (hit.x != null) s.x = hit.x / W; delete s.mount; }
      else if (s.truss) delete s.truss;
    }
  }

  up() {
    if (this.press) { const { fx, add } = this.press; this.press = null; this.onPick(fx, add); return; }
    if (this.labelDrag) {
      const d = this.labelDrag; this.labelDrag = null;
      if (d.moved && this.onLabelMove) this.onLabelMove({ label: d.l, start: d.start });
      return;
    }
    if (this.trussDrag) {
      const d = this.trussDrag; this.trussDrag = null;
      if (d.moved && this.onTrussMove) this.onTrussMove({ truss: d.t, start: d.start, fixtures: d.fixtures, towers: d.towers });
      return;
    }
    if (this.aimDrag) { const fx = this.aimDrag.fx; this.aimDrag = null; this.onAim(fx, null, 'end'); return; }
    if (this.drag && this.drag.moved) this.onMove && this.onMove(this.drag.starts);
    this.drag = null;
    this.guideLines = null;
  }

  draw(fixtures, frame, stage = DEFAULT_STAGE) {
    this.fixtures = fixtures;
    this.stage = stage;
    const c = this.canvas;
    const dpr = window.devicePixelRatio || 1;
    const W = c.clientWidth, H = c.clientHeight;
    if (!W || !H) return;
    if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
    const g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.globalCompositeOperation = 'source-over';
    const floorY = (stage.floor ?? 0.86) * H;
    // back wall + floor
    const wall = g.createLinearGradient(0, 0, 0, floorY);
    wall.addColorStop(0, stage.background || '#0b0d12');
    wall.addColorStop(1, shade(stage.background || '#0b0d12', 10));
    g.fillStyle = wall; g.fillRect(0, 0, W, floorY);
    g.fillStyle = shade(stage.background || '#0b0d12', 6); g.fillRect(0, floorY, W, H - floorY);
    g.strokeStyle = '#2a2f3a'; g.beginPath(); g.moveTo(0, floorY + 0.5); g.lineTo(W, floorY + 0.5); g.stroke();
    const haze = stage.haze ?? 0.5;
    const unit = Math.min(W, H);
    const realistic = stage.realistic !== false;
    const lights = [];
    this.markers = [];
    for (const fx of fixtures) {
      if (!fx.stage) continue;
      const L = fixtureLight(fx, frame);
      const mover = L.pan !== null || L.tilt !== null;
      if (L.intensity <= 0.01 && !mover) continue;
      const geo = { fx, L, ...beamGeometry(fx, L, W, H, floorY, stage) };
      geo.kind = lookKind(geo.shape, L);
      geo.face = faceOf(fx, L);
      if (geo.face && geo.kind !== 'pixel') geo.L = { ...L, intensity: L.intensity * faceShare(geo.face) };
      geo.t = performance.now() / 1000;
      if (mover) this.markers.push(geo);
      if (L.intensity > 0.01) lights.push(geo);
    }
    if (realistic) this.lightSet(g, lights, stage, W, H, floorY, unit);
    drawFront(g, stage, W, H, floorY, this.setLayers || (this.setLayers = []), realistic ? this._lm : null);
    this.drawStands(g, fixtures, stage, W, H, floorY);
    this.drawTrusses(g, stage);

    // beams, haze, glows (additive)
    g.globalCompositeOperation = 'lighter';
    for (const lt of lights) paintInAir(g, lt, { haze, realistic, unit, W, H });
    g.filter = 'none';

    // fixture bodies + labels
    g.globalCompositeOperation = 'source-over';
    g.font = '10px Figtree, system-ui, sans-serif';
    g.textAlign = 'center';
    const names = [];
    for (const fx of fixtures.filter((f) => f.stage).sort((a, b) => nearness(a) - nearness(b))) { // the nearest on top
      const L = fixtureLight(fx, frame);
      const s = fx.stage;
      const x = s.x * W, y = s.y * H;
      const lit = `rgb(${(L.rgb[0] * L.intensity + 25 * (1 - L.intensity)) | 0},${(L.rgb[1] * L.intensity + 25 * (1 - L.intensity)) | 0},${(L.rgb[2] * L.intensity + 28 * (1 - L.intensity)) | 0})`;
      const isSel = fx.id === this.selectedId || this.selected.has(fx.id);
      const edge = fx.id === this.selectedId ? '#ffffff' : isSel ? '#d4a800' : '#6a717e';
      const top = drawFixtureIcon(g, drawnShape(fx), x, y, lit, edge, isSel ? 2 : 1, mountOf(s, stage) === 'floor', L, faceOf(fx, L));
      g.lineWidth = 1;
      if (stage.showLabels !== false) {
        names.push({ text: fx.name, x, y: top - 4, w: g.measureText(fx.name).width });
      }
    }
    g.fillStyle = '#9aa3b2';
    g.strokeStyle = 'rgba(12,12,10,0.8)'; g.lineWidth = 3; g.lineJoin = 'round'; // so a truss behind a name doesn't cross it out
    for (const n of stackNames(names.reverse())) { g.strokeText(n.text, n.x, n.y); g.fillText(n.text, n.x, n.y); }
    g.lineWidth = 1; g.lineJoin = 'miter';
    this.drawLabels(g, stage, W, H);
    this.drawAimMarkers(g);
    g.textAlign = 'left';
    // snap grid + lining-up guides (editor only)
    if (this.editable && this.snap) {
      g.strokeStyle = 'rgba(255,255,255,0.05)';
      g.beginPath();
      for (let i = 1; i < STAGE_GRID; i++) {
        const x = Math.round((i / STAGE_GRID) * W) + 0.5, y = Math.round((i / STAGE_GRID) * H) + 0.5;
        g.moveTo(x, 0); g.lineTo(x, H); g.moveTo(0, y); g.lineTo(W, y);
      }
      g.stroke();
    }
    if (this.guideLines) {
      g.strokeStyle = '#7fae1e'; g.setLineDash([5, 4]); g.lineWidth = 1.5;
      g.beginPath();
      for (const v of this.guideLines.x) { const x = Math.round(v * W) + 0.5; g.moveTo(x, 0); g.lineTo(x, H); }
      for (const v of this.guideLines.y) { const y = Math.round(v * H) + 0.5; g.moveTo(0, y); g.lineTo(W, y); }
      g.stroke(); g.setLineDash([]); g.lineWidth = 1;
    }
    if (!fixtures.length) {
      g.fillStyle = '#666'; g.font = '13px Figtree, system-ui, sans-serif';
      g.fillText('Patch fixtures to see them on the stage', 16, 24);
    }
  }
}

// Where a fixture's beam goes, in canvas pixels. The 2D view is a front view: the back
// wall above the floor line, and the floor (upstage at the line, downstage at the bottom) below it.
function beamGeometry(fx, L, W, H, floorY, stage) {
  const s = fx.stage, S = stageSize(stage);
  const x = s.x * W, y = s.y * H;
  const pos = fixturePos(fx, stage);
  const mover = L.pan !== null || L.tilt !== null;
  const dir = beamDir(fx, stage, mover ? { pan: L.pan, tilt: L.tilt } : null);
  const hit = beamHit(pos, dir, stage);
  const E = hit.point;
  let ex = (E[0] / S.w + 0.5) * W, ey;
  if (hit.surface === 'floor' || hit.surface === 'audience') ey = floorY + Math.max(0, Math.min(1.08, E[2] / S.d)) * (H - floorY);
  else if (hit.surface === 'wall') ey = floorY * (1 - E[1] / S.h);
  else { ex = x + ((E[0] - pos[0]) / S.w) * W; ey = y - ((E[1] - pos[1]) / S.h) * floorY + ((E[2] - pos[2]) / S.d) * (H - floorY); }
  let dx = ex - x, dy = ey - y;
  let len = Math.hypot(dx, dy);
  if (len < 20) { // pointing (almost) straight at or away from the audience
    const ux = len > 0.5 ? dx / len : 0, uy = len > 0.5 ? dy / len : 1;
    len = 20; dx = ux * len; dy = uy * len;
    if (hit.surface === 'air') { ex = x + dx; ey = y + dy; }
  }
  const ux = dx / len, uy = dy / len;
  const spread = beamHalfAngle(fx);
  return { x, y, ex, ey, len, spread, half: len * Math.tan(spread), nx: uy, ny: -ux, shape: drawnShape(fx), surface: hit.surface, dir, hit };
}

// Text labels placed on the stage ("DJ", "Stage left", "Choir"…). Size is a share of the view's
// height so they scale with the window.
StageView.prototype.drawLabels = function drawLabels(g, stage, W, H) {
  this.labelBoxes = [];
  const list = stage.labels || [];
  if (!list.length) return;
  g.save();
  g.globalCompositeOperation = 'source-over';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const l of list) {
    const text = String(l.text || '').trim(); if (!text) continue;
    const px = Math.max(8, Math.round((l.size || 0.045) * H));
    g.font = `${l.bold === false ? 500 : 700} ${px}px Figtree, system-ui, sans-serif`;
    const x = l.x * W, y = l.y * H;
    const w = g.measureText(text).width;
    g.shadowColor = 'rgba(0,0,0,0.75)'; g.shadowBlur = Math.max(2, px * 0.15);
    g.fillStyle = l.color || '#f2f2ee';
    g.fillText(text, x, y);
    g.shadowBlur = 0;
    const box = { id: l.id, x0: x - w / 2, y0: y - px * 0.6, x1: x + w / 2, y1: y + px * 0.6 };
    this.labelBoxes.push(box);
    if (this.editable && this.labelSel === l.id) {
      g.strokeStyle = '#d4a800'; g.setLineDash([4, 3]); g.lineWidth = 1.5;
      g.strokeRect(box.x0 - 5, box.y0 - 3, box.x1 - box.x0 + 10, box.y1 - box.y0 + 6);
      g.setLineDash([]);
    }
  }
  g.restore();
};

// Moving heads: a target ring where each one is pointing (even when it's dark) and a
// short line showing which way the head faces. Drag either to aim it (in the previews).
StageView.prototype.drawAimMarkers = function drawAimMarkers(g) {
  g.save();
  for (const m of this.markers) {
    const { fx, L, x, y, ex, ey, surface } = m;
    const on = L.intensity > 0.01;
    const col = on ? `rgb(${L.rgb[0] | 0},${L.rgb[1] | 0},${L.rgb[2] | 0})` : 'rgba(210,215,225,0.75)';
    const active = this.readout === fx.id || fx.id === this.selectedId || this.selected.has(fx.id);
    if (!on) { // where it would land if it were on
      g.strokeStyle = 'rgba(210,215,225,0.28)'; g.setLineDash([3, 4]); g.lineWidth = 1;
      g.beginPath(); g.moveTo(x, y); g.lineTo(ex, ey); g.stroke(); g.setLineDash([]);
    }
    // head direction
    const ux = (ex - x) / (Math.hypot(ex - x, ey - y) || 1), uy = (ey - y) / (Math.hypot(ex - x, ey - y) || 1);
    g.strokeStyle = '#ffffff'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + ux * 15, y + uy * 15); g.stroke();
    // target ring + crosshair
    if (surface !== 'air') {
      const r = active ? 9 : 7;
      const sy = surface === 'wall' ? 1 : 0.45;
      g.strokeStyle = active ? '#d4a800' : col; g.lineWidth = active ? 2 : 1.5;
      g.beginPath(); g.ellipse(ex, ey, r, r * sy, 0, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.moveTo(ex - r - 4, ey); g.lineTo(ex + r + 4, ey); g.moveTo(ex, ey - r * sy - 4); g.lineTo(ex, ey + r * sy + 4); g.stroke();
    } else {
      g.fillStyle = active ? '#d4a800' : col;
      g.beginPath(); g.arc(ex, ey, 3, 0, Math.PI * 2); g.fill();
    }
    if (active || this.aimDrag) {
      const d = panTiltDegrees(fx, L);
      const txt = `${fx.name}: pan ${d.pan ?? '–'}°, tilt ${d.tilt ?? '–'}°`;
      g.font = '11px Figtree, system-ui, sans-serif'; g.textAlign = 'center';
      const tw = g.measureText(txt).width + 10;
      const W = this.canvas.clientWidth;
      const tx = Math.max(tw / 2 + 2, Math.min(W - tw / 2 - 2, ex)), ty = Math.max(14, ey - 16);
      g.fillStyle = 'rgba(0,0,0,0.7)'; g.fillRect(tx - tw / 2, ty - 11, tw, 15);
      g.fillStyle = '#f2f2ee'; g.fillText(txt, tx, ty);
    }
  }
  g.restore();
};

StageView.prototype.lightSet = function lightSet(g, lights, stage, W, H, floorY, unit) {
  // 1. Light map (half resolution). Each type paints its own light on the set: see paintOnSet.
  const q = 0.5;
  const lw = Math.max(8, Math.round(W * q)), lh = Math.max(8, Math.round(H * q));
  const lm = this._lm || (this._lm = mkCanvas());
  if (lm.width !== lw || lm.height !== lh) { lm.width = lw; lm.height = lh; }
  const m = lm.getContext('2d');
  m.setTransform(1, 0, 0, 1, 0, 0);
  m.globalCompositeOperation = 'source-over';
  const amb = Math.round(Math.max(0, Math.min(1, stage.ambient ?? 0.05)) * 255);
  m.fillStyle = `rgb(${amb},${amb},${amb})`; m.fillRect(0, 0, lw, lh);
  m.setTransform(q, 0, 0, q, 0, 0);
  m.globalCompositeOperation = 'lighter';
  for (const lt of lights) paintOnSet(m, lt, unit, q, floorY);
  m.filter = 'none';
  // 2. The set as it looks under white light (cached until size / colours / image change).
  const img = backdropImage(stage.backdrop);
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const key = `${W}x${H}@${dpr}|${floorY}|${stage.wall}|${stage.floorTone}|${img ? stage.backdrop.length : 0}`;
  const al = this._al || (this._al = mkCanvas());
  if (this._alKey !== key) {
    al.width = Math.round(W * dpr); al.height = Math.round(H * dpr);
    const a = al.getContext('2d');
    a.setTransform(dpr, 0, 0, dpr, 0, 0);
    const wallTone = stage.wall || '#8c877c', floorTone = stage.floorTone || '#6a655c';
    if (img) {
      // cover-fit the image over the backdrop area
      const sc = Math.max(W / img.naturalWidth, floorY / img.naturalHeight);
      const iw = img.naturalWidth * sc, ih = img.naturalHeight * sc;
      a.drawImage(img, (W - iw) / 2, (floorY - ih) / 2, iw, ih);
    } else {
      const wg = a.createLinearGradient(0, 0, 0, floorY);
      wg.addColorStop(0, shade(wallTone, -30)); wg.addColorStop(1, wallTone);
      a.fillStyle = wg; a.fillRect(0, 0, W, floorY);
    }
    const fg = a.createLinearGradient(0, floorY, 0, H);
    fg.addColorStop(0, floorTone); fg.addColorStop(1, shade(floorTone, -25));
    a.fillStyle = fg; a.fillRect(0, floorY, W, H - floorY);
    this._alKey = key;
  }
  // 3. lit set = set colour x light, added over the dark unlit stage
  const lit = this._lit || (this._lit = mkCanvas());
  if (lit.width !== al.width || lit.height !== al.height) { lit.width = al.width; lit.height = al.height; }
  const l = lit.getContext('2d');
  l.globalCompositeOperation = 'source-over';
  l.drawImage(al, 0, 0);
  l.globalCompositeOperation = 'multiply';
  l.imageSmoothingEnabled = true; l.imageSmoothingQuality = 'high';
  l.drawImage(lm, 0, 0, lit.width, lit.height);
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.drawImage(lit, 0, 0, W, H);
  g.restore();
};

// ---- How each type of light looks --------------------------------------------------------
const rgba = (rgb, a) => `rgba(${rgb[0] | 0},${rgb[1] | 0},${rgb[2] | 0},${Math.max(0, Math.min(1, a))})`;
function fillCone(c, x, y, ex, ey, nx, ny, w0, w1, stops, rgb) {
  const gr = c.createLinearGradient(x, y, ex, ey);
  for (const [t, a] of stops) gr.addColorStop(t, rgba(rgb, a));
  c.fillStyle = gr;
  c.beginPath();
  c.moveTo(x - nx * w0, y - ny * w0); c.lineTo(x + nx * w0, y + ny * w0);
  c.lineTo(ex + nx * w1, ey + ny * w1); c.lineTo(ex - nx * w1, ey - ny * w1);
  c.closePath(); c.fill();
}
function radial(c, x, y, r, stops, rgb, sy = 1) {
  if (!(r > 0)) return;
  c.save(); c.translate(x, y); c.scale(1, sy);
  const gr = c.createRadialGradient(0, 0, 0, 0, 0, r);
  for (const [t, a] of stops) gr.addColorStop(t, rgba(rgb, a));
  c.fillStyle = gr; c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.fill(); c.restore();
}
function edgeLines(c, lt, w0, a0, a1) {
  const { x, y, ex, ey, half, nx, ny, L } = lt;
  const gr = c.createLinearGradient(x, y, ex, ey);
  gr.addColorStop(0, rgba(L.rgb, a0)); gr.addColorStop(1, rgba(L.rgb, a1));
  c.strokeStyle = gr; c.lineWidth = 1.1;
  c.beginPath();
  c.moveTo(x - nx * w0, y - ny * w0); c.lineTo(ex - nx * half, ey - ny * half);
  c.moveTo(x + nx * w0, y + ny * w0); c.lineTo(ex + nx * half, ey + ny * half);
  c.stroke(); c.lineWidth = 1;
}
// Rays of a laser or a derby / moonflower: where each one lands, fanned around the aim.
function rays(lt, n) {
  const { x, y, len, nx, ny, spread, kind, t, fx } = lt;
  const ux = -ny, uy = nx;
  return rayAngles(kind, n, Math.min(1.2, spread), t, (fx.address || 0) * 0.37).map((a, i) => {
    const c = Math.cos(a), s = Math.sin(a);
    const d = len / Math.max(0.35, c);
    return [x + (ux * c - uy * s) * d, y + (ux * s + uy * c) * d, i];
  });
}
const rayColour = (lt, i) => (lt.L.plain ? (lt.kind === 'laser' ? LASER_COLOURS : DERBY_COLOURS)[i % (lt.kind === 'laser' ? LASER_COLOURS.length : DERBY_COLOURS.length)] : lt.L.rgb);
// How long the longest side of a laid-out light's face is in the 2D view, in px.
const faceSize = (g) => Math.max(22, Math.min(42, g.size * 7));
const MAX_FACE_BEAMS = 12;
// Pixel bars: each cell's colour and brightness, spread across the bar (or over the face, up and down too).
function pixelCells(lt) {
  const { L } = lt;
  if (lt.face) { const px = faceSize(lt.face.g); return facePatches(lt.face, MAX_FACE_BEAMS).map((c) => ({ ...c, o: c.x * px, v: c.y * px })); }
  const n = L.cells ? L.cells.length : 8;
  const list = L.cells ? sectionLights(L) : Array.from({ length: n }, () => ({ rgb: L.rgb, I: L.intensity }));
  return list.map((c, i) => ({ ...c, v: 0, o: n > 1 ? ((i / (n - 1)) * 2 - 1) * 21 : 0 }));
}
const goboCopies = (L) => (L.prism ? [[-0.55, 0.25], [0.55, 0.25], [0, -0.5]] : [[0, 0]]);

// The light a fixture throws onto the set (backdrop + floor), painted into the light map.
function paintOnSet(m, lt, unit, q, floorY) {
  const { L, x, y, ex, ey, half, nx, ny, len, surface, kind, t } = lt;
  const I = L.intensity, rgb = L.rgb;
  const B = (k) => `blur(${Math.max(0.5, unit * q * k)}px)`;
  const sy = surface === 'wall' ? 1 : kind === 'gobo' ? 0.42 : 0.3;
  const onSurf = surface !== 'air';
  switch (kind) {
    case 'wash': { // soft and washed out: no edges at all, blooming onto the set
      m.filter = B(0.045);
      fillCone(m, x, y, ex, ey, nx, ny, Math.max(6, half * 0.12), half * 1.3, [[0, 0.9 * I], [0.45, 0.5 * I], [1, 0.18 * I]], rgb);
      m.filter = B(0.03);
      radial(m, (x + ex) / 2, (y + ey) / 2, Math.max(half * 1.9, len * 0.62), [[0, 0.3 * I], [1, 0]], rgb);
      radial(m, x, y, unit * 0.2, [[0, 0.6 * I], [1, 0]], rgb);
      if (onSurf) radial(m, ex, ey, Math.max(16, half * 1.7), [[0, 0.85 * I], [0.5, 0.4 * I], [1, 0]], rgb, sy);
      break;
    }
    case 'flood': { // blinders and strobes: a big flat flood of light
      m.filter = B(0.045);
      radial(m, x, y, unit * 0.55, [[0, 1.0 * I], [0.4, 0.45 * I], [1, 0]], rgb);
      fillCone(m, x, y, ex, ey, nx, ny, 10, half * 1.2, [[0, 0.7 * I], [1, 0.2 * I]], rgb);
      if (onSurf) radial(m, ex, ey, Math.max(30, half * 1.6), [[0, 0.8 * I], [1, 0]], rgb, sy);
      break;
    }
    case 'spot': case 'gobo': { // defined cone and a hard-edged pool (or the gobo's pattern)
      m.filter = B(0.003);
      fillCone(m, x, y, ex, ey, nx, ny, 3, half, kind === 'gobo' ? [[0, 0.3 * I], [1, 0.12 * I]] : [[0, 0.6 * I], [1, 0.38 * I]], rgb);
      if (onSurf) {
        const r = Math.max(kind === 'gobo' ? 16 : 10, half * (kind === 'gobo' ? 1.2 : 1));
        if (kind === 'gobo') {
          const cp = goboCopies(L);
          for (const [ox, oy] of cp) drawGobo(m, L.gobo || 1, ex + ox * r * 1.5, ey + oy * r * 1.5 * sy, r, sy, t * (L.goboSpin || 0), rgba(rgb, (1.2 * I) / Math.sqrt(cp.length)));
        } else radial(m, ex, ey, r, [[0, 1.15 * I], [0.82, 1.0 * I], [1, 0]], rgb, sy);
      }
      m.filter = B(0.025);
      radial(m, x, y, unit * 0.07, [[0, 0.3 * I], [1, 0]], rgb);
      break;
    }
    case 'beam': { // a tight, intense shaft with a small hot spot where it lands
      m.filter = B(0.002);
      fillCone(m, x, y, ex, ey, nx, ny, 2, Math.max(2, half), [[0, 1.0 * I], [1, 0.65 * I]], rgb);
      if (onSurf) radial(m, ex, ey, Math.max(5, half * 1.3), [[0, 1.4 * I], [0.7, 1.1 * I], [1, 0]], rgb, sy);
      m.filter = B(0.02);
      radial(m, x, y, unit * 0.05, [[0, 0.35 * I], [1, 0]], rgb);
      break;
    }
    case 'pixel': { // one narrow beam per cell, each its own colour
      m.filter = B(0.012);
      for (const c of pixelCells(lt)) {
        if (c.I <= 0.01) continue;
        fillCone(m, x + c.o, y + c.v, ex + c.o, ey, nx, ny, 2, half * 0.55, [[0, 0.45 * c.I], [1, 0.12 * c.I]], c.rgb);
        if (onSurf) radial(m, ex + c.o, ey, Math.max(8, half * 0.7), [[0, 0.45 * c.I], [1, 0]], c.rgb, sy);
      }
      break;
    }
    case 'laser': { // pin-sharp dots where the lines land
      if (!onSurf) break;
      m.filter = B(0.0015);
      for (const [px, py, i] of rays(lt, 9)) radial(m, px, py, Math.max(2.5, unit * 0.006), [[0, 1.6 * I], [1, 0]], rayColour(lt, i));
      break;
    }
    case 'flower': { // lots of small coloured spots, moving
      if (!onSurf) break;
      m.filter = B(0.006);
      for (const [px, py, i] of rays(lt, 14)) radial(m, px, py, Math.max(6, unit * 0.02), [[0, 1.1 * I], [0.6, 0.6 * I], [1, 0]], rayColour(lt, i), sy);
      break;
    }
    default: break; // hazers and fans don't light the set
  }
  // light hitting the floor bounces a little up the bottom of the backdrop
  if ((surface === 'floor' || surface === 'audience') && /^(wash|flood|spot|gobo|beam)$/.test(kind)) {
    m.filter = B(0.03);
    const br = Math.max(14, half * 1.35) * 1.7;
    radial(m, ex, floorY, br, [[0, 0.35 * I], [1, 0]], rgb);
  }
  m.filter = 'none';
}

// What you see in the air: haze shafts, laser lines, derby rays, fog, the glow at the lens.
function paintInAir(g, lt, { haze, realistic, unit, W, H }) {
  const { L, x, y, ex, ey, half, nx, ny, surface, kind, shape, t } = lt;
  const I = L.intensity, rgb = L.rgb;
  const sy = surface === 'wall' ? 1 : kind === 'gobo' ? 0.42 : 0.3;
  const onSurf = surface !== 'air';
  const glow = (r, a) => radial(g, x, y, r, [[0, a], [1, 0]], rgb);
  switch (kind) {
    case 'wash': {
      if (haze > 0) {
        g.filter = `blur(${Math.max(2, unit * 0.025)}px)`;
        fillCone(g, x, y, ex, ey, nx, ny, Math.max(6, half * 0.12), half * 1.2, [[0, 0.5 * I * haze], [0.5, 0.2 * I * haze], [1, 0.03 * I * haze]], rgb);
        g.filter = 'none';
      }
      if (!realistic && onSurf) radial(g, ex, ey, Math.max(16, half * 1.6), [[0, 0.6 * I], [1, 0]], rgb, sy);
      glow(unit * 0.08, 0.9 * I);
      break;
    }
    case 'flood': {
      const col = shape === 'strobe' && L.plain ? [235, 240, 255] : rgb;
      if (haze > 0) {
        g.filter = `blur(${Math.max(2, unit * 0.03)}px)`;
        fillCone(g, x, y, ex, ey, nx, ny, 10, half * 1.2, [[0, 0.45 * I * haze], [1, 0.03 * I * haze]], col);
        g.filter = 'none';
      }
      if (!realistic && onSurf) radial(g, ex, ey, Math.max(30, half * 1.6), [[0, 0.6 * I], [1, 0]], col, sy);
      radial(g, x, y, unit * 0.13, [[0, 1.0 * I], [0.3, 0.55 * I], [1, 0]], col);
      if (shape === 'strobe' && I > 0.01) { g.fillStyle = rgba(col, 0.06 * I); g.fillRect(0, 0, W, H); } // the flash lights the room
      break;
    }
    case 'spot': case 'gobo': {
      if (haze > 0) {
        fillCone(g, x, y, ex, ey, nx, ny, 3, half, [[0, 0.4 * I * haze], [1, 0.06 * I * haze]], rgb);
        edgeLines(g, lt, 3, 0.3 * I * haze, 0.06 * I * haze);
      }
      const r = Math.max(kind === 'gobo' ? 16 : 10, half * (kind === 'gobo' ? 1.2 : 1));
      if (kind === 'gobo') {
        const cp = goboCopies(L);
        for (const [ox, oy] of cp) {
          const cx = ex + ox * r * 1.5, cy = ey + oy * r * 1.5 * sy;
          const holes = drawGobo(g, L.gobo || 1, cx, cy, r, sy, t * (L.goboSpin || 0), rgba(rgb, realistic || !onSurf ? 0 : 0.8 * I));
          if (haze > 0) for (const [hx, hy] of holes) fillCone(g, x, y, hx, hy, nx, ny, 0.8, Math.max(1.5, r * 0.1), [[0, 0.25 * I * haze], [1, 0.08 * I * haze]], rgb);
        }
      } else if (!realistic && onSurf) radial(g, ex, ey, r, [[0, 0.8 * I], [0.82, 0.7 * I], [1, 0]], rgb, sy);
      glow(unit * 0.045, 0.9 * I);
      break;
    }
    case 'beam': {
      const a = I * (0.35 + 0.65 * haze);
      fillCone(g, x, y, ex, ey, nx, ny, 2, Math.max(2, half), [[0, 0.9 * a], [1, 0.3 * a]], rgb);
      edgeLines(g, lt, 2, 0.6 * a, 0.15 * a);
      const core = g.createLinearGradient(x, y, ex, ey);
      core.addColorStop(0, rgba(rgb, a)); core.addColorStop(1, rgba(rgb, 0.3 * a));
      g.strokeStyle = core; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x, y); g.lineTo(ex, ey); g.stroke(); g.lineWidth = 1;
      if (!realistic && onSurf) radial(g, ex, ey, Math.max(5, half * 1.3), [[0, 1.0 * I], [1, 0]], rgb, sy);
      radial(g, x, y, unit * 0.05, [[0, 1.0 * I], [0.25, 0.7 * I], [1, 0]], rgb);
      break;
    }
    case 'pixel': {
      for (const c of pixelCells(lt)) {
        if (c.I <= 0.01) continue;
        if (haze > 0) fillCone(g, x + c.o, y + c.v, ex + c.o, ey, nx, ny, 1.5, half * 0.55, [[0, 0.3 * c.I * haze], [1, 0.03 * c.I * haze]], c.rgb);
        if (!realistic && onSurf) radial(g, ex + c.o, ey, Math.max(8, half * 0.7), [[0, 0.5 * c.I], [1, 0]], c.rgb, sy);
        radial(g, x + c.o, y + c.v, 9, [[0, 0.9 * c.I], [1, 0]], c.rgb);
      }
      break;
    }
    case 'laser': {
      const a = I * (0.4 + 0.6 * haze);
      for (const [px, py, i] of rays(lt, 9)) {
        const col = rayColour(lt, i);
        g.strokeStyle = rgba(col, 0.2 * a); g.lineWidth = 3; g.beginPath(); g.moveTo(x, y); g.lineTo(px, py); g.stroke();
        g.strokeStyle = rgba(col, 0.95 * a); g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(px, py); g.stroke();
        if (!realistic && onSurf) radial(g, px, py, 4, [[0, I], [1, 0]], col);
      }
      radial(g, x, y, 8, [[0, I], [1, 0]], rayColour(lt, 0));
      break;
    }
    case 'flower': {
      const a = I * (0.25 + 0.6 * haze);
      const w1 = Math.max(3, unit * 0.008);
      for (const [px, py, i] of rays(lt, 14)) {
        const col = rayColour(lt, i);
        const ux = px - x, uy = py - y, d = Math.hypot(ux, uy) || 1;
        fillCone(g, x, y, px, py, uy / d, -ux / d, 1.5, w1, [[0, 0.8 * a], [1, 0.15 * a]], col);
        if (!realistic && onSurf) radial(g, px, py, w1 * 1.5, [[0, 0.9 * I], [1, 0]], col, sy);
      }
      glow(unit * 0.05, 0.8 * I);
      break;
    }
    case 'haze': { // puffs of haze drifting out of the nozzle
      if (I <= 0.01) break;
      const ux = -ny, uy = nx;
      for (let k = 0; k < 6; k++) {
        const p = (t * 0.22 + k / 6) % 1;
        const d = unit * (0.04 + p * 0.34);
        const wob = Math.sin(t * 0.7 + k * 1.9) * unit * 0.04 * p;
        const cx = x + ux * d + nx * wob, cy = y + uy * d + ny * wob;
        radial(g, cx, cy, unit * (0.04 + 0.18 * p), [[0, 0.22 * I * Math.min(1, p * 5) * (1 - p)], [1, 0]], [215, 218, 226]);
      }
      break;
    }
    default: break;
  }
}

// How near the audience a light is, for lights that line up seen from the front.
const nearness = (fx) => Number(fx.stage.z) || 0;

// Names that would print over each other, as on two trusses at one height, go in a pile instead.
// Each { x (its middle), y (its baseline), w } keeps its place if it can, the first ones first, or moves up a line at a time.
const NAME_LINE = 12;
export function stackNames(names) {
  if (names.length > 400) return names; // too many to read anyway
  const put = [];
  for (const n of names) {
    const hit = (y) => put.some((o) => Math.abs(o.y - y) < NAME_LINE - 1 && Math.abs(o.x - n.x) < (o.w + n.w) / 2 + 2);
    let y = n.y;
    for (let i = 0; i < 8 && hit(y) && y - NAME_LINE > 8; i++) y -= NAME_LINE;
    put.push({ ...n, y });
  }
  return put;
}

function shade(hex, amt) {
  const n = parseInt((hex || '#000000').slice(1), 16);
  const f = (v) => Math.max(0, Math.min(255, v + amt));
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

function segDist(x, y, a, b) {
  const vx = b[0] - a[0], vy = b[1] - a[1];
  const l2 = vx * vx + vy * vy || 1;
  const t = Math.max(0, Math.min(1, ((x - a[0]) * vx + (y - a[1]) * vy) / l2));
  return Math.hypot(x - (a[0] + t * vx), y - (a[1] + t * vy));
}

// A lattice between two points: two chords and zig-zag bracing (pipes are a single line).
function lattice(g, a, b, th, type, col) {
  const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
  const ux = dx / len, uy = dy / len, nx = -uy * th / 2, ny = ux * th / 2;
  g.strokeStyle = col;
  if (type === 'pipe') { g.lineWidth = 2.5; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); return; }
  g.lineWidth = 1.4;
  g.beginPath();
  g.moveTo(a[0] + nx, a[1] + ny); g.lineTo(b[0] + nx, b[1] + ny);
  g.moveTo(a[0] - nx, a[1] - ny); g.lineTo(b[0] - nx, b[1] - ny);
  if (type === 'tri') { g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); }
  g.stroke();
  g.lineWidth = 0.8;
  g.beginPath();
  const step = Math.max(5, th);
  for (let d = 0, k = 0; d < len; d += step, k++) {
    const s0 = k % 2 ? 1 : -1;
    const p0 = [a[0] + ux * d + nx * s0, a[1] + uy * d + ny * s0];
    const d1 = Math.min(len, d + step);
    const p1 = [a[0] + ux * d1 - nx * s0, a[1] + uy * d1 - ny * s0];
    g.moveTo(p0[0], p0[1]); g.lineTo(p1[0], p1[1]);
  }
  g.stroke();
}

// The stands of lights that stand on one (StageM's "Stand" mount).
StageView.prototype.drawStands = function drawStands(g, fixtures, stage, W, H, floorY) {
  g.save(); g.strokeStyle = '#6d7583'; g.lineWidth = 2;
  for (const fx of fixtures) {
    if (!fx.stage || !fx.stage.stand) continue;
    const S = stageSize(stage), p = fixturePos(fx, stage), x = fx.stage.x * W, y = fx.stage.y * H, foot = Math.min(H - 2, y + (p[1] / S.h) * floorY), r = (0.4 / S.w) * W;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x, foot); g.moveTo(x - r, foot); g.lineTo(x, foot - r); g.lineTo(x + r, foot); g.stroke();
  }
  g.restore();
};

StageView.prototype.drawTrusses = function drawTrusses(g, stage) {
  const list = stage.trusses || [];
  if (!list.length) return;
  g.save();
  g.globalCompositeOperation = 'source-over';
  for (const t of list) {
    const sel = this.editable && this.trussSel === t.id;
    const col = sel ? '#d4a800' : '#8f949c';
    const geo = this.trussScreen(t);
    const th = t.type === 'pipe' ? 2 : 7;
    if (geo.rx) {
      g.strokeStyle = col; g.lineWidth = 1.4;
      for (const k of [-th / 2, th / 2]) { g.beginPath(); g.ellipse(geo.cx, geo.cy + k, geo.rx, geo.ry, 0, 0, Math.PI * 2); g.stroke(); }
      g.lineWidth = 0.8; g.beginPath();
      for (let i = 0; i < 48; i++) {
        const a0 = (i / 48) * Math.PI * 2, a1 = ((i + 1) / 48) * Math.PI * 2, s0 = i % 2 ? 1 : -1;
        g.moveTo(geo.cx + Math.cos(a0) * geo.rx, geo.cy + Math.sin(a0) * geo.ry + (s0 * th) / 2);
        g.lineTo(geo.cx + Math.cos(a1) * geo.rx, geo.cy + Math.sin(a1) * geo.ry - (s0 * th) / 2);
      }
      g.stroke();
    } else {
      lattice(g, geo.a, geo.b, th, t.type === 'tower' ? 'box' : t.type, col);
      if (t.type === 'tower') { g.fillStyle = col; g.fillRect(geo.a[0] - 8, geo.a[1] - 2, 16, 3); }
    }
  }
  g.restore();
};

// Fixture icons in the 2D view, one look per type. Returns the top of the icon (for the label).
function drawFixtureIcon(g, shape, x, y, lit, edge, lw, floor, L, face) {
  const body = '#2b2f38';
  g.lineWidth = lw; g.strokeStyle = edge; g.fillStyle = body;
  const up = floor ? -1 : 1; // which way the lens faces (down when hung)
  const rr = (x0, y0, w, h, r) => { g.beginPath(); g.roundRect ? g.roundRect(x0, y0, w, h, r) : g.rect(x0, y0, w, h); };
  const dot = (dx, dy, r, fill) => { g.fillStyle = fill; g.beginPath(); g.arc(x + dx, y + dy, r, 0, Math.PI * 2); g.fill(); };
  // a face with a beam layout: every section's own colour where it sits
  const drawFace = (cx, cy, px) => {
    const at = face.g, d = at.dot * px, r = Math.max(0.7, d * 0.42);
    for (const p of at.dots) {
      const s = face.lights[p.sec];
      g.fillStyle = `rgb(${(s.rgb[0] * s.I * 0.9 + 25) | 0},${(s.rgb[1] * s.I * 0.9 + 25) | 0},${(s.rgb[2] * s.I * 0.9 + 28) | 0})`;
      if (at.round && d > 2.5) { g.beginPath(); g.arc(cx + p.x * px, cy + p.y * px, r, 0, Math.PI * 2); g.fill(); } else g.fillRect(cx + p.x * px - r, cy + p.y * px - r, r * 2, r * 2);
    }
  };
  if (face && (shape === 'bar' || shape === 'pixel' || shape === 'blinder' || shape === 'strobe')) {
    const px = faceSize(face.g), w = face.g.w * px + 6, h = face.g.h * px + 6;
    if (face.g.round) { g.beginPath(); g.arc(x, y, w / 2, 0, Math.PI * 2); } else rr(x - w / 2, y - h / 2, w, h, 2);
    g.fill(); g.stroke();
    drawFace(x, y, px);
    return y - h / 2 - 1;
  }
  if (shape === 'bar' || shape === 'pixel') {
    rr(x - 24, y - 5, 48, 10, 2); g.fill(); g.stroke();
    const n = shape === 'pixel' ? 8 : 6, cw = 42 / n;
    const cells = shape === 'pixel' && L && L.cells && n % L.cells.length === 0 ? L.cells : null;
    for (let i = 0; i < n; i++) {
      const c = cells && cells[Math.floor((i * cells.length) / n)];
      g.fillStyle = c ? `rgb(${(c[0] * 0.9 + 25) | 0},${(c[1] * 0.9 + 25) | 0},${(c[2] * 0.9 + 28) | 0})` : lit;
      g.fillRect(x - 21 + i * cw, y - 2.5, cw - (shape === 'pixel' ? 1.2 : 2), 5);
    }
    return y - 6;
  }
  if (shape === 'blinder') {
    rr(x - 11, y - 11, 22, 22, 3); g.fill(); g.stroke();
    for (const [dx, dy] of [[-5, -5], [5, -5], [-5, 5], [5, 5]]) dot(dx, dy, 3.6, lit);
    return y - 12;
  }
  if (shape === 'strobe') {
    rr(x - 16, y - 7, 32, 14, 2); g.fill(); g.stroke();
    g.fillStyle = lit; g.fillRect(x - 13, y - 2, 26, 4);
    return y - 8;
  }
  if (shape === 'laser') {
    rr(x - 10, y - 6, 20, 12, 2); g.fill(); g.stroke();
    dot(0, up * 6, 2.2, lit);
    return y - 7;
  }
  if (shape === 'hazer') {
    rr(x - 13, y - 7, 26, 14, 3); g.fill(); g.stroke();
    g.fillStyle = body; rr(x + 13, y - 2.5, 5, 5, 1); g.fill(); g.stroke();
    return y - 8;
  }
  if (shape === 'fan') {
    g.beginPath(); g.arc(x, y, 9, 0, Math.PI * 2); g.fill(); g.stroke();
    g.fillStyle = '#6a717e';
    for (let i = 0; i < 3; i++) { const a0 = (i / 3) * Math.PI * 2; g.beginPath(); g.moveTo(x, y); g.arc(x, y, 7, a0, a0 + 0.8); g.closePath(); g.fill(); }
    return y - 10;
  }
  if (shape === 'flower') {
    g.beginPath(); g.arc(x, y, 9, up > 0 ? 0 : Math.PI, up > 0 ? Math.PI : Math.PI * 2); g.closePath(); g.fill(); g.stroke();
    const on = L && L.intensity > 0.01;
    [[-4.5, 2.5], [0, 5], [4.5, 2.5], [0, 1.5]].forEach(([dx, dy], i) => dot(dx, up * dy, 1.6, on ? `rgb(${DERBY_COLOURS[i].join(',')})` : lit));
    return y - 10;
  }
  if (shape === 'scanner') {
    rr(x - 13, y - 5, 22, 10, 2); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(x + 9, y - 5); g.lineTo(x + 15, y + up * 6); g.stroke(); // mirror
    dot(9, 0, 2.4, lit);
    return y - 6;
  }
  if (shape === 'mover' || shape === 'moverwash' || shape === 'moverbeam') {
    // base, yoke and head
    const by = y - up * 11;
    rr(x - 10, by - 3, 20, 6, 2); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(x - 8, by + up * 3); g.lineTo(x - 8, y + up * 2); g.moveTo(x + 8, by + up * 3); g.lineTo(x + 8, y + up * 2); g.stroke();
    g.fillStyle = body; g.beginPath(); g.arc(x, y + up * 2, 6.5, 0, Math.PI * 2); g.fill(); g.stroke();
    if (face) {
      g.fillStyle = body; g.beginPath(); g.arc(x, y + up * 2, 10, 0, Math.PI * 2); g.fill(); g.stroke();
      drawFace(x, y + up * 2, 17);
      return Math.min(by - 3, y - 9);
    }
    dot(0, up * 2, shape === 'moverwash' ? 5 : shape === 'moverbeam' ? 2.3 : 3.6, lit);
    return Math.min(by - 3, y - 5);
  }
  if (face) { // any other light: its face, on a clamp
    g.beginPath(); g.moveTo(x, y - up * 11); g.lineTo(x, y - up * 15); g.stroke();
    if (face.g.round) { g.beginPath(); g.arc(x, y, 11, 0, Math.PI * 2); } else rr(x - 11, y - 11, 22, 22, 3);
    g.fill(); g.stroke();
    drawFace(x, y, 18);
    return y - 15;
  }
  // par (a can) and spot (a longer, narrower can), lens facing the way it points
  const long = shape === 'spot' || shape === 'gobo';
  const w = long ? 9 : shape === 'beam' ? 10 : 14, h = long ? 18 : shape === 'beam' ? 14 : 12;
  g.beginPath();
  g.moveTo(x - w / 2 + 1.5, y - up * h / 2); g.lineTo(x + w / 2 - 1.5, y - up * h / 2);
  g.lineTo(x + w / 2, y + up * h / 2); g.lineTo(x - w / 2, y + up * h / 2); g.closePath();
  g.fill(); g.stroke();
  g.strokeStyle = edge; g.beginPath(); g.moveTo(x, y - up * h / 2); g.lineTo(x, y - up * (h / 2 + 4)); g.stroke(); // clamp / stand
  g.fillStyle = lit; g.beginPath(); g.ellipse(x, y + up * h / 2, shape === 'beam' ? 2.4 : w / 2 - 1, shape === 'beam' ? 2 : 2.6, 0, 0, Math.PI * 2); g.fill();
  return y - h / 2 - 4;
}
