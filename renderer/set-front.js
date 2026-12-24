// The stage set in the 2D view: the same gear seen from the audience, drawn once and then lit
// each frame by the light map the backdrop uses. Shapes are drawn in metres, base at y = 0, up is minus.
import { setOf, setId, polyBox } from './stage-set.js';
import { stageSize } from './aim.js';

const LEG = '#6d7583', GOLD = '#c9992f';
const FRONT = new Set(['spk', 'sub', 'flown', 'wedge', 'amp', 'ledwall', 'screen', 'tv', 'person', 'mic', 'wmic', 'pmic', 'pulpit', 'banner']); // seen in front of the deck; seats, desks and fences would only hide the stage
const NEVER = new Set(['pews', 'seats', 'area', 'water', 'building', 'vehicle', 'foh', 'wall', 'door', 'window']);

function shape(g, o) {
  const { w, h, color: c, kind } = o;
  const box = (x, y, ww, hh, f) => { g.fillStyle = f; g.fillRect(x, y, ww, hh); };
  const full = (f = c) => box(-w / 2, -h, w, h, f);
  const oval = (x, y, rx, ry, f) => { g.fillStyle = f; g.beginPath(); g.ellipse(x, y, Math.max(rx, 0.001), Math.max(ry, 0.001), 0, 0, Math.PI * 2); g.fill(); };
  const line = (pts, lw, col = LEG) => { g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); };
  const fill = (pts, f) => { g.fillStyle = f; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); };
  const edge = (col = 'rgba(0,0,0,0.45)', lw = 0.025) => { g.strokeStyle = col; g.lineWidth = lw; g.strokeRect(-w / 2, -h, w, h); };
  const cone = (x, y, r) => { oval(x, y, r, r, '#121316'); oval(x, y, r * 0.35, r * 0.35, '#4a5160'); };
  const turned = Math.abs((((o.rot % 360) + 540) % 360) - 180); // 180 = facing the audience
  switch (kind) {
    case 'mic': case 'pmic': case 'wmic':
      if (o.stand === 'clip' || o.stand === 'head') { oval(0, -h, 0.05, 0.05, c); break; }
      if (o.stand === 'hand') { line([[0, -h], [0, -h + 0.2]], 0.04, '#2c3340'); oval(0, -h, 0.05, 0.06, c); break; }
      line([[-0.13, 0], [0, -0.1], [0.13, 0]], 0.025); line(o.stand === 'boom' ? [[0, -0.1], [0, -h + 0.12], [0.14, -h]] : [[0, -0.1], [0, -h]], 0.025); oval(o.stand === 'boom' ? 0.14 : 0, -h, 0.05, 0.065, c); break;
    case 'laptop': box(-w / 2, -h, w, h * 0.9, c); break;
    case 'wedge': fill([[-w / 2, 0], [w / 2, 0], [w * 0.44, -h], [-w * 0.44, -h]], '#2b2e35'); box(-w / 2, -0.04, w, 0.04, c); break;
    case 'spk': case 'amp': full('#2b2e35'); if (turned > 100 || kind === 'amp') { const n = h < 0.8 ? 1 : 2; for (let i = 0; i < n; i++) cone(0, -h * (n === 1 ? 0.5 : 0.28 + i * 0.38), Math.min(w * 0.36, (h / n) * 0.36)); } box(-w / 2, -h, w, 0.05, c); break;
    case 'sub': full('#2b2e35'); cone(0, -h / 2, Math.min(w, h) * 0.36); box(-w / 2, -h, w, 0.05, c); break;
    case 'flown': {
      const hh = o.hung ? h : Math.min(h * 0.4, 1.8), n = Math.max(2, Math.min(24, Math.round(hh / 0.3)));
      if (o.hung) { line([[-w * 0.3, -h], [-w * 0.3, -h - 0.5]], 0.02); line([[w * 0.3, -h], [w * 0.3, -h - 0.5]], 0.02); } else { line([[-w * 0.4, 0], [-w * 0.4, -h]], 0.07); line([[w * 0.4, 0], [w * 0.4, -h]], 0.07); }
      for (let i = 0; i < n; i++) { box(-w / 2, -h + (hh * i) / n, w, (hh / n) * 0.93, '#2b2e35'); box(-w * 0.45, -h + (hh * (i + 0.2)) / n, w * 0.9, (hh / n) * 0.5, c); }
      break;
    }
    case 'tv': line([[0, 0], [0, -h * 0.5]], 0.06); box(-w / 2, -h, w, h * 0.5, c); break;
    case 'kit': {
      const k = Math.min(w / 2.2, 1.4), v = h / 1.4, q = (x, y, ww, hh, f) => box((x - ww / 2) * k, -y * v, ww * k, hh * v, f);
      for (const [x, y, r] of [[-0.8, 1.32, 0.3], [0.7, 1.38, 0.28], [0.86, 0.92, 0.18]]) { line([[x * k, 0], [x * k, -y * v]], 0.02); oval(x * k, -y * v, r * k, 0.035, GOLD); }
      q(-0.58, 0.64, 0.48, 0.48, '#3a5287'); q(-0.18, 0.98, 0.3, 0.26, '#3a5287'); q(0.18, 0.98, 0.3, 0.26, '#3a5287'); q(0.48, 0.7, 0.38, 0.16, '#ece7dc');
      oval(0, -0.31 * v, 0.33 * k, 0.31 * v, '#8a93a3'); oval(0, -0.31 * v, 0.3 * k, 0.28 * v, c); break;
    }
    case 'kick': oval(0, -h / 2, h / 2, h / 2, '#8a93a3'); oval(0, -h / 2, h * 0.45, h * 0.45, c); break;
    case 'drum': line([[-w * 0.35, 0], [0, -h * 0.6], [w * 0.35, 0]], 0.02); box(-w / 2, -h, w, Math.min(h * 0.6, w * 0.75), c); box(-w / 2, -h, w, 0.02, '#efece4'); break;
    case 'hh': case 'cym': line([[-0.12, 0], [0, -0.12], [0.12, 0]], 0.02); line([[0, -0.12], [0, -h]], 0.02); oval(0, -h, w / 2, 0.035, c); break;
    case 'throne': line([[0, 0], [0, -h]], 0.04); box(-w / 2, -h, w, 0.09, c); break;
    case 'keys': line([[-w * 0.32, 0], [w * 0.32, -h + 0.1]], 0.04); line([[w * 0.32, 0], [-w * 0.32, -h + 0.1]], 0.04); box(-w / 2, -h, w, 0.13, c === '#2c3340' ? '#3d4657' : c); box(-w * 0.46, -h - 0.03, w * 0.92, 0.04, '#f2f0ea'); break;
    case 'piano': box(-w * 0.42, -h * 0.65, 0.08, h * 0.65, c); box(w * 0.36, -h * 0.65, 0.08, h * 0.65, c); box(-w / 2, -h, w, h * 0.4, c); break;
    case 'perc': for (const s of [-1, 1]) fill([[s * w * 0.25 - w * 0.17, -h], [s * w * 0.25 + w * 0.17, -h], [s * w * 0.25 + w * 0.12, -h * 0.25], [s * w * 0.25 - w * 0.12, -h * 0.25]], c); break;
    case 'person': { const k = h / 1.72; box(-0.15 * k, -0.86 * k, 0.13 * k, 0.86 * k, '#2c3340'); box(0.02 * k, -0.86 * k, 0.13 * k, 0.86 * k, '#2c3340'); fill([[-0.24, -1.44], [0.24, -1.44], [0.2, -0.8], [-0.2, -0.8]].map(([x, y]) => [x * k, y * k]), c); oval(0, -1.6 * k, 0.11 * k, 0.12 * k, '#a5744f'); break; }
    case 'riser': full('#4a4d54'); box(-w / 2, -h, w, Math.min(0.05, h), c); edge(); break;
    case 'deck': case 'block': case 'balcony': case 'round': case 'column': case 'post': case 'ramp': case 'table': full(); edge(); break;
    case 'stairs': { const n = o.count || 3; for (let i = 0; i < n; i++) { box(-w / 2, (-h * (n - i)) / n, w, (h * (n - i)) / n, i % 2 ? '#8b9099' : c); } break; }
    case 'pulpit': fill([[-w * 0.42, 0], [w * 0.42, 0], [w / 2, -h], [-w / 2, -h]], c); break;
    case 'chair': box(-w / 2, -h, w, h * 0.52, c); line([[-w * 0.42, 0], [-w * 0.42, -h * 0.5]], 0.04, '#6e5a46'); line([[w * 0.42, 0], [w * 0.42, -h * 0.5]], 0.04, '#6e5a46'); break;
    case 'mstand': line([[0, 0], [0, -h * 0.8]], 0.03); box(-w / 2, -h, w, h * 0.22, c); break;
    case 'rail': case 'fence': case 'barricade': { line([[-w / 2, -h], [w / 2, -h]], 0.05, c); const n = Math.max(1, Math.min(60, Math.round(w / (kind === 'rail' ? 1 : 0.22)))); for (let i = 0; i <= n; i++) line([[-w / 2 + (w * i) / n, 0], [-w / 2 + (w * i) / n, -h]], 0.03, c); break; }
    case 'ldesk': box(-w / 2, -h * 0.75, w, h * 0.75, '#4a4238'); box(-w * 0.4, -h, w * 0.8, h * 0.25, c); break;
    case 'camera': line([[-w * 0.6, 0], [0, -h * 0.75], [w * 0.6, 0]], 0.03); box(-w / 2, -h, w, h * 0.2, c); break;
    case 'tent': fill([[-w / 2, -h * 0.7], [0, -h], [w / 2, -h * 0.7]], c); line([[-w / 2, 0], [-w / 2, -h * 0.7]], 0.05); line([[w / 2, 0], [w / 2, -h * 0.7]], 0.05); break;
    case 'tree': box(-w * 0.04, -h * 0.5, w * 0.08, h * 0.5, '#6b4a2f'); oval(0, -h * 0.66, w / 2, h * 0.35, c); break;
    case 'lamp': line([[0, 0], [0, -h]], 0.07, c); oval(0, -h * 0.96, 0.16, 0.16, '#ffe9a8'); break;
    case 'lstand': line([[-0.45, 0], [0, -0.55], [0.45, 0]], 0.045); line([[0, 0], [0, -h]], 0.045); line([[-w / 2, -h], [w / 2, -h]], 0.07); break;
    case 'drape': { full(); const n = Math.min(300, Math.max(4, Math.round(w / 0.22))); for (let i = 0; i < n; i++) if (i % 2) box(-w / 2 + (w * i) / n, -h, w / n, h, 'rgba(255,255,255,0.08)'); break; }
    default: full();
  }
}

