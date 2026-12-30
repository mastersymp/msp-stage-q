import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bestSource, copyLooks } from '../renderer/copy-looks.js';
import { PATTERNS, newLightChase } from '../renderer/chase-lights.js';
import { applyChase, newChase, newEffect } from '../renderer/fx.js';
import { dmxIndex, fixtureChannels, targetFor, timelineLook } from '../renderer/engine.js';
import { tidyShow } from '../renderer/show-data.js';

const clone = (x) => JSON.parse(JSON.stringify(x));
const fx = (id, channels, address, more = {}) => ({ id, name: id, profile: 'custom', channels, address, ...more });
const showOf = (fixtures, looks, more = {}) => ({ fixtures, scenes: looks.map((values, i) => ({ id: `s${i}`, name: `Look ${i}`, values })), chases: [], effects: [], cues: [], ...more });
// The new light's values for one look of the old light's, by channel name (first of each name).
function across(from, to, v, had) {
  const s = showOf([fx('a', from.channels || from, 1, from.channels ? from : {}), fx('b', to.channels || to, 100, to.channels ? to : {})], [{ a: v, ...(had ? { b: had } : {}) }]);
  const r = copyLooks(s, 'a', 'b');
  return { v: s.scenes[0].values.b, r };
}
const DRGB = ['Dimmer', 'Red', 'Green', 'Blue'];

// Take everything about one light out of a show, to compare the rest.
function without(show, id) {
  const s = clone(show);
  for (const sc of s.scenes) if (sc.values) delete sc.values[id];
  for (const ch of s.chases) {
    if (!ch.lights) continue;
    const keep = ch.lights.map((l) => l.fx !== id);
    ch.grid = ch.grid.map((row) => row.filter((_, i) => keep[i]));
    ch.lights = ch.lights.filter((l) => l.fx !== id);
    delete ch.pattern;
  }
  for (const e of s.effects) e.fixtures = (e.fixtures || []).filter((x) => x !== id);
  return s;
}

test('the same kind of light gets the same values, but not pan and tilt', () => {
  const chs = ['Pan', 'Pan fine', 'Tilt', 'Dimmer', 'Red', 'Green', 'Blue', 'Gobo Wheel', 'Ch 9', 'Pan/Tilt Speed'];
  const { v, r } = across(chs, chs, { 0: 10, 1: 5, 2: 20, 3: 200, 4: 255, 6: 7, 7: 90, 8: 44, 9: 3 });
  assert.deepEqual(v, { 3: 200, 4: 255, 6: 7, 7: 90, 8: 44 }); // Green stays unset
  assert.equal(r.aims, true);
  assert.equal(r.looks, 1);
  assert.deepEqual(r.missed, []);
});

test('channels are matched by name when the lights differ', () => {
  const { v, r } = across(['Dimmer', 'Red', 'Green', 'Blue', 'Strobe', 'Zoom', 'Gobo Wheel'], ['Strobe', 'Blue', 'Green', 'Red', 'Mode', 'Dimmer'], { 0: 128, 1: 255, 2: 40, 3: 0, 4: 99, 5: 70, 6: 50 });
  assert.deepEqual(v, { 0: 99, 1: 0, 2: 40, 3: 255, 5: 128 });
  assert.deepEqual(r.missed, ['Zoom', 'Gobo Wheel']);
});

