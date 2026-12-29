// The channel names offered in Patch, and what else in a show has to change when a channel gets a new
// name. No DOM here, so it can be unit-tested in Node.
//
// The rest of StageQ goes by these names (see engine.js, colorwheel.js, aim.js, stage.js, copy-looks.js).
// A new name it understands belongs in this list too; channel-names.test.mjs checks that each one works.
import { fixtureChannels, fixtureTypeName, lightRole } from './engine.js';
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

// Automation lines and one-channel chases find their channel by name, and "every light of this type" lines
// find their lights by type. This works out which of them can follow when the lights in `ids` get `names`:
// only when they then move exactly the channels they move now. Changes nothing in the show.
//   follow  [{ kind: 'line' | 'chase', on, set }]  `set` is what to put on `on`
//   lost    [{ kind, name }]                       these stop working on at least one channel
export function followNames(show, ids, names) {
  const old = show.fixtures, neu = old.map((f) => (ids.includes(f.id) ? { ...f, ...namedAs(f, names) } : f));
  const byId = new Map(neu.map((f) => [f.id, f]));
  const follow = [], lost = [];

  for (const cue of show.cues || []) {
    const lanes = (cue.lightAuto || []).filter((l) => l.points && l.points.length), moves = [];
    const reach = (fixtures, target, param) => new Set(laneFixtures({ target }, fixtures).flatMap((f) => (param === 'bright' ? [f.id]
      : fixtureChannels(f).flatMap((n, i) => (n === param ? [`${f.id}\n${i}`] : [])))));
    for (const l of lanes) {
      const was = reach(old, l.target, l.param);
      if (!was.size || holds(reach(neu, l.target, l.param), was)) continue;
      const at = [...was].map((k) => k.split('\n')), first = byId.get(at[0][0]);
      const param = l.param === 'bright' ? 'bright' : fixtureChannels(first)[at[0][1]];
      const target = [l.target, `type:${fixtureTypeName(first)}`].find((t) => (l.param === 'bright') === (param === 'bright') && equal(reach(neu, t, param), was));
      if (target) moves.push({ kind: 'line', on: l, set: { target, param } });
      else lost.push({ kind: 'line', name: `${laneName(l, old)} in "${cue.name}"` });
    }
    // Two lines on the same thing would fight.
    const key = (l) => { const s = moves.find((m) => m.on === l)?.set || l; return `${s.target}\n${s.param}`; };
    const keys = lanes.map(key);
    for (const m of moves) {
      if (keys.filter((k) => k === key(m.on)).length === 1) follow.push(m);
      else lost.push({ kind: 'line', name: `${laneName(m.on, old)} in "${cue.name}"` });
    }
  }

  for (const ch of show.chases || []) {
    if (ch.change !== 'channel') continue;
    const on = new Set((ch.lights || []).map((l) => l.fx));
    const reach = (fixtures, param) => new Set(fixtures.filter((f) => on.has(f.id)).flatMap((f) => fixtureChannels(f).flatMap((n, i) => (norm(n) === norm(param) ? [`${f.id}\n${i}`] : []))));
    const was = reach(old, ch.param);
    if (!was.size || holds(reach(neu, ch.param), was)) continue;
    const [id, i] = [...was][0].split('\n'), param = fixtureChannels(byId.get(id))[i];
    if (equal(reach(neu, param), was)) follow.push({ kind: 'chase', on: ch, set: { param } });
    else lost.push({ kind: 'chase', name: `the chase "${ch.name}"` });
  }
  return { follow, lost };
}
