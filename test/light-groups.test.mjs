import test from 'node:test';
import assert from 'node:assert/strict';
import { clickGroup, groupOn, groupOnly, nameProblem, suggestName, tidyGroups } from '../renderer/light-groups.js';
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
  // The same rig again, from before it had groups: the show's stay
  const old = makeTemplate({ fixtures: lights('a', 'b') });
  assert.deepEqual(applyTemplate(rig, old).show.lightGroups, [g]);
  assert.deepEqual(applyTemplate({ ...rig, lightGroups: [{ ...g, name: 'Was' }, { id: 'g2', name: 'Back', lights: ['b'] }] }, tpl).show.lightGroups.map((x) => x.name), ['Front', 'Back']);
});
