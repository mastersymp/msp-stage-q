import test from 'node:test';
import assert from 'node:assert/strict';
import { sameLook, newLookName, withDraftAsLook } from '../renderer/look-draft.js';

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
  const out = withDraftAsLook(show, { ...red, values: {} });
  assert.deepEqual(out.scenes.map((s) => s.name), ['Red', 'Red (unsaved changes)', 'Green']);
  assert.deepEqual(out.scenes[0], red);
  assert.equal(new Set(out.scenes.map((s) => s.id)).size, 3);
  assert.deepEqual(show, was);
  assert.equal(withDraftAsLook(show, null), show);
});
