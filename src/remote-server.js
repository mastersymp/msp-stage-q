'use strict';
// Remote control over WiFi / LAN. StageQ serves a small web page (remote/) that any
// tablet or phone on the same network opens in its browser. The page talks to us over
// a WebSocket: we send it the cue list and what is playing, it sends back commands
// (GO, stop, panic...). A pairing code keeps other people on the network out.

const crypto = require('crypto');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { WebSocketServer } = require('ws');

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' };

// Commands a remote may send. Anything else is ignored.
const COMMANDS = new Set(['go', 'stopAll', 'stopCue', 'endLoop', 'pause', 'panic', 'house', 'blackout', 'standbyUp', 'standbyDown', 'standby', 'fire', 'stop', 'livePress', 'liveRelease', 'releaseLive', 'pauseCue', 'tempo']);

function cleanCommand(msg) {
  if (!msg || typeof msg !== 'object' || !COMMANDS.has(msg.cmd)) return null;
  const out = { cmd: msg.cmd };
  if (msg.id != null) {
    const id = String(msg.id);
    if (id.length > 64) return null;
    out.id = id;
  }
  if (['standby', 'fire', 'stop', 'livePress', 'liveRelease'].includes(out.cmd) && !out.id) return null;
  if (out.cmd === 'tempo') {
    const bpm = Number(msg.bpm);
    if (!Number.isFinite(bpm) || bpm < 20 || bpm > 300) return null;
    out.bpm = Math.round(bpm * 10) / 10;
  }
  return out;
}

// Friendly adapter names ("Wi-Fi", "Ethernet", "USB 10/100 LAN") for macOS device names (en0...).
// Windows already names its adapters that way. Looked up once, in the background.
const PORT_NAMES = {};
if (process.platform === 'darwin') {
  try {
    require('child_process').execFile('networksetup', ['-listallhardwareports'], { timeout: 4000 }, (err, out) => {
      if (err || !out) return;
      let port = '';
      for (const line of String(out).split('\n')) {
        const m = /^Hardware Port:\s*(.+)$/.exec(line.trim());
        if (m) { port = m[1]; continue; }
        const d = /^Device:\s*(\S+)/.exec(line.trim());
        if (d && port) PORT_NAMES[d[1]] = port;
      }
    });
  } catch {}
}

// Adapters a tablet can't normally reach: VPNs, virtual machines, Docker, AirDrop, hotspot bridges.
const VIRTUAL = /^(utun|tun|tap|ppp|ipsec|gif|stf|awdl|llw|bridge|vmnet|vnic|vboxnet|veth|docker|br-|virbr|zt|tailscale|wg|anpi|ap\d)|vethernet|virtual|vmware|hyper-v|loopback|tailscale|zerotier|vpn/i;

function adapterLabel(name) {
  const friendly = PORT_NAMES[name];
  if (friendly) return friendly;
  if (VIRTUAL.test(name)) return /^utun|^ipsec|^ppp|^wg|vpn|tailscale|zerotier/i.test(name) ? 'VPN' : 'Virtual adapter';
  if (/^(wl|wi-?fi|wlan)/i.test(name)) return 'Wi-Fi';
  if (/^(eth|en|ethernet)/i.test(name)) return 'Network';
  return '';
}

// IPv4 addresses a tablet could reach us on (WiFi / Ethernet), best guess first.
function lanAddresses() {
  const list = [];
  for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
    for (const a of addrs || []) {
      if (a.family !== 'IPv4' && a.family !== 4) continue;
      if (a.internal || a.address.startsWith('169.254.')) continue;
      list.push({ name, label: adapterLabel(name), address: a.address, virtual: VIRTUAL.test(name) });
    }
  }
  const rank = (x) => (x.virtual ? 4 : 0) + (/^(en|eth|wl|wi-?fi|ethernet)/i.test(x.name) ? 0 : 1) + (/^(192\.168|10\.|172\.(1[6-9]|2\d|3[01]))/.test(x.address) ? 0 : 2);
  return list.sort((a, b) => rank(a) - rank(b));
}

