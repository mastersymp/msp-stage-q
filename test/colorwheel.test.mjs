import test from 'node:test';
import assert from 'node:assert/strict';
import { colourChannels, colourFaders, setColour, readColour, extraChannels, linkedChannels, hsToRgb, rgbToHs, pointToHs, hsToPoint, toHex, fromHex } from '../renderer/colorwheel.js';
import { fixtureLight } from '../renderer/stage.js';

const RGBW = ['Red', 'Green', 'Blue', 'White'];
const BAR = ['Dimmer', 'Strobe', ...RGBW, ...RGBW, ...RGBW, ...RGBW]; // GM-12LM, 18 channels
const near = (a, b, tol, msg) => a.forEach((x, i) => assert.ok(Math.abs(x - b[i]) <= tol, `${msg}: ${a} vs ${b}`));
const show = (chs, v, extra = {}) => {
  const frame = new Uint8Array(512); for (const [i, x] of Object.entries(v)) frame[i] = x;
  return fixtureLight({ profile: 'custom', channels: chs, address: 1, ...extra }, frame);
};

test('finds the colour channels and sections of a fixture', () => {
  assert.equal(colourChannels(BAR).sections, 4);
  assert.equal(colourFaders(BAR).length, 16);
  assert.deepEqual(colourChannels(['Dimmer', 'Red 1', 'Green 1', 'Blue 1', 'Red 2', 'Green 2', 'Blue 2']).prim, [[1, 4], [2, 5], [3, 6]]);
  assert.equal(colourChannels(['Dimmer', 'Cyan', 'Magenta', 'Yellow']).mode, 'cmy');
  assert.equal(colourChannels(['Dimmer', 'Color Wheel']).mode, null);
});

test('plain RGB gets the colour itself; the dimmer opens only if the look has none', () => {
  const v = {}; setColour(['Dimmer', 'Red', 'Green', 'Blue'], v, [255, 122, 0]);
  assert.deepEqual(v, { 0: 255, 1: 255, 2: 122, 3: 0 });
  const w = { 0: 90 }; setColour(['Dimmer', 'Red', 'Green', 'Blue'], w, [0, 0, 255]);
  assert.equal(w[0], 90);
});

test('the white LED does the pale part, and white is only the white LED', () => {
  const v = {}; setColour(RGBW, v, [255, 255, 255]); assert.deepEqual(v, { 0: 0, 1: 0, 2: 0, 3: 255 });
  setColour(RGBW, v, [255, 0, 0]); assert.deepEqual(v, { 0: 255, 1: 0, 2: 0, 3: 0 });
  setColour(RGBW, v, [255, 128, 128]); assert.deepEqual(v, { 0: 253, 1: 0, 2: 0, 3: 255 });
});

test('every wheel position reads back as itself and shows that colour on the stage view', () => {
  for (const chs of [['Red', 'Green', 'Blue'], RGBW, BAR, ['Dimmer', 'Cyan', 'Magenta', 'Yellow']]) {
    for (let h = 0; h < 360; h += 15) for (const s of [0.2, 0.6, 1]) {
      const v = {}, rgb = hsToRgb(h, s);
      setColour(chs, v, rgb);
      assert.ok(Object.values(v).every((x) => Number.isInteger(x) && x >= 0 && x <= 255));
      near(readColour(chs, v).rgb, rgb, 3, `read ${chs.length} ${h} ${s}`);
      near(show(chs, v).rgb, rgb, 24, `stage ${chs.length} ${h} ${s}`); // the stage draws white LEDs slightly warm
    }
  }
});

test('sections can be coloured one at a time', () => {
  const v = {}; setColour(BAR, v, [255, 0, 0]);
  setColour(BAR, v, [0, 0, 255], { only: new Set([1, 3]) });
  assert.deepEqual([0, 1, 2, 3].map((k) => toHex(readColour(BAR, v, k).rgb)), ['#ff0000', '#0000ff', '#ff0000', '#0000ff']);
  const par = { 0: 7 }; assert.equal(setColour(RGBW, par, [0, 0, 255], { only: new Set([1]) }), false);
  assert.deepEqual(par, { 0: 7 });
});

