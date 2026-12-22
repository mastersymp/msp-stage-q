import test from 'node:test';
import assert from 'node:assert/strict';
import { PATTERNS, chaseParams, lightsFor, newLightChase, patternGrid, setChange, setLights, swapColour } from '../renderer/chase-lights.js';
import { applyChase, applyEffect, newEffect } from '../renderer/fx.js';
import { tidyShow } from '../renderer/show-data.js';

const par = (id, address) => ({ id, name: id, profile: 'drgb', address });
const pars = [par('a', 1), par('b', 5), par('c', 9)];
// a bar with one dimmer and four RGBW sections
const bar = { id: 'bar', name: 'Bar', profile: 'custom', address: 1, channels: ['Dimmer', 'Strobe', ...Array(4).fill(['Red', 'Green', 'Blue', 'White']).flat()] };
const at = (ch, t, fixtures, look = new Float32Array(512), amount = 1) => [...applyChase(look, ch, t, amount, new Map(), fixtures, 120)].map(Math.round);
const make = (fixtures, o) => newLightChase('c', 'C', { lights: lightsFor(fixtures, o.change || 'both', { split: true, param: o.param }), ...o });
const base = (vals) => { const l = new Float32Array(512); vals.forEach((v, i) => { l[i] = v; }); return l; };

test('brightness + colour: the lit light shows its colour, the rest are dark', () => {
  const ch = make(pars, { colors: ['#ff0000', '#0000ff'] });
  assert.deepEqual(at(ch, 0.1, pars, base([255, 9, 9, 9, 255, 9, 9, 9, 255])).slice(0, 12).filter((_, i) => i % 4 === 0), [255, 0, 0]);
  assert.deepEqual(at(ch, 0.6, pars).slice(4, 8), [255, 0, 0, 255]); // step 2, second light, blue
});

test('brightness only: colour under it stays, off level holds, crossfade is half way', () => {
  const ch = make(pars, { change: 'brightness', lo: 0.2, fade: 1 });
  const look = base([255, 10, 20, 30, 255, 40, 50, 60, 255, 70, 80, 90]);
  const out = at(ch, 0.75, pars, look); // half way from light 1 to light 2
  assert.deepEqual([out[0], out[4], out[8]], [153, 153, 51]);
  assert.deepEqual(out.slice(5, 8), [40, 50, 60]);
});

test('colour only: brightness under it stays, empty steps leave the colour, dimmers that are off come up', () => {
  const ch = make(pars, { change: 'colour', pattern: 'each', colors: ['#ff0000'] });
  const out = at(ch, 0.1, pars, base([100, 0, 255, 0, 100, 0, 255, 0]));
  assert.deepEqual(out.slice(0, 8), [100, 255, 0, 0, 100, 0, 255, 0]);
  assert.equal(at(ch, 0.1, pars)[0], 255);
  ch.dimmerUp = false;
  assert.equal(at(ch, 0.1, pars)[0], 0);
});

test('light bar sections: brightness scales each section and leaves the shared dimmer', () => {
  const ch = make([bar], { change: 'brightness' });
  assert.equal(ch.lights.length, 4);
  const look = base([200, 0, ...Array(4).fill([255, 100, 0, 50]).flat()]);
  const out = at(ch, 0.6, [bar], look);
  assert.equal(out[0], 200);
  assert.deepEqual(out.slice(2, 14), [0, 0, 0, 0, 255, 100, 0, 50, 0, 0, 0, 0]);
});

test('light bar sections: brightness + colour opens the shared dimmer once and blends in evenly', () => {
  const ch = make([bar], { colors: ['#00ff00'] });
  assert.deepEqual(at(ch, 0.1, [bar]).slice(0, 10), [255, 0, 0, 255, 0, 0, 0, 0, 0, 0]);
  assert.equal(at(ch, 0.1, [bar], undefined, 0.5)[0], 128);
});

