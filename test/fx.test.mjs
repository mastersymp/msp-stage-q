import test from 'node:test';
import assert from 'node:assert/strict';
import { chaseLevels, applyEffect, applyTimelineLayers, blockFades, tapTempo, newChase, newEffect } from '../renderer/fx.js';

const fixtures = [
  { id: 'a', name: 'A', profile: 'drgb', address: 1 },
  { id: 'b', name: 'B', profile: 'drgb', address: 5 },
  { id: 'c', name: 'C', profile: 'drgb', address: 9 },
];
const scenes = new Map([
  ['s1', { id: 's1', values: { a: { 0: 255 } } }],
  ['s2', { id: 's2', values: { b: { 0: 255 } } }],
  ['s3', { id: 's3', values: { c: { 0: 255 } } }],
]);
const lv = (arr) => Object.fromEntries(arr);

test('chase steps at bpm and owns all its channels', () => {
  const ch = { ...newChase('c', 'C'), steps: ['s1', 's2', 's3'], bpm: 120 }; // 0.5 s per step
  assert.deepEqual(lv(chaseLevels(ch, 0.1, scenes, fixtures)), { 0: 255, 4: 0, 8: 0 });
  assert.deepEqual(lv(chaseLevels(ch, 0.6, scenes, fixtures)), { 0: 0, 4: 255, 8: 0 });
  assert.deepEqual(lv(chaseLevels(ch, 1.6, scenes, fixtures)), { 0: 255, 4: 0, 8: 0 }); // wraps
});

test('chase crossfade and bounce', () => {
  const ch = { ...newChase('c', 'C'), steps: ['s1', 's2', 's3'], bpm: 120, fade: 1 };
  const mid = lv(chaseLevels(ch, 0.75, scenes, fixtures));
  assert.equal(mid[0], 127.5); assert.equal(mid[4], 127.5);
  const b = { ...ch, fade: 0, mode: 'bounce' };
  const seq = [0, 1, 2, 3, 4, 5].map((k) => { const l = lv(chaseLevels(b, k * 0.5 + 0.1, scenes, fixtures)); return [0, 4, 8].findIndex((a) => l[a] === 255); });
  assert.deepEqual(seq, [0, 1, 2, 1, 0, 1]);
});

test('tap tempo uses the global bpm when asked', () => {
  const ch = { ...newChase('c', 'C'), steps: ['s1', 's2'], bpm: 60, useTempo: true };
  assert.equal(lv(chaseLevels(ch, 0.6, scenes, fixtures, 120))[4], 255);
});

test('strobe and rainbow effects', () => {
  const look = new Float32Array(512); look[0] = 200;
  const st = { ...newEffect('e', 'S', 'strobe'), bpm: 60, beats: 1, duty: 0.5, fixtures: ['a'] };
  assert.equal(applyEffect(Float32Array.from(look), st, 0.25, 1, fixtures)[0], 200);
  assert.equal(applyEffect(Float32Array.from(look), st, 0.75, 1, fixtures)[0], 0);
  const rb = { ...newEffect('r', 'R', 'rainbow'), bpm: 60, beats: 1 };
  const out = applyEffect(new Float32Array(512), rb, 0, 1, fixtures);
  assert.equal(out[1], 255); assert.equal(out[0], 255); // red at hue 0, dimmer full
  assert.notEqual(out[5], 255); // fixture B offset in hue
});

test('timeline layers only run inside their block', () => {
  const ch = { ...newChase('c', 'C'), steps: ['s1', 's2'], bpm: 120 };
  const ctx = { chasesById: new Map([['c', ch]]), effectsById: new Map(), scenesById: scenes, fixtures };
  const ev = [{ kind: 'chase', refId: 'c', time: 10, length: 4, fade: 0 }];
  assert.equal(applyTimelineLayers(new Float32Array(512), ev, 9, ctx)[0], 0);
  assert.equal(applyTimelineLayers(new Float32Array(512), ev, 10.1, ctx)[0], 255);
  assert.equal(applyTimelineLayers(new Float32Array(512), ev, 14.1, ctx)[0], 0);
});

test('tap tempo', () => {
  let s = { taps: [] };
  for (const t of [0, 500, 1000, 1500]) s = tapTempo(s.taps, t);
  assert.equal(s.bpm, 120);
  assert.equal(tapTempo(s.taps, 6000).bpm, null); // reset after a gap
});

import { applyChase } from '../renderer/fx.js';

