import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { profileFile, profileFileName, readProfileFile } from '../renderer/profile-file.js';
import { isLight } from '../renderer/my-lights.js';

const light = { m: 'Acme', n: 'Bar <b>', k: 'mine/1', cat: ['Imported'], pt: [540, 270], ba: 12, rt: [[[0, 10, 'Off'], [11, 255, 'Strobe']]],
  modes: [{ n: 'A', s: '', c: ['Dimmer', 'Strobe'], type: 'pixel', d: { 1: 0 }, r: { 1: 0 } }, { n: 'B', s: '', c: ['Red'] }] };
const read = (x) => readProfileFile(typeof x === 'string' ? x : JSON.stringify(x), 'new');
const file = (more) => ({ format: 'stageq-light-profile', version: 1, model: 'X', modes: [{ channels: [{ name: 'Red' }] }], ...more });

test('a profile goes to a file and back with everything in it', () => {
  assert.deepEqual(read(profileFile(light)), { ...light, k: 'new' });
  assert.equal(profileFileName({ m: '../..', n: 'a/b:c\\d' }), '-.. a-b-c-d light profile.json');
});

test("other programs' files are left to the other importers", () => {
  for (const x of ['', '<xml/>', '[]', 'null', '5', '{"name":"x"}']) assert.equal(read(x), null);
});

test('a file from anyone: only known fields, checked and cut to size', () => {
  const f = read(file({ k: 'evil', path: '/etc/passwd', brand: 5, model: `a\u0000\n${'x'.repeat(500)}`, beam: 'wide', movement: [540, 'x'], kind: [1, 'Strobe'], modes: [{ name: {}, type: '__proto__', layout: { a: 1 }, url: 'http://x',
    channels: [{ name: 'y'.repeat(999), ranges: [[300, -5, 7], ['a', 2], null], rest: 1e9 }, null, 'Red'] }] }));
  assert.ok(isLight(f));
  assert.deepEqual(Object.keys(f).sort(), ['cat', 'k', 'm', 'modes', 'n', 'rt']);
  assert.deepEqual([f.k, f.m, f.n.length, f.cat], ['new', 'Generic', 60, ['Strobe']]);
  assert.deepEqual(f.modes, [{ n: '3-channel', s: '', c: ['y'.repeat(120), 'Ch 2', 'Ch 3'], d: { 0: 255 }, r: { 0: 0 } }]);
  assert.deepEqual(f.rt, [[[0, 300, '300–0']]]);
  assert.equal(Object.prototype.a, undefined);
});

test('says what is wrong with a profile it cannot use', () => {
  const many = (n) => Array(n).fill({ name: 'Red' });
  for (const [more, why] of [[{ version: 2 }, /newer/], [{ version: 'x' }, /newer/], [{ model: ' ' }, /no model/], [{ modes: [] }, /no channel modes/], [{ modes: [{}] }, /no channels/], [{ modes: [null] }, /no channels/],
    [{ modes: [{ channels: Array(17).fill({ name: 'Red', ranges: Array(256).fill([0, 1]) }) }] }, /too many value ranges/],
    [{ modes: [{ channels: many(513) }] }, /too many channels/], [{ modes: Array(101).fill({ channels: many(1) }) }, /too many modes/]]) assert.throws(() => read(file(more)), why);
});

test('every light in the library goes to a file and back whole', () => {
  const { fixtures } = JSON.parse(readFileSync(new URL('../renderer/fixtures/library.json', import.meta.url), 'utf8'));
  const all = (f) => f.modes.map((m) => [m.n || m.s, m.c, m.d || {}, Object.fromEntries(Object.entries(m.r || {}).map(([i, id]) => [i, f.rt[id]]))]);
  const trimmed = (v) => JSON.parse(JSON.stringify(v), (k, x) => (typeof x === 'string' ? x.trim() : x)); // a few have a stray space
  for (const f of fixtures) { const g = read(profileFile(f)); assert.deepEqual(trimmed([g.m, g.n, g.cat, g.pt, g.ba, all(g)]), trimmed([f.m, f.n, f.cat, f.pt, f.ba, all(f)])); }
});
