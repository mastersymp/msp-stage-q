// Opening the demo or a new show while DMX is connected: StageQ warns first, and stays connected if you carry on.
//   npx electron test/real-lights.js     (HOST_IP=127.0.0.2 to run it beside another test)
const { app, BrowserWindow, dialog } = require('electron');
const dgram = require('dgram');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'msp-reallights-'));
app.setPath('userData', path.join(tmp, 'userData'));
app.commandLine.appendSwitch('use-angle', 'swiftshader');
app.commandLine.appendSwitch('enable-unsafe-swiftshader');
app.setVersion(require('../package.json').version);
const HOST = process.env.HOST_IP || '127.0.0.1';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const last = {}; let packets = 0;
const rx = dgram.createSocket({ type: 'udp4', reuseAddr: true });
rx.on('message', (m) => { if (m.toString('ascii', 0, 7) === 'Art-Net') { last[m.readUInt16LE(14)] = Buffer.from(m.subarray(18)); packets++; } });
rx.bind(6454, HOST);
require('../main.js');

const results = [];
const check = (name, ok, info) => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok || info === undefined ? '' : `  ${JSON.stringify(info)}`}`); };

app.whenReady().then(async () => {
  await sleep(2500);
  const win = BrowserWindow.getAllWindows()[0], wc = win.webContents;
  const errors = [];
  wc.on('console-message', (_e, level, message) => { if (level >= 3) errors.push(message); });
  const js = (code) => wc.executeJavaScript(code);
  const asked = []; let answer = 'Cancel';
  dialog.showMessageBox = async (_w, o) => { asked.push(o); return { response: Math.max(0, o.buttons.indexOf(/real lights/.test(o.message) ? answer : "Don't Save")) }; };
  const warnings = () => asked.filter((o) => /real lights/.test(o.message));
  const menu = async (cmd, carryOn) => { answer = carryOn || 'Cancel'; asked.length = 0; wc.send('menu', cmd); await sleep(1500); return warnings(); };
  const state = () => js(`(() => { const S = window.__msp.S; return { title: document.querySelector('#showname').textContent, cues: S.show.cues.length, dirty: S.dirty, status: document.querySelector('#outstatus-text').textContent, green: document.querySelector('#outstatus .dot').classList.contains('ok'), outs: [S.show.settings.output, ...(S.show.settings.moreOutputs || [])].map((o) => o.type + ':' + o.universe) }; })()`);
  const mine = (type) => js(`(async () => { const m = window.__msp;
    m.mutate(() => { m.S.show.cues = []; m.S.show.fixtures = [{ id: 'par', name: 'Par', profile: 'rgb', universe: 1, address: 1, stage: { x: 0.5, y: 0.15, shape: 'par', angle: 0, beam: 1 } }];
      m.S.show.settings.output = { ...m.S.show.settings.output, type: '${type}', host: '${HOST}', universe: 0 };
      m.S.show.settings.moreOutputs = '${type}' === 'none' ? [] : [{ type: 'artnet', host: '${HOST}', serialPath: '', universe: 1 }]; });
    await m.connectOutput(); })()`);
  try {
    for (let i = 0; i < 40 && await js(`document.querySelector('#help').classList.contains('hidden')`); i++) await sleep(200);
    await js(`(() => { document.querySelector('#help-close').click(); window.__msp.startScreen.hide(); })()`);

    let w = await menu('open-demo'), s = await state();
    check('no DMX: the demo opens with no warning', !w.length && s.title === 'Demo Show' && s.outs.join() === 'none:0', { w, s });
    w = await menu('new'); s = await state();
    check('no DMX: a new show opens with no warning', !w.length && s.cues === 0 && s.outs.join() === 'none:0', { w, s });

    await mine('artnet'); const before = await state();
    w = await menu('open-demo'); s = await state();
    check('DMX connected: the demo warns, and Cancel changes nothing', w.length === 1 && w[0].defaultId === 1 && w[0].cancelId === 1 && /2 universes/.test(w[0].detail) && JSON.stringify(s) === JSON.stringify(before) && asked.length === 1, { w, s, before });
    w = await menu('new'); s = await state();
    check('DMX connected: a new show warns, and Cancel changes nothing', w.length === 1 && JSON.stringify(s) === JSON.stringify(before), { w, s, before });

    w = await menu('open-demo', 'Open Demo Show'); s = await state(); packets = 0; await sleep(700);
    check('carry on: the demo opens, unedited, with DMX still connected and shown', w.length === 1 && s.title === 'Demo Show' && !s.dirty && s.green && s.outs.join() === 'artnet:0,artnet:1' && packets > 10, { s, packets });
    await js(`document.activeElement.blur()`); wc.sendInputEvent({ type: 'keyDown', keyCode: 'Space' }); wc.sendInputEvent({ type: 'keyUp', keyCode: 'Space' });
    await sleep(3000);
    check('and its lighting goes out', !!last[0] && last[0].some((v) => v > 0));

    w = await menu('new', 'Make New Show'); await sleep(1500); s = await state(); packets = 0; await sleep(700);
    check('carry on: a new show keeps DMX connected and shown', w.length === 1 && s.cues === 0 && s.green && packets > 10, { s, packets });

    // A lighting template saved without a DMX output, with a light on universe 3: into a new show, then into the open one.
    const tpl = path.join(tmp, 'Rig.stageqlights');
    fs.writeFileSync(tpl, JSON.stringify({ format: 'stageq-lighting', version: 1, fixtures: [{ id: 'p1', name: 'Par', profile: 'rgb', universe: 3, address: 1, stage: { x: 0.5, y: 0.15, shape: 'par', angle: 0, beam: 1 } }], scenes: [], chases: [], effects: [], stage: {}, live: { buttons: [] }, settings: { output: { type: 'none', universe: 0 }, moreOutputs: [{ type: 'none', universe: 1 }, { type: 'none', universe: 2 }] } }));
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [tpl] });
    const kept = (x) => x.green && x.outs.join() === 'artnet:0,artnet:1,none:2' && x.status === 'DMX: 2 universes';
    const rig = () => js(`window.__msp.S.show.fixtures.map((f) => f.id + ':' + f.universe).join()`);
    w = await menu('new-from-rig', 'Make New Show'); s = await state(); packets = 0; await sleep(700);
    check('a new show from a template with no DMX output keeps DMX connected and shown', w.length === 1 && await rig() === 'p1:3' && packets > 10 && kept(s), { s, packets, rig: await rig() });
    await mine('artnet');
    w = await menu('load-rig'); s = await state(); packets = 0; await sleep(700);
    check('loading that template into a show keeps the show\'s DMX output', await rig() === 'p1:3' && packets > 10 && kept(s), { s, packets, rig: await rig() });

    // A StageM plot as a new show: the same warning, and DMX stays connected.
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path.join(__dirname, 'fixtures', 'stagem-church.stageqlights')] });
    await mine('artnet'); const own = await state();
    w = await menu('new-from-rig'); s = await state();
    check('DMX connected: a new show from a StageM plot warns, and Cancel changes nothing', w.length === 1 && JSON.stringify(s) === JSON.stringify(own) && await rig() === 'par:1', { w, s, own });
    w = await menu('new-from-rig', 'Make New Show'); await sleep(2500); s = await state();
    await js(`document.querySelector('#plot-brief .primary').click()`); packets = 0; await sleep(700);
    check('carry on: the plot opens in a new show, with DMX still connected and shown', w.length === 1 && s.green && s.outs.join() === 'artnet:0,artnet:1' && packets > 10 && await js(`window.__msp.S.show.fixtures.length === 20 && !!window.__msp.S.show.stage.set`), { s, packets, rig: await rig() });

    await js(`window.__msp.S.dmxMenuOut = 0; document.querySelector('#outstatus').click()`); await sleep(500);
    await js(`document.querySelector('#dmx-menu [data-act="disconnect"]').click()`); await sleep(500);
    w = await menu('open-demo'); s = await state(); packets = 0; await sleep(700);
    check('after Disconnect: no warning, and nothing goes out', !w.length && s.title === 'Demo Show' && packets === 0, { w, s, packets });
    check('no errors in the window', !errors.length, errors);
  } catch (e) { check('ran to the end', false, String(e.stack || e)); }
  console.log(`${results.filter(Boolean).length} passed, ${results.filter((x) => !x).length} failed`);
  app.exit(results.every(Boolean) ? 0 : 1);
});
