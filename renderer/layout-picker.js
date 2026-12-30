// The beam layout controls: what kind, its settings, and a picture of the light's face with every
// section's number on it, to compare with the real light. Used wherever a light's layout is chosen.
// The controls carry data-bl; readLayout turns a change in one of them into a new layout.
import { KINDS, tidyLayout, geometry, squareCols, usualRings } from './beam-layout.js';

const TURNS = [[0, 'Not turned'], [90, 'A quarter turn right'], [180, 'Upside down'], [270, 'A quarter turn left']];

export function layoutControls(layout, n) {
  const L = tidyLayout(layout, n);
  const option = (v, name, on) => `<option value="${v}" ${on ? 'selected' : ''}>${name}</option>`;
  const tick = (key, text, title, on) => `<label title="${title}"><input type="checkbox" data-bl="${key}" ${on ? 'checked' : ''} /> ${text}</label>`;
  return `<div class="beam-layout"><div class="grid col">
    <label title="Where the ${n} sections sit on the light. It changes how the light is drawn, and what effects and chases can follow. Its DMX channels stay the same, but a chase that runs by rows, columns or rings gets new steps to match">Beam layout <select data-bl="kind">${option('', 'Straight row', !L)}${Object.entries(KINDS).map(([k, v]) => option(k, v.name, L?.kind === k)).join('')}</select></label>
    ${L ? `<span class="muted small">${KINDS[L.kind].desc}.</span>` : ''}
    ${L?.kind === 'grid' ? `<label>Sections in each row <input data-bl="cols" type="number" min="1" max="${n}" step="1" value="${L.cols}" class="num" /></label>
    ${tick('snake', 'Every second row runs back', 'For panels wired like a snake: the first row runs left to right, the next right to left', L.snake)}` : ''}
    ${L?.kind === 'rings' ? `<label title="How many sections are in each ring, from the middle out, such as 1, 6, 12">Sections in each ring <input data-bl="rings" type="text" value="${L.rings.join(', ')}" class="bl-rings" /></label>` : ''}
    ${L?.kind === 'rings' || L?.kind === 'zones' ? tick('outside', 'Section 1 is on the outside', 'For lights whose channels start with the outside ring', L.outside) : ''}
    ${L && L.kind !== 'single' && L.kind !== 'zones' ? `<label>Turned <select data-bl="turn">${TURNS.map(([v, name]) => option(v, name, (L.turn || 0) === v)).join('')}</select></label>
    ${tick('flip', 'Mirrored left to right', 'For a light whose sections run the other way', L.flip)}` : ''}
    </div>${L && L.kind !== 'single' ? facePicture(L, n) : ''}
  </div>`;
}

// The light's face with its section numbers, as the audience sees it with the light aimed at them.
export function facePicture(layout, n) {
  const g = geometry(layout, n), S = 200, r = (g.dot * S) / 2, at = (v, side) => ((v + side / 2) * S).toFixed(1);
  const W = g.w * S, H = g.h * S, seen = new Set();
  const dots = g.dots.map((p) => {
    const x = at(p.x, g.w), y = at(p.y, g.h), first = !seen.has(p.sec); seen.add(p.sec);
    const shape = g.round ? `<circle cx="${x}" cy="${y}" r="${(r * 0.88).toFixed(1)}"/>` : `<rect x="${(x - r * 0.88).toFixed(1)}" y="${(y - r * 0.88).toFixed(1)}" width="${(r * 1.76).toFixed(1)}" height="${(r * 1.76).toFixed(1)}" rx="2"/>`;
    return `${shape}${first && r > 4.5 ? `<text x="${x}" y="${y}" font-size="${Math.min(15, r * (p.sec > 98 ? 0.8 : 1)).toFixed(1)}">${p.sec + 1}</text>` : ''}`;
  }).join('');
  return `<svg class="bl-face" viewBox="-3 -3 ${(W + 6).toFixed(1)} ${(H + 6).toFixed(1)}" style="max-width:${Math.round(W + 6)}px" role="img" aria-label="The light's face with its section numbers">${dots}</svg>`;
}

// The layout after control `el` was changed; undefined for a straight row (no layout).
export function readLayout(layout, n, el) {
  const key = el.dataset.bl, L = tidyLayout(layout, n) || {};
  if (key === 'kind') {
    if (!el.value) return undefined;
    const { turn, flip, outside } = L;
    return tidyLayout({ kind: el.value, turn, flip, outside, cols: squareCols(n), rings: usualRings(n) }, n);
  }
  const v = el.type === 'checkbox' ? el.checked : key === 'rings' ? el.value.split(/[^0-9]+/).filter(Boolean).map(Number) : Number(el.value);
  return tidyLayout({ ...L, [key]: v }, n) || undefined;
}
