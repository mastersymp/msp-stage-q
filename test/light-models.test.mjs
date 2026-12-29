import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { findModels, suggest, libraryLight, modelsToPick, briefing } from '../renderer/light-models.js';
import { applyPlot, overlapMoves, describeLights } from '../renderer/stage-plot.js';
import { patchConflicts, fixtureChannels, finalizeFrame } from '../renderer/engine.js';

const lib = JSON.parse(readFileSync(new URL('../renderer/fixtures/library.json', import.meta.url))).fixtures;
const plain = (id, name, address, n, o = {}) => ({ id, name, universe: 1, address, profile: 'custom', channels: Array.from({ length: n }, (_, i) => `Ch ${i + 1}`), stage: { x: 0.4, y: 0.2, z: 0.5, angle: 20, pitch: 10, shape: 'par' }, ...o });
const plot = (fixtures, models, autoAddress = []) => ({ format: 'stageq-lighting', fixtures, stage: { set: { deck: { pts: [[0, 0], [4, 0], [4, 4]] }, items: [] } }, plot: { version: 1, models, autoAddress } });
const show = (...fixtures) => ({ format: 'msp-show', fixtures, scenes: [], stage: {} });
const aura = lib.find((f) => f.n === 'MAC Aura');

test('every fixture in the library is found by its own name, and only it is suggested', () => {
  for (const f of lib) assert.equal(suggest(findModels(`${f.m} ${f.n}`, lib), 0).f, f, `${f.m} ${f.n}`);
});

test('nothing is suggested unless the text names one maker and model exactly', () => {
  const pick = (t, n) => { const s = suggest(findModels(t, lib), n); return [s.f && s.f.n, s.mode]; };
  assert.deepEqual(pick('martin mac aura', 14), ['MAC Aura', 0]);
  assert.deepEqual(pick('Martin MAC Aura', 16), ['MAC Aura', -1], 'no mode has 16 channels');
  assert.deepEqual(pick('Martin MAC Aura PXL', 14), [null, -1], 'another model');
  assert.deepEqual(pick('MAC Aura', 14), [null, -1], 'no maker');
  assert.deepEqual(pick('LED PAR 56', 7), [null, -1], 'several makers');
  assert.deepEqual(pick('ADJ MegaBar RGBA', 4), ['Mega Bar RGBA', 0]);
  for (const t of ['Front wash', 'x', '', null, '%$#', 'needs new bulbs']) assert.deepEqual(findModels(t, lib), [], String(t));
  assert.ok(findModels('Intimidator Spot', lib).length > 1);
});

test('a new light is asked about once per model, and one already in the show never is, even with plain channels', () => {
  const real = { id: 'mine', name: 'Wash', universe: 1, address: 50, ...libraryLight(aura, aura.modes[0]) }, named = { ...plain('n', 'Named', 80, 4), channels: ['Dimmer', 'Red', 'Green', 'Blue'] };
  const M = { make: 'Martin MAC Aura' };
  const p = plot([plain('a', 'A', 1, 14), plain('b', 'B', 15, 14), plain('c', 'C', 50, 14), plain('d', 'D', 80, 4), plain('e', 'E', 100, 14), plain('f', 'F', 200, 4), plain('g', 'G', 210, 4)],
    { a: M, b: M, c: M, d: M, e: M, f: { name: 'Front wash' }, g: { make: 'Unheard Of 9' } });
  const rows = modelsToPick(show(real, named, plain('old', 'E', 100, 14)), p, lib);
  assert.deepEqual(rows.map((r) => [r.text, r.ids, r.f && r.f.n, r.mode]), [['Martin MAC Aura', ['a', 'b'], 'MAC Aura', 0], ['Unheard Of 9', ['g'], null, -1]]);
});

test('a maker typed apart from the model still finds it, as a rider lists them', () => {
  const one = (m) => modelsToPick(show(), plot([plain('a', 'A', 1, 14)], { a: m }), lib)[0];
  assert.equal(one({ make: 'Martin', name: 'MAC Aura' }).f.n, 'MAC Aura');
  assert.equal(one({ make: '', name: 'Martin MAC Aura' }).f.n, 'MAC Aura');
  assert.equal(one({ make: 'hired in', name: 'Martin MAC Aura' }).f.n, 'MAC Aura');
});

