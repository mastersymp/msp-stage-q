// Chases and effects. Everything is computed from elapsed time, so the result is
// the same whether you play through, seek, or start mid-way (timeline-safe).
import { dmxIndex, fixtureChannels, sceneLevels, masterChannels } from './engine.js';
import { isLightChase, applyLightSteps, leftToRight, info, paintSection, scaleSection } from './chase-lights.js';
import { PATHS, geometry, placeOn } from './beam-layout.js';

export const EFFECT_TYPES = {
  strobe: { name: 'Strobe', desc: 'Flashes intensity on and off' },
  pulse: { name: 'Pulse', desc: 'Breathes intensity up and down' },
  colorfade: { name: 'Colour fade', desc: 'Crossfades through a list of colours' },
  rainbow: { name: 'Rainbow', desc: 'Cycles hue, offset across fixtures' },
  sweep: { name: 'Sweep', desc: 'A bright spot runs across the fixtures' },
  twinkle: { name: 'Twinkle', desc: 'Fixtures flash at random, one or a few at a time' },
  ramp: { name: 'Ramp', desc: 'Rises to full over each cycle, then drops' },
};

export function newChase(id, name) {
  return { id, name, color: '#f39c12', steps: [], bpm: 120, beatsPerStep: 1, fade: 0, mode: 'loop', useTempo: false };
}

export function newEffect(id, name, type = 'rainbow') {
  return {
    id, name, type, color: '#9b59b6', fixtures: [], bpm: 120, beats: 4, useTempo: false,
    colors: ['#ff0000', '#0000ff'], spread: 1, depth: 1, duty: 0.5, dimmerFull: true,
  };
}

export const beatSeconds = (bpm) => 60 / Math.max(1, Number(bpm) || 120);

// The tempo a chase / effect runs at: the master BPM (tap, remote TAP, song or live input) when it
// follows tap tempo or when "Follow BPM" is on for everything (force), otherwise its own BPM.
export const tempoOf = (x, bpm, force) => ((force || x.useTempo) && bpm ? bpm : x.bpm);

// Each chase and effect has its own speed knob (a multiplier, 1 = as set), separate from BPM and tap tempo.
export const SPEED_MIN = 0.25, SPEED_MAX = 4;
export const speedOf = (x) => Math.max(SPEED_MIN, Math.min(SPEED_MAX, Number(x && x.speed) || 1));

// Deterministic pseudo-random for "random" chases.
function hash(n) { let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16; return (x >>> 0) / 4294967296; }

function stepIndex(mode, n, raw) {
  if (mode === 'bounce' && n > 1) {
    const period = 2 * n - 2;
    const p = ((raw % period) + period) % period;
    return p < n ? p : period - p;
  }
  if (mode === 'random' && n > 1) {
    // never repeat the same step twice in a row
    const a = Math.floor(hash(raw) * n);
    const prev = Math.floor(hash(raw - 1) * n);
    return a === prev ? (a + 1) % n : a;
  }
  return ((raw % n) + n) % n;
}

// Where a chase is `t` seconds after it starts: going from step `prev` to step `cur`, `k` (0-1) of the way.
export function chaseAt(chase, n, t, bpm, force) {
  const stepDur = beatSeconds(tempoOf(chase, bpm, force)) * Math.max(0.0625, Number(chase.beatsPerStep) || 1);
  const pos = (Math.max(0, t) * speedOf(chase)) / stepDur;
  const raw = Math.floor(pos);
  const cur = stepIndex(chase.mode, n, raw);
  const prev = raw > 0 ? stepIndex(chase.mode, n, raw - 1) : cur;
  const fade = Math.max(0, Math.min(1, Number(chase.fade) || 0));
  return { cur, prev, k: fade <= 0 ? 1 : Math.min(1, (pos - raw) / fade) };
}

// Levels a look-by-look chase outputs `t` seconds after it starts: [[addr, value], ...].
// Channels used by any step are owned by the chase (missing ones count as 0).
export function chaseLevels(chase, t, scenesById, fixtures, bpm, force) {
  const steps = (chase.steps || []).filter((id) => scenesById.has(id));
  if (!steps.length) return [];
  const { cur, prev, k: amount } = chaseAt(chase, steps.length, t, bpm, force);
  const owned = new Map();
  for (const id of steps) for (const [a] of sceneLevels(scenesById.get(id), fixtures)) owned.set(a, 0);
  const curMap = new Map(sceneLevels(scenesById.get(steps[cur]), fixtures));
  const prevMap = new Map(sceneLevels(scenesById.get(steps[prev]), fixtures));
  const out = [];
  for (const a of owned.keys()) {
    const p = prevMap.get(a) ?? 0, q = curMap.get(a) ?? 0;
    out.push([a, p + (q - p) * amount]);
  }
  return out;
}

