import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fixtureLight, sectionCount } from '../renderer/stage.js';
import { colourChannels } from '../renderer/colorwheel.js';
import { libraryLight } from '../renderer/light-models.js';
import { useModeType } from '../renderer/my-lights.js';
import { guessType } from '../renderer/looks.js';
import { finalizeFrame, fixtureChannels, masterChannels } from '../renderer/engine.js';

const lib = JSON.parse(fs.readFileSync(new URL('../renderer/fixtures/library.json', import.meta.url))).fixtures;

test('library has real fixtures with modes', () => {
  assert.ok(lib.length > 500);
  for (const f of lib) { assert.ok(f.m && f.n && f.modes.length); for (const m of f.modes) assert.ok(m.c.length > 0 && m.c.length <= 512); }
});

test('common roles are normalised so the engine understands them', () => {
  const all = lib.flatMap((f) => f.modes.flatMap((m) => m.c));
  for (const n of ['Dimmer', 'Red', 'Green', 'Blue', 'Pan', 'Tilt', 'Strobe', 'Shutter']) assert.ok(all.includes(n), n);
});

test('library fixture uses its own channels, and shutter defaults apply unless a look sets them', () => {
  const fx = { id: 'a', profile: 'library', address: 1, channels: ['Shutter', 'Dimmer', 'Red', 'Green', 'Blue'], defaults: { 0: 32 } };
  assert.deepEqual(fixtureChannels(fx), fx.channels);
  assert.deepEqual(masterChannels(fx), [1]);
  const look = new Float32Array(512); look[1] = 255;
  let out = finalizeFrame(look, [fx], 1, false);
  assert.equal(out[0], 32);
  look[0] = 200; out = finalizeFrame(look, [fx], 1, false);
  assert.equal(out[0], 200);
  out = finalizeFrame(look, [fx], 1, true);
  assert.equal(out[1], 0);
});

test('Mczaithum GM-12LM light bar matches its DMX chart', () => {
  const f = lib.find((x) => x.k === 'mczaithum/gm-12lm');
  const rgbw = ['Red', 'Green', 'Blue', 'White'];
  const four = [...rgbw, ...rgbw, ...rgbw, ...rgbw];
  assert.deepEqual(f.modes.map((m) => m.c), [
    ['Dimmer', 'Strobe', ...rgbw],
    ['Dimmer', 'Strobe', ...rgbw, 'Mode', 'Speed', 'Effect colour'],
    four,
    ['Dimmer', 'Strobe', ...four],
  ]);
  // every value 0-255 does exactly one thing, with no gaps
  for (const id of Object.values(f.modes[1].r)) {
    let next = 0;
    for (const [a, b] of f.rt[id]) { assert.equal(a, next); next = b + 1; }
    assert.equal(next, 256);
  }
  const mode = (v) => f.rt[f.modes[1].r[6]].find(([a, b]) => v >= a && v <= b)[2];
  assert.equal(mode(60), 'Chase 1'); assert.equal(mode(75), 'Chase 2');
  assert.equal(mode(209), 'Chase 15'); assert.equal(mode(229), 'Chase 16');
  assert.equal(mode(237), 'Sound active 2'); assert.equal(mode(250), 'Sound active 6');
});

test('a bar with RGBW sections shows each section, white included', () => {
  const f = lib.find((x) => x.k === 'mczaithum/gm-12lm');
  const bar = (i) => ({ name: 'Bar 1', profile: 'library', address: 1, channels: f.modes[i].c, model: { name: f.n, cat: f.cat } });
  assert.equal(guessType(bar(0)), 'bar'); assert.equal(guessType(bar(1)), 'bar');
  assert.equal(guessType(bar(2)), 'pixel'); assert.equal(guessType(bar(3)), 'pixel');
  const frame = new Uint8Array(512);
  frame[0] = 255; frame[2 + 4] = 255; frame[2 + 15] = 255; // dimmer, section 2 red, section 4 white
  const L = fixtureLight(bar(3), frame);
  assert.deepEqual(L.cells.map((c) => c.map(Math.round)), [[0, 0, 0], [255, 0, 0], [0, 0, 0], [255, 255, 235]]);
  assert.equal(L.intensity, 1);
  assert.ok(L.rgb[0] === 255 && L.rgb[1] > 0);
  assert.deepEqual(masterChannels(bar(2)).length, 16); // no dimmer: GM and Blackout scale every colour
});

test('library modes with sections in a row say their beam type, and only those', () => {
  const typed = lib.flatMap((f) => f.modes.filter((m) => m.type || m.layout).map((m) => ({ f, m })));
  assert.deepEqual(typed.map(({ f, m }) => [f.k, m.n, m.type, colourChannels(m.c).sections]), [
    ['astera/fp1-titan-tube', '17: RGB.RGB. 4pix', 'pixel', 4], ['astera/fp1-titan-tube', '25: RGB.RGBS 4pix', 'pixel', 4],
    ['astera/fp1-titan-tube', '41: RGB.RGB. 16pix', 'pixel', 16], ['astera/fp1-titan-tube', '49: RGB.RGBS 16pix', 'pixel', 16],
    ['astera/fp2-helios-tube', '17: RGB.RGB.  2pix', 'pixel', 2], ['astera/fp2-helios-tube', '25: RGB.RGBS  2pix', 'pixel', 2],
    ['astera/fp2-helios-tube', '41: RGB.RGB. 8pix', 'pixel', 8], ['astera/fp2-helios-tube', '49: RGB.RGBS 8pix', 'pixel', 8],
    ['astera/fp3-hyperion-tube', '17: RGB.RGB. 8pix', 'pixel', 8], ['astera/fp3-hyperion-tube', '25: RGB.RGBS 8pix', 'pixel', 8],
    ['astera/fp3-hyperion-tube', '41: RGB.RGB. 32pix', 'pixel', 32], ['astera/fp3-hyperion-tube', '49: RGB.RGBS 32pix', 'pixel', 32],
    ['mczaithum/gm-12lm', '16-channel (4 sections)', 'pixel', 4], ['mczaithum/gm-12lm', '18-channel (4 sections)', 'pixel', 4],
  ]);
  // whatever the light is called when it's added, and without touching its DMX
  for (const { f, m } of typed) {
    const fx = { name: 'Back beam 1', ...libraryLight(f, m) };
    assert.equal(guessType(fx), 'beam');
    fx.stage = { shape: guessType(fx) };
    useModeType(fx, m);
    assert.equal(sectionCount(fx), colourChannels(m.c).sections);
    assert.deepEqual(libraryLight(f, m), libraryLight(f, { ...m, type: undefined }));
  }
});
