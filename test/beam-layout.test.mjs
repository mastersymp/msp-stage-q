// Beam layouts: where a light's sections sit on its face, and effects and chases that follow them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { KINDS, PATHS, geometry, patches, placeOn, squareCols, tidyLayout, usualRings } from '../renderer/beam-layout.js';
import { fixtureLight, sectionCount, faceOf, facePatches, drawnShape } from '../renderer/stage.js';
import { applyEffect, newEffect, EFFECT_TYPES } from '../renderer/fx.js';
import { applyLightSteps, newLightChase, relayoutChases, wholeOrSections, setLights } from '../renderer/chase-lights.js';
import { applyTemplate, makeTemplate } from '../renderer/rig-template.js';
import { layoutControls, readLayout } from '../renderer/layout-picker.js';
import { tidyShow } from '../renderer/show-data.js';

const panel = (n, layout, more = {}) => ({ id: 'p', name: 'Panel', profile: 'library', address: 1, channels: ['Dimmer', ...Array.from({ length: n }, (_, i) => [`Red ${i + 1}`, `Green ${i + 1}`, `Blue ${i + 1}`]).flat()], stage: { x: 0.5, y: 0.2, shape: 'pixel' }, ...(layout ? { layout } : {}), ...more });
const row = (r, k) => Array.from({ length: r.of.length }, (_, i) => i).filter((i) => r.of[i] === k);

test('a grid: numbered along its rows, or back and forth, turned and mirrored', () => {
  const g = geometry({ kind: 'grid', cols: 3 }, 6);
  assert.deepEqual(g.cols.of, [0, 1, 2, 0, 1, 2]);
  assert.deepEqual(g.rows.of, [0, 0, 0, 1, 1, 1]);
  assert.deepEqual([g.cols.count, g.rows.count, g.round], [3, 2, false]);
  assert.ok(Math.abs(g.h / g.w - 2 / 3) < 1e-9);
  assert.deepEqual(geometry({ kind: 'grid', cols: 3, snake: true }, 6).cols.of, [0, 1, 2, 2, 1, 0]);
  assert.deepEqual(geometry({ kind: 'grid', cols: 3, flip: true }, 6).cols.of, [2, 1, 0, 2, 1, 0]);
  const q = geometry({ kind: 'grid', cols: 3, turn: 90 }, 6); // a quarter turn right: the first row is down the right side
  assert.deepEqual([q.cols.of, q.rows.of], [[1, 1, 1, 0, 0, 0], [0, 1, 2, 0, 1, 2]]);
});

test('rings, a honeycomb, one ring, whole rings and a single beam', () => {
  const r = geometry({ kind: 'rings', rings: [1, 6, 12] }, 19);
  assert.deepEqual([row(r.rings, 0), row(r.rings, 1), row(r.rings, 2).length], [[0], [1, 2, 3, 4, 5, 6], 12]);
  assert.ok(r.dots[1].y < 0 && Math.abs(r.dots[1].x) < 1e-9, 'a ring starts at the top');
  assert.ok(r.dots[2].x > 0, 'and goes clockwise');
  assert.deepEqual(row(geometry({ kind: 'rings', rings: [1, 6, 12], outside: true }, 19).rings, 2)[0], 0);
  const h = geometry({ kind: 'hex' }, 19);
  assert.deepEqual([0, 1, 2, 3, 4].map((k) => row(h.rows, k).length), [3, 4, 5, 4, 3]);
  const o = geometry({ kind: 'ring' }, 8);
  assert.deepEqual([o.rings.count, new Set(o.around).size], [1, 8]);
  const z = geometry({ kind: 'zones' }, 3);
  assert.deepEqual([z.rings.of, z.dots.filter((d) => d.sec === 2).length], [[0, 1, 2], 12]);
  assert.equal(sectionCount(panel(4, { kind: 'single' })), 0);
  assert.equal(drawnShape(panel(4, { kind: 'single' })), 'par');
});

