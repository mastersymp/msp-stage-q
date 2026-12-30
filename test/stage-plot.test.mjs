import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { applyPlot, isPlot, matchLights, overlapMoves } from '../renderer/stage-plot.js';
import { tidySet, setOf, backWallZ, houseFloor, describeSet } from '../renderer/stage-set.js';
import { buildSet, deckTop, triangles, cutOut } from '../renderer/set-mesh.js';
import { frontLayout } from '../renderer/set-front.js';
import { applyTemplate, checkTemplate } from '../renderer/rig-template.js';
import { beamHit, fixturePos, stageSize } from '../renderer/aim.js';
import { fixtureChannels } from '../renderer/engine.js';

// A church plot exactly as MSP StageM writes it.
const plot = () => JSON.parse(readFileSync(new URL('./fixtures/stagem-church.stageqlights', import.meta.url)));
const light = (id, name, address, o = {}) => ({ id, name, address, channels: ['Dimmer', 'Red', 'Green', 'Blue'], stage: { x: 0.5, y: 0.3, z: 0.2, shape: 'par', beam: 1.4 }, ...o });
const show = (...fixtures) => ({ format: 'msp-show', version: 1, cues: [{ id: 'c' }], fixtures, scenes: [{ id: 's', values: Object.fromEntries(fixtures.map((f) => [f.id, { 0: 255 }])) }], chases: [], effects: [], live: { buttons: [] }, stage: { size: { w: 10, d: 6, h: 5 }, haze: 0.7 } });
const area = (tris) => tris.reduce((n, [a, b, c]) => n + Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2, 0);
const spans = (list) => list.map((f) => [(f.universe || 1) * 1000 + f.address, (f.universe || 1) * 1000 + f.address + fixtureChannels(f).length - 1]).sort((a, b) => a[0] - b[0]);

test('a StageM file is a plot, and still a lighting template StageQ can load', () => {
  assert.equal(checkTemplate(plot()), '');
  assert.ok(isPlot(plot()));
  assert.equal(isPlot({ ...plot(), plot: undefined }), false);
  assert.equal(applyTemplate(show(), plot()).show.fixtures.length, 20);
});

test('opening a plot moves the show’s own lights and changes nothing else about them', () => {
  const mine = light('mine', 'Front 1', 401), was = show(mine), before = JSON.stringify(was);
  const { show: s, counts } = applyPlot(was, plot());
  assert.equal(JSON.stringify(was), before, 'the show passed in is left alone');
  const f = s.fixtures[0], p = plot().fixtures.find((x) => x.name === 'Front 1');
  assert.deepEqual([f.id, f.address, f.channels, f.stage.shape, f.stage.beam], ['mine', 401, mine.channels, 'par', 1.4]);
  assert.deepEqual([f.stage.x, f.stage.y, f.stage.z], [p.stage.x, p.stage.y, p.stage.z]);
  assert.deepEqual([s.cues, s.scenes, s.live, s.stage.haze], [was.cues, was.scenes, was.live, 0.7]);
  assert.deepEqual([counts.matched, counts.added, counts.kept], [1, 19, 0]);
});

test('lights are matched by id, then DMX address, then a name only one light has', () => {
  const p = { ...plot(), plot: { version: 1, autoAddress: ['c'] }, fixtures: [light('a', 'Same', 1), light('b', 'X', 20), light('c', 'Y', 40), light('d', 'Twin', 60), light('e', 'Twin', 70), light('f', 'Only', 80)] };
  const { pairs } = matchLights(show(light('a', 'Other', 300), light('m', 'Z', 20), light('n', 'Q', 40), light('o', 'Twin', 310), light('q', 'only', 320)), p);
  assert.deepEqual([...pairs].map(([x, h]) => [x.id, h.fx.id, h.by]), [['a', 'a', 'id'], ['b', 'm', 'address'], ['f', 'q', 'name']]);
});

test('opening the plot again after editing it finds the same lights', () => {
  const first = applyPlot(show(light('mine', 'Front 1', 401)), plot()).show, again = plot();
  first.fixtures[0].layout = { kind: 'grid', cols: 4 };
  const i = again.fixtures.findIndex((f) => f.name === 'Front 1');
  again.fixtures[i].name = 'Renamed'; again.fixtures[i].stage.x = 0.123;
  const { show: s, counts } = applyPlot(first, again);
  assert.equal(s.fixtures.length, 20);
  assert.equal(counts.added, 0);
  assert.deepEqual([s.fixtures[0].id, s.fixtures[0].stage.x], ['mine', 0.123]);
  assert.deepEqual(s.fixtures[0].layout, { kind: 'grid', cols: 4 }, 'and keeps their beam layout');
});

