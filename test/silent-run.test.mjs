// Lighting cues with a length: a run with no sound that keeps its own time.
import test from 'node:test';
import assert from 'node:assert/strict';
import { AudioEngine } from '../renderer/audio.js';
import { cueLength, buildRemoteState } from '../renderer/remote-state.js';

const engine = () => Object.assign(Object.create(AudioEngine.prototype), { ctx: { currentTime: 0 } }); // no Web Audio needed (or wanted) for these
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const near = (a, b, tol = 0.04) => assert.ok(Math.abs(a - b) <= tol, `${a} is not near ${b}`);

test('plays for its length, then ends once', async () => {
  const a = engine(), ends = [];
  const run = a.startSilent({ id: 'l' }, 0.2, 0, (r, why) => ends.push(why));
  await sleep(100);
  near(a.position(run), 0.1);
  await sleep(200);
  assert.deepEqual(ends, ['ended']);
  assert.equal(a.position(run), 0.2);
});

test('pause holds the place, resume carries on, seek moves it', async () => {
  const a = engine(), ends = [];
  const run = a.startSilent({ id: 'l' }, 0.3, 0, (r, why) => ends.push(why));
  await sleep(50);
  a.pause(run);
  const p = a.position(run);
  await sleep(350);
  assert.equal(a.position(run), p);
  assert.deepEqual(ends, []);
  a.seek(run, 0.2);
  assert.equal(a.position(run), 0.2);
  a.resume(run);
  await sleep(150);
  assert.deepEqual(ends, ['ended']);
});

test('stop ends it at once, even with a fade, and only once', async () => {
  const a = engine(), ends = [];
  const run = a.startSilent({ id: 'l' }, 0.1, 0, (r, why) => ends.push(why));
  a.stop(run, 3); a.stop(run, 0);
  await sleep(150);
  assert.deepEqual(ends, ['stopped']);
});

test('loops, and End loop finishes the time it is on', async () => {
  const a = engine(), ends = [];
  const run = a.startSilent({ id: 'l', loop: true }, 0.1, 0, (r, why) => ends.push(why));
  await sleep(250);
  assert.equal(a.state(run).pass, 2);
  assert.deepEqual(ends, []);
  assert.equal(a.endLoop(run), true);
  await sleep(100);
  assert.deepEqual(ends, ['ended']);
});

test('a new length applies while it plays', async () => {
  const a = engine(), ends = [];
  const run = a.startSilent({ id: 'l' }, 10, 5, (r, why) => ends.push(why));
  assert.equal(a.setLength(run, 3), false); // already past it
  assert.equal(a.setLength(run, 5.1), true);
  await sleep(150);
  assert.deepEqual(ends, ['ended']);
});

test('the remote gets the length of a lighting cue, or its fade when it has none', () => {
  assert.equal(cueLength({ type: 'light', fade: 2, length: 90 }), 90);
  assert.equal(cueLength({ type: 'light', fade: 2 }), 2);
  assert.equal(cueLength({ type: 'stop', fade: 2, length: 90 }), 2);
  const st = buildRemoteState({ show: { cues: [{ id: 'a', type: 'light', fade: 2, length: 90 }, { id: 'b', type: 'light', fade: 2 }] } });
  assert.deepEqual(st.cues.map((c) => c.timed), [true, undefined]);
});
