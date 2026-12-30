import test from 'node:test';
import assert from 'node:assert/strict';
import { makeTemplate, applyTemplate, checkTemplate, hasLighting, describeTemplate, alsoReplaced, TEMPLATE_FORMAT } from '../renderer/rig-template.js';

const rigShow = () => ({
  format: 'msp-show', version: 1,
  cues: [{ id: 'c1', type: 'audio', file: '/music/song.wav', events: [{ sceneId: 's1', t: 1 }] }],
  fixtures: [{ id: 'fx1', name: 'Par 1', address: 1, channels: ['Red', 'Green', 'Blue'], stage: { x: 0.2, y: 0.3 } }],
  scenes: [{ id: 's1', name: 'Red', values: { fx1: { 0: 255 } } }],
  chases: [{ id: 'ch1', name: 'Chase', steps: [] }],
  effects: [],
  live: { bpm: 128, columns: 6, buttons: [{ id: 'b1', sceneId: 's1' }] },
  settings: { output: { type: 'enttec', serialPath: '/dev/cu.usb' }, house: { mode: 'white', level: 60 }, midi: { map: { a: 1 } }, defaultFade: 2 },
  stage: { floor: 0.8, trusses: [{ id: 't1', type: 'box' }], labels: [], backdrop: 'data:image/png;base64,AAA' },
});

test('a template keeps the lighting and leaves out audio cues and MIDI', () => {
  const t = makeTemplate(rigShow(), { name: 'My rig', appVersion: '1.3.1' });
  assert.equal(t.format, TEMPLATE_FORMAT);
  assert.equal(t.fixtures.length, 1);
  assert.equal(t.stage.trusses.length, 1);
  assert.equal(t.stage.backdrop, 'data:image/png;base64,AAA');
  assert.equal(t.scenes[0].id, 's1');
  assert.equal(t.live.buttons.length, 1);
  assert.equal(t.settings.output.type, 'enttec');
  assert.equal(t.cues, undefined);
  assert.equal(t.settings.midi, undefined);
  assert.equal(checkTemplate(JSON.parse(JSON.stringify(t))), '');
});

test('show files and other files are not taken as templates', () => {
  assert.match(checkTemplate(rigShow()), /show file/);
  assert.match(checkTemplate({ hello: 1 }), /not a MSP StageQ lighting template/);
  assert.match(checkTemplate(null), /not a lighting template/);
});

test('loading into an empty show gives it the whole rig', () => {
  const t = makeTemplate(rigShow());
  const empty = { cues: [], fixtures: [], scenes: [], chases: [], effects: [], live: { bpm: 120, buttons: [] }, settings: { output: { type: 'none' } }, stage: {} };
  assert.equal(hasLighting(empty), false);
  const { show, counts } = applyTemplate(empty, t);
  assert.equal(show.fixtures[0].stage.x, 0.2);
  assert.equal(show.live.buttons[0].sceneId, 's1');
  assert.equal(show.live.bpm, 128);
  assert.equal(show.settings.output.serialPath, '/dev/cu.usb');
  assert.equal(show.settings.defaultFade, 2);
  assert.deepEqual(counts, { fixtures: 1, scenes: 1, chases: 1, effects: 0, buttons: 1 });
  assert.equal(describeTemplate(counts), '1 fixture, 1 scene, 1 chase, 1 live button');
});

test('loading into a show replaces the rig, merges looks and keeps the cues', () => {
  const t = makeTemplate(rigShow());
  t.scenes[0].name = 'Red (updated)';
  const show = rigShow();
  show.fixtures = [{ id: 'old', name: 'Old par', address: 10, channels: ['Dimmer'] }];
  show.scenes.push({ id: 's2', name: 'Show only' });
  show.live.buttons = [{ id: 'mine' }];
  const before = JSON.stringify(show);
  const { show: out } = applyTemplate(show, t);
  assert.equal(JSON.stringify(show), before, 'the show passed in is left alone');
  assert.deepEqual(out.fixtures.map((f) => f.id), ['fx1']);
  assert.deepEqual(out.scenes.map((s) => [s.id, s.name]), [['s1', 'Red (updated)'], ['s2', 'Show only']]);
  assert.deepEqual(out.live.buttons.map((b) => b.id), ['b1']);
  assert.equal(out.cues[0].events[0].sceneId, 's1');
  assert.deepEqual(out.settings.midi, { map: { a: 1 } });
});

test('a template without live buttons leaves the live page alone', () => {
  const src = rigShow(); src.live.buttons = [];
  const show = rigShow(); show.live.buttons = [{ id: 'mine' }];
  const { show: out } = applyTemplate(show, makeTemplate(src));
  assert.deepEqual(out.live.buttons.map((b) => b.id), ['mine']);
});

test('a template with no DMX output leaves the show\'s own output alone', () => {
  const show = { cues: [], settings: { output: { type: 'artnet', host: '10.0.0.5', universe: 0 }, moreOutputs: [{ type: 'sacn', universe: 2 }] } };
  const tpl = { fixtures: [], settings: { output: { type: 'none' }, moreOutputs: [{ type: 'none' }, { type: 'none', universe: 2 }] } };
  const s = applyTemplate(show, tpl).show.settings;
  assert.deepEqual(s.output, show.settings.output);
  assert.deepEqual(s.moreOutputs, [{ type: 'sacn', universe: 2 }, { type: 'none', universe: 2 }]);
  // One that has an output still brings it, and its universes.
  const t2 = { fixtures: [], settings: { output: { type: 'none' }, moreOutputs: [{ type: 'artnet', universe: 1 }] } };
  assert.deepEqual(applyTemplate(show, t2).show.settings.moreOutputs, t2.settings.moreOutputs);
});

test('the question names only what the template replaces', () => {
  const live = 'Live page (its Live buttons and Live page settings)';
  assert.equal(alsoReplaced(makeTemplate(rigShow())), `${live}, DMX output, House lights settings and New look fade`);
  const bare = { fixtures: [] };
  assert.equal(alsoReplaced(bare), '');
  assert.equal(alsoReplaced({ ...bare, live: { bpm: 90, buttons: [] }, settings: { output: { type: 'none' }, defaultFade: 0 } }), 'New look fade');
  assert.equal(alsoReplaced({ ...bare, settings: { output: { type: 'artnet' }, house: { level: 50 } } }), 'DMX output and House lights settings');
});
