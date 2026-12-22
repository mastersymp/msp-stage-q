import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseRanges, formatRanges, rangeAt, rangeValue, channelRanges } from '../renderer/engine.js';

test('parse ranges typed from a fixture manual', () => {
  const r = parseRanges('0-10 Off\n11 – 255: Strobe slow→fast\n\nnonsense\n200 to 100 Backwards\n7 single');
  assert.deepEqual(r, [[0, 10, 'Off'], [7, 7, 'single'], [11, 255, 'Strobe slow→fast'], [100, 200, 'Backwards']]);
  assert.equal(parseRanges(formatRanges(r)).length, 4);
});

test('find the range a value is in, and a value for a range', () => {
  const r = [[0, 10, 'Off'], [11, 255, 'Strobe']];
  assert.equal(rangeAt(r, 0), 0); assert.equal(rangeAt(r, 11), 1); assert.equal(rangeAt(r, null), -1);
  assert.equal(rangeValue(r[1]), 133);
  assert.equal(channelRanges({ ranges: { 4: r } }, 4), r);
  assert.equal(channelRanges({}, 4), null);
});

test('library modes carry labelled ranges for multi-function channels', () => {
  const lib = JSON.parse(fs.readFileSync(new URL('../renderer/fixtures/library.json', import.meta.url))).fixtures;
  const f = lib.find((x) => x.rt && x.modes.some((m) => m.r));
  const m = f.modes.find((x) => x.r);
  const [ch, id] = Object.entries(m.r)[0];
  const rg = f.rt[id];
  assert.ok(Number(ch) < m.c.length);
  assert.ok(rg.length >= 2 && rg.every(([a, b, l]) => a <= b && b <= 255 && l));
});

test('built-in Czgor 36W RGB Par profile matches its DMX chart', async () => {
  const { PROFILES, fixtureChannels } = await import('../renderer/engine.js');
  const fx = { profile: 'czgor7', address: 1 };
  assert.deepEqual(fixtureChannels(fx), ['Dimmer', 'Red', 'Green', 'Blue', 'Strobe', 'Mode', 'Speed']);
  assert.equal(rangeAt(channelRanges(fx, 4), 7), 0);
  assert.equal(rangeAt(channelRanges(fx, 4), 8), 1);
  assert.equal(channelRanges(fx, 5).length, 6);
  assert.equal(channelRanges(fx, 5)[5][0], 211);
  assert.ok(PROFILES.czgor7.name.includes('Czgor'));
});

test('the Czgor par is in the library, and matches the old built-in type that shows still use', async () => {
  const { PROFILES, fixtureChannels, fixtureTypeName, masterChannels } = await import('../renderer/engine.js');
  const { guessType } = await import('../renderer/looks.js');
  const lib = JSON.parse(fs.readFileSync(new URL('../renderer/fixtures/library.json', import.meta.url))).fixtures;
  const f = lib.find((x) => x.k === 'czgor/36w-rgb-par');
  const [m] = f.modes;
  const old = { name: 'Czgor 1', profile: 'czgor7', address: 1 };
  const now = { name: 'Czgor 1', profile: 'library', address: 1, channels: m.c, model: { manufacturer: f.m, name: f.n, mode: m.s, cat: f.cat },
    ranges: Object.fromEntries(Object.entries(m.r).map(([i, id]) => [i, f.rt[id]])) };
  assert.ok(PROFILES.czgor7.legacy);
  assert.equal(fixtureTypeName(now), fixtureTypeName(old));
  assert.deepEqual(fixtureChannels(now), fixtureChannels(old));
  assert.deepEqual(masterChannels(now), masterChannels(old));
  assert.equal(guessType(now), guessType(old));
  for (let i = 0; i < 7; i++) assert.deepEqual(channelRanges(now, i), channelRanges(old, i));
});
