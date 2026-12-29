// A phone that drops out while holding a flash button must not leave its look on, and must not
// switch off a look someone else is still holding. Real app, real connections.
// xvfb-run -a node_modules/.bin/electron --no-sandbox test/remote-hold.js   (a Mac or PC: npx electron test/remote-hold.js)
const { app, BrowserWindow } = require('electron');
const WebSocket = require('ws');
const path = require('path');
const fs = require('fs');
const os = require('os');

app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'msp-hold-')));
require('../main.js');

const PIN = '24681357';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (name, ok, info = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${info}`); if (!ok) failed++; };

app.whenReady().then(async () => {
  await sleep(4000);
  const win = BrowserWindow.getAllWindows()[0];
  const js = (code) => win.webContents.executeJavaScript(code);
  const show = {
    format: 'msp-show', name: 'Hold', cues: [],
    fixtures: [{ id: 'f1', name: 'Par', address: 1, channels: ['Red', 'Green', 'Blue'] }],
    scenes: [{ id: 's1', name: 'Red', values: { f1: { 0: 255 } } }],
    live: { buttons: [
      { id: 'fl', label: 'Flash', ref: 's1', mode: 'flash', col: 0, row: 0, w: 1, h: 1 },
      { id: 'tg', label: 'Toggle', ref: 's1', mode: 'toggle', col: 4, row: 4, w: 1, h: 1 },
    ] },
  };
  await js(`window.__msp.loadShowData(${JSON.stringify(show)}, null)`);
  const lit = async (id) => js(`[...window.__msp.S.layers].some(([k, L]) => (L.btn || k) === '${id}' && L.releasedAt == null)`);
  const start = () => js(`(async () => { const s = await window.msp.remoteStart({ port: 0, pin: '${PIN}' }); window.__msp.remote.status = s; return s.port; })()`);
  let port = await start();
  // Every phone has the same name, as two phones of the same make do.
  const phone = () => new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    ws.on('open', () => ws.send(JSON.stringify({ t: 'hello', pin: PIN, name: 'Android phone' })));
    ws.on('message', (d) => { if (JSON.parse(String(d)).t === 'welcome') resolve({ cmd: async (cmd, id) => { ws.send(JSON.stringify({ t: 'cmd', cmd, id })); await sleep(250); }, drop: async () => { ws.terminate(); await sleep(400); } }); });
    ws.on('error', reject);
  });

  let a = await phone();
  await a.cmd('livePress', 'fl');
  check('a phone holding a flash button lights it', await lit('fl'));
  await a.drop();
  check('it goes off when the phone drops out', !(await lit('fl')));

  a = await phone(); let b = await phone();
  await a.cmd('livePress', 'fl'); await b.cmd('livePress', 'fl');
  await a.drop();
  check('it stays on while another phone holds it', await lit('fl'));
  await b.drop();
  check('and goes off when that phone drops out too', !(await lit('fl')));

  a = await phone();
  await js(`document.querySelector('[data-tab="live"]').click()`); await sleep(300);
  await js(`document.querySelector('#live-grid [data-lb="fl"]').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }))`);
  check('the mouse on the computer lights it', await lit('fl'));
  await a.cmd('livePress', 'fl');
  await a.drop();
  check('it stays on while the computer holds it', await lit('fl'));
  await js(`window.dispatchEvent(new MouseEvent('mouseup'))`);
  check('and goes off when the computer lets go', !(await lit('fl')));

  // Turned off some other way: whoever was holding it no longer counts.
  a = await phone();
  await js(`document.querySelector('#live-grid [data-lb="fl"]').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }))`);
  await a.cmd('releaseLive');
  check('Release all turns it off', !(await lit('fl')));
  await a.cmd('livePress', 'fl'); await a.drop();
  check('an earlier hold on the computer does not keep it on', !(await lit('fl')));
  await js(`window.dispatchEvent(new MouseEvent('mouseup'))`);

  a = await phone(); b = await phone();
  await a.cmd('livePress', 'fl'); await a.cmd('liveRelease', 'fl');
  check('letting go on the phone still turns it off', !(await lit('fl')));
  await b.cmd('livePress', 'fl'); await a.drop();
  check('a phone that already let go changes nothing when it leaves', await lit('fl'));
  await b.cmd('liveRelease', 'fl');
  await b.cmd('livePress', 'tg'); await b.drop();
  check('a toggle button stays on when the phone leaves', await lit('tg'));

  a = await phone();
  await a.cmd('livePress', 'fl');
  await js('window.msp.remoteStop()'); await sleep(400);
  check('it goes off when the remote is turned off', !(await lit('fl')));
  check('and the toggle button is still on', await lit('tg'));

  app.exit(failed ? 1 : 0);
}).catch((e) => { console.log(e); app.exit(1); });
setTimeout(() => { console.log('FAIL took too long'); app.exit(1); }, 40000);
