import test from 'node:test';
import assert from 'node:assert/strict';
import { makeTemplate, applyTemplate, checkTemplate, hasLighting, describeTemplate, templateParts, templateNotes, describeLoaded, TEMPLATE_FORMAT } from '../renderer/rig-template.js';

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

// Choosing what to load. The show and the template share nothing but the ids given.
const mine = () => ({
  cues: [{ id: 'c1', events: [], lightAuto: [{ target: 'fx:old' }] }],
  fixtures: [{ id: 'old', name: 'Old', universe: 3, address: 1, channels: ['Dimmer'] }],
  scenes: [{ id: 'mine', name: 'Mine', values: { old: { 0: 255 } } }], chases: [], effects: [],
  live: { bpm: 90, columns: 4, buttons: [{ id: 'm', ref: 'mine' }] },
  settings: { output: { type: 'enttec', serialPath: 'A' }, moreOutputs: [{ type: 'sacn', universe: 2 }, { type: 'sacn', universe: 3 }], house: { mode: 'white', level: 30 }, defaultFade: 1 },
  stage: { trusses: [{ id: 'mine' }] },
});
const theirs = () => ({
  format: TEMPLATE_FORMAT, version: 1,
  fixtures: [{ id: 'par', name: 'Par', profile: 'custom', universe: 2, address: 1, channels: ['Dimmer', 'Strobe'], ranges: { 1: [[0, 9, 'Off'], [10, 255, 'Strobe slow']] } }],
  scenes: [{ id: 's1', name: 'Red', values: { par: { 0: 255 } } }],
  chases: [{ id: 'ch1', name: 'Steps', steps: ['s1'] }, { id: 'ch2', name: 'Run', steps: [], lights: [{ fx: 'par' }] }],
  effects: [{ id: 'e1', name: 'Pulse', fixtures: ['par'] }],
  live: { bpm: 140, columns: 6, buttons: [{ id: 'b1', ref: 's1' }, { id: 'b2', ref: 'fx:e1' }, { id: 'b3', ref: 'mode:Strobe slow' }, { id: 'b4', ref: '__blackout' }] },
  settings: { output: { type: 'artnet', universe: 0 }, moreOutputs: [{ type: 'artnet', universe: 1 }], house: { mode: 'scene', sceneId: 's1' }, defaultFade: 3 },
  stage: { trusses: [{ id: 'theirs' }] },
});
const ALL = { lights: true, scenes: true, chases: true, effects: true, live: true, house: true, fade: true, output: true };
const only = (...k) => Object.fromEntries(k.map((x) => [x, true]));

test('every part of a template can be loaded on its own, and the rest of the show stays the same', () => {
  const show = mine(), was = JSON.stringify(show), full = applyTemplate(show, theirs()).show;
  assert.deepEqual(applyTemplate(show, theirs(), ALL).show, full, 'all parts ticked is the same as loading the whole template');
  assert.deepEqual(applyTemplate(show, theirs(), {}).show, show);
  const where = { lights: ['fixtures', 'stage'], scenes: ['scenes'], chases: ['chases'], effects: ['effects'], live: ['live'], house: ['settings.house'], fade: ['settings.defaultFade'], output: ['settings.output', 'settings.moreOutputs'] };
  const flat = (s) => Object.fromEntries([...Object.entries(s).filter(([k]) => k !== 'settings'), ...Object.entries(s.settings).map(([k, v]) => [`settings.${k}`, v])]);
  for (const [part, keys] of Object.entries(where)) {
    const a = flat(applyTemplate(show, theirs(), only(part)).show), b = flat(show), changed = Object.keys(a).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
    assert.deepEqual(changed.sort(), [...keys].sort(), part);
  }
  assert.equal(JSON.stringify(show), was);
});

test('the DMX output is only ticked to begin with when the show has none', () => {
  const on = (show) => Object.fromEntries(templateParts(show, theirs()).map((p) => [p.id, p.on]));
  assert.deepEqual(on(mine()), { ...ALL, output: false });
  assert.deepEqual(on({ settings: { output: { type: 'none' } } }), ALL);
  assert.deepEqual(templateParts(mine(), { fixtures: [], settings: { output: { type: 'none' } } }), [], 'only what the template holds');
});

test('lights without outputs, and outputs without lights, keep a place for every universe', () => {
  const show = mine(); show.settings.moreOutputs = [];
  assert.deepEqual(applyTemplate(show, theirs(), only('lights')).show.settings.moreOutputs, [{ type: 'none' }]);
  assert.match(templateNotes(show, theirs(), only('lights')).join(), /Lights on universe 2 will have no DMX output/);
  assert.deepEqual(applyTemplate(mine(), theirs(), only('output')).show.settings.moreOutputs, [{ type: 'artnet', universe: 1 }, { type: 'none' }]);
  assert.match(templateNotes(mine(), theirs(), only('output')).join(), /universe 3 will have no DMX output/);
});

test('the window says what will not work without the parts left out', () => {
  const says = (...k) => templateNotes(mine(), theirs(), only(...k)).join(' | ');
  assert.equal(says('fade'), ''); assert.equal(says('house', 'scenes', 'lights').includes('House lights'), false);
  assert.match(says('scenes', 'chases', 'effects'), /^1 scene, 1 chase and 1 effect from the template use lights this show doesn't have, and can't light them\. Tick Lights/);
  assert.match(says('chases'), /1 chase from the template steps through scenes this show doesn't have.*Tick Scenes/);
  assert.match(says('live'), /2 Live buttons from the template will do nothing.*Tick Scenes and Effects/);
  assert.match(says('live'), /1 Live button for a light's own mode/);
  assert.match(says('house'), /House lights use a scene this show doesn't have/);
  const swapped = says('lights', 'scenes', 'chases', 'effects', 'live', 'house');
  assert.match(swapped, /^1 scene of this show's uses lights that are being replaced.* \| 1 cue has automation for lights that are being replaced/);
  assert.doesNotMatch(swapped, /from the template|own mode/);
  // What was missing already isn't blamed on the choice.
  const broken = theirs(); broken.live.buttons = [{ id: 'x', ref: 'never' }]; broken.scenes[0].values = { ghost: { 0: 1 } };
  assert.equal(templateNotes(mine(), broken, only('live', 'scenes')).join(), '');
});

test('the message afterwards names what was loaded', () => {
  const parts = only('scenes', 'output');
  assert.equal(describeLoaded(applyTemplate(mine(), theirs(), parts).counts, parts), '1 scene and DMX output');
  assert.equal(describeLoaded(applyTemplate(mine(), theirs(), only('fade')).counts, only('fade')), 'New look fade');
});
