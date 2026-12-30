// Changes to a look (Scenes) are kept apart from the look until you choose Save changes, Save as new
// look or Discard, so cues, chases, songs and Live go on using the look as it was. The changed copy
// is called the draft: { id, name, color, values }, with the id of the look it was made from.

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

// What to call a draft saved as a new look: the name typed for it, or "Warm copy", "Warm copy 2"...
export function newLookName(draft, look, scenes) {
  if (draft.name !== look.name) return draft.name;
  const taken = new Set(scenes.map((s) => s.name)), base = `${look.name} copy`;
  let name = base;
  for (let n = 2; taken.has(name); n++) name = `${base} ${n}`;
  return name;
}

// A show for the backups folder: the draft goes in as a look of its own, next to the one it came from.
export function withDraftAsLook(show, draft) {
  const i = draft ? show.scenes.findIndex((s) => s.id === draft.id) : -1;
  if (i < 0) return show;
  const scenes = [...show.scenes];
  scenes.splice(i + 1, 0, { ...draft, id: `${draft.id}_unsaved`, name: `${draft.name} (unsaved changes)` });
  return { ...show, scenes };
}
