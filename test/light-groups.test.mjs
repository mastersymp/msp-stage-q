import test from 'node:test';
import assert from 'node:assert/strict';
import { joinGroups, groupsToJoin, clickGroup, groupOn, groupOnly, nameProblem, suggestName, tidyGroups } from '../renderer/light-groups.js';
import { applyTemplate, makeTemplate, templateParts } from '../renderer/rig-template.js';

const lights = (...ids) => ids.map((id) => ({ id, name: id, address: 1, channels: ['Dimmer'] }));
const g = { id: 'g1', name: 'Front', lights: ['a', 'b'] };
const picked = (...x) => [...clickGroup(...x)].sort().join('');

test('a click picks just the group, again lets go; Shift adds it or takes it out', () => {
  assert.equal(picked(g, new Set(), false), 'ab');
  assert.equal(picked(g, new Set(['c']), false), 'ab');
  assert.equal(picked(g, new Set(['a', 'b']), false), '');
  assert.equal(picked(g, new Set(['a', 'b', 'c']), false), 'ab', 'more than the group was picked');
  assert.equal(picked(g, new Set(['a', 'c']), true), 'abc');
  assert.equal(picked(g, new Set(['a', 'b', 'c']), true), 'c');
  assert.ok(groupOn(g, new Set(['a', 'b', 'c'])) && !groupOnly(g, new Set(['a', 'b', 'c'])) && !groupOn(g, new Set(['a'])));
});

test('a show without groups stays without, and a damaged list is made safe', () => {
  const plain = { fixtures: lights('a') }, was = JSON.stringify(plain);
  assert.equal(JSON.stringify(tidyGroups(plain)), was);
  for (const bad of [null, 5, 'x', {}, [], [null, 3, { id: 'x' }, { lights: ['a'] }, { id: 'y', lights: 'a' }, { id: 'z', lights: ['gone'] }]]) assert.equal('lightGroups' in tidyGroups({ fixtures: lights('a'), lightGroups: bad }), false);
  const s = tidyGroups({ fixtures: lights('a', 'b'), lightGroups: [{ id: '1', lights: ['a', 'a', 'gone'] }, { id: '1', name: 'twin', lights: ['b'] }] });
  assert.deepEqual(s.lightGroups, [{ id: '1', name: 'Group', lights: ['a'] }]);
});

test('names from a file are tidied, and two the same get a number', () => {
  const names = (...list) => tidyGroups({ fixtures: lights('a'), lightGroups: list.map((name, i) => ({ id: `g${i}`, name, lights: ['a'] })) }).lightGroups.map((x) => x.name);
  assert.deepEqual(names({ toString: 1 }, ['x'], 7, null, undefined, '  '), ['Group', 'Group 2', 'Group 3', 'Group 4', 'Group 5', 'Group 6']);
  assert.deepEqual(names('Front', 'front ', 'Front 2', 'FRONT'), ['Front', 'front 2', 'Front 2 2', 'FRONT 3']);
  const long = names('x'.repeat(5000), 'x'.repeat(5000));
  assert.deepEqual(long.map((n) => n.length), [40, 40]); assert.notEqual(long[0], long[1]);
  assert.equal('lightGroups' in tidyGroups({ fixtures: lights('a'), lightGroups: [{ id: { toString: 1 }, name: 'x', lights: ['a'] }] }), false);
});

test('a light can join the groups of the one its looks are copied from', () => {
  const s = { lightGroups: [{ id: '1', name: 'A', lights: ['a'] }, { id: '2', name: 'B', lights: ['a', 'n'] }, { id: '3', name: 'C', lights: ['b'] }] };
  assert.deepEqual(groupsToJoin(s, 'a', 'n').map((x) => x.name), ['A']);
  assert.equal(joinGroups(s, 'a', 'n'), 1);
  assert.deepEqual(s.lightGroups.map((x) => x.lights.join('')), ['an', 'an', 'b']);
});

test('names: suggested from the lights, and never two the same', () => {
  assert.equal(suggestName(['Front wash 1', 'Front wash 2']), 'Front wash');
  assert.equal(suggestName(['Par 1 left', 'Par 1 right']), 'Par');
  assert.equal(suggestName(['Par 1', 'Mover 1']), '');
  assert.equal(suggestName(['Par 1']), '');
  assert.match(nameProblem([g], ' front '), /already/);
  assert.equal(nameProblem([g], 'FRONT', 'g1'), '');
  assert.match(nameProblem([g], '  '), /Type a name/);
});

test('groups travel in lighting templates with the lights', () => {
  const rig = { fixtures: lights('a', 'b'), stage: {}, lightGroups: [g] }, tpl = makeTemplate(rig);
  assert.deepEqual(tpl.lightGroups, [g]);
  assert.equal('lightGroups' in makeTemplate({ fixtures: lights('a') }), false);
  assert.match(templateParts({}, tpl)[0].title, /light groups/);
  const other = { fixtures: lights('z'), lightGroups: [{ id: 'mine', name: 'Mine', lights: ['z'] }] };
  assert.deepEqual(applyTemplate(other, tpl).show.lightGroups, [g], "the old lights' groups go with them");
  assert.deepEqual(applyTemplate(other, tpl, { scenes: true }).show.lightGroups, other.lightGroups, 'lights not ticked');
  // Some of the same lights, and another group with the same name
  assert.deepEqual(applyTemplate({ fixtures: lights('b', 'z'), lightGroups: [{ id: 'mine', name: 'front', lights: ['b', 'z'] }] }, tpl).show.lightGroups, [{ id: 'mine', name: 'front', lights: ['b'] }, { ...g, name: 'Front 2' }]);
  // The same rig again, from before it had groups: the show's stay
  const old = makeTemplate({ fixtures: lights('a', 'b') });
  assert.deepEqual(applyTemplate(rig, old).show.lightGroups, [g]);
  assert.deepEqual(applyTemplate({ ...rig, lightGroups: [{ ...g, name: 'Was' }, { id: 'g2', name: 'Back', lights: ['b'] }] }, tpl).show.lightGroups.map((x) => x.name), ['Front', 'Back']);
});