test('colours come out the same on other colour channels', () => {
  assert.deepEqual(across(DRGB, ['Red', 'Green', 'Blue'], { 0: 128, 1: 255, 2: 0, 3: 0 }).v, { 0: 128, 1: 0, 2: 0 }); // no dimmer: into the colour
  assert.deepEqual(across(['Red', 'Green', 'Blue'], DRGB, { 0: 128, 1: 0, 2: 0 }).v, { 0: 255, 1: 128, 2: 0, 3: 0 });
  assert.deepEqual(across(DRGB, [...DRGB, 'White', 'Amber', 'UV'], { 0: 255, 1: 255, 2: 255, 3: 255 }).v, { 0: 255, 1: 0, 2: 0, 3: 0, 4: 255, 5: 0, 6: 0 }); // white LED does white
  assert.deepEqual(across([...DRGB, 'White'], DRGB, { 0: 200, 1: 0, 2: 0, 3: 0, 4: 255 }).v, { 0: 200, 1: 255, 2: 255, 3: 255 });
  assert.deepEqual(across(DRGB, ['Dimmer', 'Cyan', 'Magenta', 'Yellow'], { 0: 255, 1: 255, 2: 0, 3: 0 }).v, { 0: 255, 1: 0, 2: 255, 3: 255 });
  assert.deepEqual(across([...DRGB, 'Amber', 'UV'], [...DRGB, 'UV'], { 0: 255, 1: 9, 2: 0, 3: 0, 4: 80, 5: 60 }).r.missed, ['Amber']);
  assert.deepEqual(across(DRGB, ['Dimmer Master', 'Red Master', 'Green Master', 'Blue Master'], { 0: 128, 1: 255, 2: 0, 3: 9 }).v, { 0: 128, 1: 255, 2: 0, 3: 9 });
});

test('dimmers, white lights and dark looks', () => {
  assert.deepEqual(across(['Dimmer'], ['Red', 'Green', 'Blue'], { 0: 100 }).v, { 0: 100, 1: 100, 2: 100 });
  assert.deepEqual(across(['Ch 1'], DRGB, { 0: 100 }).v, { 0: 100, 1: 255, 2: 255, 3: 255 });
  assert.deepEqual(across(DRGB, ['Dimmer'], { 0: 255, 1: 128, 2: 0, 3: 0 }).v, { 0: 128 });
  assert.deepEqual(across(DRGB, ['Dimmer'], { 0: 255, 1: 0, 2: 0, 3: 0 }).v, { 0: 0 }); // black stays dark
  assert.deepEqual(across(DRGB, ['Dimmer'], { 0: 0, 1: 255, 2: 0, 3: 0 }).v, { 0: 0 });
  assert.deepEqual(across(DRGB, ['Red', 'Green', 'Blue'], { 0: 0, 1: 255, 2: 0, 3: 0 }).v, { 0: 0, 1: 0, 2: 0 });
  assert.deepEqual(across(DRGB, ['Warm White', 'Cool White'], { 0: 128, 1: 255, 2: 0, 3: 0 }).v, { 0: 128, 1: 128 });
  assert.deepEqual(across(['Dimmer', 'UV'], DRGB, { 0: 255, 1: 255 }).r.missed, ['UV']); // UV never turns into white
  assert.deepEqual(across(['Dimmer', 'UV'], DRGB, { 0: 255, 1: 255 }).v, { 0: 255 });
});

test('a look that sets only colour or only brightness stays that way', () => {
  assert.deepEqual(across(DRGB, ['Blue', 'Green', 'Red', 'Dimmer'], { 0: 90 }).v, { 3: 90 });
  assert.deepEqual(across(DRGB, ['Dimmer', 'Red', 'Green', 'Blue', 'White'], { 1: 0, 2: 0, 3: 255 }).v, { 1: 0, 2: 0, 3: 255, 4: 0 });
});

test('light bars: each section keeps its colour, and other numbers of sections share them out', () => {
  const bar = (n) => ['Dimmer', ...Array(n).fill(['Red', 'Green', 'Blue']).flat()];
  const v = { 0: 255, 1: 255, 2: 0, 3: 0, 4: 0, 5: 0, 6: 255 }; // red, blue
  const four = across(bar(2), bar(4), v).v;
  assert.deepEqual([1, 4, 7, 10].map((i) => [four[i], four[i + 1], four[i + 2]]), [[255, 0, 0], [255, 0, 0], [0, 0, 255], [0, 0, 255]]);
  assert.deepEqual(across(bar(2), bar(1), { ...v, 1: 20 }).v, { 0: 255, 1: 0, 2: 0, 3: 255 }); // one section: the brightest
  assert.deepEqual(Object.keys(across(bar(1), bar(3), { 0: 9, 1: 1, 2: 2, 3: 3 }).v).length, 10);
});

