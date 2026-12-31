// Light groups: a name for some of the show's lights ("Front wash"), to pick them all with one click.
// Saved in the show and in lighting templates as lightGroups: [{ id, name, lights: [fixture ids] }]. A show
// that has none has no lightGroups at all. (Not the same as a Live button's Group, which makes buttons take turns.)
// No DOM here, so it can be unit-tested in Node.

export const MAX_NAME = 40;

// Puts a show's groups in order, in place: lights that aren't patched any more leave their groups, and a
// group with no lights left goes. Two with the same name (one from a template) are told apart by a number.
// Also makes a damaged list safe to use.
export function tidyGroups(show) {
  const patched = new Set((show.fixtures || []).map((f) => f && f.id)), seen = new Set(), names = new Set(), out = [];
  const text = (v) => (typeof v === 'string' ? v.trim().slice(0, MAX_NAME).trim() : '') || 'Group';
  for (const g of Array.isArray(show.lightGroups) ? show.lightGroups : []) {
    if (!g || typeof g !== 'object' || typeof g.id !== 'string' || !g.id || seen.has(g.id) || !Array.isArray(g.lights)) continue;
    const lights = [...new Set(g.lights)].filter((id) => patched.has(id));
    if (!lights.length) continue;
    seen.add(g.id);
    const base = text(g.name);
    let name = base;
    for (let n = 2; names.has(name.toLowerCase()); n++) name = `${base.slice(0, MAX_NAME - 1 - String(n).length).trim()} ${n}`;
    names.add(name.toLowerCase());
    out.push({ ...g, name, lights });
  }
  if (out.length) show.lightGroups = out; else delete show.lightGroups;
  return show;
}

// The groups light `fromId` is in and light `toId` isn't, and putting `toId` in them too (Copy looks from…).
export const groupsToJoin = (show, fromId, toId) => (show.lightGroups || []).filter((g) => g.lights.includes(fromId) && !g.lights.includes(toId));
export function joinGroups(show, fromId, toId) {
  const list = groupsToJoin(show, fromId, toId);
  for (const g of list) g.lights = [...g.lights, toId];
  return list.length;
}

// Is every light of the group picked? And are they the only ones?
export const groupOn = (g, picked) => g.lights.every((id) => picked.has(id));
export const groupOnly = (g, picked) => picked.size === g.lights.length && groupOn(g, picked);

// What's picked after clicking a group: just its lights, or nothing when they were already the only ones.
// add (Shift, Cmd or Ctrl): put its lights with the ones already picked, or take them out if they all are.
export function clickGroup(g, picked, add) {
  if (!add) return new Set(groupOnly(g, picked) ? [] : g.lights);
  const out = new Set(picked), on = groupOn(g, picked);
  for (const id of g.lights) if (on) out.delete(id); else out.add(id);
  return out;
}

// Why a group can't have this name, or '' when it can. `id`: the group being renamed.
export function nameProblem(groups, name, id = null) {
  const n = String(name).trim().toLowerCase();
  if (!n) return 'Type a name for the group.';
  const twin = (groups || []).find((g) => g.id !== id && g.name.toLowerCase() === n);
  return twin ? `There is already a group called "${twin.name}".` : '';
}

// A name to start from: what the lights' own names begin with. "Front wash 1" and "Front wash 2" give "Front wash".
export function suggestName(names) {
  const words = names.map((n) => String(n).trim().split(/\s+/));
  let k = 0;
  while (words.length > 1 && words[0][k] && words.every((w) => w[k] === words[0][k])) k++;
  const name = (words[0] || []).slice(0, k).join(' ').replace(/[\s\d#.:-]+$/, '');
  return name.length > 2 ? name.slice(0, MAX_NAME) : '';
}
