import test from 'node:test';
import assert from 'node:assert/strict';
import { HINTS, nextFrom, rangeWords, rangesOf, rowProblem, rowsOf } from '../renderer/range-words.js';
import { outputChannels } from '../renderer/engine.js';
import { fixtureLight } from '../renderer/stage.js';
import { goboIndex } from '../renderer/looks.js';

const words = (ch) => rangeWords(ch).flatMap(([, w]) => w);
const row = (from, to, label = '') => ({ from, to, label });

test('the likely words come first, and every channel has them all', () => {
  assert.equal(rangeWords('Strobe')[0][0], 'Strobe');
  assert.equal(rangeWords('Gobo Wheel')[0][0], 'Gobos');
  assert.equal(rangeWords('Color Wheel')[0][0], 'Colours');
  assert.equal(rangeWords('Mode')[0][0], 'Programs and modes');
  assert.deepEqual([...words('Strobe')].sort(), [...words('')].sort());
  for (const w of Object.keys(HINTS)) assert.ok(words('').includes(w));
});

test('the words StageQ reads do what the menu says', () => {
  const light = (label) => ({ profile: 'custom', address: 1, channels: ['Shutter'], ranges: { 0: [[0, 99, label], [100, 255, 'Open']] } });
  for (const w of ['Closed', 'Blackout']) assert.deepEqual(outputChannels(light(w)).off, [0], w);
  for (const w of ['Open', 'Off', 'No flash', 'Strobe']) assert.deepEqual(outputChannels(light(w)).off, [], w);
  const flashes = (label, v) => fixtureLight({ profile: 'custom', address: 1, channels: ['Dimmer', 'Strobe'], ranges: { 1: [[0, 99, 'No flash'], [100, 255, label]] } }, [255, v]).strobing;
  for (const w of rangeWords('Strobe')[0][1].filter((x) => /strobe/i.test(x))) assert.deepEqual([flashes(w, 50), flashes(w, 150)], [false, true], w);
  const gobos = [[0, 9, 'Open'], [10, 19, 'Gobo 7']];
  assert.deepEqual([goboIndex(5, gobos), goboIndex(15, gobos)], [0, 7]);
});

test('the next range is asked for until 255', () => {
  assert.equal(nextFrom([]), 0);
  assert.equal(nextFrom([row(0, '')]), null);
  assert.equal(nextFrom([row(0, 10)]), 11);
  assert.equal(nextFrom([row(0, 10), row(11, 255)]), null);
  assert.equal(nextFrom([row(20, 10)]), null);
});

test('wrong numbers are caught, and what was saved before comes back the same', () => {
  assert.equal(rowProblem(row(0, '')), '');
  assert.match(rowProblem(row(0, '', 'Off')), /where it ends/);
  assert.match(rowProblem(row(11, 5)), /before 11/);
  for (const bad of [NaN, 256, -1, 1.5]) assert.match(rowProblem(row(0, bad)), /0 to 255/);
  const old = [[0, 10, 'Off'], [20, 30, 'gap & <odd>'], [25, 255, 'overlap']];
  assert.deepEqual(rangesOf(rowsOf(old)), old);
  const wide = [0, 65535, 'Speed'];
  assert.equal(rowProblem({ ...row(0, 65535, 'Speed'), kept: wide }), '');
  assert.deepEqual(rangesOf([{ ...row(0, 65535, 'Speed'), kept: wide }]), [wide]);
  assert.match(rowProblem(row(0, 65535, 'Speed')), /0 to 255/); // once it's changed
  assert.deepEqual(rangesOf([row(0, 9), row(10, '')]), [[0, 9, '0–9']]);
});
