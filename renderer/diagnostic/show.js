// The diagnostic show: one short test per feature, grouped by what it needs. Each cue's notes say
// what to press and what should be seen and heard, so a tester only reports the numbers that fail.
// The lighting tests are made for whatever fixtures are passed in: a light that can't do a test
// stays dark in it, and a test (or a whole group) that no light can do is left out.
import { newEffect } from '../fx.js';
import { lightsFor, newLightChase, wholeOrSections } from '../chase-lights.js';
import { DURATION, SCALE } from './tones.js';
import { MAIN_RIG, STAGE } from './rig.js';
import { aimed, byPosition, can, extraOn, lit, rest, stageSize, strobeMode, strobing, testable } from './lights.js';

const WHITE = '#ffffff', RED = '#ff0000', GREEN = '#00ff00', BLUE = '#0000ff';
const BPM = 120; // one beat = half a second

// Collects cues, looks, chases and effects, and numbers the cues: 100 is a group's heading, 101 its first test.
export function showBuilder(fixtures) {
  const cues = [], scenes = [], chases = [], effects = [];
  let group = 0, n = 0, sub = 0, color = '';
  const used = (list, id) => list.some((x) => x.id === id);
  const push = (number, c) => { const cue = { id: `t${number}`, number, follow: 'none', color, ...c }; cues.push(cue); return cue; };
  const b = {
    cues, scenes, chases, effects,
    // ---- looks. each(fx) gives a light's channels; lights it returns nothing for are dark.
    look(id, name, swatch, each) {
      if (!used(scenes, id)) scenes.push({ id, name, color: swatch, values: Object.fromEntries(fixtures.map((f) => [f.id, each(f) || rest(f)])) });
      return id;
    },
    // A look that only sets some lights and leaves the rest alone.
    partLook(id, name, swatch, each) {
      scenes.push({ id, name, color: swatch, values: Object.fromEntries(fixtures.map((f) => [f.id, each(f)]).filter(([, v]) => v)) });
      return id;
    },
    chase(id, name, opts) { chases.push({ ...newLightChase(id, name, { bpm: BPM, ...opts }), color: (opts.colors || ['#c0c0c0'])[0] }); return `chase:${id}`; },
    effect(id, name, type, opts) { effects.push({ ...newEffect(id, name, type), bpm: BPM, ...opts }); return `fx:${id}`; },
    // ---- cues
    group(number, name, swatch, notes) { group = number; n = 0; sub = 0; color = swatch; return push(String(number), { name: name.toUpperCase(), type: 'light', sceneId: '__blackout', fade: 0.5, notes }); },
    next() { n += 1; sub = 0; return String(group + n); },
    // A test these lights can't do keeps its number, so a number means the same test for everyone.
    skip() { b.next(); },
    sub() { sub += 1; return `${group + n}.${sub}`; },
    audio(number, name, file, notes, extra = {}) {
      return push(number, { name, type: 'audio', file: `Audio/${file}`, duration: DURATION[file], volumeDb: 0, fadeIn: 0, startAt: 0, endAt: 0, notes, events: [], ...extra });
    },
    light(number, name, sceneId, fade, notes, extra = {}) { return push(number, { name, type: 'light', sceneId, fade, notes, ...extra }); },
    // A lighting cue with its own timeline that repeats until the next GO. steps: [[seconds, look or chase, extra]]
    run(number, name, length, steps, notes, extra = {}) {
      const [first, ...others] = steps;
      const start = String(first[1]).includes(':') ? null : first;
      return push(number, { name, type: 'light', sceneId: start ? start[1] : '__blackout', fade: start && start[2] ? start[2].fade || 0 : 0, length, loop: true, notes, events: b.events(number, length, start ? others : steps), ...extra });
    },
    events(number, length, steps) {
      return steps.map(([time, ref, extra = {}], i) => {
        const e = { id: `e${number}-${i + 1}`, time, fade: 0 };
        if (ref.startsWith('chase:') || ref.startsWith('fx:')) Object.assign(e, { kind: ref.startsWith('fx:') ? 'effect' : 'chase', refId: ref.slice(ref.indexOf(':') + 1), length: length - time });
        else e.sceneId = ref;
        return Object.assign(e, extra);
      });
    },
    control(number, name, type, target, fade, notes, extra = {}) { return push(number, { name, type, ...(target ? { target } : {}), fade, notes, ...extra }); },
  };
  return b;
}
const then = (postWait = 0) => ({ follow: 'continue', postWait });
const after = (postWait = 0) => ({ follow: 'follow', postWait });

// Beats per step so a chase crosses `n` lights in about four seconds.
const pace = (n) => [0.25, 0.5, 1, 2].reduce((best, x) => (Math.abs(Math.log((x * n) / 8)) < Math.abs(Math.log((best * n) / 8)) ? x : best), 0.25);