test('every layout holds any number of sections: all on the light, none on top of another', () => {
  for (const kind of Object.keys(KINDS)) for (const n of [2, 3, 4, 7, 10, 12, 19, 25, 36, 61, 100, 169]) for (const o of [{}, { turn: 90, flip: true, outside: true, snake: true }]) {
    const g = geometry({ kind, ...o }, n), name = `${kind} ${n}`;
    assert.deepEqual([...new Set(g.dots.map((d) => d.sec))].sort((a, b) => a - b), Array.from({ length: n }, (_, i) => i), name);
    for (const d of g.dots) assert.ok(Math.abs(d.x) <= 0.5 + 1e-9 && Math.abs(d.y) <= 0.5 + 1e-9, name);
    if (kind !== 'single' && kind !== 'zones') for (const [i, a] of g.dots.entries()) for (const b of g.dots.slice(i + 1)) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= g.dot * 0.99, `${name}: sections apart`);
    for (const max of [4, 12, 16]) {
      const p = patches(g, max);
      assert.ok(p.length <= max && p.length > 0, `${name}: ${p.length} patches of ${max}`);
      assert.equal(p.reduce((t, x) => t + x.dots.length, 0), g.dots.length, name);
    }
    for (const path of Object.keys(PATHS)) for (let s = 0; s < n; s++) { const { at, count } = placeOn(g, path, s); assert.ok(at >= 0 && at < count, `${name} ${path}`); }
  }
});

test('missing and damaged settings are put right', () => {
  for (const bad of [null, undefined, 'grid', 5, [], {}, { kind: 'x' }, { kind: 'constructor' }, { kind: '__proto__' }]) { assert.equal(tidyLayout(bad, 4), null); assert.equal(geometry(bad, 4).kind, 'row'); }
  assert.equal(tidyLayout({ kind: 'grid', cols: 1e12 }, 12).cols, 12);
  assert.equal(tidyLayout({ kind: 'grid', cols: 'x' }, 12).cols, squareCols(12));
  assert.deepEqual(tidyLayout({ kind: 'rings', rings: [1, 6, 99] }, 19).rings, [1, 6, 12]);
  assert.deepEqual(tidyLayout({ kind: 'rings', rings: [1, 6] }, 19).rings, [1, 6, 12]);
  assert.deepEqual(tidyLayout({ kind: 'rings', rings: Array(1e5).fill(-1) }, 7).rings, [1, 6]);
  assert.deepEqual([usualRings(37), usualRings(19), usualRings(7)], [[1, 6, 12, 18], [1, 6, 12], [1, 6]]);
  assert.deepEqual(tidyLayout({ kind: 'ring', turn: 45 }, 7), { kind: 'ring' });
});

test('the stage view puts each section where it is, under the dimmer', () => {
  const fx = panel(4, { kind: 'grid', cols: 2 });
  const f = new Uint8Array(512); f[0] = 255; f[1] = 255; f[12] = 255; // section 1 red (top left), section 4 blue
  const face = faceOf(fx, fixtureLight(fx, f)), p = facePatches(face, 12);
  assert.deepEqual(p.map((x) => [Math.sign(x.x), Math.sign(x.y), Math.round(x.I), x.rgb.map(Math.round)]), [[-1, -1, 1, [255, 0, 0]], [1, -1, 0, [0, 0, 0]], [-1, 1, 0, [0, 0, 0]], [1, 1, 1, [0, 0, 255]]]);
  f[0] = 0;
  assert.ok(facePatches(faceOf(fx, fixtureLight(fx, f)), 12).every((x) => x.I === 0), 'dark when dimmed');
  assert.equal(faceOf(panel(4), fixtureLight(panel(4), f)), null, 'no layout: drawn as before');
  assert.equal(sectionCount(panel(4, { kind: 'ring' }, { stage: { x: 0, y: 0, shape: 'moverwash' } })), 4, 'any type of light can have one');
});

test('picking a layout alone changes no DMX', () => {
  const run = (layout) => {
    const out = [];
    for (const type of Object.keys(EFFECT_TYPES)) for (const t of [0, 0.3, 1.1]) {
      const look = new Float32Array(512).fill(100);
      applyEffect(look, { ...newEffect('e', 'E', type) }, t, 0.8, [panel(9, layout), { id: 'q', profile: 'drgb', address: 200, stage: { x: 0.9 } }], 120);
      out.push([...look]);
    }
    return out;
  };
  assert.deepEqual(run({ kind: 'grid', cols: 3 }), run());
});

