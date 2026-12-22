// The on-screen test rig: one of each kind of light, all on universe 1. Fixtures carry their own
// channel list, so they don't depend on the fixture library. They are patched left to right, because
// effects run along the lights in patch order (chases go by where the lights are on the stage).
const PAR = {
  profile: 'library', model: { manufacturer: 'Test', name: 'RGB Par', mode: '7ch', key: '', cat: ['Color Changer'] },
  channels: ['Dimmer', 'Red', 'Green', 'Blue', 'Strobe', 'Mode', 'Speed'],
  ranges: { 4: [[0, 7, 'No flash'], [8, 255, 'Strobe slow to fast']], 5: [[0, 10, 'Manual (DMX colour)'], [11, 210, 'Built-in programmes'], [211, 255, 'Sound active']] },
};
const BAR = {
  profile: 'library', model: { manufacturer: 'Test', name: 'Light Bar (4 sections)', mode: '18ch', key: '', cat: ['Pixel Bar'] }, beamDeg: 35,
  channels: ['Dimmer', 'Strobe', ...Array(4).fill(['Red', 'Green', 'Blue', 'White']).flat()],
  ranges: { 1: [[0, 9, 'No flash'], [10, 255, 'Strobe slow to fast']] },
};
const MOVER = { profile: 'mover', ranges: { 7: [[0, 9, 'Shutter open'], [10, 255, 'Strobe slow to fast']] } };
const make = (id, name, kind, universe, address, stage) => ({ id, name, ...structuredClone(kind), universe, address, stage: { angle: 0, beam: 1, ...stage } });
const truss = { truss: 'tr', mount: 'hang', y: 0.15 };

export const MAIN_RIG = [
  make('bar-1', 'Bar 1', BAR, 1, 1, { x: 0.3, y: 0.92, shape: 'pixel' }),
  make('bar-2', 'Bar 2', BAR, 1, 19, { x: 0.7, y: 0.92, shape: 'pixel' }),
  ...[0.22, 0.4, 0.6, 0.78].map((x, i) => make(`par-${i + 1}`, `Par ${i + 1}`, PAR, 1, 41 + i * 10, { ...truss, x, shape: 'par' })),
  ...[0.09, 0.91].map((x, i) => make(`up-${i + 1}`, `Uplight ${i + 1}`, { profile: 'rgbwauv' }, 1, 81 + i * 10, { x, y: 0.9, shape: 'par' })),
  ...[0.31, 0.69].map((x, i) => make(`mover-${i + 1}`, `Mover ${i + 1}`, MOVER, 1, 101 + i * 10, { ...truss, x, shape: 'moverbeam' })),
  make('spot', 'Dimmer', { profile: 'dimmer' }, 1, 121, { ...truss, x: 0.5, shape: 'par' }),
].sort((a, b) => a.stage.x - b.stage.x);
// The same four addresses on two universes, so a light that gets the wrong universe shows it at once.
export const TWO_UNIVERSES = [1, 2].flatMap((u) => [0, 1, 2, 3].map((i) => make(`u${u}-par-${i + 1}`, `U${u} Par ${i + 1}`, PAR, u, 1 + i * 10,
  { ...truss, x: (u === 1 ? 0.12 : 0.58) + i * 0.1, shape: 'par' })));

export const STAGE = {
  background: '#0e0e0b', floor: 0.86, showLabels: true, haze: 0.6, realistic: true, wall: '#2a2a30', floorTone: '#3a3833', ambient: 0.04, backdrop: '',
  size: { w: 12, d: 8, h: 6 }, trusses: [{ id: 'tr', type: 'box', x: 0.5, y: 0.12, z: 0.3, len: 11, rot: 0, size: 0.3, h: 4.8 }], labels: [],
};
