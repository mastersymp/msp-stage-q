// Ready-made looks, chases and effects. Effects work on any rig straight away; looks and
// chases are made for the lights that are patched when you add them.
import { newEffect } from './fx.js';
import { canChase, leftToRight, lightsFor, newLightChase, splitByDefault } from './chase-lights.js';
import { colourNames, fixtureChannels } from './engine.js';
import { colourChannels, fromHex, setColour } from './colorwheel.js';

// Presets follow how Live stacks (see app.js applyLiveLayers): a COLOUR preset only sets colour,
// so it runs over whatever dimmer level is under it; a BRIGHTNESS preset only sets dimmers, so it
// runs over whatever colour is under it.
export const EFFECT_PRESETS = [
  // colour
  { key: 'rainbow', group: 'Colour only', name: 'Rainbow wash', type: 'rainbow', beats: 8, spread: 1 },
  { key: 'rainbow-all', group: 'Colour only', name: 'Rainbow, all together', type: 'rainbow', beats: 16, spread: 0 },
  { key: 'rainbow-fast', group: 'Colour only', name: 'Rainbow, fast', type: 'rainbow', beats: 2, spread: 1 },
  { key: 'police', group: 'Colour only', name: 'Red / blue alternate', type: 'colorfade', beats: 1, spread: 0.5, colors: ['#ff0000', '#0000ff'] },
  { key: 'fire', group: 'Colour only', name: 'Fire flicker', type: 'colorfade', beats: 0.5, spread: 0.7, colors: ['#ff2000', '#ff6a00', '#ffa000', '#ff3800'] },
  { key: 'ocean', group: 'Colour only', name: 'Ocean', type: 'colorfade', beats: 16, spread: 0.6, colors: ['#0030ff', '#00a0ff', '#00ffc0', '#0060ff'] },
  { key: 'sunset', group: 'Colour only', name: 'Sunset', type: 'colorfade', beats: 16, spread: 0.4, colors: ['#ff3000', '#ff0060', '#a000ff', '#ff8000'] },
  { key: 'warmcool', group: 'Colour only', name: 'Warm / cool drift', type: 'colorfade', beats: 32, spread: 0.5, colors: ['#ffb060', '#a0c8ff'] },
  { key: 'ice', group: 'Colour only', name: 'Ice', type: 'colorfade', beats: 12, spread: 0.5, colors: ['#a0f0ff', '#ffffff', '#4080ff'] },
  { key: 'forest', group: 'Colour only', name: 'Forest', type: 'colorfade', beats: 16, spread: 0.6, colors: ['#00ff40', '#60ff00', '#00a060'] },
  { key: 'haze', group: 'Colour only', name: 'Purple haze', type: 'colorfade', beats: 12, spread: 0.5, colors: ['#8000ff', '#ff00c0', '#4000ff'] },
  { key: 'pastel', group: 'Colour only', name: 'Pastel drift', type: 'colorfade', beats: 24, spread: 0.6, colors: ['#ff9ec8', '#9ed0ff', '#c8ff9e', '#ffe09e'] },
  { key: 'christmas', group: 'Colour only', name: 'Red / green', type: 'colorfade', beats: 2, spread: 0.5, colors: ['#ff0000', '#00ff00'] },
  { key: 'redgold', group: 'Colour only', name: 'Red / gold', type: 'colorfade', beats: 8, spread: 0.5, colors: ['#ff0000', '#ffa000'] },
  { key: 'neon', group: 'Colour only', name: 'Neon (magenta / cyan)', type: 'colorfade', beats: 2, spread: 0.5, colors: ['#ff00c8', '#00e5ff'] },
  { key: 'aurora', group: 'Colour only', name: 'Northern lights', type: 'colorfade', beats: 24, spread: 0.8, colors: ['#00ff80', '#00c0a0', '#4040ff', '#a000ff'] },
  { key: 'lava', group: 'Colour only', name: 'Lava, slow', type: 'colorfade', beats: 16, spread: 0.7, colors: ['#ff0000', '#ff4000', '#a00000', '#ff2000'] },
  { key: 'dawn', group: 'Colour only', name: 'Dawn, all together', type: 'colorfade', beats: 32, spread: 0, colors: ['#2030a0', '#ff5080', '#ffa040', '#ffe0a0'] },
  { key: 'candy', group: 'Colour only', name: 'Candy (pink / white)', type: 'colorfade', beats: 4, spread: 0.5, colors: ['#ff40a0', '#ffffff'] },
  { key: 'deepblue', group: 'Colour only', name: 'Deep blue drift', type: 'colorfade', beats: 24, spread: 0.6, colors: ['#0000ff', '#2000c0', '#0040ff'] },
  // brightness (works over any colour)
  { key: 'breathe', group: 'Brightness only', name: 'Breathe (slow pulse)', type: 'pulse', beats: 4, depth: 0.7, spread: 0 },
  { key: 'heartbeat', group: 'Brightness only', name: 'Heartbeat', type: 'pulse', beats: 1, depth: 0.9, spread: 0 },
  { key: 'wave', group: 'Brightness only', name: 'Intensity wave', type: 'pulse', beats: 2, depth: 0.9, spread: 1 },
  { key: 'shimmer', group: 'Brightness only', name: 'Shimmer', type: 'pulse', beats: 0.5, depth: 0.4, spread: 1 },
  { key: 'strobe-fast', group: 'Brightness only', name: 'Fast strobe', type: 'strobe', beats: 0.25, duty: 0.2, depth: 1 },
  { key: 'strobe-beat', group: 'Brightness only', name: 'Strobe on the beat', type: 'strobe', beats: 1, duty: 0.15, depth: 1 },
  { key: 'strobe-half', group: 'Brightness only', name: 'Strobe every 2 beats', type: 'strobe', beats: 2, duty: 0.1, depth: 1 },
  { key: 'sweep', group: 'Brightness only', name: 'Sweep across', type: 'sweep', beats: 2, depth: 1 },
  { key: 'sweep-fast', group: 'Brightness only', name: 'Fast sweep', type: 'sweep', beats: 0.5, depth: 1 },
  { key: 'sweep-slow', group: 'Brightness only', name: 'Slow sweep, gentle', type: 'sweep', beats: 8, depth: 0.6 },
  { key: 'twinkle', group: 'Brightness only', name: 'Twinkle', type: 'twinkle', beats: 1, duty: 0.4, depth: 0.9, spread: 1 },
  { key: 'sparkle', group: 'Brightness only', name: 'Fast sparkle', type: 'twinkle', beats: 0.25, duty: 0.25, depth: 1, spread: 1 },
  { key: 'candle', group: 'Brightness only', name: 'Candle flicker', type: 'twinkle', beats: 0.5, duty: 0.6, depth: 0.35, spread: 1 },
  { key: 'ramp', group: 'Brightness only', name: 'Rise and drop (4 beats)', type: 'ramp', beats: 4, depth: 1, spread: 0 },
  { key: 'pump', group: 'Brightness only', name: 'Pump on the beat', type: 'ramp', beats: 1, depth: 0.7, spread: 0 },
  { key: 'ramp-run', group: 'Brightness only', name: 'Rising, one after another', type: 'ramp', beats: 2, depth: 1, spread: 1 },
  { key: 'breathe-deep', group: 'Brightness only', name: 'Deep breath (16 beats)', type: 'pulse', beats: 16, depth: 0.85, spread: 0 },
];

