'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { goodHour, nextStep, MAX_TRIES } = require('../tools/mac-builds');

test('Mac builds run from 5 PM to 4 AM in Jamaica', () => {
  const at = (utc) => goodHour(new Date(`2026-12-28T${utc}:00Z`));
  assert.equal(at('21:59'), false); // 4:59 PM
  assert.equal(at('22:00'), true); // 5 PM
  assert.equal(at('05:00'), true); // midnight
  assert.equal(at('08:59'), true); // 3:59 AM
  assert.equal(at('09:00'), false); // 4 AM
});

test('builds for Mac until one build works, trying again only what failed', () => {
  const run = (id, conclusions, more) => ({ id, event: 'workflow_dispatch', status: 'completed', run_attempt: 1, jobs: Object.entries(conclusions).map(([os, conclusion]) => ({ name: `build (${os}, dist)`, conclusion })), ...more });
  const day = run(1, { 'windows-latest': 'success' }, { event: 'pull_request' });
  assert.deepEqual(nextStep([]), { build: true });
  assert.deepEqual(nextStep([day]), { build: true }, 'Windows only');
  assert.equal(nextStep([run(2, { 'windows-latest': 'success', 'macos-latest': 'cancelled', 'macos-15-intel': 'success' }), day]), null, 'one Mac makes both installers');
  const none = { 'windows-latest': 'success', 'macos-latest': 'cancelled', 'macos-15-intel': 'cancelled' };
  assert.deepEqual(nextStep([run(2, none), day]), { rerun: 2 }, 'no Mac was free');
  assert.equal(nextStep([run(2, none, { status: 'in_progress' }), day]), null, 'still building');
  assert.equal(nextStep([run(2, none, { run_attempt: MAX_TRIES }), day]), null, 'gives up');
  assert.deepEqual(nextStep([run(2, none, { event: 'push' }), day]), { build: true }, "never a tag's run, which could publish");
  const testsFailed = (run_attempt) => ({ id: 4, event: 'workflow_dispatch', status: 'completed', run_attempt, jobs: [{ name: 'test', conclusion: 'failure' }, { name: 'build', conclusion: 'skipped' }] });
  assert.deepEqual(nextStep([testsFailed(1), day]), { rerun: 4 });
  assert.equal(nextStep([testsFailed(MAX_TRIES), day]), null, 'gives up on failing tests too');
  // A second attempt lists the jobs of both.
  const again = run(2, none, { run_attempt: 2 });
  again.jobs.push({ name: 'build (macos-15-intel, dist)', conclusion: 'success' });
  assert.equal(nextStep([again]), null, 'got a Mac the second time');
});