function sound(b) {
  b.group(100, 'Sound', '#3498db', 'Speakers or headphones needed, no lights. Read each note, THEN press GO, and let it finish. Write down the numbers that fail.');
  b.audio(b.next(), 'Left and right', 'Left Right Both.wav', 'HEAR: a low tone on the LEFT only, then a high tone on the RIGHT only, then both.');
  b.audio(b.next(), 'Mono file on both sides', 'Eight Notes.wav', 'HEAR: eight rising notes, equally loud left and right.');
  for (const [ext, name] of [['mp3', 'MP3'], ['m4a', 'M4A (AAC)'], ['flac', 'FLAC'], ['ogg', 'OGG']]) b.audio(b.next(), `${name} file`, `Four Notes.${ext}`, 'HEAR: four quick rising notes.');
  b.audio(b.next(), 'Volume', 'High Tone.wav', 'One GO runs both parts. HEAR: a high tone, then the same tone much quieter.', { endAt: 2, ...after() });
  b.audio(b.sub(), '↳ quieter', 'High Tone.wav', 'Runs by itself after the cue above.', { endAt: 2, volumeDb: -18 });
  b.audio(b.next(), 'Fade in and fade out', 'Low Tone.wav', 'HEAR: a low tone that swells up from nothing, then fades away smoothly.', { loop: true, loopTimes: 2, fadeIn: 3, fadeOut: 3 });
  b.audio(b.next(), 'Start and end points', 'Eight Notes.wav', 'HEAR: four rising notes that start partway up and stop before the top (not all eight).', { startAt: 2, endAt: 6 });
  b.audio(b.next(), 'Loop three times', 'Eight Notes.wav', 'HEAR: three rising notes, three times in a row, then it stops. SEE: the cue list counts ↻ 1/3, 2/3, 3/3.', { endAt: 3, loop: true, loopTimes: 3 });
  b.audio(b.next(), 'Loop with no gap', 'Low Tone.wav', 'HEAR: one steady tone for 6 seconds. Any click, gap or wobble is a fail.', { startAt: 1, endAt: 3, loop: true, loopTimes: 3 });
  b.audio(b.next(), 'End loop', 'Eight Notes.wav', 'Press GO. HEAR: three notes repeating. The next note says what to press.', { endAt: 3, loop: true, ...after() });
  b.audio(b.sub(), '↳ three beeps', 'Three Beeps.wav', 'Press L (not GO). HEAR: the notes finish the repeat they are on, then three beeps play by themselves.');
  b.audio(b.next(), 'Pre-wait', 'Three Beeps.wav', 'SEE: a 3-second countdown in the Status column. HEAR: three beeps when it ends.', { preWait: 3 });
  b.audio(b.next(), 'Two cues at once', 'Low Tone.wav', 'One GO runs both parts. HEAR: a low tone, and 2 seconds later a high tone joins it.', { ...then(2) });
  b.audio(b.sub(), '↳ high tone joins', 'High Tone.wav', 'Runs by itself 2 seconds into the cue above.');
  b.audio(b.next(), 'One cue after another', 'Low Tone.wav', 'One GO runs both parts. HEAR: a low tone, 2 seconds of silence, then three beeps.', { endAt: 2, ...after(2) });
  b.audio(b.sub(), '↳ three beeps', 'Three Beeps.wav', 'Runs by itself 2 seconds after the cue above ends.');

  let n = b.next();
  b.audio(n, 'Pause, resume and stop one cue', 'Eight Notes.wav', 'One GO runs it all. HEAR: the notes stop, carry on from the same place, then stop for good. The low tone underneath plays on and ends last.', then());
  const notes = `t${n}`;
  b.audio(b.sub(), '↳ low tone underneath', 'Low Tone.wav', 'Runs by itself.', { loop: true, volumeDb: -6, ...then(2.5) });
  b.control(b.sub(), '↳ pause the notes', 'pause', notes, 0.5, 'Runs by itself. The low tone keeps going.', then(2.5));
  b.control(b.sub(), '↳ resume the notes', 'resume', notes, 0.5, 'Runs by itself.', then(2.5));
  b.control(b.sub(), '↳ stop the notes', 'stop', notes, 1, 'Runs by itself. The low tone keeps going.', then(2.5));
  b.control(b.sub(), '↳ stop all audio', 'stop', null, 1, 'Runs by itself.');

  b.audio(b.next(), 'Pause, resume and stop everything', 'Eight Notes.wav', 'One GO runs it all. HEAR: notes over a low tone, both stop for 2 seconds, both carry on, then both fade out.', then());
  b.audio(b.sub(), '↳ low tone underneath', 'Low Tone.wav', 'Runs by itself.', { loop: true, volumeDb: -6, ...then(2.5) });
  b.control(b.sub(), '↳ pause all audio', 'pause', null, 0, 'Runs by itself.', then(2));
  b.control(b.sub(), '↳ resume all audio', 'resume', null, 0, 'Runs by itself.', then(2.5));
  b.control(b.sub(), '↳ stop all audio', 'stop', null, 1, 'Runs by itself.');

  b.audio(b.next(), 'Volume line (automation)', 'Low Tone.wav', 'HEAR: a steady tone that dips quiet and comes back, once every 4 seconds, twice. SEE: the line dip on the waveform.', { loop: true, loopTimes: 2, volAuto: [{ t: 0, db: 0 }, { t: 1, db: 0 }, { t: 1.6, db: -24 }, { t: 2.4, db: -24 }, { t: 3, db: 0 }] });
}

