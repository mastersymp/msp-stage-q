import test from 'node:test';
import assert from 'node:assert/strict';
import { sameLook, sameItem, newLookName, withDraft } from '../renderer/look-draft.js';

const red = { id: 'r', name: 'Red', color: '#f00', values: { a: { 0: 255, 1: 0 } } };

test('a look counts as changed when a value, a light, its name or its colour differs', () => {
  assert.ok(sameLook(red, structuredClone(red)));
  assert.ok(sameLook(red, { ...red, values: { a: { 1: 0, 0: 255 }, b: {} } })); // order, and a light with nothing set
  assert.ok(sameLook({ ...red, values: undefined }, { ...red, values: {} }));
  assert.ok(!sameLook(red, { ...red, values: { a: { 0: 255, 1: 1 } } }));
  assert.ok(!sameLook(red, { ...red, values: { a: { 0: 255 } } })); // 0 isn't the same as not in the look
  assert.ok(!sameLook(red, { ...red, values: { ...red.values, b: { 0: 0 } } }));
  assert.ok(!sameLook(red, { ...red, name: 'Pink' }));
  assert.ok(!sameLook(red, { ...red, color: '#0f0' }));
});

test('a new look takes the name typed for it, or the first free "copy"', () => {
  assert.equal(newLookName({ ...red, name: 'Pink' }, red, [red]), 'Pink');
  assert.equal(newLookName(red, red, [red]), 'Red copy');
  assert.equal(newLookName(red, red, [red, { name: 'Red copy' }]), 'Red copy 2');
});

test('a backup keeps the look as it was and adds the unsaved changes beside it', () => {
  const show = { scenes: [red, { id: 'g', name: 'Green' }] }, was = structuredClone(show);
  const out = withDraft(show, { kind: 'scenes', item: { ...red, values: {} } });
  assert.deepEqual(out.scenes.map((s) => s.name), ['Red', 'Red (unsaved changes)', 'Green']);
  assert.deepEqual(out.scenes[0], red);
  assert.equal(new Set(out.scenes.map((s) => s.id)).size, 3);
  assert.deepEqual(show, was);
  assert.equal(withDraft(show, null), show);
});

test('a chase or effect counts as changed when anything it does differs', () => {
  const ch = { id: 'c', name: 'Run', color: '#f00', steps: [], bpm: 120, fade: 0, mode: 'loop', change: 'colour', lights: [{ fx: 'a' }], pattern: 'each', colors: ['#ff0000'], grid: [['#ff0000', null]] };
  assert.ok(sameItem('chases', ch, structuredClone(ch)));
  assert.ok(sameItem('chases', ch, { ...ch, speed: 1 })); // a speed knob put back to 1x
  assert.ok(!sameItem('chases', ch, { ...ch, speed: 2 }));
  assert.ok(!sameItem('chases', ch, { ...ch, grid: [['#ff0000', '#ff0000']] }));
  assert.ok(!sameItem('chases', ch, { ...ch, grid: [...ch.grid, [null, null]] }));
  assert.ok(!sameItem('chases', ch, { ...ch, lights: [{ fx: 'a', sec: 0 }] }));
  const ef = { id: 'e', name: 'Pulse', color: '#f00', type: 'pulse', fixtures: ['a', 'b'], bpm: 120, colors: ['#ff0000', '#0000ff'] };
  assert.ok(sameItem('effects', ef, { ...ef, depth: 1, spread: 1, duty: 0.5 }));
  assert.ok(!sameItem('effects', ef, { ...ef, depth: 0 }));
  assert.ok(!sameItem('effects', ef, { ...ef, fixtures: ['a'] }));
  assert.ok(!sameItem('effects', ef, { ...ef, colors: ['#ff0000', '#00ff00'] }));
});

test('a backup adds an unsaved chase to the chases, and leaves the looks alone', () => {
  const show = { scenes: [red], chases: [{ id: 'c', name: 'Run', bpm: 120 }], effects: [] };
  const out = withDraft(show, { kind: 'chases', item: { id: 'c', name: 'Run', bpm: 90 } });
  assert.deepEqual(out.chases.map((c) => `${c.name} ${c.bpm}`), ['Run 120', 'Run (unsaved changes) 90']);
  assert.equal(out.scenes, show.scenes);
  assert.equal(show.chases.length, 1);
});
