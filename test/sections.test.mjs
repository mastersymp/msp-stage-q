// Lights with separately coloured sections (LED bars), as the 2D and 3D stage views show them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sectionLights, sectionGroups, sectionCount } from '../renderer/stage.js';

const bar = (n, shape = 'pixel') => ({ id: 'b', profile: 'library', address: 1, channels: Array.from({ length: n }, () => ['Red', 'Green', 'Blue']).flat(), stage: { x: 0.5, y: 0.2, shape } });

test('counts the sections of a pixel bar, and none on single-colour lights', () => {
  assert.equal(sectionCount(bar(4)), 4);
  assert.equal(sectionCount(bar(1)), 0);
  assert.equal(sectionCount(bar(4, 'par')), 0);
  assert.equal(sectionCount({ ...bar(4), stage: null }), 0);
});

test('each section has its own colour and brightness, under the master dimmer', () => {
  const s = sectionLights({ master: 0.5, cells: [[255, 0, 0], [0, 0, 0], [0, 51, 0]] });
  assert.deepEqual(s.map((x) => x.rgb), [[255, 0, 0], [0, 0, 0], [0, 255, 0]]);
  assert.deepEqual(s.map((x) => x.I), [0.5, 0, 0.1]);
  assert.deepEqual(sectionLights({ cells: null }), []);
});

test('groups keep the sections as they are when there is room', () => {
  const s = sectionLights({ master: 1, cells: [[255, 0, 0], [0, 255, 0], [0, 0, 255], [255, 255, 255]] });
  const g = sectionGroups(s, 4);
  assert.deepEqual(g.map((x) => x.o), [-0.375, -0.125, 0.125, 0.375]);
  assert.deepEqual(g.map(({ rgb, I }) => ({ rgb, I })), s);
});

test('many sections mix down to neighbouring groups', () => {
  const cells = Array.from({ length: 32 }, (_, i) => (i < 16 ? [255, 0, 0] : [0, 0, 255]));
  const g = sectionGroups(sectionLights({ master: 1, cells }), 4);
  assert.deepEqual(g.map((x) => x.rgb), [[255, 0, 0], [255, 0, 0], [0, 0, 255], [0, 0, 255]]);
  assert.ok(g.every((x) => x.I === 1));
  const mixed = sectionGroups(sectionLights({ master: 1, cells: [[255, 0, 0], [0, 0, 255]] }), 1);
  assert.deepEqual(mixed, [{ o: 0, rgb: [255, 0, 255], I: 0.5 }]);
});
