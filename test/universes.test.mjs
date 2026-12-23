// More than one DMX universe: addressing, looks, and sending each universe to its own output.
import test from 'node:test';
import assert from 'node:assert';
import dgram from 'node:dgram';
import { createRequire } from 'node:module';
import { dmxIndex, resizeLevels, channelsUsed, nextFreeSlot, planAddresses, patchConflicts, sceneLevels, finalizeFrame, applyTarget } from '../renderer/engine.js';
import { applyEffect } from '../renderer/fx.js';
import { makeTemplate, applyTemplate } from '../renderer/rig-template.js';
const require = createRequire(import.meta.url);
const { DmxRig, planLinks } = require('../src/dmx-rig.js');
const { DmxOutputManager, EnttecProDriver } = require('../src/dmx-output.js');

const par = (id, universe, address) => ({ id, name: id, profile: 'drgb', universe, address });

test('a fixture without a universe (older shows) is on universe 1', () => {
  assert.equal(dmxIndex({ address: 10 }, 0), 9);
  assert.equal(dmxIndex(par('a', 1, 10), 2), 11);
  assert.equal(dmxIndex(par('a', 3, 1), 0), 1024);
});

test('a fixture running off the end of its universe never reaches the next one', () => {
  assert.equal(dmxIndex(par('a', 1, 511), 1), 511);
  assert.equal(dmxIndex(par('a', 1, 511), 2), -1);
  assert.deepEqual(sceneLevels({ values: { a: { 0: 1, 1: 2, 2: 3 } } }, [par('a', 1, 511)]), [[510, 1], [511, 2]]);
});

test('the same address on two universes does not clash, and lights separately', () => {
  const fx = [par('a', 1, 1), par('b', 2, 1)];
  assert.deepEqual(patchConflicts(fx), []);
  assert.equal(patchConflicts([...fx, par('c', 2, 3)]).length, 1);
  const look = new Float32Array(1024);
  applyTarget(look, { levels: sceneLevels({ values: { b: { 0: 255, 1: 200 } } }, fx) }, 1);
  const f = finalizeFrame(look, fx, 0.5, false);
  assert.equal(f.length, 1024);
  assert.equal(f[0], 0); assert.equal(f[512], 128); assert.equal(f[513], 200);
  assert.equal(finalizeFrame(look, fx, 1, true)[512], 0);
  applyEffect(look, { type: 'rainbow', fixtures: ['b'], bpm: 60, beats: 1 }, 0, 1, fx);
  assert.equal(look[1], 0); assert.equal(look[513], 255);
});

test('blackout reaches every universe', () => {
  assert.ok(applyTarget(new Float32Array(1536).fill(200), { blackout: true, levels: [] }, 1).every((v) => v === 0));
});

test('new fixtures fill a universe, then carry on in the next one around what is there', () => {
  const full = Array.from({ length: 127 }, (_, i) => par(`p${i}`, 1, 1 + i * 4)); // 508 channels
  const there = [...full, par('x', 2, 5)];
  assert.equal(channelsUsed(there, 1), 508); assert.equal(channelsUsed(there, 2), 4);
  assert.deepEqual(nextFreeSlot(there, 8, 2), { universe: 2, address: 9 });
  const at = planAddresses(there, 4, 3, { universe: 1, address: 509 }, 2);
  assert.deepEqual(at, [{ universe: 1, address: 509 }, { universe: 2, address: 1 }, { universe: 2, address: 9 }]);
  assert.equal(planAddresses(there, 4, 3, { universe: 1, address: 509 }, 1).length, 1);
});

test('changing the number of universes keeps what is on stage', () => {
  const a = new Float32Array(512).fill(7);
  const b = resizeLevels(a, 1024);
  assert.equal(b.length, 1024); assert.equal(b[511], 7); assert.equal(b[512], 0);
  assert.equal(resizeLevels(b, 512)[511], 7);
});

test('a lighting template carries every universe', () => {
  const show = { fixtures: [par('b', 2, 1)], settings: { output: { type: 'artnet', universe: 0 }, moreOutputs: [{ type: 'artnet', universe: 1 }] } };
  assert.deepEqual(applyTemplate({ settings: {} }, makeTemplate(show)).show.settings.moreOutputs, [{ type: 'artnet', universe: 1 }]);
  const old = makeTemplate({ fixtures: [], settings: { output: { type: 'artnet', universe: 4 } } }); delete old.settings.moreOutputs;
  assert.deepEqual(applyTemplate(show, old).show.settings.moreOutputs, []);
});

