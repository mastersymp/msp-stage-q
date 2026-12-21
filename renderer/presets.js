// Ready-made chases and effects. Effects work on any rig straight away; chases need
// scenes, so a chase preset makes the scenes it steps through from the patched fixtures
// (reusing them if they already exist).
import { fixtureChannels } from './engine.js';
import { newChase, newEffect } from './fx.js';

// Presets follow how Live stacks (see app.js applyLiveLayers): a COLOUR preset only sets colour,
// so it runs over whatever dimmer level is under it; an INTENSITY preset only sets dimmers, so it
// runs over whatever colour is under it. (Fixtures with no dimmer channel can only show
// intensity through their colour channels, so for them an intensity step uses white.)
export const EFFECT_PRESETS = [
  // colour
  { key: 'rainbow', group: 'Colour', name: 'Rainbow wash', type: 'rainbow', beats: 8, spread: 1 },
  { key: 'rainbow-all', group: 'Colour', name: 'Rainbow, all together', type: 'rainbow', beats: 16, spread: 0 },
  { key: 'rainbow-fast', group: 'Colour', name: 'Rainbow, fast', type: 'rainbow', beats: 2, spread: 1 },
  { key: 'police', group: 'Colour', name: 'Red / blue alternate', type: 'colorfade', beats: 1, spread: 0.5, colors: ['#ff0000', '#0000ff'] },
  { key: 'fire', group: 'Colour', name: 'Fire flicker', type: 'colorfade', beats: 0.5, spread: 0.7, colors: ['#ff2000', '#ff6a00', '#ffa000', '#ff3800'] },
  { key: 'ocean', group: 'Colour', name: 'Ocean', type: 'colorfade', beats: 16, spread: 0.6, colors: ['#0030ff', '#00a0ff', '#00ffc0', '#0060ff'] },
  { key: 'sunset', group: 'Colour', name: 'Sunset', type: 'colorfade', beats: 16, spread: 0.4, colors: ['#ff3000', '#ff0060', '#a000ff', '#ff8000'] },
  { key: 'warmcool', group: 'Colour', name: 'Warm / cool drift', type: 'colorfade', beats: 32, spread: 0.5, colors: ['#ffb060', '#a0c8ff'] },
  { key: 'ice', group: 'Colour', name: 'Ice', type: 'colorfade', beats: 12, spread: 0.5, colors: ['#a0f0ff', '#ffffff', '#4080ff'] },
  { key: 'forest', group: 'Colour', name: 'Forest', type: 'colorfade', beats: 16, spread: 0.6, colors: ['#00ff40', '#60ff00', '#00a060'] },
  { key: 'haze', group: 'Colour', name: 'Purple haze', type: 'colorfade', beats: 12, spread: 0.5, colors: ['#8000ff', '#ff00c0', '#4000ff'] },
  { key: 'pastel', group: 'Colour', name: 'Pastel drift', type: 'colorfade', beats: 24, spread: 0.6, colors: ['#ff9ec8', '#9ed0ff', '#c8ff9e', '#ffe09e'] },
  { key: 'christmas', group: 'Colour', name: 'Red / green', type: 'colorfade', beats: 2, spread: 0.5, colors: ['#ff0000', '#00ff00'] },
  // intensity (works over any colour)
  { key: 'breathe', group: 'Intensity', name: 'Breathe (slow pulse)', type: 'pulse', beats: 4, depth: 0.7, spread: 0 },
  { key: 'heartbeat', group: 'Intensity', name: 'Heartbeat', type: 'pulse', beats: 1, depth: 0.9, spread: 0 },
  { key: 'wave', group: 'Intensity', name: 'Intensity wave', type: 'pulse', beats: 2, depth: 0.9, spread: 1 },
  { key: 'shimmer', group: 'Intensity', name: 'Shimmer', type: 'pulse', beats: 0.5, depth: 0.4, spread: 1 },
  { key: 'strobe-fast', group: 'Intensity', name: 'Fast strobe', type: 'strobe', beats: 0.25, duty: 0.2, depth: 1 },
  { key: 'strobe-beat', group: 'Intensity', name: 'Strobe on the beat', type: 'strobe', beats: 1, duty: 0.15, depth: 1 },
  { key: 'strobe-half', group: 'Intensity', name: 'Strobe every 2 beats', type: 'strobe', beats: 2, duty: 0.1, depth: 1 },
  { key: 'sweep', group: 'Intensity', name: 'Sweep across', type: 'sweep', beats: 2, depth: 1 },
  { key: 'sweep-fast', group: 'Intensity', name: 'Fast sweep', type: 'sweep', beats: 0.5, depth: 1 },
];