// What an LED wall or screen shows: its name, on a plain picture. Also used by the 3D view.
export function paintScreen(g, x, y, w, h, name, plain) {
  const gr = g.createLinearGradient(x, y, x + w, y + h);
  if (plain) { gr.addColorStop(0, '#8d939d'); gr.addColorStop(1, '#6d7682'); } else { gr.addColorStop(0, '#8a6d00'); gr.addColorStop(0.55, '#525e00'); gr.addColorStop(1, '#1f3600'); }
  g.fillStyle = gr; g.fillRect(x, y, w, h);
  if (!name) return;
  g.fillStyle = plain ? '#1b2027' : 'rgba(255,255,255,0.85)'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `700 ${Math.max(6, Math.min(h * 0.22, (w * 1.4) / Math.max(4, name.length)))}px Figtree, system-ui, sans-serif`;
  g.fillText(name, x + w / 2, y + h / 2, w * 0.92);
}

// Which pieces the front view shows and where: [{ o, x, y, w }], furthest away first. Canvas px.
export function frontLayout(set, stage, W, H, floorY) {
  const S = stageSize(stage), px = W / S.w, py = floorY / S.h, dz = (H - floorY) / S.d, out = [];
  for (const o of set.items) {
    if (NEVER.has(o.kind) || o.z > S.d + 3 || (o.z > S.d + 0.05 && !o.hung && !FRONT.has(o.kind)) || o.z < -1.5) continue;
    const a = (o.rot * Math.PI) / 180, w = ['kit', 'person'].includes(o.kind) ? o.w : Math.abs(Math.cos(a)) * o.w + Math.abs(Math.sin(a)) * o.d;
    if (Math.abs(o.x) - w / 2 > S.w / 2) continue;
    // Hanging pieces sit at their height, like lights and trusses do here; the rest stand on the floor, lower down = nearer.
    const y = o.hung ? floorY - o.y * py : Math.min(H - 2, floorY + Math.max(0, o.z) * dz - o.y * py);
    out.push({ o, x: (o.x / S.w + 0.5) * W, y, w });
  }
  return { list: out.sort((p, q) => !!p.o.hung - !!q.o.hung || p.o.z - q.o.z), px, py };
}