test('a colour effect does not override a dimmer that is set, but opens one that is off', () => {
  const fixtures = [{ id: 'a', profile: 'drgb', address: 1 }];
  const ef = { ...newEffect('e', 'Rainbow', 'rainbow'), dimmerFull: true };
  const look = new Float32Array(512); look[0] = 128; // base dimmer 50%
  applyEffect(look, ef, 0, 1, fixtures, 120);
  assert.equal(look[0], 128);
  const dark = new Float32Array(512);
  applyEffect(dark, ef, 0, 1, fixtures, 120);
  assert.equal(dark[0], 255);
});

test('a colour-only chase keeps the base dimmer and only lifts a dimmer that is off', () => {
  const fixtures = [{ id: 'a', profile: 'drgb', address: 1 }];
  const scenes = new Map([['r', { id: 'r', values: { a: { 1: 255, 2: 0, 3: 0 } } }], ['g', { id: 'g', values: { a: { 1: 0, 2: 255, 3: 0 } } }]]);
  const ch = { ...newChase('c', 'RG'), steps: ['r', 'g'], dimmerUp: true };
  const look = new Float32Array(512); look[0] = 100; look[1] = 0; look[2] = 255; // base: green, dimmer 100
  applyChase(look, ch, 0, 1, scenes, fixtures, 120);
  assert.deepEqual([...look.slice(0, 4)], [100, 255, 0, 0]); // chase colour, base dimmer kept
  const dark = new Float32Array(512);
  applyChase(dark, ch, 0, 1, scenes, fixtures, 120);
  assert.equal(dark[0], 255);
  const plain = new Float32Array(512);
  applyChase(plain, { ...ch, dimmerUp: false }, 0, 1, scenes, fixtures, 120);
  assert.equal(plain[0], 0);
});

import { tempoOf } from '../renderer/fx.js';
test('Follow BPM makes every chase / effect use the master BPM', () => {
  assert.equal(tempoOf({ bpm: 90, useTempo: false }, 128, false), 90);
  assert.equal(tempoOf({ bpm: 90, useTempo: true }, 128, false), 128);
  assert.equal(tempoOf({ bpm: 90, useTempo: false }, 128, true), 128);
});

test('a timeline block has its own fade in and fade out; one fade time still means both', () => {
  const ch = { ...newChase('c', 'C'), steps: ['s1'], fade: 0 };
  const ctx = { chasesById: new Map([['c', ch]]), effectsById: new Map(), scenesById: scenes, fixtures, bpm: 120 };
  const at = (ev, t) => Math.round(applyTimelineLayers(new Float32Array(512), [{ kind: 'chase', refId: 'c', time: 0, length: 10, ...ev }], t, ctx)[0]);
  assert.deepEqual([1, 5, 9].map((t) => at({ fade: 2 }, t)), [128, 255, 128]);
  assert.deepEqual([1, 5, 9].map((t) => at({ fade: 4, fadeOut: 0 }, t)), [64, 255, 255]);
  assert.deepEqual([1, 5, 9].map((t) => at({ fade: 0, fadeOut: 2 }, t)), [255, 255, 128]);
  assert.deepEqual(blockFades({ fade: 2 }), { fadeIn: 2, fadeOut: 2, linked: true });
  assert.deepEqual(blockFades({ fade: 2, fadeOut: 0 }), { fadeIn: 2, fadeOut: 0, linked: false });
});

test('effects run left to right as the lights stand on the stage, not in Patch order', () => {
  const at = (id, address, x) => ({ id, profile: 'dimmer', address, stage: { x, y: 0.2 } });
  const rig = [at('right', 1, 0.9), at('left', 2, 0.1), at('middle', 3, 0.5)];
  const sweep = { ...newEffect('s', 'Sweep', 'sweep'), bpm: 60, beats: 4 };
  const brightest = (t, fixtures) => { const look = new Float32Array(512).fill(255, 0, 3); applyEffect(look, sweep, t, 1, fixtures, 120); return look.indexOf(Math.max(...look.slice(0, 3))); };
  assert.deepEqual([0.9, 2, 3.1].map((t) => brightest(t, rig)), [1, 2, 0]);
  const two = (t) => { const look = new Float32Array(512).fill(255, 0, 3); applyEffect(look, { ...sweep, fixtures: ['right', 'left'] }, t, 1, rig, 120); return look[1] > look[0] ? 'left' : 'right'; };
  assert.deepEqual([0.9, 3.1].map(two), ['left', 'right'], 'also with only some lights ticked');
  assert.deepEqual(rig.map((f) => f.id), ['right', 'left', 'middle'], 'the Patch list itself stays as it is');
});
