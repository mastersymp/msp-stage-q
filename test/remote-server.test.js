'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');
const http = require('http');
const net = require('net');
const WebSocket = require('ws');
const { RemoteServer, cleanCommand } = require('../src/remote-server');

const dir = path.join(__dirname, '..', 'remote');
const get = (port, p) => new Promise((resolve, reject) => {
  http.get({ host: '127.0.0.1', port, path: p }, (res) => { let b = ''; res.on('data', (d) => { b += d; }); res.on('end', () => resolve({ status: res.statusCode, body: b, type: res.headers['content-type'] })); }).on('error', reject);
});
function client(port) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  const msgs = [];
  const waiters = [];
  ws.on('message', (d) => { const m = JSON.parse(String(d)); msgs.push(m); waiters.splice(0).forEach((w) => w()); });
  const next = (pred) => new Promise((resolve) => {
    const check = () => { const m = msgs.find(pred); if (m) { msgs.splice(msgs.indexOf(m), 1); resolve(m); return true; } return false; };
    if (!check()) { const w = () => { if (!check()) waiters.push(w); }; waiters.push(w); }
  });
  const opened = new Promise((r) => ws.on('open', r));
  const closed = new Promise((r) => ws.on('close', (code) => r(code)));
  return { ws, next, opened, closed, send: (o) => ws.send(JSON.stringify(o)) };
}

test('cleanCommand keeps only known commands', () => {
  assert.deepStrictEqual(cleanCommand({ t: 'cmd', cmd: 'go' }), { cmd: 'go' });
  assert.deepStrictEqual(cleanCommand({ cmd: 'fire', id: 'c1' }), { cmd: 'fire', id: 'c1' });
  assert.strictEqual(cleanCommand({ cmd: 'fire' }), null);
  assert.strictEqual(cleanCommand({ cmd: 'deleteShow' }), null);
  assert.strictEqual(cleanCommand({ cmd: 'stop', id: 'x'.repeat(100) }), null);
  assert.strictEqual(cleanCommand(null), null);
});

test('serves the remote page, pairs with the code, relays state and commands', async () => {
  const cmds = [];
  const joins = [];
  const srv = new RemoteServer({ dir, onCommand: (c, from) => cmds.push([c, from]), onClients: (cl, ch) => joins.push(ch) });
  const st = await srv.start({ port: 0, pin: '4821' });
  assert.ok(st.running);
  assert.strictEqual(st.pin, '4821');
  const page = await get(srv.port, '/');
  assert.strictEqual(page.status, 200);
  assert.match(page.body, /StageQ Remote/);
  assert.strictEqual((await get(srv.port, '/../main.js')).status, 404);
  assert.strictEqual((await get(srv.port, '/%2e%2e/package.json')).status, 404);

  // Wrong code: refused.
  const bad = client(srv.port);
  await bad.opened;
  bad.send({ t: 'hello', pin: '0000' });
  assert.strictEqual((await bad.next((m) => m.t === 'denied')).t, 'denied');
  assert.strictEqual(await bad.closed, 4003);

  srv.setState(JSON.stringify({ t: 'state', cues: [{ id: 'a' }] }));
  const ok = client(srv.port);
  await ok.opened;
  // Commands before pairing are ignored.
  ok.send({ t: 'cmd', cmd: 'go' });
  ok.send({ t: 'hello', pin: '4821', name: 'iPad' });
  await ok.next((m) => m.t === 'welcome');
  const first = await ok.next((m) => m.t === 'state');
  assert.deepStrictEqual(first.cues, [{ id: 'a' }]);
  assert.deepStrictEqual(srv.clients().map((c) => c.name), ['iPad']);
  assert.ok(joins.some((j) => j && j.joined === 'iPad'));

  srv.setState(JSON.stringify({ t: 'state', cues: [] }));
  assert.deepStrictEqual((await ok.next((m) => m.t === 'state')).cues, []);

  ok.send({ t: 'cmd', cmd: 'go' });
  ok.send({ t: 'cmd', cmd: 'rm -rf' });
  ok.send({ t: 'cmd', cmd: 'fire', id: 'a' });
  await new Promise((r) => setTimeout(r, 100));
  assert.deepStrictEqual(cmds, [[{ cmd: 'go' }, 'iPad'], [{ cmd: 'fire', id: 'a' }, 'iPad']]);

  ok.ws.close();
  await srv.stop();
  assert.strictEqual(srv.running, false);
});