// change and pattern: see chase-lights.js.
const C = 'Colour only', B = 'Brightness only', BC = 'Brightness + colour', M = 'Moving heads';
export const CHASE_PRESETS = [
  { key: 'runwhite', group: BC, change: 'both', name: 'White runner', pattern: 'each', colors: ['#ffffff'], beatsPerStep: 0.5, fade: 0 },
  { key: 'runrainbow', group: BC, change: 'both', name: 'Rainbow runner', pattern: 'each', colors: ['#ff0000', '#ff8000', '#ffff00', '#00ff00', '#00a0ff', '#8000ff'], beatsPerStep: 0.5, fade: 0.2 },
  { key: 'comet', group: BC, change: 'both', name: 'Blue comet (bounce)', pattern: 'each', colors: ['#0060ff'], beatsPerStep: 0.5, fade: 1, mode: 'bounce' },
  { key: 'policeflash', group: BC, change: 'both', name: 'Red / blue flash', pattern: 'halves', colors: ['#ff0000', '#0000ff'], beatsPerStep: 0.5, fade: 0 },
  { key: 'neonsplit', group: BC, change: 'both', name: 'Neon odd / even', pattern: 'oddeven', colors: ['#ff00c8', '#00e5ff'], beatsPerStep: 1, fade: 0 },
  { key: 'curtain', group: BC, change: 'both', name: 'Gold curtain (outside in)', pattern: 'inout', colors: ['#ffa000'], beatsPerStep: 1, fade: 0.5, mode: 'bounce' },
  { key: 'burst', group: BC, change: 'both', name: 'Burst from the middle', pattern: 'outin', colors: ['#ff4000', '#ffa000', '#ffff00'], beatsPerStep: 0.5, fade: 0.2 },
  { key: 'colourhits', group: BC, change: 'both', name: 'Colour hits (on / off)', pattern: 'blink', colors: ['#ff0000', '#0000ff', '#00ff00', '#ff00ff'], beatsPerStep: 0.5, fade: 0 },
  { key: 'confetti', group: BC, change: 'both', name: 'Confetti (random)', pattern: 'each', colors: ['#ff0000', '#ffff00', '#00ff00', '#00ffff', '#ff00ff'], beatsPerStep: 0.25, fade: 0, mode: 'random' },
  // colour only (the dimmer is left to whatever is under the chase)
  { key: 'rgb', group: C, change: 'colour', name: 'Red, green, blue', pattern: 'together', colors: ['#ff0000', '#00ff00', '#0000ff'], beatsPerStep: 1, fade: 0 },
  { key: 'rainbow6', group: C, change: 'colour', name: 'Rainbow (6 colours)', pattern: 'together', colors: ['#ff0000', '#ffff00', '#00ff00', '#00ffff', '#0000ff', '#ff00ff'], beatsPerStep: 1, fade: 0.5 },
  { key: 'rainbowmove', group: C, change: 'colour', name: 'Rainbow moving along', pattern: 'move', colors: ['#ff0000', '#ffff00', '#00ff00', '#00ffff', '#0000ff', '#ff00ff'], beatsPerStep: 1, fade: 0.5 },
  { key: 'warm', group: C, change: 'colour', name: 'Warm colours', pattern: 'together', colors: ['#ff0000', '#ff8000', '#ff00ff'], beatsPerStep: 2, fade: 0.8 },
  { key: 'warmmove', group: C, change: 'colour', name: 'Warm colours moving along', pattern: 'move', colors: ['#ff0000', '#ff5000', '#ffa000'], beatsPerStep: 1, fade: 0.6 },
  { key: 'cool', group: C, change: 'colour', name: 'Cool colours', pattern: 'together', colors: ['#0000ff', '#00ffff', '#8000ff'], beatsPerStep: 2, fade: 0.8 },
  { key: 'coolmove', group: C, change: 'colour', name: 'Cool colours moving along', pattern: 'move', colors: ['#0000ff', '#00a0ff', '#8000ff'], beatsPerStep: 1, fade: 0.6 },
  { key: 'redwhite', group: C, change: 'colour', name: 'Red / white', pattern: 'together', colors: ['#ff0000', '#ffffff'], beatsPerStep: 1, fade: 0 },
  { key: 'redgreen', group: C, change: 'colour', name: 'Red / green', pattern: 'together', colors: ['#ff0000', '#00ff00'], beatsPerStep: 1, fade: 0.3 },
  { key: 'xmas', group: C, change: 'colour', name: 'Red, green, gold moving along', pattern: 'move', colors: ['#ff0000', '#00ff00', '#ffa000'], beatsPerStep: 1, fade: 0.2 },
  { key: 'swap', group: C, change: 'colour', name: 'Odd / even colour swap (red, blue)', pattern: 'move', colors: ['#ff0000', '#0000ff'], beatsPerStep: 1, fade: 0 },
  { key: 'pinkblue', group: C, change: 'colour', name: 'Odd / even colour swap (pink, cyan)', pattern: 'move', colors: ['#ff0080', '#00ffff'], beatsPerStep: 2, fade: 0.3 },
  { key: 'accent', group: C, change: 'colour', name: 'White accent runs across', pattern: 'each', colors: ['#ffffff'], beatsPerStep: 0.5, fade: 0.2 },
  { key: 'pastels', group: C, change: 'colour', name: 'Pastels, slow', pattern: 'together', colors: ['#ff9ec8', '#9ed0ff', '#c8ff9e', '#ffd09e'], beatsPerStep: 4, fade: 1 },
  // brightness only (the colour is left to whatever is under the chase)
  { key: 'oddeven', group: B, change: 'brightness', name: 'Odd / even', pattern: 'oddeven', beatsPerStep: 1, fade: 0 },
  { key: 'step', group: B, change: 'brightness', name: 'One at a time, left to right', pattern: 'each', beatsPerStep: 0.5, fade: 0 },
  { key: 'stepback', group: B, change: 'brightness', name: 'One at a time, right to left', pattern: 'back', beatsPerStep: 0.5, fade: 0 },
  { key: 'bounce', group: B, change: 'brightness', name: 'Knight rider (bounce)', pattern: 'each', beatsPerStep: 0.5, fade: 0.3, mode: 'bounce' },
  { key: 'random', group: B, change: 'brightness', name: 'Random fixture', pattern: 'each', beatsPerStep: 0.5, fade: 0, mode: 'random' },
  { key: 'pairs', group: B, change: 'brightness', name: 'Two at a time', pattern: 'pairs', beatsPerStep: 1, fade: 0.1 },
  { key: 'thirds', group: B, change: 'brightness', name: 'Every third light', pattern: 'trio', beatsPerStep: 0.5, fade: 0 },
  { key: 'halves', group: B, change: 'brightness', name: 'Left half / right half', pattern: 'halves', beatsPerStep: 1, fade: 0 },
  { key: 'gap', group: B, change: 'brightness', name: 'Dark gap runs across', pattern: 'gap', beatsPerStep: 0.5, fade: 0.2 },
  { key: 'build', group: B, change: 'brightness', name: 'Build up, left to right', pattern: 'build', beatsPerStep: 0.5, fade: 0 },
  { key: 'inout', group: B, change: 'brightness', name: 'Outside in', pattern: 'inout', beatsPerStep: 0.5, fade: 0.2, mode: 'bounce' },
  { key: 'outin', group: B, change: 'brightness', name: 'Middle out', pattern: 'outin', beatsPerStep: 0.5, fade: 0.2 },
  { key: 'softwave', group: B, change: 'brightness', name: 'Soft wave (never goes dark)', pattern: 'each', beatsPerStep: 1, fade: 1, lo: 0.3 },
  { key: 'allblink', group: B, change: 'brightness', name: 'All on / off', pattern: 'blink', beatsPerStep: 1, fade: 0 },
  // position only
  { key: 'pansway', group: M, change: 'channel', param: 'Pan', name: 'Sway side to side together', pattern: 'blink', beatsPerStep: 4, fade: 1, lo: 0.4, hi: 0.6 },
  { key: 'pancross', group: M, change: 'channel', param: 'Pan', name: 'Cross over (odd / even)', pattern: 'oddeven', beatsPerStep: 4, fade: 1, lo: 0.4, hi: 0.6 },
  { key: 'tiltwave', group: M, change: 'channel', param: 'Tilt', name: 'Tilt wave', pattern: 'each', beatsPerStep: 2, fade: 1, lo: 0.4, hi: 0.6 },
];

