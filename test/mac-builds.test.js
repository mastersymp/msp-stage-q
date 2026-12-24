'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { goodHour, needsMacBuild, MAX_TRIES } = require('../tools/mac-builds');

test('Mac builds run from 5 PM to 4 AM in Jamaica', () => {
  const at = (utc) => goodHour(new Date(`2026-12-28T${utc}:00Z`));
  assert.equal(at('21:59'), false); // 4:59 PM
  assert.equal(at('22:00'), true); // 5 PM
  assert.equal(at('05:00'), true); // midnight
  assert.equal(at('08:59'), true); // 3:59 AM
  assert.equal(at('09:00'), false); // 4 AM
});

test('starts a Mac build only for code that has none', () => {
  const run = (conclusions, more) => ({ event: 'pull_request', status: 'completed', jobs: Object.entries(conclusions).map(([os, conclusion]) => ({ name: `build (${os}, dist)`, conclusion })), ...more });
  assert.equal(needsMacBuild([]), true);
  assert.equal(needsMacBuild([run({ 'windows-latest': 'success' })]), true, 'Windows only');
  assert.equal(needsMacBuild([run({ 'windows-latest': 'success', 'macos-15-intel': 'cancelled' })]), true, 'no Mac was free');
  assert.equal(needsMacBuild([run({ 'macos-latest': 'cancelled', 'macos-15-intel': 'success' })]), false, 'one Mac is enough');
  assert.equal(needsMacBuild([run({ 'windows-latest': 'success' }, { status: 'in_progress' })]), false, 'still building');
  assert.equal(needsMacBuild(Array(MAX_TRIES).fill(run({ 'macos-latest': 'failure' }, { event: 'workflow_dispatch' }))), false, 'gives up');
});