// StageQ's own stage drawing code, served to the remote so its stage view matches StageQ exactly.
const STAGE_FILES = new Set(['stage.js', 'engine.js', 'aim.js', 'truss.js', 'looks.js', 'tempo.js', 'set-front.js', 'stage-set.js', 'beam-layout.js']);

const randomPin = () => String(crypto.randomInt(10000000, 100000000)); // 8 numbers

const MAX_CONNECTIONS = 40; // tablets, phones and pages waiting to pair, all together

// A browser says which page opened the connection. Only our own page (served from this same
// address) may; other apps don't send an origin, and still need the pairing code.
function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try { return new URL(origin).host === String(req.headers.host || '').toLowerCase(); } catch { return false; }
}

class RemoteServer {
  constructor({ dir, stageDir, onCommand, onClients, log }) {
    this.dir = dir;
    this.stageDir = stageDir || '';
    this.stage = null; // last fixtures + stage JSON
    this.frame = null; // last DMX frame JSON
    this.onCommand = onCommand || (() => {});
    this.onClients = onClients || (() => {});
    this.log = log || (() => {});
    this.http = null;
    this.wss = null;
    this.port = 0;
    this.pin = '';
    this.state = null; // last JSON string from the show
    this.fails = new Map(); // ip -> { n, until }
    this.joined = 0; // counts remotes, to tell apart two with the same name
    this.error = '';
  }

  get running() { return !!this.http; }

  clients() {
    if (!this.wss) return [];
    return [...this.wss.clients].filter((c) => c.authed).map((c) => ({ name: c.deviceName || 'Remote', address: c.address }));
  }

  // prefer: the address the person picked for the QR code (if this computer still has it).
  status(prefer) {
    const addrs = lanAddresses();
    const i = prefer ? addrs.findIndex((a) => a.address === prefer) : -1;
    if (i > 0) addrs.unshift(addrs.splice(i, 1)[0]);
    const list = this.running ? addrs.map((a) => ({ ...a, url: `http://${a.address}:${this.port}/` })) : [];
    return { running: this.running, port: this.port, pin: this.pin, urls: list.map((a) => a.url), addrs: list, clients: this.clients(), error: this.error };
  }

