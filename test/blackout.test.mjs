import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { blackoutReach, finalizeFrame, fixtureChannels, litInBlackout, masterChannels, outputChannels } from '../renderer/engine.js';
import { fixtureLight } from '../renderer/stage.js';

const lib = JSON.parse(fs.readFileSync(new URL('../renderer/fixtures/library.json', import.meta.url))).fixtures;
const light = (channels, extra = {}) => ({ id: 'a', name: 'A', profile: 'library', address: 1, channels, ...extra });
// A light as Patch saves it from the library.
const fromLib = (f, m) => light(m.c, { defaults: m.d, ranges: Object.fromEntries(Object.entries(m.r || {}).map(([i, r]) => [i, f.rt[r]])) });
const libLight = (k, mode) => { const f = lib.find((x) => x.k === k); return fromLib(f, f.modes.find((m) => m.n === mode)); };
const full = () => new Float32Array(512).fill(200);
const sent = (fx, master, blackout, look = full()) => [...finalizeFrame(look, [fx], master, blackout).subarray(0, fixtureChannels(fx).length)];

test('library names for a brightness or a colour go dark, the rest stays put', () => {
  const fx = light(['Pan', 'Dimmer Master', 'Dimmer Master fine', 'Red Master', 'Strobe Master', 'Color Temperature Master', 'Mode', 'Dimmer Curve']);
  assert.deepEqual(sent(fx, 1, true), [200, 0, 0, 0, 200, 200, 200, 200]);
  assert.deepEqual(sent(fx, 0, false), sent(fx, 1, true));
  assert.deepEqual(sent(fx, 0.5, false), [200, 100, 200, 200, 200, 200, 200, 200]); // the dimmer alone, not dimmed twice
  assert.deepEqual(sent(fx, 1, false), Array(8).fill(200));
  assert.deepEqual(sent(light(['Red All Zones', 'Layer 2 Blue', 'Intensity green / NoFunctionG', 'Cold White', 'Indigo', 'Red 3/8']), 0.5, false), Array(6).fill(100));
  assert.deepEqual(sent(light(['Dimmer L', 'Dimmer 1+2', 'Intensity Group 4', 'Intensity Left']), 1, true), [0, 0, 0, 0]);
  assert.deepEqual(sent(light(['Hue', 'Saturation', 'Value']), 0.5, false), [200, 200, 100]);
});

test('plain channels, hazers, relays, flames and modes are left alone', () => {
  for (const chs of [['Ch 1', 'Ch 2'], ['Fog Intensity', 'Fan'], ['Haze', 'Pump'], ['Switch Master'], ['Switch 1', 'Switch 1/2'], ['Lamp', 'Power Out 1'], ['Safety', 'Flame'],
    ['Color Macros', 'Auto Program Master', 'Program Speed'], ['Pan', 'Tilt', 'Pan fine'], ['Red Gobo', 'Index Red', 'Hue Master', 'CCT Master', 'White Balance', 'Effect Intensity', 'Dimmer Speed'], ['']]) {
    const fx = light(chs);
    assert.deepEqual(sent(fx, 1, true), chs.map(() => 200), chs.join());
    assert.deepEqual(sent(fx, 0, false), chs.map(() => 200), chs.join());
  }
});

test('a light with only a shutter closes it, when 0 is known to be closed', () => {
  const spot = libLight('chauvet-dj/intimidator-spot-160', '5-channel');
  const s = spot.channels.indexOf('Shutter');
  const dark = sent(spot, 1, true, new Float32Array(512));
  assert.equal(dark[s], 0); // not its resting value, which is open
  assert.ok(sent(spot, 1, false, new Float32Array(512))[s] > 0);
  assert.deepEqual(sent(spot, 1, true).filter((_, i) => i !== s), [200, 200, 200, 200]);
  assert.deepEqual(sent(spot, 0.5, false), Array(5).fill(200)); // a shutter can't be half closed
  assert.deepEqual(outputChannels(light(['Pan', 'Shutter'])).off, []); // nothing says what its 0 does
  assert.deepEqual(outputChannels(light(['Pan', 'Shutter'], { ranges: { 1: [[0, 9, 'Open'], [10, 255, 'Strobe']] } })).off, []);
});

