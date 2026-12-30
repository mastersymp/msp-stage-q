// The channel names offered in Patch, and what else in a show has to change when a channel gets a new
// name. No DOM here, so it can be unit-tested in Node.
//
// The rest of StageQ goes by these names (see engine.js, colorwheel.js, aim.js, stage.js, copy-looks.js).
// A new name it understands belongs in this list too; channel-names.test.mjs checks that each one works.
import { fixtureChannels, fixtureTypeName, lightRole, masterChannels } from './engine.js';
import { colourFaders } from './colorwheel.js';
import { laneFixtures, laneName } from './automation.js';

const COLOURS = ['Red', 'Green', 'Blue', 'White', 'Amber', 'UV', 'Lime', 'Warm White', 'Cool White', 'Cyan', 'Magenta', 'Yellow'];
export const NAME_GROUPS = [
  ['Brightness', ['Dimmer', 'Intensity', 'Master']],
  ['Colour', COLOURS],
  ['Movement', ['Pan', 'Pan fine', 'Tilt', 'Tilt fine']],
  ['Strobe', ['Strobe', 'Shutter']],
  ['Other jobs (not brightness or colour)', ['Zoom', 'Focus', 'Iris', 'Frost', 'Gobo Wheel', 'Gobo Rotation', 'Prism', 'Color Wheel', 'Color Macros', 'Color Temperature', 'Mode', 'Programs', 'Program Speed', 'Pan/Tilt Speed', 'Reset', 'Haze', 'Fog', 'Fan', '(unused)']],
  ['Fine halves of 16-bit channels', ['Dimmer', ...COLOURS].map((n) => `${n} fine`)],
];
const MENU = new Map(NAME_GROUPS.flatMap(([, names]) => names).map((n) => [n.toLowerCase(), n]));

// The menu's name for this one, however its capitals are typed, or null when it isn't in the menu.
export const menuName = (name) => MENU.get(String(name ?? '').toLowerCase()) ?? null;
// "Ch 3" and the like: nobody has said what the channel does.
export const isPlainName = (name) => /^(ch(annel)? ?\d+)?$/i.test(String(name ?? '').trim());

// What to say next to a name typed under "Other".
export function nameNote(name) {
  const n = String(name ?? '').trim();
  if (!n) return 'Type what this channel does.';
  if (menuName(n)) return `Works the same as ${menuName(n)} in the menu.`;
  if (COLOURS.includes(menuName(n.replace(/ ?\d+$/, '')))) return 'StageQ uses this as a colour.';
  if (lightRole(n)) return "Blackout knows this name, but effects and the colour wheel may not. If it's in the menu, pick it there.";
  return "StageQ won't treat this as brightness or colour.";
}

// ---------------------------------------------------------------- giving a light's channels new names

// What changes on a light when its channels get these names. A built-in type becomes Custom.
export function namedAs(fx, names) {
  const now = fixtureChannels(fx), renamed = names.length !== now.length || names.some((n, i) => n !== now[i]);
  const own = fx.profile === 'custom' || fx.profile === 'library';
  return { ...(renamed && !own ? { profile: 'custom' } : {}), ...(renamed || own ? { channels: [...names] } : {}) };
}

const norm = (n) => String(n ?? '').trim().toLowerCase();
const holds = (a, b) => [...b].every((x) => a.has(x));
const equal = (a, b) => a.size === b.size && holds(a, b);

const pairs = (fixtures, channels) => new Set(fixtures.flatMap((f) => channels(f).map((i) => `${f.id}\n${i}`)));
const named = (f, same) => fixtureChannels(f).flatMap((n, i) => (same(n) ? [i] : []));
// What a chase made from lights moves on one of them.
function chased(f, ch) {
  if (ch.change === 'channel') return named(f, (n) => norm(n) === norm(ch.param));
  const colour = colourFaders(fixtureChannels(f)), bright = masterChannels(f);
  return [...(ch.change === 'brightness' ? [] : colour), ...(ch.change === 'colour' ? [] : bright.length || fixtureChannels(f).length > 1 ? bright : [0])];
}

// Automation lines and chases find their channels by name, and "every light of this type" lines find their
// lights by type. This works out what happens to them when the lights in `ids` get `names`. One can follow
// when it then moves exactly the channels it moves now. Changes nothing in the show.
//   follow  [{ kind: 'line' | 'chase', on, set }]  `set` is what to put on `on`
//   lost    [{ kind, name }]                       these stop moving at least one channel
//   gained  [{ kind, name }]                       these start moving a channel they left alone
export function followNames(show, ids, names) {
  const old = show.fixtures, neu = old.map((f) => (ids.includes(f.id) ? { ...f, ...namedAs(f, names) } : f));
  const byId = new Map(neu.map((f) => [f.id, f]));
  const follow = [], lost = [], gained = [];

  for (const cue of show.cues || []) {
    const lanes = (cue.lightAuto || []).filter((l) => l.points && l.points.length), moves = [];
    const reach = (fixtures, target, param) => pairs(laneFixtures({ target }, fixtures), (f) => (param === 'bright' ? masterChannels(f) : named(f, (n) => n === param)));
    const say = (l) => ({ kind: 'line', name: `${laneName(l, old)} in "${cue.name}"` });
    for (const l of lanes) {
      const bright = l.param === 'bright', was = reach(old, l.target, l.param), now = reach(neu, l.target, l.param);
      if (holds(now, was)) { if (now.size > was.size) gained.push(say(l)); continue; }
      const at = [...was].map((k) => k.split('\n')), first = byId.get(at[0][0]);
      const param = bright ? 'bright' : fixtureChannels(first)[at[0][1]], targets = [l.target, `type:${fixtureTypeName(first)}`];
      const target = targets.find((t) => bright === (param === 'bright') && equal(reach(neu, t, param), was));
      if (target) { moves.push({ kind: 'line', on: l, set: { target, param } }); continue; }
      lost.push(say(l));
      // Brightness on a type of light stays with those lights, even when it can't move all it did.
      const lights = (fixtures, t) => new Set(laneFixtures({ target: t }, fixtures).map((f) => f.id));
      if (bright && !equal(lights(neu, l.target), lights(old, l.target)) && equal(lights(neu, targets[1]), lights(old, l.target))) moves.push({ kind: 'line', on: l, set: { target: targets[1], param } });
    }
    // Two lines on the same thing would fight.
    const key = (l) => { const s = moves.find((m) => m.on === l)?.set || l; return `${s.target}\n${s.param}`; };
    const keys = lanes.map(key);
    for (const m of moves) {
      if (keys.filter((k) => k === key(m.on)).length === 1) follow.push(m);
      else if (!lost.some((x) => x.name === say(m.on).name)) lost.push(say(m.on));
    }
  }

  for (const ch of show.chases || []) {
    if (!['channel', 'brightness', 'colour', 'both'].includes(ch.change)) continue;
    const on = new Set((ch.lights || []).map((l) => l.fx)), say = { kind: 'chase', name: `the chase "${ch.name}"` };
    const reach = (fixtures, c) => pairs(fixtures.filter((f) => on.has(f.id)), (f) => chased(f, c));
    const was = reach(old, ch), now = reach(neu, ch);
    if (holds(now, was)) { if (now.size > was.size) gained.push(say); continue; }
    if (ch.change === 'channel') {
      const [id, i] = [...was][0].split('\n'), param = fixtureChannels(byId.get(id))[i];
      if (equal(reach(neu, { ...ch, param }), was)) { follow.push({ kind: 'chase', on: ch, set: { param } }); continue; }
    }
    lost.push(say);
  }
  return { follow, lost, gained };
}