test('two outputs of one USB interface share a connection; the same output twice is a clash', () => {
  const usb = (path, usbPort) => ({ type: 'enttec', serialPath: path, usbPort });
  const p = planLinks([usb('/dev/tty.A', 1), usb('/dev/cu.A', 2), usb('/dev/tty.B', 1), usb('/dev/tty.B', 1), { type: 'none' }], 40);
  assert.equal(p.links.size, 2);
  assert.deepEqual([...p.links.values()].map((l) => l.config.ports), [[1, 2], [1]]);
  assert.deepEqual([...p.clashes], [[3, 'Same output as universe 3']]);
  assert.equal(planLinks([{ type: 'artnet', host: 'x', universe: 0 }, { type: 'artnet', host: 'x', universe: 0 }], 40).clashes.size, 1);
});

test('USB packets: one output uses the standard message, two use one message each', () => {
  const a = new Uint8Array(512).fill(1), b = new Uint8Array(512).fill(2);
  const one = new EnttecProDriver('x').packet([a, b]);
  assert.equal(one.length, 518); assert.equal(one[1], 6);
  const two = new EnttecProDriver('x', [1, 2]).packet([a, b]);
  assert.equal(two.length, 1036);
  assert.deepEqual([two[1], two[5], two[519], two[523], two[1035]], [100, 1, 101, 2, 0xe7]);
});

test('an interface that is missing does not take over another universe\'s identical one', () => {
  const ports = [{ path: '/dev/tty.B', name: 'ultraDMX', serialNumber: '' }];
  const cfg = { serialPath: '/dev/tty.A', deviceName: 'ultraDMX' };
  assert.equal(DmxOutputManager.findSameDevice(ports, cfg).path, '/dev/tty.B');
  assert.equal(DmxOutputManager.findSameDevice(ports, cfg, ['/dev/cu.B']), null);
});

test('each universe goes to its own Art-Net universe, and changing one leaves the other running', async () => {
  const rx = dgram.createSocket('udp4');
  await new Promise((r) => rx.bind(6454, '127.0.0.2', r));
  const got = [];
  rx.on('message', (m) => got.push({ u: m.readUInt16LE(14), v: m[18], seq: m[12] }));
  const rig = new DmxRig();
  const net = (universe) => ({ type: 'artnet', host: '127.0.0.2', universe });
  const frame = new Uint8Array(1024); frame[0] = 11; frame[512] = 22;
  rig.setFrame(frame);
  try {
    let st = await rig.configure({ outputs: [net(0), net(1)], rateHz: 40 });
    assert.equal(st.connected, true); assert.equal(st.outputs.length, 2);
    await new Promise((r) => setTimeout(r, 250));
    assert.ok(got.some((x) => x.u === 0 && x.v === 11) && got.some((x) => x.u === 1 && x.v === 22));
    assert.ok(!got.some((x) => x.v !== (x.u ? 22 : 11)));
    got.length = 0;
    st = await rig.configure({ outputs: [net(0), net(5)], rateHz: 40 });
    await new Promise((r) => setTimeout(r, 200));
    const first = got.filter((x) => x.u === 0);
    assert.ok(first.length > 5 && first.every((x) => x.v === 11), 'universe 1 never blinks');
    assert.equal(got.filter((x) => x.u === 1).at(-1).v, 0); // the one that went away is left dark
    assert.ok(got.some((x) => x.u === 5 && x.v === 22));
    // one missing interface: that universe says so, the other one keeps going
    st = await rig.configure({ outputs: [net(0), { type: 'enttec', serialPath: '/dev/nope', deviceName: 'ultraDMX' }], rateHz: 40 });
    assert.equal(st.connected, false); assert.equal(st.error, 'Not connected'); assert.equal(st.deviceName, 'ultraDMX');
    assert.equal(st.outputs[0].connected, true); assert.equal(st.outputs[1].connected, false);
    // a show with fewer universes: nothing left over
    rig.setFrame(new Uint8Array(512));
    st = await rig.configure({ outputs: [{ type: 'none' }] });
    assert.equal(st.type, 'none'); assert.equal(rig.links.size, 0);
  } finally { await rig.disconnect(); await rig.stopDriver(); rx.close(); }
});

