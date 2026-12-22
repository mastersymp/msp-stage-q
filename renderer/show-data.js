// Tidies the data of a show or lighting template as it is loaded. Names, notes and other text
// people type are kept exactly; ids, colours, settings and numbers only keep plain characters.

// Text people type (a live button's `ref` can hold the name of a fixture's value range).
const TEXT = new Set(['name', 'notes', 'label', 'text', 'title', 'number', 'file', 'ref', 'channels', 'deviceName', 'serialPath', 'serialNumber']);
// The same for a fixture model's maker and mode, which are matched against the fixture library.
const TEXT_IN = { model: new Set(['manufacturer', 'mode']) };
const plain = (s) => s.replace(/[<>"'&]/g, '');

// A fixture's value ranges: { channel: [[from, to, text], ...] }.
function tidyRanges(ranges) {
  if (!ranges || typeof ranges !== 'object') return {};
  return Object.fromEntries(Object.entries(ranges).map(([ch, list]) => [plain(ch),
    Array.isArray(list) ? list.filter(Array.isArray).map(([a, b, label]) => [Number(a) || 0, Number(b) || 0, String(label ?? '')]) : list && tidy(list)]));
}

function tidy(v, key = '', parent = '') {
  if (typeof v === 'string') return TEXT.has(key) || (Object.hasOwn(TEXT_IN, parent) && TEXT_IN[parent].has(key)) ? v : plain(v);
  if (Array.isArray(v)) return v.map((x) => tidy(x, key, parent));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [plain(k), k === 'ranges' ? tidyRanges(x) : tidy(x, k, key)]));
  return v;
}

export const tidyShow = (data) => tidy(data);
