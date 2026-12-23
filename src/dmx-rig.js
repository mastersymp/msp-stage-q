// Every DMX universe of a show and where each one goes. outputs[0] is universe 1, outputs[1] is
// universe 2, and so on. Each output gets its own DmxOutputManager (its own connection, refresh
// loop and reconnecting), except that two universes on one two-output USB interface share one.
'use strict';

const { DmxOutputManager, portsListed, settled } = require('./dmx-output');
const { portKey } = require('./usb-names');

const usbPortOf = (o) => (Number(o.usbPort) === 2 ? 2 : 1);

// What an output physically is, so two universes can't be sent to the same place.
function placeOf(o, i) {
  if (o.type === 'enttec') return o.serialPath ? `usb ${portKey(o.serialPath)}` : `usb? ${i}`;
  if (o.type === 'artnet') return `artnet ${o.host || '255.255.255.255'} ${Number(o.universe) || 0}`;
  if (o.type === 'sacn') return `sacn ${o.host || ''} ${Number(o.universe) || 1}`;
  return '';
}

// Work out the connections for a list of outputs: { links: Map(place -> { config, uses: [{ u, port }] }), clashes }.
function planLinks(outputs, rateHz) {
  const links = new Map(), clashes = new Map();
  outputs.forEach((o, u) => {
    const place = placeOf(o || {}, u);
    if (!place) return;
    const port = o.type === 'enttec' ? usbPortOf(o) : 1;
    const link = links.get(place);
    const other = link && link.uses.find((x) => x.port === port);
    if (other) { clashes.set(u, `Same output as universe ${other.u + 1}`); return; }
    if (link) link.uses.push({ u, port });
    else links.set(place, { config: { ...o, rateHz }, uses: [{ u, port }] });
  });
  for (const link of links.values()) link.config.ports = link.uses.map((x) => x.port).sort();
  return { links, clashes };
}

// The settings that need a new connection when they change (a device's saved name doesn't).
const linkKey = (c) => JSON.stringify([c.type, c.type === 'enttec' ? c.serialPath : [c.host, Number(c.universe) || 0], c.ports, c.rateHz]);

class DmxRig {
  constructor(makeManager = () => new DmxOutputManager()) {
    this.makeManager = makeManager;
    this.outputs = [{ type: 'none' }];
    this.links = new Map(); // place -> { config, uses, mgr }
    this.clashes = new Map();
    this.frame = new Uint8Array(512);
    this.queue = Promise.resolve(); // connecting and the unplugged check take turns
    this.watchTimer = null;
  }

  run(job) {
    const p = this.queue.then(job);
    this.queue = p.catch(() => {});
    return p;
  }

  // Connect to { outputs, rateHz }. Universes that are already connected with the same settings
  // carry on untouched, unless `force` (Reconnect).
  configure({ outputs, rateHz, force } = {}) { return this.run(() => this.connect(outputs || [], rateHz, force)); }

  async connect(outputs, rateHz, force) {
    this.outputs = outputs.length ? outputs : [{ type: 'none' }];
    const plan = planLinks(this.outputs, rateHz);
    const old = this.links;
    const todo = [], closing = [];
    for (const [place, link] of plan.links) {
      const was = old.get(place);
      link.mgr = was ? was.mgr : this.makeManager();
      // It may have found its interface on another port, which another universe has now been given.
      const at = link.config.type === 'enttec' && was ? `usb ${portKey(was.mgr.config.serialPath)}` : place;
      const inTheWay = at !== place && plan.links.has(at);
      if (was && !force && !inTheWay && was.mgr.status().connected && linkKey(was.config) === linkKey(link.config)) continue;
      todo.push(link);
    }
    for (const [place, was] of old) if (!plan.links.has(place)) closing.push(was.mgr.stopDriver());
    this.links = plan.links;
    this.clashes = plan.clashes;
    for (const link of this.links.values()) {
      link.mgr.reserved = () => [...this.links.values()].filter((x) => x !== link && x.config.type === 'enttec').map((x) => x.config.serialPath);
    }
    this.pushFrame();
    // Let go of every interface that's changing before opening any.
    await Promise.all([...closing, ...todo.map((link) => link.mgr.stopDriver())]);
    await Promise.all(todo.map((link) => link.mgr.configure(link.config)));
    return this.status();
  }

  // data: 512 channels per universe, one after another.
  setFrame(data) { this.frame = data; this.pushFrame(); }
  pushFrame() {
    for (const link of this.links.values()) {
      for (const { u, port } of link.uses) link.mgr.setFrame(this.frame.subarray(u * 512, u * 512 + 512), port);
    }
  }

  stopDriver() { return Promise.all([...this.links.values()].map((l) => l.mgr.stopDriver())); }

  // Before the app quits: let go of every interface and wait until that's done. Quitting while the
  // USB code is still busy makes macOS report a crash. Never holds the app up longer than `ms`.
  shutdown(ms = 2000) {
    this.stopWatch();
    this.closed = true;
    return settled((async () => {
      await this.stopDriver();
      await this.queue; // a connection that was being made just now...
      await this.stopDriver(); // ...has to be let go too
      await portsListed();
    })(), ms);
  }

  disconnect() {
    return this.run(() => {
      for (const l of this.links.values()) l.mgr.disconnect();
      return this.status();
    });
  }

  // onChange(status) when a USB interface goes away or comes back.
  startWatch(onChange, everyMs = 3000) {
    if (this.watchTimer) return;
    let busy = false;
    this.watchTimer = setInterval(() => {
      if (busy) return;
      busy = true;
      this.run(() => this.watchOnce(onChange)).catch(() => {}).then(() => { busy = false; });
    }, everyMs);
  }
  // The ports to offer: no Bluetooth links, except one the show has saved or that's in use.
  portsToShow(ports) {
    const keep = new Set([...this.outputs.map((o) => o && o.serialPath), ...[...this.links.values()].map((l) => l.mgr.config.serialPath)]);
    return ports.filter((p) => !p.bluetooth || keep.has(p.path));
  }

  // An interface's name came in (see DmxOutputManager.namesFound).
  updateNames() {
    return this.run(async () => {
      for (const l of this.links.values()) if (!this.closed) await l.mgr.updateName();
      return this.status();
    });
  }
  stopWatch() { if (this.watchTimer) clearInterval(this.watchTimer); this.watchTimer = null; }
  async watchOnce(onChange) {
    let list = null; // look at the USB ports once for all of them
    const listPorts = () => (list = list || DmxOutputManager.listSerialPorts({ names: false }));
    for (const l of this.links.values()) await l.mgr.watchOnce(() => { if (onChange) onChange(this.status()); }, listPorts);
  }

  // The whole rig in one line (as with a single output), plus each universe under `outputs`.
  status() {
    const outputs = this.outputs.map((o, u) => {
      const type = (o && o.type) || 'none';
      if (this.clashes.has(u)) return { type, connected: false, error: this.clashes.get(u), deviceName: o.deviceName || '' };
      const link = [...this.links.values()].find((l) => l.uses.some((x) => x.u === u));
      if (!link) return { type: 'none', connected: false, error: null, deviceName: '' };
      const st = link.mgr.status();
      return { type, connected: st.connected, error: st.error, deviceName: st.deviceName, manualOff: st.manualOff, framesSent: st.framesSent, config: o };
    });
    const used = outputs.filter((x) => x.type !== 'none');
    const bad = used.find((x) => !x.connected);
    const main = bad || used[0] || outputs[0];
    return { ...main, connected: used.length > 0 && !bad, outputs };
  }
}

module.exports = { DmxRig, planLinks };