// steps: [[name, hex, which]] colour steps (which = 'odd' | 'even' | undefined = all),
// 'each' = one fixture at a time, 'build' = fixtures add up one by one, 'inout' = outside in.
export const CHASE_PRESETS = [
  // colour only (the dimmer is left to whatever is under the chase)
  { key: 'rgb', group: 'Colour', kind: 'colour', name: 'Red, green, blue', beatsPerStep: 1, fade: 0, steps: [['Red', '#ff0000'], ['Green', '#00ff00'], ['Blue', '#0000ff']] },
  { key: 'rainbow6', group: 'Colour', kind: 'colour', name: 'Rainbow (6 colours)', beatsPerStep: 1, fade: 0.5, steps: [['Red', '#ff0000'], ['Yellow', '#ffff00'], ['Green', '#00ff00'], ['Cyan', '#00ffff'], ['Blue', '#0000ff'], ['Magenta', '#ff00ff']] },
  { key: 'warm', group: 'Colour', kind: 'colour', name: 'Warm colours', beatsPerStep: 2, fade: 0.8, steps: [['Red', '#ff0000'], ['Amber', '#ff8000'], ['Magenta', '#ff00ff']] },
  { key: 'cool', group: 'Colour', kind: 'colour', name: 'Cool colours', beatsPerStep: 2, fade: 0.8, steps: [['Blue', '#0000ff'], ['Cyan', '#00ffff'], ['Purple', '#8000ff']] },
  { key: 'redwhite', group: 'Colour', kind: 'colour', name: 'Red / white', beatsPerStep: 1, fade: 0, steps: [['Red', '#ff0000'], ['White', '#ffffff']] },
  { key: 'redgreen', group: 'Colour', kind: 'colour', name: 'Red / green', beatsPerStep: 1, fade: 0.3, steps: [['Red', '#ff0000'], ['Green', '#00ff00']] },
  { key: 'swap', group: 'Colour', kind: 'colour', name: 'Odd / even colour swap (red, blue)', beatsPerStep: 1, fade: 0, steps: [['Odd red, even blue', [['odd', '#ff0000'], ['even', '#0000ff']]], ['Odd blue, even red', [['odd', '#0000ff'], ['even', '#ff0000']]]] },
  { key: 'pastels', group: 'Colour', kind: 'colour', name: 'Pastels, slow', beatsPerStep: 4, fade: 1, steps: [['Pink', '#ff9ec8'], ['Sky', '#9ed0ff'], ['Mint', '#c8ff9e'], ['Peach', '#ffd09e']] },
  // intensity only (the colour is left to whatever is under the chase)
  { key: 'oddeven', group: 'Intensity', kind: 'intensity', name: 'Odd / even', beatsPerStep: 1, fade: 0, steps: [['Odd fixtures', null, 'odd'], ['Even fixtures', null, 'even']] },
  { key: 'step', group: 'Intensity', kind: 'intensity', name: 'One at a time, left to right', beatsPerStep: 0.5, fade: 0, steps: 'each' },
  { key: 'bounce', group: 'Intensity', kind: 'intensity', name: 'Knight rider (bounce)', beatsPerStep: 0.5, fade: 0.3, mode: 'bounce', steps: 'each' },
  { key: 'random', group: 'Intensity', kind: 'intensity', name: 'Random fixture', beatsPerStep: 0.5, fade: 0, mode: 'random', steps: 'each' },
  { key: 'build', group: 'Intensity', kind: 'intensity', name: 'Build up, left to right', beatsPerStep: 0.5, fade: 0, steps: 'build' },
  { key: 'inout', group: 'Intensity', kind: 'intensity', name: 'Outside in', beatsPerStep: 0.5, fade: 0.2, mode: 'bounce', steps: 'inout' },
  { key: 'allblink', group: 'Intensity', kind: 'intensity', name: 'All on / off', beatsPerStep: 1, fade: 0, steps: [['All on', null], ['All off', null, 'none']] },
];

const rgbOf = (hex) => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

// Channel values for one fixture showing a colour (or plain "on" for a fixture with no colour).
export function fixtureValues(fx, hex) {
  const v = {};
  const chs = fixtureChannels(fx);
  const [r, g, b] = hex ? rgbOf(hex) : [255, 255, 255];
  const hasRgb = chs.some((n) => /^red$/i.test(n));
  chs.forEach((n, i) => {
    if (/^(dimmer|intensity|master)$/i.test(n)) v[i] = 255;
    else if (/^red$/i.test(n)) v[i] = r;
    else if (/^green$/i.test(n)) v[i] = g;
    else if (/^blue$/i.test(n)) v[i] = b;
    else if (/^(white|warm ?white|cool ?white|amber|uv|lime)$/i.test(n)) v[i] = hex ? 0 : 255;
    else if (!hasRgb && chs.length === 1) v[i] = 255; // a plain dimmer
  });
  return v;
}

