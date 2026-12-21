import test from 'node:test';
import assert from 'node:assert/strict';
import { tapTempo } from '../renderer/tempo.js';

const run = (times) => { let s = { taps: [] }; for (const t of times) s = tapTempo(s.taps, t); return s; };

test('steady taps give the tempo', () => {
  assert.equal(run([0, 500, 1000, 1500]).bpm, 120);
  assert.equal(run([0, 600, 1200, 1800, 2400]).bpm, 100);
});

test('one tap is not a tempo', () => {
  assert.equal(tapTempo([], 1000).bpm, null);
});

test('a pause starts a new sequence', () => {
  const s = run([0, 500, 1000, 1500]);
  const r = tapTempo(s.taps, 5000);
  assert.equal(r.bpm, null);
  assert.deepEqual(r.taps, [5000]);
});

test('a stray tap far off the rhythm restarts from the tap before it', () => {
  const s = run([0, 500, 1000, 1500]);
  const r = tapTempo(s.taps, 1600); // 100 ms after the last: a double tap
  assert.deepEqual(r.taps, [1500, 1600]);
  const r2 = tapTempo(r.taps, 1700);
  assert.equal(r2.bpm, 600 > 300 ? 300 : 600); // clamped to 300 BPM
});

test('small wobbles are evened out (highest and lowest gap left out)', () => {
  const s = run([0, 480, 1000, 1490, 2010, 2500]);
  assert.ok(Math.abs(s.bpm - 120) < 2, String(s.bpm));
});

test('stays in 20-300 BPM', () => {
  assert.equal(run([0, 1900]).bpm, 31.6);
  assert.equal(run([0, 100, 200]).bpm, 300);
});