test('settings with value ranges are copied by what they do, never as a bare number', () => {
  const a = { channels: ['Dimmer', 'Strobe', 'Mode'], ranges: { 1: [[0, 10, 'Off'], [11, 255, 'Strobe']], 2: [[0, 99, 'Manual'], [100, 255, 'Sound']] } };
  const b = { channels: ['Dimmer', 'Mode', 'Strobe'], ranges: { 1: [[0, 9, 'Reset'], [10, 19, 'Sound'], [20, 255, 'Manual']], 2: [[0, 99, 'Strobe'], [100, 255, 'Off']] } };
  assert.deepEqual(across(a, b, { 0: 255, 1: 0, 2: 100 }).v, { 0: 255, 1: 10, 2: 100 });
  assert.deepEqual(across(a, b, { 0: 255, 1: 255 }).v, { 0: 255, 2: 99 });
  const none = across(a, ['Dimmer', 'Strobe', 'Mode'], { 0: 255, 1: 200, 2: 150 });
  assert.deepEqual(none.v, { 0: 255 });
  assert.deepEqual(none.r.missed, ['Strobe', 'Mode']);
  assert.deepEqual(across(['Dimmer', 'Control', 'Ch 3'], ['Dimmer', 'Control', 'Ch 3', 'Zoom'], { 0: 1, 1: 250, 2: 9 }).v, { 0: 1 }); // could be a reset
});

test("the new light's own settings: aim and unmatched channels stay, what's copied is replaced", () => {
  const chs = ['Pan', 'Tilt', 'Dimmer', 'Red', 'Green', 'Blue', 'Gobo Wheel'];
  const { v, r } = across(DRGB, chs, { 0: 255, 1: 1, 2: 2, 3: 3 }, { 0: 77, 1: 66, 2: 5, 6: 40 });
  assert.deepEqual(v, { 0: 77, 1: 66, 2: 255, 3: 1, 4: 2, 5: 3, 6: 40 });
  assert.equal(r.replaced, 1);
  const aim = across(['Pan', 'Tilt', 'Dimmer'], ['Pan', 'Tilt', 'Dimmer'], { 0: 1, 1: 2 }, { 2: 50 });
  assert.deepEqual(aim.v, { 2: 50 }); // nothing to copy: left alone
  assert.deepEqual([aim.r.looks, aim.r.aims, aim.r.skipped], [0, true, []]);
});

test('chases made from lights: the new light runs with the old one and nobody else moves', () => {
  const pars = ['a', 'b', 'c'].map((id, i) => ({ id, name: id, profile: 'drgb', address: 1 + i * 4 })), neu = { id: 'n', name: 'n', profile: 'rgb', address: 100 };
  for (const change of ['both', 'brightness', 'colour']) for (const pattern of Object.keys(PATTERNS).filter((k) => PATTERNS[k].for.includes(change))) {
    const s = showOf([...pars, neu], [], { chases: [newLightChase('c', 'C', { change, pattern, lights: pars.map((f) => ({ fx: f.id })), colors: ['#ff0000', '#00ff00'] })] });
    const was = clone(s);
    assert.equal(copyLooks(s, 'b', 'n').chases, 1);
    const ch = s.chases[0];
    assert.deepEqual(ch.lights, [...was.chases[0].lights, { fx: 'n' }]);
    assert.deepEqual(ch.grid.map((r) => r.slice(0, 3)), was.chases[0].grid);
    assert.deepEqual(ch.grid.map((r) => r[3]), was.chases[0].grid.map((r) => r[1]));
    for (const t of [0.1, 0.6, 1.1, 1.6]) { // the light output of the others is untouched
      const go = (x) => [...applyChase(new Float32Array(512).fill(200), x.chases[0], t, 1, new Map(), x.fixtures, 120).slice(0, 12)];
      assert.deepEqual(go(s), go(was));
    }
  }
  const same = showOf([...pars, neu], [], { chases: [newLightChase('c', 'C', { pattern: 'blink', lights: [{ fx: 'a' }, { fx: 'b' }] })] });
  copyLooks(same, 'a', 'n');
  assert.equal(same.chases[0].pattern, 'blink'); // comes out the same, so it's still that pattern
});

