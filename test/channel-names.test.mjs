import test from 'node:test';
import assert from 'node:assert/strict';
import { NAME_GROUPS, followNames, isPlainName, menuName, nameNote, namedAs } from '../renderer/channel-names.js';
import { colourFaders } from '../renderer/colorwheel.js';
import { fixtureChannels, masterChannels, outputChannels } from '../renderer/engine.js';
import { isMover } from '../renderer/aim.js';
import { applyLightAuto } from '../renderer/automation.js';

const group = (g) => NAME_GROUPS.find(([n]) => n.startsWith(g))[1];
const fx = (id, channels, address = 1, more = {}) => ({ id, name: id, profile: 'custom', channels, address, ...more });
const line = (target, param, id = `${target}/${param}`) => ({ id, target, param, points: [{ t: 0, v: 1 }] });
const showOf = (fixtures, lanes = [], chases = []) => ({ fixtures, cues: [{ id: 'c', name: 'Song', lightAuto: lanes }], chases });
// Rename as Patch does, and return the lights each line moves, before and after.
function rename(show, ids, names) {
  const s = structuredClone(show), sent = (x) => x.cues[0].lightAuto.map((l) => [...applyLightAuto(new Float32Array(512), [l], 0, x.fixtures)].flatMap((v, i) => (v ? [i] : [])));
  const before = sent(s), r = followNames(s, ids, names);
  assert.deepEqual(s, show, 'working it out changes nothing');
  for (const x of r.follow) Object.assign(x.on, x.set);
  for (const f of s.fixtures) if (ids.includes(f.id)) Object.assign(f, namedAs(f, names));
  return { s, r, before, after: sent(s) };
}

test('every brightness and colour name in the menu does what it says', () => {
  for (const n of group('Brightness')) {
    assert.deepEqual(outputChannels(fx('a', ['Ch 1', n])), { scale: [1], off: [1], whole: true }, n);
    assert.deepEqual(masterChannels(fx('a', ['Ch 1', n])), [1], n);
  }
  for (const n of group('Colour')) assert.deepEqual(outputChannels(fx('a', ['Ch 1', n])).off, [1], `Blackout: ${n}`);
  const all = group('Colour');
  assert.deepEqual(colourFaders(['Ch 1', ...all.filter((n) => !['Cyan', 'Magenta', 'Yellow'].includes(n))]).length, all.length - 3);
  assert.deepEqual(colourFaders(['Cyan', 'Magenta', 'Yellow']), [0, 1, 2]);
  for (const n of group('Fine')) assert.deepEqual(outputChannels(fx('a', [n.replace(' fine', ''), n])).off, [0, 1], n);
  assert.ok(isMover(fx('a', ['Pan', 'Tilt'])));
  // and nothing else in it is taken for a light's brightness or colour
  for (const g of ['Movement', 'Strobe', 'Other jobs']) for (const n of group(g)) assert.deepEqual(outputChannels(fx('a', [n])).off, [], n);
});

