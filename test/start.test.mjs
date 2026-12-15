import test from 'node:test';
import assert from 'node:assert/strict';
import { whenText, statusText, metaText, isAvailable, helpText } from '../renderer/start.js';

test('start screen texts', () => {
  const now = new Date(2026, 11, 15, 12, 0).getTime();
  assert.match(whenText(new Date(2026, 11, 15, 9, 5).getTime(), now), /^Today /);
  assert.match(whenText(new Date(2026, 11, 14, 22, 0).getTime(), now), /^Yesterday /);
  assert.match(whenText(new Date(2025, 2, 3).getTime(), now), /2025/);
  assert.equal(statusText({ state: 'drive', drive: 'SHOWS' }), 'Drive "SHOWS" not connected');
  assert.equal(statusText({ state: 'ok' }), '');
  assert.match(statusText({ state: 'missing' }), /Not found/);
  assert.match(helpText({ state: 'drive', drive: 'SHOWS', name: 'Gig' }), /Plug it in/);
  assert.equal(metaText({ cues: 1, fixtures: 6 }), '1 cue · 6 lights');
  assert.equal(metaText({ cues: 3, fixtures: 0 }), '3 cues');
  assert.equal(isAvailable({ state: 'slow' }), true);
  assert.equal(isAvailable({ state: 'drive' }), false);
});
