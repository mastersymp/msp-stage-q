import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { patchConflicts } from '../renderer/engine.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEMO = path.join(ROOT, 'demo');
const show = JSON.parse(readFileSync(path.join(DEMO, 'Demo Show.stageq'), 'utf8'));

test('the demo is a show with songs, lights and looks', () => {
  assert.equal(show.format, 'msp-show');
  assert.ok(show.cues.filter((c) => c.type === 'audio').length >= 2);
  assert.ok(show.fixtures.length > 0 && show.scenes.length > 0);
  assert.equal(new Set(show.cues.map((c) => c.id)).size, show.cues.length);
});

test('every song is in demo/Audio, linked by a relative path', () => {
  for (const c of show.cues.filter((x) => x.type === 'audio')) {
    assert.ok(!path.isAbsolute(c.file) && c.file.startsWith('Audio/'), c.file);
    assert.ok(existsSync(path.join(DEMO, c.file)), `missing ${c.file}`);
    assert.ok(c.duration > 0);
  }
});

test('everything the cues and buttons point at exists', () => {
  const scenes = new Set(show.scenes.map((s) => s.id));
  const chases = new Set(show.chases.map((s) => s.id));
  const effects = new Set(show.effects.map((s) => s.id));
  const fixtures = new Set(show.fixtures.map((f) => f.id));
  const modes = new Set(show.fixtures.flatMap((f) => Object.values(f.ranges || {}).flat().map((x) => String(x[2]).toLowerCase())));
  const ref = (r) => r === '__blackout' || (r.startsWith('mode:') && modes.has(r.slice(5).toLowerCase())) || scenes.has(r) || (r.startsWith('chase:') && chases.has(r.slice(6))) || (r.startsWith('fx:') && effects.has(r.slice(3)));
  for (const c of show.cues) {
    if (c.type === 'light') assert.ok(ref(c.sceneId), c.sceneId);
    for (const ev of c.events || []) {
      if (ev.kind === 'chase') assert.ok(chases.has(ev.refId), ev.refId);
      else if (ev.kind === 'effect') assert.ok(effects.has(ev.refId), ev.refId);
      else assert.ok(ref(ev.sceneId), ev.sceneId);
      assert.ok(ev.time >= 0 && ev.time < c.duration, `${c.name} event at ${ev.time}`);
    }
  }
  for (const b of show.live.buttons) assert.ok(ref(b.ref), b.ref);
  for (const ch of show.chases) for (const s of ch.steps) assert.ok(scenes.has(s), s);
  for (const ef of show.effects) for (const f of ef.fixtures) assert.ok(fixtures.has(f), f);
  for (const s of show.scenes) for (const f of Object.keys(s.values)) assert.ok(fixtures.has(f), f);
  if (show.settings.house.mode === 'scene') assert.ok(scenes.has(show.settings.house.sceneId));
});

test('the patch has no overlapping addresses and every light is on the stage', () => {
  assert.deepEqual(patchConflicts(show.fixtures), []);
  const trusses = new Set(show.stage.trusses.map((t) => t.id));
  for (const f of show.fixtures) {
    assert.ok(f.stage && f.stage.x >= 0 && f.stage.x <= 1, f.name);
    if (f.stage.truss) assert.ok(trusses.has(f.stage.truss), f.stage.truss);
  }
});

test('the demo names no other software and no wrong company name', () => {
  const text = JSON.stringify(show);
  assert.doesNotMatch(text, /qlab|lightkey|show ?buddy|MSP Productions/i);
});
