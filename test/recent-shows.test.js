'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { RecentShows, checkShow, driveOf } = require('../src/recent-shows');

const tmpdir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'recent-'));

test('driveOf finds the external drive a show is on', () => {
  assert.deepEqual(driveOf('/Volumes/SHOWS/Gig/Gig.stageq', 'darwin'), { root: '/Volumes/SHOWS', name: 'SHOWS' });
  assert.equal(driveOf('/Users/me/Documents/Gig/Gig.stageq', 'darwin'), null);
  assert.deepEqual(driveOf('E:\\Shows\\Gig\\Gig.stageq', 'win32'), { root: 'E:\\', name: 'E:' });
  assert.equal(driveOf('C:\\Users\\me\\Gig.stageq', 'win32'), null);
  assert.deepEqual(driveOf('\\\\nas\\shows\\Gig.stageq', 'win32'), { root: '\\\\nas\\shows\\', name: '\\\\nas\\shows' });
  assert.deepEqual(driveOf('/media/me/SHOWS/Gig.stageq', 'linux'), { root: '/media/me/SHOWS', name: 'SHOWS' });
});

test('checkShow: ok, missing file, drive not connected', async () => {
  const root = tmpdir();
  const f = path.join(root, 'Gig.stageq'); fs.writeFileSync(f, '{}');
  assert.equal((await checkShow(f)).state, 'ok');
  assert.equal((await checkShow(path.join(root, 'gone.stageq'))).state, 'missing');
  // A drive that isn't mounted: /media/<user>/<name> on Linux.
  const st = await checkShow('/media/nobody-here/NO_SUCH_DRIVE/Gig/Gig.stageq', { platform: 'linux' });
  assert.deepEqual(st, { state: 'drive', drive: 'NO_SUCH_DRIVE' });
});

test('recent list: newest first, no duplicates, remembers counts, survives a bad file', async () => {
  const root = tmpdir();
  const store = path.join(root, 'ud', 'recent-shows.json');
  const a = path.join(root, 'A.stageq'), b = path.join(root, 'B.stageq');
  fs.writeFileSync(a, '{}'); fs.writeFileSync(b, '{}');
  const r = new RecentShows(store, { max: 3 });
  await r.add(a, { cues: [1, 2], fixtures: [1] });
  await r.add(b, { cues: [] });
  await r.add(a); // reopened without data: keeps its counts
  let list = await new RecentShows(store).list();
  assert.deepEqual(list.map((e) => e.name), ['A', 'B']);
  assert.equal(list[0].cues, 2); assert.equal(list[0].fixtures, 1);
  assert.equal(list[0].state, 'ok');
  fs.unlinkSync(b);
  list = await new RecentShows(store).list();
  assert.equal(list[1].state, 'missing');
  for (const n of ['C', 'D', 'E']) await r.add(path.join(root, `${n}.stageq`));
  assert.equal(r.items.length, 3);
  await r.remove(path.join(root, 'E.stageq'));
  assert.deepEqual(r.items.map((e) => e.name), ['D', 'C']);
  fs.writeFileSync(store, 'not json');
  assert.deepEqual(await new RecentShows(store).list(), []);
  await r.clear();
  assert.deepEqual(await new RecentShows(store).list(), []);
});