test('a light with no dimmer: scales its colour, or runs in white over nothing', () => {
  const rgb = [{ id: 'r', name: 'r', profile: 'rgb', address: 1 }];
  const ch = make(rgb, { change: 'brightness', pattern: 'blink' });
  assert.deepEqual(at(ch, 0.1, rgb).slice(0, 3), [255, 255, 255]);
  assert.deepEqual(at(ch, 0.1, rgb, base([200, 0, 50])).slice(0, 3), [200, 0, 50]);
  assert.deepEqual(at(ch, 0.6, rgb, base([200, 0, 50])).slice(0, 3), [0, 0, 0]);
});

test('another channel moves only that channel', () => {
  const movers = [{ id: 'm', name: 'm', profile: 'mover', address: 1 }];
  assert.deepEqual(chaseParams(movers), ['Pan', 'Tilt', 'Strobe']);
  const ch = make(movers, { change: 'channel', param: 'Pan', pattern: 'blink', lo: 0.2, hi: 0.6 });
  assert.deepEqual(at(ch, 0.1, movers).slice(0, 4), [153, 0, 0, 0]);
  assert.deepEqual(at(ch, 0.6, movers).slice(0, 4), [51, 0, 0, 0]);
});

test('patterns fill a whole grid for any number of lights and colours', () => {
  for (const [k, p] of Object.entries(PATTERNS)) for (const change of p.for) for (const n of [1, 2, 3, 8]) for (const m of [1, 2, 5]) {
    const g = patternGrid(k, n, change, Array.from({ length: m }, (_, i) => `#00000${i + 1}`));
    assert.ok(g.length >= 1 && g.every((r) => r.length === n && r.every((v) => (change === 'both' || change === 'colour' ? v === null || /^#/.test(v) : v === 0 || v === 1))), `${k} ${change} ${n} ${m}`);
  }
  assert.deepEqual(patternGrid('move', 3, 'colour', ['a', 'b']), [['a', 'b', 'a'], ['b', 'a', 'b']]);
});

test('a grid edited by hand survives adding, removing and reordering lights, and changing what it does', () => {
  const ch = make(pars, { change: 'brightness' });
  ch.pattern = 'custom'; ch.grid = [[1, 1, 0], [0, 0, 1]];
  setLights(ch, [{ fx: 'c' }, { fx: 'a' }, { fx: 'new' }]);
  assert.deepEqual(ch.grid, [[0, 1, 0], [1, 0, 0]]);
  setChange(ch, 'both');
  assert.deepEqual(ch.grid, [[null, '#ffffff', null], ['#ffffff', null, null]]);
  swapColour(ch, 0, '#123456');
  assert.deepEqual(ch.grid[0], [null, '#123456', null]);
  setChange(ch, 'looks'); setChange(ch, 'brightness');
  assert.deepEqual(ch.grid, [[0, 1, 0], [1, 0, 0]]);
});

test('missing lights and damaged data are skipped, and saving keeps the chase as it is', () => {
  const ch = make(pars, { colors: ['#ff0000'] });
  assert.ok(at(ch, 0.6, [pars[0]]).every((v) => Number.isFinite(v)));
  assert.ok(at({ ...ch, grid: [[], null, ['zz']] }, 0.6, pars).every((v) => v === 0 || v === 255));
  const show = { chases: [{ ...ch, change: 'channel', param: 'Pan & "Tilt"' }] };
  assert.deepEqual(tidyShow(JSON.parse(JSON.stringify(show))), show);
});

test('twinkle and ramp change brightness only', () => {
  for (const type of ['twinkle', 'ramp']) {
    const e = { ...newEffect('e', 'E', type), beats: 1, bpm: 120, duty: 0.5 };
    const seen = new Set();
    for (let t = 0; t < 4; t += 0.05) { const l = base([200, 1, 2, 3, 200, 1, 2, 3]); applyEffect(l, e, t, 1, pars.slice(0, 2)); assert.deepEqual([...l.slice(1, 4)], [1, 2, 3]); assert.ok(l[0] >= 0 && l[0] <= 200.001); seen.add(Math.round(l[0])); }
    assert.ok(seen.size > 5, type);
  }
});