test('locks out a device after 5 wrong codes', async () => {
  const srv = new RemoteServer({ dir });
  await srv.start({ port: 0, pin: '1111' });
  for (let i = 0; i < 5; i++) {
    const c = client(srv.port); await c.opened; c.send({ t: 'hello', pin: '9999' }); await c.closed;
  }
  const c = client(srv.port); await c.opened; c.send({ t: 'hello', pin: '1111' });
  const m = await c.next((x) => x.t === 'denied');
  assert.match(m.why, /Too many/);
  await srv.stop();
});

test('reports a port that is already in use', async () => {
  const a = new RemoteServer({ dir });
  await a.start({ port: 0, pin: '1234' });
  const b = new RemoteServer({ dir });
  const st = await b.start({ port: a.port, pin: '1234' });
  assert.strictEqual(st.running, false);
  assert.match(st.error, /already in use/);
  await a.stop();
});

test('names network adapters and ranks virtual ones last', () => {
  const { adapterLabel, lanAddresses } = require('../src/remote-server');
  assert.strictEqual(adapterLabel('utun3'), 'VPN');
  assert.strictEqual(adapterLabel('bridge100'), 'Virtual adapter');
  assert.strictEqual(adapterLabel('vEthernet (WSL)'), 'Virtual adapter');
  assert.strictEqual(adapterLabel('Wi-Fi'), 'Wi-Fi');
  const os = require('os');
  const real = os.networkInterfaces;
  os.networkInterfaces = () => ({
    bridge100: [{ family: 'IPv4', address: '192.168.64.1', internal: false }],
    utun4: [{ family: 'IPv4', address: '10.8.0.2', internal: false }],
    en0: [{ family: 'IPv4', address: '192.168.100.218', internal: false }],
  });
  try {
    assert.deepStrictEqual(lanAddresses().map((a) => a.name), ['en0', 'bridge100', 'utun4']);
  } finally { os.networkInterfaces = real; }
});

test('status puts the chosen address first', async () => {
  const srv = new RemoteServer({ dir });
  await srv.start({ port: 0, pin: '1234' });
  const all = srv.status().addrs;
  if (all.length > 1) assert.strictEqual(srv.status(all[1].address).addrs[0].address, all[1].address);
  assert.ok(srv.status().addrs.every((a) => a.url.startsWith('http://')));
  await srv.stop();
});

test('serves StageQ stage drawing files to the remote, and nothing else from the app', async () => {
  const srv = new RemoteServer({ dir, stageDir: path.join(__dirname, '..', 'renderer') });
  await srv.start({ port: 0, pin: '1234' });
  const get = (p) => new Promise((resolve) => http.get({ host: '127.0.0.1', port: srv.port, path: p }, (r) => { let b = ''; r.on('data', (d) => { b += d; }); r.on('end', () => resolve({ code: r.statusCode, type: r.headers['content-type'], body: b })); }));
  const ok = await get('/stage/stage.js');
  assert.strictEqual(ok.code, 200);
  assert.match(ok.type, /javascript/);
  assert.match(ok.body, /export class StageView/);
  // Everything the drawing code imports is served too, or the remote's stage stays blank.
  const todo = ['stage.js'], seen = new Set();
  while (todo.length) {
    const f = todo.pop(); if (seen.has(f)) continue;
    seen.add(f);
    assert.strictEqual((await get(`/stage/${f}`)).code, 200, `${f} is not served to the remote`);
    const src = fs.readFileSync(path.join(__dirname, '..', 'renderer', f), 'utf8');
    for (const m of src.matchAll(/^(?:import|export)[^;]*?from '\.\/([^']+)'/gm)) todo.push(m[1]);
  }
  assert.ok(seen.size > 5);
  assert.strictEqual((await get('/stage/app.js')).code, 404);
  assert.strictEqual((await get('/stage/..%2Fmain.js')).code, 404);
  await srv.stop();
});

