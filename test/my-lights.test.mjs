import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { copyDraft, draftFrom, draftOf, draftProblem, dropChannel, guessedType, isLight, newDraft, removeMine, saveDraft, sectionBlock, setSections, useModeType } from '../renderer/my-lights.js';
import { libraryLight } from '../renderer/light-models.js';
import { UserProfiles } from '../src/user-profiles.js';

const strobe = [[0, 10, 'Off'], [11, 255, 'Strobe']];
const imported = { m: 'Acme', n: 'Spot', k: 'user/acme/spot', cat: ['Moving Head', 'Imported'], pt: [540, 270], modes: [{ n: 'Basic', s: 'B', c: ['Pan', 'Shutter', 'Dimmer'], d: { 1: 32 }, r: { 1: 0 } }], rt: [strobe] };
const par = () => ({ ...newDraft(), brand: ' ', model: ' LED  Par ', modes: [{ n: '', c: ['Dimmer', 'Red', 'Strobe'], ranges: { 2: strobe, 9: strobe }, type: 'par', layout: { kind: 'grid' } }] });

test('a profile is saved with its modes, and comes back the same', () => {
  const { list, light } = saveDraft([imported], par(), 'mine/1');
  assert.deepEqual([light.m, light.n, light.modes[0].n, list.length, list[1]], ['Generic', 'LED Par', '3-channel', 2, imported]);
  assert.ok(isLight(light));
  assert.deepEqual(libraryLight(light, light.modes[0]).ranges, { 2: strobe });
  const d = draftOf(light);
  assert.deepEqual([d.modes[0].n, d.modes[0].layout, d.modes[0].ranges], ['', { kind: 'grid' }, { 2: strobe }], 'fields it does not know are kept');
  d.modes.push({ n: 'Long', c: ['Red'], ranges: {} });
  const again = saveDraft(list, d, 'unused');
  assert.deepEqual([again.light.k, again.list.length, again.light.modes.map((m) => m.n)], ['mine/1', 2, ['3-channel', 'Long']]);
  assert.equal(light.modes.length, 1, 'the one it came from is untouched');
  assert.deepEqual(removeMine(again.list, 'mine/1'), [imported]);
});

test('an imported light keeps its resting values, movement and kind when changed', () => {
  const same = saveDraft([imported], draftOf(imported), 'x').light;
  assert.deepEqual({ ...same, modes: [{ ...same.modes[0], s: 'B' }] }, imported);
  const d = draftOf(imported);
  dropChannel(d.modes[0], 0);
  const { modes: [m], rt, pt } = saveDraft([imported], d, 'x').light;
  assert.deepEqual([m.c, m.d, m.r, rt, pt], [['Shutter', 'Dimmer'], { 0: 32 }, { 0: 0 }, [strobe], [540, 270]]);
});

test('says why a profile cannot be saved yet', () => {
  const list = saveDraft([], par(), 'mine/1').list, d = par();
  assert.match(draftProblem([], newDraft()), /Type the model/);
  assert.match(draftProblem([], { ...newDraft(), model: 'X' }), /Choose what the channels do/);
  assert.match(draftProblem(list, d), /already have a Generic LED Par/);
  assert.equal(draftProblem(list, draftOf(list[0])), '');
  assert.equal(draftProblem(list, copyDraft(list[0])), '');
  d.modes.push({ n: '3-Channel', c: ['Red'], ranges: {} });
  assert.match(draftProblem([], d), /Two modes/);
});

test('a patched light joins the profile it came from, or starts a new one', () => {
  const { list, light } = saveDraft([], par(), 'mine/1'), fx = libraryLight(light, light.modes[0]);
  let r = draftFrom(list, fx, ['Dimmer', 'Lime', 'Strobe'], {});
  assert.deepEqual([r.at, r.draft.k, r.draft.modes.length, r.draft.modes[0].c[1], r.draft.modes[0].layout.kind], [0, 'mine/1', 1, 'Lime', 'grid']);
  r = draftFrom(list, { profile: 'custom' }, ['Dimmer'], { 0: strobe });
  assert.deepEqual([r.draft.k, r.draft.model, r.draft.modes[0].ranges], [null, '', { 0: strobe }]);
});