const lit = (look, n) => Array.from({ length: n }, (_, k) => Math.round(Math.max(look[1 + k * 3], look[2 + k * 3], look[3 + k * 3])));
test('an effect runs along rows, columns and rings, the way its path goes', () => {
  const grid = panel(9, { kind: 'grid', cols: 3 });
  const sweep = (fx, path, t, n = 9) => { const look = new Float32Array(512).fill(200); applyEffect(look, { ...newEffect('e', 'E', 'sweep'), bpm: 60, beats: 1, path }, t, 1, [fx], 60); assert.equal(look[0], 200, 'the shared dimmer stays'); return lit(look, n); };
  const down = sweep(grid, 'down', 0.5);
  assert.deepEqual(down, [0, 0, 0, 200, 200, 200, 0, 0, 0]);
  assert.deepEqual(sweep(grid, 'right', 0.5), [0, 200, 0, 0, 200, 0, 0, 200, 0]);
  const early = sweep(grid, 'down', 0.2), late = sweep(grid, 'down', 0.8);
  assert.ok(early[0] > 0 && !early[8] && late[8] > 0 && !late[0], 'top first, then bottom');
  assert.deepEqual(sweep(grid, 'up', 0.2), [...early].reverse());
  const rings = panel(7, { kind: 'rings', rings: [1, 6] });
  assert.ok(sweep(rings, 'out', 0.25, 7)[0] > 0 && sweep(rings, 'out', 0.75, 7).slice(1).every((v) => v > 0));
});

test('a rainbow colours each row, brings the dimmer up, and travels along its path', () => {
  const fx = panel(9, { kind: 'grid', cols: 3 }), look = new Float32Array(512);
  const at = (t) => { look.fill(0); applyEffect(look, { ...newEffect('e', 'E', 'rainbow'), bpm: 60, beats: 3, path: 'down' }, t, 1, [fx], 60); return Array.from({ length: 9 }, (_, k) => [...look.slice(1 + k * 3, 4 + k * 3)].map(Math.round).join()); };
  const a = at(0);
  assert.equal(look[0], 255);
  assert.ok(a[0] === a[2] && a[3] === a[5] && new Set([a[0], a[3], a[6]]).size === 3);
  assert.equal(at(1)[3], a[0], 'a third of a cycle later the first row\'s colour is on the second');
});

test('left to right, light after light, carries on over the next light', () => {
  const a = panel(4, { kind: 'grid', cols: 2 }), b = { ...panel(4, { kind: 'grid', cols: 2 }), id: 'b', address: 101, stage: { x: 0.9, y: 0.2, shape: 'pixel' } };
  const at = (path, t) => { const look = new Float32Array(512).fill(200); applyEffect(look, { ...newEffect('e', 'E', 'sweep'), bpm: 60, beats: 1, path }, t, 1, [b, a], 60); return [lit(look, 4), lit(look.slice(100), 4)].map((l) => Math.max(...l) > 0); };
  assert.deepEqual([at('across', 0.15), at('across', 0.85), at('back', 0.15)], [[true, false], [false, true], [false, true]]);
  assert.deepEqual(at('right', 0.3), [true, true]);
});

test('a chase follows the layout, and follows it again when the layout changes', () => {
  const fx = panel(6, { kind: 'grid', cols: 3 });
  const ch = newLightChase('c', 'C', { pattern: 'rows', lights: wholeOrSections(fx, true), fixtures: [fx] });
  assert.deepEqual(ch.grid.map((r) => r.map((v) => (v ? 1 : 0)).join('')), ['111000', '000111']);
  const look = new Float32Array(512); applyLightSteps(look, ch, { prev: 1, cur: 1, k: 1 }, 1, [fx]);
  assert.deepEqual(lit(look, 6), [0, 0, 0, 255, 255, 255]);
  fx.layout = { kind: 'grid', cols: 2 };
  relayoutChases([ch], 'p', [fx]);
  assert.equal(ch.grid.length, 3);
  setLights(ch, ch.lights.slice(0, 2), [fx]);
  assert.deepEqual(ch.grid.map((r) => r.map((v) => (v ? 1 : 0)).join('')), ['11', '00', '00'].slice(0, ch.grid.length));
});