test('new remotes get the last stage and frame', async () => {
  const srv = new RemoteServer({ dir });
  await srv.start({ port: 0, pin: '1234' });
  srv.setState('{"t":"state","cues":[]}');
  srv.setState('{"t":"stage","fixtures":[]}', 'stage');
  srv.setState('{"t":"frame","d":"AA=="}', 'frame');
  const ws = new WebSocket(`ws://127.0.0.1:${srv.port}/ws`);
  const got = [];
  await new Promise((resolve) => { ws.on('open', () => ws.send(JSON.stringify({ t: 'hello', pin: '1234' }))); ws.on('message', (m) => { got.push(JSON.parse(String(m)).t); if (got.length === 4) resolve(); }); });
  assert.deepStrictEqual(got, ['welcome', 'state', 'stage', 'frame']);
  ws.close();
  await srv.stop();
});

test('tells two phones with the same name apart, when they press and when they leave', async () => {
  const seen = [];
  const srv = new RemoteServer({ dir, onCommand: (c, from, id) => seen.push([c.cmd, from, id]), onClients: (_list, ch) => { if (ch && ch.left) seen.push(['left', ch.left, ch.id]); } });
  await srv.start({ port: 0, pin: '24681357' });
  const phones = [client(srv.port), client(srv.port)];
  for (const p of phones) { await p.opened; p.send({ t: 'hello', pin: '24681357', name: 'Android phone' }); await p.next((m) => m.t === 'welcome'); }
  for (const p of phones) { p.send({ t: 'cmd', cmd: 'livePress', id: 'b1' }); await new Promise((r) => setTimeout(r, 50)); }
  phones[0].ws.terminate();
  await new Promise((r) => setTimeout(r, 100));
  const [first, second, left] = seen;
  assert.deepStrictEqual([first[1], second[1]], ['Android phone', 'Android phone']);
  assert.notStrictEqual(first[2], second[2]);
  assert.deepStrictEqual(left, ['left', 'Android phone', first[2]]);
  phones[1].ws.terminate();
  await srv.stop();
});

test('remote: pause one cue and tap tempo commands', () => {
  const { cleanCommand } = require('../src/remote-server.js');
  assert.deepEqual(cleanCommand({ cmd: 'pauseCue', id: 'c1' }), { cmd: 'pauseCue', id: 'c1' });
  assert.deepEqual(cleanCommand({ cmd: 'tempo', bpm: 127.94 }), { cmd: 'tempo', bpm: 127.9 });
  assert.equal(cleanCommand({ cmd: 'tempo', bpm: 900 }), null);
  assert.equal(cleanCommand({ cmd: 'tempo', bpm: 'x' }), null);
});

const raw = (port, opts) => new Promise((resolve, reject) => {
  http.get({ host: '127.0.0.1', port, ...opts }, (res) => { res.resume(); res.on('end', () => resolve(res)); }).on('error', reject);
});
const opens = (port, headers) => new Promise((resolve) => {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, { headers });
  ws.on('open', () => { ws.terminate(); resolve(true); });
  ws.on('error', () => resolve(false));
});

test('a new pairing code has 8 numbers and is different each time', async () => {
  const pins = new Set();
  for (let i = 0; i < 5; i++) {
    const srv = new RemoteServer({ dir });
    const st = await srv.start({ port: 0 });
    assert.match(st.pin, /^\d{8}$/);
    pins.add(st.pin);
    await srv.stop();
  }
  assert.ok(pins.size > 1);
});