test('the profiles file: saved whole, and a damaged one is kept', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'prof-')), file = path.join(dir, 'user-profiles.json');
  const p = new UserProfiles(file);
  assert.deepEqual(await p.load(), { lights: null });
  await Promise.all([p.save([imported]), p.save([imported, imported])]);
  assert.equal((await new UserProfiles(file).load()).lights.length, 2); // as after an update: a new app, the same folder
  for (const bad of ['{"lights":[{"m"', '[]', '']) {
    await fs.writeFile(file, bad);
    const r = await p.load();
    assert.deepEqual(r.lights, []);
    assert.equal(await fs.readFile(path.join(dir, r.damaged), 'utf8'), bad);
    await p.save([imported]);
  }
  // there but unreadable: nothing is written over it
  await fs.rm(file); await fs.mkdir(file);
  assert.equal((await p.load()).unreadable, true);
  await assert.rejects(p.save([]));
  for (const bad of [null, 5, {}, { ...imported, modes: [] }, { ...imported, modes: [{ c: [1] }] }, { ...imported, m: 1 }]) assert.equal(isLight(bad), false);
  await fs.rm(dir, { recursive: true });
});

test('sections: the repeating block is found, and repeated more or less often', () => {
  assert.deepEqual(sectionBlock(['Dimmer', 'Red', 'Green', 'Blue', 'White', 'Strobe']), { sections: 1, start: 1, size: 4 });
  assert.deepEqual(sectionBlock(['Red', 'Red fine', 'Green', 'Green fine', 'Blue', 'Blue fine', 'Zoom']).size, 6);
  assert.deepEqual(sectionBlock(['Dimmer', 'Zoom']).sections, 0);
  assert.deepEqual(sectionBlock(['Red', 'Red', 'Green', 'Green', 'Blue', 'Blue']), { sections: 2, start: 0, size: 0 }); // not in blocks
  assert.deepEqual(sectionBlock(['Red', 'Green', 'Blue', 'Red', 'Green', 'Blue', 'White']), { sections: 2, start: 0, size: 3 });
  const m = { c: ['Dimmer', 'Red', 'Green', 'Blue', 'Ch 5', 'Strobe'], ranges: { 1: [[0, 1, 'r']], 5: strobe }, d: { 5: 9 } };
  assert.ok(setSections(m, 3));
  assert.deepEqual(m.c, ['Dimmer', 'Red', 'Green', 'Blue', 'Red', 'Green', 'Blue', 'Red', 'Green', 'Blue', 'Ch 11', 'Strobe']);
  assert.deepEqual([Object.keys(m.ranges), m.d], [['1', '4', '7', '11'], { 11: 9 }]);
  assert.equal(sectionBlock(m.c).sections, 3);
  assert.ok(setSections(m, 1));
  assert.deepEqual([m.c.length, m.ranges[5], m.d], [6, strobe, { 5: 9 }]);
  const n = { c: ['Red 1', 'Green 1', 'Blue 1', 'Red 2', 'Green 2', 'Blue 2'], ranges: {} };
  setSections(n, 3);
  assert.deepEqual(n.c.slice(-3), ['Red 3', 'Green 3', 'Blue 3']);
  assert.equal(setSections({ c: ['Red', 'Green', 'Blue'], ranges: {} }, 171), false);
  assert.equal(setSections({ c: ['Dimmer'], ranges: {} }, 2), false);
});

test('beam type: from the mode when it says one, and never one StageQ does not know', () => {
  const fx = { stage: { shape: 'par' } };
  useModeType(fx, {}); useModeType(fx, { type: 'constructor' }); useModeType(fx, { type: 'nope' });
  assert.equal(fx.stage.shape, 'par');
  useModeType(fx, { type: 'pixel' });
  assert.equal(fx.stage.shape, 'pixel');
  assert.equal(guessedType({ model: 'Mini beam' }, { c: ['Pan', 'Tilt'] }), 'moverbeam');
});

test('a profile saved from any library light adds the same light again', async () => {
  const { fixtures } = JSON.parse(await fs.readFile(new URL('../renderer/fixtures/library.json', import.meta.url), 'utf8'));
  for (const f of fixtures) for (const m of f.modes) {
    const fx = libraryLight(f, m), { draft } = draftFrom([], fx, fx.channels, fx.ranges || {}), { light } = saveDraft([], draft, 'k'), again = libraryLight(light, light.modes[0]);
    const what = ({ channels, defaults, ranges, pt, beamDeg, model }) => ({ channels, defaults: Object.keys(defaults || {}).length ? defaults : undefined, ranges: Object.keys(ranges || {}).length ? ranges : undefined, pt, beamDeg, cat: model.cat || [] });
    assert.deepEqual(what(again), what(fx), `${f.n} ${m.n}`);
  }
});
