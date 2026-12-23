// The stage set: what stands on and around the stage besides lights and trusses (drums, risers,
// speakers, LED walls, the deck's real shape, the room). It comes from an MSP StageM plot and is
// kept in the show as `stage.set`. It is only for looking at: it never touches DMX or cues.
//
// Measures are metres, with the same axes as aim.js: x from the middle of the stage, y up from
// the deck, z from the back of the deck towards the audience. `rot` is degrees clockwise from above.

export const MAX_ITEMS = 1500;
const num = (v, d, lo = -500, hi = 500) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Math.max(lo, Math.min(hi, Number(v))) : d);
export const colour = (v) => (/^#[0-9a-f]{6}$/i.test(v) ? v : '');
const text = (v) => String(v ?? '').slice(0, 80);
const poly = (list) => {
  const pts = (Array.isArray(list) ? list : []).slice(0, 200).filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])).map((p) => [num(p[0], 0), num(p[1], 0)]);
  return pts.length > 2 ? pts : null;
};

// A set as read from a file, with every number usable and nothing unexpected in it. Null when there is no set.
export function tidySet(set) {
  if (!set || typeof set !== 'object') return null;
  const deck = set.deck || {}, room = set.room || {};
  const deckPts = poly(deck.pts);
  if (!deckPts) return null;
  const items = (Array.isArray(set.items) ? set.items : []).filter((o) => o && typeof o === 'object').slice(0, MAX_ITEMS).map((o, i) => ({
    id: text(o.id) || `set${i}`, kind: text(o.kind) || 'block', name: text(o.name), type: text(o.type), group: text(o.group),
    x: num(o.x, 0), y: num(o.y, 0), z: num(o.z, 0), w: num(o.w, 0.5, 0.01, 200), d: num(o.d, 0.5, 0.01, 200), h: num(o.h, 0.5, 0.01, 60),
    rot: num(o.rot, 0, -720, 720), color: colour(o.color) || '#8a93a3',
    ...(o.hung ? { hung: true } : {}), ...(o.stand ? { stand: text(o.stand) } : {}),
    ...(o.up !== undefined ? { up: !!o.up } : {}), ...(o.count ? { count: Math.round(num(o.count, 3, 1, 60)) } : {}), ...(o.rails ? { rails: text(o.rails) } : {}),
    ...(o.gap ? { gap: num(o.gap, 0.9, 0.3, 10), flip: !!o.flip, rows: (Array.isArray(o.rows) ? o.rows : []).slice(0, 200).map((v) => num(v, 0)) } : {}),
  }));
  return {
    version: 1, from: text(set.from), name: text(set.name),
    deck: {
      pts: deckPts, h: num(deck.h, 0.3, 0, 20), color: colour(deck.color), stepColor: colour(deck.stepColor),
      steps: (Array.isArray(deck.steps) ? deck.steps : []).slice(0, 60).map((s) => ({ pts: poly(s && s.pts), y: num(s && s.y, 0) })).filter((s) => s.pts),
    },
    room: {
      pts: poly(room.pts), top: num(room.top, 5, 0.5, 100), walls: !!room.walls, outdoor: !!room.outdoor, canopy: !!room.canopy,
      rake: num(room.rake, 0, -30, 30), rakeFrom: num(room.rakeFrom, 0),
      wall: colour(room.wall), back: colour(room.back), floor: colour(room.floor), ground: colour(room.ground),
    },
    items,
  };
}

// The set to show and light, or null (none, or switched off with "Stage set").
export const setOf = (stage) => (stage && stage.set && stage.showSet !== false ? stage.set : null);

// A number that changes when a different set is loaded, for the views' "has it changed?" keys.
const ids = new WeakMap();
let nextId = 1;
export function setId(set) {
  if (!set) return 0;
  if (!ids.has(set)) ids.set(set, nextId++);
  return ids.get(set);
}

export function insidePoly(x, z, pts) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[j];
    if ((az > z) !== (bz > z) && x < ((bx - ax) * (z - az)) / (bz - az) + ax) c = !c;
  }
  return c;
}
export function polyBox(pts) {
  const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
  return { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
}

// How high the audience floor is at z, from the deck: it slopes up towards the back when it is raked.
export function houseFloor(set, z) {
  const { pts, rake, rakeFrom } = set.room, end = rake && pts ? polyBox(pts).z1 : 0;
  return -set.deck.h + (end > rakeFrom ? Math.max(0, Math.min(1, (z - rakeFrom) / (end - rakeFrom))) * rake : 0);
}

// Where the back wall is, in metres from the back of the deck (0 or less). Null: open air, no wall.
const backs = new WeakMap();
export function backWallZ(stage) {
  const set = setOf(stage);
  if (!set) return 0;
  if (!backs.has(set)) {
    const r = set.room;
    backs.set(set, r.outdoor ? null : r.walls && r.pts ? Math.min(0, polyBox(r.pts).z0) : 0);
  }
  const z = backs.get(set);
  return z === null && stage.backdrop ? 0 : z; // a backdrop picture is a wall to throw light on
}

// "a drum kit, 2 risers, 6 speakers…": what a set holds, most noticeable first.
const GROUPS = [
  ['drum kit', (o) => o.kind === 'kit'], ['drum piece', (o) => o.group === 'Drum pieces'], ['riser', (o) => o.kind === 'riser'],
  ['speaker', (o) => ['spk', 'sub', 'flown', 'wedge'].includes(o.kind)], ['LED wall', (o) => o.kind === 'ledwall'], ['screen', (o) => ['screen', 'tv'].includes(o.kind)],
  ['drape', (o) => ['drape', 'banner'].includes(o.kind)], ['instrument or amp', (o) => ['keys', 'piano', 'perc', 'amp'].includes(o.kind)],
  ['person', (o) => o.kind === 'person'], ['microphone', (o) => ['mic', 'pmic', 'wmic'].includes(o.kind)],
];
const MANY = { person: 'people', 'instrument or amp': 'instruments and amps' };
export function describeSet(set) {
  if (!set) return '';
  const n = new Map();
  let other = 0;
  for (const o of set.items) {
    const g = GROUPS.find(([, is]) => is(o));
    if (g) n.set(g[0], (n.get(g[0]) || 0) + 1); else other++;
  }
  const out = GROUPS.filter(([k]) => n.has(k)).map(([k]) => `${n.get(k)} ${n.get(k) === 1 ? k : MANY[k] || `${k}s`}`);
  if (other) out.push(`${other} other piece${other === 1 ? '' : 's'}`);
  return [set.room.outdoor ? 'the outdoor stage' : set.room.walls ? 'the stage and room' : 'the stage', ...out].join(', ');
}