test('chases: sections, lights that cannot do it, and lights already in it', () => {
  const bar = (n) => ['Dimmer', ...Array(n).fill(['Red', 'Green', 'Blue']).flat()];
  const lights = [0, 1].map((sec) => ({ fx: 'a', sec }));
  const go = (to, o = {}) => { const s = showOf([fx('a', bar(2), 1), fx('b', to, 100)], [], { chases: [newLightChase('c', 'C', { lights: clone(lights), pattern: 'each', ...o })] }); const r = copyLooks(s, 'a', 'b'); return { r, ch: s.chases[0] }; };
  assert.deepEqual(go(bar(4)).ch.lights.slice(2), [0, 1, 2, 3].map((sec) => ({ fx: 'b', sec })));
  assert.deepEqual(go(bar(4)).ch.grid[0], ['#ffffff', null, '#ffffff', '#ffffff', null, null]);
  assert.deepEqual(go(DRGB).ch.lights[2], { fx: 'b' });
  const no = go(['Dimmer'], { change: 'colour', pattern: 'move' });
  assert.deepEqual([no.r.chases, no.r.skipped, no.ch.lights.length], [0, ['C'], 2]);
  const s = showOf([fx('a', DRGB, 1), fx('b', DRGB, 9)], [], { chases: [newLightChase('c', 'C', { lights: [{ fx: 'a' }, { fx: 'b' }] })] }), was = clone(s);
  assert.equal(copyLooks(s, 'a', 'b').chases, 0);
  assert.deepEqual(s, was);
});

test('chases through looks come along with their looks; effects only where the old light is ticked', () => {
  const s = showOf([fx('a', DRGB, 1), fx('b', DRGB, 9), fx('d', ['Dimmer'], 20)], [{ a: { 0: 255 } }, {}], {
    chases: [{ ...newChase('c', 'Old'), steps: ['s0', 's1'] }, { ...newChase('c2', 'Other'), steps: ['s1'] }],
    effects: [{ ...newEffect('e1', 'All') }, { ...newEffect('e2', 'One'), fixtures: ['a'] }, { ...newEffect('e3', 'Not', 'strobe'), fixtures: ['d'] }],
  });
  const chases = clone(s.chases), r = copyLooks(s, 'a', 'b');
  assert.deepEqual([r.looks, r.chases, r.effects], [1, 1, 1]);
  assert.deepEqual(s.chases, chases);
  assert.deepEqual(s.effects.map((e) => e.fixtures), [[], ['a', 'b'], ['d']]);
  assert.deepEqual(copyLooks(s, 'a', 'd').skipped, ['One']); // a rainbow on a plain dimmer
});

test('the best light to copy from is the same kind in the most looks', () => {
  const s = showOf([fx('dim', ['Dimmer'], 1), fx('p1', DRGB, 9), fx('p2', DRGB, 20), fx('new', DRGB, 30)], [{ dim: { 0: 1 }, p2: { 0: 1 } }, { dim: { 0: 1 } }]);
  assert.equal(bestSource(s, 'new').id, 'p2');
  s.scenes[0].values = { dim: { 0: 1 } };
  assert.equal(bestSource(s, 'new').id, 'dim');
});

