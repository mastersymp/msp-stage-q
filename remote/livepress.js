// Live buttons under a finger: a tap presses, a scroll never does.
// Touch waits to see what the finger does. A finger that moves is scrolling, so nothing is sent.
// A latching button is pressed when the finger lifts; a flash button comes on once the finger has
// stayed still for a moment, and goes off when it lifts. A mouse can't scroll this way, so it
// presses straight away.
export const SLOP = 10;       // px a finger may wobble and still be a tap
export const HOLD_MS = 120;   // still for this long = holding a flash button
export const FLASH_MS = 100;  // a quick tap on a flash button lights it for this long
export const COAST_MS = 150;  // a touch this soon after the list moved is stopping it, not pressing

export function createLivePress({ press, release, after = setTimeout, cancel = clearTimeout }) {
  const fingers = new Map(); // pointerId -> { id, flash, x, y, on, timer }
  let scrolledAt = -Infinity;
  const letGo = (f) => { cancel(f.timer); if (f.on && f.flash) release(f.id); };
  return {
    scrolled(now) { scrolledAt = now; },
    down({ pointerId, id, flash, touch, x, y, now }) {
      if (touch && now - scrolledAt < COAST_MS) return;
      const old = fingers.get(pointerId);
      if (old) letGo(old);
      const f = { id, flash, x, y, on: false, timer: 0 };
      fingers.set(pointerId, f);
      const turnOn = () => { f.on = true; press(id); };
      if (!touch) turnOn();
      else if (flash) f.timer = after(turnOn, HOLD_MS);
    },
    move({ pointerId, x, y }) {
      const f = fingers.get(pointerId);
      if (!f || f.on || Math.hypot(x - f.x, y - f.y) <= SLOP) return;
      cancel(f.timer);
      fingers.delete(pointerId);
    },
    up({ pointerId }) {
      const f = fingers.get(pointerId);
      if (!f) return;
      fingers.delete(pointerId);
      if (f.on) { letGo(f); return; }
      cancel(f.timer);
      press(f.id);
      if (f.flash) after(() => release(f.id), FLASH_MS);
    },
    // The browser took the finger over (to scroll), or it left the screen some other way.
    cancel({ pointerId }) {
      const f = fingers.get(pointerId);
      if (!f) return;
      fingers.delete(pointerId);
      letGo(f);
    },
    // A flash button is being held, so the page must not start scrolling under it.
    holding: () => [...fingers.values()].some((f) => f.on && f.flash),
  };
}
