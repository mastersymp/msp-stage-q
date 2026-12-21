import test from 'node:test';
import assert from 'node:assert/strict';
import { layoutButtons, fits, touching, clusterOf, firstFree, rowsUsed } from '../renderer/livegrid.js';

const B = (id, col, row, w = 1, h = 1, extra = {}) => ({ id, col, row, w, h, ...extra });

test('old shows get packed in reading order', () => {
  const bs = layoutButtons([{ id: 'a' }, { id: 'b' }, { id: 'c' }], 2);
  assert.deepEqual(bs.map((b) => [b.col, b.row]), [[0, 0], [1, 0], [0, 1]]);
  assert.equal(rowsUsed(bs), 2);
});

test('a big button blocks its cells', () => {
  const bs = [B('a', 0, 0, 2, 2)];
  assert.equal(fits(bs, 'x', 1, 1, 1, 1, 4), false);
  assert.equal(fits(bs, 'x', 2, 0, 2, 1, 4), true);
  assert.equal(fits(bs, 'x', 3, 0, 2, 1, 4), false); // off the edge
  assert.deepEqual(firstFree(bs, 4, 2, 2), { col: 2, row: 0 });
});

test('touching means sharing an edge, not a corner or a gap', () => {
  assert.ok(touching(B('a', 0, 0), B('b', 1, 0)));
  assert.ok(touching(B('a', 0, 0, 2, 2), B('b', 1, 2)));
  assert.ok(!touching(B('a', 0, 0), B('b', 1, 1)));
  assert.ok(!touching(B('a', 0, 0), B('b', 2, 0)));
});

test('touching buttons chain into one group; gaps and flash buttons split them', () => {
  const bs = [B('a', 0, 0), B('b', 1, 0), B('c', 1, 1), B('d', 3, 0), B('f', 2, 1, 1, 1, { mode: 'flash' })];
  assert.deepEqual(clusterOf(bs, 'a').sort(), ['b', 'c']);
  assert.deepEqual(clusterOf(bs, 'd'), []);
  assert.deepEqual(clusterOf(bs, 'f'), []);
});

import { assignTouchGroups, touchGroupOf, layoutButtons as layout2 } from '../renderer/livegrid.js';

test('touch groups are saved and survive a new layout', () => {
  const bs = [
    { id: 'r', col: 0, row: 0, w: 1, h: 1 }, { id: 'g', col: 1, row: 0, w: 1, h: 1 }, { id: 'b', col: 2, row: 0, w: 1, h: 1 },
    { id: 'chase', col: 4, row: 0, w: 1, h: 1 },
  ];
  assignTouchGroups(bs);
  assert.equal(bs[0].tg, bs[1].tg); assert.equal(bs[1].tg, bs[2].tg);
  assert.equal(bs[3].tg, 0);
  assert.deepEqual(touchGroupOf(bs, 'g').sort(), ['b', 'r']);
  assert.deepEqual(touchGroupOf(bs, 'chase'), []);
  // fewer columns pushes buttons around, but the saved groups stand
  layout2(bs, 2);
  assert.deepEqual(touchGroupOf(bs, 'r').sort(), ['b', 'g']);
  assert.deepEqual(touchGroupOf(bs, 'chase'), []);
});

test('flash buttons never take turns', () => {
  const bs = [{ id: 'a', col: 0, row: 0 }, { id: 'f', col: 1, row: 0, mode: 'flash' }];
  assignTouchGroups(bs);
  assert.deepEqual(touchGroupOf(bs, 'f'), []);
});
