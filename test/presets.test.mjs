import test from 'node:test';
import assert from 'node:assert/strict';
import { buildChasePreset, buildEffectPreset, buildScenePreset, fixtureValues, CHASE_PRESETS, EFFECT_PRESETS, SCENE_PRESETS } from '../renderer/presets.js';

let n = 0; const uid = (p) => `${p}${n++}`;
const fixtures = [
  { id: 'a', name: 'Par A', profile: 'drgb', address: 1, stage: { x: 0.7 } },
  { id: 'b', name: 'Par B', profile: 'drgb', address: 5, stage: { x: 0.2 } },
  { id: 'c', name: 'Dim', profile: 'dimmer', address: 9, stage: { x: 0.5 } },
];

test('colour values: rgb set and dimmer up', () => {
  assert.deepEqual(fixtureValues(fixtures[0], '#ff8000'), { 0: 255, 1: 255, 2: 128, 3: 0 });
  assert.deepEqual(fixtureValues(fixtures[2], '#0000ff'), { 0: 255 });
});

const movers = [{ id: 'm1', name: 'M1', profile: 'mover', address: 20 }, { id: 'm2', name: 'M2', profile: 'mover', address: 30 }];
const unique = (list) => assert.equal(new Set(list.map((p) => p.key)).size, list.length);

test('every chase preset builds straight from the lights', () => {
  unique(CHASE_PRESETS);
  for (const p of CHASE_PRESETS) {
    const ch = buildChasePreset(p.key, { fixtures: [...fixtures, ...movers], uid });
    assert.ok(ch.grid.length >= 2, p.key);
    assert.deepEqual(ch.steps, []);
    for (const row of ch.grid) assert.equal(row.length, ch.lights.length, p.key);
    assert.ok(ch.grid.some((row) => row.some(Boolean)), p.key);
  }
  assert.equal(buildChasePreset('pansway', { fixtures, uid }), null); // no moving heads
  assert.equal(buildChasePreset('rgb', { fixtures: [], uid }), null);
});

test('one-at-a-time goes left to right', () => {
  const ch = buildChasePreset('step', { fixtures, uid });
  assert.deepEqual(ch.lights.map((l) => l.fx), ['b', 'c', 'a']);
  assert.deepEqual(ch.grid, [[1, 0, 0], [0, 1, 0], [0, 0, 1]]);
});

test('every scene preset sets colour and dimmer, with each bar section its own colour', () => {
  unique(SCENE_PRESETS);
  const bar = { id: 'bar', name: 'Bar', profile: 'custom', address: 40, channels: ['Dimmer', 'Red', 'Green', 'Blue', 'Red', 'Green', 'Blue'] };
  for (const p of SCENE_PRESETS) {
    const sc = buildScenePreset(p.key, { fixtures: [...fixtures, bar], uid });
    assert.equal(Object.keys(sc.values).length, 4, p.key);
    for (const v of Object.values(sc.values)) for (const x of Object.values(v)) assert.ok(Number.isInteger(x) && x >= 0 && x <= 255, `${p.key} ${x}`);
    assert.ok(sc.values.a[0] > 0, p.key);
  }
  const v = buildScenePreset('red-blue', { fixtures: [bar], uid }).values.bar;
  assert.deepEqual(v, { 0: 255, 1: 255, 2: 0, 3: 0, 4: 0, 5: 0, 6: 255 });
  assert.equal(buildScenePreset('sunset', { fixtures: [], uid }), null);
});

test('every effect preset builds', () => {
  for (const p of EFFECT_PRESETS) {
    const e = buildEffectPreset(p.key, { uid, bpm: 128 });
    assert.equal(e.type, p.type); assert.equal(e.bpm, 128); assert.equal(e.name, p.name);
  }
});

test('effect preset keys are unique', () => unique(EFFECT_PRESETS));
