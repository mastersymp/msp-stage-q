// Lights whose colours are called "Red Master" or "Red 1/4": the colour wheel, their sections, the brightness
// slider, Remove, Live's sections and the beam layout. Real app, real clicks.
// Linux: xvfb-run -a node_modules/.bin/electron --no-sandbox test/wheel-names.js   (SHOTS=folder saves pictures)
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'msp-wheel-'));
app.setPath('userData', path.join(dir, 'userData'));
app.setPath('documents', dir);
fs.mkdirSync(path.join(dir, 'userData'), { recursive: true });
app.commandLine.appendSwitch('enable-unsafe-swiftshader'); // the 3D view, on a computer with no graphics chip
require('../main.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (name, ok, info = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${ok ? '' : JSON.stringify(info)}`); if (!ok) failed++; };

const lib = JSON.parse(fs.readFileSync(path.join(__dirname, '../renderer/fixtures/library.json'), 'utf8')).fixtures;
const light = (id, name, key, mode, address, x, shape) => {
  const f = lib.find((l) => l.k === key), m = f.modes.find((y) => y.n === mode);
  return { id, name, profile: 'library', address, channels: m.c, model: { manufacturer: f.m, name: f.n, mode: m.n, key: f.k, cat: f.cat }, stage: { x, y: 0.3, shape, angle: 0, beam: 1 } };
};
const file = path.join(dir, 'Wheel.stageq');
fs.writeFileSync(file, JSON.stringify({
  format: 'msp-show', version: 1, cues: [],
  fixtures: [light('par', 'Par', 'adb/alc4', 'Standard Linear', 1, 0.25, 'par'), light('tube', 'Tube', 'astera/fp1-titan-tube', '17: RGB.RGB. 4pix', 21, 0.65, 'pixel')],
  scenes: [{ id: 'look', name: 'Look', color: '#ff0000', values: {} }], chases: [], effects: [],
  live: { bpm: 120, columns: 6, touchExclusive: false, buttons: [{ id: 'b1', ref: 'look', mode: 'toggle', fade: 0, w: 1, h: 1, col: 0, row: 0, label: '', color: '', key: '', group: '' }] },
}));

app.whenReady().then(async () => {
  await sleep(4500);
  const win = BrowserWindow.getAllWindows()[0], errors = [];
  win.webContents.on('console-message', (e) => { if (e.level === 'error' && !/WebGL|GPU/.test(e.message)) errors.push(e.message); });
  const js = (code) => win.webContents.executeJavaScript(code);
  const shot = async (name) => { if (process.env.SHOTS) fs.writeFileSync(path.join(process.env.SHOTS, `${name}.png`), (await win.webContents.capturePage()).toPNG()); };
  const click = async (sel) => {
    const p = await js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`);
    if (!p) throw new Error(`nothing to click: ${sel}`);
    for (const type of ['mouseDown', 'mouseUp']) win.webContents.sendInputEvent({ type, button: 'left', clickCount: 1, ...p });
    await sleep(250);
  };
  const tab = (t) => click(`#tabs button[data-tab="${t}"]`);
  const type = async (sel, v) => { await js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.focus(); e.value = ${JSON.stringify(v)}; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); e.blur(); })()`); await sleep(250); };
  const values = () => js(`structuredClone(window.__msp.shownLook().values)`);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  try {
    await js(`(() => { document.querySelector('#help').classList.add('hidden'); window.__msp.prefs.seenHelp = true; })()`);
    await js(`window.__msp.S.dirty = false; window.__msp.openShowPath(${JSON.stringify(file)}, { ask: false })`); await sleep(500);
    await tab('scenes'); await click('#scene-list li[data-id="look"]');
    await click('[data-fx="par"] .fx-sel'); await click('[data-fx="tube"] .fx-sel');
    check('the wheel is on for both lights', await js(`!document.querySelector('#colour-panel').classList.contains('off') && /Par, Tube/.test(document.querySelector('.cw-target').textContent)`));
    await type('.cw-hex', '#ff0000');
    let v = await values();
    check('red goes to every Red, and the dimmer opens', same(Object.values(v.par).sort(), [0, 0, 255, 255]), v);
    // each section is Red, Green, Blue and an unused channel
    check('red goes to all four sections', [0, 1, 2, 3].every((k) => v.tube[k * 4] === 255), v);
    await shot('red');
    await click('.cw-secs [data-sec="2"]'); await type('.cw-hex', '#0000ff'); v = await values();
    const tube = Object.entries(v.tube).filter(([, x]) => x === 255).length;
    check('one section turns blue, the others stay red', tube === 4 && await js(`document.querySelectorAll('[data-fx="tube"] .cw-secs i').length === 4 && document.querySelectorAll('[data-fx="tube"] .cw-secs i')[2].style.background.replace(/ /g, '') === 'rgb(0,0,255)'`), v);
    await shot('section');
    await type('#sel-int', '50'); v = await values();
    check('the Dimmer slider dims both', Math.max(...Object.values(v.tube)) < 140 && Object.values(v.par).filter((x) => x === 255).length === 1, v);
    await click('[data-rm="colour"]'); v = await values();
    check('Remove Colour takes the colours out and leaves the dimmer', !v.tube && Object.keys(v.par || {}).length === 1, v);
    await js('window.__msp.discardLook()'); await tab('live'); await sleep(400);
    await js(`(() => { const e = [...document.querySelectorAll('#tab-live button, #tab-live label')].find((x) => x.textContent.trim() === 'Tube' || x.textContent.trim().startsWith('Tube')); e && e.click(); })()`); await sleep(300);
    check('Live offers its sections', await js(`/Sections/.test(document.querySelector('#tab-live').innerText)`), await js(`document.querySelector('#tab-live').innerText.slice(0, 400)`));
    check('no errors', !errors.length, errors);
  } catch (e) { check('the test ran to the end', false, [String(e.stack || e), errors]); await shot('failed'); }
  console.log(failed ? `${failed} failed` : 'All passed');
  app.exit(failed ? 1 : 0);
});