test('an address changed in Patch is still there after opening the plot again', () => {
  for (const own of [[light('mine', 'Front 1', 401)], []]) { // a light matched by name, and one that came from the plot
    const s = applyPlot(show(...own), plot()).show, f = s.fixtures.find((x) => x.name === 'Front 1'), again = plot();
    f.universe = 2; f.address = 77;
    again.fixtures.find((x) => x.name === 'Front 1').address = 300;
    const g = applyPlot(s, again).show.fixtures.find((x) => x.id === f.id);
    assert.deepEqual([g.universe, g.address, g.channels], [2, 77, f.channels]);
  }
});

test('only new lights that overlap are offered a free address, and moving them leaves no clash', () => {
  const light = (id, name, address) => ({ id, name, universe: 1, address, profile: 'custom', channels: ['Dimmer', 'Red', 'Green', 'Blue'], stage: { x: 0.5, y: 0.3 } });
  const own = [light('mine', 'Mine', 10), light('clash', 'Mine too', 12)], p = { ...plot(), plot: {}, fixtures: [light('a', 'A', 1), light('b', 'B', 3), light('c', 'C', 11), light('d', 'D', 510), light('t1', 'Twin 1', 13), light('t2', 'Twin 2', 13), light('e', 'E', 100)] };
  const r = applyPlot(show(...own), p), moves = overlapMoves(r.show, r.added);
  assert.deepEqual(r.added, ['a', 'b', 'c', 'd', 't1', 't2', 'e'].filter((x) => r.added.includes(x)));
  assert.ok(!moves.some((m) => ['mine', 'clash', 'a', 'e'].includes(m.id)));
  assert.deepEqual(moves.map((m) => m.id), ['b', 'c', 't1', 't2', 'd']);
  assert.deepEqual(moves[2].to, moves[3].to, 'lights that share an address on purpose move together');
  const all = r.show.fixtures.map((f) => { const m = moves.find((x) => x.id === f.id); return m ? { ...f, universe: m.to[0], address: m.to[1] } : f; }), fresh = all.filter((f) => r.added.includes(f.id) && f.id !== 't2');
  const s = spans([...fresh, own[0], own[1]].filter((f) => f.id !== 'clash'));
  for (let i = 1; i < s.length; i++) assert.ok(s[i][0] > s[i - 1][1], JSON.stringify(s));
  assert.deepEqual(all.slice(0, 2).map((f) => f.address), [10, 12]);
});

test('lights not on the plot stay, at the same place in metres', () => {
  const extra = light('extra', 'Extra', 450), was = show(extra), { show: s, counts } = applyPlot(was, plot());
  assert.equal(counts.kept, 1);
  const a = fixturePos(extra, was.stage), b = fixturePos(s.fixtures[0], s.stage);
  a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 0.01, `${a} -> ${b}`));
});

test('lights with no address in the plot get free channels, never someone else’s', () => {
  const p = plot(); p.plot.autoAddress = p.fixtures.map((f) => f.id);
  const { show: s } = applyPlot(show(light('x', 'House', 1), light('y', 'House 2', 30)), p), L = spans(s.fixtures);
  for (let i = 1; i < L.length; i++) assert.ok(L[i][0] > L[i - 1][1], `${L[i - 1]} overlaps ${L[i]}`);
});

