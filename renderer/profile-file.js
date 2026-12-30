// A light profile as a file, to use on another computer: plain JSON, read by "Import fixture file…".
//   { format, version, brand, model, kind: [...], movement: [pan, tilt], beam, modes: [
//     { name, type, layout (see beam-layout.js), channels: [{ name, ranges: [[from, to, label]], rest }] }] }
// The file can come from anyone. Only the fields below are read, each is checked and cut to size, and
// nothing in it is ever used as a path, an address or markup.
import { tidyLayout } from './beam-layout.js';
import { colourChannels } from './colorwheel.js';
import { TYPES } from './looks.js';
import { modeRanges } from './my-lights.js';

export const PROFILE_FORMAT = 'stageq-light-profile';
export const MAX_FILE = 5e6; // bytes, for any kind of fixture file

const layoutIn = (layout, c) => { const n = colourChannels(c).sections, L = n > 1 ? tidyLayout(layout, n) : null; return L ? { layout: L } : {}; };

export function profileFile(f) {
  return {
    format: PROFILE_FORMAT, version: 1, brand: f.m, model: f.n,
    ...(f.cat.length ? { kind: f.cat } : {}), ...(f.pt ? { movement: f.pt } : {}), ...(f.ba ? { beam: f.ba } : {}),
    modes: f.modes.map((m) => {
      const ranges = modeRanges(f, m);
      return { name: m.n || m.s, ...(m.type ? { type: m.type } : {}), ...layoutIn(m.layout, m.c),
        channels: m.c.map((name, i) => ({ name, ...(ranges[i] ? { ranges: ranges[i] } : {}), ...(m.d && m.d[i] !== undefined ? { rest: m.d[i] } : {}) })) };
    }),
  };
}
export const profileFileName = (f) => `${`${f.m} ${f.n}`.replace(/[^\p{L}\p{N} ._()-]+/gu, '-').replace(/^[. ]+/, '').slice(0, 80).trim()} light profile.json`;

const list = (v, max, what) => { if (!Array.isArray(v)) return []; if (v.length > max) throw new Error(`it has too many ${what}`); return v; };
const words = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max) : '');
const number = (v, lo, hi) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : null);
const MAX_RANGES = 4000; // in one mode: far more than any light has, and few enough to show at once
const dmx = (v) => { const n = number(v, 0, 255); return n === null ? null : Math.round(n); };
const edge = (v) => { const n = number(v, 0, 65535); return n === null ? null : Math.round(n); }; // 16-bit channels have ranges past 255

// The light in a profile file, in the library's shape and with `key` as its key. null when the file is
// something else, such as another program's fixture file. Throws when it's a profile StageQ can't use.
export function readProfileFile(text, key) {
  let j;
  try { j = JSON.parse(text); } catch { return null; }
  if (!j || typeof j !== 'object' || j.format !== PROFILE_FORMAT) return null;
  if (j.version !== 1) throw new Error('it was made by a newer StageQ. Update StageQ and try again');
  const model = words(j.model, 60), rt = [];
  if (!model) throw new Error('it has no model name');
  const modes = list(j.modes, 100, 'modes').map((x) => {
    const channels = list(x?.channels, 512, 'channels'), d = {}, r = {};
    let count = 0;
    if (!channels.length) throw new Error('one of its modes has no channels');
    const c = channels.map((ch, i) => {
      const rest = dmx(ch?.rest), ranges = list(ch?.ranges, 256, 'value ranges').flatMap((y) => {
        const a = edge(y?.[0]), b = edge(y?.[1]);
        return a === null || b === null ? [] : [[Math.min(a, b), Math.max(a, b), words(y[2], 120) || `${a}–${b}`]];
      }).sort((p, q) => p[0] - q[0]);
      if ((count += ranges.length) > MAX_RANGES) throw new Error('it has too many value ranges');
      if (rest !== null) d[i] = rest;
      if (ranges.length) r[i] = rt.push(ranges) - 1;
      return words(ch?.name, 120) || `Ch ${i + 1}`;
    });
    return { n: words(x.name, 60) || `${c.length}-channel`, s: '', c, ...(typeof x.type === 'string' && Object.hasOwn(TYPES, x.type) ? { type: x.type } : {}), ...layoutIn(x.layout, c),
      ...(Object.keys(d).length ? { d } : {}), ...(Object.keys(r).length ? { r } : {}) };
  });
  if (!modes.length) throw new Error('it has no channel modes');
  const pt = list(j.movement, 2, 'movement values').map((v) => number(v, 1, 3600)), ba = number(j.beam, 0.1, 180);
  return { m: words(j.brand, 60) || 'Generic', n: model, k: key, cat: list(j.kind, 20, 'kinds').map((v) => words(v, 40)).filter(Boolean),
    ...(pt.length === 2 && !pt.includes(null) ? { pt } : {}), ...(ba !== null ? { ba } : {}), modes, ...(rt.length ? { rt } : {}) };
}