  async start({ port = 8640, pin } = {}) {
    await this.stop();
    this.pin = /^\d{4,8}$/.test(String(pin || '')) ? String(pin) : randomPin();
    this.error = '';
    const server = http.createServer((req, res) => this.serve(req, res));
    const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });
    server.on('upgrade', (req, socket, head) => {
      if (!/^\/ws(\?|$)/.test(req.url) || !sameOrigin(req) || wss.clients.size >= MAX_CONNECTIONS) { socket.destroy(); return; }
      wss.handleUpgrade(req, socket, head, (ws) => this.connect(ws, req));
    });
    try {
      await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(Number.isInteger(Number(port)) ? Number(port) : 8640, '0.0.0.0', () => { server.off('error', reject); resolve(); });
      });
    } catch (e) {
      this.error = e.code === 'EADDRINUSE' ? `Port ${port} is already in use. Pick another port.` : String(e.message || e);
      this.log('warn', `could not start: ${this.error}`);
      return this.status();
    }
    server.on('error', (e) => this.log('warn', `server error: ${e.message}`));
    this.http = server;
    this.wss = wss;
    this.port = server.address().port;
    this.log('info', `remote on port ${this.port}`);
    // Keep dead connections (a tablet that went to sleep) from piling up.
    this.ping = setInterval(() => {
      for (const ws of wss.clients) {
        if (ws.alive === false) { ws.terminate(); continue; }
        ws.alive = false;
        try { ws.ping(); } catch { /* */ }
      }
    }, 10000);
    return this.status();
  }

  async stop() {
    clearInterval(this.ping);
    if (this.wss) { for (const ws of this.wss.clients) ws.terminate(); this.wss.close(); }
    // Cut every connection too: close() alone waits for ones that never send anything (browsers open
    // spare ones) or never finish, so the remote would never turn off.
    if (this.http) await new Promise((r) => { this.http.close(() => r()); this.http.closeAllConnections(); });
    const had = this.running;
    this.http = null; this.wss = null; this.port = 0;
    if (had) { this.log('info', 'remote off'); this.onClients(this.clients()); }
  }

  serve(req, res) {
    let p;
    try { p = decodeURIComponent(String(req.url || '/').split('?')[0]); } catch { p = '\0'; }
    if (p.includes('\0')) { res.writeHead(400); res.end(); return; }
    if (p === '/' || p === '') p = '/index.html';
    let file;
    const m = /^\/stage\/([a-z0-9-]+\.js)$/.exec(p);
    if (m) {
      if (!this.stageDir || !STAGE_FILES.has(m[1]) || req.method !== 'GET') { res.writeHead(404); res.end(); return; }
      file = path.join(this.stageDir, m[1]);
    } else {
      file = path.normalize(path.join(this.dir, p));
      if (!file.startsWith(this.dir + path.sep) || req.method !== 'GET') { res.writeHead(404); res.end(); return; }
    }
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); res.end('Not found'); return; }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' });
      res.end(data);
    });
  }

  connect(ws, req) {
    const ip = String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
    ws.address = ip;
    ws.alive = true;
    ws.on('pong', () => { ws.alive = true; });
    const send = (o) => { try { ws.send(typeof o === 'string' ? o : JSON.stringify(o)); } catch { /* */ } };
    const timer = setTimeout(() => { if (!ws.authed) ws.close(4001, 'no pairing code'); }, 15000);
    ws.on('message', (raw) => {
      let msg;
      try { msg = JSON.parse(String(raw)); } catch { return; }
      if (!msg || typeof msg !== 'object') return;
      if (!ws.authed) {
        if (msg.t !== 'hello') return;
        const f = this.fails.get(ip);
        if (f && f.until > Date.now()) { send({ t: 'denied', why: 'Too many wrong codes. Wait a minute and try again.' }); ws.close(4003); return; }
        if (String(msg.pin || '') !== this.pin) {
          const n = (f ? f.n : 0) + 1;
          if (this.fails.size > 1000) for (const [k, v] of this.fails) if (v.until < Date.now()) this.fails.delete(k);
          this.fails.set(ip, { n, until: n >= 5 ? Date.now() + 60000 : 0 });
          if (n === 5) this.log('warn', `5 wrong pairing codes from ${ip}`);
          send({ t: 'denied', why: 'Wrong pairing code. It is in StageQ under Settings, Remote control.' });
          ws.close(4003);
          return;
        }
        this.fails.delete(ip);
        clearTimeout(timer);
        ws.authed = true;
        ws.deviceName = String(msg.name || 'Remote').slice(0, 40);
        ws.remoteId = ++this.joined;
        send({ t: 'welcome' });
        if (this.state) send(this.state);
        if (this.stage) send(this.stage);
        if (this.frame) send(this.frame);
        this.log('info', `remote connected: ${ws.deviceName} (${ip})`);
        this.onClients(this.clients(), { joined: ws.deviceName });
        return;
      }
      if (msg.t === 'cmd') {
        const c = cleanCommand(msg);
        if (c) this.onCommand(c, ws.deviceName, ws.remoteId);
      }
    });
    ws.on('close', () => {
      clearTimeout(timer);
      if (ws.authed) { this.log('info', `remote left: ${ws.deviceName}`); this.onClients(this.clients(), { left: ws.deviceName, id: ws.remoteId }); }
    });
    ws.on('error', () => {});
  }

  // Called by the show window with the whole state as a JSON string.
  // kind: 'state' (cue list + what's playing), 'stage' (fixtures + stage layout) or 'frame' (DMX levels).
  setState(json, kind = 'state') {
    const key = kind === 'stage' ? 'stage' : kind === 'frame' ? 'frame' : 'state';
    if (typeof json !== 'string' || json === this[key]) return;
    this[key] = json;
    if (!this.wss) return;
    for (const ws of this.wss.clients) if (ws.authed && ws.readyState === 1) ws.send(json);
  }
}

module.exports = { RemoteServer, cleanCommand, lanAddresses, adapterLabel, randomPin };