test('a pale section keeps its tint on the stage view', () => {
  const v = {}; setColour(BAR, v, [255, 128, 128]);
  const c = show(BAR, v).cells[0]; assert.ok(c[0] === 255 && c[1] < 150, String(c));
});

test('one white shared by all sections is left alone when colouring one section', () => {
  const chs = ['Red', 'Green', 'Blue', 'Red', 'Green', 'Blue', 'White'];
  const v = { 6: 40 }; setColour(chs, v, [255, 255, 255], { only: new Set([0]) });
  assert.deepEqual(v, { 0: 255, 1: 255, 2: 255, 6: 40 });
  setColour(chs, v, [255, 255, 255]); assert.equal(v[6], 255); assert.equal(v[0], 0);
});

test('amber and UV: 0 when the look has none, otherwise left alone', () => {
  const chs = [...RGBW, 'Amber', 'UV'];
  const v = { 5: 200 }; setColour(chs, v, [0, 255, 0]);
  assert.equal(v[4], 0); assert.equal(v[5], 200);
  assert.deepEqual(extraChannels(chs, 'UV'), [5]);
  assert.deepEqual(extraChannels(BAR, 'White', new Set([2])), [13]);
});

test('no dimmer: the wheel keeps the brightness, however often it moves', () => {
  const v = { 0: 100, 1: 0, 2: 0, 3: 0 };
  for (let h = 0; h < 360; h += 7) setColour(RGBW, v, hsToRgb(h, (h % 100) / 100), { keepLevel: true });
  assert.equal(readColour(RGBW, v).level, 100);
  const off = { 0: 0, 1: 0, 2: 0, 3: 0 }; setColour(RGBW, off, [255, 0, 0], { keepLevel: true }); assert.equal(off[0], 255);
});

test('lights that cannot mix colours are not touched', () => {
  const v = {}; assert.equal(setColour(['Dimmer', 'Color Wheel'], v, [255, 0, 0]), false); assert.deepEqual(v, {});
});

test('hue, points and colour codes convert both ways', () => {
  assert.deepEqual(hsToRgb(0, 1), [255, 0, 0]); assert.deepEqual(hsToRgb(120, 1), [0, 255, 0]); assert.deepEqual(hsToRgb(77, 0), [255, 255, 255]);
  const p = hsToPoint({ h: 200, s: 0.5 }), b = pointToHs(p.x, p.y); near([b.h, b.s], [200, 0.5], 1e-6, 'point');
  assert.equal(pointToHs(3, 0).s, 1); // dragging past the edge
  assert.deepEqual(rgbToHs([0, 0, 0]), { h: 0, s: 0 });
  assert.deepEqual(fromHex('f70'), [255, 119, 0]); assert.deepEqual(fromHex('#ff7a00'), [255, 122, 0]); assert.equal(fromHex('nope'), null);
});

test('one fader for all sections, or the picked ones', () => {
  assert.deepEqual(linkedChannels(BAR, 3), [3, 7, 11, 15]); // Green
  assert.deepEqual(linkedChannels(BAR, 5, BAR, new Set([1, 2])), [9, 13]); // White of sections 2 and 3
  assert.equal(linkedChannels(BAR, 0), null); // the dimmer has no partners
  assert.equal(linkedChannels(RGBW, 0), null);
  assert.deepEqual(linkedChannels(BAR, 2, RGBW), [0]); // a par ticked with the bar follows All...
  assert.deepEqual(linkedChannels(BAR, 2, RGBW, new Set([1])), []); // ...but not one section
  const shared = ['Red', 'Green', 'Blue', 'Red', 'Green', 'Blue', 'White'];
  assert.equal(linkedChannels(shared, 6), null); assert.deepEqual(linkedChannels(BAR, 5, shared), [6]);
});
