'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { NetworkFiles, serverOf, isForeignUrl, showName } = require('../src/network-files');
const { relinkFromFolder, collectAudio } = require('../src/show-folder');

const tmpdir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'network-'));
const NAS = '\\\\NAS\\Music\\Song.wav';
// A file address in the shape Node takes for a URL object.
const ADDRESS = { href: 'file://nas/share/a.wav', protocol: 'file:', hostname: 'nas', pathname: '/share/a.wav' };
const make = (opts = {}) => {
  const asked = [];
  const file = opts.file || path.join(tmpdir(), 'list.json');
  const n = new NetworkFiles(file, { platform: 'win32', ask: async (s) => { asked.push(s); return opts.answer ?? false; }, known: opts.known });
  return { n, asked, file };
};

test('serverOf tells this computer from another, however it is written', () => {
  for (const p of ['C:\\Music\\Song.wav', 'x:/Music/Song.wav', '\\\\?\\C:\\Music\\Song.wav', 'Audio\\Song.wav', '\\Music\\Song.wav', 'C:\\Shows\\..\\Song.wav', '']) assert.equal(serverOf(p), null, String(p));
  for (const p of [NAS, '//nas/Music/a.wav', '\\/nas/a', '/\\nas\\a', '\\\\\\nas\\a', ' \\\\nas\\a', '\\\\?\\UNC\\nas\\a']) assert.equal(serverOf(p), 'nas', p);
  for (const p of ['\\\\.\\pipe\\x', '\\\\?\\GLOBALROOT\\Device\\Mup\\nas\\a', 'file://nas/a.wav', 'http://nas/a.wav', '::{208D2C60}\\\\\\nas', '\\\\',
    '\\\\?\\C:\\..\\UNC\\nas\\share\\a.wav', '//./C:/../UNC/nas/share/a.wav', '\\\\?\\C:\\x\\.. \\..\\UNC\\nas\\a', '\\\\?\\UNC\\nas\\..\\other\\a.wav', '\\\\nas\\..\\other\\a.wav',
    '\\\\.\\UNC\\nas\\a', '//?/unc/NAS/a', '\\??\\UNC\\nas\\a', null, undefined, 5, ['\\\\nas\\a'], ADDRESS]) assert.equal(serverOf(p), '', p);
  assert.equal(serverOf('\\\\bac\u212Aup\\a') === 'backup', false); // a lookalike letter (the Kelvin sign)
  assert.equal(serverOf('\\\\nas@SSL\\a'), 'nas@ssl'); // the web version of a name is not the same computer
});

test('a show can not reach a computer the person has not used', async () => {
  const { n, asked } = make();
  assert.equal(await n.allowed('C:\\Song.wav'), true);
  assert.equal(await n.allowed(NAS), false);
  assert.equal(asked.length, 0); // only opening a show asks, never GO
  assert.equal(await n.check([NAS, '//nas/Music/b.wav', 'C:\\c.wav']), false);
  assert.deepEqual(asked, [['nas']]);
  assert.equal(await n.allowed(NAS), false);
  await n.check([NAS]);
  assert.equal(asked.length, 2); // asks again next time
});

test('yes is remembered, for that computer only', async () => {
  const { n, asked, file } = make({ answer: true });
  assert.equal(await n.check([NAS]), true);
  assert.equal(await n.allowed('\\\\nas\\Other\\b.wav'), true);
  assert.equal(await n.allowed('\\\\nas2\\Music\\b.wav'), false);
  assert.equal(await n.allowed('\\\\.\\pipe\\nas'), false);
  const later = make({ file });
  assert.equal(await later.n.allowed(NAS), true);
  await later.n.check([NAS]);
  assert.equal(asked.length + later.asked.length, 1);
});

test('while the question is open its songs are missing, not waiting', async () => {
  let answer;
  const n = new NetworkFiles(path.join(tmpdir(), 'l.json'), { platform: 'win32', ask: () => new Promise((r) => { answer = r; }) });
  const asked = n.check([NAS]);
  assert.equal(await n.allowed(NAS), false);
  while (!answer) await new Promise((r) => setTimeout(r, 5));
  answer(true);
  assert.equal(await asked, true);
  assert.equal(await n.allowed(NAS), true);
});

