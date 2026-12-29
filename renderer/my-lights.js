// User profiles: the lights a person made or imported, kept on this computer. They have the same shape as
// the built-in library (see fixture-import.js), so they're searched and added like any other. `list` below
// is always the person's own. No DOM or storage here, so it can be unit-tested in Node.
//
// A light on Patch is always a copy (libraryLight): changing or removing a profile never changes a show,
// and a show opened on another computer has all the channels it needs.
//
// The editor works on a draft: { k, brand, model, rest, modes: [{ n, c: [names], ranges: { ch: [[from, to, label]] }, ... }] }.
// k is null for a new light. A mode's `n` can be empty: it's then called after its channel count. Anything
// else on a mode or (in `rest`) on the light is kept as it is.
import { isPlainName } from './channel-names.js';

const tidy = (s, max = 60) => String(s ?? '').trim().replace(/\s+/g, ' ').slice(0, max);
const same = (a, b) => tidy(a).toLowerCase() === tidy(b).toLowerCase();
const brandOf = (d) => tidy(d.brand) || 'Generic';
export const modeName = (m) => tidy(m.n) || `${m.c.length}-channel`;
export const newDraft = () => ({ k: null, brand: '', model: '', rest: {}, modes: [{ n: '', c: ['Ch 1'], ranges: {} }] });

export function draftOf(f) {
  const auto = (m) => (m.n === `${m.c.length}-channel` ? '' : m.n); // so it keeps up when channels are added
  const { m, n, k, modes, rt, ...rest } = f;
  return { k, brand: m, model: n, rest: structuredClone(rest), modes: modes.map(({ n, s, c, r, ...rest }) => ({
    ...structuredClone(rest), n: auto({ n: n || s, c }), c: [...c],
    ranges: Object.fromEntries(Object.entries(r || {}).filter(([, id]) => rt && rt[id]).map(([i, id]) => [i, structuredClone(rt[id])])),
  })) };
}
export const copyDraft = (f) => ({ ...draftOf(f), k: null, model: tidy(`${f.n} copy`) });

export const findMine = (list, d) => list.find((f) => same(f.m, brandOf(d)) && same(f.n, d.model)) || null;

// A draft from a light that's already patched. A profile it could have come from gets this as one of its modes.
export function draftFrom(list, fx, channels, ranges, more = {}) {
  const from = { brand: fx.model?.manufacturer || '', model: fx.model?.name || '', mode: fx.model?.mode || '' };
  const one = { ...more, n: from.mode === `${channels.length}-channel` ? '' : from.mode, c: [...channels], ranges: structuredClone(ranges) };
  const mine = from.model ? findMine(list, from) : null;
  if (!mine) return { draft: { k: null, brand: from.brand, model: from.model, rest: {}, modes: [one] }, at: 0 };
  const draft = draftOf(mine), i = draft.modes.findIndex((m) => same(modeName(m), modeName(one)));
  const at = i < 0 ? draft.modes.length : i;
  draft.modes[at] = { ...draft.modes[at], ...one };
  return { draft, at };
}

// Why this draft can't be saved yet, or ''.
export function draftProblem(list, d) {
  if (!tidy(d.model)) return 'Type the model, so you can find it again.';
  const names = d.modes.map((m) => modeName(m).toLowerCase()), twice = names.find((n, i) => names.indexOf(n) !== i);
  if (twice) return `Two modes are called ${modeName(d.modes[names.indexOf(twice)])}. Give one another name.`;
  const blank = d.modes.find((m) => m.c.every(isPlainName));
  if (blank) return `Choose what the channels do${d.modes.length > 1 ? ` in ${modeName(blank)}` : ''}.`;
  const other = findMine(list, d);
  if (other && other.k !== d.k) return `You already have a ${other.m} ${other.n}. Use another name, or change that one instead.`;
  return '';
}

// Returns the new list and the saved light. `key` is for a new one.
export function saveDraft(list, d, key) {
  const rt = [];
  const modes = d.modes.map((m) => {
    const { n, c, ranges, ...rest } = m;
    const r = Object.fromEntries(Object.entries(ranges || {}).filter(([i, rg]) => rg.length && Number(i) < c.length).map(([i, rg]) => [i, rt.push(structuredClone(rg)) - 1]));
    return { ...structuredClone(rest), n: modeName(m), s: '', c: [...c], ...(Object.keys(r).length ? { r } : {}) };
  });
  const light = { cat: [], ...structuredClone(d.rest || {}), m: brandOf(d), n: tidy(d.model), k: d.k || key, modes, ...(rt.length ? { rt } : {}) };
  const at = list.findIndex((f) => f.k === light.k);
  return { list: at < 0 ? [light, ...list] : list.map((f, i) => (i === at ? light : f)), light };
}

export const removeMine = (list, k) => list.filter((f) => f.k !== k);

// Take channel `i` out of a mode. The ones after it move up, with their value ranges and resting values.
export function dropChannel(m, i) {
  m.c = m.c.filter((_, j) => j !== i).map((n, j) => (isPlainName(n) ? `Ch ${j + 1}` : n));
  const up = (o) => Object.fromEntries(Object.entries(o).filter(([j]) => Number(j) !== i).map(([j, x]) => [Number(j) > i ? j - 1 : j, x]));
  m.ranges = up(m.ranges);
  if (m.d) m.d = up(m.d);
}

// A saved light the lists and the editor can work with. A damaged entry is left out of them (and kept in the file).
export const isLight = (f) => !!f && typeof f === 'object' && [f.m, f.n, f.k].every((x) => typeof x === 'string') && Array.isArray(f.cat)
  && Array.isArray(f.modes) && f.modes.length > 0 && f.modes.every((m) => m && Array.isArray(m.c) && m.c.length > 0 && m.c.every((c) => typeof c === 'string'));
