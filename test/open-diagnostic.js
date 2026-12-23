// Help → Test StageQ in the real app: the dialog, and that the test show goes to the right lights.
//   npx electron test/open-diagnostic.js     (HOST_IP=127.0.0.2 to run it beside another test)
const { app, BrowserWindow, dialog } = require('electron');
const dgram = require('dgram');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'msp-opendiag-'));
app.setPath('userData', path.join(tmp, 'userData'));
app.commandLine.appendSwitch('use-angle', 'swiftshader');
app.commandLine.appendSwitch('enable-unsafe-swiftshader');
app.setVersion(require('../package.json').version);
const SHOTS = process.env.SHOTS || '';
const HOST = process.env.HOST_IP || '127.0.0.1';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const last = {}; let packets = 0;
const rx = dgram.createSocket({ type: 'udp4', reuseAddr: true });
rx.on('message', (m) => { if (m.toString('ascii', 0, 7) === 'Art-Net') { last[m.readUInt16LE(14)] = m.subarray(18); packets++; } });
rx.bind(6454, HOST);
require('../main.js');

const results = [];
const check = (name, ok, info) => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok || info === undefined ? '' : `  ${JSON.stringify(info)}`}`); };

app.whenReady().then(async () => {
  await sleep(2500);
  const win = BrowserWindow.getAllWindows()[0], wc = win.webContents;
  win.setContentSize(1440, 900);
  const errors = [];
  wc.on('console-message', (_e, level, message) => { if (level >= 3) errors.push(message); });
  const js = (code) => wc.executeJavaScript(code);
  const key = (k) => { wc.sendInputEvent({ type: 'keyDown', keyCode: k }); wc.sendInputEvent({ type: 'keyUp', keyCode: k }); };
  const shot = async (name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `${name}.png`), (await wc.capturePage()).toPNG()); };
  const until = async (code) => { for (let i = 0; i < 60; i++) { if (await js(code)) return true; await sleep(100); } return false; };
  const box = `document.querySelector('#test-dlg')`;
  const openWith = async (value) => {
    wc.send('menu', 'test-stageq');
    await until(`!${box}.classList.contains('hidden')`);
    await js(`${box}.querySelector('input[value="${value}"]').click()`);
    await sleep(200); await shot(`dialog-${value}`);
    await js(`document.querySelector('#test-open').click()`);
    await until(`${box}.classList.contains('hidden') && /^10[01]$|^U/.test(window.__msp.S.show.cues[0]?.number || '')`);
    await sleep(900);
  };
  const state = () => js(`(() => { const S = window.__msp.S; return { path: S.filePath, dirty: S.dirty, title: document.querySelector('#showname').textContent, missing: S.missing.size, n: S.show.cues.length, out: S.show.settings.output, fx: S.show.fixtures.map((f) => f.id), files: S.show.cues.filter((c) => c.file).map((c) => c.file), tab: document.querySelector('#tabs .active').dataset.tab }; })()`);
  try {
    dialog.showMessageBox = async (_w, o) => ({ response: Math.max(0, o.buttons.indexOf("Don't Save")) });
    for (let i = 0; i < 40 && await js(`document.querySelector('#help').classList.contains('hidden')`); i++) await sleep(200); // it opens by itself on a first start
    await js(`(() => { document.querySelector('#help-close').click(); window.__msp.startScreen.hide(); })()`);

    // Nothing patched: only the on-screen choices. Esc closes the box and doesn't panic.
    wc.send('menu', 'test-stageq');
    check('Help → Test StageQ opens a box', await until(`!${box}.classList.contains('hidden')`));
    check('with no lights patched, My lights is greyed out', await js(`${box}.querySelector('input[value="mine"]').disabled && ${box}.querySelector('input[value="screen"]').checked`));
    key('Escape'); await sleep(200);
    check('Esc closes it', await js(`${box}.classList.contains('hidden') && !window.__msp.S.blackout`));

    // A tester's own show: heads whose shutter is closed at 0, a par and a laser, going out over Art-Net.
    await js(`(async () => { const m = window.__msp, head = (i, address, x) => ({ id: 'head' + i, name: 'Head ' + i, profile: 'library', channels: ['Pan', 'Tilt', 'Shutter', 'Dimmer'], defaults: { 2: 32 }, ranges: { 2: [[0, 31, 'Closed'], [32, 63, 'Open'], [64, 95, 'Strobe']] }, universe: 1, address, stage: { x, y: 0.15, shape: 'mover', angle: 0, beam: 1 } });
      m.mutate(() => { m.S.show.fixtures = [head(1, 201, 0.8), head(2, 211, 0.2), { id: 'par', name: 'Par', profile: 'rgb', universe: 1, address: 301, stage: { x: 0.5, y: 0.15, shape: 'par', angle: 0, beam: 1 } }, { id: 'laser', name: 'Laser', profile: 'dimmer', universe: 1, address: 401, stage: { x: 0.5, y: 0.5, shape: 'laser', angle: 0, beam: 1 } }];
        m.S.show.settings.output = { ...m.S.show.settings.output, type: 'artnet', host: '${HOST}', universe: 0 }; });
      await m.connectOutput(); })()`);
    await openWith('mine');
    let s = await state();
    check('My lights: opens untitled and unedited on the Show page, with its sounds', s.path === null && !s.dirty && s.title === 'Diagnostic Show' && s.missing === 0 && s.tab === 'show' && s.files.every((f) => path.isAbsolute(f) && fs.existsSync(f)), s);
    check('My lights: the tester\'s lights without the laser, and their DMX output', s.fx.join() === 'head1,head2,par' && s.out.type === 'artnet' && s.out.host === HOST, s);
    await js(`(() => { const m = window.__msp; m.S.selectedCueId = 't201'; m.renderAll(); document.activeElement.blur(); })()`);
    key('Space'); await sleep(900);
    const d = last[0] || Buffer.alloc(512);
    check('My lights: 201 lights them at their own addresses, shutters open, laser off', [203, 213].every((a) => d[a - 1] === 32) && [204, 214].every((a) => d[a - 1] === 255) && [301, 302, 303].every((a) => d[a - 1] === 255) && d[400] === 0, [...d.subarray(200, 214), ...d.subarray(300, 303), d[400]]);
    await shot('mine-201');

    // On-screen lights: they share addresses with real ones, so nothing may go out.
    await openWith('screen');
    s = await state(); packets = 0; await sleep(1300);
    check('On-screen lights: the 11 test lights, and no DMX output', s.fx.length === 11 && s.out.type === 'none' && s.missing === 0 && !s.dirty, s);
    await js(`(() => { const m = window.__msp; m.S.selectedCueId = 't201'; m.renderAll(); document.activeElement.blur(); })()`);
    key('Space'); await sleep(900);
    check('On-screen lights: they light up on screen and no DMX goes out', packets === 0 && await js(`window.__msp.S.lastFrame.some((v) => v === 255)`), packets);
    await shot('screen-201');

    await openWith('universes');
    s = await state();
    check('Two DMX universes: the eight-light show', s.fx.length === 8 && s.title === 'Two Universes Test' && s.missing === 0, s);

    // Save makes the tester's own copy, sounds included.
    let suggested = '';
    dialog.showSaveDialog = async (_w, o) => { suggested = path.basename(o.defaultPath); return { canceled: false, filePath: path.join(tmp, 'My Test.stageq') }; };
    await openWith('screen');
    await js(`window.__msp.S.dirty = false`);
    wc.send('menu', 'save');
    const saved = path.join(tmp, 'My Test', 'My Test.stageq');
    for (let i = 0; i < 80 && !fs.existsSync(saved); i++) await sleep(100);
    await sleep(500);
    check('Save suggests its name and copies the sounds', suggested === 'Diagnostic Show.stageq' && fs.existsSync(saved) && fs.readdirSync(path.join(tmp, 'My Test', 'Audio')).length === 12, suggested);

    wc.send('menu', 'test-stageq'); await until(`!${box}.classList.contains('hidden')`);
    await js(`document.querySelector('#test-byhand').click()`); await sleep(1500);
    check('the hand checks are in How to Use', await js(`!document.querySelector('#help').classList.contains('hidden') && document.querySelectorAll('#help-test ~ ol li').length >= 18`));
    await shot('help');
    check('no errors in the window', !errors.length, errors);
  } catch (e) { check('ran to the end', false, String(e.stack || e)); }
  console.log(`${results.filter(Boolean).length} passed, ${results.filter((x) => !x).length} failed`);
  app.exit(results.every(Boolean) ? 0 : 1);
});