function brightness(b, fixtures) {
  const all = byPosition(fixtures.filter(can.brightness));
  if (!all.length) return;
  const on = (level = 1, some = null) => (f) => (can.brightness(f) && (!some || some(f)) ? lit(f, null, level) : null);
  const index = new Map(all.map((f, i) => [f.id, i]));
  const half = (side) => (f) => (index.get(f.id) < all.length / 2) === (side === 0);
  b.group(200, 'Brightness', '#f1c40f', 'Any light can do this. Watch the stage view, or real lights with the same addresses as on Patch. Most tests repeat until the next GO.');
  const dark = b.look('dark', 'All dark', '#222222', () => null);
  const full = b.look('full', 'All on, white', '#ffffff', on());
  const low = b.look('low', 'All on, 30%', '#777777', on(0.3));
  const left = b.look('half-l', 'Left half', '#dddddd', on(1, half(0))), right = b.look('half-r', 'Right half', '#bbbbbb', on(1, half(1)));

  b.light(b.next(), 'Everything on', full, 0, 'SEE: every light on, white, at once. On real lights, one that stays dark usually has the wrong address.');
  b.run(b.next(), 'One light at a time', all.length, all.map((f, i) => [i, b.look(`only-${f.id}`, `Only ${f.name}`, '#ffffff', on(1, (x) => x === f))]), 'SEE: one light at a time, left to right on the stage view, a second each. On real lights this shows which light has which address.');
  b.light(b.next(), 'Fade up, then down', '__blackout', 0, 'One GO runs it all. SEE: dark, then all lights fade up over 4 seconds and down over 4 seconds. No steps or flicker.', then(0.5));
  b.light(b.sub(), '↳ fade up', full, 4, 'Runs by itself.', after());
  b.light(b.sub(), '↳ fade to blackout', '__blackout', 4, 'Runs by itself.');
  b.run(b.next(), 'Brightness steps', 10, [1, 0.75, 0.5, 0.25, 0.1].map((l, i) => [i * 2, b.look(`step-${i}`, `All on, ${l * 100}%`, '#999999', on(l))]), 'SEE: five clear steps, each dimmer than the last, 2 seconds each: 100, 75, 50, 25, 10%.');

  const beats = (len, a, c) => Array.from({ length: len * 2 }, (_, i) => [[i * 0.5, a], [i * 0.5 + 0.15, c]]).flat();
  let n = b.next();
  b.audio(n, 'Lights on the beat', 'Beeps 120 BPM.wav', 'SEE and HEAR: all lights flash on every beep. A flash that is clearly early or late is a fail.', { events: b.events(n, 8, beats(8, full, dark)) });
  n = b.next();
  b.audio(n, 'Pausing a song holds its lights', 'Beeps 120 BPM.wav', 'One GO runs it all. SEE: the halves swap on each beep. The song pauses, all lights go to 30%, then the beeps and the swapping carry on.', { events: b.events(n, 8, Array.from({ length: 16 }, (_, i) => [i * 0.5, i % 2 ? right : left])), ...then(2.25) });
  const song = `t${n}`;
  b.control(b.sub(), '↳ pause the song', 'pause', song, 0, 'Runs by itself. The lights hold.', then(1.5));
  b.light(b.sub(), '↳ another look takes over', low, 0, 'Runs by itself. All lights at 30%.', then(2));
  b.control(b.sub(), '↳ resume the song', 'resume', song, 0, 'Runs by itself. The song takes its lights back.');
  n = b.next();
  b.run(n, 'Lighting cue with a length', 4, [[0, left], [1, right], [2, left], [3, right]], 'One GO runs both parts. SEE: left half and right half swap every second for 4 seconds, then all lights at 30% by themselves.', { loop: false, ...after() });
  b.light(b.sub(), '↳ all at 30%', low, 0, 'Runs by itself when the cue above ends.');

  // Chases. Two patterns to a cue, 8 seconds each.
  const lights = lightsFor(fixtures, 'both'), step = pace(lights.length);
  const mk = (id, name, opts) => b.chase(`br-${id}`, name, { change: 'both', colors: [WHITE], lights, beatsPerStep: step, ...opts });
  const two = (name, [a, c], notes, len = 16, base = dark) => b.run(b.next(), name, len, [[0, base], [0, a, { length: len / 2 }], [len / 2, c, { length: len / 2 }]], `${notes} ${len / 2} seconds each.`);
  two('Chase: there and back', [mk('each', 'Left to right', { pattern: 'each' }), mk('back', 'Right to left', { pattern: 'back' })], 'SEE: one light at a time runs left to right, then right to left.');
  two('Chase: pairs, every third', [mk('pairs', 'Two at a time', { pattern: 'pairs', beatsPerStep: 1 }), mk('trio', 'Every third', { pattern: 'trio', beatsPerStep: 1 })], 'SEE: two lights at a time move across, then every third light together.');
  two('Chase: odd / even, halves', [mk('odd', 'Odd / even', { pattern: 'oddeven', beatsPerStep: 1 }), mk('halves', 'Halves', { pattern: 'halves', beatsPerStep: 2 })], 'SEE: every other light swaps with the ones between, then the left half swaps with the right half.');
  two('Chase: build up, dark gap', [mk('build', 'Build up', { pattern: 'build' }), mk('gap', 'Dark gap', { pattern: 'gap' })], 'SEE: lights add up from the left until all are on, then all on with one dark light running across.');
  two('Chase: outside in, middle out', [mk('inout', 'Outside in', { pattern: 'inout', beatsPerStep: 1 }), mk('outin', 'Middle out', { pattern: 'outin', beatsPerStep: 1 })], 'SEE: lights run from both ends to the middle, then from the middle to both ends.');
  two('Chase: bounce, random', [mk('bounce', 'Bounce', { mode: 'bounce' }), mk('random', 'Random', { mode: 'random', beatsPerStep: 1 })], 'SEE: one light bounces from end to end, then single lights in no order.');
  two('Chase: soft steps', [mk('soft', 'Soft steps', { fade: 1, beatsPerStep: 1 }), mk('wave', 'Never fully dark', { fade: 1, beatsPerStep: 1, change: 'brightness', lo: 0.3 })], 'SEE: each light melts into the next, then the same with the other lights staying at a low glow.', 24, full);
  const quarter = mk('sp', 'Normal speed', { beatsPerStep: 1, pattern: 'oddeven' });
  b.run(b.next(), 'Chase: speed', 12, [[0, dark], [0, mk('sp-half', 'Half speed', { beatsPerStep: 1, pattern: 'oddeven', speed: 0.5 }), { length: 4 }], [4, quarter, { length: 4 }], [8, mk('sp-two', 'Double speed', { beatsPerStep: 1, pattern: 'oddeven', speed: 2 }), { length: 4 }]], 'SEE: odd and even lights swap slowly, then twice as fast, then twice as fast again. 4 seconds each.');
  const follow = mk('song', 'Follows the song tempo', { pattern: 'oddeven', beatsPerStep: 1, useTempo: true });
  n = b.next();
  b.audio(n, 'Chase follows the song tempo', 'Beeps 60 BPM.wav', 'One GO runs both parts. SEE and HEAR: odd and even lights swap on every beep, with slow beeps and then with fast ones.', { bpm: 60, beatStart: 0, events: b.events(n, 8, [[0, dark], [0, follow]]), ...after() });
  n = b.sub();
  b.audio(n, '↳ faster song', 'Beeps 150 BPM.wav', 'Runs by itself. The same chase, faster.', { bpm: 150, beatStart: 0, events: b.events(n, 6.4, [[0, dark], [0, follow]]) });
  b.chases.push({ id: 'looks', name: 'Through two looks', color: '#95a5a6', change: 'looks', steps: [left, right], bpm: BPM, beatsPerStep: 2, fade: 0, mode: 'loop', useTempo: false });
  b.run(b.next(), 'Chase made from looks', 8, [[0, dark], [0, 'chase:looks']], 'SEE: left half and right half swap every second (the way chases were made in older shows).');

  // Effects over white
  const fx = (id, name, type, opts, notes) => b.run(b.next(), `Effect: ${name}`, 8, [[0, full], [0, b.effect(`br-${id}`, name, type, opts)]], notes);
  fx('pulse', 'Pulse', 'pulse', { beats: 4, depth: 1, spread: 0 }, 'SEE: all lights breathe up and down together, every 2 seconds.');
  fx('sweep', 'Sweep', 'sweep', { beats: 4, depth: 1 }, 'SEE: a soft bright spot sweeps left to right, every 2 seconds.');
  fx('twinkle', 'Twinkle', 'twinkle', { beats: 1, duty: 0.4, depth: 1, spread: 1 }, 'SEE: lights sparkle and die away at random.');
  fx('ramp', 'Ramp', 'ramp', { beats: 4, depth: 1, spread: 0 }, 'SEE: all lights rise over 2 seconds, then drop to dark at once.');
  b.run(b.next(), 'Different fade in and fade out', 8, [[0, low], [1, mk('fades', 'All on', { pattern: 'together' }), { length: 5, fade: 4, fadeOut: 0 }]], 'SEE: from a low glow, all lights rise slowly over 4 seconds, stay up a second, then snap back to the glow.');

  // Automation
  const ramp = [{ t: 0, v: 0 }, { t: 4, v: 1 }, { t: 8, v: 0 }];
  const line = (id, target, param, points) => [{ id, target, param, points }];
  b.run(b.next(), 'Brightness line, all lights', 8, [[0, full]], 'SEE: all lights rise smoothly from dark to full over 4 seconds and back down over 4.', { lightAuto: line('la-1', 'all', 'bright', ramp) });
  b.run(b.next(), 'Brightness line, one light', 8, [[0, full]], `SEE: only ${all[0].name} (far left) fades up and down. Every other light stays on.`, { lightAuto: line('la-2', `fx:${all[0].id}`, 'bright', ramp) });
  b.run(b.next(), 'Brightness line over a chase', 8, [[0, dark], [0, quarter]], 'SEE: odd and even lights keep swapping while they all fade up and then down together.', { lightAuto: line('la-3', 'all', 'bright', ramp) });
}

