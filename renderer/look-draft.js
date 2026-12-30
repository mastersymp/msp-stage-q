// Changes to a look, chase or effect (Scenes & FX) are kept apart from it until you choose Save changes,
// Save as new or Discard, so cues, songs and Live go on using it as it was. The changed copy is called the
// draft: { kind, item }. kind is the show's list it's in ('scenes', 'chases' or 'effects'), and item is the
// copy, with the id of the one it was made from.

const valuesOf = (look) => look.values || {};
const same = (a, b) => {
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => Object.hasOwn(b, k) && Number(a[k]) === Number(b[k]));
};

// Is this the same look? A light with no channels set counts as not being in the look.
export function sameLook(a, b) {
  if (a.name !== b.name || a.color !== b.color) return false;
  const va = valuesOf(a), vb = valuesOf(b);
  return [...new Set([...Object.keys(va), ...Object.keys(vb)])].every((id) => same(va[id] || {}, vb[id] || {}));
}

// What a chase or effect does when it doesn't say.
const DEFAULTS = { speed: 1, fade: 0, hi: 1, lo: 0, depth: 1, duty: 0.5, spread: 1, dimmerFull: true, dimmerUp: false, useTempo: false, change: 'looks' };
function equal(a, b) {
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return a === b || (a != null && b != null && String(a) === String(b));
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => equal(a[k], b[k]));
}

// Is this the same look, chase or effect?
export function sameItem(kind, a, b) {
  return kind === 'scenes' ? sameLook(a, b) : equal({ ...DEFAULTS, ...a }, { ...DEFAULTS, ...b });
}

// What to call a draft saved as a new one: the name typed for it, or "Warm copy", "Warm copy 2"...
export function newLookName(draft, look, list) {
  if (draft.name !== look.name) return draft.name;
  const taken = new Set(list.map((s) => s.name)), base = `${look.name} copy`;
  let name = base;
  for (let n = 2; taken.has(name); n++) name = `${base} ${n}`;
  return name;
}

// A show for the backups folder: the draft goes in as one of its own, next to the one it came from.
export function withDraft(show, draft) {
  const i = draft ? show[draft.kind].findIndex((x) => x.id === draft.item.id) : -1;
  if (i < 0) return show;
  const list = [...show[draft.kind]], { item } = draft;
  list.splice(i + 1, 0, { ...item, id: `${item.id}_unsaved`, name: `${item.name} (unsaved changes)` });
  return { ...show, [draft.kind]: list };
}