test('cyan, magenta and yellow flags in white light are not opened by a blackout', () => {
  assert.deepEqual(sent(light(['Cyan', 'Magenta', 'Yellow']), 1, true), [200, 200, 200]);
  assert.deepEqual(sent(light(['Red', 'Green', 'Blue', 'Cyan']), 1, true), [0, 0, 0, 0]);
});

test('every library light with a standard dimmer or colours is dimmed as before', () => {
  for (const f of lib) for (const m of f.modes) {
    const fx = fromLib(f, m), had = masterChannels(fx), now = outputChannels(fx);
    if (m.c.some((n) => /^(dimmer|intensity|master)$/i.test(n))) assert.deepEqual(now.scale, had, `${f.k} ${m.n}`);
    else if (!f.k.includes('cmy-fader') && f.k !== 'griven/kolorado-4000') for (const i of had) assert.ok(now.off.includes(i), `${f.k} ${m.n}`);
    for (const i of now.off) assert.ok(!/^pan\b|^tilt\b|fan|fog|haze|smoke|pump|switch|lamp|speed$|curve|mode$|macro|program$|gobo/i.test(m.c[i].split(' / ')[0]), `${f.k} ${m.n}: ${m.c[i]}`);
  }
});

test('the lights Blackout can reach in the library', () => {
  const left = lib.flatMap((f) => f.modes.filter((m) => !outputChannels(fromLib(f, m)).off.length).map((m) => m.c.join(', ')));
  assert.ok(left.length <= 125, `${left.length} modes`);
  assert.ok(!left.some((c) => /(red|green|blue|white|dimmer)( all| master)/i.test(c)));
});

test('Panic can name what may still be on', () => {
  const plain = light(['Ch 1', 'Ch 2'], { id: 'p', name: 'Plain', address: 1 });
  const par = light(['Red', 'Green', 'Blue', 'Color Macros'], { id: 'r', name: 'Par', address: 11 });
  const bar = light(['Dimmer Master', 'Color Macros'], { id: 'b', name: 'Bar', address: 21 });
  const head = light(['Pan', 'Tilt'], { id: 'h', name: 'Head', address: 31 });
  const all = [plain, par, bar, head];
  const names = (look) => litInBlackout(all, finalizeFrame(look, all, 1, true)).map((f) => f.name);
  assert.deepEqual(names(full()), ['Plain', 'Par']);
  assert.deepEqual(names(new Float32Array(512)), []);
  const look = new Float32Array(512); look[10] = 255; look[20] = 255;
  assert.deepEqual(names(look), []); // red and a dimmer, which Blackout turns off
});

const ticked = (channels, extra) => light(channels, { darkOnBlackout: true, ...extra });
test('a light ticked "Goes dark with Blackout" goes to 0, and only then', () => {
  for (const chs of [['Ch 1', 'Ch 2', 'Ch 3'], ['Haze', 'Fan'], ['Switch 1', 'Switch 2']]) {
    const fx = ticked(chs), zero = chs.map(() => 0), on = chs.map(() => 200);
    assert.deepEqual(sent(fx, 1, true), zero);
    assert.deepEqual(sent(fx, 0, false), zero);
    assert.deepEqual(sent(fx, 0.5, false), on); // half of a mode or a relay means nothing
    assert.deepEqual(sent(fx, 1, false), on);
    assert.deepEqual(litInBlackout([fx], full()), []);
    for (const v of [undefined, false, 'false', 1]) assert.deepEqual(sent({ ...fx, darkOnBlackout: v }, 1, true), on); // older and damaged shows
  }
  assert.deepEqual(sent(ticked(['Ch 1', 'Ch 2'], { defaults: { 1: 90 } }), 1, true), [0, 0]); // resting values too
});

test('the tick leaves position alone, and adds the rest of a light Blackout only partly reaches', () => {
  assert.deepEqual(sent(ticked(['Pan', 'Pan fine', 'Tilt', 'Pan/Tilt Programs', 'Lamp']), 1, true), [200, 200, 200, 0, 0]);
  assert.deepEqual(sent(ticked(['Red', 'Green', 'Blue', 'Color Macros']), 1, true), [0, 0, 0, 0]);
  assert.deepEqual(sent(ticked(['Red', 'Green', 'Blue', 'Color Macros']), 0.5, false), [100, 100, 100, 200]);
  assert.deepEqual(sent(ticked(['Dimmer', 'Gobo']), 1, true), [0, 200]); // already goes dark: no difference
});