test('a picked model is used for a new light, never for one already in the show', () => {
  const p = plot([plain('a', 'A', 1, 14), plain('b', 'B', 101, 14)], {});
  const { show: s } = applyPlot(show(plain('b', 'B', 101, 14)), p, new Map([['a', libraryLight(aura, aura.modes[0])], ['b', libraryLight(aura, aura.modes[0])]]));
  const [b, a] = s.fixtures;
  assert.deepEqual([a.profile, a.model.name, a.address, a.channels, a.stage.x], ['library', 'MAC Aura', 1, aura.modes[0].c, 0.4]);
  assert.equal(a.stage.angle, undefined, 'a moving light is aimed with DMX');
  assert.deepEqual([b.profile, b.model, b.address, b.channels.length], ['custom', undefined, 101, 14]);
  assert.equal(applyPlot(show(), p).show.fixtures[0].profile, 'custom', 'left alone when nothing is picked');
});

test('a longer mode gets room when the plot had no address, and shows as a clash when it did', () => {
  const big = libraryLight(aura, aura.modes[1]), pick = new Map([['a', big], ['b', big]]), lights = () => [plain('a', 'A', 1, 4), plain('b', 'B', 5, 4), plain('c', 'C', 30, 4)];
  const free = applyPlot(show(), plot(lights(), {}, ['a', 'b']), pick).show.fixtures;
  assert.deepEqual(patchConflicts(free), []);
  assert.equal(fixtureChannels(free[0]).length, 25);
  assert.ok(patchConflicts(applyPlot(show(), plot(lights(), {}), pick).show.fixtures).length > 0);
});

test('the briefing lists what came in and asks to check lights with several modes', () => {
  const one = lib.find((f) => f.modes.length === 1), mine = { id: 'm', name: 'Mine', universe: 1, address: 300, ...libraryLight(aura, aura.modes[1]) };
  const p = plot([plain('a', 'A', 1, 14), plain('b', 'B', 60, 4), plain('c', 'C', 100, one.modes[0].c.length), plain('d', 'D', 300, 14)], {});
  const { show: s, added } = applyPlot(show(mine, { ...plain('x', 'Not on the plot', 400, 4) }), p, new Map([['a', libraryLight(aura, aura.modes[0])], ['c', libraryLight(one, one.modes[0])]]));
  const b = briefing(s, p, lib, { added });
  assert.deepEqual(b.lights.map((g) => [g.names[0], g.n, g.channels]), [['Mine', 1, 25], ['A', 1, 14], ['B', 1, 4], ['C', 1, one.modes[0].c.length]]);
  assert.deepEqual(b.check.map((c) => c.title), ['Martin MAC Aura: is it in the 25-channel mode?', 'Martin MAC Aura: is it in the 14-channel mode?', 'Channel counts differ from the plot']);
  assert.deepEqual(b.bad.map((c) => c.title), ['Blackout and Panic can leave 1 light on', '1 light has no model']);
  assert.match(b.check[1].text, /^A is patched as .* with 14 channels\. This model can also be set to .*\(25ch\)/);
  assert.match(b.check[2].text, /Mine \(25 here, 14 on the plot\)/);
  assert.ok(b.ok.includes('4 lights where the plot has them.'), b.ok.join(' '));
});