// Only the colour channels of a fixture showing a colour (no dimmer). A fixture with no colour
// channels gets nothing, so a colour chase leaves it alone.
export function colourValues(fx, hex) {
  const v = {};
  const chs = fixtureChannels(fx);
  const [r, g, b] = rgbOf(hex);
  const hasW = chs.some((n) => /^white$/i.test(n));
  const white = r === 255 && g === 255 && b === 255 && hasW;
  chs.forEach((n, i) => {
    if (/^red$/i.test(n)) v[i] = white ? 0 : r;
    else if (/^green$/i.test(n)) v[i] = white ? 0 : g;
    else if (/^blue$/i.test(n)) v[i] = white ? 0 : b;
    else if (/^white$/i.test(n)) v[i] = white ? 255 : 0;
    else if (/^(warm ?white|cool ?white|amber|uv|lime)$/i.test(n)) v[i] = 0;
  });
  return v;
}

// Only the intensity of a fixture: its dimmer at `level`, or (no dimmer channel) white at `level`.
export function intensityValues(fx, level = 255) {
  const v = {};
  const chs = fixtureChannels(fx);
  const dims = chs.map((n, i) => (/^(dimmer|intensity|master)$/i.test(n) ? i : -1)).filter((i) => i >= 0);
  if (dims.length) { for (const i of dims) v[i] = level; return v; }
  chs.forEach((n, i) => { if (/^(red|green|blue|white)$/i.test(n)) v[i] = level; });
  if (!Object.keys(v).length && chs.length === 1) v[0] = level; // a plain one-channel dimmer
  return v;
}

const lit = (fixtures) => fixtures.filter((f) => Object.keys(intensityValues(f)).length);
const coloured = (fixtures) => fixtures.filter((f) => fixtureChannels(f).some((n) => /^red$/i.test(n)));
const leftToRight = (fixtures) => [...fixtures].sort((a, b) => (a.stage?.x ?? 0) - (b.stage?.x ?? 0));

// Build a preset chase. Returns { chase, scenes } where scenes are only the new ones to add.
// Making a preset again updates its scenes ("Preset · …") to the current rig and rules.
export function buildChasePreset(key, { fixtures, scenes, uid, bpm = 120, colors = [] }) {
  const p = CHASE_PRESETS.find((x) => x.key === key);
  if (!p) return null;
  const colour = p.kind === 'colour';
  const rig = leftToRight(colour ? coloured(fixtures) : lit(fixtures));
  const made = [];
  const sceneFor = (name, values, color) => {
    const full = `Preset · ${name}`;
    const have = scenes.find((s) => s.name === full) || made.find((s) => s.name === full);
    if (have) { have.values = values; return have.id; }
    const sc = { id: uid('sc'), name: full, color: color || colors[made.length % Math.max(1, colors.length)] || '#888888', values };
    made.push(sc);
    return sc.id;
  };
  // a step sets only the fixtures that are on; the chase turns the rest off (it owns every channel its steps use)
  const only = (list) => Object.fromEntries(list.map((f) => [f.id, intensityValues(f, 255)]));
  let steps;
  if (p.steps === 'each') {
    steps = rig.map((f) => sceneFor(`${f.name} only`, only([f])));
  } else if (p.steps === 'build') {
    steps = rig.map((f, i) => sceneFor(`Build ${i + 1} of ${rig.length}`, only(rig.slice(0, i + 1))));
  } else if (p.steps === 'inout') {
    const n = Math.ceil(rig.length / 2);
    steps = Array.from({ length: n }, (_, i) => sceneFor(`Outside in ${i + 1} of ${n}`, only([rig[i], rig[rig.length - 1 - i]])));
  } else {
    steps = p.steps.map(([name, spec, which]) => {
      const values = {};
      if (Array.isArray(spec)) {
        // per odd / even colours
        rig.forEach((f, i) => { const m = spec.find(([w]) => (w === 'odd') === (i % 2 === 0)); if (m) values[f.id] = colourValues(f, m[1]); });
        return sceneFor(name, values, spec[0][1]);
      }
      rig.forEach((f, i) => {
        const inStep = which === 'none' ? false : !which || (which === 'odd') === (i % 2 === 0);
        values[f.id] = colour ? (inStep ? colourValues(f, spec) : null) : inStep ? intensityValues(f, 255) : which === 'none' ? intensityValues(f, 0) : null;
        if (!values[f.id]) delete values[f.id];
      });
      return sceneFor(name, values, spec || (which === 'none' ? '#333333' : null));
    });
  }
  const chase = { ...newChase(uid('ch'), p.name), steps, bpm, beatsPerStep: p.beatsPerStep, fade: p.fade, mode: p.mode || 'loop' };
  if (colour) chase.dimmerUp = true;
  return { chase, scenes: made };
}

export function buildEffectPreset(key, { uid, bpm = 120 }) {
  const p = EFFECT_PRESETS.find((x) => x.key === key);
  if (!p) return null;
  const { key: _k, name, group: _g, ...rest } = p;
  return { ...newEffect(uid('ef'), name, p.type), ...rest, bpm, colors: rest.colors ? [...rest.colors] : ['#ff0000', '#0000ff'] };
}