const layer = (list, k, w, h) => { const c = list[k] || (list[k] = document.createElement('canvas')); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } return c; };

// Draw the set. `cache` belongs to the view; `light` is its light map (null: just show the set plainly).
export function drawFront(g, stage, W, H, floorY, cache, light) {
  const set = setOf(stage);
  if (!set) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1), w = Math.round(W * dpr), h = Math.round(H * dpr), S = stageSize(stage);
  const own = layer(cache, 0, w, h), glow = layer(cache, 1, w, h);
  const key = `${setId(set)}|${W}x${H}@${dpr}|${floorY}|${S.w}|${S.d}|${S.h}`;
  if (cache.key !== key) {
    const a = own.getContext('2d'), e = glow.getContext('2d'); // the set in white light; and the pictures on screens, which light themselves
    for (const c of [a, e]) { c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, w, h); c.setTransform(dpr, 0, 0, dpr, 0, 0); }
    // Where there is no deck (a narrow or shaped stage), the floor is the darker ground beyond it.
    const X = (x) => (x / S.w + 0.5) * W, Z = (z) => floorY + (z / S.d) * (H - floorY), b = polyBox(set.deck.pts);
    a.save(); a.beginPath(); a.rect(0, floorY, W, H - floorY); a.clip();
    a.beginPath(); a.rect(0, floorY, W, H - floorY); set.deck.pts.forEach(([x, z], i) => (i ? a.lineTo(X(x), Z(z)) : a.moveTo(X(x), Z(z)))); a.closePath();
    if (b.x0 > -S.w / 2 + 0.02 || b.x1 < S.w / 2 - 0.02 || set.deck.pts.length > 4) { a.fillStyle = '#23221f'; a.fill('evenodd'); }
    a.restore();
    const { list, px, py } = frontLayout(set, stage, W, H, floorY);
    for (const it of list) {
      const o = { ...it.o, w: it.w };
      const place = (c) => { c.save(); c.translate(it.x, it.y); c.scale(px, py); };
      const lit = ['ledwall', 'screen', 'tv'].includes(o.kind) && Math.abs(Math.sin((o.rot * Math.PI) / 180)) < 0.95;
      place(a); shape(a, o); a.restore();
      e.globalCompositeOperation = 'destination-out'; place(e); shape(e, o); e.restore(); e.globalCompositeOperation = 'source-over'; // nearer gear covers a screen
      if (lit) { const tv = o.kind === 'tv', sw = o.w * px * 0.97, sh = o.h * py * (tv ? 0.46 : 0.96); paintScreen(e, it.x - sw / 2, it.y - o.h * py * 0.98, sw, sh, o.name, o.kind !== 'ledwall'); }
    }
    cache.key = key;
  }
  g.save();
  g.globalCompositeOperation = 'source-over';
  if (light) {
    // Dim in the dark so you can still see where things are, plus its colours times the light falling on it.
    const dim = layer(cache, 2, w, h), lit = layer(cache, 3, w, h), d = dim.getContext('2d'), l = lit.getContext('2d');
    if (cache.dimKey !== key) { d.globalCompositeOperation = 'source-over'; d.clearRect(0, 0, w, h); d.drawImage(own, 0, 0); d.globalCompositeOperation = 'source-atop'; d.fillStyle = 'rgba(12,12,11,0.68)'; d.fillRect(0, 0, w, h); cache.dimKey = key; }
    l.globalCompositeOperation = 'source-over'; l.drawImage(light, 0, 0, w, h);
    l.globalCompositeOperation = 'multiply'; l.drawImage(own, 0, 0);
    l.globalCompositeOperation = 'destination-in'; l.drawImage(own, 0, 0);
    g.drawImage(dim, 0, 0, W, H);
    g.globalCompositeOperation = 'lighter'; g.drawImage(lit, 0, 0, W, H); g.globalCompositeOperation = 'source-over';
  } else { g.globalAlpha = 0.6; g.drawImage(own, 0, 0, W, H); g.globalAlpha = 1; }
  g.drawImage(glow, 0, 0, W, H);
  g.restore();
}