test('only the remote page itself (or an app) can open a connection', async () => {
  const srv = new RemoteServer({ dir });
  await srv.start({ port: 0, pin: '24681357' });
  const { port } = srv;
  assert.strictEqual(await opens(port, {}), true);
  assert.strictEqual(await opens(port, { Origin: `http://127.0.0.1:${port}` }), true);
  assert.strictEqual(await opens(port, { Origin: 'https://example.com' }), false);
  assert.strictEqual(await opens(port, { Origin: 'http://127.0.0.1:1' }), false);
  assert.strictEqual(await opens(port, { Origin: 'null' }), false);
  await srv.stop();
});

test('odd requests get an answer and the remote keeps working', async () => {
  const srv = new RemoteServer({ dir });
  await srv.start({ port: 0, pin: '24681357' });
  assert.strictEqual((await raw(srv.port, { path: '/%' })).statusCode, 400);
  assert.strictEqual((await raw(srv.port, { path: '/%00' })).statusCode, 400);
  const page = await raw(srv.port, { path: '/' });
  assert.strictEqual(page.headers['x-frame-options'], 'DENY');
  assert.strictEqual(page.headers['x-content-type-options'], 'nosniff');
  const c = client(srv.port);
  await c.opened;
  c.ws.send('null'); c.ws.send('5'); c.ws.send('{'); c.ws.send('[]');
  c.send({ t: 'hello', pin: '24681357', name: 'iPad' });
  await c.next((m) => m.t === 'welcome');
  c.ws.terminate();
  await srv.stop();
});

test('the number of open connections is limited', async () => {
  const srv = new RemoteServer({ dir });
  await srv.start({ port: 0, pin: '24681357' });
  const list = Array.from({ length: 40 }, () => client(srv.port));
  await Promise.all(list.map((c) => c.opened));
  assert.strictEqual(await opens(srv.port, {}), false);
  list[0].ws.close();
  await list[0].closed;
  await new Promise((r) => setTimeout(r, 100));
  assert.strictEqual(await opens(srv.port, {}), true);
  list.forEach((c) => c.ws.terminate());
  await srv.stop();
});

test('turning the remote off never waits for a device', async (t) => {
  const plain = (text) => (port) => new Promise((resolve, reject) => {
    const s = net.connect(port, '127.0.0.1', () => { s.pause(); if (text) s.write(text); resolve(s); });
    s.on('error', reject);
  });
  const paired = async (port) => { const c = client(port); await c.opened; c.send({ t: 'hello', pin: '24681357' }); await c.next((m) => m.t === 'welcome'); return c.ws; };
  const devices = {
    'a spare connection that has sent nothing': plain(''),
    'a request that never finishes': plain('GET / HTTP/1.1\r\nHost: x\r\n'),
    'a paired phone': paired,
  };
  for (const [name, connect] of Object.entries(devices)) {
    await t.test(name, async () => {
      const srv = new RemoteServer({ dir, stageDir: path.join(__dirname, '..', 'renderer') });
      await srv.start({ port: 0, pin: '24681357' });
      const { port, http: server } = srv;
      const device = await connect(port);
      device.on('error', () => {}); // being cut off is expected
      await new Promise((r) => setTimeout(r, 200)); // let the remote notice it
      const off = await Promise.race([srv.stop().then(() => true), new Promise((r) => setTimeout(() => r(false), 2000))]);
      if (!off) server.closeAllConnections(); // so a failure doesn't hang the tests
      assert.ok(off, 'still waiting after 2 s');
      assert.strictEqual(srv.running, false);
      const again = await srv.start({ port, pin: '24681357' }); // the same port is free again
      assert.strictEqual(again.error, '');
      await srv.stop();
    });
  }
});
