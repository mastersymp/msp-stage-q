import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { laneFixtures } from '../renderer/automation.js';
import { canChase, isLightChase, sectionCount } from '../renderer/chase-lights.js';
import { fixtureChannels, patchConflicts } from '../renderer/engine.js';
import { assignTouchGroups, touchGroupOf } from '../renderer/livegrid.js';
import { tidyShow } from '../renderer/show-data.js';
import { tidyLayout } from '../renderer/beam-layout.js';
import { describeSet, tidySet } from '../renderer/stage-set.js';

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
      assert.ok(ev.time >= 0 && ev.time < (c.duration ?? c.length), `${c.name} event at ${ev.time}`);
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

test('the demo fits on one DMX universe', () => {
  assert.ok(!(show.settings.moreOutputs || []).length);
  for (const f of show.fixtures) {
    assert.equal(f.universe, 1, f.name);
    assert.ok(f.address + fixtureChannels(f).length - 1 <= 512, f.name);
  }
});

test('chases run straight on lights the demo has, and automation lines reach some', () => {
  const byId = new Map(show.fixtures.map((f) => [f.id, f]));
  for (const ch of show.chases) {
    assert.ok(isLightChase(ch), `${ch.name} still steps through looks`);
    assert.ok(ch.lights.length && ch.grid.length, ch.name);
    for (const l of ch.lights) {
      assert.ok(byId.has(l.fx) && canChase(byId.get(l.fx), ch.change, ch.param), `${ch.name}: ${l.fx}`);
      assert.ok(l.sec == null || l.sec < sectionCount(byId.get(l.fx)), `${ch.name}: section ${l.sec}`);
    }
    for (const row of ch.grid) assert.equal(row.length, ch.lights.length, ch.name);
  }
  for (const c of show.cues) for (const lane of c.lightAuto || []) {
    const on = laneFixtures(lane, show.fixtures);
    assert.ok(on.length, `${c.name}: ${lane.target}`);
    assert.ok(lane.param === 'bright' || on.every((f) => fixtureChannels(f).includes(lane.param)), `${c.name}: ${lane.param}`);
  }
});

test('the demo shows the newer features', () => {
  const events = show.cues.flatMap((c) => c.events || []);
  assert.ok(show.cues.some((c) => c.volAuto?.length), 'volume automation');
  assert.ok(show.cues.some((c) => c.lightAuto?.length), 'lighting automation');
  assert.ok(show.cues.some((c) => c.type === 'light' && c.length > 0 && c.loop), 'a looping lighting cue');
  assert.ok(show.cues.some((c) => c.type === 'light' && c.length > 0 && c.follow === 'follow'), 'a lighting cue with a timeline');
  assert.ok(events.some((e) => e.fadeOut != null && e.fadeOut !== e.fade), 'separate fades');
  for (const type of ['pause', 'resume', 'stop']) assert.ok(show.cues.some((c) => c.type === type), type);
  for (const change of ['both', 'brightness', 'colour']) assert.ok(show.chases.some((c) => c.change === change), change);
  for (const type of ['twinkle', 'ramp']) assert.ok(show.effects.some((e) => e.type === type), type);
});

test('loading the demo changes none of its text', () => {
  assert.deepEqual(tidyShow(show), show);
});

test('on the demo Live page, a chase or effect runs over a look instead of taking turns with it', () => {
  const buttons = structuredClone(show.live.buttons);
  assignTouchGroups(buttons);
  const looks = buttons.filter((b) => b.row === 0).map((b) => b.id);
  assert.ok(looks.length >= 5);
  for (const b of buttons.filter((x) => x.row > 0)) assert.deepEqual(touchGroupOf(buttons, b.id).filter((id) => looks.includes(id)), [], b.id);
});

test('the panel light has a beam layout, and chases and effects follow it', () => {
  const panel = show.fixtures.find((f) => f.layout);
  assert.deepEqual(panel.layout, { kind: 'grid', cols: 5 });
  assert.equal(sectionCount(panel), 25);
  assert.deepEqual(tidyLayout(panel.layout, 25), panel.layout);
  const played = new Set(show.cues.flatMap((c) => (c.events || []).map((e) => e.refId)));
  const rings = show.chases.filter((c) => c.pattern === 'ringsout');
  assert.ok(rings.some((c) => played.has(c.id)));
  // the middle square, then the 8 around it, then the 16 at the edge
  for (const c of rings) assert.deepEqual(c.grid.slice(0, 3).map((row) => row.filter(Boolean).length), [1, 8, 16], c.name);
  assert.ok(show.effects.some((e) => e.path === 'out' && e.fixtures.includes(panel.id) && played.has(e.id)));
});

test('the demo has a full stage, saved the way the app reads it', () => {
  const { set } = show.stage;
  assert.deepEqual(tidySet(set), set); // or the demo opens as edited
  const kinds = new Set(set.items.map((o) => o.kind));
  for (const k of ['kit', 'riser', 'flown', 'sub', 'ledwall']) assert.ok(kinds.has(k), k);
  assert.match(describeSet(set), /drum kit.*riser.*speaker.*LED wall/);
});

test('the notes point out the newer tools, by the names the app uses', () => {
  const notes = show.cues.map((c) => c.notes || '').join(' ');
  for (const words of ['Save changes', 'Discard', 'Stage preview', 'colour picker', 'click section 2']) assert.ok(notes.includes(words), words);
});

test('Shy King is lit in gold, wood, brick and leaf green, with no pink or purple', () => {
  const n = show.cues.filter((c) => c.type === 'audio').findIndex((c) => c.name === 'Shy King') + 1;
  const warm = (r, g, b, what) => assert.ok(b <= g || b <= 5, `${what}: ${r}, ${g}, ${b}`); // more blue than green turns red pink
  for (const sc of show.scenes.filter((x) => x.id.startsWith(`s${n}-`))) {
    for (const [id, v] of Object.entries(sc.values)) {
      const names = fixtureChannels(show.fixtures.find((f) => f.id === id));
      names.forEach((name, i) => { if (/^Red/.test(name) && v[i] != null) warm(v[i], v[i + 1], v[i + 2], `${sc.name}, ${id}`); });
    }
  }
  const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  for (const x of [...show.chases, ...show.effects].filter((c) => c.id.startsWith(`s${n}-`))) for (const c of x.colors) warm(...hex(c), x.name);
});

test('no look in the demo is stopped short by the next one', () => {
  // the next look freezes a fade where it is, which once left a whole song dark
  for (const c of show.cues) {
    const looks = (c.events || []).filter((e) => !e.kind);
    looks.forEach((e, i) => { if (looks[i + 1] && e.fade > 0) assert.ok((looks[i + 1].time - e.time) / e.fade > 0.7, `${c.name}: ${e.sceneId} at ${e.time}`); });
  }
});