function colour(b, fixtures) {
  const all = byPosition(fixtures.filter(can.colour));
  if (!all.length) return;
  const index = new Map(all.map((f, i) => [f.id, i]));
  const wash = (id, name, hex, level = 1) => b.look(id, name, hex, (f) => (can.colour(f) ? lit(f, hex, level) : null));
  b.group(300, 'Colour', '#e74c3c', 'For lights that mix colours. Lights that can\'t (a plain dimmer) stay dark in this group.');
  const red = wash('red', 'All red', RED), green = wash('green', 'All green', GREEN), blue = wash('blue', 'All blue', BLUE), white = wash('cwhite', 'Colour lights white', WHITE);
  const cyan = wash('cyan', 'All cyan', '#00ffff'), magenta = wash('magenta', 'All magenta', '#ff00ff'), yellow = wash('yellow', 'All yellow', '#ffff00');
  const whiteLow = wash('cwhite-low', 'Colour lights white, 30%', WHITE, 0.3);
  const dark = 'dark';
  b.run(b.next(), 'Red, green, blue, white', 8, [[0, red], [2, green], [4, blue], [6, white]], 'SEE: every light red, green, blue, white, in that order, 2 seconds each. Colours in another order mean the wrong mode or address.');
  b.run(b.next(), 'Cyan, magenta, yellow', 6, [[0, cyan], [2, magenta], [4, yellow]], 'SEE: every light cyan, magenta, yellow, 2 seconds each. All lights should match each other.');
  const extras = ['White', 'Amber', 'UV'].filter((x) => fixtures.some(can.extra(x)));
  if (extras.length) {
    b.run(b.next(), 'Extra LEDs', extras.length * 2, extras.map((x, i) => [i * 2, b.look(`extra-${x.toLowerCase()}`, `${x} LEDs`, { White: '#ffffff', Amber: '#ff9000', UV: '#6000ff' }[x], (f) => (can.extra(x)(f) ? extraOn(f, x) : null))]),
      `Only lights with these LEDs come on. SEE: ${extras.map((x) => (x === 'UV' ? 'UV (violet)' : x.toLowerCase())).join(', then ')}, 2 seconds each.`);
  } else b.skip();
  b.light(b.next(), 'Colour crossfade', blue, 0, 'One GO runs both parts. SEE: blue, then a smooth 5-second change through purple to red. It never dips to dark.', then(1.5));
  b.light(b.sub(), '↳ to red', red, 5, 'Runs by itself.');
  b.partLook('one-red', `Only sets ${all[0].name}`, RED, (f) => (f === all[0] ? lit(f, RED) : null));
  b.run(b.next(), 'A look only changes what it sets', 4, [[0, blue], [2, 'one-red']], `SEE: all blue, then ${all[0].name} (far left) turns red and all the others stay blue.`);

  const lights = lightsFor(fixtures, 'colour'), step = pace(lights.length);
  const mk = (id, name, opts) => b.chase(`co-${id}`, name, { change: 'colour', lights, beatsPerStep: 1, ...opts });
  const RGB = [RED, GREEN, BLUE];
  b.run(b.next(), 'Colour chase keeps the brightness', 9, [[0, whiteLow], [0, mk('move', 'Colours move along', { pattern: 'move', colors: RGB })]], 'SEE: red, green and blue move along the lights. It stays DIM (30%), because the chase only changes colour.');
  b.run(b.next(), 'Brightness chase keeps the colour', 8, [[0, blue], [0, b.chase('co-bright', 'Brightness only', { change: 'brightness', lights, pattern: 'each', beatsPerStep: step })]], 'SEE: one light at a time, left to right, always BLUE, because the chase only changes brightness.');
  b.run(b.next(), 'Colour by colour', 9, [[0, white], [0, mk('together', 'All together', { pattern: 'together', colors: RGB, beatsPerStep: 2 })]], 'SEE: all lights change together: red, green, blue, one second each.');
  b.run(b.next(), 'Colour chase from dark', 6, [[0, dark], [0, mk('up', 'Brings dimmers up', { pattern: 'together', colors: RGB, beatsPerStep: 2 })]], 'SEE: the same red, green, blue at full, starting from dark (the chase opens the dimmers itself).');
  const m = lights.length, hand = [lights.map((_, i) => (i % 2 ? null : RED)), lights.map((_, i) => (i % 2 ? GREEN : null)), lights.map(() => null), lights.map(() => WHITE), lights.map(() => null)];
  b.run(b.next(), 'Steps painted by hand', 5, [[0, dark], [0, b.chase('co-hand', 'Painted by hand', { change: 'both', lights, pattern: 'custom', colors: [RED, GREEN, WHITE], grid: hand, beatsPerStep: 2 })]], `SEE, one second each: every other light red, ${m > 1 ? 'the ones between green' : 'dark'}, dark, all white, dark.`);

  const rainbow = b.effect('co-rainbow', 'Rainbow', 'rainbow', { beats: 8, spread: 1 });
  b.run(b.next(), 'Effect: Rainbow', 8, [[0, white], [0, rainbow]], 'SEE: a rainbow spread across the lights, moving smoothly.');
  b.run(b.next(), 'Effect: Colour fade', 8, [[0, white], [0, b.effect('co-fade', 'Colour fade', 'colorfade', { beats: 8, spread: 0, colors: [RED, BLUE] })]], 'SEE: all lights fade together from red to blue and back, every 4 seconds.');
  b.run(b.next(), 'Two effects at once', 8, [[0, white], [0, rainbow], [0, 'fx:br-pulse']], 'SEE: the rainbow keeps moving while all lights breathe up and down.');
  const some = all.filter((f) => index.get(f.id) < all.length / 2);
  if (some.length < all.length) b.run(b.next(), 'Effect on some lights only', 8, [[0, white], [0, b.effect('co-some', 'Rainbow, left half', 'rainbow', { beats: 8, spread: 1, fixtures: some.map((f) => f.id) })]], 'SEE: the rainbow only on the left half. The right half stays white.');
  else b.skip();
  b.run(b.next(), 'Colour line (automation)', 8, [[0, red]], 'SEE: all lights go smoothly from red to magenta over 4 seconds, and back to red.', { lightAuto: [{ id: 'la-4', target: 'all', param: 'Blue', points: [{ t: 0, v: 0 }, { t: 4, v: 1 }, { t: 8, v: 0 }] }] });
}

