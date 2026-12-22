// Checks the installed Store package from the outside (started by store/test-package.ps1 with a
// debugging port): Store mode, USB list, DMX out, remote control, saving, backups and playback.
import fs from 'node:fs';
import path from 'node:path';
import dgram from 'node:dgram';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const WebSocket = require('ws');
const { version } = require('../package.json');
const { stable } = require('../channels.json');

const OUT = process.env.STORE_TEST_OUT || '.';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (name, ok, info = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${info}`); if (!ok) failed++; };

async function connect() {
  for (let i = 0; i < 60; i++) {
    try {
      const page = (await (await fetch('http://127.0.0.1:9333/json')).json()).find((t) => t.type === 'page');
      if (page) return new WebSocket(page.webSocketDebuggerUrl);
    } catch { /* still starting */ }
    await sleep(1000);
  }
  throw new Error('StageQ did not start');
}
const ws = await connect();
await new Promise((r, j) => { ws.once('open', r); ws.once('error', j); });
let n = 0; const waiting = new Map();
ws.on('message', (m) => { const d = JSON.parse(m); const w = waiting.get(d.id); if (w) { waiting.delete(d.id); w(d); } });
const send = (method, params = {}) => new Promise((r) => { const id = ++n; waiting.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const js = async (expression) => {
  const { result, error } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (error || result.exceptionDetails) throw new Error(error ? error.message : result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  return result.result.value;
};
const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(OUT, `${name}.png`), Buffer.from(r.result.data, 'base64')); };

try {
  for (let i = 0; i < 60 && !(await js('!!(window.__msp && window.__msp.audio)').catch(() => false)); i++) await sleep(500);
  await sleep(5000);
  await js(`document.querySelector('#help-close')?.click()`);
  const about = await js(`({ store: window.msp.store, version: window.msp.version })`);
  check('knows it is the Store version', about.store === true && about.version === version, JSON.stringify(about));
  const upd = await js(`(async () => ({ latest: await window.msp.latestRelease(false), install: await window.msp.installUpdate(false), beta: window.__msp.isBeta() }))()`);
  check('the in-app updater is off', /Microsoft Store/.test(upd.latest.error) && /Microsoft Store/.test(upd.install.error), JSON.stringify(upd));
  check('the Beta label is right for this version', upd.beta === (version !== stable), JSON.stringify({ version, stable, beta: upd.beta }));

  // The USB code is a compiled module: an answer (even an empty list) means it loaded inside the package.
  const ports = await js(`window.msp.listSerialPorts().then((p) => ({ ok: Array.isArray(p), n: p.length, names: p.map((x) => x.path) }), (e) => ({ ok: false, error: String(e) }))`);
  check('USB interfaces can be listed', ports.ok, JSON.stringify(ports));

  await js(`document.querySelector('#start [data-act="demo"]').click()`);
  let ready = false;
  for (let i = 0; i < 120 && !ready; i++) { await sleep(500); ready = await js(`(() => { const c = window.__msp.S.show.cues; return c.length > 5 && c.filter((x) => x.type === 'audio').every((x) => x.duration); })()`); }
  check('the demo show and its songs load from inside the package', ready);

  const rx = dgram.createSocket('udp4'); let packets = 0, lit = false;
  rx.on('message', (m) => { if (m.toString('latin1', 0, 7) === 'Art-Net') { packets++; if (m.subarray(18).some((v) => v > 0)) lit = true; } });
  await new Promise((r) => rx.bind(6454, '127.0.0.1', r));
  await js(`(() => { const m = window.__msp, S = m.S; m.mutate(() => { S.show.settings.output = { ...S.show.settings.output, type: 'artnet', host: '127.0.0.1', universe: 0 }; }); return m.connectOutput(); })()`);
  await js(`window.__msp.fireCue(window.__msp.S.show.cues.find((c) => c.name === 'Neon Daze'), 95)`);
  await sleep(6000);
  const runs = await js(`window.__msp.S.runs.size`);
  check('a cue plays and its lighting goes out over the network', runs > 0 && packets > 20 && lit, JSON.stringify({ runs, packets, lit }));
  await shot('playing');
  await js(`window.__msp.stopAll(0)`);
  rx.close();

  const rem = await js(`window.msp.remoteStart({ port: 8640, pin: '2468' })`);
  const page = await fetch('http://127.0.0.1:8640/').then((r) => r.text(), (e) => String(e));
  check('remote control starts', rem.running && /<html/i.test(page), JSON.stringify({ running: rem.running, port: rem.port, error: rem.error }));
  await js(`window.msp.remoteStop()`);

  const backup = await js(`window.msp.writeBackup('Store test', { format: 'msp-show' })`);
  const real = path.join(process.env.LOCALAPPDATA, 'Packages', process.env.STORE_FAMILY, 'LocalCache', 'Roaming', 'MSP StageQ', 'Backups', path.basename(backup));
  check('backups are where the Show Backups Folder menu looks', fs.existsSync(real), real);

  await js(`document.querySelector('#tabs button[data-tab="settings"]')?.click()`);
  await sleep(800);
  const set = await js(`(() => { const v = (s) => { const e = document.querySelector(s); return !!e && e.getClientRects().length > 0; }; document.querySelector('#store-updates')?.scrollIntoView(); return { store: v('#store-updates'), old: v('#check-updates'), beta: v('#pref-betaUpdates') }; })()`);
  check('Settings shows the Store wording only', set.store && !set.old && !set.beta, JSON.stringify(set));
  await sleep(500);
  await shot('settings');
} catch (e) { check('ran to the end', false, e.stack); await shot('failed').catch(() => {}); }
ws.close();
process.exit(failed ? 1 : 0);
