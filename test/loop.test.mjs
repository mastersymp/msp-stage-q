import test from 'node:test';
import assert from 'node:assert';
import { loopCount, loopState, loopTime, loopTotal, loopLabel } from '../renderer/loop.js';
import { buildRemoteState } from '../renderer/remote-state.js';
import { liveLoop, livePos, loopText } from '../remote/core.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≈ ${b}`);

test('loop count: off = once, blank = until stopped, N = N times', () => {
  assert.strictEqual(loopCount({}), 1);
  assert.strictEqual(loopCount({ loop: false, loopTimes: 4 }), 1);
  assert.strictEqual(loopCount({ loop: true }), Infinity);
  assert.strictEqual(loopCount({ loop: true, loopTimes: 0 }), Infinity);
  assert.strictEqual(loopCount({ loop: true, loopTimes: 3 }), 3);
  assert.strictEqual(loopCount({ loop: true, loopTimes: 2.7 }), 2);
});

test('loop state wraps back to the start point and counts passes', () => {
  const run = { offset: 10, pass: 0, loopStart: 10, end: 20, count: 3 };
  assert.deepStrictEqual(loopState(run, 4), { pos: 14, pass: 0, done: false });
  const s = loopState(run, 12);
  near(s.pos, 12); assert.strictEqual(s.pass, 1); assert.strictEqual(s.done, false);
  const t = loopState(run, 25.5);
  near(t.pos, 15.5); assert.strictEqual(t.pass, 2);
  assert.deepStrictEqual(loopState(run, 30), { pos: 20, pass: 2, done: true });
  // until stopped: keeps going
  const inf = loopState({ ...run, count: Infinity }, 1000.25);
  near(inf.pos, 10.25); assert.strictEqual(inf.pass, 100);
  // not looping: holds at the end
  assert.deepStrictEqual(loopState({ ...run, count: 1 }, 50), { pos: 20, pass: 0, done: true });
  // started mid-song in pass 1 (after a seek)
  const m = loopState({ offset: 18, pass: 1, loopStart: 10, end: 20, count: 3 }, 5);
  near(m.pos, 13); assert.strictEqual(m.pass, 2);
});

test('loop time and total drive the fades', () => {
  const run = { loopStart: 10, end: 20, count: 3 };
  assert.strictEqual(loopTime(run, 15, 0), 5);
  assert.strictEqual(loopTime(run, 15, 2), 25);
  assert.strictEqual(loopTotal(run), 30);
  assert.strictEqual(loopTotal({ ...run, count: Infinity }), Infinity);
  assert.strictEqual(loopTotal({ ...run, count: 1 }), 10);
});

test('loop labels', () => {
  assert.strictEqual(loopLabel(1, 0), '');
  assert.strictEqual(loopLabel(4, 1), '↻ 2/4');
  assert.strictEqual(loopLabel(Infinity, 2), '↻ 3');
});

test('remote gets loop info and keeps the timer wrapping between updates', () => {
  const show = { cues: [{ id: 'a', number: '1', name: 'Vamp', type: 'audio', duration: 30, startAt: 10, endAt: 20, events: [] }], live: {} };
  const st = buildRemoteState({
    show, standbyId: 'a', waits: [], liveOn: new Set(), labelOf: () => '', colorOf: () => '#000000',
    runs: [{ cueId: 'a', pos: 19, end: 20, paused: false, loopStart: 10, loopsLeft: 2, pass: 0 }, { cueId: 'b', pos: 3, end: 9, paused: false, loopsLeft: 0 }],
  });
  assert.deepStrictEqual(st.runs[0], { id: 'a', pos: 19, end: 20, paused: false, loopStart: 10, pass: 0, loopsLeft: 2 });
  assert.strictEqual(st.runs[1].loopsLeft, undefined);
  const r = st.runs[0];
  const l = liveLoop(r, 0, 3000); // 3 s later: 1 s to the end, then 2 s into the next pass
  near(l.pos, 12); assert.strictEqual(l.pass, 1);
  assert.strictEqual(loopText(r, l.pass), '↻ 2/3');
  assert.strictEqual(livePos(r, 0, 60000), 20); // past the last pass: holds at the end
  assert.strictEqual(loopText({ ...r, loopsLeft: -1 }, 4), '↻ 5');
  near(livePos({ ...r, loopsLeft: -1 }, 0, 61000), 10); // 62 s: 1 to end + 61 → 6 passes + 1 s
  assert.strictEqual(livePos(st.runs[1], 0, 60000), 9);
});