function strobe(b, fixtures) {
  if (!fixtures.some(can.brightness)) return;
  b.group(400, 'Strobe', '#ecf0f1', 'WARNING: FLASHING LIGHTS. Skip this group (go to the next heading) if anyone here could be affected by strobing.');
  b.run(b.next(), 'Strobe effect', 4, [[0, 'full'], [0, b.effect('st-fx', 'Strobe', 'strobe', { beats: 0.5, duty: 0.4, depth: 1 })]], 'FLASHING. SEE: every light flashes together, 4 times a second.');
  if (fixtures.some(can.strobe)) b.light(b.next(), 'The light\'s own strobe', b.look('st-own', 'Own strobe', '#ffffff', (f) => (can.strobe(f) ? strobing(f) : null)), 0, 'FLASHING. SEE: only lights with a strobe channel come on, flashing at their own speed. On screen they flash too.');
  else b.skip();
  b.light(b.next(), 'Strobe off again', 'full', 0, 'SEE: every light steady white, no flashing.');
}

function movement(b, fixtures, stage) {
  const heads = byPosition(fixtures.filter(can.move));
  if (!heads.length) return;
  const { w, d, h } = stageSize(stage);
  const at = (id, name, target) => b.look(`aim-${id}`, name, '#8ab4ff', (f) => (can.move(f) ? aimed(f, target, stage) : null));
  b.group(500, 'Movement', '#9b59b6', 'For moving heads. If a real one goes the wrong way, click it on the Stage page and tick Invert pan or Invert tilt.');
  const centre = at('centre', 'Aim: centre', [0, 0, d * 0.6]), left = at('left', 'Aim: stage left side', [-w * 0.4, 0, d * 0.6]), right = at('right', 'Aim: stage right side', [w * 0.4, 0, d * 0.6]), wall = at('wall', 'Aim: back wall', [0, h * 0.5, 0]);
  b.run(b.next(), 'Aim', 12, [[0, centre], [3, left], [6, right], [9, wall]], 'SEE: every head points at the middle of the floor, the left of the screen, the right, then the back wall. 3 seconds each.');
  b.run(b.next(), 'Smooth move', 13, [[0, left], [1, right, { fade: 5 }], [7, left, { fade: 5 }]], 'SEE: the heads glide from left to right over 5 seconds and back. No jumps or stutter.');
  const move = (id, name, param, opts) => b.chase(`mv-${id}`, name, { change: 'channel', param, lights: lightsFor(fixtures, 'channel', { param }), fade: 1, lo: 0.4, hi: 0.6, ...opts });
  const down = b.look('aim-rest', 'Heads straight', '#8ab4ff', (f) => (can.move(f) ? lit(f, null) : null));
  const tilted = b.look('aim-front', 'Heads tilted', '#8ab4ff', (f) => (can.move(f) ? aimed(f, [0, 0, d], stage) : null));
  b.run(b.next(), 'Pan and tilt chases', 16, [[0, tilted], [0, move('pan', 'Sway', 'Pan', { pattern: 'blink', beatsPerStep: 4 }), { length: 8 }], [8, down], [8, move('tilt', 'Tilt', 'Tilt', { pattern: 'blink', beatsPerStep: 4 }), { length: 8 }]], 'SEE: the heads turn from side to side (pan), then nod (tilt). 8 seconds each.');
  b.run(b.next(), 'Tilt line (automation)', 8, [[0, down]], 'SEE: the heads tilt smoothly one way over 4 seconds and come back.', { lightAuto: [{ id: 'la-5', target: 'all', param: 'Tilt', points: [{ t: 0, v: 0.5 }, { t: 4, v: 0.65 }, { t: 8, v: 0.5 }] }] });
  b.light(b.next(), 'Blackout doesn\'t move heads', left, 0, 'Press GO. SEE: the heads point left. The next note says what to press.');
  b.light(b.sub(), '↳ press B twice', '__blackout', 0.5, 'Press B: the beams go dark but the heads stay aimed left. Press B again: they come back in the same place. Then GO.');
}