test('no layout or pattern leaves a step dark, and around takes a ring one section at a time', () => {
  const grid = (n, layout, pattern) => { const fx = panel(n, layout); return newLightChase('c', 'C', { pattern, lights: wholeOrSections(fx, true), fixtures: [fx] }).grid.map((r) => r.map((v) => (v ? 1 : 0))); };
  for (let n = 2; n <= 61; n++) {
    assert.deepEqual(grid(n, { kind: 'ring' }, 'around').map((r) => r.join('')), Array.from({ length: n }, (_, s) => Array.from({ length: n }, (_, i) => +(i === s)).join('')), `ring of ${n}`);
    for (const kind of Object.keys(KINDS)) for (const turn of [0, 90]) for (const flip of [false, true]) for (const pattern of ['cols', 'rows', 'ringsout', 'around']) {
      const g = grid(n, { kind, turn, flip }, pattern);
      assert.ok(g.every((r) => r.includes(1)), `${kind} ${n} ${pattern} ${turn} ${flip}`);
      assert.ok(g[0].every((_, i) => g.filter((r) => r[i]).length === 1), `${kind} ${n} ${pattern}: each section once`);
    }
  }
});

test('changing a layout says which chases got new steps', () => {
  const fx = panel(6, { kind: 'grid', cols: 3 }), make = (pattern) => newLightChase(pattern, pattern, { pattern, lights: wholeOrSections(fx, true), fixtures: [fx] });
  const list = [make('rows'), make('each'), { ...make('cols'), pattern: 'custom' }];
  assert.deepEqual(relayoutChases(list, 'p', [fx]), []);
  fx.layout = { kind: 'grid', cols: 2 };
  assert.deepEqual(relayoutChases(list, 'other', [fx]), []);
  assert.deepEqual(relayoutChases(list, 'p', [fx]).map((c) => c.id), ['rows']);
});

test('a colour effect along a path turns off a white the sections share, as it does light by light', () => {
  const rgb = ['Red', 'Green', 'Blue'], own = { ...panel(2), channels: [...rgb, 'White', ...rgb, 'White'] };
  const fx = { ...panel(2), channels: ['Dimmer', ...rgb, 'White', 'Amber', ...rgb] };
  for (const type of ['rainbow', 'colorfade']) for (const path of ['', 'right', 'across']) {
    const look = new Float32Array(512).fill(200); applyEffect(look, { ...newEffect('e', 'E', type), path }, 0, 1, [fx]);
    assert.deepEqual([look[0], look[4], look[5]], [200, 0, 0], `${type} ${path}`);
    const half = new Float32Array(512).fill(200); applyEffect(half, { ...newEffect('e', 'E', type), path }, 0, 0.5, [fx]);
    assert.equal(half[4], 100);
  }
  const look = new Float32Array(512).fill(200); applyEffect(look, { ...newEffect('e', 'E', 'pulse'), path: 'right' }, 0, 1, [fx]);
  assert.equal(look[4], 200, 'a brightness effect leaves it');
  const w = new Float32Array(512); applyEffect(w, { ...newEffect('e', 'E', 'colorfade'), colors: ['#ffffff'], path: 'right' }, 0, 1, [own]);
  assert.ok(w[3] > 0 && w[7] > 0, 'a white of its own is part of the colour');
});

test('a show file and a lighting template keep the layout', () => {
  const fx = panel(19, { kind: 'rings', rings: [1, 6, 12], outside: true });
  assert.deepEqual(tidyShow({ fixtures: [fx] }).fixtures[0].layout, fx.layout);
  assert.deepEqual(applyTemplate({}, makeTemplate({ fixtures: [fx] })).show.fixtures[0].layout, fx.layout);
});

test('the layout controls read back what they show', () => {
  const el = (bl, value, more) => ({ dataset: { bl }, value, ...more });
  let L = readLayout(undefined, 12, el('kind', 'grid'));
  assert.deepEqual(L, { kind: 'grid', cols: 4 });
  L = readLayout(L, 12, el('cols', '6')); L = readLayout(L, 12, el('snake', 'on', { type: 'checkbox', checked: true })); L = readLayout(L, 12, el('turn', '90'));
  assert.deepEqual(L, { kind: 'grid', cols: 6, snake: true, turn: 90 });
  L = readLayout(L, 12, el('kind', 'rings')); L = readLayout(L, 12, el('rings', '4 / 8', { type: 'text' }));
  assert.deepEqual(L, { kind: 'rings', rings: [4, 8], turn: 90 });
  assert.equal(readLayout(L, 12, el('kind', '')), undefined);
  for (const kind of Object.keys(KINDS)) assert.ok(!/NaN|undefined/.test(layoutControls({ kind }, 169)));
  assert.ok(layoutControls({ kind: 'grid', cols: 4 }, 12).includes('>12</text>'));
});