test('a trusted computer is no way in to another, and only text is a file', async () => {
  const { n } = make();
  await n.trust(NAS);
  for (const p of ['\\\\?\\UNC\\nas\\..\\other\\a.wav', '\\\\nas\\..\\other\\a.wav', '\\\\?\\C:\\..\\UNC\\other\\a.wav', ADDRESS]) assert.equal(await n.allowed(p), false, JSON.stringify(p));
  assert.equal(await new NetworkFiles('/nowhere/l.json', { platform: 'darwin' }).allowed(ADDRESS), false);
  assert.deepEqual((await collectAudio({ cues: [{ type: 'audio', file: ADDRESS }] }, tmpdir())).missing, []);
});

test('the question shows the end of a long name, and marks what it can not show', () => {
  assert.equal(showName('nas'), 'nas');
  const long = showName(`nas.${'a'.repeat(100)}.evil.example`);
  assert.ok(long.startsWith('nas.') && long.includes('[…]') && long.endsWith('.evil.example') && long.length <= 81);
  assert.equal(showName('na\u200Bs'), 'na\uFFFDs');
});

test('files the person picked, and shows opened before, are never asked about', async () => {
  const picked = make();
  picked.n.trust(NAS); // not awaited: the window asks for the file straight away
  assert.equal(await picked.n.allowed(NAS), true);
  const recent = make({ known: async () => ['\\\\nas\\Shows\\Gig\\Gig.stageq'] });
  assert.equal(await recent.n.allowed(NAS), true);
  await recent.n.check([NAS]);
  assert.equal(recent.asked.length, 0);
});

test('a damaged list, or a show with odd data, is harmless', async () => {
  const file = path.join(tmpdir(), 'l.json'); fs.writeFileSync(file, '{"servers":');
  const { n, asked } = make({ file, answer: true });
  await n.check([undefined, 5, {}, NAS]);
  assert.deepEqual(asked, [['nas']]);
  const many = make();
  await many.n.check(Array.from({ length: 50 }, (_, i) => `\\\\pc${i}\\a.wav`));
  assert.equal(many.asked[0].length, 5);
});

test('nothing changes on a Mac', async () => {
  const n = new NetworkFiles('/nowhere/l.json', { platform: 'darwin', ask: () => assert.fail('asked') });
  assert.equal(await n.allowed('/Volumes/NAS/Song.wav'), true);
  assert.equal(await n.check([NAS]), false);
});

test('songs that may not be looked at: found in the Audio folder if there, else missing', async () => {
  const dir = tmpdir();
  fs.mkdirSync(path.join(dir, 'Audio')); fs.writeFileSync(path.join(dir, 'Audio', 'Song.wav'), 'x');
  const looked = [];
  const allowed = async (p) => { looked.push(p); return false; };
  const show = { audioFolder: 'copy', cues: [{ type: 'audio', file: NAS }, { type: 'audio', file: '\\\\nas\\Gone.wav' }] };
  assert.equal(await relinkFromFolder(show, dir, { allowed }), 1);
  assert.equal(show.cues[0].file, path.join(dir, 'Audio', 'Song.wav'));
  const r = await collectAudio({ cues: [show.cues[1]] }, dir, null, { allowed });
  assert.deepEqual([r.missing, r.copied], [['\\\\nas\\Gone.wav'], 0]);
});

test('the window only loads its own files', () => {
  const win = (u, own) => isForeignUrl(u, own, 'win32');
  for (const u of ['file:///C:/Program%20Files/StageQ/renderer/index.html', 'https://example.com/', 'data:image/png;base64,AA']) assert.equal(win(u), false, u);
  for (const u of ['file://nas/a.png', 'file:////nas/a.png', 'file:///%5C%5Cnas/a.png', 'file:///%3F%3F/UNC/nas/a.png']) assert.equal(win(u), true, u);
  assert.equal(win('file://nas/StageQ/renderer/index.html', 'nas'), false); // StageQ itself runs from there
});