function sections(b, fixtures) {
  const bars = byPosition(fixtures.filter(can.sections));
  if (!bars.length) return;
  const secs = bars.flatMap((f) => wholeOrSections(f, true)), whole = bars.flatMap((f) => wholeOrSections(f, false));
  const step = pace(secs.length);
  const mk = (id, name, opts) => b.chase(`se-${id}`, name, { change: 'both', lights: secs, beatsPerStep: step, ...opts });
  const cols = [RED, GREEN, BLUE, WHITE];
  b.group(600, 'Bar sections', '#1abc9c', 'For light bars with sections you can control one by one. If a real bar runs backwards, turn it around.');
  const count = wholeOrSections(bars[0], true).length;
  b.light(b.next(), 'Each section its own colour', b.look('se-each', 'Sections in four colours', RED, (f) => (can.sections(f) ? lit(f, null, 1, wholeOrSections(f, true).map((_, i) => cols[i % 4])) : null)), 0, `SEE: each bar shows ${cols.slice(0, count).map((_, i) => ['red', 'green', 'blue', 'white'][i]).join(', ')} from left to right.`);
  b.run(b.next(), 'Section runner', 8, [[0, 'dark'], [0, mk('run', 'Section runner', { pattern: 'each', colors: [WHITE] })]], 'SEE: one white section at a time runs along the bars, left to right.');
  b.run(b.next(), 'Whole bars', 8, [[0, 'dark'], [0, b.chase('se-bars', 'Whole bars', { change: 'both', lights: whole, pattern: 'each', colors: [RED, BLUE], beatsPerStep: 2 })]], `SEE: each bar lights up as a whole, one after another: ${whole.map((_, i) => ['red', 'blue'][i % 2]).join(', ')}.`);
  b.run(b.next(), 'Rainbow along the sections', 8, [[0, b.look('se-white', 'Bars white', WHITE, (f) => (can.sections(f) ? lit(f, WHITE) : null))], [0, b.chase('se-rainbow', 'Rainbow along', { change: 'colour', lights: secs, pattern: 'move', colors: [RED, '#ffff00', GREEN, '#00ffff', BLUE, '#ff00ff', '#ff8000', '#8000ff'], beatsPerStep: 1, fade: 0.5 })]], 'SEE: a rainbow moves along the bars, each section a different colour.');
  b.run(b.next(), 'Section brightness keeps the colour', 8, [[0, b.look('se-blue', 'Bars blue', BLUE, (f) => (can.sections(f) ? lit(f, BLUE) : null))], [0, mk('gap', 'Dark gap in blue', { change: 'brightness', pattern: 'gap' })]], 'SEE: blue bars with one dark section running along them.');
}