export function applyChase(look, chase, t, amount, scenesById, fixtures, bpm, force) {
  const a = Math.max(0, Math.min(1, amount));
  if (isLightChase(chase)) {
    const n = (chase.grid || []).length;
    return n && a > 0 ? applyLightSteps(look, chase, chaseAt(chase, n, t, bpm, force), a, fixtures) : look;
  }
  const levels = chaseLevels(chase, t, scenesById, fixtures, bpm, force);
  for (const [addr, v] of levels) look[addr] += (v - look[addr]) * a;
  // A colour-only chase (dimmerUp): fixtures it colours whose dimmer is off (nothing under the
  // chase sets it) are brought up so it can be seen. A dimmer that's set keeps its level.
  if (chase.dimmerUp && levels.length && a > 0) {
    const touched = new Set(levels.map(([addr]) => addr));
    for (const fx of fixtures) {
      const chs = fixtureChannels(fx);
      if (!chs.some((n, ci) => touched.has(dmxIndex(fx, ci)))) continue;
      chs.forEach((n, ci) => {
        const addr = dmxIndex(fx, ci);
        if (/^(dimmer|intensity|master)$/i.test(n) && !touched.has(addr) && addr >= 0 && look[addr] < 1) look[addr] += (255 - look[addr]) * a;
      });
    }
  }
  return look;
}

