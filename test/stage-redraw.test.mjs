// The stage views only keep drawing every frame when the look moves by itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import { stageAnimates } from '../renderer/stage.js';

const frame = (vals) => { const f = new Uint8Array(512); for (const [i, v] of Object.entries(vals)) f[i] = v; return f; };
const par = { id: 'p', name: 'Par', profile: 'drgb', address: 1, stage: { x: 0.5, y: 0.1, shape: 'par' } };
const mover = { id: 'm', name: 'Mover', profile: 'mover', address: 10, stage: { x: 0.3, y: 0.1, shape: 'moverbeam' } };

test('a still look does not animate', () => {
  assert.equal(stageAnimates([par], frame({ 0: 255, 1: 255 })), false);
  assert.equal(stageAnimates([par, mover], frame({ 0: 255, 1: 255, 9: 128, 11: 255, 12: 255 })), false);
});

test('a strobing fixture animates, even between flashes', () => {
  assert.equal(stageAnimates([mover], frame({ 11: 255, 12: 255, 16: 200 })), true);
});

test('lasers, derbies and hazers animate when on', () => {
  const laser = { ...par, stage: { ...par.stage, shape: 'laser' } };
  assert.equal(stageAnimates([laser], frame({ 0: 255, 1: 255 })), true);
  assert.equal(stageAnimates([laser], frame({})), false);
});

test('fixtures not on the stage are ignored', () => {
  assert.equal(stageAnimates([{ ...par, stage: null }], frame({ 0: 255 })), false);
});