// What to press: the tests a show can set up but not do by itself.
function controls(b, fixtures) {
  const all = byPosition(fixtures.filter(can.brightness)), colours = byPosition(fixtures.filter(can.colour));
  b.group(700, 'Controls', '#e67e22', 'You press things in this group. Press GO to start a test: the next note then says what to press and what should happen.');
  const steps = SCALE.map((_, i) => b.look(`note-${i}`, `Note ${i + 1}`, '#ffffff', (f) => (all.indexOf(f) >= 0 && Math.floor((all.indexOf(f) * 8) / all.length) === i ? lit(f, null) : null)));
  const start = 'Press GO to start. The next note says what to press.';
  const done = (name, notes) => b.control(b.sub(), `↳ ${name}`, 'stop', null, 0.3, `${notes} Then GO.`);
  let n = b.next();
  b.audio(n, 'Pause key', 'Eight Notes.wav', start, { loop: true, events: b.events(n, 8, steps.map((s, i) => [i, s])) });
  done('press P twice', 'Press P: the notes and the moving light freeze. Press P again: both carry on from the same note.');
  b.audio(b.next(), 'Stop one, stop all', 'Low Tone.wav', start, { loop: true, ...then() });
  b.audio(b.sub(), '↳ high tone', 'High Tone.wav', 'Runs by itself.', { loop: true, volumeDb: -6 });
  done('press comma, then full stop', 'Press the comma key: only the high tone fades out. Press the full stop key: the low tone fades out too.');
  n = b.next();
  b.audio(n, 'Panic', 'Low Tone.wav', start, { loop: true, events: b.events(n, 4, [[0, 'full']]) });
  done('press Esc, then B', 'Press Esc: the tone stops at once and every light goes dark. Press B: the lights come back.');
  b.light(b.next(), 'Grand master', 'full', 0, start);
  b.light(b.sub(), '↳ move the GM fader', 'full', 0, 'Drag GM at the top to 50%: every light dims by half. Double-click it: back to 100%. Then GO.');
  b.light(b.next(), 'Blackout and House', 'full', 0, start);
  b.light(b.sub(), '↳ press B, H, H, B', 'full', 0, 'B: all dark. H: a warm working light, even in Blackout. H again: dark. B again: all white. Then GO.');
  n = b.next();
  b.audio(n, 'Click on the waveform', 'Eight Notes.wav', 'Press GO, click this cue again, then click along its waveform. Further right = higher note, light further right. Full stop key ends it.', { loop: true, events: b.events(n, 8, steps.map((s, i) => [i, s])) });
  b.audio(b.next(), 'Detect a song\'s tempo', 'Beeps 120 BPM.wav', 'Don\'t press GO. Click this cue, open Cue info and click Detect next to Song tempo. SEE: 120. (60 or 240 is fine: ×2 and ÷2 fix it.)');

  const buttons = [];
  const button = (num, label, ref, col, row, extra = {}) => { buttons.push({ id: `b${num}${extra.x || ''}`, w: 1, h: 1, speed: 1, label: `${num} ${label}`, ref, color: '', mode: 'toggle', fade: 0, key: '', group: '', tg: 0, col, row, ...extra }); };
  const base = b.look('base', 'Low blue (or low white)', '#2040a0', (f) => (can.colour(f) ? lit(f, BLUE, 0.3) : can.brightness(f) ? lit(f, null, 0.15) : null));
  const main = colours.length ? 'red' : 'full', word = colours.length ? 'red' : 'white';
  // Here the note is done first and GO comes after: it puts the low look back and shows the next note.
  b.group(800, 'Live page', '#e84393', 'Press GO, then open the Live page. From here on, do what each note says FIRST, then press GO for the next note.');
  b.cues[b.cues.length - 1].sceneId = base;
  const live = (name, notes) => { const num = b.next(); b.light(num, name, base, 0, notes); return num; };
  n = live('A button that stays on', `Press the button with this number: all ${word}. Press it again: back to the low look.`); button(n, 'Stays on', main, 0, 0);
  n = live('A button you hold', 'Hold this button: all white while you hold it. Let go: back to the low look.'); button(n, 'Hold', 'full', 2, 0, { mode: 'flash' });
  n = live('Change the look under a chase', 'Press Chase: lights blink. Press Look: they blink in the new look. Chase again: the look stays, no blinking. Then press ⟲ Back to show.');
  button(n, 'Chase', b.chase('lv-odd', 'Odd / even, brightness', { change: 'brightness', lights: lightsFor(fixtures, 'brightness'), pattern: 'oddeven', beatsPerStep: 1 }), 4, 0, { x: 'a' }); button(n, 'Look', colours.length ? 'green' : 'full', 6, 0, { x: 'b' });
  n = live('Speed knob', 'Press this button, then drag its small knob up and down: the chase speeds up and slows down with no jump. Press it again when done.');
  button(n, 'Speed', b.chase('lv-speed', 'One at a time', { lights: lightsFor(fixtures, 'both'), pattern: 'each', colors: [WHITE] }), 0, 2);
  n = live('Tap tempo', 'Press this button, then tap T slowly 6 times: the lights swap at your speed. Tap faster: they swap faster. Press it again when done.');
  button(n, 'Tap', b.chase('lv-tap', 'Follows tap tempo', { lights: lightsFor(fixtures, 'both'), pattern: 'oddeven', colors: [WHITE], useTempo: true }), 2, 2);
  n = live('Pick lights first', `Pick one light above the buttons, press this button: only that light turns ${word}. Then press Release all and pick All fixtures.`); button(n, 'Picked', main, 4, 2);
  n = live('Buttons that take turns', 'The two buttons with this number touch. Press A, then B: A turns itself off. Press B again when done.');
  button(n, 'A', main, 6, 2, { x: 'a', tg: 1 }); button(n, 'B', 'full', 7, 2, { x: 'b', tg: 1 });
  n = live('A key for a button', 'Press Q on the keyboard: this button comes on. Press Q again: it goes off.'); button(n, 'Key Q', main, 0, 4, { key: 'KeyQ' });
  n = live('Fade, Live master, Back to show', 'Press this button: white fades in. Live master to 50%: half as strong. Put it back to 100% and press ⟲ Back to show: it fades away.'); button(n, 'Fades', 'full', 2, 4, { fade: 2 });
  const mode = strobeMode(fixtures);
  if (mode) { n = live('A light\'s own mode', 'FLASHING. Press All on, then Strobe: only lights with a strobe channel flash. Press both again when done.'); button(n, 'All on', 'full', 4, 4, { x: 'a' }); button(n, 'Strobe', `mode:${mode}`, 6, 4, { x: 'b', modeLevel: 0.4 }); } else b.skip();
  if (fixtures.some(can.move)) { n = live('Aim a moving head', 'Press this button, then drag a mover\'s ring on the stage view: its beam follows. Press Release all: it goes back.'); button(n, 'Aim', 'aim-centre', 0, 6); }
  return { bpm: 120, columns: 8, size: 'medium', touchExclusive: true, backFade: 2, followAll: false, songBpm: true, buttons };
}

function timecode(b) {
  const tc = (start) => ({ timecode: { enabled: true, start } });
  b.group(900, 'SMPTE timecode', '#95a5a6', 'Needs a spare audio output: set LTC on output in Settings → Audio & timecode. NEVER send it to speakers, it is a loud buzz.');
  b.audio(b.next(), 'Timecode goes out', 'Eight Notes.wav', 'SEE: the timecode under the clock counts up from 01:00:00:00, and your timecode reader shows the same.', tc('01:00:00:00'));
  b.audio(b.next(), 'Past the hour', 'Eight Notes.wav', 'SEE: timecode counts 10:59:56, 57, 58, 59, then 11:00:00 and on. No jump or drop-out on your reader.', tc('10:59:56:00'));
  b.audio(b.next(), 'Timecode in a loop', 'Eight Notes.wav', 'SEE: timecode runs from 02:00:00:00 to 02:00:03, then jumps back to the start with the notes, 3 times.', { endAt: 3, loop: true, loopTimes: 3, ...tc('02:00:00:00') });
  const n = b.next();
  b.audio(n, 'Song for the next test', 'Eight Notes.wav', 'SEE and HEAR: eight notes, and lights that move from left to right. The next test should give the same lights.', { events: b.events(n, 8, SCALE.map((_, i) => [i, `note-${i}`])), ...tc('05:00:00:00') });
  b.audio(b.next(), 'Lights follow timecode coming in', 'Low Tone.wav', 'Cable the timecode output to an input and tick Follow incoming SMPTE LTC in Settings. HEAR: a low tone. SEE: lights move as in the last test.', { loop: false, ...tc('05:00:00:00') });
}

