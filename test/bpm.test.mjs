import test from 'node:test';
import assert from 'node:assert/strict';
import { detectBpm } from '../renderer/bpm.js';

// A drum-like click track: a short decaying burst on every beat (louder on the downbeat), with a quiet hum under it.
function clicks(bpm, seconds, sr = 22050, offset = 0.2, swing = 0) {
  const x = new Float32Array(Math.floor(seconds * sr));
  for (let i = 0; i < x.length; i++) x[i] = 0.02 * Math.sin((i / sr) * 2 * Math.PI * 110);
  const beat = 60 / bpm;
  for (let k = 0, t = offset; t < seconds; k++, t = offset + k * beat + (k % 2 ? swing : 0)) {
    const a = Math.floor(t * sr), amp = k % 4 === 0 ? 1 : 0.6;
    for (let i = 0; i < sr * 0.05 && a + i < x.length; i++) x[a + i] += amp * Math.exp(-i / (sr * 0.008)) * Math.sin(i * 0.9);
  }
  return x;
}

for (const bpm of [92, 120, 128, 140]) {
  test(`finds ${bpm} BPM`, () => {
    const r = detectBpm([clicks(bpm, 30)], 22050);
    assert.ok(r, 'no result');
    assert.ok(Math.abs(r.bpm - bpm) <= 1, `got ${r.bpm}`);
  });
}

test('very fast songs may come out at half time (the ×2 button fixes that)', () => {
  const r = detectBpm([clicks(174, 30)], 22050);
  assert.ok(Math.abs(r.bpm - 174) <= 1 || Math.abs(r.bpm - 87) <= 1, `got ${r.bpm}`);
});

test('finds where the first beat is', () => {
  const r = detectBpm([clicks(120, 30, 22050, 0.35)], 22050);
  const beat = 0.5;
  const off = ((r.firstBeat - 0.35) % beat + beat) % beat;
  assert.ok(off < 0.03 || beat - off < 0.03, `first beat ${r.firstBeat}`);
});

test('silence or a very short file gives no tempo', () => {
  assert.equal(detectBpm([new Float32Array(22050 * 10)], 22050), null);
  assert.equal(detectBpm([clicks(120, 2)], 22050), null);
});
