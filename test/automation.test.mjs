import test from 'node:test';
import assert from 'node:assert/strict';
import { SILENT, addDip, addPoint, applyLightAuto, autoParams, autoTargets, clampPointTime, hasLightAuto, laneName, valueAt, volAutoGain, volumeGainAt } from '../renderer/automation.js';
import { AudioEngine, dbToGain } from '../renderer/audio.js';

const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`);

test('a line holds its ends and is straight between points', () => {
  const pts = [{ t: 2, v: 1 }, { t: 4, v: 0 }];
  assert.equal(valueAt(pts, 0), 1);
  assert.equal(valueAt(pts, 3), 0.5);
  assert.equal(valueAt(pts, 9), 0);
  assert.equal(valueAt([], 1), null);
});

test('volume automation sits on top of the cue volume', () => {
  const pts = [{ t: 0, db: 0 }, { t: 10, db: -12 }, { t: 20, db: SILENT }];
  near(volumeGainAt(1, pts, 0), 1);
  near(volumeGainAt(dbToGain(-6), pts, 10), dbToGain(-18));
  assert.equal(volumeGainAt(1, pts, 20), 0);
  assert.equal(volumeGainAt(0.7, [], 5), 0.7);
  near(volumeGainAt(dbToGain(6), [{ t: 0, db: 12 }], 0), dbToGain(12)); // never above the top of the line
  for (let t = 1; t <= 20; t++) assert.ok(volAutoGain(pts, t) < volAutoGain(pts, t - 1));
});

test('points stay in order and apart; a dip comes back to the line', () => {
  const pts = [{ t: 1, v: 1 }, { t: 5, v: 1 }];
  assert.equal(addPoint(pts, { t: 3, v: 0 }), 1);
  assert.equal(addPoint(pts, { t: 3.001, v: 0.5 }), 1);
  assert.equal(pts.length, 3);
  assert.equal(clampPointTime(pts, 1, 9, 60), 4.99);
  const dip = addDip(pts, { t: 2, hold: 2, ramp: 1, duration: 60, make: (t, low) => ({ t, v: low ? 0.25 : 1 }) });
  assert.deepEqual(dip.map((p) => p.t), [1, 2, 3, 5, 6]);
  assert.equal(valueAt(dip, 4), 0.25);
  assert.equal(valueAt(dip, 30), 1);
});

const rig = [
  { id: 'a', name: 'Par 1', profile: 'drgb', address: 1 },
  { id: 'b', name: 'Par 2', profile: 'drgb', address: 5 },
  { id: 'c', name: 'Mover', profile: 'mover', address: 20 },
];

test('brightness scales the lights it is on; a channel line sets that channel', () => {
  const look = () => new Float32Array(512).fill(200);
  const half = [{ t: 0, v: 0.5 }];
  let l = applyLightAuto(look(), [{ target: 'all', param: 'bright', points: half }], 1, rig);
  assert.deepEqual([l[0], l[1], l[4], l[21]], [100, 200, 100, 100]); // dimmers only, colours untouched
  l = applyLightAuto(look(), [{ target: 'fx:b', param: 'bright', points: half }], 1, rig);
  assert.deepEqual([l[0], l[4]], [200, 100]);
  l = applyLightAuto(look(), [{ target: 'type:Dimmer + RGB', param: 'Red', points: [{ t: 0, v: 1 }] }], 1, rig);
  assert.deepEqual([l[1], l[5], l[22]], [255, 255, 200]);
  l = applyLightAuto(look(), [{ target: 'fx:c', param: 'Pan', points: [{ t: 0, v: 0 }, { t: 10, v: 1 }] }], 5, rig);
  assert.equal(l[19], 127.5);
  l = applyLightAuto(look(), [{ target: 'fx:gone', param: 'bright', points: half }, { target: 'all', param: 'bright', points: [] }], 1, rig);
  assert.equal(l[0], 200);
});

test('brightness dims a light without a dimmer even when its colour is automated', () => {
  const fx = [{ id: 'x', name: 'Strip', profile: 'rgb', address: 1 }];
  const l = applyLightAuto(new Float32Array(512), [{ target: 'all', param: 'bright', points: [{ t: 0, v: 0.5 }] }, { target: 'all', param: 'Red', points: [{ t: 0, v: 1 }] }], 0, fx);
  assert.equal(l[0], 127.5);
});

test('what can be automated', () => {
  assert.deepEqual(autoTargets(rig).map((t) => t.target), ['all', 'type:Dimmer + RGB', 'fx:a', 'fx:b', 'fx:c']);
  assert.deepEqual(autoParams('fx:a', rig), ['bright', 'Dimmer', 'Red', 'Green', 'Blue']);
  assert.equal(laneName({ target: 'fx:c', param: 'Pan' }, rig), 'Mover: Pan');
  assert.equal(hasLightAuto({ lightAuto: [{ points: [] }] }), false);
  assert.equal(hasLightAuto({}), false);
});

// A stand-in for a Web Audio gain that plays back what was scheduled on it.
function fakeGain() {
  const ev = [];
  return {
    ev, cancelScheduledValues() { ev.length = 0; },
    setValueAtTime(v, t) { ev.push({ set: true, v, t }); },
    linearRampToValueAtTime(v, t) { ev.push({ v, t }); },
    at(t) {
      let val = 0, pt = 0;
      for (const e of ev) {
        if (e.t <= t) { val = e.v; pt = e.t; continue; }
        return e.set ? val : val + (e.v - val) * ((t - pt) / (e.t - pt));
      }
      return val;
    },
  };
}
const engine = () => Object.assign(Object.create(AudioEngine.prototype), { ctx: { currentTime: 0 } });

test('what is scheduled on the output follows the line, through fades and every pass of a loop', () => {
  const g = fakeGain();
  const run = { gain: { gain: g }, vol: 0.8, end: 12, loopStart: 2, count: 3, env: { fadeIn: 1, fadeOut: 2 }, auto: [{ t: 4, db: 0 }, { t: 6, db: -20 }, { t: 9, db: 3 }] };
  const a = engine();
  a._scheduleEnvelope(run, 0, 0);
  for (let t = 0.05; t < 29.9; t += 0.37) near(g.at(t), a.envelopeAt(run, t), 0.01);
  near(g.at(4), 0.8 * dbToGain(-20), 0.01);        // file time 6, first pass
  near(g.at(14), 0.8 * dbToGain(-20), 0.01);       // and again on the second
  near(g.at(30), 0, 0.001);
  assert.equal(run.autoTimer, undefined);
  a._scheduleEnvelope(run, 13, 0);                 // from the middle (a seek)
  near(g.at(1), 0.8 * dbToGain(-20), 0.01);
});

test('an endless loop is scheduled ahead and topped up; stopping cancels that', () => {
  const g = fakeGain();
  const run = { gain: { gain: g, disconnect() {} }, vol: 1, end: 5, loopStart: 0, count: Infinity, env: {}, sources: [], auto: [{ t: 0, db: 0 }, { t: 5, db: -30 }] };
  const a = engine();
  a._scheduleEnvelope(run, 0, 0);
  assert.ok(run.autoTimer);
  assert.ok(g.ev[g.ev.length - 1].t >= 60);
  near(g.at(47.5), a.envelopeAt(run, 47.5), 0.01);
  a.stop(run, 0);
  assert.ok(run.autoTimer._destroyed);
});
