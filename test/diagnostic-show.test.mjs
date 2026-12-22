import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { patchConflicts, universeOf } from '../renderer/engine.js';
import { SHOWS } from '../tools/build-diagnostic.mjs';
import { buildDiagnostic } from '../tools/diagnostic/show.mjs';
import { STAGE } from '../tools/diagnostic/rig.mjs';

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
