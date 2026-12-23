// What the diagnostic shows need to know about lights: what each one can do, and looks made for
// whatever is patched. Nothing here is tied to one rig, so the same tests can be built for a tester's own lights.
import { channelRanges, dmxIndex, fixtureChannels, masterChannels, rangeValue } from '../engine.js';
import { DEFAULT_SIZE, aimAt, panTiltChannels, panTiltValues } from '../aim.js';
import { colourChannels, extraChannels, fromHex, setColour } from '../colorwheel.js';
import { guessType } from '../looks.js';
import { sectionCount } from '../chase-lights.js';

const DIM = /^(dimmer|intensity|master)$/i;
export { leftToRight as byPosition } from '../chase-lights.js';
export const dimmersOf = (fx) => fixtureChannels(fx).map((n, i) => (DIM.test(n) ? i : -1)).filter((i) => i >= 0);
const strobeRangeOf = (fx, ci) => (channelRanges(fx, ci) || []).find((r) => /strobe/i.test(r[2]));
// A strobe channel, or a shutter channel that says where it strobes.
const strobeChannel = (fx) => fixtureChannels(fx).findIndex((n, ci) => /strobe/i.test(n) || (/shutter/i.test(n) && !!strobeRangeOf(fx, ci)));
const strobeRange = (fx) => strobeRangeOf(fx, strobeChannel(fx));
// Left out of the tests, so nothing starts by surprise: fog and haze machines, fans, and lasers.
export const testable = (fx) => !['hazer', 'fan', 'laser'].some((t) => t === guessType(fx) || t === fx.stage?.shape);

export const can = {
  brightness: (fx) => masterChannels(fx).length > 0 || fixtureChannels(fx).length === 1,
  colour: (fx) => !!colourChannels(fixtureChannels(fx)).mode,
  strobe: (fx) => strobeChannel(fx) >= 0,
  move: (fx) => { const c = panTiltChannels(fx); return c.pan >= 0 && c.tilt >= 0; },
  sections: (fx) => sectionCount(fx) > 1,
  extra: (name) => (fx) => extraChannels(fixtureChannels(fx), name).length > 0,
};
export const strobeMode = (fixtures) => { const fx = fixtures.find((f) => can.strobe(f) && strobeRange(f)); return fx ? strobeRange(fx)[2] : null; };

// Every channel of a light at rest: dark, no strobe, no built-in programme, head straight. A channel
// with a resting value of its own (a shutter that is closed at 0) gets that.
export function rest(fx) {
  const v = Object.fromEntries(fixtureChannels(fx).map((_, i) => [i, fx.defaults?.[i] ?? 0]));
  for (const i of masterChannels(fx)) v[i] = 0;
  return can.move(fx) ? Object.assign(v, panTiltValues(fx, 0.5, 0.5)) : v;
}
// A light on: `hex` colour (null = white on lights that can't mix colours too) at `level` 0-1.
export function lit(fx, hex, level = 1, sections = null) {
  const v = rest(fx), chs = fixtureChannels(fx), dims = dimmersOf(fx);
  const colour = can.colour(fx);
  if (!colour && hex && hex !== '#ffffff') return v; // it can't show that colour, so it stays dark
  if (colour) {
    const rgb = fromHex(hex || '#ffffff').map((x) => (dims.length ? x : x * level));
    if (sections) sections.forEach((h, s) => setColour(chs, v, fromHex(h), { only: new Set([s]) }));
    else setColour(chs, v, rgb);
  } else if (!dims.length) v[0] = Math.round(255 * level);
  for (const i of dims) v[i] = Math.round(255 * level);
  return v;
}
export function extraOn(fx, name) {
  const v = rest(fx);
  for (const i of extraChannels(fixtureChannels(fx), name)) v[i] = 255;
  for (const i of dimmersOf(fx)) v[i] = 255;
  return v;
}
export const strobing = (fx) => ({ ...lit(fx, null), [strobeChannel(fx)]: strobeRange(fx) ? rangeValue(strobeRange(fx)) : 128 });
export function aimed(fx, target, stage, hex = null) {
  const p = aimAt(fx, target, stage, { pan: 0.5, tilt: 0.5 });
  return { ...lit(fx, hex), ...panTiltValues(fx, p.pan, p.tilt) };
}
export const stageSize = (stage) => ({ ...DEFAULT_SIZE, ...(stage.size || {}) });
export const addressOf = dmxIndex;
