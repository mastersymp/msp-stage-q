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

test('builds each Mac installer once, and tries again only what is missing', () => {
  const run = (id, conclusions, more) => ({ id, event: 'workflow_dispatch', status: 'completed', run_attempt: 1, jobs: Object.entries(conclusions).map(([name, conclusion]) => ({ name: `build (${name})`, conclusion })), ...more });
  const day = run(1, { windows: 'success' }, { event: 'pull_request' });
  assert.deepEqual(nextStep([]), { build: true });
  assert.deepEqual(nextStep([day]), { build: true }, 'Windows only');
  assert.equal(nextStep([run(2, { windows: 'success', 'mac-x64': 'success', 'mac-arm64': 'success' }), day]), null, 'has both');
  const half = { windows: 'success', 'mac-x64': 'success', 'mac-arm64': 'cancelled' };
  assert.deepEqual(nextStep([run(2, half), day]), { rerun: 2 }, 'one got no Mac');
  assert.equal(nextStep([run(2, half, { status: 'in_progress' }), day]), null, 'still building');
  assert.equal(nextStep([run(2, half, { run_attempt: MAX_TRIES }), day]), null, 'gives up');
  assert.deepEqual(nextStep([run(2, half, { event: 'push' }), day]), { build: true }, "never a tag's run, which could publish");
  const testsFailed = (run_attempt) => ({ id: 4, event: 'workflow_dispatch', status: 'completed', run_attempt, jobs: [{ name: 'test', conclusion: 'failure' }, { name: 'build', conclusion: 'skipped' }] });
  assert.deepEqual(nextStep([testsFailed(1), day]), { rerun: 4 });
  assert.equal(nextStep([testsFailed(MAX_TRIES), day]), null, 'gives up on failing tests too');
  // A second attempt lists the jobs of both.
  const both = run(2, half, { run_attempt: 2 });
  both.jobs.push({ name: 'build (mac-arm64)', conclusion: 'success' });
  assert.equal(nextStep([both]), null, 'got it the second time');
  assert.equal(nextStep([run(3, { 'macos-15, dist:mac': 'cancelled', 'macos-15-intel, dist:mac': 'success' })]), null, 'an older branch: one Mac makes both');
});
