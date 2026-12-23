import test from 'node:test';
import assert from 'node:assert';
import { createLivePress, HOLD_MS, FLASH_MS } from '../remote/livepress.js';
import { isPhoneSize } from '../remote/core.js';

function rig() {
  const sent = []; let timers = []; let clock = 1000;
  const lp = createLivePress({
    press: (id) => sent.push(`+${id}`), release: (id) => sent.push(`-${id}`),
    after: (fn, ms) => { const t = { fn, at: clock + ms }; timers.push(t); return t; },
    cancel: (t) => { timers = timers.filter((x) => x !== t); },
  });
  const pass = (ms) => { clock += ms; const due = timers.filter((t) => t.at <= clock); timers = timers.filter((t) => t.at > clock); due.forEach((t) => t.fn()); };
  const down = (o = {}) => lp.down({ pointerId: 1, id: 'a', flash: false, touch: true, x: 0, y: 0, now: clock, ...o });
  return { lp, sent, pass, down, now: () => clock };
}

test('scrolling over live buttons presses nothing', () => {
  for (const flash of [false, true]) {
    const { lp, sent, pass, down } = rig();
    down({ flash }); lp.move({ pointerId: 1, x: 2, y: 14 }); pass(500); lp.up({ pointerId: 1 });
    down({ flash }); lp.cancel({ pointerId: 1 }); pass(500);
    assert.deepStrictEqual(sent, []);
  }
});

test('a tap presses once, when the finger lifts', () => {
  const { lp, sent, pass, down } = rig();
  down(); pass(400); assert.deepStrictEqual(sent, []);
  lp.move({ pointerId: 1, x: 3, y: 4 }); lp.up({ pointerId: 1 });
  assert.deepStrictEqual(sent, ['+a']);
});

test('flash buttons are on while held, and blink on a quick tap', () => {
  const { lp, sent, pass, down } = rig();
  down({ flash: true }); pass(HOLD_MS); assert.deepStrictEqual(sent, ['+a']); assert.ok(lp.holding());
  lp.move({ pointerId: 1, x: 0, y: 60 }); assert.deepStrictEqual(sent, ['+a']);
  lp.up({ pointerId: 1 }); assert.deepStrictEqual(sent, ['+a', '-a']); assert.ok(!lp.holding());
  down({ flash: true }); pass(30); lp.up({ pointerId: 1 }); pass(FLASH_MS);
  assert.deepStrictEqual(sent, ['+a', '-a', '+a', '-a']);
  down({ flash: true }); pass(HOLD_MS); lp.cancel({ pointerId: 1 }); // never left on
  assert.strictEqual(sent.at(-1), '-a');
});

test('two fingers hold two flash buttons', () => {
  const { lp, sent, pass, down } = rig();
  down({ flash: true }); down({ flash: true, pointerId: 2, id: 'b' }); pass(HOLD_MS);
  lp.up({ pointerId: 1 }); lp.up({ pointerId: 2 });
  assert.deepStrictEqual(sent, ['+a', '+b', '-a', '-b']);
});

test('a touch that stops a coasting list is not a press; a mouse presses at once', () => {
  const { lp, sent, pass, down, now } = rig();
  lp.scrolled(now()); pass(50); down(); lp.up({ pointerId: 1 }); assert.deepStrictEqual(sent, []);
  pass(200); down(); lp.up({ pointerId: 1 }); assert.deepStrictEqual(sent, ['+a']);
  down({ touch: false }); assert.deepStrictEqual(sent, ['+a', '+a']);
});

test('only phones are shown sideways', () => {
  assert.ok(isPhoneSize(393, 736)); assert.ok(isPhoneSize(851, 330)); assert.ok(isPhoneSize(430, 850));
  assert.ok(!isPhoneSize(744, 1050)); assert.ok(!isPhoneSize(1180, 750));
});
