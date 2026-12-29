// Live buttons on single sections of a light bar.
import test from 'node:test';
import assert from 'node:assert/strict';
import { carve, covers, layerParts, liveSections, pickOf, sectionHas, takeParts } from '../renderer/live-parts.js';

const lib = (id, address, channels) => ({ id, name: id, profile: 'library', address, channels });
const rgb = (n) => Array.from({ length: n }, () => ['Red', 'Green', 'Blue']).flat();
const bar = lib('bar', 1, ['Dimmer', ...rgb(4), 'Strobe']);            // one dimmer for all four sections
const plain = lib('plain', 101, rgb(4));                              // no dimmer
const par = { id: 'par', name: 'par', profile: 'drgb', address: 201 };
const rig = [bar, plain, par];
const S = (...k) => new Set(k);
const look = (...at) => { const f = new Float32Array(512); for (const [start, vals] of at) f.set(vals, start - 1); return f; };
const read = (f, fx) => [...f.slice(fx.address - 1, fx.address - 1 + (fx.channels ? fx.channels.length : 4))].map(Math.round);
const G = [0, 255, 0], R = [255, 0, 0], O = [0, 0, 0];

test('sections are the ones with their own colour', () => {
  assert.deepEqual([bar, plain, par].map(liveSections), [4, 4, 0]);
  assert.ok(!sectionHas(bar, S('Strobe')));
  assert.ok(sectionHas(bar, S('Red')));
});

test('a pick: whole lights, sections of bars, and pars whole beside them', () => {
  assert.equal(pickOf(rig, S(), S(1)), null);
  assert.equal(pickOf(rig, S('gone'), S(1)), null);
  assert.deepEqual([...pickOf(rig, S('bar', 'par'), S(1, 9))], [['bar', S(1)], ['par', null]]);
  assert.deepEqual([...pickOf(rig, S('bar'), S(0, 1, 2, 3))], [['bar', null]]); // all of them is the whole bar
  assert.deepEqual([...pickOf(rig, S('bar', 'par'), S(9))], [['par', null]]);   // the bar has no section 10
});

test('taking sections out of a layer leaves the rest, until nothing is left', () => {
  const L = { only: null };
  assert.equal(carve(L, new Map([['bar', S(1)]]), [bar]), false);
  assert.deepEqual(layerParts(L, [bar]).map(({ secs, rest }) => ({ secs, rest })), [{ secs: S(0, 2, 3), rest: true }]);
  assert.equal(carve(L, new Map([['bar', S(0, 2)]]), [bar]), false);
  assert.equal(carve(L, new Map([['bar', S(3)]]), [bar]), true);
  const M = { only: new Map([['bar', S(1, 2)]]) };
  assert.equal(carve(M, new Map([['bar', S(1)]]), rig), false);
  assert.deepEqual(layerParts(M, rig).map(({ secs, rest }) => ({ secs, rest })), [{ secs: S(2), rest: false }]);
  assert.equal(carve(M, new Map([['bar', null]]), rig), true);
});

test('a button is on for a pick when its layers cover it together', () => {
  const a = { only: new Map([['bar', S(0, 1)]]) }, b = { only: new Map([['bar', S(2, 3)]]) };
  const pick = (secs) => new Map([['bar', secs]]);
  assert.ok(covers([a], pick(S(1)), rig));
  assert.ok(!covers([a], pick(S(1, 2)), rig));
  assert.ok(!covers([a], pick(null), rig));
  assert.ok(covers([a, b], pick(null), rig));
  assert.ok(covers([{ only: null }], pick(S(1)), rig));
  assert.ok(!covers([], pick(S(1)), rig));
});

const on = (base, layer, pick, fixtures = rig) => takeParts(Float32Array.from(base), layer, layerParts({ only: pick }, fixtures));

test('one section changes and the others stay', () => {
  const base = look([1, [255, ...G, ...G, ...G, ...G, 40]], [101, [...G, ...G, ...G, ...G]]);
  const red = look([1, [255, ...R, ...R, ...R, ...R, 200]], [101, [...R, ...R, ...R, ...R]]);
  const out = on(base, red, new Map([['bar', S(1)], ['plain', S(0, 3)]]));
  assert.deepEqual(read(out, bar), [255, ...G, ...R, ...G, ...G, 40]); // strobe is shared, so it stays
  assert.deepEqual(read(out, plain), [...R, ...G, ...G, ...R]);
});

test('a section comes up on a bar whose dimmer is down, without lighting the rest', () => {
  const red = look([1, [255, ...R, ...R, ...R, ...R, 0]]);
  const dark = on(look([1, [0, ...G, ...G, ...G, ...G, 0]]), red, new Map([['bar', S(1)]]));
  assert.deepEqual(read(dark, bar), [255, ...O, ...R, ...O, ...O, 0]);
  // a dimmer at half: the others keep the brightness they had
  const half = on(look([1, [51, ...G, ...G, ...G, ...G, 0]]), red, new Map([['bar', S(1)]]));
  assert.deepEqual(read(half, bar), [255, 0, 51, 0, ...R, 0, 51, 0, 0, 51, 0, 0]);
});

test('turning the brightness down (strobe, pulse, blackout) works on one section', () => {
  const base = look([1, [255, ...G, ...G, ...G, ...G, 0]]);
  const low = look([1, [51, ...G, ...G, ...G, ...G, 0]]);
  assert.deepEqual(read(on(base, low, new Map([['bar', S(2)]])), bar), [255, ...G, ...G, 0, 51, 0, ...G, 0]);
  assert.deepEqual(read(on(base, look(), new Map([['bar', S(2)]])), bar), [255, ...G, ...G, ...O, ...G, 0]);
});

test('a whole-light layer that lost a section keeps what the sections share', () => {
  const L = { only: null, except: new Map([['bar', S(0)]]) };
  const out = takeParts(look([1, [255, ...G, ...G, ...G, ...G, 0]]), look([1, [255, ...R, ...R, ...R, ...R, 99]]), layerParts(L, [bar]));
  assert.deepEqual(read(out, bar), [255, ...G, ...R, ...R, ...R, 99]);
});

test('sections with dimmers of their own, and cyan / magenta / yellow', () => {
  const own = lib('own', 1, ['Dimmer', 'Dimmer 1', 'Red 1', 'Green 1', 'Blue 1', 'Dimmer 2', 'Red 2', 'Green 2', 'Blue 2']);
  const out = on(look([1, [51, 255, ...G, 255, ...G]]), look([1, [255, 255, ...R, 255, ...R]]), new Map([['own', S(1)]]), [own]);
  assert.deepEqual(read(out, own), [255, 51, ...G, 255, ...R]);
  const cmy = lib('cmy', 1, ['Dimmer', 'Cyan', 'Magenta', 'Yellow', 'Cyan', 'Magenta', 'Yellow']);
  const c = on(look([1, [0, 0, 0, 0, 0, 0, 0]]), look([1, [255, 0, 255, 255, 0, 255, 255]]), new Map([['cmy', S(1)]]), [cmy]);
  assert.deepEqual(read(c, cmy), [255, 255, 255, 255, 0, 255, 255]); // the other section is closed, not open white
});