test('an interface that was standing in for a missing one is given up when another universe is set to use it', async () => {
  const list = DmxOutputManager.listSerialPorts, proto = EnttecProDriver.prototype, { open, close, send } = proto;
  const inUse = new Map();
  DmxOutputManager.listSerialPorts = async () => [{ path: '/dev/tty.B', name: 'ultraDMX', serialNumber: '' }];
  proto.open = async function () { if (inUse.has(this.path)) throw new Error('locked'); inUse.set(this.path, this); };
  proto.close = async function () { inUse.delete(this.path); };
  proto.send = () => {};
  const rig = new DmxRig();
  const usb = (p) => ({ type: 'enttec', serialPath: p, deviceName: 'ultraDMX' });
  try {
    assert.equal((await rig.configure({ outputs: [usb('/dev/tty.A')], rateHz: 40 })).connected, true); // on B's port
    const st = await rig.configure({ outputs: [usb('/dev/tty.A'), usb('/dev/tty.B')], rateHz: 40 });
    assert.deepEqual(st.outputs.map((o) => o.connected), [false, true]);
  } finally { await rig.disconnect(); await rig.stopDriver(); DmxOutputManager.listSerialPorts = list; Object.assign(proto, { open, close, send }); }
});

test('an interface name that comes in after connecting is shown, without reconnecting', async () => {
  const list = DmxOutputManager.listSerialPorts, proto = EnttecProDriver.prototype, { open, close, send } = proto;
  let name = 'USB Serial Device', opened = 0;
  DmxOutputManager.listSerialPorts = async () => [{ path: 'COM8', name, serialNumber: '' }];
  proto.open = async () => { opened++; }; proto.close = async () => {}; proto.send = () => {};
  const rig = new DmxRig();
  try {
    assert.equal((await rig.configure({ outputs: [{ type: 'enttec', serialPath: 'COM8' }], rateHz: 40 })).deviceName, 'USB Serial Device');
    name = 'DMXking ultraDMX Micro';
    const st = await rig.updateNames();
    assert.equal(st.deviceName, name); assert.equal(st.connected, true); assert.equal(opened, 1);
  } finally { await rig.disconnect(); await rig.stopDriver(); DmxOutputManager.listSerialPorts = list; Object.assign(proto, { open, close, send }); }
});

test('Bluetooth links are left out of the list, except one that is saved or in use', () => {
  const rig = new DmxRig();
  const ports = [{ path: 'COM3', bluetooth: true }, { path: 'COM5', bluetooth: true }, { path: 'COM6', bluetooth: true }, { path: 'COM7', bluetooth: false }];
  const shown = () => rig.portsToShow(ports).map((p) => p.path);
  assert.deepEqual(shown(), ['COM7']);
  rig.outputs = [{ type: 'none' }, { type: 'none', serialPath: 'COM5' }]; // saved, even while switched off
  assert.deepEqual(shown(), ['COM5', 'COM7']);
  rig.links.set('usb COM5', { mgr: { config: { serialPath: 'COM6' } } }); // found again on another port
  assert.deepEqual(shown(), ['COM5', 'COM6', 'COM7']);
});

test('quitting waits for the last frame, the USB port and any look at the ports', async () => {
  const mgr = new DmxOutputManager(), log = [];
  const later = (ms, what, cb) => setTimeout(() => { log.push(what); cb(); }, ms);
  const drv = new EnttecProDriver('/dev/x');
  drv.port = {
    isOpen: true,
    write: (_b, cb) => cb(),
    drain: (cb) => later(120, 'sent', cb),
    close(cb) { this.isOpen = false; later(40, 'closed', cb); },
  };
  mgr.driver = drv;
  const rig = new DmxRig(() => mgr);
  rig.links.set('usb x', { config: {}, uses: [], mgr });
  let connected = false;
  rig.run(() => new Promise((r) => setTimeout(() => { connected = true; r(); }, 250)));
  await rig.shutdown();
  assert.deepEqual(log, ['sent', 'closed']);
  assert.equal(connected, true);
});

test('quitting is not held up for good by an interface that never answers', async () => {
  const mgr = new DmxOutputManager();
  const drv = new EnttecProDriver('/dev/x');
  drv.port = { isOpen: true, write() {}, drain() {}, close() {} };
  mgr.driver = drv;
  const rig = new DmxRig(() => mgr);
  rig.links.set('usb x', { config: {}, uses: [], mgr });
  rig.run(() => new Promise(() => {}));
  const t = Date.now();
  await rig.shutdown(700);
  assert.ok(Date.now() - t < 1200);
});
