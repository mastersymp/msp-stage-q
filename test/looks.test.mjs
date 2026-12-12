import test from 'node:test';
import assert from 'node:assert/strict';
import { TYPES, SHAPES, guessType, lookKind, goboIndex, GOBOS } from '../renderer/looks.js';

test('every type has a name, a look and a beam angle', () => {
  for (const [k, t] of Object.entries(TYPES)) {
    assert.ok(t.name && t.kind && t.half > 0, k);
    assert.equal(SHAPES[k], t.name);
  }
});

test('library categories pick the right type', () => {
  const lib = (cat, name = 'X', channels = ['Dimmer']) => guessType({ name, channels, model: { name, cat } });
  assert.equal(lib(['Laser']), 'laser');
  assert.equal(lib(['Hazer']), 'hazer');
  assert.equal(lib(['Smoke']), 'hazer');
  assert.equal(lib(['Flower']), 'flower');
  assert.equal(lib(['Effect']), 'flower');
  assert.equal(lib(['Strobe']), 'strobe');
  assert.equal(lib(['Pixel Bar']), 'pixel');
  assert.equal(lib(['Matrix']), 'pixel');
  assert.equal(lib(['Blinder']), 'blinder');
  assert.equal(lib(['Color Changer']), 'par');
  assert.equal(lib(['Color Changer'], 'LED Bar 240'), 'bar');
  assert.equal(lib(['Scanner'], 'S', ['Pan', 'Tilt']), 'scanner');
  assert.equal(lib(['Moving Head'], 'Spot 230', ['Pan', 'Tilt', 'Gobo Wheel']), 'mover');
  assert.equal(lib(['Moving Head'], 'Beam 7R', ['Pan', 'Tilt', 'Gobo Wheel']), 'moverbeam');
  assert.equal(lib(['Moving Head'], 'Wash 19', ['Pan', 'Tilt', 'Red', 'Green', 'Blue']), 'moverwash');
  assert.equal(guessType({ name: 'Par 1', profile: 'rgb', channels: ['Red', 'Green', 'Blue'] }), 'par');
  assert.equal(guessType({ name: 'Dimmer 1', profile: 'dimmer', channels: ['Dimmer'] }), 'blinder');
  assert.equal(guessType({ name: 'Mover 1', profile: 'mover', channels: ['Pan', 'Tilt', 'Dimmer'] }), 'moverwash');
});

test('spots show the gobo when one is in', () => {
  assert.equal(lookKind('mover', { gobo: 0 }), 'spot');
  assert.equal(lookKind('mover', { gobo: 3 }), 'gobo');
  assert.equal(lookKind('par', { gobo: 3 }), 'wash');
  assert.equal(lookKind('moverbeam', { gobo: 3 }), 'beam');
});

test('gobo wheel values', () => {
  assert.equal(goboIndex(0), 0);
  assert.equal(goboIndex(7), 0);
  assert.ok(goboIndex(20) >= 1);
  assert.ok(goboIndex(255) <= GOBOS.length);
  const ranges = [[0, 9, 'Open'], [10, 19, 'Gobo 1'], [20, 29, 'Gobo 2'], [30, 255, 'Gobo 2 shake']];
  assert.equal(goboIndex(5, ranges), 0);
  assert.equal(goboIndex(25, ranges), 2);
  assert.equal(goboIndex(100, ranges), 2);
});
