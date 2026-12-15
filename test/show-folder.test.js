'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const sf = require('../src/show-folder');

const tmpdir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'showfolder-'));

test('copies each song into the Audio folder once, renames clashes, reports missing files', async () => {
  const root = tmpdir();
  fs.mkdirSync(path.join(root, 'a')); fs.mkdirSync(path.join(root, 'b'));
  const s1 = path.join(root, 'a', 'Song.wav'), s2 = path.join(root, 'b', 'Song.wav');
  fs.writeFileSync(s1, Buffer.alloc(100, 1)); fs.writeFileSync(s2, Buffer.alloc(200, 2));
  const show = { cues: [
    { type: 'audio', file: s1 }, { type: 'audio', file: s1 }, { type: 'audio', file: s2 },
    { type: 'audio', file: path.join(root, 'gone.wav') }, { type: 'wait' },
  ] };
  const dir = path.join(root, 'Show');
  const r = await sf.collectAudio(show, dir);
  assert.equal(r.copied, 2);
  assert.deepEqual(r.missing, [path.join(root, 'gone.wav')]);
  assert.equal(r.map[s1], path.join(dir, 'Audio', 'Song.wav'));
  assert.equal(r.map[s2], path.join(dir, 'Audio', 'Song (2).wav'));
  assert.equal(fs.readFileSync(r.map[s2]).length, 200);
  sf.applyMap(show, r.map);
  assert.equal(show.cues[1].file, r.map[s1]);
  assert.equal(show.cues[3].file, path.join(root, 'gone.wav'));
  // Saving again copies nothing: the cues already point inside the folder.
  const again = await sf.collectAudio(show, dir);
  assert.equal(again.copied, 0);
  assert.deepEqual(Object.keys(again.map), []);
  // A fresh show using the same originals reuses the earlier copies.
  const other = await sf.collectAudio({ cues: [{ type: 'audio', file: s1 }, { type: 'audio', file: s2 }] }, dir);
  assert.equal(other.copied, 0); assert.equal(other.reused, 2);
  assert.equal(other.map[s2], path.join(dir, 'Audio', 'Song (2).wav'));
  assert.deepEqual(fs.readdirSync(path.join(dir, 'Audio')).sort(), ['Song (2).wav', 'Song.wav']);
});

test('a moved show folder finds its songs in its Audio folder', async () => {
  const root = tmpdir();
  fs.mkdirSync(path.join(root, 'Audio'));
  fs.writeFileSync(path.join(root, 'Audio', 'Intro.wav'), 'x');
  const show = { audioFolder: true, cues: [{ type: 'audio', file: '/Volumes/Old/Show/Audio/Intro.wav' }, { type: 'audio', file: 'C:\\Shows\\Audio\\Nope.wav' }] };
  assert.equal(await sf.relinkFromFolder(show, root), 1);
  assert.equal(show.cues[0].file, path.join(root, 'Audio', 'Intro.wav'));
  assert.equal(await sf.relinkFromFolder({ cues: [{ type: 'audio', file: '/x/Intro.wav' }] }, root), 0);
});

test('move takes the originals out of their folders', async () => {
  const root = tmpdir();
  const src = path.join(root, 'Song.wav');
  fs.writeFileSync(src, Buffer.alloc(50, 3));
  const show = { cues: [{ type: 'audio', file: src }] };
  const r = await sf.collectAudio(show, path.join(root, 'Show'), null, { move: true });
  assert.equal(r.copied, 1);
  assert.equal(fs.existsSync(src), false);
  assert.equal(fs.readFileSync(r.map[src]).length, 50);
});

test('a new show is saved in a folder named after it', () => {
  assert.equal(sf.projectPath(path.join('/Shows', 'Gig.stageq')), path.join('/Shows', 'Gig', 'Gig.stageq'));
  assert.equal(sf.projectPath(path.join('/Shows', 'Gig')), path.join('/Shows', 'Gig', 'Gig.stageq'));
  // already inside a folder with the show's name: no folder inside the folder
  assert.equal(sf.projectPath(path.join('/Shows', 'Gig', 'Gig.stageq')), path.join('/Shows', 'Gig', 'Gig.stageq'));
});