test('the briefing says what did not come in, by comparing the show with the file', () => {
  const p = plot([plain('a', 'A', 1, 4), plain('b', 'B', 3, 4), plain('c', 'C', 40, 4, { stage: { x: 7, y: 0.2, z: 0.5 } }), null, plain('d', 'D', 1, 4)], {}, ['d']);
  p.stage.set.items = [{ id: 'k', kind: 'riser', name: 'Riser' }, { id: 'q', kind: 'hologram', name: 'Hologram' }, 'rubbish'];
  p.stage.trusses = [{ id: 't', x: 0.5 }, 5]; p.stage.backdrop = 'https://example.com/a.png'; p.plot.notes = 3;
  const r = applyPlot(show({ ...plain('m', 'C', 90, 4), channels: ['Dimmer', 'Red', 'Green', 'Blue'] }), p), b = briefing(r.show, p, lib, r);
  assert.deepEqual(b.bad.map((c) => c.title), ['Blackout and Panic can leave 3 lights on', 'New lights share DMX channels', '3 lights have no model', 'Some of the plot did not come in', 'Lights not quite where the plot has them', 'Gear shown as plain boxes', "The backdrop picture didn't come in"]);
  assert.equal(b.stays, '3 labels, areas or arrows are only for the drawing, so they stay in StageM.');
  assert.match(b.bad[3].text, /^1 light, 1 piece of gear, 1 truss\./);
  assert.deepEqual(b.check.map((c) => c.title), ['1 new light has no address in StageM', 'Addresses differ from the plot']);
  assert.match(b.check[1].text, /C \(universe 1, address 90 here; universe 1, address 40 on the plot\)/);
});

test('the briefing warns about exactly the lights Blackout leaves on, and what it advises works', () => {
  const p = plot([plain('a', 'A', 1, 4), plain('b', 'B', 11, 4), plain('c', 'C', 21, 4), plain('d', 'D', 31, 4), plain('e', 'E', 41, 14)], {});
  const s = applyPlot(show(), p, new Map([['e', libraryLight(aura, aura.modes[0])]])).show, by = (id) => s.fixtures.find((f) => f.id === id);
  by('b').channels = ['Ch 1', 'Dimmer', 'Ch 3', 'Ch 4']; by('c').channels = ['Red', 'Green', 'Blue', 'Ch 4']; by('d').channels = ['Strobe', 'Ch 2', 'Ch 3', 'Ch 4'];
  const on = finalizeFrame(new Float32Array(512).fill(200), s.fixtures, 1, true), at = (n) => on[n - 1];
  assert.deepEqual([at(1), at(12), at(21), at(22), at(23), at(32)], [200, 0, 0, 0, 0, 200]);
  assert.match(briefing(s, p, lib).bad.find((c) => /Blackout/.test(c.title)).text, /^A, D: /);
  assert.equal(briefing({ ...s, fixtures: [by('b'), by('c'), by('e')] }, p, lib).bad.filter((c) => /Blackout/.test(c.title)).length, 0);
  // It goes by what Blackout really reaches, whatever the channels are called. Haze and fans aren't lights.
  const warned = (channels, more = {}) => briefing({ ...s, fixtures: [{ ...by('a'), channels, ...more }] }, p, lib).bad.find((c) => /Blackout/.test(c.title))?.text;
  for (const c of [['Master Dimmer', 'Ch 2'], ['Red Master', 'Green Master', 'Blue Master'], ['Haze', 'Fan']]) assert.equal(warned(c), undefined, c.join());
  const flat = lib.find((f) => f.n === 'Flat Par QA12'), macros = flat.modes.find((m) => m.c.join() === 'Color Macros');
  assert.match(warned(macros.c, libraryLight(flat, macros)), /brightness channel in another mode/);
  assert.doesNotMatch(warned(['Ch 1', 'Ch 2']), /another mode/);
  // The tick is offered where it works, and a ticked light isn't warned about.
  assert.match(warned(['Ch 1', 'Ch 2']), /tick Goes dark with Blackout for that light instead\. .* because it could swing\.$/);
  assert.equal(warned(['Ch 1', 'Ch 2'], { darkOnBlackout: true }), undefined);
  assert.doesNotMatch(warned(['Cyan', 'Magenta', 'Yellow']), /tick/);
});

test('the briefing lists the addresses that were moved', () => {
  const p = plot([plain('a', 'A', 1, 14), plain('b', 'B', 15, 14)], {}), big = libraryLight(aura, aura.modes[1]), r = applyPlot(show(), p, new Map([['a', big], ['b', big]])), moves = overlapMoves(r.show, r.added);
  assert.deepEqual(moves.map((m) => [m.id, m.from, m.to]), [['b', [1, 15], [1, 26]]]);
  r.show.fixtures[1].address = 26;
  const b = briefing(r.show, p, lib, { ...r, moves }), c = b.check.find((x) => /moved/.test(x.title));
  assert.match(c.text, /^B \(from universe 1, address 15 to address 26\)\. Set it on the real light, and in StageM\./);
  assert.ok(!b.check.some((x) => x.title === 'Addresses differ from the plot') && !b.bad.some((x) => /share DMX channels/.test(x.title)));
});