function hexRgb(hex) {
  const n = parseInt(String(hex || '#ffffff').replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function hsv(h, s = 1, v = 1) {
  const i = Math.floor(h * 6), f = h * 6 - i;
  const p = v * (1 - s), q = v * (1 - f * s), u = v * (1 - (1 - f) * s);
  const [r, g, b] = [[v, u, p], [q, v, p], [p, v, u], [p, q, v], [u, p, v], [v, p, q]][((i % 6) + 6) % 6];
  return [r * 255, g * 255, b * 255];
}


// Modify `look` with an effect `t` seconds after it starts. `amount` (0..1) blends it in/out.
export function applyEffect(look, effect, t, amount, fixtures, bpm, force) {
  const a = Math.max(0, Math.min(1, amount));
  if (a <= 0) return look;
  // Runs along the lights as they stand on the stage, like chases do, whatever their Patch order.
  const list = leftToRight(effect.fixtures && effect.fixtures.length ? fixtures.filter((f) => effect.fixtures.includes(f.id)) : fixtures);
  const n = list.length;
  if (!n) return look;
  const cycle = beatSeconds(tempoOf(effect, bpm, force)) * Math.max(0.0625, Number(effect.beats) || 1);
  const turns = (Math.max(0, t) * speedOf(effect)) / cycle;
  const phase = turns % 1;
  const depth = Math.max(0, Math.min(1, effect.depth ?? 1));
  const spread = Number(effect.spread ?? 1);
  const set1 = (fx, ci, v) => { if (ci < 0) return; const addr = dmxIndex(fx, ci); if (addr >= 0) look[addr] += (v - look[addr]) * a; };
  const set = (fx, re, v) => fixtureChannels(fx).forEach((n, ci) => { if (re.test(n)) set1(fx, ci, v); });
  const scale = (fx, k) => {
    for (const ci of masterChannels(fx)) {
      const addr = dmxIndex(fx, ci);
      if (addr >= 0) look[addr] += (look[addr] * k - look[addr]) * a;
    }
  };
  const setColour = (fx, rgb) => {
    set(fx, /^red$/i, rgb[0]); set(fx, /^green$/i, rgb[1]); set(fx, /^blue$/i, rgb[2]);
    set(fx, /^(white|warm ?white|cool ?white|amber|uv|lime)$/i, 0);
    // A colour effect only controls colour. If the fixture's dimmer is off (nothing under it sets
    // it), "Bring dimmers up" opens it so the effect can be seen; a dimmer that's set stays as it is.
    if (effect.dimmerFull !== false) fixtureChannels(fx).forEach((n, ci) => { if (/^(dimmer|intensity)$/i.test(n)) { const addr = dmxIndex(fx, ci); if (addr >= 0 && look[addr] < 1) set1(fx, ci, 255); } });
  };
  // One light, or one section of a light: i = its number, ph = where in the cycle it is, and how far
  // it is from the sweep's bright spot, whose width is given in the same measure.
  const run = (i, ph, dist, width, scale, setColour) => {
    switch (effect.type) {
      case 'strobe': {
        const on = (phase % 1) < Math.max(0.05, Math.min(0.95, effect.duty ?? 0.5));
        scale(on ? 1 : 1 - depth);
        break;
      }
      case 'pulse': {
        const k = 0.5 + 0.5 * Math.cos(ph * 2 * Math.PI);
        scale(1 - depth * (1 - k));
        break;
      }
      case 'sweep': {
        const k = Math.max(0, 1 - dist / width);
        scale(1 - depth * (1 - k));
        break;
      }
      case 'twinkle': {
        // every fixture draws its own number each cycle: some flash and die away, the rest stay low
        const slot = turns + hash(i + 1) * spread;
        const lit = hash(Math.floor(slot) * 131 + i * 7919) < (effect.duty ?? 0.5);
        scale(1 - depth * (1 - (lit ? 1 - (slot % 1) : 0)));
        break;
      }
      case 'ramp':
        scale(1 - depth * (1 - ph));
        break;
      case 'rainbow':
        setColour(hsv(ph));
        break;
      case 'colorfade': {
        const cols = (effect.colors && effect.colors.length ? effect.colors : ['#ff0000', '#0000ff']).map(hexRgb);
        const m = cols.length;
        const x = ph * m;
        const j = Math.floor(x) % m, f = x - Math.floor(x);
        const c0 = cols[j], c1 = cols[(j + 1) % m];
        setColour([0, 1, 2].map((k) => c0[k] + (c1[k] - c0[k]) * f));
        break;
      }
      default: break;
    }
  };
  const sweepWidth = (count) => Math.max(0.05, 1 / Math.max(1, count) * 1.5);
  const sweepDist = (at, count, width) => Math.abs(at / Math.max(1, count - 1) - (phase * (1 + width) - width / 2));
  const path = effect.type !== 'strobe' && Object.hasOwn(PATHS, effect.path || '') ? effect.path : '';
  if (!path) {
    const width = sweepWidth(n);
    list.forEach((fx, i) => run(i, (phase + (n > 1 ? (i / n) * spread : 0)) % 1, sweepDist(i, n, width), width, (k) => scale(fx, k), (rgb) => setColour(fx, rgb)));
    return look;
  }
  // Along a path over the lights' sections (see beam-layout.js). The effect travels the way the path
  // goes, so what's further along is later in the cycle.
  const parts = list.map((fx) => { const x = info(fx), s = Math.max(1, x.sections); return { fx, x, s, g: s > 1 ? geometry(fx.layout, s) : null }; });
  const along = path === 'across' || path === 'back'; // one run over all the lights
  const cols = (p) => (p.g ? p.g.cols.count : 1);
  const total = parts.reduce((t, p) => t + cols(p), 0);
  let base = 0, i = 0;
  for (const p of path === 'back' ? [...parts].reverse() : parts) {
    const colours = effect.type === 'rainbow' || effect.type === 'colorfade';
    // White, amber and so on that all the sections share go off, as they do light by light: they'd wash the colours out.
    if (p.g && colours) for (const idx of Object.values(p.x.c.extras)) if (idx.length !== p.s) for (const ci of idx) set1(p.fx, ci, 0);
    if (p.g && colours && effect.dimmerFull !== false) {
      for (const ci of p.x.dims) { const addr = dmxIndex(p.fx, ci); if (addr >= 0 && look[addr] < 1) set1(p.fx, ci, 255); }
    }
    for (let sec = 0; sec < p.s; sec++, i++) {
      let { at, count } = p.g ? placeOn(p.g, path, sec) : { at: 0, count: 1 };
      if (along) { at += base; count = total; }
      const width = sweepWidth(count);
      const ph = (((phase - (at / count) * spread) % 1) + 1) % 1;
      let dist = sweepDist(at, count, width);
      if (path === 'clock' || path === 'anti') { const d = Math.abs(at / count - phase); dist = Math.min(d, 1 - d); }
      run(i, ph, dist, width,
        p.g ? (k) => scaleSection(look, p.fx, sec, k, a, p.x) : (k) => scale(p.fx, k),
        p.g ? (rgb) => paintSection(look, p.fx, sec, rgb, a, p.x) : (rgb) => setColour(p.fx, rgb));
    }
    base += cols(p);
  }
  return look;
}

// Chase/effect blocks on a song timeline: { time, length, fade, kind: 'chase'|'effect', refId }.
// Fades in over `fade` and out over the last `fade` seconds.
// A block's fade in and fade out. One time for both (linked) until it has a `fadeOut` of its own.
export function blockFades(ev) {
  const fadeIn = Math.max(0, Number(ev.fade) || 0);
  return { fadeIn, fadeOut: ev.fadeOut == null ? fadeIn : Math.max(0, Number(ev.fadeOut) || 0), linked: ev.fadeOut == null };
}

export function applyTimelineLayers(look, events, t, ctx) {
  for (const ev of events) {
    if (ev.kind !== 'chase' && ev.kind !== 'effect') continue;
    const len = Math.max(0, Number(ev.length) || 0);
    if (t < ev.time || t >= ev.time + len) continue;
    const { fadeIn, fadeOut } = blockFades(ev);
    const local = t - ev.time;
    const amount = Math.min(1, fadeIn > 0 ? local / fadeIn : 1, fadeOut > 0 ? (len - local) / fadeOut : 1);
    if (ev.kind === 'chase') {
      const ch = ctx.chasesById.get(ev.refId);
      if (ch) applyChase(look, ch, local, amount, ctx.scenesById, ctx.fixtures, ctx.bpm, ctx.followAll);
    } else {
      const ef = ctx.effectsById.get(ev.refId);
      if (ef) applyEffect(look, ef, local, amount, ctx.fixtures, ctx.bpm, ctx.followAll);
    }
  }
  return look;
}

// Tap tempo lives in tempo.js (the remote page uses it too).
export { tapTempo } from './tempo.js';
