import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { patchConflicts, universeOf } from '../renderer/engine.js';
import { SHOWS } from '../tools/build-diagnostic.mjs';
import { buildDiagnostic } from '../renderer/diagnostic/show.js';
import { MAIN_RIG, STAGE } from '../renderer/diagnostic/rig.js';
import { can, lit, rest } from '../renderer/diagnostic/lights.js';

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'diagnostic');

function checkShow(show) {
  const ids = (list) => new Set(list.map((x) => x.id));
  const refs = { scene: ids(show.scenes), chase: ids(show.chases), fx: ids(show.effects) };
  const ok = (ref) => (ref === '__blackout' || ref.startsWith('mode:') ? true : ref.includes(':') ? refs[ref.split(':')[0]].has(ref.slice(ref.indexOf(':') + 1)) : refs.scene.has(ref));
  for (const list of [show.cues, show.scenes, show.chases, show.effects, show.fixtures, show.live.buttons]) assert.equal(ids(list).size, list.length, 'ids are unique');
  assert.deepEqual(patchConflicts(show.fixtures), []);
  for (const c of show.cues) {
    assert.ok(c.notes, `cue ${c.number} says what should happen`);
    assert.ok(c.notes.length <= 150, `cue ${c.number}: the note fits at the top of the window (${c.notes.length})`);
    if (c.target) assert.ok(ids(show.cues).has(c.target), c.number);
    if (c.type === 'light') assert.ok(ok(c.sceneId), `${c.number} ${c.sceneId}`);
    for (const e of c.events || []) assert.ok(ok(e.sceneId || `${e.kind === 'chase' ? 'chase' : 'fx'}:${e.refId}`), `${c.number} ${e.id}`);
  }
  for (const b of show.live.buttons) assert.ok(ok(b.ref), b.id);
}

test('the diagnostic shows are complete, and the files match the builder', () => {
  for (const show of SHOWS) {
    checkShow(show);
    assert.deepEqual(JSON.parse(readFileSync(path.join(DIR, show.name, `${show.name}.stageq`), 'utf8')), JSON.parse(JSON.stringify(show)), 'run npm run build:diagnostic');
    for (const c of show.cues) if (c.file) assert.ok(existsSync(path.join(DIR, show.name, c.file)), c.file);
  }
  assert.ok(SHOWS[0].fixtures.every((f) => universeOf(f) === 1), 'the main show needs one universe only');
});

test('it can be made for any rig, leaving out what its lights can\'t do', () => {
  const par = (i) => ({ id: `p${i}`, name: `Par ${i}`, profile: 'rgb', address: 1 + i * 3, stage: { x: 0.3 + i * 0.4, y: 0.2 } });
  const groups = (fixtures) => { const s = buildDiagnostic({ fixtures, stage: STAGE }); checkShow(s); return s.cues.filter((c) => /00$/.test(c.number)).map((c) => Number(c.number)); };
  assert.deepEqual(groups([par(0), par(1)]), [100, 200, 300, 400, 700, 800, 900, 1000]);
  assert.deepEqual(groups([{ id: 'd', name: 'Lamp', profile: 'dimmer', address: 1, stage: { x: 0.5, y: 0.2 } }]), [100, 200, 400, 700, 800, 900, 1000]);
  assert.deepEqual(groups([]), [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000], 'nothing patched: it brings its own lights');
});

const library = JSON.parse(readFileSync(path.join(DIR, '..', 'renderer', 'fixtures', 'library.json'), 'utf8'));
const fromLibrary = (f, m, i, address = 1) => ({ id: `lib${i}`, name: `${f.n} ${i}`, profile: 'library', model: { manufacturer: f.m, name: f.n, mode: m.n, key: f.k, cat: f.cat }, channels: m.c, ...(m.d ? { defaults: m.d } : {}),
  ...(m.r ? { ranges: Object.fromEntries(Object.entries(m.r).map(([ch, id]) => [ch, f.rt ? f.rt[id] : library.rt[id]])) } : {}), universe: 1 + i, address, stage: { x: 0.2 + i * 0.3, y: 0.2 } });

test('a test number means the same test for every rig', () => {
  const names = (s) => new Map(s.cues.filter((c) => /^\d+$/.test(c.number)).map((c) => [c.number, c.name]));
  const all = names(buildDiagnostic({ fixtures: MAIN_RIG, stage: STAGE }));
  const rigs = [['Dimmer'], ['Red', 'Green', 'Blue'], ['Pan', 'Tilt', 'Dimmer'], ['Dimmer', 'Red', 'Green', 'Blue', 'White', 'Strobe']];
  for (const channels of rigs) {
    const some = names(buildDiagnostic({ fixtures: [{ id: 'a', name: 'A', profile: 'library', channels, address: 1, stage: { x: 0.5, y: 0.2 } }], stage: STAGE }));
    for (const [n, name] of some) assert.equal(name, all.get(n), `${channels}: ${n}`);
  }
});

test('it can be made for any light in the fixture library', () => {
  let made = 0;
  for (const f of library.fixtures) {
    const m = f.modes[f.modes.length - 1];
    const fixtures = [0, 1].map((i) => fromLibrary(f, m, i));
    checkShow(buildDiagnostic({ fixtures, stage: STAGE }));
    made += 1;
  }
  assert.ok(made > 600);
});

test('a shutter that is closed at 0 opens, and fog, fans and lasers are left out', () => {
  const head = { id: 'h', name: 'Head', profile: 'library', channels: ['Pan', 'Tilt', 'Shutter', 'Dimmer'], defaults: { 2: 32 }, ranges: { 2: [[0, 31, 'Closed'], [32, 63, 'Open'], [64, 95, 'Strobe slow to fast']] }, address: 1, stage: { x: 0.5, y: 0.2 } };
  assert.equal(lit(head, null)[2], 32);
  assert.deepEqual([rest(head)[2], rest(head)[3]], [32, 0]);
  assert.ok(can.strobe(head));
  const odd = [['Fog', 'Hazer 9'], ['Fan', 'Fan'], ['Laser', 'Laser 3']].map(([cat, name], i) => ({ id: `o${i}`, name, profile: 'library', model: { name, cat: [cat] }, channels: ['Intensity'], address: 100 + i, stage: { x: 0.1, y: 0.2 } }));
  odd.push({ id: 'o9', name: 'Smoke 1', profile: 'dimmer', address: 120, stage: { x: 0.1, y: 0.2, shape: 'hazer' } });
  assert.deepEqual(buildDiagnostic({ fixtures: [head, ...odd], stage: STAGE }).fixtures.map((x) => x.id), ['h']);
});

test('it goes to the tester\'s own DMX outputs', () => {
  const output = { type: 'artnet', host: '10.0.0.9', universe: 3 };
  assert.deepEqual(buildDiagnostic({ fixtures: MAIN_RIG, stage: STAGE, settings: { output } }).settings.output, output);
  assert.equal(buildDiagnostic({ fixtures: MAIN_RIG, stage: STAGE }).settings.output.type, 'none');
});
