import test from 'node:test';
import assert from 'node:assert';
import { buildRemoteState, cueLength } from '../renderer/remote-state.js';
import { fmt, livePos, pinFrom, retryDelay, inkOn } from '../remote/core.js';

test('remote state lists cues, runs, waits and live buttons', () => {
  const show = {
    cues: [
      { id: 'a', number: '1', name: 'Intro', type: 'audio', duration: 200, startAt: 10, endAt: 150, follow: 'none', events: [] },
      { id: 'b', number: '2', name: 'Wash', type: 'light', fade: 2.25, notes: 'Mic 2 on' },
    ],
    live: { columns: 4, buttons: [{ id: 'l1', col: 0, row: 0, w: 2, h: 1, mode: 'flash', ref: 's1' }, { id: 'l2' }] },
  };
  const st = buildRemoteState({
    show, standbyId: 'b', runs: [{ cueId: 'a', pos: 12.345, end: 150, paused: false }], waits: [{ cueId: 'b', kind: 'pre', left: 1.26 }],
    liveOn: new Set(['l1']), labelOf: () => 'Red', colorOf: () => '#ff0000', extra: { title: 'Gig' },
  });
  assert.strictEqual(st.t, 'state');
  assert.strictEqual(st.title, 'Gig');
  assert.strictEqual(st.standbyId, 'b');
  assert.deepStrictEqual(st.cues.map((c) => [c.number, c.length]), [['1', 140], ['2', 2.3]]);
  assert.deepStrictEqual(st.cues.map((c) => c.notes), ['', 'Mic 2 on']);
  assert.deepStrictEqual(st.runs, [{ id: 'a', pos: 12.3, end: 150, paused: false }]);
  assert.deepStrictEqual(st.waits, [{ id: 'b', kind: 'pre', left: 1.3 }]);
  assert.strictEqual(st.live.buttons.length, 1); // l2 has no place on the grid
  assert.deepStrictEqual(st.live.buttons[0], { id: 'l1', label: 'Red', color: '#ff0000', flash: true, col: 0, row: 0, w: 2, h: 1, on: true });
  assert.strictEqual(buildRemoteState({ show, standbyId: 'b', standbyEnd: true }).standbyId, null);
  assert.strictEqual(cueLength({ type: 'audio', duration: 60 }), 60);
});

test('remote page helpers', () => {
  assert.strictEqual(fmt(0), '0:00');
  assert.strictEqual(fmt(125.9), '2:05');
  assert.strictEqual(fmt(-3), '0:00');
  assert.strictEqual(livePos({ pos: 10, end: 20, paused: false }, 1000, 3500), 12.5);
  assert.strictEqual(livePos({ pos: 10, end: 20, paused: true }, 1000, 3500), 10);
  assert.strictEqual(livePos({ pos: 19, end: 20 }, 0, 5000), 20);
  assert.strictEqual(pinFrom('?pin=4821', ''), '4821');
  assert.strictEqual(pinFrom('', '1234'), '1234');
  assert.strictEqual(pinFrom('?pin=ab', 'x'), '');
  assert.ok(retryDelay(0) < retryDelay(3));
  assert.strictEqual(retryDelay(50), 5000);
  assert.strictEqual(inkOn('#ffffff'), '#151510');
  assert.strictEqual(inkOn('#000080'), '#ffffff');
});

test('cues say what they do to the lights', () => {
  const show = { cues: [{ id: 'a', type: 'light', sceneId: 's1', fade: 2 }, { id: 'b', type: 'audio', duration: 10, events: [{}, {}] }, { id: 'c', type: 'stop' }] };
  const lightOf = (c) => (c.type === 'light' ? { look: 'Warm', color: '#ff8800', fade: c.fade } : c.events?.length ? { changes: c.events.length, looks: ['Warm'] } : null);
  const st = buildRemoteState({ show, lightOf });
  assert.deepStrictEqual(st.cues[0].light, { look: 'Warm', color: '#ff8800', fade: 2 });
  assert.strictEqual(st.cues[1].light.changes, 2);
  assert.ok(!('light' in st.cues[2]));
});
