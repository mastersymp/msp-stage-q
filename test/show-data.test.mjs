import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tidyShow } from '../renderer/show-data.js';

test('a normal show comes through unchanged', () => {
  const demo = JSON.parse(fs.readFileSync(new URL('../demo/Demo Show.stageq', import.meta.url)));
  assert.deepEqual(tidyShow(demo), demo);
});

test('text people type is kept exactly', () => {
  const s = {
    name: 'Mum & Dad\'s "Big" <Show>',
    cues: [{ id: 'c1', name: "Don't Stop", notes: 'a < b', number: '1"', file: "/Music/Rock 'n' Roll & Co.wav" }],
    fixtures: [{ id: 'f1', channels: ["Red's", 'R&B'], ranges: { 2: [[0, 10, 'Off'], [11, 255, 'Slow > fast']] } }],
    settings: { output: { type: 'enttec', serialPath: 'COM3', serialNumber: '6&2A9C&0', deviceName: 'O\'Neil' } },
    live: { buttons: [{ id: 'b1', label: 'Q&A', ref: "mode:Slow > fast" }] },
  };
  assert.deepEqual(tidyShow(s), s);
});

test('an automation line still finds its lights and channel by name', () => {
  const s = {
    fixtures: [{ id: 'f1', name: 'Spot', profile: 'library', channels: ['R&B'], model: { manufacturer: "O'Neil & Co", name: 'Spot "X"', mode: '8 < 16', key: 'k/1' } }],
    cues: [{ id: 'c1', lightAuto: [{ id: 'l1', target: 'type:O\'Neil & Co Spot "X" (8 < 16)', param: 'R&B', points: [{ t: 0, v: 1 }] }] }],
  };
  assert.deepEqual(tidyShow(s), s);
  assert.equal(tidyShow({ cues: [{ target: 'a"b' }], chases: [{ mode: 'x"y' }] }).cues[0].target, 'ab');
});

test('ids, colours and numbers keep only plain characters', () => {
  const s = tidyShow({ scenes: [{ id: 'a"b', color: '#fff"><i>', values: { 'x<y': { 0: 12 } } }], live: { bpm: '120"' }, fixtures: [{ ranges: { 0: [['5"', 9, 'ok']] } }] });
  assert.deepEqual(s, { scenes: [{ id: 'ab', color: '#fffi', values: { xy: { 0: 12 } } }], live: { bpm: '120' }, fixtures: [{ ranges: { 0: [[0, 9, 'ok']] } }] });
});