test('a damaged set is refused or tidied, never half read', () => {
  assert.equal(tidySet(null), null);
  assert.equal(tidySet({ deck: { pts: [[0, 0], [1, 'x']] } }), null);
  const s = tidySet({ deck: { pts: [[0, 0], [5, 0], [5, 4], [0, 4]] }, items: [null, { x: 'a', w: -3, color: 'red', rot: 1e9 }, { kind: 'nonsense', x: 1 }] });
  assert.equal(s.items.length, 2);
  assert.ok(s.items.every((o) => [o.x, o.y, o.z, o.w, o.d, o.h, o.rot].every(Number.isFinite) && o.w > 0 && /^#/.test(o.color)));
  assert.ok(buildSet(s));
});

test('a runway, a ramp cut and a shaped deck keep their real shape', () => {
  const T = [[-25, 0], [25, 0], [25, 22], [3, 22], [3, 42], [-3, 42], [-3, 22], [-25, 22]];
  assert.ok(Math.abs(area(triangles(T)) - (50 * 22 + 6 * 20)) < 1e-6);
  assert.ok(Math.abs(area(triangles([...T].reverse())) - 1220) < 1e-6);
  const L = [[0, 0], [10, 0], [10, 10], [5.5, 10], [5.5, 6], [0, 6]];
  assert.ok(Math.abs(area(triangles(L)) - 78) < 1e-6);
  assert.ok(Math.abs(area(cutOut(triangles([[0, 0], [10, 0], [10, 6], [0, 6]]), [[1, 1], [3, 1], [3, 4], [1, 4]])) - 54) < 1e-6);
});

test('the church set builds in 3D and lays out in 2D, with nothing at a bad place', () => {
  const s = applyPlot(show(), plot()).show, set = setOf(s.stage);
  assert.match(describeSet(set), /1 drum kit, 3 risers, 6 speakers, 1 LED wall/);
  for (const g of [buildSet(set), deckTop(set, stageSize(s.stage))]) { const pos = g.pos || g.p; assert.ok(pos.length > 0 && pos.every(Number.isFinite)); }
  const { list } = frontLayout(set, s.stage, 1000, 560, 480);
  assert.ok(list.length > 15 && list.every((o) => Number.isFinite(o.x) && Number.isFinite(o.y)));
  const wall = list.findIndex((o) => o.o.kind === 'ledwall'), pulpit = list.findIndex((o) => o.o.kind === 'pulpit');
  assert.ok(wall < pulpit, 'what is further back is drawn first');
  assert.equal(setOf({ ...s.stage, showSet: false }), null);
});

test('light lands on the real floor, back wall and audience floor', () => {
  const s = applyPlot(show(), plot()).show.stage, down = beamHit([0, 5, 3], [0, -1, 0], s), out = beamHit([-9, 5, 3], [0, -1, 0], s), back = beamHit([0, 2, 3], [0, 0, -1], s);
  assert.equal(down.point[1], 0);
  assert.ok(Math.abs(out.point[1] + s.set.deck.h) < 0.02, 'beside the deck it falls to the room’s floor');
  assert.ok(Math.abs(back.point[2] - backWallZ(s)) < 0.02);
  const r = s.set.room, end = Math.max(...r.pts.map((p) => p[1]));
  assert.ok(Math.abs(houseFloor(s.set, end) - (r.rake - s.set.deck.h)) < 1e-9);
});

test('damaged and hostile plot files never throw, and never give a bad number', () => {
  let seed = 7; const rnd = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  const junk = [null, undefined, NaN, -1e308, 1e308, '', 'x', '<img src=x onerror=alert(1)>', [], {}, true, -1, [[null]], '__proto__'];
  for (let n = 0; n < 400; n++) {
    const p = plot();
    for (let k = 0; k < 6; k++) { // swap a few values anywhere in the file for nonsense
      let at = p; for (let d = 0; d < 12; d++) { const keys = Object.keys(at), key = keys[rnd(keys.length || 1)]; if (key === undefined) break; if (at[key] && typeof at[key] === 'object' && rnd(4)) { at = at[key]; continue; } at[key] = structuredClone(junk[rnd(junk.length)]); break; }
    }
    const read = JSON.parse(JSON.stringify(p));
    if (checkTemplate(read) || !isPlot(read)) continue;
    const s = applyPlot(show(light('mine', 'Front 1', 401)), read).show;
    if (!s.stage.set) continue;
    assert.ok(buildSet(s.stage.set).pos.every(Number.isFinite), `file ${n}`);
    assert.ok(frontLayout(s.stage.set, s.stage, 900, 500, 430).list.every((o) => [o.x, o.y, o.w].every(Number.isFinite)), `file ${n}`);
    for (const f of s.fixtures) assert.ok(fixturePos(f, s.stage).every(Number.isFinite) && f.address >= 1 && f.address <= 512, `file ${n}`);
  }
});

test('an enormous plot is cut down to something a computer can hold', () => {
  const p = plot();
  p.stage.set.items = Array.from({ length: 20000 }, (_, i) => ({ id: `s${i}`, kind: i % 3 ? 'seats' : 'ramp', x: i % 50, y: i % 3 ? 0 : -1, z: i % 40, w: 200, d: 200, h: 1, gap: 0.3, rows: Array(5000).fill(0) }));
  p.fixtures = Array.from({ length: 20000 }, (_, i) => light(`f${i}`, `L${i}`, 1 + (i % 500)));
  const t = Date.now(), s = applyPlot(show(), p).show, g = buildSet(s.stage.set), top = deckTop(s.stage.set, stageSize(s.stage));
  assert.ok(s.fixtures.length <= 2000 && s.stage.set.items.length <= 1500);
  assert.ok(g.pos.length < 12e6 && top.pos.length < 12e6, `${g.pos.length} ${top.pos.length}`);
  assert.ok(Date.now() - t < 20000, `${Date.now() - t} ms`);
});

test('a picture from the internet in a plot is not fetched', () => {
  const p = plot(); p.stage.backdrop = 'https://example.com/x.png';
  assert.equal(applyPlot(show(), p).show.stage.backdrop, undefined);
});
