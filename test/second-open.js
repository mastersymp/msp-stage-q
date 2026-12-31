// Opening a show while StageQ is open must use that same StageQ, not start a second one.
// Linux: xvfb-run -a node_modules/.bin/electron --no-sandbox test/second-open.js   Windows: npx electron test/second-open.js
// (On a Mac the system does this by itself, so there is nothing to check.)
const { app, BrowserWindow, dialog } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');

// The second start runs this same file with the same settings folder, as a double-click would.
const second = process.env.SECOND_OPEN_DIR;
const dir = second || fs.mkdtempSync(path.join(os.tmpdir(), 'msp-second-'));
app.setPath('userData', path.join(dir, 'userData'));
fs.mkdirSync(path.join(dir, 'userData'), { recursive: true });
require('../main.js');

if (second) setTimeout(() => app.exit(7), 15000); // still here: it started as a second StageQ
else {
  const wav = path.join(dir, 'Silence.wav'); // 30 s, 8 kHz mono
  const head = Buffer.from('524946460000000057415645666d74201000000001000100401f0000803e0000020010006461746100000000', 'hex');
  head.writeUInt32LE(480036, 4); head.writeUInt32LE(480000, 40);
  fs.writeFileSync(wav, Buffer.concat([head, Buffer.alloc(480000)]));
  const show = (name, cues = []) => { const f = path.join(dir, `${name}.stageq`); fs.writeFileSync(f, JSON.stringify({ format: 'msp-show', name, cues, scenes: [], fixtures: [] })); return f; };
  const again = (...args) => new Promise((done) => {
    const flags = process.platform === 'linux' ? ['--no-sandbox'] : [];
    spawn(process.execPath, [...flags, __filename, ...args], { cwd: dir, env: { ...process.env, SECOND_OPEN_DIR: dir }, stdio: 'ignore' }).on('exit', done);
  });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let failed = 0;
  const check = (name, ok, info = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${info}`); if (!ok) failed++; };

  app.whenReady().then(async () => {
    await sleep(6000);
    const win = BrowserWindow.getAllWindows()[0];
    const js = (code) => win.webContents.executeJavaScript(code);
    const openFile = () => js('window.__msp.S.filePath || ""');
    const reaches = async (want) => { for (let i = 0; i < 20; i++) { if (path.basename(await openFile()) === want) return true; await sleep(250); } return false; };

    win.minimize();
    let code = await again(show('First Show'));
    check('the second start closes itself', code === 0, `exit ${code}`);
    check('its show opens in the StageQ already open', await reaches('First Show.stageq'), await openFile());
    check('there is still one window, and it is not minimized', BrowserWindow.getAllWindows().length === 1 && !win.isMinimized());

    show('Spaces & Ünicode', [{ id: 'c1', type: 'audio', name: 'Silence', number: '1', file: wav, duration: 30 }]);
    await again('Spaces & Ünicode.stageq');
    check('a show named from its own folder opens too', await reaches('Spaces & Ünicode.stageq'), await openFile());

    code = await again();
    check('starting StageQ with no show changes nothing', code === 0 && await reaches('Spaces & Ünicode.stageq'), `exit ${code}`);

    await js(`document.querySelector('#start').classList.contains('hidden')`).then((h) => check('the start screen is out of the way', h));

    // While a cue plays it asks first, because opening a show stops everything.
    let asked = 0, answer = 1;
    dialog.showMessageBox = async () => { asked++; return { response: answer }; };
    await js('window.__msp.fireCue(window.__msp.S.show.cues[0])').catch(() => {});
    for (let i = 0; i < 20 && !(await js('window.__msp.S.runs.size')); i++) await sleep(250);
    const third = show('Third Show');
    await again(third);
    await sleep(1000);
    check('asks while a cue is playing, and Cancel keeps the show', asked === 1 && await js('window.__msp.S.runs.size') === 1 && path.basename(await openFile()) === 'Spaces & Ünicode.stageq', `asked ${asked}`);
    answer = 0;
    await again(third);
    const opened = await reaches('Third Show.stageq'); // the question can come just after the second start has closed
    check('Open and Stop Playing opens it', opened && asked === 2, `asked ${asked}`);

    app.exit(failed ? 1 : 0);
  }).catch((e) => { console.log('FAIL ran to the end', e); app.exit(1); });
}