test('real shows: every light copied to a new one changes nothing else, and it survives saving', () => {
  for (const file of ['../demo/Demo Show.stageq', '../diagnostic/Diagnostic Show/Diagnostic Show.stageq']) {
    const show = tidyShow(JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8')));
    for (const src of show.fixtures) {
      const s = clone(show);
      s.fixtures.push({ ...clone(src), id: 'new1', name: 'New', universe: 9, address: 1 });
      const was = clone(s), r = copyLooks(s, src.id, 'new1');
      assert.deepEqual(without(s, 'new1'), without(was, 'new1'));
      assert.deepEqual([s.cues, s.live, s.settings, s.stage, s.fixtures], [was.cues, was.live, was.settings, was.stage, was.fixtures]);
      assert.equal(r.looks, was.scenes.filter((x) => { const v = (x.values || {})[src.id]; return v && Object.keys(v).some((i) => !/\b(pan|tilt)\b/i.test(fixtureChannels(src)[i])); }).length);
      assert.deepEqual(tidyShow(clone(s)), s); // opening the saved show again
      // The new light really lights like the old one, in looks and on a song's timeline.
      const chs = fixtureChannels(src), scenes = new Map(s.scenes.map((x) => [x.id, x])), neu = s.fixtures.at(-1);
      for (const sc of s.scenes) {
        const events = [{ time: 0, fade: 0, sceneId: sc.id }], look = timelineLook(new Float32Array(9 * 512), events, 1, scenes, s.fixtures);
        chs.forEach((n, i) => { if (!/\b(pan|tilt)\b/i.test(n)) assert.equal(look[dmxIndex(neu, i)], look[dmxIndex(src, i)]); });
      }
    }
  }
});

test('any library light to any other: values stay 0-255 on channels the new light has', () => {
  const lib = JSON.parse(readFileSync(new URL('../renderer/fixtures/library.json', import.meta.url), 'utf8')).fixtures;
  const all = lib.flatMap((f) => f.modes.map((m) => ({ profile: 'library', channels: m.c, ...(m.r && typeof Object.values(m.r)[0] === 'object' ? { ranges: m.r } : {}) })));
  let seed = 7; const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;
  for (let k = 0; k < 4000; k++) {
    const a = { ...all[rnd(all.length)], id: 'a', address: 1 }, b = { ...all[rnd(all.length)], id: 'b', address: 1, universe: 2 };
    const v = Object.fromEntries(a.channels.map((_, i) => [i, rnd(256)]).filter(() => rnd(3)));
    const s = showOf([a, b], [{ a: v }], { chases: [newLightChase('c', 'C', { lights: [{ fx: 'a' }] })], effects: [{ ...newEffect('e', 'E'), fixtures: ['a'] }] });
    copyLooks(s, 'a', 'b');
    assert.deepEqual(s.scenes[0].values.a, v);
    for (const [i, x] of Object.entries(s.scenes[0].values.b || {})) assert.ok(Number(i) < b.channels.length && Number.isInteger(x) && x >= 0 && x <= 255 && !/\b(pan|tilt)\b/i.test(b.channels[i]), `${b.channels[i]} = ${x}`);
    assert.ok(targetFor('s0', new Map([['s0', s.scenes[0]]]), s.fixtures).levels.length >= Object.keys(v).length);
  }
});

test('a chase that follows the beam layouts still does after a light joins it', () => {
  const chs = Array(6).fill(['Red', 'Green', 'Blue']).flat(), grid = (cols) => ({ layout: { kind: 'grid', cols } });
  const join = (more, count = 6) => {
    const a = fx('a', chs, 1, grid(3)), b = fx('b', chs.slice(0, count * 3), 101, more);
    const ch = newLightChase('c', 'C', { pattern: 'rows', lights: Array.from({ length: 6 }, (_, sec) => ({ fx: 'a', sec })), fixtures: [a] });
    const s = showOf([a, b], [], { chases: [ch] });
    assert.equal(copyLooks(s, 'a', 'b').chases, 1);
    return [ch.pattern, ch.grid.map((r) => r.map((v) => (v ? 1 : 0)).join(''))];
  };
  assert.deepEqual(join(grid(3)), ['rows', ['111000111000', '000111000111']]);
  assert.deepEqual(join(grid(2), 4), ['rows', ['1110001100', '0001110011']]);
  assert.deepEqual(join({}), ['rows', ['111000111111', '000111000000']], 'its own layout: one row');
  assert.deepEqual(join(grid(2)), ['custom', ['111000111000', '000111000111']], 'three rows would make the chase longer for the first light');
});
