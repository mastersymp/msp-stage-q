'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { pickAsset, currentBundle, looksLikeDmg, isNewer, pickRelease, findRelease } = require('../src/updater');

const D = 'https://github.com/mastersymp/msp-stage-q/releases/download/v0.12.0/';
const rel = { tag_name: 'v0.12.0', assets: [
  { name: 'MSP-StageQ-0.12.0-mac-arm64.dmg', browser_download_url: D + 'MSP-StageQ-0.12.0-mac-arm64.dmg', size: 10 },
  { name: 'MSP-StageQ-0.12.0-mac-x64.dmg', browser_download_url: D + 'MSP-StageQ-0.12.0-mac-x64.dmg', size: 11 },
  { name: 'MSP-StageQ-Setup-0.12.0.exe', browser_download_url: D + 'MSP-StageQ-Setup-0.12.0.exe', size: 12 },
] };

test('picks the installer for this computer', () => {
  assert.equal(pickAsset(rel, 'darwin', 'arm64').name, 'MSP-StageQ-0.12.0-mac-arm64.dmg');
  assert.equal(pickAsset(rel, 'darwin', 'x64').name, 'MSP-StageQ-0.12.0-mac-x64.dmg');
  assert.equal(pickAsset(rel, 'win32', 'x64').name, 'MSP-StageQ-Setup-0.12.0.exe');
  assert.equal(pickAsset(rel, 'linux', 'x64'), null);
});

test('only downloads from this repo', () => {
  const bad = { assets: [{ name: 'MSP-StageQ-0.12.0-mac-x64.dmg', browser_download_url: 'https://evil.example/x.dmg', size: 1 }] };
  assert.equal(pickAsset(bad, 'darwin', 'x64'), null);
});

test('finds the running .app', () => {
  assert.equal(currentBundle('/Applications/MSP StageQ.app/Contents/MacOS/MSP StageQ'), '/Applications/MSP StageQ.app');
  assert.equal(currentBundle('/usr/bin/electron'), null);
});

test('spots a cut-off .dmg', () => {
  const f = path.join(os.tmpdir(), `t-${Date.now()}.dmg`);
  const b = Buffer.alloc(4096); b.write('koly', 4096 - 512, 'latin1'); fs.writeFileSync(f, b);
  assert.equal(looksLikeDmg(f), true);
  fs.writeFileSync(f, b.subarray(0, 3000));
  assert.equal(looksLikeDmg(f), false);
  fs.unlinkSync(f);
});

test('version compare', () => {
  assert.ok(isNewer('v0.12.0', '0.11.1'));
  assert.ok(!isNewer('v0.11.1', '0.11.1'));
  assert.ok(isNewer('v1.0.0', '0.99.9'));
});

const R = (tag_name, prerelease = false, draft = false) => ({ id: tag_name, tag_name, prerelease, draft });

test('stable people get stable versions, beta people get the newest', () => {
  const list = [R('v1.9.0', true), R('v1.10.0', true), R('v1.12.0', false, true), R('v1.5.0'), R('v1.4.6')];
  assert.equal(pickRelease(list, false).release.tag_name, 'v1.5.0');
  assert.equal(pickRelease(list, true).release.tag_name, 'v1.10.0');
  assert.equal(pickRelease([R('v1.11.0'), ...list], true).release.tag_name, 'v1.11.0');
});

test('the update check asks GitHub for the right releases', async () => {
  const net = { fetch: async (url) => ({ ok: true, json: async () => (url.endsWith('/latest') ? R('v1.5.0') : [R('v1.11.0', true), R('v1.9.0', true)]) }) };
  assert.equal((await findRelease(net, false)).release.tag_name, 'v1.5.0');
  assert.equal((await findRelease(net, false)).newest.tag_name, 'v1.11.0');
  const noList = { fetch: async (url) => (url.endsWith('/latest') ? { ok: true, json: async () => R('v1.5.0') } : { ok: false, status: 403 }) };
  assert.equal((await findRelease(noList, false)).release.tag_name, 'v1.5.0');
  await assert.rejects(findRelease(noList, true));
  const b = await findRelease(net, true);
  assert.equal(b.release.tag_name, 'v1.11.0');
  assert.equal(b.stable.tag_name, 'v1.5.0');
});

test('channels.json decides which releases are stable and beta', () => {
  const { planChannels } = require('../tools/sync-channels');
  const now = [R('v1.9.0'), R('v1.6.0'), R('v1.5.0'), R('v1.4.6')];
  assert.deepEqual(planChannels(now, '1.5.0', 'v1.9.0').map((p) => [p.tag, p.body.prerelease]), [['v1.5.0', false], ['v1.9.0', true], ['v1.6.0', true]]);
  const split = [R('v1.11.0', true), R('v1.9.0', true), R('v1.5.0')];
  assert.deepEqual(planChannels(split, '1.5.0', 'v1.5.0'), []);
  assert.deepEqual(planChannels(split, '1.11.0', 'v1.5.0').map((p) => [p.tag, p.body.make_latest]), [['v1.11.0', 'true']]);
  assert.throws(() => planChannels(split, '9.9.9', 'v1.5.0'));
});
