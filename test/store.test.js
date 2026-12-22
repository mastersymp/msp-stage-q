'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { packageFamily, realPath, isStore } = require('../src/store');
const config = require('../store/electron-builder');
const pkg = require('../package.json');

const EXE = 'C:\\Program Files\\WindowsApps\\12345MSP.MSPStageQ_1.12.0.0_x64__abcdefgh12345\\app\\MSP StageQ.exe';
const env = { APPDATA: 'C:\\Users\\A B\\AppData\\Roaming', LOCALAPPDATA: 'C:\\Users\\A B\\AppData\\Local' };
const BACKUPS = 'C:\\Users\\A B\\AppData\\Roaming\\MSP StageQ\\Backups';
const MOVED = 'C:\\Users\\A B\\AppData\\Local\\Packages\\12345MSP.MSPStageQ_abcdefgh12345\\LocalCache\\Roaming\\MSP StageQ\\Backups';

test('finds the package family name from where the app runs', () => {
  assert.equal(packageFamily(EXE), '12345MSP.MSPStageQ_abcdefgh12345');
  assert.equal(packageFamily('C:\\Program Files\\MSP StageQ\\MSP StageQ.exe'), null);
});

test('gives File Explorer the folder where a Store app\'s files really are', () => {
  assert.equal(realPath(BACKUPS, { exePath: EXE, env, exists: (p) => p === MOVED }), MOVED);
  // Files kept from the website version stay where they were.
  assert.equal(realPath(BACKUPS, { exePath: EXE, env, exists: () => false }), BACKUPS);
  // Shows are in the person's own folders, which Windows doesn't move.
  assert.equal(realPath('C:\\Users\\A B\\Documents\\Gig', { exePath: EXE, env, exists: () => true }), 'C:\\Users\\A B\\Documents\\Gig');
  assert.equal(realPath(BACKUPS, { exePath: 'C:\\StageQ\\MSP StageQ.exe', env, exists: () => true }), BACKUPS);
});

test('the installed website version can\'t be switched to Store mode', () => {
  const was = process.env.MSP_STORE;
  process.env.MSP_STORE = '1';
  try { assert.equal(isStore(true), false); assert.equal(isStore(false), true); } finally { if (was === undefined) delete process.env.MSP_STORE; else process.env.MSP_STORE = was; }
});

test('the Store package has the same contents as the website version, and only its own target', () => {
  assert.deepEqual(config.files, pkg.build.files);
  assert.deepEqual(config.extraResources, pkg.build.extraResources);
  assert.deepEqual(config.win.target, ['appx']);
  assert.deepEqual(pkg.build.win.target, ['nsis']);
});
