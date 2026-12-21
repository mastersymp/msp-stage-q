import test from 'node:test';
import assert from 'node:assert/strict';
import { buildChasePreset, buildEffectPreset, fixtureValues, CHASE_PRESETS, EFFECT_PRESETS } from '../renderer/presets.js';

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

test('every chase preset builds with steps', () => {
  for (const p of CHASE_PRESETS) {
    const r = buildChasePreset(p.key, { fixtures, scenes: [], uid });
    assert.ok(r.chase.steps.length >= 2, p.key);
    for (const id of r.chase.steps) assert.ok(r.scenes.some((s) => s.id === id), p.key);
  }
});

test('one-at-a-time goes left to right and reuses scenes the second time', () => {
  const r = buildChasePreset('step', { fixtures, scenes: [], uid });
  assert.deepEqual(r.chase.steps.map((id) => Object.keys(r.scenes.find((s) => s.id === id).values)[0]), ['b', 'c', 'a']);
  const again = buildChasePreset('step', { fixtures, scenes: r.scenes, uid });
  assert.equal(again.scenes.length, 0);
  assert.deepEqual(again.chase.steps, r.chase.steps);
});

test('every effect preset builds', () => {
  for (const p of EFFECT_PRESETS) {
    const e = buildEffectPreset(p.key, { uid, bpm: 128 });
    assert.equal(e.type, p.type); assert.equal(e.bpm, 128); assert.equal(e.name, p.name);
  }
});

import { fixtureChannels } from '../renderer/engine.js';
const chName = (f, i) => fixtureChannels(f)[i];

test('colour chase presets only set colour; intensity presets only set dimmers', () => {
  const rig = [
    { id: 'a', name: 'Par A', profile: 'drgb', address: 1, stage: { x: 0.1 } },
    { id: 'b', name: 'Par B', profile: 'drgb', address: 5, stage: { x: 0.9 } },
  ];
  for (const p of CHASE_PRESETS) {
    const r = buildChasePreset(p.key, { fixtures: rig, scenes: [], uid });
    for (const sc of r.scenes) for (const [fid, vals] of Object.entries(sc.values)) {
      const f = rig.find((x) => x.id === fid);
      for (const i of Object.keys(vals)) {
        const n = chName(f, Number(i));
        if (p.kind === 'colour') assert.notEqual(n, 'Dimmer', `${p.key}: ${sc.name}`);
        else assert.equal(n, 'Dimmer', `${p.key}: ${sc.name}`);
      }
    }
    assert.equal(!!r.chase.dimmerUp, p.kind === 'colour', p.key);
  }
});