test('the names people get wrong are the reason for the menu', () => {
  for (const n of ['Rde', 'Dimer', 'Dim', 'R']) {
    assert.deepEqual(outputChannels(fx('a', [n])).off, [], n);
    assert.equal(menuName(n), null);
    assert.match(nameNote(n), /won't treat/);
  }
  assert.equal(menuName('warm white'), 'Warm White');
  assert.match(nameNote(' red '), /same as Red/);
  assert.match(nameNote('Red 2'), /as a colour/);
  assert.match(nameNote('Dimmer Master'), /Blackout knows/);
  assert.ok(isPlainName('Ch 12') && isPlainName('') && !isPlainName('Chase'));
});

test('naming a light: a built-in type becomes Custom only when a name changes', () => {
  assert.deepEqual(namedAs({ profile: 'rgb' }, ['Red', 'Green', 'Blue']), {});
  assert.deepEqual(namedAs({ profile: 'rgb' }, ['Red', 'Green', 'White']), { profile: 'custom', channels: ['Red', 'Green', 'White'] });
  assert.deepEqual(namedAs({ profile: 'library', channels: ['Red'] }, ['Lime']), { channels: ['Lime'] });
});

test('automation follows a new name, and moves the same channels', () => {
  const lights = [fx('a', ['Dimer', 'Rde', 'Zoom']), fx('b', ['Dimer', 'Rde', 'Zoom'], 11)];
  for (const target of ['all', 'type:Custom', 'fx:a']) {
    const { r, before, after, s } = rename(showOf(lights, [line(target, 'Rde'), line(target, 'Zoom')]), ['a', 'b'], ['Dimmer', 'Red', 'Zoom']);
    assert.deepEqual(after, before, target);
    assert.equal(s.cues[0].lightAuto[0].param, 'Red');
    assert.deepEqual([r.follow.length, r.lost.length, r.gained.length], [1, 0, 0]);
  }
  // two names the wrong way round
  const { before, after } = rename(showOf([lights[0]], [line('fx:a', 'Dimer'), line('fx:a', 'Rde')]), ['a'], ['Rde', 'Dimer', 'Zoom']);
  assert.deepEqual(after, before);
});

test('a line for every light of a built-in type follows them when they become Custom', () => {
  const rgb = (id, address) => ({ id, name: id, profile: 'rgb', address });
  const show = showOf([rgb('a', 1), rgb('b', 11), fx('c', ['Red'], 21, { profile: 'library' })], [line('type:RGB', 'Red'), line('type:RGB', 'bright')]);
  const { r, s } = rename(show, ['a', 'b'], ['Amber', 'Green', 'Blue']);
  assert.deepEqual(s.cues[0].lightAuto.map((l) => [l.target, l.param]), [['type:Custom', 'Amber'], ['type:Custom', 'bright']]);
  assert.equal(r.lost.length, 0);
  // not when that would take in other lights
  show.fixtures.push(fx('d', ['Amber'], 31));
  assert.equal(rename(show, ['a', 'b'], ['Amber', 'Green', 'Blue']).r.lost.length, 2);
});

test('what cannot follow is named and left alone', () => {
  const lights = [fx('a', ['Rde', 'Red']), fx('b', ['Rde', 'Red'], 11)];
  const one = rename(showOf(lights, [line('all', 'Rde')]), ['a'], ['Lime', 'Red']); // the other light keeps the old name
  assert.deepEqual([one.r.follow, one.r.lost], [[], [{ kind: 'line', name: 'All lights: Rde in "Song"' }]]);
  assert.equal(one.s.cues[0].lightAuto[0].param, 'Rde');
  const merged = rename(showOf([lights[0]], [line('fx:a', 'Rde')]), ['a'], ['Red', 'Red']); // it would take the other Red too
  assert.equal(merged.r.lost.length, 1);
  assert.deepEqual(rename(showOf([lights[0]], [line('fx:a', 'Red')]), ['a'], ['Red', 'Red']).r, { follow: [], lost: [], gained: [{ kind: 'line', name: 'a: Red in "Song"' }] }); // still moves its own, and one more
  assert.deepEqual(rename(showOf([lights[0]], [line('fx:a', 'Gone')]), ['a'], ['Lime', 'Red']).r, { follow: [], lost: [], gained: [] }); // did nothing before
});

test('one-channel chases follow too, and other chases are left alone', () => {
  const lights = [fx('a', ['Dimmer', 'Zom']), fx('b', ['Dimmer', 'Zom'], 11), fx('c', ['Dimmer', 'Zom'], 21)];
  const ch = (on, more = {}) => ({ id: 'x', name: 'Zooms', change: 'channel', param: 'zom', lights: on.map((id) => ({ fx: id })), ...more });
  const ok = rename(showOf(lights, [], [ch(['a', 'b']), ch(['a'], { change: 'both' })]), ['a', 'b'], ['Dimmer', 'Zoom']);
  assert.deepEqual(ok.s.chases.map((c) => c.param), ['Zoom', 'zom']);
  const not = rename(showOf(lights, [], [ch(['a', 'c'])]), ['a', 'b'], ['Dimmer', 'Zoom']);
  assert.deepEqual(not.r.lost, [{ kind: 'chase', name: 'the chase "Zooms"' }]);
  assert.deepEqual(fixtureChannels(not.s.fixtures[2]), ['Dimmer', 'Zom']);
});

test('brightness lines: says when a light loses the channel they dim, or gets one', () => {
  const bright = (names, was = ['Dimmer', 'Zoom'], target = 'all') => rename(showOf([fx('a', was)], [line(target, 'bright')]), ['a'], names).r;
  assert.equal(bright(['Iris', 'Zoom']).lost[0].name, 'All lights: Brightness in "Song"');
  assert.equal(bright(['Dimmer', 'Zoom'], ['Ch 1', 'Zoom']).gained.length, 1);
  assert.deepEqual(bright(['Dimmer', 'Iris']), { follow: [], lost: [], gained: [] });
  // on a type: the line stays with its lights, and still says it dims less
  const s = showOf([{ id: 'a', name: 'a', profile: 'rgb', address: 1 }], [line('type:RGB', 'bright')]), { r, s: after } = rename(s, ['a'], ['Zoom', 'Green', 'Blue']);
  assert.deepEqual([r.lost.length, after.cues[0].lightAuto[0].target], [1, 'type:Custom']);
});

test('chases and lines that start moving a channel because of its new name are listed', () => {
  const ch = (change, more = {}) => ({ id: 'x', name: 'C', change, lights: [{ fx: 'a' }], ...more });
  const run = (chase, was, names) => { const { follow, lost, gained } = rename(showOf([fx('a', was)], [], [chase]), ['a'], names).r; return [follow, lost, gained].map((x) => x.length).join(); };
  assert.equal(run(ch('channel', { param: 'Zoom' }), ['Zoom', 'Ch 2'], ['Zoom', 'Zoom']), '0,0,1');
  assert.equal(run(ch('brightness'), ['Dimmer', 'Ch 2'], ['Iris', 'Ch 2']), '0,1,0');
  assert.equal(run(ch('colour'), ['Red', 'Green', 'Blue', 'Ch 4'], ['Red', 'Green', 'Blue', 'White']), '0,0,1');
  assert.equal(run(ch('looks'), ['Dimmer'], ['Red']), '0,0,0');
  assert.equal(rename(showOf([fx('a', ['Ch 1'])], [line('all', 'Red')]), ['a'], ['Red']).r.gained[0].name, 'All lights: Red in "Song"');
});