function shell(name, b, fixtures, live, stage, more = {}) {
  return {
    format: 'msp-show', version: 1, name, audioFolder: 'copy', cues: b.cues, fixtures, scenes: b.scenes, chases: b.chases, effects: b.effects, live,
    settings: {
      output: { type: 'none', serialPath: '', host: '255.255.255.255', universe: 0 }, moreOutputs: [],
      audio: { deviceId: '', musicCh: 1, ltcCh: 0, ltcLevelDb: -10, ltcRate: '30' },
      defaultFade: 0.5, stopFade: 1, house: { mode: 'white', sceneId: '', level: 70, fade: 1 }, midi: { map: {}, mscDevice: 127 }, chase: { mode: 'lights' }, ...more,
    },
    stage: structuredClone(stage),
  };
}

// With nothing patched that lights up, the show brings its own lights, to watch on the stage view.
// `settings` replaces the show's own (a tester's DMX and audio outputs).
export function buildDiagnostic({ name = 'Diagnostic Show', fixtures, stage, settings }) {
  fixtures = fixtures.filter(testable);
  if (!fixtures.some(can.brightness)) { fixtures = MAIN_RIG; stage = STAGE; }
  const b = showBuilder(fixtures);
  sound(b); brightness(b, fixtures); colour(b, fixtures); strobe(b, fixtures); movement(b, fixtures, stage); sections(b, fixtures);
  const live = controls(b, fixtures);
  timecode(b);
  b.group(1000, 'End of the tests', '#34495e', 'All done. A group you skipped counts as not tested, not as a fail.');
  return shell(name, b, fixtures, live, stage, settings);
}

// Two universes with the same lights at the same addresses: anything that reaches the wrong one shows at once.
export function buildUniverses({ name = 'Two Universes Test', fixtures, stage }) {
  const b = showBuilder(fixtures), of = (u) => (f) => f.universe === u;
  const lights = lightsFor(fixtures, 'both');
  const look = (id, name2, hex, each) => b.look(id, name2, hex, each);
  b.group(100, 'Two universes', '#1abc9c', 'Left four = universe 1, right four = universe 2, SAME addresses. Set where each goes in Settings → DMX output. One set of lights? Try one at a time.');
  const dark = look('dark', 'All dark', '#222222', () => null), full = look('full', 'All white', WHITE, (f) => lit(f, WHITE));
  const u1 = look('u1', 'Universe 1 red', RED, (f) => (of(1)(f) ? lit(f, RED) : null)), u2 = look('u2', 'Universe 2 blue', BLUE, (f) => (of(2)(f) ? lit(f, BLUE) : null));
  const both = look('both', 'Red and blue', '#8000ff', (f) => lit(f, of(1)(f) ? RED : BLUE));
  b.light(b.next(), 'Universe 1 only', u1, 0, 'SEE: only the left four, red. Universe 2 stays dark.');
  b.light(b.next(), 'Universe 2 only', u2, 0, 'SEE: only the right four, blue. Universe 1 stays dark.');
  b.light(b.next(), 'Both, different colours', both, 0, 'SEE: universe 1 red and universe 2 blue at the same time.');
  b.run(b.next(), 'One light at a time', 8, byPosition(fixtures).map((f, i) => [i, look(`only-${f.id}`, `Only ${f.name}`, WHITE, (x) => (x === f ? lit(f, WHITE) : null))]), 'SEE: one light at a time, left to right: four on universe 1, then four on universe 2.');
  b.run(b.next(), 'Chase across both', 8, [[0, dark], [0, b.chase('run', 'Runner', { lights, colors: [WHITE], beatsPerStep: 1 })]], 'SEE: one light runs across universe 1 and straight on into universe 2.');
  b.run(b.next(), 'Rainbow across both', 8, [[0, full], [0, b.effect('rainbow', 'Rainbow', 'rainbow', { beats: 8, spread: 1 })]], 'SEE: one rainbow spread over all eight lights.');
  b.light(b.next(), 'Fade on both', '__blackout', 0, 'One GO runs it all. SEE: dark, then both universes fade up together over 4 seconds, then down together.', then(0.5));
  b.light(b.sub(), '↳ fade up', full, 4, 'Runs by itself.', after());
  b.light(b.sub(), '↳ fade to blackout', '__blackout', 4, 'Runs by itself.');
  const n = b.next();
  b.audio(n, 'Both on the beat', 'Beeps 120 BPM.wav', 'SEE and HEAR: both universes flash together on every beep. One lagging behind the other is a fail.', { events: b.events(n, 8, Array.from({ length: 16 }, (_, i) => [[i * 0.5, full], [i * 0.5 + 0.15, dark]]).flat()) });
  const start = 'Press GO to start. The next note says what to do.';
  b.light(b.next(), 'GM and Blackout on both', both, 0, start);
  b.light(b.sub(), '↳ GM fader, then B twice', both, 0, 'GM to 50%: both dim by half. Double-click it: back to 100%. B: both dark. B again: both back. Then GO.');
  b.light(b.next(), 'Unplug one output', full, 0, start);
  b.light(b.sub(), '↳ unplug universe 2', full, 0, 'Unplug universe 2: the DMX status turns red and names it, universe 1 stays lit. Plug it back in: it reconnects by itself. Then GO.');
  b.group(200, 'End of the tests', '#34495e', 'All done.');
  return shell(name, b, fixtures, { bpm: 120, columns: 6, buttons: [], touchExclusive: true, backFade: 2 }, stage, { moreOutputs: [{ type: 'none', serialPath: '', host: '255.255.255.255', universe: 1 }] });
}