// Ready-made looks. colour(x, i) gives the colour of a light: x = 0 (left) to 1 (right), i = its number.
const mix = (list) => (x) => {
  const cols = list.map(fromHex), p = x * (cols.length - 1), j = Math.min(cols.length - 2, Math.floor(p));
  return cols[j].map((c, k) => c + (cols[j + 1][k] - c) * (p - j));
};
const all = (hex) => () => fromHex(hex);
const alternate = (...list) => (x, i) => fromHex(list[i % list.length]);
export const SCENE_PRESETS = [
  ...[['Red', '#ff0000'], ['Orange', '#ff5000'], ['Amber', '#ff9000'], ['Yellow', '#ffe000'], ['Green', '#00ff00'], ['Turquoise', '#00ffa0'], ['Cyan', '#00ffff'],
    ['Blue', '#0000ff'], ['Deep purple', '#6000ff'], ['Magenta', '#ff00ff'], ['Pink', '#ff4090'], ['White', '#ffffff']]
    .map(([name, hex]) => ({ key: `all-${name.toLowerCase().replace(/ /g, '-')}`, group: 'One colour', name, swatch: hex, colour: all(hex) })),
  { key: 'warmwhite', group: 'One colour', name: 'Warm white', swatch: '#ffc070', colour: all('#ffc070') },
  { key: 'red-blue', group: 'Two or three colours', name: 'Red / blue', swatch: '#ff0000', colour: alternate('#ff0000', '#0000ff') },
  { key: 'pink-cyan', group: 'Two or three colours', name: 'Neon pink / cyan', swatch: '#ff00c8', colour: alternate('#ff00c8', '#00e5ff') },
  { key: 'amber-blue', group: 'Two or three colours', name: 'Amber / blue', swatch: '#ff9000', colour: alternate('#ff9000', '#0030ff') },
  { key: 'purple-gold', group: 'Two or three colours', name: 'Purple / gold', swatch: '#8000ff', colour: alternate('#8000ff', '#ffa000') },
  { key: 'christmas', group: 'Two or three colours', name: 'Christmas (red, green, gold)', swatch: '#00ff00', colour: alternate('#ff0000', '#00ff00', '#ffa000') },
  { key: 'sunset', group: 'Blends across the stage', name: 'Sunset', swatch: '#ff5000', colour: mix(['#ff9000', '#ff2000', '#ff0070', '#7000ff']) },
  { key: 'ocean', group: 'Blends across the stage', name: 'Ocean', swatch: '#0080ff', colour: mix(['#0020ff', '#00a0ff', '#00ffc0']) },
  { key: 'rainbow', group: 'Blends across the stage', name: 'Rainbow', swatch: '#ffff00', colour: mix(['#ff0000', '#ffff00', '#00ff00', '#00ffff', '#0000ff', '#ff00ff']) },
  { key: 'fire', group: 'Blends across the stage', name: 'Fire', swatch: '#ff4000', colour: mix(['#ff0000', '#ffa000', '#ff0000']) },
  { key: 'aurora', group: 'Blends across the stage', name: 'Northern lights', swatch: '#00ff80', colour: mix(['#00ff60', '#00c0c0', '#8000ff']) },
  { key: 'candle', group: 'Moods', name: 'Candlelight (low, warm)', swatch: '#ff8020', level: 0.3, colour: all('#ff8020') },
  { key: 'moon', group: 'Moods', name: 'Moonlight (low, blue)', swatch: '#4060ff', level: 0.35, colour: all('#4060ff') },
  { key: 'speech', group: 'Moods', name: 'Speech (soft white)', swatch: '#ffe0b0', level: 0.75, colour: all('#ffe0b0') },
  { key: 'full', group: 'Moods', name: 'Everything on, white', swatch: '#ffffff', colour: all('#ffffff') },
  { key: 'middle', group: 'Moods', name: 'Middle bright, sides low', swatch: '#ffd090', colour: all('#ffd090'), level: (x) => 1 - 0.8 * Math.abs(x - 0.5) * 2 },
  { key: 'sides', group: 'Moods', name: 'Sides bright, middle low', swatch: '#5080ff', colour: all('#5080ff'), level: (x) => 0.2 + 0.8 * Math.abs(x - 0.5) * 2 },
];