test('the tick never opens a light that is brighter at 0, and Panic still names it', () => {
  const cmy = ticked(['Cyan', 'Magenta', 'Yellow', 'Ch 4']);
  assert.deepEqual(sent(cmy, 1, true), [200, 200, 200, 0]);
  assert.equal(litInBlackout([cmy], full()).length, 1);
  const sel = ticked(['Color Selection', 'Ch 2'], { ranges: { 0: [[0, 9, 'White'], [10, 255, 'Red']] } });
  assert.deepEqual(sent(sel, 1, true), [200, 0]);
  assert.equal(litInBlackout([sel], full()).length, 1);
});

test('Patch knows which lights the tick is for', () => {
  const reach = (...chs) => blackoutReach(light(chs));
  assert.equal(reach('Dimmer', 'Red', 'Mode'), 'all');
  assert.equal(reach('Red', 'Green', 'Blue'), 'all');
  assert.equal(reach('Red', 'Green', 'Blue', 'Mode'), 'part');
  assert.equal(reach('Red', 'Ch 2'), 'part');
  assert.equal(reach('Ch 1', 'Ch 2'), 'none');
  assert.equal(reach('Haze', 'Fan'), 'none');
  assert.equal(reach('Pan', 'Tilt'), 'never');
  assert.equal(reach('Cyan', 'Magenta', 'Yellow'), 'never');
  // In the library, 'all' and Panic's list never disagree, and a tick empties Panic's list (but for two whose 0 picks white).
  const still = new Set();
  for (const f of lib) for (const m of f.modes) {
    const fx = fromLib(f, m), r = blackoutReach(fx);
    if (r === 'all') assert.deepEqual(litInBlackout([fx], full()), [], `${f.k} ${m.n}`);
    else if (r !== 'never' && litInBlackout([{ ...fx, darkOnBlackout: true }], full()).length) still.add(f.k);
  }
  assert.deepEqual([...still].sort(), ['laserworld/ds-1000rgb', 'lep-laser/diamond-pro-2-8']);
});

test('the stage view shows a ticked light dark in a blackout, and as before otherwise', () => {
  for (const chs of [['Ch 1'], ['Ch 1', 'Ch 2'], ['Haze', 'Fan'], ['Red Master', 'Mode']]) {
    const at = (fx, m, bo) => fixtureLight(fx, finalizeFrame(new Float32Array(512).fill(100), [fx], m, bo)).intensity;
    assert.equal(at(ticked(chs), 1, true), 0, chs.join());
    for (const m of [1, 0.5]) assert.equal(at(ticked(chs), m, false), at(light(chs), m, false), chs.join());
  }
});

test('the stage view shows these lights dark in a blackout and dimmed by the grand master', () => {
  const at = (fx, master, bo, look) => { const f = finalizeFrame(look || full(), [fx], master, bo); return fixtureLight(fx, f).intensity; };
  for (const chs of [['Red Master', 'Green Master', 'Blue Master', 'Color Temperature Master'], ['Dimmer Master', 'Red Master', 'Mode'], ['Red', 'Green', 'Blue', 'Master Dimmer', 'Color Macros']]) {
    const fx = light(chs);
    assert.equal(at(fx, 1, true), 0, chs.join());
    const half = at(fx, 0.5, false) / at(fx, 1, false);
    assert.ok(Math.abs(half - 0.5) < 0.01, chs.join());
  }
  const spot = libLight('chauvet-dj/intimidator-spot-160', '5-channel');
  assert.equal(at(spot, 1, true), 0);
  assert.equal(at(spot, 1, false, new Float32Array(512).fill(5)), 1);
  assert.equal(at(light(['Ch 1', 'Ch 2']), 1, true), 1); // still lit, and shown so
});

test('a damaged show with a huge channel name does not slow the lights', () => {
  const big = 100000;
  const fixtures = ['x', 'led ', '1', ' ', 'red ', 'dimmer 1+', ' fine', ' / '].map((s, i) => light([s.repeat(big / s.length), `Dimmer ${s.repeat(big / s.length)}`], { address: 1 + i * 2 }));
  const t = performance.now();
  litInBlackout(fixtures, finalizeFrame(full(), fixtures, 1, true));
  for (const fx of fixtures) fixtureLight(fx, new Uint8Array(512));
  assert.ok(performance.now() - t < 500, `${Math.round(performance.now() - t)} ms`);
});