test('the briefing only tells you to change lights that are new, not ones the show already had', () => {
  const old = (id, name, address, n = 4) => plain(id, name, address, n), at = (b, list, re) => b[list].find((c) => re.test(c.title));
  // The plot has no addresses, so its own are made up. Back 1 and 2 are in the show already, matched by name; Spot 1 and 2 are new.
  const p = plot([plain('a', 'Back 1', 1, 4), plain('b', 'Back 2', 5, 4), plain('c', 'Spot 1', 9, 4), plain('d', 'Spot 2', 13, 4)], {}, ['a', 'b', 'c', 'd']);
  const r = applyPlot(show(old('m', 'Back 1', 9), old('n', 'Back 2', 13), old('x', 'Old 1', 100), old('y', 'Old 2', 102)), p), b = briefing(r.show, p, lib, r);
  assert.deepEqual(r.show.fixtures.map((f) => f.address), [9, 13, 100, 102, 1, 5]);
  assert.match(at(b, 'check', /no address/).title, /^2 new lights/);
  assert.match(at(b, 'check', /no address/).text, /^StageQ gave them free ones: Spot 1 \(universe 1, address 1\), Spot 2 \(universe 1, address 5\)\. Set/);
  assert.ok(b.ok.includes('Back 1, Back 2 have no address in StageM and kept the ones in your show.'), b.ok.join(' '));
  assert.match(at(b, 'bad', /no model/).text, /Or remove the new ones \(Spot 1, Spot 2\) there/, "removing a light the show had would lose its cues");
  assert.equal(at(b, 'bad', /share/), undefined, 'the show had that clash before');
  // Opening it again changes nothing, so nobody is asked to set or remove anything.
  const r2 = applyPlot(r.show, p), b2 = briefing(r2.show, p, lib, r2);
  assert.equal(at(b2, 'check', /no address/), undefined);
  assert.doesNotMatch(at(b2, 'bad', /no model/).text, /remove/);
  // Nothing free, or an address no universe has: not said to be given, or kept.
  const all = Array.from({ length: 16 }, (_, i) => ({ ...old(`u${i}`, `U${i}`, 1, 512), universe: i + 1 })), q = plot([plain('c', 'Spot 1', 9, 4), plain('e', 'Far', 600, 4)], {}, ['c']);
  const r3 = applyPlot(show(...all), q), b3 = briefing(r3.show, q, lib, r3);
  assert.deepEqual(b3.check, []);
  assert.match(at(b3, 'bad', /No free address for 1 new light/).text, /^Spot 1: no universe has 4 free channels in a row\. .* set its address there\./);
  assert.match(at(b3, 'bad', /can't use/).text, /^Far \(universe 1, address 512 here; universe 1, address 600 on the plot\)/);
});

test('a new light on channels the show already shares is still named', () => {
  // Old 2 overlaps Old 1, so the Patch page's list stops there and never sees that Spot runs into the rest of Old 2.
  const p = plot([plain('a', 'Spot', 9, 4), plain('b', 'Clear', 40, 4), plain('c', 'Past', 511, 4)], {});
  const r = applyPlot(show(plain('x', 'Old 1', 1, 4), plain('y', 'Old 2', 3, 10)), p), shared = briefing(r.show, p, lib, r).bad.find((c) => /share/.test(c.title));
  assert.deepEqual(patchConflicts(r.show.fixtures), [['Old 1', 'Old 2'], ['Past', 'outside universe']]);
  assert.match(shared.text, /^Old 2 \/ Spot, Past \/ outside universe\. /);
});

test('an address past 512 is shown as the plot has it, and only lights at the same one stay together', () => {
  const p = plot([plain('a', 'A', 600, 4), plain('b', 'B', 700, 4), plain('c', 'C', 700, 4)], {}), r = applyPlot(show(), p), moves = overlapMoves(r.show, r.added, p);
  assert.deepEqual(moves.map((m) => [m.name, m.from, m.to]), [['A', [1, 600], [1, 1]], ['B', [1, 700], [1, 5]], ['C', [1, 700], [1, 5]]]);
  for (const m of moves) r.show.fixtures.find((f) => f.id === m.id).address = m.to[1];
  const b = briefing(r.show, p, lib, { ...r, moves });
  assert.match(b.check.find((c) => /moved/.test(c.title)).text, /^A \(from universe 1, address 600 to address 1\), B \(from universe 1, address 700 to address 5\)/);
});

test('a light too big for any gap is told so, with its number of channels', () => {
  const rig = Array.from({ length: 16 }, (_, i) => ({ ...plain(`u${i}`, `U${i}`, 200, 4), universe: i + 1 }));
  const text = (...sizes) => { const p = plot(sizes.map((n, i) => plain(`p${i}`, `Big ${i + 1}`, 1, n)), {}, sizes.map((_, i) => `p${i}`)), r = applyPlot(show(...rig), p); return briefing(r.show, p, lib, r).bad.find((c) => /^No free/.test(c.title)).text; };
  assert.match(text(400), /^Big 1: no universe has 400 free channels in a row\./);
  assert.match(text(400, 390), /^Big 1 \(400 channels\), Big 2 \(390 channels\): no universe has that many free channels in a row\. .* set their addresses there\./);
});

test('the question and the briefing name lights matched only by DMX address', () => {
  const p = plot([plain('a', 'Dimmer 3', 10, 4), plain('b', 'Same', 30, 4)], {}), mine = { ...plain('m', 'Mover', 10, 4), ...libraryLight(aura, aura.modes[0]) };
  const r = applyPlot(show(mine, plain('n', 'Same', 30, 4)), p);
  assert.ok(describeLights(r.counts).includes('One is matched only by DMX address, under another name: Mover is Dimmer 3 on the plot (universe 1, address 10).'), describeLights(r.counts).join(' '));
  assert.match(briefing(r.show, p, lib, { byAddress: r.counts.byAddress }).check.find((c) => /matched only/.test(c.title)).text, /^Mover is Dimmer 3 on the plot \(universe 1, address 10\)\. If that is really two lights/);
  assert.equal(applyPlot(r.show, p).counts.byAddress.length, 0, 'said once: from then on StageQ knows the light');
});

test('damaged numbers, colours and light types are put right', () => {
  const p = plot([plain('a', 'A', 10.5, 4, { universe: 1.4 }), plain('b', 'B', 40, 4, { profile: 'constructor' }), plain('c', 'C', 60, 4, { profile: '__proto__' })], {});
  Object.assign(p.stage, { wall: '#12', floorTone: { a: 1 } });
  const s = applyPlot({ ...show(), stage: { wall: '#112233' } }, p).show;
  assert.deepEqual([s.fixtures[0].universe, s.fixtures[0].address, s.stage.wall, s.stage.floorTone], [1, 11, '#112233', undefined]);
  assert.doesNotThrow(() => briefing(s, p, lib));
});

test('damaged or hostile model lists are ignored', () => {
  const f = [plain('a', 'A', 1, 4), plain('__proto__', 'P', 9, 4), plain('constructor', 'Q', 20, 4)];
  for (const m of [null, 5, 'x', [], { a: 5 }, { a: { make: {} } }, { a: null }]) assert.doesNotThrow(() => modelsToPick(show(), plot(f, m), lib));
  assert.deepEqual(modelsToPick(show(), plot(f, {}), lib), []);
  const many = Array.from({ length: 2000 }, (_, i) => plain(`i${i}`, 'L', 1, 4)), t = Date.now();
  modelsToPick(show(), plot(many, Object.fromEntries(many.map((x, i) => [x.id, { make: `Par ${i} ${'z '.repeat(300)}` }]))), lib);
  assert.ok(Date.now() - t < 4000, `${Date.now() - t} ms`);
});