// A ready-made look for the patched lights, or null when none of them can show it. The sections
// of a light bar each get their own colour.
export function buildScenePreset(key, { fixtures, uid }) {
  const p = SCENE_PRESETS.find((s) => s.key === key);
  if (!p) return null;
  // Every light a chase could light up, and the ones only the colour wheel can (see colourNames in engine.js).
  const sectionsOf = (f) => Math.max(1, colourChannels(fixtureChannels(f)).sections);
  const lights = leftToRight(fixtures.filter((f) => canChase(f, 'both') || colourChannels(fixtureChannels(f)).mode))
    .flatMap((f) => { const n = sectionsOf(f); return n > 1 ? Array.from({ length: n }, (_, sec) => ({ fx: f.id, sec })) : [{ fx: f.id }]; });
  const byId = new Map(fixtures.map((f) => [f.id, f]));
  const values = {}, brightest = {};
  lights.forEach((L, i) => {
    const fx = byId.get(L.fx), chs = fixtureChannels(fx);
    const v = (values[fx.id] = values[fx.id] || {});
    const x = lights.length > 1 ? i / (lights.length - 1) : 0.5;
    const level = typeof p.level === 'function' ? p.level(x) : p.level ?? 1;
    const dims = colourNames(chs).map((n, j) => (/^(dimmer|intensity|master)$/i.test(n) ? j : -1)).filter((j) => j >= 0);
    const own = L.sec === undefined && dims.length > 0; // a dimmer of its own sets the level, otherwise the colour does
    if (colourChannels(chs).mode) setColour(chs, v, p.colour(x, i).map((c) => (own ? c : c * level)), { only: L.sec === undefined ? null : new Set([L.sec]) });
    else if (!dims.length) v[0] = Math.round(255 * level); // a plain one-channel dimmer
    brightest[fx.id] = own ? level : 1;
    for (const j of dims) v[j] = Math.round(255 * brightest[fx.id]);
  });
  return lights.length ? { id: uid('sc'), name: p.name, color: p.swatch, values } : null;
}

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

// A preset chase for the patched lights, or null when none of them can do it.
export function buildChasePreset(key, { fixtures, uid, bpm = 120 }) {
  const p = CHASE_PRESETS.find((x) => x.key === key);
  if (!p) return null;
  const { key: _k, group: _g, name, ...rest } = p;
  const lights = lightsFor(fixtures, p.change, { split: splitByDefault(fixtures, p.change), param: p.param });
  return lights.length ? newLightChase(uid('ch'), name, { ...rest, lights, bpm }) : null;
}

export function buildEffectPreset(key, { uid, bpm = 120 }) {
  const p = EFFECT_PRESETS.find((x) => x.key === key);
  if (!p) return null;
  const { key: _k, name, group: _g, ...rest } = p;
  return { ...newEffect(uid('ef'), name, p.type), ...rest, bpm, colors: rest.colors ? [...rest.colors] : ['#ff0000', '#0000ff'] };
}
