// Electron end-to-end smoke test: node_modules/.bin/electron test/e2e.js
// Loads the real app, adds a generated WAV, builds a look + timeline, plays it,
// and checks Art-Net output on 127.0.0.1 follows the audio position.
const electron = require('electron');
const { app, BrowserWindow } = electron;
const path = require('path');
const fs = require('fs');
const dgram = require('dgram');
const os = require('os');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'msp-e2e-'));
app.setPath('userData', path.join(tmp, 'userData'));
// A recent show on an external drive that isn't plugged in: the start screen must list it as unavailable.
const offDrive = process.platform === 'darwin' ? '/Volumes/STAGEQ_E2E_SHOWS' : process.platform === 'win32' ? 'Q:\\' : '/media/stageq-e2e/SHOWS';
const offShow = path.join(offDrive, 'Gig', 'Gig.stageq');
fs.mkdirSync(path.join(tmp, 'userData'), { recursive: true });
fs.writeFileSync(path.join(tmp, 'userData', 'recent-shows.json'), JSON.stringify({ shows: [{ path: offShow, name: 'Gig', lastOpened: Date.now() - 86400000, cues: 12, fixtures: 6 }] }));
// A stand-in for the Google Apps Script bug inbox.
const http = require('http');
const bugInbox = [];
const bugServer = http.createServer((req, res) => { let b = ''; req.on('data', (d) => { b += d; }); req.on('end', () => { try { bugInbox.push(JSON.parse(b)); } catch { /* */ } res.setHeader('Content-Type', 'application/json'); res.end('{"ok":true,"message":"ok"}'); }); });
bugServer.listen(0, '127.0.0.1', () => { process.env.MSP_BUG_URL = `http://127.0.0.1:${bugServer.address().port}/exec`; });

function writeWav(file, seconds, sr = 48000) {
  const n = seconds * sr;
  const buf = Buffer.alloc(44 + n * 4);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 4, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) {
    const v = Math.round(Math.sin((i / sr) * 2 * Math.PI * 220) * 8000 * (0.5 + 0.5 * Math.sin(i / sr * 3)));
    buf.writeInt16LE(v, 44 + i * 4); buf.writeInt16LE(v, 46 + i * 4);
  }
  fs.writeFileSync(file, buf);
}

const wav = path.join(tmp, 'Opener.wav');
writeWav(wav, 8);

const rx = dgram.createSocket({ type: 'udp4', reuseAddr: true });
let last = null; let packets = 0; const other = {}; // `last` is universe 1; other[n] = Art-Net universe n
rx.on('message', (m) => { if (m.toString('ascii', 0, 7) === 'Art-Net') { const u = m.readUInt16LE(14); if (u) { other[u] = m.slice(18); return; } last = m.slice(18); packets++; } });
rx.bind(6454, '127.0.0.1');

app.commandLine.appendSwitch('use-angle', 'swiftshader');
app.commandLine.appendSwitch('enable-unsafe-swiftshader');
// Run as the packaged app would: with StageQ's own version, not Electron's.
app.setVersion(require('../package.json').version);
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Opening another show while lights are on asks first (checked in test/real-lights.js): carry on here.
const box = electron.dialog.showMessageBox;
let askedDark = 0;
electron.dialog.showMessageBox = async (w, o) => (o.buttons[0] === 'Open Show' ? (askedDark++, { response: 0 }) : box.call(electron.dialog, w, o));
const results = [];
const check = (name, ok, info = '') => { results.push(`${ok ? 'PASS' : 'FAIL'} ${name} ${info}`); if (process.env.E2E_LIVE) console.log(results[results.length - 1].slice(0, 160)); };

app.whenReady().then(async () => {
  await sleep(1500);
  const win = BrowserWindow.getAllWindows()[0];
  const logs = [];
  win.webContents.on('console-message', (_e, level, message) => { if (level >= 2) logs.push(message); });
  const js = (code) => win.webContents.executeJavaScript(code);
  try {
    await sleep(800);
    // The guide opens shortly after the splash; give a slow start-up a few seconds.
    let helpOpen = false;
    for (let i = 0; i < 30 && !helpOpen; i++) { helpOpen = await js(`!document.querySelector('#help').classList.contains('hidden')`); if (!helpOpen) await sleep(200); }
    check('How to Use opens on first launch', helpOpen);
    await js(`document.querySelector('#help-close').click()`);
    // Start screen: shown at launch instead of reopening the last show; a show on an unplugged drive is listed, greyed out.
    await sleep(400);
    const st0 = await js(`(() => { const r = document.querySelector('#start .sq-row'); return { open: !document.querySelector('#start').classList.contains('hidden'), rows: document.querySelectorAll('#start .sq-row').length, off: r && r.classList.contains('off'), badge: r && r.querySelector('.sq-badge')?.textContent }; })()`);
    check('start screen opens at launch and shows an unplugged drive as not connected', st0.open && st0.rows === 1 && st0.off && /Drive ".+" not connected/.test(st0.badge || ''), JSON.stringify(st0));
    fs.mkdirSync('/tmp/msp-e2e', { recursive: true });
    await win.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/start-screen.png', img.toPNG()));
    await js(`document.querySelector('#start .sq-row').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`);
    await sleep(400);
    const st1 = await js(`({ open: !document.querySelector('#start').classList.contains('hidden'), msg: document.querySelector('#start .sq-msg').textContent, cues: window.__msp.S.show.cues.length })`);
    check('opening a show on an unplugged drive explains instead of failing', st1.open && /isn't connected/.test(st1.msg) && st1.cues === 0, JSON.stringify(st1));
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Space' });
    win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Space' });
    await sleep(200);
    check('Space does not GO while the start screen is up', (await js(`window.__msp.S.runs.size`)) === 0);
    await js(`document.querySelector('#start [data-act="new"]').click()`);
    await sleep(300);
    check('New Show closes the start screen', await js(`document.querySelector('#start').classList.contains('hidden')`));
    await js(`(async () => {
      const m = window.__msp, S = m.S;
      m.mutate(() => {
        S.show.fixtures.push({ id: 'fx1', name: 'Par 1', profile: 'drgb', address: 1 });
        S.show.fixtures.push({ id: 'fx2', name: 'Bar 1', profile: 'rgbw', address: 10 });
        S.show.fixtures.push({ id: 'fx3', name: 'Mover 1', profile: 'mover', address: 20 });
        S.show.scenes.push({ id: 'red', name: 'Red', color: '#ff0000', values: { fx1: { 0: 255, 1: 255, 2: 0, 3: 0 }, fx2: { 0: 255, 3: 80 }, fx3: { 0: 60, 2: 255, 3: 255, 4: 40 } } });
        S.show.scenes.push({ id: 'blue', name: 'Blue', color: '#0000ff', values: { fx1: { 0: 255, 1: 0, 3: 255 } } });
        S.show.settings.output = { type: 'artnet', host: '127.0.0.1', universe: 0 };
        S.show.settings.audio.ltcCh = 2;
      });
      await m.audio.applySettings({ ltcCh: 2 });
      await m.connectOutput();
      await m.addAudioFiles([${JSON.stringify(wav)}]);
    })()`);
    await sleep(1500);
    const cue = await js(`(() => { const c = window.__msp.S.show.cues[0]; return { name: c.name, duration: c.duration }; })()`);
    check('audio cue added and decoded', cue.name === 'Opener' && Math.abs(cue.duration - 8) < 0.05, JSON.stringify(cue));
    await js(`(() => { const m = window.__msp, c = m.S.show.cues[0];
      m.mutate(() => { c.events = [{ id: 'e1', time: 1, sceneId: 'red', fade: 0 }, { id: 'e2', time: 3, sceneId: 'blue', fade: 1 }]; });
      m.S.selectedCueId = c.id; m.renderAll(); })()`);
    await win.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/before.png', img.toPNG()));
    const hv = await js(`document.getElementById('hdr-ver').textContent`);
    check('version shown under the header logo', hv.replace('Beta', '') === `v${app.getVersion()}`, hv);
    // The label follows the last known stable version (set here, so the check doesn't depend on GitHub).
    const ch = await js(`(() => { const k = 'msp-stable-version', old = localStorage.getItem(k), t = (v) => { localStorage.setItem(k, v); return window.__msp.isBeta(); };
      const r = [t(window.msp.stableVersion), t('v' + window.msp.version)]; if (old) localStorage.setItem(k, old); else localStorage.removeItem(k); return r; })()`);
    const bn = await js(`(() => { const o = window.__msp.offerBeta, b = { tag_name: 'v99.0.0', html_url: '' }, bar = document.getElementById('notice-bar');
      const r = [o(b, false), bar.textContent.includes('v99.0.0'), o(b, false), o({ tag_name: 'v0.1.0' }, true)]; bar.classList.add('hidden'); return r; })()`);
    check('a new beta is announced once', JSON.stringify(bn) === '[true,true,false,false]', JSON.stringify(bn));
    check('Beta label until this version is stable', ch[0] === (app.getVersion() !== require('../channels.json').stable) && ch[1] === false, JSON.stringify(ch));
    await js(`window.__msp.go()`);
    await sleep(400);
    check('before first event lights are off', last && last[1] === 0, last && `[${last[0]},${last[1]},${last[3]}]`);
    await sleep(1400); // ~1.8s
    check('red at ~1.8s', last && last[0] === 255 && last[1] === 255 && last[3] === 0, last && `[${last[0]},${last[1]},${last[3]}]`);
    await sleep(1500); // ~3.3s -> mid fade to blue
    check('mid crossfade at ~3.3s', last && last[1] > 0 && last[1] < 255 && last[3] > 0 && last[3] < 255, last && `[${last[0]},${last[1]},${last[3]}]`);
    await win.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/playing.png', img.toPNG()));
    await js(`document.documentElement.dataset.theme = 'light'`);
    await sleep(150);
    await win.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/playing-light.png', img.toPNG()));
    await js(`document.documentElement.dataset.theme = 'dark'`);
    await sleep(150);
    await win.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/playing-dark.png', img.toPNG()));
    await js(`document.querySelector('#tabs button[data-tab="stage"]').click()`);
    await sleep(250);
    await win.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/stage-live.png', img.toPNG()));
    await js(`document.querySelector('#tabs button[data-tab="show"]').click()`);
    // Seek back to 2.0 -> red again
    await js(`(() => { const m = window.__msp; const r = m.S.runs.get(m.S.show.cues[0].id); m.audio.seek(r, 2.0); })()`);
    await sleep(300);
    check('seek back restores red', last && last[1] === 255 && last[3] === 0, last && `[${last[0]},${last[1]},${last[3]}]`);
    const ltc = await js(`(() => { const m = window.__msp; const r = m.S.runs.get(m.S.show.cues[0].id); return !!(r && r.ltc) + ' ' + (r && r.ltc && r.ltc.length); })()`);
    check('LTC buffer rendered for cue', ltc.startsWith('true'), ltc);
    await sleep(6500);
    const running = await js(`window.__msp.S.runs.size`);
    check('cue ends by itself', running === 0, `runs=${running}`);
    check('art-net packets flowing', packets > 100, `packets=${packets}`);
    // Loop: plays 1.5-2.5 s three times, the lights follow each pass, End loop finishes this pass.
    await js(`(() => { const m = window.__msp; const c = m.S.show.cues[0]; m.mutate(() => { c.startAt = 1.5; c.endAt = 2.5; c.loop = true; c.loopTimes = 3; }); m.S.selectedCueId = c.id; m.renderAll(); })()`);
    await sleep(200);
    const loopUi = await js(`!!document.querySelector('#inspector [data-f="loop"]:checked') && document.querySelector('#inspector [data-f="loopTimes"]').value === '3' && !!document.querySelector('#cuelist .chip.loop')`);
    check('loop toggle + times in cue info, ↻ in the cue list', loopUi === true, String(loopUi));
    await js(`window.__msp.fireCue(window.__msp.S.show.cues[0])`);
    await sleep(1400);
    const lp = await js(`(() => { const m = window.__msp; const r = m.S.runs.get(m.S.show.cues[0].id); const st = r && m.audio.state(r); return st ? { pos: st.pos, pass: st.pass, txt: document.querySelector('#cuelist tr .ptxt').textContent, remote: JSON.parse(m.remoteStateJson()).runs[0] } : null; })()`);
    check('loop jumps back to the start and counts passes', lp && lp.pass === 1 && lp.pos >= 1.5 && lp.pos < 2.5 && lp.txt.includes('↻ 2/3') && lp.remote.loopsLeft === 1, JSON.stringify(lp));
    await win.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/loop.png', img.toPNG()));
    check('lights follow the looped position (red at 1.5-2.5 s)', last && last[1] === 255 && last[3] === 0, last && `[${last[0]},${last[1]},${last[3]}]`);
    const ended = await js(`window.__msp.endLoopShortcut()`);
    await sleep(1300);
    check('End loop finishes this pass, then the cue ends', ended === true && (await js(`window.__msp.S.runs.size`)) === 0, String(ended));
    await js(`(() => { const m = window.__msp; const c = m.S.show.cues[0]; m.mutate(() => { c.startAt = 0; c.endAt = 0; c.loop = false; c.loopTimes = 0; }); })()`);
    // Cue numbers: double-click the number, type, Enter. Doesn't fire the cue or change the order.
    await js(`(() => { const td = document.querySelector('#cuelist tbody tr .c-num'); td.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); })()`);
    await sleep(100);
    const numOk = await js(`(() => { const inp = document.querySelector('#cuelist .numedit'); if (!inp) return 'no editor'; inp.value = '2A'; inp.dispatchEvent(new Event('input')); inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); const m = window.__msp; return { num: m.S.show.cues[0].number, cell: document.querySelector('#cuelist tbody tr .c-num').textContent, runs: m.S.runs.size, remote: JSON.parse(m.remoteStateJson()).cues[0].number }; })()`);
    check('cue number typed in the cue list', numOk && numOk.num === '2A' && numOk.cell === '2A' && numOk.runs === 0 && numOk.remote === '2A', JSON.stringify(numOk));
    await js(`window.__msp.renumberCues()`);
    check('number all cues', (await js(`window.__msp.S.show.cues[0].number`)) === '1');
    // Tabs render without errors
    for (const tab of ['scenes', 'stage', 'patch', 'settings', 'show']) {
      await js(`document.querySelector('#tabs button[data-tab="${tab}"]').click()`);
      await sleep(400);
      await win.webContents.capturePage().then((img) => fs.writeFileSync(`/tmp/msp-e2e/tab-${tab}.png`, img.toPNG()));
    }
    await js(`document.querySelector('#tabs button[data-tab="scenes"]').click(); window.__msp.S.selectedSceneId='red';`);
    await sleep(300);
    await win.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/tab-scenes.png', img.toPNG()));
    // Settings: rebind GO to Enter via the shortcuts editor and check it fires.
    await js(`document.querySelector('#tabs button[data-tab="settings"]').click()`);
    await sleep(500);
    await win.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/settings.png', img.toPNG()));
    await js(`document.querySelector('tr[data-action="go"] button.kbd.add').click()`);
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Return' });
    await sleep(200);
    const km = await js(`JSON.parse(localStorage.getItem('msp-keymap')).go`);
    check('shortcut rebinding saves', Array.isArray(km) && km.includes('Enter'), JSON.stringify(km));
    await js(`document.querySelector('#tabs button[data-tab="show"]').click(); window.__msp.S.selectedCueId = window.__msp.S.show.cues[0].id; window.__msp.S.standbyEnd = false; window.__msp.renderAll();`);
    await sleep(600);
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Return' });
    await sleep(500);
    const runsAfterEnter = await js(`window.__msp.S.runs.size`);
    check('rebound key fires GO', runsAfterEnter === 1, `runs=${runsAfterEnter}`);
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
    await sleep(600);
    check('Esc panics', (await js(`window.__msp.S.runs.size`)) === 0);
    await js(`window.__msp.S.blackout && document.querySelector('#blackout-btn').click()`);
    // ---- Live page, chases, effects, snapping
    const px = () => (last ? [last[0], last[1], last[2], last[3]] : null);
    await js(`(() => { const m = window.__msp, S = m.S;
      m.mutate(() => {
        S.show.scenes.push({ id: 'green', name: 'Green', color: '#00ff00', values: { fx1: { 0: 255, 1: 0, 2: 255, 3: 0 } } });
        S.show.chases.push({ id: 'ch1', name: 'Red/Blue', color: '#f39c12', steps: ['red', 'blue'], bpm: 120, beatsPerStep: 1, fade: 0, mode: 'loop', useTempo: false });
        S.show.effects.push({ id: 'ef1', name: 'Rainbow', type: 'rainbow', color: '#9b59b6', fixtures: [], bpm: 120, beats: 4, useTempo: false, colors: ['#ff0000', '#0000ff'], spread: 1, depth: 1, duty: 0.5, dimmerFull: true });
        S.show.effects.push({ id: 'ef2', name: 'Strobe', type: 'strobe', color: '#ffffff', fixtures: [], bpm: 240, beats: 1, useTempo: false, colors: [], spread: 1, depth: 1, duty: 0.5, dimmerFull: true });
        S.show.live.buttons = [
          { id: 'b1', label: '', ref: 'green', color: '', mode: 'toggle', fade: 0, key: 'KeyQ', group: '' },
          { id: 'b2', label: 'Chase it', ref: 'chase:ch1', color: '', mode: 'toggle', fade: 0, key: '', group: '' },
          { id: 'b3', label: '', ref: 'fx:ef1', color: '', mode: 'flash', fade: 0, key: '', group: '' },
          { id: 'b4', label: '', ref: 'fx:ef2', color: '', mode: 'toggle', fade: 0, key: '', group: '' },
          { id: 'b5', label: '', ref: 'red', color: '', mode: 'toggle', fade: 0.5, key: '', group: '' },
          { id: 'b6', label: 'Blackout', ref: '__blackout', color: '', mode: 'flash', fade: 0, key: '', group: '' },
        ];
      });
    })()`);
    await js(`document.querySelector('#tabs button[data-tab="live"]').click()`);
    await sleep(300);
    const before = px();
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Q' });
    win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Q' });
    await sleep(250);
    check('live button key fires a scene over the base', last && last[2] === 255 && last[1] === 0, `${JSON.stringify(before)} -> ${JSON.stringify(px())}`);
    await win.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/live.png', img.toPNG()));
    const lit = await js(`(() => { const c = document.querySelector('#live-stage'); const g = c.getContext('2d'); const d = g.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 1; i < d.length; i += 4) if (d[i] > 150 && d[i - 1] < 120) n++; return n; })()`);
    check('Live page stage shows the green look', lit > 50, `green px=${lit}`);
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Q' });
    win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Q' });
    await sleep(250);
    check('pressing again releases it', last && last[2] === 0, JSON.stringify(px()));
    await js(`window.__msp.pressLive('b2')`);
    const seen = new Set();
    for (let i = 0; i < 14; i++) { await sleep(90); if (last) seen.add(`${last[1]}/${last[3]}`); }
    check('chase steps between red and blue', seen.has('255/0') && seen.has('0/255'), [...seen].join(' '));
    // A clicked live button keeps running on the rig whatever page is open.
    for (const tab of ['show', 'scenes', 'stage', 'patch', 'settings']) {
      await js(`document.querySelector('#tabs button[data-tab="${tab}"]').click()`);
      const s2 = new Set();
      for (let i = 0; i < 8; i++) { await sleep(90); if (last) s2.add(`${last[1]}/${last[3]}`); }
      check(`live chase keeps running on the ${tab} page`, s2.has('255/0') && s2.has('0/255'), [...s2].join(' '));
    }
    await js(`document.querySelector('#tabs button[data-tab="live"]').click()`);
    await js(`window.__msp.pressLive('b4')`);
    const strobe = new Set();
    for (let i = 0; i < 12; i++) { await sleep(45); if (last) strobe.add(last[0]); }
    check('strobe effect flashes intensity', strobe.has(0) && [...strobe].some((v) => v > 200), [...strobe].join(' '));
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'X' });
    await sleep(250);
    check('X releases all live buttons', (await js(`[...window.__msp.S.layers.values()].filter((l) => l.releasedAt == null).length`)) === 0);
    // ---- base + modulation: changing the base under a running chase keeps the chase; releasing it shows the new base
    {
      await js(`(() => { const m = window.__msp; m.S.show.live.touchExclusive = false; m.renderLive(); m.pressLive('b5'); })()`);
      await sleep(700);
      await js(`window.__msp.pressLive('b2')`);
      await sleep(300);
      await js(`window.__msp.pressLive('b1')`); // green base while the chase runs
      const st = new Set();
      for (let i = 0; i < 14; i++) { await sleep(90); if (last) st.add(`${last[1]}/${last[3]}`); }
      const chaseOn = await js(`window.__msp.S.layers.has('b2') && window.__msp.S.layers.get('b2').releasedAt == null`);
      check('a new base colour under a running chase keeps the chase running on top', chaseOn && st.has('255/0') && st.has('0/255'), [...st].join(' '));
      await js(`window.__msp.pressLive('b2')`); // chase off
      await sleep(250);
      check('releasing the chase shows the new base colour (green)', last && last[1] === 0 && last[2] === 255 && last[3] === 0, JSON.stringify(px()));
      // per-fixture: Par 1 red, Bar 1 blue; changing Par 1 doesn't touch Bar 1
      await js(`(() => { const m = window.__msp, S = m.S; m.releaseAllLive(); m.mutate(() => {
        S.show.scenes.push({ id: 'aRed', name: 'All red', color: '#ff0000', values: { fx1: { 0: 255, 1: 255, 2: 0, 3: 0 }, fx2: { 0: 255, 1: 0, 2: 0 } } });
        S.show.scenes.push({ id: 'aBlue', name: 'All blue', color: '#0000ff', values: { fx1: { 0: 255, 1: 0, 2: 0, 3: 255 }, fx2: { 0: 0, 1: 0, 2: 255 } } });
        S.show.live.buttons.push({ id: 'b7', label: '', ref: 'aRed', color: '', mode: 'toggle', fade: 0, key: '', group: 'col' }, { id: 'b8', label: '', ref: 'aBlue', color: '', mode: 'toggle', fade: 0, key: '', group: 'col' });
      }); })()`);
      await sleep(300);
      const pick = (id) => js(`(() => { const S = window.__msp.S; S.liveSel = new Set(['${id}']); window.__msp.renderLive(); })()`);
      await pick('fx1'); await js(`window.__msp.pressLive('b7')`);
      await pick('fx2'); await js(`window.__msp.pressLive('b8')`);
      await sleep(250);
      const f1 = [last[1], last[3]], f2 = [last[9], last[11]];
      await pick('fx1'); await js(`window.__msp.pressLive('b8')`);
      await sleep(250);
      const g1 = [last[1], last[3]], g2 = [last[9], last[11]];
      await js(`(() => { const S = window.__msp.S; S.liveSel = new Set(); window.__msp.renderLive(); })()`);
      await win.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/live-per-fixture.png', img.toPNG()));
      check('picked fixtures take their own colour; changing one leaves the other', f1.join() === '255,0' && f2.join() === '0,255' && g1.join() === '0,255' && g2.join() === '0,255', JSON.stringify({ f1, f2, g1, g2 }));
      // single sections of a light bar, picked by clicking in the strip above the buttons
      await js(`(() => { const m = window.__msp, S = m.S; m.releaseAllLive(); const chs = ['Dimmer', ...Array.from({ length: 4 }, () => ['Red', 'Green', 'Blue']).flat(), 'Strobe'];
        m.mutate(() => { S.show.fixtures.push({ id: 'pix', name: 'Light bar', profile: 'library', address: 300, channels: chs, ranges: { 13: [[0, 9, 'Off'], [10, 255, 'Bar strobe']] }, model: { manufacturer: 'Test', name: 'Bar' }, stage: { x: 0.5, y: 0.3, shape: 'pixel' } });
          const all = (c) => ({ pix: Object.fromEntries([255, ...c, ...c, ...c, ...c].map((v, i) => [i, v])) });
          S.show.scenes.push({ id: 'pRed', name: 'Bar red', color: '#ff0000', values: all([255, 0, 0]) }, { id: 'pBlue', name: 'Bar blue', color: '#0000ff', values: all([0, 0, 255]) });
          const mk = (id, ref, group, x) => ({ id, label: '', ref, color: '', mode: 'toggle', fade: 0, key: '', group, ...x });
          S.show.live.buttons.push(mk('p1', 'pRed', 'pix', { col: 0, row: 3 }), mk('p2', 'pBlue', 'pix', { col: 2, row: 3 }), mk('p3', 'mode:Bar strobe', '', { col: 4, row: 3 })); });
        m.renderLive(); })()`);
      const strip = (sel) => js(`document.querySelector('#live-fx-bar ${sel}').click()`);
      const press = (id) => js(`(() => { const el = document.querySelector('#live-grid [data-lb="${id}"]'); el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 })); window.dispatchEvent(new MouseEvent('mouseup')); })()`);
      const bar4 = async () => { await sleep(250); const p = [...last.slice(299, 313)]; return p[0] + ':' + [0, 1, 2, 3].map((k) => { const [r, , b] = p.slice(1 + k * 3); return r === 255 ? 'R' : b === 255 ? 'B' : r + b ? '?' : '-'; }).join('') + ':' + p[13]; };
      const got = {};
      const none = await js(`document.querySelectorAll('#live-fx-bar [data-livesec]').length`);
      await strip('[data-livefx="pix"]'); await strip('[data-livesec="1"]'); await press('p1'); got.dark = await bar4();
      await strip('[data-livesec="all"]'); await press('p1'); got.whole = await bar4();
      await strip('[data-livesec="1"]'); await strip('[data-livesec="3"]'); await press('p2'); got.two = await bar4();
      // the panel is redrawn with the screen, which can lag behind the DMX on a busy computer
      let says = ''; for (let i = 0; i < 30 && !/Bar blue/.test(says); i++) { if (i) await sleep(100); says = await js(`document.querySelector('#live-side').textContent`); }
      const chip = await js(`document.querySelector('#live-fx-bar [data-livefx="pix"]').textContent`);
      await win.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/live-sections.png', img.toPNG()));
      await press('p3'); got.mode = await bar4(); const told = await js(`document.querySelector('#toast').textContent`);
      // a button with nothing stored in it (a damaged show): a message, not an error
      const noRef = await js(`(() => { const m = window.__msp, b = m.S.show.live.buttons.find((x) => x.id === 'p3'), ref = b.ref; delete b.ref; let err = ''; try { m.pressLive('p3'); } catch (e) { err = String(e); } b.ref = ref; return { err, told: document.querySelector('#toast').textContent }; })()`);
      check('a Live button with nothing stored says so when a section is picked', !noRef.err && /nothing assigned/.test(noRef.told), JSON.stringify(noRef));
      await strip('[data-livesec="3"]'); await press('p2'); got.off = await bar4(); // section 2 goes back to the show, 4 stays blue
      await strip('[data-livesec="all"]'); await press('p3'); got.modeWhole = await bar4();
      await strip('[data-livefx=""]'); const gone = await js(`document.querySelectorAll('#live-fx-bar [data-livesec]').length`);
      await js(`window.__msp.releaseAllLive()`); got.after = await bar4();
      check('Live buttons change single sections of a light bar and leave the rest', none === 0 && gone === 0 && got.dark === '255:-R--:0' && got.whole === '255:RRRR:0' && got.two === '255:RBRB:0' && got.off === '255:R-RB:0' && got.after === '0:----:0', JSON.stringify({ none, gone, got }));
      check('Live says which sections a button is on', /Bar red \(.*Light bar · 1, 3/.test(says) && /Bar blue \(Light bar · 2, 4\)/.test(says) && chip === 'Light bar · 2, 4', JSON.stringify({ says: says.slice(0, 160), chip }));
      check('a mode the sections share is not fired on one section, and says why', got.mode === got.two && /whole light/.test(told) && /:1\d\d$/.test(got.modeWhole), JSON.stringify({ got, told }));
      await js(`(() => { const m = window.__msp, S = m.S; m.mutate(() => { S.show.fixtures = S.show.fixtures.filter((f) => f.id !== 'pix'); S.show.scenes = S.show.scenes.filter((x) => !['pRed', 'pBlue'].includes(x.id)); S.show.live.buttons = S.show.live.buttons.filter((b) => !['p1', 'p2', 'p3'].includes(b.id)); }); m.renderLive(); })()`);
      await js(`(() => { const m = window.__msp, S = m.S; m.releaseAllLive(); m.mutate(() => { S.show.live.buttons = S.show.live.buttons.filter((b) => !['b7', 'b8'].includes(b.id)); S.show.live.touchExclusive = true; }); })()`);
      await sleep(300);
      // Button sizes: long names wrap onto two lines at every size, smaller sizes are shorter and closer together.
      await js(`(() => { const m = window.__msp, S = m.S; m.mutate(() => {
        S.show.live.buttons.push({ id: 'lw1', label: 'Worship intro warm amber wash', ref: 'aRed', color: '', mode: 'toggle', fade: 0, key: '', col: 0, row: 1 },
          { id: 'lw2', label: 'Choir special with spotlight', ref: 'aBlue', color: '', mode: 'flash', fade: 0, key: '', col: 2, row: 1 },
          { id: 'lw3', label: 'Altar call slow blue fade', ref: 'aBlue', color: '', mode: 'toggle', fade: 0, key: '', col: 4, row: 1 }); }); })()`);
      const sizes = {};
      for (const z of ['large', 'medium', 'small', 'slim']) {
        await js(`(() => { const sel = document.querySelector('#live-size'); sel.value = '${z}'; sel.dispatchEvent(new Event('change')); })()`);
        await sleep(500);
        sizes[z] = await js(`(() => { const b = document.querySelector('.lbtn[data-lb="lw1"]'), n = b.querySelector('.name'), lh = parseFloat(getComputedStyle(n).lineHeight);
          return { h: Math.round(b.getBoundingClientRect().height), lines: Math.round(n.getBoundingClientRect().height / lh), inside: n.getBoundingClientRect().bottom <= b.getBoundingClientRect().bottom + 1, gap: parseFloat(getComputedStyle(document.querySelector('#live-grid')).rowGap) }; })()`);
        await win.webContents.capturePage(); await sleep(300); // the first capture can show the frame before
        await win.webContents.capturePage().then((img) => fs.writeFileSync(`/tmp/msp-e2e/live-size-${z}.png`, img.toPNG()));
      }
      // Fixture modes: a button fires a fixture's own built-in mode by name, from its channel ranges.
      await js(`(() => { const m = window.__msp, S = m.S; m.releaseAllLive(); m.mutate(() => {
        const f = S.show.fixtures.find((x) => x.id === 'fx1'); f.ranges = { 0: [[0, 99, 'Normal'], [200, 255, 'Test mode']] };
        S.show.live.buttons.push({ id: 'lm1', label: '', ref: 'mode:Test mode', color: '', mode: 'toggle', fade: 0, key: '', modeLevel: 0.5, col: 5, row: 4 }); }); })()`);
      await sleep(200);
      const modeOpt = await js(`(() => { window.__msp.S.liveEdit = true; window.__msp.S.selectedButtonId = 'lm1'; window.__msp.renderLive(); const o = [...document.querySelectorAll('#live-side select[data-lf="ref"] optgroup[label="Fixture modes"] option')].map((x) => x.value); window.__msp.S.liveEdit = false; window.__msp.renderLive(); return o; })()`);
      await js(`window.__msp.pressLive('lm1')`);
      await sleep(250);
      const modeOn = last && last[0];
      await js(`window.__msp.pressLive('lm1')`);
      await sleep(250);
      const modeOff = last && last[0];
      check('a Live button fires a fixture mode by name (from its channel ranges) and lets go of it', modeOpt.includes('mode:Test mode') && modeOn === 228 && modeOff !== 228, JSON.stringify({ modeOpt, modeOn, modeOff }));
      await js(`(() => { const m = window.__msp, S = m.S; m.mutate(() => { S.show.live.buttons = S.show.live.buttons.filter((b) => b.id !== 'lm1'); delete S.show.fixtures.find((x) => x.id === 'fx1').ranges; }); })()`);
      check('Live button sizes get smaller and closer together, long names wrap to two lines inside the button',
        sizes.large.h > sizes.medium.h && sizes.medium.h > sizes.small.h && sizes.small.h > sizes.slim.h && sizes.slim.gap < sizes.large.gap
        && Object.values(sizes).every((v) => v.lines === 2 && v.inside), JSON.stringify(sizes));
      await js(`(() => { const sel = document.querySelector('#live-size'); sel.value = 'large'; sel.dispatchEvent(new Event('change'));
        const m = window.__msp, S = m.S; m.mutate(() => { S.show.live.buttons = S.show.live.buttons.filter((b) => !['lw1', 'lw2', 'lw3'].includes(b.id)); }); })()`);
    }
    // tap tempo
    for (let i = 0; i < 4; i++) { win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'T' }); win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'T' }); await sleep(400); }
    const bpm = await js(`window.__msp.S.show.live.bpm`);
    check('tap tempo sets BPM', bpm > 130 && bpm < 170, `bpm=${bpm}`);
    await js(`window.__msp.pressLive('b2'); window.__msp.pressLive('b5')`);
    await js(`document.querySelector('#live-edit').click(); window.__msp.S.selectedButtonId = 'b2'; window.__msp.renderLive();`);
    await sleep(300);
    await win.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/live-edit.png', img.toPNG()));
    await js(`document.querySelector('#live-edit').click(); window.__msp.releaseAllLive();`);
    // sandbox: rig holds, stage changes, throw away restores
    await js(`window.__msp.releaseAllLive()`);
    await sleep(800);
    await js(`window.__msp.enterSandbox(); window.__msp.mutate(() => { window.__msp.S.show.scenes.find((s) => s.id === 'green').name = 'Trial'; }); window.__msp.pressLive('b1')`);
    await sleep(400);
    const stageFrame = await js(`[...window.__msp.S.lastFrame.slice(0, 4)]`);
    const held = await js(`[...window.__msp.S.sandbox.held.slice(0, 4)]`);
    check('sandbox holds the rig but shows the change on stage', JSON.stringify(px()) === JSON.stringify(held) && stageFrame[2] === 255 && held[2] !== 255, `rig ${JSON.stringify(px())} stage ${JSON.stringify(stageFrame)}`);
    await win.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/sandbox.png', img.toPNG()));
    await js(`document.querySelector('#sandbox-discard').click()`);
    await sleep(300);
    const restored = await js(`window.__msp.S.show.scenes.find((s) => s.id === 'green').name`);
    check('throw away restores the show', restored === 'Green' && !(await js(`!!window.__msp.S.sandbox`)), restored);
    // editors
    await js(`document.querySelector('#tabs button[data-tab="scenes"]').click()`);
    await sleep(200);
    await js(`document.querySelector('#looks-mode button[data-mode="chases"]').click()`);
    await sleep(300);
    await win.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/chases.png', img.toPNG()));
    await js(`document.querySelector('#looks-mode button[data-mode="effects"]').click()`);
    await sleep(300);
    await win.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/effects.png', img.toPNG()));
    await js(`document.querySelector('#looks-mode button[data-mode="scenes"]').click()`);
    await js(`(() => { const S = window.__msp.S; S.sceneLive = false; S.selectedSceneId = 'green'; document.querySelector('#scene-list li[data-id="green"]').click(); })()`);
    await sleep(400);
    const pv = await js(`[...(window.__msp.S.previewFrame || []).slice(0, 4)]`);
    check('Scenes & FX preview shows the scene without sending it to the rig', pv[2] === 255 && last && last[2] !== 255, `preview ${JSON.stringify(pv)} rig ${JSON.stringify(px())}`);
    await js(`window.__msp.enterSandbox()`);
    await sleep(300);
    await win.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/scenes-preview.png', img.toPNG()));
    await js(`document.querySelector('#sandbox-keep').click()`);
    // timeline: snap + chase block
    await js(`document.querySelector('#tabs button[data-tab="show"]').click()`);
    await sleep(200);
    const snapped = await js(`(() => { const m = window.__msp, S = m.S, c = S.show.cues[0];
      S.selectedCueId = c.id; m.mutate(() => { c.bpm = 120; c.beatStart = 0; });
      document.querySelector('#tl-grid').value = 'beat'; document.querySelector('#tl-grid').dispatchEvent(new Event('change'));
      m.addEventAt(2.37, 'green');
      m.addEventAt(4.1, 'chase:ch1');
      return c.events.map((e) => [e.time, e.kind || 'look', e.length || 0]); })()`);
    check('snap to beat grid when adding', JSON.stringify(snapped).includes('[2.5,"look",0]') && JSON.stringify(snapped).includes('[4,"chase",4]'), JSON.stringify(snapped));
    // play from 4.2s: chase block runs over the song's looks
    await js(`(() => { const m = window.__msp; m.fireCue(m.S.show.cues[0], 4.2); })()`);
    const tlSeen = new Set();
    for (let i = 0; i < 12; i++) { await sleep(90); if (last) tlSeen.add(`${last[1]}/${last[3]}`); }
    check('timeline chase block plays over the looks', tlSeen.has('255/0') && tlSeen.has('0/255'), [...tlSeen].join(' '));
    // A chase block's left edge moves its start and keeps its end.
    await js(`window.__msp.stopAll(0)`);
    await sleep(200);
    const lb = await js(`(() => { const tl = window.__msp.timeline, c = window.__msp.S.show.cues[0], ev = c.events.find((e) => e.kind === 'chase');
      const r = tl.canvas.getBoundingClientRect(); return { id: ev.id, t: ev.time, end: ev.time + ev.length, x: Math.round(r.left + tl.tx(ev.time) + 2), y: Math.round(r.top + tl.h - tl.laneH() + 12), px: tl.w / tl.viewDur }; })()`);
    {
      const wc = win.webContents, dx = Math.round(lb.px * 1);
      wc.sendInputEvent({ type: 'mouseMove', x: lb.x, y: lb.y });
      wc.sendInputEvent({ type: 'mouseDown', x: lb.x, y: lb.y, button: 'left', clickCount: 1 });
      for (let i = 1; i <= 6; i++) { wc.sendInputEvent({ type: 'mouseMove', x: lb.x + Math.round((dx * i) / 6), y: lb.y, button: 'left' }); await sleep(30); }
      wc.sendInputEvent({ type: 'mouseUp', x: lb.x + dx, y: lb.y, button: 'left', clickCount: 1 });
      await sleep(250);
    }
    const la = await js(`(() => { const ev = window.__msp.S.show.cues[0].events.find((e) => e.id === '${lb.id}'); return { t: ev.time, end: Math.round((ev.time + ev.length) * 1000) / 1000 }; })()`);
    check('dragging a chase block\'s left edge moves its start and keeps its end', la.t > lb.t + 0.3 && Math.abs(la.end - lb.end) < 0.01, JSON.stringify({ lb, la }));
    await js(`window.__msp.undo()`);
    await win.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/timeline-snap.png', img.toPNG()));
    await js(`(() => { const sel = document.querySelector('#insp-pos'); sel.value = 'swap'; sel.dispatchEvent(new Event('change')); document.querySelector('#tl-view button[data-view="info"]').click(); })()`);
    await sleep(250);
    await win.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/layout-swap-info.png', img.toPNG()));
    const swapOk = await js(`getComputedStyle(document.querySelector('#tl-wrap')).display === 'none' && document.querySelector('#inspector').offsetHeight > 50`);
    check('swap layout shows cue info in place of the waveform', swapOk);
    // Hide panel: the waveform and cue info go away so the cue list fills the page; Show waveform brings them back.
    const hideOk = await js(`(async () => {
      const tl = document.querySelector('#timeline-panel'), cl = document.querySelector('#cuelist-panel');
      const before = cl.offsetHeight;
      document.querySelector('#tl-hide').click(); await new Promise((r) => setTimeout(r, 150));
      const hidden = tl.offsetHeight === 0 && document.querySelector('#inspector').offsetHeight === 0 && cl.offsetHeight > before && !document.querySelector('#tl-show').classList.contains('hidden');
      document.querySelector('#tl-show').click(); await new Promise((r) => setTimeout(r, 150));
      return hidden && tl.offsetHeight > 0 && document.querySelector('#tl-show').classList.contains('hidden');
    })()`);
    check('Hide panel gives the page to the cue list, Show waveform brings it back', hideOk);
    // The bottom panel can be dragged small; what's under the waveform then scrolls instead of being cut off.
    const keepOk = await js(`(async () => {
      const m = window.__msp, keep = { ...(m.prefs.panelSizes || {}) };
      m.prefs.panelSizes = { ...keep, 'show-timeline': 160 }; document.querySelector('#tabs button[data-tab=live]').click(); document.querySelector('#tabs button[data-tab=show]').click();
      await new Promise((r) => setTimeout(r, 300));
      const panel = document.querySelector('#timeline-panel');
      const h = panel.getBoundingClientRect().height, scrolls = panel.scrollHeight > panel.clientHeight + 20;
      panel.scrollTop = panel.scrollHeight; await new Promise((r) => setTimeout(r, 50));
      const p = panel.getBoundingClientRect(), ev = document.querySelector('#tl-events-scroll').getBoundingClientRect(), tb = document.querySelector('#tl-toolbar').getBoundingClientRect();
      const res = { h: Math.round(h), scrolls, rows: document.querySelectorAll('#tl-events tbody tr').length, listInView: ev.bottom <= p.bottom + 1 && ev.top >= p.top, toolbarStays: Math.abs(tb.top - p.top) < 3 };
      panel.scrollTop = 0; m.prefs.panelSizes = keep; document.querySelector('#tabs button[data-tab=live]').click(); document.querySelector('#tabs button[data-tab=show]').click();
      return res;
    })()`);
    check('a small bottom panel scrolls to the lighting list, toolbar stays on top', keepOk.h <= 170 && keepOk.scrolls && keepOk.rows > 0 && keepOk.listInView && keepOk.toolbarStays, JSON.stringify(keepOk));
    // Cue info never drags taller than its fields (no empty band); the cue list gets the room.
    const capKeep = await js(`(() => { const m = window.__msp, keep = { ...(m.prefs.panelSizes || {}) }; m.prefs.panelSizes = { ...keep, 'show-timeline': 700 }; document.querySelector('#tabs button[data-tab=live]').click(); document.querySelector('#tabs button[data-tab=show]').click(); document.querySelector('#tl-view button[data-view="info"]').click(); return keep; })()`);
    await sleep(400);
    await win.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/cue-info-capped.png', img.toPNG()));
    const capOk = await js(`(async () => {
      const panel = document.querySelector('#timeline-panel'), info = panel.getBoundingClientRect().height;
      const kids = [...document.querySelectorAll('#inspector > *')].filter((e) => e.offsetParent);
      const last = kids.reduce((a, e) => Math.max(a, e.getBoundingClientRect().bottom), 0);
      const gap = panel.getBoundingClientRect().bottom - last;
      const dbg = { mx: panel.style.maxHeight, mn: panel.style.minHeight, kids: kids.map((e) => e.className + ':' + Math.round(e.getBoundingClientRect().bottom)) };
      document.querySelector('#tl-view button[data-view="wave"]').click(); await new Promise((r) => setTimeout(r, 300));
      const wave = panel.getBoundingClientRect().height;
      window.__msp.prefs.panelSizes = ${JSON.stringify(capKeep)}; document.querySelector('#tabs button[data-tab=live]').click(); document.querySelector('#tabs button[data-tab=show]').click();
      return { info: Math.round(info), gap: Math.round(gap), wave: Math.round(wave), dbg };
    })()`);
    check('cue info stops at its fields when dragged up; the waveform can still be tall', capOk.gap < 40 && capOk.wave > capOk.info + 150, JSON.stringify(capOk));
    await js(`(() => { document.querySelector('#tl-view button[data-view="wave"]').click(); const sel = document.querySelector('#insp-pos'); sel.value = 'under'; sel.dispatchEvent(new Event('change')); })()`);
    await sleep(200);
    {
      const rr = await js(`(() => { const b = document.querySelector('#cuelist tbody tr').getBoundingClientRect(); return { x: Math.round(b.left + 120), y: Math.round(b.top + b.height / 2) }; })()`);
      win.webContents.sendInputEvent({ type: 'mouseDown', x: rr.x, y: rr.y, button: 'right', clickCount: 1 });
      win.webContents.sendInputEvent({ type: 'mouseUp', x: rr.x, y: rr.y, button: 'right', clickCount: 1 });
      await sleep(250);
      await win.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/context-menu.png', img.toPNG()));
      const n0 = await js(`window.__msp.S.show.cues.length`);
      await js(`[...document.querySelectorAll('#ctxmenu button')].find((b) => b.textContent.trim().startsWith('Duplicate')).click()`);
      await sleep(200);
      const n1 = await js(`window.__msp.S.show.cues.length`);
      check('right-click menu duplicates a cue', n1 === n0 + 1, `${n0} -> ${n1}`);
      await js(`window.__msp.mutate(() => { window.__msp.S.show.cues.splice(1, 1); window.__msp.S.selectedCueId = window.__msp.S.show.cues[0].id; })`);
    }
    // ---- Stop / Pause / Resume cues aimed at one cue; their cue info opens; pausing one cue
    {
      const song = await js(`window.__msp.S.show.cues[0].id`);
      await js(`(() => { const m = window.__msp; m.S.selectedCueId = '${song}'; m.addStopCue({ type: 'pause', target: '${song}' }); m.addStopCue({ type: 'resume', target: '${song}' }); })()`);
      await js(`document.querySelector('#insp-pos').value = 'swap'; document.querySelector('#insp-pos').dispatchEvent(new Event('change'))`);
      await sleep(200);
      const info = await js(`(() => { const m = window.__msp, S = m.S; const p = S.show.cues[1], r = S.show.cues[2];
        S.selectedCueId = p.id; m.renderAll();
        const v = document.querySelector('#tl-view'); const st = getComputedStyle(v);
        document.querySelector('#tl-view button[data-view="info"]').click();
        const tgt = document.querySelector('#inspector select[data-f="target"]');
        return { types: [p.type, r.type], names: [p.name, r.name], pe: st.pointerEvents, op: st.opacity, infoShown: document.querySelector('#timeline-panel').classList.contains('view-info'), target: tgt && tgt.value, rowType: document.querySelector('#cuelist tbody tr:nth-child(2) .c-type').textContent, blank: !!m.timeline.blank, dur: m.timeline.duration };
      })()`);
      check('pause and resume are their own cue types, aimed at a cue', info.types.join() === 'pause,resume' && info.target === song && info.rowType === 'Pause' && /^Pause /.test(info.names[0]), JSON.stringify(info));
      check('stop / pause cue info can be opened (not greyed out) and shows a blank timeline', info.pe !== 'none' && Number(info.op) === 1 && info.infoShown && info.blank, JSON.stringify(info));
      const n0 = await js(`window.__msp.S.show.cues.length`);
      await js(`(() => { const m = window.__msp; m.duplicateCue(m.S.show.cues[1]); })()`);
      const dup = await js(`(() => { const c = window.__msp.S.show.cues; return { n: c.length, same: c[1].id === c[2].id, type: c[2].type, target: c[2].target, indep: (c[2].target = 'x', c[1].target !== 'x') }; })()`);
      check('a pause cue duplicates with its own identity', dup.n === n0 + 1 && !dup.same && dup.type === 'pause' && dup.indep, JSON.stringify(dup));
      await js(`window.__msp.mutate(() => { window.__msp.S.show.cues.splice(2, 1); })`);
      // play the song, pause it with its pause cue, fire a light cue, then resume: it takes the lights back
      await js(`(() => { const m = window.__msp; m.mutate(() => { m.S.show.cues[1].fade = 0; m.S.show.cues[2].fade = 0; m.S.show.cues.push({ id: 'lc_blue', number: '99', name: 'Blue', type: 'light', sceneId: 'blue', fade: 0, follow: 'none' }); }); m.fireCue(m.S.show.cues[0]); })()`);
      await sleep(1200);
      await js(`window.__msp.fireCue(window.__msp.S.show.cues[1])`);
      await sleep(100);
      const p1 = await js(`(() => { const m = window.__msp, r = m.S.runs.get('${song}'); return { paused: r && r.paused, pos: r && m.audio.position(r) }; })()`);
      await sleep(500);
      const p2 = await js(`(() => { const m = window.__msp, r = m.S.runs.get('${song}'); return { paused: r && r.paused, pos: r && m.audio.position(r) }; })()`);
      check('a pause cue pauses just its target, holding its place', p1.paused && p2.paused && Math.abs(p1.pos - p2.pos) < 0.01, JSON.stringify([p1, p2]));
      await js(`window.__msp.fireCue(window.__msp.S.show.cues.find((c) => c.id === 'lc_blue'))`);
      await sleep(200);
      const took = await js(`window.__msp.S.lightSource.type`);
      await js(`window.__msp.fireCue(window.__msp.S.show.cues[2])`);
      await sleep(300);
      const back = await js(`(() => { const m = window.__msp, r = m.S.runs.get('${song}'); return { src: m.S.lightSource.type, owner: m.S.lightSource.cueId, paused: r && r.paused, pos: r && m.audio.position(r) }; })()`);
      check('while paused a light cue takes the lights; resume takes them back from the same place', took !== 'timeline' && back.src === 'timeline' && back.owner === song && !back.paused && back.pos >= p2.pos && back.pos < p2.pos + 0.6, JSON.stringify({ took, back, was: p2.pos }));
      // with fades: the pause cue fades the song down, then pauses; the resume cue fades it back up
      await js(`window.__msp.mutate(() => { const c = window.__msp.S.show.cues; c[1].fade = 0.6; c[2].fade = 0.6; })`);
      await js(`window.__msp.fireCue(window.__msp.S.show.cues[1])`);
      await sleep(250);
      const f1 = await js(`(() => { const r = window.__msp.S.runs.get('${song}'); return { pausing: !!r.pausing, paused: !!r.paused, g: r.hold.gain.value }; })()`);
      await sleep(700);
      const f2 = await js(`(() => { const m = window.__msp, r = m.S.runs.get('${song}'); return { paused: !!r.paused, pos: m.audio.position(r), g: r.hold.gain.value }; })()`);
      await js(`window.__msp.fireCue(window.__msp.S.show.cues[2])`);
      await sleep(250);
      const f3 = await js(`(() => { const r = window.__msp.S.runs.get('${song}'); return { paused: !!r.paused, g: r.hold.gain.value }; })()`);
      await sleep(700);
      const f4 = await js(`(() => { const r = window.__msp.S.runs.get('${song}'); return { paused: !!r.paused, g: r.hold.gain.value }; })()`);
      const fi = await js(`(() => { const m = window.__msp; m.S.selectedCueId = m.S.show.cues[1].id; m.renderAll(); return { label: [...document.querySelectorAll('#inspector label')].map((l) => l.textContent.trim()).find((t) => /^Fade out/.test(t)) || '', tl: m.timeline.blank && m.timeline.blank.ramp }; })()`);
      check('pause and resume cues fade: down then pause, back up on resume', f1.pausing && !f1.paused && f1.g < 0.95 && f2.paused && f2.g < 0.05 && !f3.paused && f3.g > 0.05 && f3.g < 0.95 && f4.g > 0.95 && !!fi.label && fi.tl === 'down', JSON.stringify({ f1, f2, f3, f4, fi }));
      await js(`(() => { const m = window.__msp; m.stopAll(0); m.mutate(() => { m.S.show.cues = m.S.show.cues.filter((c) => c.type === 'audio' || c.id === '__keep'); m.S.selectedCueId = m.S.show.cues[0].id; }); })()`);
      await sleep(300);
      // click the clock: remaining time shows big
      await js(`document.querySelector('#clock').click()`);
      const rem = await js(`window.__msp.prefs.clockRemain`);
      await js(`document.querySelector('#clock').click()`);
      await js(`(() => { document.querySelector('#tl-view button[data-view="wave"]').click(); const sel = document.querySelector('#insp-pos'); sel.value = 'under'; sel.dispatchEvent(new Event('change')); })()`);
      await sleep(200);
      check('clicking the clock switches elapsed / remaining', rem === true && (await js(`window.__msp.prefs.clockRemain`)) === false);
    }
    await js(`document.querySelector('#show-stage-toggle').click()`);
    await sleep(200);
    await win.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/layout-no-stage.png', img.toPNG()));
    check('stage view toggles off on the Show page', await js(`getComputedStyle(document.querySelector('#right-col')).display === 'none'`));
    await js(`document.querySelector('#show-stage-toggle').click()`);
    await js(`window.__msp.stopAll(0)`);
    // drag a timeline marker and check the guide shows and it lands on the grid
    const r = await js(`(() => { const t = window.__msp.timeline, b = t.canvas.getBoundingClientRect(); return { x: b.left + t.tx(2.5), y: b.bottom - 10, l: b.left, w: b.width, dur: t.viewDur, vs: t.viewStart }; })()`);
    const tx = (t) => Math.round(r.l + ((t - r.vs) / r.dur) * r.w);
    win.webContents.sendInputEvent({ type: 'mouseDown', x: Math.round(r.x) + 3, y: Math.round(r.y), button: 'left', clickCount: 1 });
    for (const t of [2.7, 2.9, 3.05, 3.08]) { win.webContents.sendInputEvent({ type: 'mouseMove', x: tx(t) + 3, y: Math.round(r.y), button: 'left' }); await sleep(40); }
    // Mouse moves arrive with the next painted frame, which can lag on a software-rendered test box.
    let guide = 'null';
    for (let i = 0; i < 20 && guide === 'null'; i++) { await sleep(50); guide = await js(`JSON.stringify(window.__msp.timeline.guide)`); }
    await win.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/timeline-guide.png', img.toPNG()));
    win.webContents.sendInputEvent({ type: 'mouseUp', x: tx(3.08) + 3, y: Math.round(r.y), button: 'left', clickCount: 1 });
    await sleep(150);
    const moved = await js(`window.__msp.S.show.cues[0].events.find((e) => e.sceneId === 'green').time`);
    check('dragging snaps and shows a guide', moved === 3 && guide.includes('grid'), `time=${moved} guide=${guide}`);
    await js(`window.__msp.mutate(() => {}); document.querySelector('#tl-snap').click();`);
    // stage: drag with guides
    await js(`document.querySelector('#tabs button[data-tab="stage"]').click()`);
    await sleep(300);
    const sp = await js(`(() => { const c = document.querySelector('#stage-canvas').getBoundingClientRect(); const f = window.__msp.S.show.fixtures; return { l: c.left, t: c.top, w: c.width, h: c.height, a: f[0].stage, b: f[1].stage }; })()`);
    const P = (x, y) => ({ x: Math.round(sp.l + x * sp.w), y: Math.round(sp.t + y * sp.h) });
    const a0 = P(sp.a.x, sp.a.y);
    win.webContents.sendInputEvent({ type: 'mouseDown', ...a0, button: 'left', clickCount: 1 });
    for (const k of [0.3, 0.6, 0.9]) { const q = P(sp.a.x + 0.05 * k, sp.a.y + (0.45 - sp.a.y) * k); win.webContents.sendInputEvent({ type: 'mouseMove', ...q, button: 'left' }); await sleep(40); }
    const q2 = P(sp.b.x + 0.004, 0.45); win.webContents.sendInputEvent({ type: 'mouseMove', x: P(sp.b.x, 0).x + 3, y: q2.y, button: 'left' });
    await sleep(120);
    await win.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/stage-guides.png', img.toPNG()));
    win.webContents.sendInputEvent({ type: 'mouseUp', x: P(sp.b.x, 0).x + 3, y: q2.y, button: 'left', clickCount: 1 });
    await sleep(150);
    const aligned = await js(`(() => { const f = window.__msp.S.show.fixtures; return f[0].stage.x === f[1].stage.x; })()`);
    check('stage guide lines fixtures up', aligned);
    // Light the set: a red and a blue par throw coloured light on the backdrop, mixing where they overlap.
    const setLight = await js(`(() => {
      const c = document.createElement('canvas'); c.style.cssText = 'position:fixed;left:0;top:0;width:400px;height:250px'; document.body.appendChild(c);
      c.getContext('2d', { willReadFrequently: true }); const v = new window.__msp.StageView(c);
      const fxs = [{ id: 'a', name: 'A', profile: 'drgb', address: 1, stage: { x: 0.4, y: 0.15, shape: 'par', angle: 0, beam: 1 } },
                   { id: 'b', name: 'B', profile: 'drgb', address: 5, stage: { x: 0.6, y: 0.15, shape: 'par', angle: 0, beam: 1 } }];
      const f = new Uint8Array(512); f.set([255, 255, 0, 0, 255, 0, 0, 255]);
      const px = (real, x, y) => { v.draw(fxs, f, { background: '#000000', floor: 0.8, haze: 0, showLabels: false, realistic: real, wall: '#ffffff', floorTone: '#ffffff', ambient: 0 }); const d = c.getContext('2d').getImageData(Math.round(x * c.width), Math.round(y * c.height), 1, 1).data; return [d[0], d[1], d[2]]; };
      const out = { redWall: px(true, 0.3, 0.55), mix: px(true, 0.5, 0.79), off: px(false, 0.3, 0.55) };
      c.remove(); return out; })()`);
    check('light the set: coloured spill and blending on the backdrop', setLight.redWall[0] > 40 && setLight.redWall[0] > setLight.redWall[2] * 2 && setLight.mix[0] > 40 && setLight.mix[2] > 40 && setLight.off[0] < setLight.redWall[0], JSON.stringify(setLight));
    await js(`document.querySelector('#tabs button[data-tab="show"]').click()`);
    await sleep(200);
    // ---- Fixture library
    await js(`document.querySelector('#tabs button[data-tab="patch"]').click()`);
    await sleep(600);
    const libAll = await js(`(() => { const s = document.querySelector('#lib-results'), o = [...s.options].filter((x) => !x.disabled);
      s.scrollTop = s.scrollHeight; const last = o[o.length - 1], r = last.getBoundingClientRect(), b = s.getBoundingClientRect();
      return { rows: o.length, count: document.querySelector('#lib-count').textContent, last: last.textContent, seen: r.height > 0 && r.top >= b.top && r.bottom <= b.bottom + 1 }; })()`);
    await sleep(600);
    libAll.stays = await js(`(() => { const s = document.querySelector('#lib-results'); return s.scrollTop > 0 && s.scrollTop + s.clientHeight >= s.scrollHeight - 2; })()`);
    await win.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/patch-library-end.png', img.toPNG()));
    check('fixture library lists every fixture, down to the last', libAll.rows > 300 && libAll.count === `${libAll.rows} of ${libAll.rows} fixtures` && libAll.seen && libAll.stays, JSON.stringify(libAll));
    await js(`(() => { const q = document.querySelector('#lib-q'); q.value = 'chauvet slimpar'; q.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await sleep(600);
    const libInfo = await js(`({ count: document.querySelector('#lib-count').textContent, first: document.querySelector('#lib-results').value })`);
    await win.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/patch-library.png', img.toPNG()));
    const nBefore = await js(`window.__msp.S.show.fixtures.length`);
    await js(`(() => { document.querySelector('#fx-count').value = 2; document.querySelector('#fx-addr').value = 100; document.querySelector('#fx-add').click(); })()`);
    await sleep(300);
    const added = await js(`window.__msp.S.show.fixtures.slice(-1)[0]`);
    check('fixture library search and add', libInfo.first && (await js(`window.__msp.S.show.fixtures.length`)) === nBefore + 2 && added.profile === 'library' && added.channels.length > 2,
      `${libInfo.count} · ${added.model && added.model.name} ${added.channels && added.channels.join(',')}`);
    await js(`window.__msp.mutate(() => { window.__msp.S.show.fixtures.splice(-2, 2); })`);
    await js(`document.querySelector('#tabs button[data-tab="show"]').click()`);
    // ---- Show-day safety: panic blacks out, house lights override, backups
    await js(`window.__msp.S.show.cues[0] && window.__msp.fireCue(window.__msp.S.show.cues[0], 1.5)`);
    await sleep(400);
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
    await sleep(400);
    check('panic stops audio and blacks out lights', (await js(`window.__msp.S.runs.size`)) === 0 && last && last[0] === 0 && (await js(`window.__msp.S.blackout`)), JSON.stringify(px()));
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'H' });
    win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'H' });
    await sleep(1400);
    check('house lights override blackout', last && last[0] > 150 && last[1] > 150, JSON.stringify(px()));
    await win.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/house.png', img.toPNG()));
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'H' });
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'B' });
    await sleep(1300);
    // Library lights whose channels have other names, as an older show has them saved, and lights Blackout can't turn off.
    const panicWith = async (fixtures) => {
      await js(`(() => { const m = window.__msp; m.S.show.fixtures.push(...${JSON.stringify(fixtures)}); m.S.lightSource = { type: 'static' }; m.S.look.fill(200, 399, 440); })()`);
      await sleep(300);
      const lit = Array.from(last.slice(399, 440));
      win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
      await sleep(400);
      const r = { lit, dark: Array.from(last.slice(399, 440)), says: await js(`document.querySelector('#toast').textContent`) };
      await js(`(() => { const m = window.__msp; document.querySelector('#blackout-btn').click(); m.S.look.fill(0, 399, 440); m.S.show.fixtures.splice(-${fixtures.length}); })()`);
      await sleep(200);
      return r;
    };
    const libBar = { id: 'boBar', name: 'Old bar', profile: 'library', address: 400, channels: ['Red Master', 'Green Master', 'Blue Master', 'Strobe Master'] };
    const libSpot = { id: 'boSpot', name: 'Old spot', profile: 'library', address: 410, channels: ['Pan', 'Tilt', 'Shutter'], defaults: { 2: 4 } };
    let po = await panicWith([libBar, libSpot]);
    check('panic turns off library lights with other channel names, and movers hold', po.lit.slice(0, 4).join() === '200,200,200,200' && po.dark.slice(0, 4).join() === '0,0,0,200' && po.dark.slice(10, 13).join() === '200,200,0' && /lights blacked out\. Press B/.test(po.says), JSON.stringify(po));
    po = await panicWith([libBar, { id: 'boPlain', name: 'Plain light', profile: 'custom', address: 420, channels: ['Ch 1', 'Ch 2'] }]);
    check('panic names a light that may still be on', po.dark.slice(20, 22).join() === '200,200' && /May still be on: Plain light$/.test(po.says), JSON.stringify(po));
    await js(`(() => { const m = window.__msp; m.S.sandbox = { held: new Uint8Array(m.S.lastFrame.length).fill(9), toRig: false }; })()`);
    po = await panicWith([libBar]);
    check('panic in the sandbox says the real lights are held', /real lights are still on/.test(po.says) && po.dark[0] === 9, JSON.stringify(po));
    await js(`(() => { window.__msp.S.sandbox = null; })()`); await sleep(200);
    const bkFile = await js(`(async () => { await window.__msp.backupNow('test'); return window.msp.backupDir(); })()`);
    const bks = fs.existsSync(bkFile) ? fs.readdirSync(bkFile).filter((f) => f.endsWith('.stageq')) : [];
    check('backup written to disk', bks.length > 0, bks.join(', '));
    check('update version compare', await js(`window.__msp.isNewer('v0.10.0', '0.9.9') && !window.__msp.isNewer('v0.4.0', '0.4.0')`));
    const saved = await js(`JSON.parse(localStorage.getItem('msp-autosave')).dirty`);
    check('autosave marks unsaved changes for recovery', saved === true, String(saved));
    // Channel value ranges: type them on the Patch page, then pick a function from the menu in Scenes & FX.
    await js(`document.querySelector('#tabs button[data-tab="patch"]').click()`);
    await sleep(300);
    await js(`document.querySelector('#patch-panel tr[data-fx="fx1"] button[data-act="edit-ch"]').click()`);
    await sleep(200);
    await js(`(() => { ((box, list) => { list.forEach(([to, what], i) => { const row = box.querySelectorAll('.rg-row')[i], n = row.querySelector('.rg-to'), w = row.querySelector('.rg-what'); n.focus(); n.value = to; n.dispatchEvent(new Event('input', { bubbles: true })); w.focus(); if ([...w.options].some((o) => o.value === what)) w.value = what; else { w.value = ' other'; } w.dispatchEvent(new Event('change', { bubbles: true })); if (w.value === ' other') { const o = row.querySelector('.rg-own'); o.value = what; o.dispatchEvent(new Event('input', { bubbles: true })); } }); })(document.querySelector('#ch-editor .ce-ranges[data-ch="3"]'), [[10, 'Off'], [255, 'Strobe slow to fast']]); document.querySelector('#ce-save').click(); })()`);
    await sleep(200);
    const rg = await js(`JSON.stringify(window.__msp.S.show.fixtures.find((f) => f.id === 'fx1').ranges)`);
    await js(`(() => { const m = window.__msp, S = m.S; m.mutate(() => { S.show.scenes.push({ id: 'rtest', name: 'Range test', color: '#888888', values: {} }); }); S.selectedSceneId = 'rtest'; document.querySelector('#tabs button[data-tab="scenes"]').click(); })()`);
    await sleep(300);
    const picked = await js(`(() => { const sel = document.querySelector('#fixture-cards .fx-card[data-fx="fx1"] select.frange[data-ch="3"]'); if (!sel) return 'no menu'; sel.value = '1'; sel.dispatchEvent(new Event('change', { bubbles: true })); const v = window.__msp.shownLook().values.fx1[3]; window.__msp.saveLook(); return v; })()`);
    check('channel value ranges: typed on Patch, picked from a menu in the look', rg === '{"3":[[0,10,"Off"],[11,255,"Strobe slow to fast"]]}' && picked === 133, `${rg} -> ${picked}`);
    // Channel names come from a menu on Patch: what was saved stays as it is, and what goes by a name follows it.
    const cm = await js(`(async () => {
      const m = window.__msp, S = m.S, wait = (n) => new Promise((r) => setTimeout(r, n)), $ = (q) => document.querySelector(q), out = {};
      const pick = (el, v) => { el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }, type = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
      window.__cmWas = JSON.stringify(S.show);
      const names = ['Dimer', ' rde', 'Rde 2', 'Ch 4', 'Gobo <1>', 'Zom'];
      S.show.fixtures.push(...[1, 2].map((i) => ({ id: 'cm' + i, name: 'Menu ' + i, profile: 'custom', address: 440 + i * 10, channels: [...names] })));
      S.show.cues.push({ id: 'cmcue', type: 'audio', name: 'Menu song', events: [], lightAuto: [{ id: 'l1', target: 'type:Custom', param: 'Zom', points: [{ t: 0, v: 1 }] }, { id: 'l2', target: 'fx:cm1', param: 'Dimer', points: [{ t: 0, v: 1 }] }] });
      S.show.fixtures = S.show.fixtures.filter((f) => f.profile !== 'custom' || f.id.startsWith('cm'));
      $('#tabs button[data-tab="patch"]').click(); await wait(200);
      const open = () => $('#patch-panel tr[data-fx="cm1"] [data-act="edit-ch"]').click(), sel = (i) => $('#ch-editor .ce-name[data-ch="' + i + '"]'), box = (i) => $('#ch-editor .ce-other[data-ch="' + i + '"]');
      const chs = (i) => S.show.fixtures.find((f) => f.id === 'cm' + i).channels, seen = (el) => el.getClientRects().length > 0;
      open(); out.boxes = names.map((_, i) => (seen(box(i)) ? box(i).value : sel(i).selectedOptions[0].textContent)); out.warn = /can't turn this one off/.test($('#ce-effects').textContent);
      $('#ce-save').click(); out.untouched = chs(1).join('|') === names.join('|') && chs(2).join('|') === names.join('|');
      pick(sel(0), 'Dimmer'); out.warnGone = !/can't turn/.test($('#ce-effects').textContent);
      pick(sel(1), 'Red'); pick(sel(5), 'Zoom'); pick(sel(3), ' other'); out.focus = document.activeElement === box(3); type(box(3), 'Gren'); out.typed = $('#ch-editor .ce-note:not(.hidden)') && box(3).parentElement.querySelector('.ce-note').textContent;
      out.follow = $('#ce-effects').textContent;
      $('#ce-all').click(); out.lost = $('#ce-effects').textContent; $('#ce-all').click();
      sel(0).scrollIntoView({ block: 'center' }); await wait(200);
      return out;
    })()`);
    await win.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/channel-menu.png', img.toPNG()));
    Object.assign(cm, await js(`(async () => {
      const m = window.__msp, S = m.S, wait = (n) => new Promise((r) => setTimeout(r, n)), $ = (q) => document.querySelector(q), out = {};
      const pick = (el, v) => { el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
      const at = () => S.show.fixtures.filter((f) => f.id.startsWith('cm')).map((f) => f.channels.join('|')), lines = () => S.show.cues.find((c) => c.id === 'cmcue').lightAuto.map((l) => l.param).join();
      $('#ce-save').click(); out.saved = at(); out.lines = lines();
      m.undo(); out.undone = [at()[0], lines()];
      m.loadShowData(JSON.parse(window.__cmWas), S.filePath); delete window.__cmWas; m.mutate(() => {}); // as it was
      return out;
    })()`));
    check('channel menu: names already in a show stay exactly as they are until changed', cm.untouched && cm.boxes.join('|') === 'Dimer| rde|Rde 2|Not named (Ch 4)|Gobo <1>|Zom', JSON.stringify(cm));
    check('channel menu: picking names fixes Blackout, and a typed name says what StageQ makes of it', cm.warn && cm.warnGone && cm.focus && /won't treat this as brightness or colour/.test(cm.typed), JSON.stringify(cm));
    check('channel menu: automation follows the new names, the window says what cannot, and one Undo takes it back', /2 automation lines will follow/.test(cm.follow) && /will stop working.*Zom in "Menu song"/.test(cm.lost)
      && cm.saved.every((x) => x === 'Dimmer|Red|Rde 2|Gren|Gobo <1>|Zoom') && cm.lines === 'Zoom,Dimmer' && cm.undone.join() === 'Dimer| rde|Rde 2|Ch 4|Gobo <1>|Zom,Zom,Dimer', JSON.stringify(cm));
    // Light profiles: a light set up once, with its modes, is there to add again. Patched lights are copies.
    const profFile = path.join(app.getPath('userData'), 'user-profiles.json');
    const profs = () => (fs.existsSync(profFile) ? JSON.parse(fs.readFileSync(profFile, 'utf8')).lights : []);
    const pf = await js(`(async () => {
      const m = window.__msp, S = m.S, wait = (n) => new Promise((r) => setTimeout(r, n)), $ = (q) => document.querySelector(q), $$ = (q) => [...document.querySelectorAll(q)], out = {};
      const pick = (el, v) => { el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }, type = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
      const last = () => S.show.fixtures.at(-1);
      window.__pfWas = JSON.stringify(S.show);
      $('#tabs button[data-tab="patch"]').click(); await wait(300);
      pick($('#fx-profile'), 'custom'); await wait(100); out.opens = !!$('#profile-dlg') && $('#fx-profile').value !== 'custom';
      type($('#pf-brand'), 'Budget'); out.needs = $('#pf-save').disabled && $('#pf-says').textContent; type($('#pf-model'), 'Par <54>');
      ['Dimmer', 'Red', 'Green', 'Strobe', 'Blue'].forEach((n, i) => { if (i) $('#pf-add').click(); pick($$('#profile-dlg .ce-name').at(-1), n); });
      const fill = (box, list) => { list.forEach(([to, what], i) => { const row = box.querySelectorAll('.rg-row')[i], n = row.querySelector('.rg-to'), w = row.querySelector('.rg-what'); n.focus(); n.value = to; n.dispatchEvent(new Event('input', { bubbles: true })); w.focus(); if ([...w.options].some((o) => o.value === what)) w.value = what; else { w.value = ' other'; } w.dispatchEvent(new Event('change', { bubbles: true })); if (w.value === ' other') { const o = row.querySelector('.rg-own'); o.value = what; o.dispatchEvent(new Event('input', { bubbles: true })); } }); }, rg = () => $$('#profile-dlg .ce-ranges')[3], shows = () => [...rg().querySelectorAll('.rg-row')].map((x) => x.querySelector('.rg-from').value + '-' + x.querySelector('.rg-to').value).join();
      out.rg = [shows()]; fill(rg(), [[7, 'No flash']]); out.rg.push(shows()); fill(rg(), [[7, 'No flash'], [99, 'Mine <1>'], [255, 'Strobe']]); out.rg.push(shows());
      const n0 = rg().querySelector('.rg-to'); n0.focus(); type(n0, '9'); out.rg.push(shows());
      const n1 = rg().querySelectorAll('.rg-to')[1]; n1.focus(); type(n1, '3'); out.rgBad = $('#pf-save').disabled && $('#pf-says').textContent; type(n1, '99');
      rg().querySelectorAll('.rg-del')[1].click(); out.rg.push(shows()); n0.focus(); type(n0, '7'); out.rg.push(shows()); $('[data-pfd="4"]').click();
      $('#pf-add-mode').click(); $('#pf-add').click(); pick($$('#profile-dlg .ce-name').at(-1), 'Blue'); 
      $('[data-pfm="0"]').click(); $('[data-pfm="1"]').click(); out.tabs = $$('#pf-modes [data-pfm]').map((b) => b.textContent + (b.className ? '*' : '')).join();
      // a third mode with sections
      $('#pf-add-mode').click(); $('[data-pfd="3"]').click(); type($('#pf-mode-name'), 'Pixels'); pick($('#pf-sections'), '3');
      out.sections = [$$('#profile-dlg .ce-name').map((x) => x.value).join(), $('#pf-type').value, $('#pf-sections').value];
      pick($('#pf-layout [data-bl="kind"]'), 'grid'); pick($('#pf-layout [data-bl="cols"]'), '3'); pick($('#pf-layout [data-bl="kind"]'), 'rings'); pick($('#pf-layout [data-bl="rings"]'), '1, 2');
      out.face = $('#pf-layout .bl-face').querySelectorAll('circle').length; $('[data-pfm="0"]').click(); out.noLayout = !$('#pf-layout [data-bl]'); $('[data-pfm="2"]').click(); out.layoutBack = $('#pf-layout [data-bl="rings"]').value;
      $('[data-pfm="0"]').click(); await wait(200); return out;
    })()`);
    await win.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/profile.png', img.toPNG()));
    Object.assign(pf, await js(`(async () => {
      const m = window.__msp, S = m.S, wait = (n) => new Promise((r) => setTimeout(r, n)), $ = (q) => document.querySelector(q), $$ = (q) => [...document.querySelectorAll(q)], out = {};
      const pick = (el, v) => { el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
      const last = () => S.show.fixtures.at(-1);
      $('#pf-save').click(); await wait(400);
      out.ready = [$('#lib-results optgroup').label, $('#lib-results').selectedOptions[0].textContent, $('#lib-mode').value].join('|');
      pick($('#lib-mode'), '2'); $('#fx-count').value = 1; $('#fx-add').click(); out.bar = [last().stage.shape, last().channels.length]; out.layout = last().layout; await wait(200); pick($('#lib-mode'), '1'); $('#fx-count').value = 1; $('#fx-add').click(); out.shape = last().stage.shape; out.added = [last().channels.join(), last().model.name, last().model.mode, JSON.stringify(last().ranges)].join('|'); await wait(200);
      $('#patch-panel').scrollTop = 0; return out;
    })()`));
    pf.file = profs();
    const exported = path.join(tmp, 'exported.json'), saving = new Promise((done) => win.webContents.session.once('will-download', (_e, item) => { item.setSavePath(exported); item.once('done', () => done(item.getFilename())); }));
    await js(`document.querySelector('[data-act="pf-export"]').click()`);
    pf.exportName = await Promise.race([saving, sleep(5000)]);
    // taken in again: asks before replacing, and keeps the one here when told to
    Object.assign(pf, await js(`(async () => { const m = window.__msp, text = ${JSON.stringify(fs.existsSync(exported) ? fs.readFileSync(exported, 'utf8') : '')}, ask = window.confirm, says = [];
      window.confirm = (x) => { says.push(x); return false; }; const no = await m.importFixtureText('x.json', text);
      window.confirm = () => true; await m.importFixtureText('x.json', text); m.renderPatch(); await new Promise((r) => setTimeout(r, 300)); document.querySelector('#patch-panel').scrollTop = 0;
      const mo = document.querySelector('#lib-mode'); mo.value = '1'; mo.dispatchEvent(new Event('change', { bubbles: true }));
      window.confirm = ask; return { refused: no === null && /Replace it/.test(says[0]) }; })()`));
    pf.whole = require('util').isDeepStrictEqual(profs()[0].modes, pf.file[0].modes) && profs().length === pf.file.length;
    await win.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/user-profiles.png', img.toPNG()));
    Object.assign(pf, await js(`(async () => {
      const m = window.__msp, S = m.S, wait = (n) => new Promise((r) => setTimeout(r, n)), $ = (q) => document.querySelector(q), $$ = (q) => [...document.querySelectorAll(q)], out = {};
      const pick = (el, v) => { el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }, type = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
      const last = () => S.show.fixtures.at(-1), ask = window.confirm; let asked = 0; window.confirm = () => { asked++; return true; };
      $('[data-act="pf-edit"]').click(); pick($$('#profile-dlg .ce-name')[0], 'Master'); $('#pf-save').click(); await wait(400);
      out.kept = last().channels[0]; $('#fx-count').value = 1; $('#fx-add').click(); out.fresh = last().channels[0]; await wait(200);
      $('[data-act="pf-copy"]').click(); out.copy = $('#pf-model').value; type($('#pf-model'), 'Par <54>'); out.clash = $('#pf-save').disabled && $('#pf-says').textContent;
      $('#profile-dlg').dispatchEvent(new Event('cancel', { cancelable: true })); await wait(50); out.closed = !$('#profile-dlg') && asked === 1;
      // a light that's already patched, with its value ranges
      $('#patch-panel tr[data-fx="fx1"] [data-act="edit-ch"]').click(); $('#ce-profile').click(); await wait(100); type($('#pf-model'), 'From the rig'); $('#pf-save').click(); await wait(400); out.open = !!$('#ch-editor');
      return new Promise((done) => { window.__pfAsk = ask; done(out); });
    })()`));
    pf.rig = profs().find((f) => f.n === 'From the rig');
    // Esc asks every time, not just the first
    await js(`(() => { window.__pfNo = 0; window.confirm = () => { window.__pfNo++; return false; }; document.querySelector('#lib-new').click(); })()`); await sleep(200);
    await js(`(() => { const b = document.querySelector('#pf-model'); b.value = 'Half done'; b.dispatchEvent(new Event('input', { bubbles: true })); b.focus(); })()`);
    for (let i = 0; i < 3; i++) { win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' }); win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' }); await sleep(120); }
    pf.esc = await js(`(async () => { const r = [window.__pfNo, document.querySelector('#pf-model')?.value]; window.confirm = () => true; document.querySelector('#pf-cancel').click(); await new Promise((x) => setTimeout(x, 100)); return r; })()`);
    // ranges past 255 (16-bit channels) nobody touched don't stop a save, and the most a file can hold opens quickly
    pf.wide = await js(`(async () => { const m = window.__msp, S = m.S, $ = (q) => document.querySelector(q), wait = (n) => new Promise((r) => setTimeout(r, n));
      $('#lib-q').value = 'ARRI L10-C'; $('#lib-q').dispatchEvent(new Event('input', { bubbles: true })); await wait(400);
      const mo = $('#lib-mode'); mo.value = [...mo.options].find((o) => /P06/.test(o.textContent)).value; mo.dispatchEvent(new Event('change', { bubbles: true })); $('#fx-count').value = 1; $('#fx-add').click(); await wait(300);
      const id = S.show.fixtures.at(-1).id, fx = () => S.show.fixtures.find((f) => f.id === id), was = JSON.stringify(fx().ranges);
      $('#patch-panel tr[data-fx="' + id + '"] [data-act="edit-ch"]').click(); const n = $('#ch-editor .ce-name'); n.value = 'Master'; n.dispatchEvent(new Event('change', { bubbles: true })); $('#ce-save').click(); await wait(100);
      const out = { wide: /[0-9]{5}/.test(was), same: JSON.stringify(fx().ranges) === was, name: fx().channels[0] };
      $('#ce-profile').click(); await wait(200); out.ready = !$('#pf-save').disabled; $('#pf-cancel').click();
      window.confirm = () => true; const ranges = Array.from({ length: 250 }, (_, i) => [i, i, 'x' + i]);
      await m.importFixtureText('big.json', JSON.stringify({ format: 'stageq-light-profile', version: 1, model: 'Big', modes: [{ channels: Array(16).fill({ name: 'Mode', ranges }) }] })); m.renderPatch(); await wait(400);
      const t = performance.now(); $('[data-act="pf-edit"]').click(); $('#profile-dlg').getBoundingClientRect(); out.rows = document.querySelectorAll('#profile-dlg .rg-row').length; out.ms = Math.round(performance.now() - t); $('#pf-cancel').click(); await wait(200);
      $('[data-act="pf-remove"]').click(); await wait(300); $('#lib-q').value = ''; $('#lib-q').dispatchEvent(new Event('input', { bubbles: true })); await wait(300); return out; })()`);
    // a library light with resting values, movement and beam: saved from Patch, a new one sends the same
    pf.same = await js(`(async () => { const m = window.__msp, S = m.S, $ = (q) => document.querySelector(q), wait = (n) => new Promise((r) => setTimeout(r, n)), last = () => S.show.fixtures.at(-1);
      const search = async (x) => { $('#lib-q').value = x; $('#lib-q').dispatchEvent(new Event('input', { bubbles: true })); await wait(400); }, add = async () => { $('#fx-count').value = 1; $('#fx-add').click(); await wait(300); return last(); };
      await search('Spica 250M'); const a = structuredClone(await add());
      $('#patch-panel tr[data-fx="' + a.id + '"] [data-act="edit-ch"]').click(); $('#ce-profile').click(); await wait(200);
      const mo = $('#pf-model'); mo.value = 'Spica mine'; mo.dispatchEvent(new Event('input', { bubbles: true })); $('#pf-save').click(); await wait(400);
      await search('Spica mine'); const b = await add(), pickOf = (f) => JSON.stringify([f.channels, f.defaults, f.pt, f.beamDeg, f.model.cat, f.ranges]);
      $('[data-act="pf-remove"]').click(); await wait(300); await search(''); return { rest: Object.keys(a.defaults || {}).length, same: pickOf(a) === pickOf(b), key: b.model.key !== a.model.key }; })()`);
    Object.assign(pf, await js(`(async () => {
      const m = window.__msp, S = m.S, wait = (n) => new Promise((r) => setTimeout(r, n)), $ = (q) => document.querySelector(q);
      for (const n of ['Par <54>', 'From the rig']) { const o = [...document.querySelectorAll('#lib-results option')].find((x) => x.textContent.endsWith(n)), l = $('#lib-results'); l.value = o.value; l.dispatchEvent(new Event('change', { bubbles: true })); $('[data-act="pf-remove"]').click(); await wait(400); }
      window.confirm = window.__pfAsk; const still = S.show.fixtures.findLast((f) => f.model?.name === 'Par <54>').channels.length;
      m.loadShowData(JSON.parse(window.__pfWas), S.filePath); delete window.__pfWas; m.mutate(() => {});
      return { still };
    })()`));
    pf.left = profs().filter((f) => f.k.startsWith('mine/')).length;
    check('light profiles: made in one window, with modes and value ranges, and saved outside the app', pf.opens && /Type the model/.test(pf.needs) && pf.tabs === '4-channel,5-channel*' && pf.file[0].modes.length === 3
      && pf.file[0].n === 'Par <54>' && JSON.stringify(pf.file[0].modes.slice(0, 2).map((x) => x.c.join())) === '["Dimmer,Red,Green,Strobe","Dimmer,Red,Green,Strobe,Blue"]', JSON.stringify(pf));
    check('value ranges: the next box appears until 255, the rows stay joined up, and a wrong number is caught', pf.rg.join(' ') === '0- 0-7,8- 0-7,8-99,100-255 0-9,10-99,100-255 0-9,10-255 0-7,8-255' && /Channel 4, range from 10: it can't end before 10/.test(pf.rgBad), JSON.stringify(pf));
    check('light profiles: under User profiles in the library, ready to add', pf.ready === 'User profiles|Budget · Par <54>|0' && pf.added === 'Dimmer,Red,Green,Strobe,Blue|Par <54>|5-channel|{"3":[[0,7,"No flash"],[8,255,"Strobe"]]}', JSON.stringify(pf));
    check('light profiles: sections fill in their channels, and the light gets the beam type', pf.sections.join('|') === 'Dimmer,Red,Green,Blue,Red,Green,Blue,Red,Green,Blue|pixel|3' && pf.bar.join() === 'pixel,10' && pf.shape === 'par', JSON.stringify(pf));
    check('light profiles: a beam layout is chosen in the window, saved, and on the light that is added', pf.face === 3 && pf.noLayout && pf.layoutBack === '1, 2' && [pf.layout, pf.file[0].modes[2].layout].every((x) => JSON.stringify(x) === '{"kind":"rings","rings":[1,2]}'), JSON.stringify(pf));
    check('light profiles: exported to a file and imported whole, asking before it replaces one', pf.exportName === 'Budget Par -54- light profile.json' && pf.refused && pf.whole, JSON.stringify(pf));
    check('light profiles: changing or removing one leaves patched lights alone', pf.kept === 'Dimmer' && pf.fresh === 'Master' && pf.still === 5 && pf.left === 0, JSON.stringify(pf));
    check('light profiles: a copy needs its own name, and closing asks first', pf.copy === 'Par <54> copy' && /already have/.test(pf.clash) && pf.closed, JSON.stringify(pf));
    check('light profiles: Esc asks every time before it closes an unfinished one', pf.esc.join() === '3,Half done', JSON.stringify(pf.esc));
    check('value ranges: 16-bit ones nobody touched are saved as they are, and a very big profile still opens', pf.wide.wide && pf.wide.same && pf.wide.name === 'Master' && pf.wide.ready && pf.wide.rows >= 4000 && pf.wide.ms < 5000, JSON.stringify(pf.wide));
    check('light profiles: saved from a library light, it keeps the resting values, movement and beam', pf.same.rest > 0 && pf.same.same && pf.same.key, JSON.stringify(pf.same));
    check('light profiles: a patched light can be saved as one, with its value ranges', pf.open && pf.rig.modes[0].c.join() === 'Dimmer,Red,Green,Blue' && /Strobe slow to fast/.test(JSON.stringify(pf.rig.rt)), JSON.stringify(pf));
    // Colour wheel: drag it to colour the ticked fixtures; sections of a light bar; folded colour faders.
    await js(`(() => { const m = window.__msp, S = m.S; m.mutate(() => {
      S.show.fixtures.push({ id: 'cwbar', name: 'Light bar', profile: 'custom', address: 200, channels: ['Dimmer', 'Strobe', ...Array(4).fill(['Red', 'Green', 'Blue', 'White']).flat()] });
      S.show.fixtures.push({ id: 'cwuv', name: 'Six colour par', profile: 'rgbwauv', address: 230 });
      S.show.fixtures.push({ id: 'cwdim', name: 'Plain dimmer', profile: 'dimmer', address: 240 });
      S.show.scenes.push({ id: 'cwtest', name: 'Wheel test', color: '#888888', values: {} }); });
      S.selectedSceneId = 'cwtest'; S.selectedFixtures.clear(); document.querySelector('#tabs button[data-tab="scenes"]').click(); m.renderAll(); })()`);
    await sleep(300);
    const cwVals = () => js(`JSON.parse(JSON.stringify(window.__msp.shownLook().values))`);
    const cwTick = (id) => js(`document.querySelector('#fixture-cards .fx-card[data-fx="${id}"] .fx-sel').click()`);
    // real mouse input: x and y are -1 to 1 across the wheel
    const cwDrag = async (pts) => {
      const r = await js(`(() => { const el = document.querySelector('.cw-wheel'); el.scrollIntoView({ block: 'center' }); const b = el.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, r: b.width / 2 }; })()`);
      const at = ([x, y]) => ({ x: Math.round(r.x + x * r.r), y: Math.round(r.y + y * r.r) });
      win.webContents.sendInputEvent({ type: 'mouseDown', button: 'left', clickCount: 1, ...at(pts[0]) });
      for (const p of pts) { win.webContents.sendInputEvent({ type: 'mouseMove', button: 'left', modifiers: ['leftButtonDown'], ...at(p) }); await sleep(40); }
      win.webContents.sendInputEvent({ type: 'mouseUp', button: 'left', clickCount: 1, ...at(pts[pts.length - 1]) });
      await sleep(120);
    };
    await cwDrag([[0, -0.9]]);
    check('colour wheel does nothing until a fixture is ticked', Object.keys(await cwVals()).length === 0);
    for (const id of ['fx1', 'cwbar', 'cwuv', 'cwdim']) await cwTick(id);
    const undo0 = await js(`window.__msp.S.undo.length`);
    await cwDrag([[0, 0], [0.4, 0.3], [0, -1.2]]); // ends past the edge, straight up: pure red
    const red = await cwVals();
    check('dragging the colour wheel colours every ticked fixture and every section, as one undo step',
      red.fx1[1] === 255 && red.fx1[2] === 0 && red.cwbar[0] === 255 && [2, 6, 10, 14].every((i) => red.cwbar[i] === 255 && red.cwbar[i + 1] === 0 && red.cwbar[i + 3] === 0)
      && red.cwuv[0] === 255 && red.cwuv[4] === 0 && !red.cwdim && (await js(`window.__msp.S.undo.length`)) === undo0 + 1, JSON.stringify(red));
    await js(`document.querySelector('.cw-secs [data-sec="1"]').click()`);
    await cwDrag([[0, 0]]); // the middle: white
    const sec = await cwVals();
    check('picking a section colours only that section of the bar, white on its white LED, and the other ticked lights', sec.cwbar[6] <= 3 && sec.cwbar[9] === 255 && sec.cwbar[2] === 255 && sec.cwbar[5] === 0 && sec.fx1[1] >= 250 && sec.fx1[2] >= 250, JSON.stringify(sec));
    await js(`document.querySelector('.cw-secs [data-sec="all"]').click()`);
    const cwUi = await js(`(async () => {
      const hex = document.querySelector('.cw-hex'); hex.value = '#0000ff'; hex.dispatchEvent(new Event('change', { bubbles: true }));
      const uv = document.querySelector('.cw-x[data-x="UV"]'); uv.value = '90'; uv.dispatchEvent(new Event('input', { bubbles: true })); uv.dispatchEvent(new Event('change', { bubbles: true }));
      const bar = () => document.querySelector('.fx-card[data-fx="cwbar"]'), shown = () => [...bar().querySelectorAll('.fader')].filter((f) => f.offsetParent).length;
      const folded = shown(); bar().querySelector('.fx-every').click(); const open = shown(); bar().querySelector('.fx-every').click();
      return { folded, open, again: shown(), hex: document.querySelector('.cw-hex').value, secs: [...bar().querySelectorAll('.cw-secs i')].map((i) => i.style.background), note: document.querySelector('.cw-note').textContent, par: [...document.querySelectorAll('.fx-card[data-fx="fx1"] .fader')].filter((f) => f.offsetParent).length };
    })()`);
    const blue = await cwVals();
    check('typed colour code and UV slider; a light bar shows one set of colour faders, or all 16', blue.fx1[3] === 255 && blue.fx1[1] === 0 && blue.cwuv[2] === 255 && blue.cwuv[5] === 90 && cwUi.folded === 6 && cwUi.open === 18 && cwUi.again === 6
      && cwUi.par === 4 && cwUi.hex === '#0000ff' && cwUi.secs.length === 4 && cwUi.secs.every((c) => c === 'rgb(0, 0, 255)') && /1 of the 4/.test(cwUi.note), JSON.stringify(cwUi));
    const tog = await js(`(() => { const v = () => ({ ...window.__msp.shownLook().values.cwbar });
      const card = () => document.querySelector('.fx-card[data-fx="cwbar"]');
      const move = (name, n) => { const f = [...card().querySelectorAll('.fader')].find((x) => x.offsetParent && x.dataset.name === name), r = f.querySelector('input[type=range]'); r.value = n; r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); };
      const text = (name) => [...card().querySelectorAll('.fader')].find((x) => x.offsetParent && x.dataset.name === name).querySelector('.fval').textContent;
      move('Red', 77); const all = v();
      card().querySelector('[data-sec="2"]').click(); move('Red', 200); const one = v(), t1 = text('Red');
      card().querySelector('[data-sec="all"]').click(); const t2 = text('Red');
      return { all: [2, 6, 10, 14].map((i) => all[i]), one: [2, 6, 10, 14].map((i) => one[i]), t1, t2, par: window.__msp.shownLook().values.fx1[1] }; })()`);
    check('one fader moves every section of a light bar together; picking a section moves only that one', JSON.stringify(tog) === JSON.stringify({ all: [77, 77, 77, 77], one: [77, 77, 200, 77], t1: '200', t2: 'mixed', par: 77 }), JSON.stringify(tog));
    await cwDrag([[0, 0], [-0.8, 0.46]]); // back to one colour: blue
    const cueSel = await js(`window.__msp.S.selectedCueId`);
    await js(`document.querySelector('.cw-wheel').focus()`);
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Right' }); win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Right' });
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Down' }); win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Down' });
    await sleep(150);
    const nud = await cwVals();
    check('arrow keys nudge the wheel and nothing else', nud.fx1[3] === 255 && nud.fx1[1] > 0 && nud.fx1[2] > 0 && (await js(`window.__msp.S.selectedCueId`)) === cueSel, JSON.stringify(nud.fx1));
    // The picker stays in reach at the bottom of a long list of cards, and each bar keeps its own ticked sections.
    const reach = await js(`(async () => { const m = window.__msp, S = m.S, ed = document.querySelector('#scene-editor'), $ = (q) => document.querySelector(q);
      m.mutate(() => { S.show.fixtures.push({ ...S.show.fixtures.find((f) => f.id === 'cwbar'), id: 'cwbar2', name: 'Light bar 2', address: 260 }); }); m.renderSceneEditor();
      const wait = () => new Promise((r) => setTimeout(r, 60)), click = async (q) => { $(q).click(); await wait(); };
      const type = (q, v) => { const b = $(q); b.focus(); b.value = v; b.dispatchEvent(new Event('change', { bubbles: true })); return document.activeElement === b; };
      const vals = () => JSON.parse(JSON.stringify(m.shownLook().values));
      if ($('.fx-card[data-fx="cwdim"] .fx-sel').checked) await click('.fx-card[data-fx="cwdim"] .fx-sel');
      ed.scrollTop = ed.scrollHeight - ed.clientHeight - 100; await wait();
      const top0 = ed.scrollTop, cardTop = () => $('.fx-card[data-fx="cwbar2"]').getBoundingClientRect().top, card0 = cardTop();
      await click('.fx-card[data-fx="cwbar"] [data-sec="0"]'); await click('.fx-card[data-fx="cwbar2"] [data-sec="2"]');
      const p = $('#colour-panel').getBoundingClientRect(), e = ed.getBoundingClientRect();
      const inView = p.top >= e.top - 1 && p.bottom < e.bottom && $('.cw-wheel').contains(document.elementFromPoint(p.left + 60, p.top + p.height / 2));
      const before = vals(), says = $('.cw-target').textContent, some = $('#colour-panel [data-sec="0"]').className, ticked = S.selectedFixtures.has('cwbar2'), undo = S.undo.length;
      const kept = type('.cw-hex', '#102030') && type('.cw-rgb[data-c="0"]', '200') && type('.cw-rgb[data-c="1"]', '999');
      const steps = S.undo.length - undo, hex = $('.cw-hex').value, rgb = [...document.querySelectorAll('.cw-rgb')].map((b) => b.value).join();
      $('.cw-rgb[data-c="1"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', shiftKey: true, bubbles: true }));
      const nudged = $('.cw-hex').value, after = vals(); type('.cw-rgb[data-c="2"]', 'x'); const bad = $('.cw-rgb[data-c="2"]').value;
      await wait(); const moved = cardTop() - card0;
      await click('#colour-panel [data-sec="1"]'); const both = $('.cw-target').textContent; await click('#colour-panel [data-sec="all"]'); const all = $('.cw-target').textContent;
      // section 2 ticked on the first bar only: its Red fader leaves the other bar's other sections alone
      await click('.fx-card[data-fx="cwbar"] [data-sec="1"]'); const v0 = vals().cwbar2, f = [...document.querySelectorAll('.fx-card[data-fx="cwbar"] .fader')].find((x) => x.offsetParent && x.dataset.name === 'Red').querySelector('input[type=range]');
      f.value = 99; f.dispatchEvent(new Event('input', { bubbles: true })); f.dispatchEvent(new Event('change', { bubbles: true })); await wait();
      const v1 = vals(), lone = { own: [2, 6, 10, 14].map((i) => v1.cwbar[i] === 99), other: [2, 6, 10, 14].map((i) => v1.cwbar2[i] !== v0[i]), six: v1.cwbar2[6] };
      return { top0, moved, lone, inView, says, some, ticked, kept, steps, hex, rgb, nudged, bad, both, all, before, after }; })()`);
    const same = (id, from, to) => { for (let i = from; i < to; i++) if (((reach.before[id] || {})[i]) !== ((reach.after[id] || {})[i])) return false; return true; };
    check('the colour picker stays in view at the bottom of the cards, and says what it colours', reach.top0 > 100 && Math.abs(reach.moved) < 10 && reach.inView && reach.ticked
      && /Light bar \(section 1\)/.test(reach.says) && /Light bar 2 \(section 3\)/.test(reach.says) && reach.some === 'some' && /Light bar \(sections 1, 2\).*Light bar 2 \(sections 2, 3\)/.test(reach.both) && !/section/.test(reach.all), JSON.stringify(reach));
    check('a section ticked on one bar: its fader moves only that section on the other ticked bars', JSON.stringify(reach.lone) === JSON.stringify({ own: [false, true, false, false], other: [false, true, false, false], six: 99 }), JSON.stringify(reach.lone));
    check('typed red, green and blue colour each bar\'s own ticked sections, and match the hex box', reach.kept && reach.steps === 3 && reach.hex === '#c8ff30' && reach.rgb === '200,255,48' && reach.nudged === '#c8f530' && reach.bad === '48'
      && same('cwbar', 6, 18) && same('cwbar2', 2, 10) && same('cwbar2', 14, 18) && !same('cwbar', 2, 6) && !same('cwbar2', 10, 14) && reach.after.fx1[1] === 200 && reach.after.fx1[2] === 245 && reach.after.fx1[3] === 48, JSON.stringify(reach.after));
    await win.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/colour-wheel.png', img.toPNG()));
    await js(`(() => { const m = window.__msp, S = m.S; m.mutate(() => { S.show.fixtures = S.show.fixtures.filter((f) => !/^cw/.test(f.id)); S.show.scenes = S.show.scenes.filter((x) => x.id !== 'cwtest'); }); S.selectedFixtures.clear(); S.selectedSceneId = 'rtest'; m.renderAll(); document.querySelector('#tabs button[data-tab="show"]').click(); })()`);
    await sleep(150);
    // Import a QLC+ fixture file, then add it from the library picker: its value ranges come along.
    const qxf = fs.readFileSync(path.join(__dirname, 'fixtures', 'czgor-par.qxf'), 'utf8');
    await js(`document.querySelector('#tabs button[data-tab="patch"]').click()`);
    await sleep(200);
    const imp = await js(`(async () => { const m = window.__msp; const f = await m.importFixtureText('czgor-par.qxf', ${JSON.stringify(qxf)}); m.renderPatch(); await new Promise((r) => setTimeout(r, 300));
      const n0 = m.S.show.fixtures.length; document.querySelector('#fx-add').click(); await new Promise((r) => setTimeout(r, 200));
      const added = m.S.show.fixtures.slice(n0); return { name: f.n, n: added.length, chs: added[0] && added[0].channels.join(','), ranges: added[0] && JSON.stringify(added[0].ranges && added[0].ranges[4]) }; })()`);
    check('import a QLC+ fixture file and patch it with its value ranges', imp.name === '36W RGB Par' && imp.n > 0 && imp.chs === 'Dimmer,Red,Green,Blue,Strobe,Mode,Speed' && imp.ranges === '[[0,7,"No flash"],[8,255,"Strobe slow to fast"]]', JSON.stringify(imp));
    await js(`document.querySelector('#tabs button[data-tab="show"]').click()`);
    // Moving heads: the position pad and dragging on the 2D preview write Pan / Tilt into the scene.
    const pad = await js(`(async () => {
      const m = window.__msp, S = m.S;
      m.mutate(() => { S.show.scenes.push({ id: 'aim', name: 'Aim', color: '#ffffff', values: { fx3: { 2: 255, 3: 255, 4: 120, 5: 0 } } }); });
      S.looksMode = 'scenes'; S.selectedSceneId = 'aim';
      document.querySelector('#tabs button[data-tab="scenes"]').click();
      m.renderSceneEditor();
      await new Promise((r) => setTimeout(r, 200));
      const el = document.querySelector('.pos-pad[data-fx="fx3"]');
      const r = el.getBoundingClientRect();
      const ev = (type, x, y) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, pointerId: 1, button: 0 }));
      ev('pointerdown', r.left + r.width / 2, r.top + r.height / 2);
      ev('pointermove', r.right - 1, r.top + 1);
      ev('pointerup', r.right - 1, r.top + 1);
      return m.scenePanTilt(m.shownLook(), S.show.fixtures.find((f) => f.id === 'fx3'));
    })()`);
    check('mover position pad sets pan and tilt in the scene', pad.pan > 0.97 && pad.tilt > 0.97, JSON.stringify(pad));
    const aim2d = await js(`(async () => {
      const m = window.__msp, S = m.S;
      const fx = S.show.fixtures.find((f) => f.id === 'fx3');
      if (m.fxDual.mode !== '2d') m.fxDual.set('2d');
      await new Promise((r) => setTimeout(r, 300));
      const c = document.querySelector('#fx-stage');
      const r = c.getBoundingClientRect();
      const fl = S.show.stage.floor;
      const mk = (type, x, y, t) => (t || window).dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: r.left + x * r.width, clientY: r.top + y * r.height, button: 0 }));
      mk('mousedown', fx.stage.x, fx.stage.y, c);
      mk('mousemove', 0.25, 0.95);
      mk('mouseup', 0.25, 0.95);
      const aim = await import('./aim.js');
      const pt = m.scenePanTilt(m.shownLook(), fx);
      const size = aim.stageSize(S.show.stage);
      const want = [(0.25 - 0.5) * size.w, 0, (0.95 - fl) / (1 - fl) * size.d];
      const hit = aim.beamHit(aim.fixturePos(fx, S.show.stage), aim.beamDir(fx, S.show.stage, pt), S.show.stage);
      return { want, got: hit.point.map((v) => Math.round(v * 100) / 100), err: Math.hypot(hit.point[0] - want[0], hit.point[1] - want[1], hit.point[2] - want[2]) };
    })()`);
    check('drag a mover on the 2D preview to aim it at the floor', aim2d.err < 0.25, JSON.stringify(aim2d));
    // 3D view: renders the rig, and dragging a mover's target ring aims it.
    const aim3d = await js(`(async () => {
      const m = window.__msp, S = m.S;
      document.querySelector('#fx-stage-wrap .view-toggle button[data-m="3d"]').click();
      await new Promise((r) => setTimeout(r, 600));
      const v3 = m.fxDual.v3;
      if (!v3 || v3.failed) return { failed: true, mode: m.fxDual.mode };
      const it = v3.items.get('fx3');
      const c = document.querySelector('#fx-stage-3d');
      const r = c.getBoundingClientRect();
      const scr = (p) => { const v = p.clone().project(v3.camera); return [r.left + (v.x * 0.5 + 0.5) * r.width, r.top + (-v.y * 0.5 + 0.5) * r.height]; };
      const a = scr(it.ring.position);
      const b = scr(it.ring.position.clone().set(-2, 0, 5));
      c.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: a[0], clientY: a[1], button: 0 }));
      window.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: b[0], clientY: b[1], button: 0 }));
      window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: b[0], clientY: b[1], button: 0 }));
      await new Promise((r) => setTimeout(r, 200));
      const fx = S.show.fixtures.find((f) => f.id === 'fx3');
      const aim = await import('./aim.js');
      const pt = m.scenePanTilt(m.shownLook(), fx);
      const hit = aim.beamHit(aim.fixturePos(fx, S.show.stage), aim.beamDir(fx, S.show.stage, pt), S.show.stage);
      const out = { items: v3.items.size, fixtures: S.show.fixtures.length, got: hit.point.map((v) => Math.round(v * 100) / 100), err: Math.hypot(hit.point[0] + 2, hit.point[1], hit.point[2] - 5) };
      // the backdrop picks up the colour of the lights (spill), like "Light the set" in 2D
      const px = v3.wallLmCanvas.getContext('2d').getImageData(0, 0, v3.wallLmCanvas.width, v3.wallLmCanvas.height).data;
      const sum = [0, 0, 0]; for (let i = 0; i < px.length; i += 4) { sum[0] += px[i]; sum[1] += px[i + 1]; sum[2] += px[i + 2]; }
      const n = px.length / 4;
      out.spill = sum.map((v) => Math.round((v / n / 255) * 1000) / 1000);
      document.querySelector('#fx-stage-wrap .view-toggle button[data-m="2d"]').click();
      return out;
    })()`);
    check('3D view draws the rig and dragging a mover target aims it', !aim3d.failed && aim3d.items === aim3d.fixtures && aim3d.err < 0.3, JSON.stringify(aim3d));
    check('3D backdrop takes the colour of the light on it', !!aim3d.spill && aim3d.spill[0] > 0.005 && aim3d.spill[0] > aim3d.spill[2] * 1.5, JSON.stringify(aim3d.spill));
    // Clicking a light on the preview shows just that light, with only the controls it has. Dragging still aims.
    const pick = await js(`(async () => {
      const m = window.__msp, S = m.S, $ = (q) => document.querySelector(q), wait = (ms) => new Promise((r) => setTimeout(r, ms));
      m.mutate(() => {
        S.show.fixtures.push({ id: 'pkbar', name: 'Pick bar', profile: 'custom', address: 200, channels: ['Dimmer', ...Array(4).fill(['Red', 'Green', 'Blue']).flat()], stage: { x: 0.2, y: 0.6, shape: 'bar' } });
        S.show.fixtures.push({ id: 'pkdim', name: 'Pick dimmer', profile: 'dimmer', address: 240, stage: { x: 0.8, y: 0.6, shape: 'par' } });
        S.show.fixtures.push({ id: 'pkrelay', name: 'Pick relay', profile: 'custom', address: 250, channels: ['Relay'], stage: { x: 0.8, y: 0.45, shape: 'par' } });
        S.show.fixtures.find((f) => f.id === 'fx3').stage = { x: 0.5, y: 0.3, shape: 'moverbeam' };
      }, { render: false });
      S.selectedFixtures.clear(); m.renderSceneEditor(); await wait(300);
      const look = () => JSON.stringify(m.shownLook().values), fx = (id) => S.show.fixtures.find((f) => f.id === id);
      const press = (c, x, y, { dx = 0, shift = false } = {}) => {
        const mk = (type, to, x1) => to.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: x1, clientY: y, button: 0, shiftKey: shift }));
        mk('mousedown', c, x); if (dx) mk('mousemove', window, x + dx); mk('mouseup', window, x + dx);
      };
      const at2 = (x, y, o) => { const c = $('#fx-stage'), r = c.getBoundingClientRect(); press(c, r.left + x * r.width + (o?.off || 0), r.top + y * r.height, o); };
      const on2 = (id, o) => at2(fx(id).stage.x, fx(id).stage.y, o);
      const seen = (q) => !!$(q) && $(q).offsetParent !== null;
      const state = () => ({ cards: [...document.querySelectorAll('.fx-card')].map((c) => c.dataset.fx).join(), wheel: seen('.cw-wheel'), dimmer: seen('#sel-int'), sections: seen('#colour-panel .cw-secs'), pad: seen('.pos-pad'), rm: [...document.querySelectorAll('[data-rm]')].map((b) => b.dataset.rm).join() });
      const n = S.show.fixtures.length, look0 = look(), undo0 = S.undo.length, out = { n };
      on2('fx3', { dx: 2 }); out.mover = state(); // a shaky click
      on2('pkbar', { off: 20 }); out.bar = state(); // near the end of the bar
      on2('pkdim'); out.dim = state();
      on2('pkrelay'); out.relay = state();
      out.still = look() === look0 && S.undo.length === undo0;
      on2('pkbar', { shift: true }); out.two = state().cards;
      on2('pkbar', { shift: true }); out.one = state().cards;
      $('#fx-show-all').click(); out.back = document.querySelectorAll('.fx-card').length; out.kept = [...S.selectedFixtures].join();
      on2('fx3'); at2(0.5, 0.75); out.empty = [document.querySelectorAll('.fx-card').length, S.selectedFixtures.size];
      on2('fx3', { dx: 60 }); out.dragged = look() !== look0 && S.undo.length === undo0 + 1 && S.selectedFixtures.size === 0;
      const look1 = look();
      m.fxDual.set('3d'); await wait(600);
      const v3 = m.fxDual.v3, c3 = $('#fx-stage-3d'), r3 = c3.getBoundingClientRect();
      const on3 = (id, o) => { const v = v3.items.get(id).head.position.clone().project(v3.camera); press(c3, r3.left + (v.x * 0.5 + 0.5) * r3.width, r3.top + (0.5 - v.y * 0.5) * r3.height, o); };
      const cam = JSON.stringify(v3.cam);
      on3('fx3', { dx: 2 }); out.mover3 = state().cards; on3('pkdim', { dx: 2 }); out.dim3 = state().cards;
      out.still3 = look() === look1 && JSON.stringify(v3.cam) === cam;
      m.fxDual.set('2d'); await wait(200);
      return out;
    })()`);
    check('clicking a light on the preview shows only it, with only the controls it has', pick.mover.cards === 'fx3' && pick.mover.pad && pick.mover.wheel && /position/.test(pick.mover.rm)
      && pick.bar.cards === 'pkbar' && pick.bar.sections && !pick.bar.pad && pick.bar.rm === 'colour,dimmer,all'
      && pick.dim.cards === 'pkdim' && !pick.dim.wheel && pick.dim.dimmer && pick.dim.rm === 'dimmer,all' && pick.relay.cards === 'pkrelay' && !pick.relay.wheel && !pick.relay.dimmer && pick.relay.rm === 'all', JSON.stringify(pick));
    check('a click leaves the look and the aim alone, in 2D and 3D; a drag still aims', pick.still && pick.dragged && pick.still3 && pick.mover3 === 'fx3' && pick.dim3 === 'pkdim', JSON.stringify(pick));
    check('Shift-click adds a light, and All lights or empty stage brings every card back', pick.two === 'pkbar,pkrelay' && pick.one === 'pkrelay' && pick.back === pick.n && pick.kept === 'pkrelay' && pick.empty[0] === pick.n && pick.empty[1] === 0, JSON.stringify(pick));
    await js(`(() => { const m = window.__msp, S = m.S; m.mutate(() => { S.show.fixtures = S.show.fixtures.filter((f) => !/^pk/.test(f.id)); }); S.selectedFixtures.clear(); m.renderSceneEditor(); })()`);
    // + New copies the selected look, and changing the copy leaves the original alone. Undo takes it away.
    const fresh = await js(`(() => {
      window.__msp.saveLook();
      const m = window.__msp, S = m.S, n = S.show.scenes.length, was = S.selectedSceneId;
      const src = S.show.scenes.find((x) => x.id === was), before = JSON.stringify(src.values);
      document.querySelector('#scene-new').click();
      const sc = S.show.scenes[S.show.scenes.length - 1], out = { added: S.show.scenes.length - n, picked: S.selectedSceneId === sc.id && sc.id !== was, name: sc.name, same: JSON.stringify(sc.values) === before, some: before.length > 2 };
      document.querySelector('#scene-clear').click();
      out.cleared = Object.keys(m.shownLook().values).length;
      out.kept = JSON.stringify(S.show.scenes.find((x) => x.id === was).values) === before;
      m.undo(); m.undo(); out.undone = S.show.scenes.length === n;
      S.selectedSceneId = null; m.renderAll(); document.querySelector('#scene-new').click();
      out.none = JSON.stringify(S.show.scenes[S.show.scenes.length - 1].values);
      m.undo(); S.selectedSceneId = was; m.renderAll();
      return out;
    })()`);
    check('+ New starts from the selected look and leaves that one alone', fresh.added === 1 && fresh.picked && /^Look /.test(fresh.name) && fresh.same && fresh.some && fresh.cleared === 0 && fresh.kept && fresh.undone && fresh.none === '{}', JSON.stringify(fresh));
    // A bar with its own colour per section: 3D shows each one, first section on the left, hung or on the floor.
    const bar3d = await js(`(async () => {
      const { Stage3D } = await import('./stage3d.js');
      const c = document.createElement('canvas'); c.style.cssText = 'position:fixed;left:0;top:0;width:200px;height:120px';
      document.body.appendChild(c);
      const v = new Stage3D(c, {});
      const channels = [1, 2, 3, 4].flatMap(() => ['Red', 'Green', 'Blue']);
      const bar = (id, y) => ({ id, name: id, profile: 'library', address: 1, universe: 1, channels, stage: { x: 0.5, y, shape: 'pixel' } });
      const frame = new Uint8Array(512); frame[0] = 255; frame[11] = 255; // section 1 red, section 4 blue
      v.draw([bar('hung', 0.2), bar('floor', 0.95)], frame);
      const out = {};
      for (const [id, it] of v.failed ? [] : v.items) {
        const g = it.lens.geometry, p = g.attributes.position, col = g.attributes.color, last = p.count - 1;
        const x = (i) => it.root.position.clone().fromBufferAttribute(p, i).applyQuaternion(it.head.quaternion).x;
        out[id] = { left: x(0) < x(last), first: [col.getX(0), col.getZ(0)], last: [col.getX(last), col.getZ(last)], beams: it.sec.beam.visible && !it.beam.visible };
      }
      v.renderer?.dispose(); c.remove();
      return out;
    })()`);
    const barOk = (b) => !!b && b.left && b.beams && b.first[0] > 0.9 && b.first[1] < 0.2 && b.last[0] < 0.2 && b.last[1] > 0.9;
    check('3D view shows each section of a light bar in its own colour', barOk(bar3d.hung) && barOk(bar3d.floor), JSON.stringify(bar3d));
    // Live page: drag a mover to aim it by hand; it goes out on DMX and Release all hands it back.
    const live = await js(`(async () => {
      const m = window.__msp, S = m.S;
      document.querySelector('#tabs button[data-tab="live"]').click();
      if (m.liveDual.mode !== '2d') m.liveDual.set('2d');
      await new Promise((r) => setTimeout(r, 300));
      const fx = S.show.fixtures.find((f) => f.id === 'fx3');
      const c = document.querySelector('#live-stage');
      const r = c.getBoundingClientRect();
      const mk = (type, x, y, t) => (t || window).dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: r.left + x * r.width, clientY: r.top + y * r.height, button: 0 }));
      mk('mousedown', fx.stage.x, fx.stage.y, c);
      mk('mousemove', 0.8, 0.93);
      mk('mouseup', 0.8, 0.93);
      const pos = S.livePos && S.livePos.get('fx3');
      return pos ? { pan: Math.round(pos.pan * 255), tilt: Math.round(pos.tilt * 255) } : null;
    })()`);
    await sleep(300);
    const outPan = last ? [last[19], last[20]] : null;
    await js(`window.__msp.releaseAllLive()`);
    await sleep(300);
    const after = await js(`window.__msp.S.livePos ? window.__msp.S.livePos.size : 0`);
    check('aim a mover by hand on the Live page, then Release all', live && outPan && Math.abs(outPan[0] - live.pan) <= 1 && Math.abs(outPan[1] - live.tilt) <= 1 && after === 0, JSON.stringify({ live, outPan, after }));
    const wall = await js(`(() => { const t = document.querySelector('#wall-time').textContent; const r = document.querySelector('#wallclock').getBoundingClientRect(); document.querySelector('#wallclock').click(); const t2 = document.querySelector('#wall-time').textContent; document.querySelector('#wallclock').click(); return { t, t2, right: Math.round(window.innerWidth - r.right) }; })()`);
    check('time-of-day clock in the header, click switches 12 / 24-hour', /\d{1,2}:\d{2}:\d{2}/.test(wall.t) && wall.t !== wall.t2 && wall.right < 40, JSON.stringify(wall));
    // Standing a light on the floor: drag it below the floor line on the Stage tab (2D).
    const floorFx = await js(`(async () => {
      const m = window.__msp, S = m.S;
      document.querySelector('#tabs button[data-tab="stage"]').click();
      if (m.stageDual.mode !== '2d') m.stageDual.set('2d');
      await new Promise((r) => setTimeout(r, 300));
      const fx = S.show.fixtures.find((f) => f.id === 'fx1');
      const c = document.querySelector('#stage-canvas');
      const r = c.getBoundingClientRect();
      const mk = (type, x, y, t) => (t || window).dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: r.left + x * r.width, clientY: r.top + y * r.height, button: 0 }));
      mk('mousedown', fx.stage.x, fx.stage.y, c);
      mk('mousemove', fx.stage.x, 0.95);
      mk('mouseup', fx.stage.x, 0.95);
      await new Promise((r) => setTimeout(r, 200));
      const aim = await import('./aim.js');
      const pos = aim.fixturePos(fx, S.show.stage).map((v) => Math.round(v * 100) / 100);
      m.renderStageProps();
      const sel = document.querySelector('#stage-props select[data-sp="mount"]');
      return { y: fx.stage.y, pos, mount: aim.mountOf(fx.stage, S.show.stage), shown: sel ? sel.value : null };
    })()`);
    check('drag a light below the floor line to stand it on the floor', floorFx.mount === 'floor' && floorFx.pos[1] === 0 && floorFx.pos[2] > 4 && floorFx.shown === 'floor', JSON.stringify(floorFx));
    // Trusses: add one, drag a light onto it (it hangs on it), move the truss and the light follows; undo puts it back.
    const truss = await js(`(async () => {
      const m = window.__msp, S = m.S;
      const sel = document.querySelector('#stage-add-truss');
      sel.value = 'box'; sel.dispatchEvent(new Event('change', { bubbles: true }));
      const t = S.show.stage.trusses[S.show.stage.trusses.length - 1];
      const shown = document.querySelector('#stage-props h3')?.textContent || '';
      const v = m.stageDual.v2, c = document.querySelector('#stage-canvas'), r = c.getBoundingClientRect();
      const fx = S.show.fixtures.find((f) => f.id === 'fx1');
      const mk = (type, x, y, el) => (el || window).dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: r.left + x, clientY: r.top + y, button: 0 }));
      const g = v.trussScreen(t);
      const tx = (g.a[0] + g.b[0]) / 2 + 30, ty = g.a[1];
      mk('mousedown', fx.stage.x * r.width, fx.stage.y * r.height, c); mk('mousemove', tx, ty + 8); mk('mouseup', tx, ty + 8);
      await new Promise((res) => setTimeout(res, 100));
      const hung = fx.stage.truss === t.id, y0 = fx.stage.y;
      const aim = await import('./aim.js');
      t.z = 0.2; const zBack = aim.fixturePos(fx, S.show.stage)[2]; t.z = 0.45;
      const g2 = v.trussScreen(t);
      mk('mousedown', g2.a[0] + 15, g2.a[1], c); mk('mousemove', g2.a[0] + 15, g2.a[1] + 40); mk('mouseup', g2.a[0] + 15, g2.a[1] + 40);
      await new Promise((res) => setTimeout(res, 100));
      const moved = S.show.fixtures.find((f) => f.id === 'fx1').stage.y - y0;
      return { shown, hung, moved, zBack, tY: t.y };
    })()`);
    check('add a truss, hang a light on it, and move the truss with its light', /Box truss/.test(truss.shown) && truss.hung && truss.moved > 0.02 && Math.abs(truss.zBack - 0.2 * 8) < 0.01, JSON.stringify(truss));
    // Pre-wait: a light cue waits before it fades in; Stop all cancels a wait.
    const pw = await js(`(async () => {
      const m = window.__msp, S = m.S;
      const c = { id: 'pwcue', number: '99', name: 'Wait test', type: 'light', sceneId: '__blackout', fade: 5, follow: 'none', preWait: 0.4 };
      S.lightSource = { type: 'static' };
      m.fireCue(c);
      const before = S.lightSource.type;
      await new Promise((r) => setTimeout(r, 650));
      const fired = S.lightSource.type === 'fade' && S.lightSource.cueId === 'pwcue';
      S.lightSource = { type: 'static' };
      m.fireCue(c); m.stopAll(0);
      await new Promise((r) => setTimeout(r, 600));
      return { before, fired, cancelled: S.lightSource.cueId !== 'pwcue' };
    })()`);
    check('pre-wait delays a cue, and Stop all cancels it', pw.before === 'static' && pw.fired && pw.cancelled, JSON.stringify(pw));
    // Live grid: touching buttons take turns; a gap lets them stack; Back to show fades everything out.
    const lg = await js(`(async () => {
      const m = window.__msp, S = m.S;
      const sc = S.show.scenes[0].id;
      m.mutate(() => {
        S.show.live.touchExclusive = true;
        const mk = (id, col, row) => ({ id, ref: sc, col, row, w: 1, h: 1, label: id, color: '', mode: 'toggle', fade: 0, key: '', group: '' });
        S.show.live.buttons.push(mk('ta', 0, 7), mk('tb', 1, 7), mk('tc', 3, 7));
      });
      m.pressLive('ta'); m.pressLive('tb'); m.pressLive('tc');
      const on = (id) => { const L = S.layers.get(id); return !!L && L.releasedAt == null; };
      const r = { a: on('ta'), b: on('tb'), c: on('tc') };
      m.backToShow();
      r.fading = [...S.layers.values()].some((L) => L.releasedAt != null && L.fade >= 2);
      r.after = ['ta', 'tb', 'tc'].some(on);
      m.releaseAllLive(); S.layers.clear();
      return r;
    })()`);
    check('touching Live buttons take turns, and Back to show fades them all away', !lg.a && lg.b && lg.c && lg.fading && !lg.after, JSON.stringify(lg));
    // Speed knob: a chase at 2x reaches step 2 in half the time.
    const spd = await js(`(async () => {
      const fx = await import('./fx.js');
      const ch = { steps: ['x', 'y'], bpm: 60, beatsPerStep: 1, mode: 'loop', fade: 0 };
      const scenes = new Map([['x', { id: 'x', values: { f: { 0: 10 } } }], ['y', { id: 'y', values: { f: { 0: 200 } } }]]);
      const fixtures = [{ id: 'f', profile: 'dimmer', address: 1 }];
      const at = (t) => fx.chaseLevels(ch, t, scenes, fixtures, 120)[0][1];
      const slow = at(0.6);
      ch.speed = 2;
      return { slow, fast: at(0.6) };
    })()`);
    check('chase speed knob changes its speed without touching the BPM', spd.slow === 10 && spd.fast === 200, JSON.stringify(spd));
    // Panels: hide the timeline from the Panels menu, then show it again.
    const pn = await js(`(async () => {
      document.querySelector('#tabs button[data-tab="show"]').click();
      document.querySelector('#panels-btn').click();
      const box = document.querySelector('#panels-menu input[data-panel="timeline-panel"]');
      box.checked = false; box.dispatchEvent(new Event('change', { bubbles: true }));
      const hidden = getComputedStyle(document.querySelector('#timeline-panel')).display === 'none';
      const inspVisible = !!document.querySelector('#inspector').offsetParent;
      const ir = document.querySelector('#inspector').getBoundingClientRect(), lr = document.querySelector('#cuelist-panel').getBoundingClientRect();
      const inspBottom = window.__msp.prefs.inspectorPos === 'side' || (ir.top >= lr.bottom - 1 && ir.width > window.innerWidth * 0.8);
      document.querySelector('#panels-menu [data-act="all"]').click();
      document.body.click();
      return { hidden, inspVisible, inspBottom, back: getComputedStyle(document.querySelector('#timeline-panel')).display !== 'none' };
    })()`);
    check('Panels menu hides and shows a panel (cue info stays visible, full width along the bottom)', pn.hidden && pn.inspVisible && pn.inspBottom && pn.back, JSON.stringify(pn));
    // Resizable panels: drag the divider between the cue list and the right column, and the one above the timeline.
    const divAt = (key) => js(`(() => { const d = document.querySelector('.divider[data-split="${key}"]'); if (!d || d.style.display === 'none') return null; const r = d.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`);
    const drag = async (p, dx, dy) => {
      const wc = win.webContents;
      wc.sendInputEvent({ type: 'mouseMove', x: p.x, y: p.y });
      wc.sendInputEvent({ type: 'mouseDown', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      for (let i = 1; i <= 6; i++) { wc.sendInputEvent({ type: 'mouseMove', x: p.x + Math.round((dx * i) / 6), y: p.y + Math.round((dy * i) / 6), button: 'left' }); await sleep(30); }
      wc.sendInputEvent({ type: 'mouseUp', x: p.x + dx, y: p.y + dy, button: 'left', clickCount: 1 });
      await sleep(250);
    };
    await js(`document.querySelector('#tabs button[data-tab="show"]').click()`);
    await sleep(200);
    const rz0 = await js(`({ right: document.querySelector('#right-col').getBoundingClientRect().width, tl: document.querySelector('#timeline-panel').getBoundingClientRect().height })`);
    const dR = await divAt('show-right'), dT = await divAt('show-timeline');
    if (dR) await drag(dR, -120, 0);
    if (dT) await drag(dT, 0, -80);
    const rz1 = await js(`({ right: document.querySelector('#right-col').getBoundingClientRect().width, tl: document.querySelector('#timeline-panel').getBoundingClientRect().height, saved: window.__msp.prefs.panelSizes || {} })`);
    check('dragging dividers resizes panels and remembers the sizes', !!dR && !!dT && rz1.right > rz0.right + 100 && rz1.tl > rz0.tl + 40 && rz1.saved['show-right'] > 0 && rz1.saved['show-timeline'] > 0, JSON.stringify({ rz0, rz1 }));
    await win.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/resized.png', img.toPNG()));
    // Hiding the panel beside a resized one: the one that's left takes the whole width, and goes back to its size after.
    const fill = await js(`(() => {
      const m = window.__msp, w = (s) => Math.round(document.querySelector(s).getBoundingClientRect().width);
      const keep = { ...m.prefs.panelSizes }, was = [w('#right-col'), w('#fx-right')];
      const hide = (id, on) => { document.querySelector('#panels-btn').click(); const b = document.querySelector('#panels-menu input[data-panel="' + id + '"]'); if (b.checked === on) b.click(); document.body.click(); };
      hide('cuelist-panel', true);
      const show = { col: w('#right-col'), stage: w('#mini-stage-panel'), page: w('#show-top') };
      hide('cuelist-panel', false);
      show.back = w('#right-col');
      document.querySelector('#tabs button[data-tab="scenes"]').click();
      m.prefs.panelSizes = { ...keep, 'scenes-right': 300 };
      hide('scene-editor', true);
      const r = (s) => document.querySelector(s).getBoundingClientRect();
      const scenes = { right: Math.round(r('#fx-right').right), page: innerWidth, gap: Math.round(r('#fx-right').left - r('#scene-list-panel').right) };
      hide('scene-editor', false);
      m.prefs.panelSizes = keep;
      document.querySelector('#tabs button[data-tab="show"]').click();
      return { was, show, scenes };
    })()`);
    check('with the cue list hidden, a resized stage view fills the width, then goes back', fill.show.col === fill.show.page && fill.show.stage === fill.show.page && fill.show.back === fill.was[0] && fill.scenes.gap <= 12 && fill.scenes.page - fill.scenes.right <= 20, JSON.stringify(fill));
    // Cue notes: typed in the cue info, shown under STANDBY in the header.
    const nt = await js(`(() => { const t = document.querySelector('#inspector textarea[data-f=notes]'); if (!t) return null; t.value = 'Mic 2 on\\nWait for the pastor'; t.dispatchEvent(new Event('input', { bubbles: true })); t.dispatchEvent(new Event('change', { bubbles: true })); const n = document.querySelector('#standby-note'); return { text: n.textContent, shown: !n.classList.contains('hidden'), saved: (window.__msp.S.show.cues.find((c) => c.id === window.__msp.S.selectedCueId) || {}).notes }; })()`);
    check('cue notes save and show under Standby', !!nt && nt.shown && nt.text === 'Mic 2 on · Wait for the pastor' && nt.saved === 'Mic 2 on\nWait for the pastor', JSON.stringify(nt));
    // Cue info under the waveform: dragging its divider a long way up stops where the waveform
    // can't give any more, and the cue info stays fully inside the timeline panel (not cut off).
    await js(`(() => { const sel = document.querySelector('#insp-pos'); sel.value = 'under'; sel.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await sleep(200);
    const dU = await divAt('show-insp-under');
    const iu0 = await js(`document.querySelector('#insp-slot-under').getBoundingClientRect().height`);
    if (dU) await drag(dU, 0, -600);
    const iu = await js(`(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(); return { slot: r('#insp-slot-under').height, slotBottom: r('#insp-slot-under').bottom, panelBottom: r('#timeline-panel').bottom, canvas: r('#tl-canvas').height, saved: window.__msp.prefs.panelSizes['show-insp-under'] }; })()`);
    check('dragging the cue info divider up grows it without cutting it off', !!dU && iu.slot > iu0 + 20 && iu.slotBottom <= iu.panelBottom + 1 && iu.canvas >= 139 && Math.abs(iu.saved - iu.slot) < 3, JSON.stringify({ iu0, iu }));
    await win.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/cue-info-under.png', img.toPNG()));
    const iuUp = await js(`(() => ({ top: document.querySelector('#show-top').getBoundingClientRect().height, tl: window.__msp.prefs.panelSizes['show-timeline'] || 0 }))()`);
    check('past the waveform, the cue info keeps going up by making the timeline taller (cue list stays usable)', iuUp.tl > 0 && iuUp.top >= 159, JSON.stringify(iuUp));
    // Short window: the cue info under the waveform keeps all its fields in view (the waveform
    // shrinks, then the page scrolls) instead of being cut off at the bottom.
    {
      const [w0, h0] = win.getSize();
      win.setMinimumSize(400, 300); win.setSize(w0, 600); await sleep(400);
      const sw = await js(`(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(); const i = document.querySelector('#inspector'); return { h: innerHeight, cut: i.scrollHeight - i.clientHeight, slotBottom: r('#insp-slot-under').bottom, panelBottom: r('#timeline-panel').bottom, top: r('#show-top').height }; })()`);
      win.setSize(w0, h0); await sleep(400);
      check('on a short window the cue info is never cut off', sw.cut <= 1 && sw.slotBottom <= sw.panelBottom + 1 && sw.top >= 100, JSON.stringify(sw));
    }
    const dU2 = await divAt('show-insp-under');
    if (dU2) await drag(dU2, 0, 600);
    const iuDown = await js(`(() => { const i = document.querySelector('#inspector'); const r = (s) => document.querySelector(s).getBoundingClientRect(); return { cut: i.scrollHeight - i.clientHeight, bottom: r('#insp-slot-under').bottom, panelBottom: r('#timeline-panel').bottom }; })()`);
    check('dragging the cue info divider down never hides its fields', !!dU2 && iuDown.cut <= 1 && iuDown.bottom <= iuDown.panelBottom + 1, JSON.stringify(iuDown));
    const others = await js(`(() => { const out = {}; for (const t of ['live', 'scenes', 'stage']) { document.querySelector('#tabs button[data-tab="' + t + '"]').click(); out[t] = [...document.querySelectorAll('#tab-' + t + ' .divider')].filter((d) => d.style.display !== 'none' && d.getBoundingClientRect().width > 0).length; } document.querySelector('#tabs button[data-tab="show"]').click(); return out; })()`);
    check('every page has dividers between its panels', others.live >= 2 && others.scenes >= 3 && others.stage >= 1, JSON.stringify(others));
    await js(`document.querySelector('.divider[data-split="show-right"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`);
    const rz2 = await js(`({ right: document.querySelector('#right-col').getBoundingClientRect().width, saved: window.__msp.prefs.panelSizes || {} })`);
    check('double-clicking a divider puts the panel back to its usual size', Math.abs(rz2.right - rz0.right) < 3 && !rz2.saved['show-right'], JSON.stringify({ rz0, rz2 }));
    await js(`(() => { window.__msp.prefs.panelSizes = {}; localStorage.setItem('msp-prefs', JSON.stringify(window.__msp.prefs)); })()`);
    await js(`document.querySelector('#panels-btn').click(); document.querySelector('#panels-menu [data-act="sizes"]').click(); document.body.click();`);
    // Exact values: click a slider's number, type, Enter; double-click a slider resets it.
    const typeInto = async (sel, txt) => {
      await js(`document.querySelector('${sel}').click()`);
      await sleep(100);
      const ok = await js(`(() => { const b = document.querySelector('input.rv-edit'); if (!b) return false; b.value = '${txt}'; b.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); return true; })()`);
      await sleep(100);
      return ok;
    };
    const gmTyped = await typeInto('#gm-val', '40');
    const gm1 = await js(`({ v: document.querySelector('#gm').value, txt: document.querySelector('#gm-val').textContent })`);
    await js(`document.querySelector('#gm').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`);
    await sleep(100);
    const gm2 = await js(`({ v: document.querySelector('#gm').value, txt: document.querySelector('#gm-val').textContent })`);
    check('typing a value into a slider\'s number sets it, double-click resets it', gmTyped && gm1.v === '40' && gm1.txt === '40%' && gm2.v === '100' && gm2.txt === '100%', JSON.stringify({ gm1, gm2 }));
    await js(`document.querySelector('#tabs button[data-tab="stage"]').click()`);
    await sleep(200);
    const hazeAuto = await js(`(() => { const r = document.querySelector('#stage-haze'); const o = r.nextElementSibling; return { has: !!o && o.classList.contains('rv-auto'), txt: o && o.textContent }; })()`);
    const hazeTyped = await typeInto('#stage-haze + .rv', '25');
    const haze1 = await js(`({ v: document.querySelector('#stage-haze').value, txt: document.querySelector('#stage-haze').nextElementSibling.textContent, saved: window.__msp.S.show.stage.haze })`);
    await js(`document.querySelector('#stage-haze').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`);
    await sleep(100);
    const haze2 = await js(`window.__msp.S.show.stage.haze`);
    check('sliders without a number get one you can type into', hazeAuto.has && hazeTyped && haze1.v === '25' && haze1.txt === '25%' && Math.abs(haze1.saved - 0.25) < 1e-6 && Math.abs(haze2 - 0.5) < 1e-6, JSON.stringify({ hazeAuto, haze1, haze2 }));
    const escKept = await js(`(async () => { document.querySelector('#stage-haze + .rv').click(); await new Promise((r) => setTimeout(r, 50)); const b = document.querySelector('input.rv-edit'); b.value = '3'; b.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return document.querySelector('#stage-haze').value; })()`);
    check('Esc cancels typing a value', escKept === '50', escKept);
    await js(`document.querySelector('#tabs button[data-tab="show"]').click()`);
    // DMX status: a USB interface that isn't plugged in shows red with its name, and the status opens a device menu.
    const dm = await js(`(async () => {
      const m = window.__msp, S = m.S, keep = JSON.parse(JSON.stringify(S.show.settings.output));
      m.mutate(() => { Object.assign(S.show.settings.output, { type: 'enttec', serialPath: '/dev/tty.usbmodemNOPE1', deviceName: 'DMXking ultraDMX MAX' }); }, { render: false });
      await m.connectOutput();
      await new Promise((r) => setTimeout(r, 2300)); // the regular status check must not turn it green
      const dot = document.querySelector('#outstatus .dot').className, text = document.querySelector('#outstatus-text').textContent;
      document.querySelector('#outstatus').click();
      await new Promise((r) => setTimeout(r, 400));
      const menu = document.querySelector('#dmx-menu');
      const menuOpen = !menu.classList.contains('hidden'), hasRescan = !!menu.querySelector('[data-act="rescan"]'), hasConnect = !!menu.querySelector('[data-act="reconnect"]');
      document.body.click();
      m.mutate(() => { S.show.settings.output = keep; }, { render: false });
      await m.connectOutput();
      return { dot, text, menuOpen, hasRescan, hasConnect, closed: menu.classList.contains('hidden') };
    })()`);
    check('unplugged USB interface shows red with its name; clicking it opens rescan / connect', /err/.test(dm.dot) && /^DMXking ultraDMX MAX: not connected/.test(dm.text) && dm.menuOpen && dm.hasRescan && dm.hasConnect && dm.closed, JSON.stringify(dm));
    // GO protection is set in seconds.
    const gg = await js(`(async () => {
      document.querySelector('#tabs button[data-tab="settings"]').click();
      await new Promise((r) => setTimeout(r, 600));
      const f = document.querySelector('#pref-goGuardMs'), unit = f.nextSibling.textContent.trim(), shown = f.value;
      document.querySelector('#pref-goGuard').checked = true;
      f.value = '0.75'; f.dispatchEvent(new Event('change', { bubbles: true }));
      const ms = window.__msp.prefs.goGuardMs;
      f.value = String(Number(shown)); f.dispatchEvent(new Event('change', { bubbles: true }));
      document.querySelector('#tabs button[data-tab="show"]').click();
      return { unit, shown, ms };
    })()`);
    check('GO protection is shown and set in seconds', gg.unit === 's' && Number(gg.shown) < 10 && gg.ms === 750, JSON.stringify(gg));
    // Report a bug: the dialog previews the report, and Send report posts it to the bug inbox.
    const bug = await js(`(async () => {
      window.__msp.openBugReport();
      await new Promise((r) => setTimeout(r, 400));
      const w = document.querySelector('#bug-what'); w.value = 'GO did nothing on cue 4'; w.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 700));
      const pre = document.querySelector('#bug-preview').textContent;
      const box = document.querySelector('#bug-log'); box.checked = false; box.dispatchEvent(new Event('change', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 300));
      const noLog = document.querySelector('#bug-preview').textContent;
      box.checked = true; box.dispatchEvent(new Event('change', { bubbles: true }));
      const canSend = !document.querySelector('#bug-send').classList.contains('hidden');
      document.querySelector('#bug-send').click();
      for (let i = 0; i < 30 && !document.querySelector('#bug-dlg').classList.contains('hidden'); i++) await new Promise((r) => setTimeout(r, 100));
      const sentClosed = document.querySelector('#bug-dlg').classList.contains('hidden');
      window.__msp.openBugReport();
      await new Promise((r) => setTimeout(r, 200));
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await new Promise((r) => setTimeout(r, 100));
      return { pre, noLog, canSend, sentClosed, msg: document.querySelector('#bug-msg').textContent, closed: document.querySelector('#bug-dlg').classList.contains('hidden') };
    })()`);
    const got = bugInbox[0] || {};
    check('Report a Bug previews the report (description, version, DMX, recent log) and Send report delivers it', /GO did nothing on cue 4/.test(bug.pre) && /MSP StageQ \d+\.\d+\.\d+/.test(bug.pre) && /DMX output:/.test(bug.pre) && /Recent log/.test(bug.pre) && !/Recent log/.test(bug.noLog) && bug.canSend && bug.sentClosed && bug.closed && got.what === 'GO did nothing on cue 4' && /Recent log/.test(got.report || '') && /^sq-/.test(got.token || '') && !!got.install, JSON.stringify({ bug, got: { what: got.what, token: !!got.token, install: got.install } }).slice(0, 500));
    const logFile = path.join(tmp, 'userData', 'logs', 'stageq.log');
    const logText = fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8') : '';
    check('log file notes start-up and DMX connects', /INFO  app: MSP StageQ .* started/.test(logText) && /dmx: /.test(logText), logText.slice(0, 300));
    // GO protection: GO is red while it holds off a second GO, then green again; same size throughout.
    const gr = await js(`(async () => {
      const m = window.__msp, b = document.querySelector('#go-btn'), keep = m.prefs.goGuardMs;
      m.prefs.goGuardMs = 600; m.S.standbyEnd = false; m.S.selectedCueId = m.S.show.cues[0].id;
      const w0 = b.getBoundingClientRect().width, h0 = b.getBoundingClientRect().height;
      await m.go();
      const red = b.classList.contains('guard'), bg = getComputedStyle(b).backgroundColor;
      const w1 = b.getBoundingClientRect().width, h1 = b.getBoundingClientRect().height;
      await new Promise((r) => setTimeout(r, 800));
      const green = !b.classList.contains('guard');
      m.stopAll(); m.prefs.goGuardMs = keep;
      return { red, bg, green, same: w0 === w1 && h0 === h1 && w0 >= 110 };
    })()`);
    check('GO turns red during GO protection and back after, same size', gr.red && gr.green && gr.same, JSON.stringify(gr));
    const ttl = await js(`document.title`);
    check('window title shows the show, edited state and version', /— MSP StageQ \d+\.\d+\.\d+$/.test(ttl) && !/•/.test(ttl), ttl);
    // Stage text labels: add one, rename it, it's drawn (and clickable) on the 2D stage, then delete it.
    const lab = await js(`(async () => {
      const S = window.__msp.S;
      document.querySelector('#tabs button[data-tab="stage"]').click();
      await new Promise((r) => setTimeout(r, 400));
      document.querySelector('#stage-add-text').click();
      await new Promise((r) => setTimeout(r, 150));
      const inp = document.querySelector('#stage-props [data-lp="text"]'); inp.value = 'DJ'; inp.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 300));
      const l = S.show.stage.labels[S.show.stage.labels.length - 1];
      const drawn = document.querySelector('#stage-canvas') && window.__msp.S && true;
      const del = document.querySelector('#stage-props button[data-label="delete"]'); const hadDelete = !!del; del.click();
      document.querySelector('#tabs button[data-tab="show"]').click();
      return { text: l.text, hadDelete, left: S.show.stage.labels.length };
    })()`);
    check('stage text label can be added, renamed and deleted', lab.text === 'DJ' && lab.hadDelete && lab.left === 0, JSON.stringify(lab));
    // Presets: add a chase preset (it makes no scenes) and an effect preset.
    const pr = await js(`(async () => {
      const S = window.__msp.S; const n0 = S.show.chases.length, e0 = S.show.effects.length, s0 = S.show.scenes.length;
      document.querySelector('#tabs button[data-tab="scenes"]').click();
      document.querySelector('#looks-mode button[data-mode="chases"]').click();
      const p = document.querySelector('#looks-preset'); p.value = 'rgb'; p.dispatchEvent(new Event('change', { bubbles: true }));
      document.querySelector('#looks-mode button[data-mode="effects"]').click();
      const q = document.querySelector('#looks-preset'); q.value = 'ocean'; q.dispatchEvent(new Event('change', { bubbles: true }));
      const ch = S.show.chases[S.show.chases.length - 1];
      document.querySelector('#looks-mode button[data-mode="scenes"]').click();
      return { chases: S.show.chases.length - n0, effects: S.show.effects.length - e0, scenes: S.show.scenes.length - s0, steps: ch.grid.length };
    })()`);
    check('add a preset chase and a preset effect', pr.chases === 1 && pr.effects === 1 && pr.scenes === 0 && pr.steps === 3, JSON.stringify(pr));
    // A chase made straight from lights: + New, a light bar's sections, painting the grid, undo, looks kind.
    const lc = await js(`(async () => {
      const m = window.__msp, S = m.S, q = (s) => document.querySelector(s), wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const keep = JSON.stringify({ f: S.show.fixtures, c: S.show.chases, s: S.show.scenes });
      const set = (el, v) => { el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
      m.mutate(() => { S.show.fixtures.push({ id: 'e2ebar', name: 'Bar <1>', profile: 'custom', address: 300, channels: ['Dimmer', 'Red', 'Green', 'Blue', 'White', 'Red', 'Green', 'Blue', 'White'], stage: { x: 0.99, y: 0.5 } }); });
      q('#tabs button[data-tab="scenes"]').click();
      q('#looks-mode button[data-mode="chases"]').click();
      const out = { scenes0: S.show.scenes.length };
      q('#scene-new').click();
      const ch = () => m.shown('chases'); // with its unsaved changes
      out.made = ch().lights.length > 0 && ch().grid.length === ch().lights.length && ch().change === 'both';
      q('#ch-lights [data-act="lights-none"]').click();
      out.none = ch().lights.length;
      const tick = () => q('[data-chfx="e2ebar"]');
      if (!tick().checked) tick().click();
      set(q('[data-chsplit="e2ebar"]'), 'sections');
      out.lights = JSON.stringify(ch().lights);
      out.rows = document.querySelectorAll('.chg-row').length;
      q('[data-change="colour"]').click();
      set(q('#ch-pattern'), 'each');
      q('#ch-lights [data-act="lights-none"]').click(); tick().click(); set(q('[data-chsplit="e2ebar"]'), 'sections');
      // paint: press on one empty step and drag to the next row
      const cell = (r, s) => q('.chg-c[data-r="' + r + '"][data-s="' + s + '"]');
      const pe = (type, el, t) => { const b = el.getBoundingClientRect(); (t || el).dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: b.x + b.width / 2, clientY: b.y + b.height / 2 })); };
      cell(0, 1).scrollIntoView({ block: 'center' });
      pe('pointerdown', cell(0, 1)); pe('pointerup', cell(0, 1), window);
      out.grid = JSON.stringify(ch().grid); out.pattern = ch().pattern;
      m.undo(); await wait(50);
      out.undone = JSON.stringify(ch().grid);
      // the lights: the preview shows section 1 then section 2
      ch().useTempo = false; ch().bpm = 240; m.S.editorStart = performance.now() / 1000;
      const seen = new Set();
      for (let i = 0; i < 24; i++) { m.computeLook(); seen.add([300, 304].map((a) => S.previewFrame[a + 3]).join('/')); await wait(30); }
      out.seen = [...seen].join(' ');
      out.cur = !!q('.chg-n.cur');
      q('[data-change="brightness"]').click(); S.editorStart = performance.now() / 1000; m.computeLook();
      out.white = [...S.previewFrame.slice(299, 308)].join();
      q('[data-change="looks"]').click();
      out.looks = !!q('#ch-add') && !q('.chg');
      m.saveLook();
      out.scenes1 = S.show.scenes.length;
      // ready-made looks
      q('#looks-mode button[data-mode="scenes"]').click();
      set(q('#looks-preset'), 'red-blue');
      const sc = S.show.scenes.find((x) => x.id === S.selectedSceneId);
      out.look = sc.name + ' ' + JSON.stringify(sc.values.e2ebar);
      const k = JSON.parse(keep);
      m.mutate(() => { S.show.fixtures = k.f; S.show.chases = k.c; S.show.scenes = k.s; });
      q('#tabs button[data-tab="show"]').click();
      return out;
    })()`);
    check('+ New makes a chase from the lights, with no looks', lc.made && lc.none === 0 && lc.scenes1 === lc.scenes0, JSON.stringify(lc));
    check('a light bar chases section by section', lc.lights === '[{"fx":"e2ebar","sec":0},{"fx":"e2ebar","sec":1}]' && lc.rows === 2 && lc.seen.includes('255/0') && lc.seen.includes('0/255') && lc.cur, JSON.stringify(lc));
    check('painting the grid sets a step, and Undo takes it back', lc.grid === '[["#ffffff",null],["#ffffff","#ffffff"]]' && lc.pattern === 'custom' && lc.undone === '[["#ffffff",null],[null,"#ffffff"]]', JSON.stringify(lc));
    check('a brightness chase over nothing is previewed in white', lc.white === '255,0,0,0,255,0,0,0,0', lc.white);
    check('chases can still step through whole looks', lc.looks, JSON.stringify(lc));
    check('ready-made looks colour every light', lc.look.startsWith('Red / blue ') && /255/.test(lc.look), lc.look);
    // Stop one cue: the row's stop button / the shortcut stop just that cue (pre-wait counts as playing).
    const so = await js(`(async () => {
      const m = window.__msp;
      const a = { id: 'soA', number: '91', name: 'A', type: 'light', sceneId: '__blackout', fade: 0, follow: 'none', preWait: 5 };
      const b = { id: 'soB', number: '92', name: 'B', type: 'light', sceneId: '__blackout', fade: 0, follow: 'none', preWait: 5 };
      m.fireCue(a); m.fireCue(b);
      const r1 = m.stopCue(b);
      const r2 = m.stopCue(b);
      const r3 = m.stopCue(a);
      return { r1, r2, r3 };
    })()`);
    check('stop one cue leaves the others running', so.r1 === true && so.r2 === false && so.r3 === true, JSON.stringify(so));
    // Waveform handles: drag END in, the volume line down and the fade-out square left; one undo puts it back.
    const wh = await js(`(async () => {
      const m = window.__msp, S = m.S, tl = m.timeline;
      document.querySelector('#tabs button[data-tab="show"]').click();
      const c = S.show.cues.find((x) => x.type === 'audio');
      S.selectedCueId = c.id; m.renderAll();
      await new Promise((r) => setTimeout(r, 300));
      const before = { endAt: c.endAt || 0, volumeDb: c.volumeDb, fadeOut: c.fadeOut || 0 };
      const cv = document.querySelector('#tl-canvas'), r = cv.getBoundingClientRect();
      // the timeline listens for pointer events (mouse, finger and pen)
      const ev = (type, x, y, el) => (el || window).dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: r.left + x, clientY: r.top + y, button: 0, pointerType: 'mouse', pointerId: 1, isPrimary: true }));
      const drag = (x0, y0, x1, y1) => { ev('pointerdown', x0, y0, cv); ev('pointermove', (x0 + x1) / 2, (y0 + y1) / 2); ev('pointermove', x1, y1); ev('pointerup', x1, y1); };
      let p = tl.trimPoints();
      const mid = (tl.waveTop + tl.waveBot) / 2;
      drag(p.end, mid + 20, p.end - tl.w * 0.2, mid + 20);
      const afterEnd = c.endAt;
      p = tl.trimPoints();
      drag((p.fi[0] + p.fo[0]) / 2, p.vy, (p.fi[0] + p.fo[0]) / 2, p.vy + 25);
      const afterVol = c.volumeDb;
      p = tl.trimPoints();
      drag(p.fo[0], p.fo[1], p.fo[0] - tl.w * 0.05, p.fo[1]);
      const afterFade = c.fadeOut;
      const env = m.audio.envelopeAt({ env: { startAt: 0, fadeIn: 2, fadeOut: 2 }, end: 10, vol: 1 }, 9);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', code: 'KeyZ', metaKey: true, ctrlKey: true, bubbles: true }));
      return { dur: c.duration, before, afterEnd, afterVol, afterFade, env, insp: document.querySelector('#inspector [data-f="fadeOut"]')?.value };
    })()`);
    check('waveform handles set end, volume and fade out', wh.afterEnd > 0 && wh.afterEnd < wh.dur && wh.afterVol < wh.before.volumeDb && wh.afterFade > 0 && Math.abs(wh.env - 0.5) < 1e-9, JSON.stringify(wh));
    // Automation: right-click the volume line, drag a point, and a brightness line that dims the real DMX output.
    const au = await js(`(async () => {
      const m = window.__msp, S = m.S, tl = m.timeline, wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const c = S.show.cues.find((x) => x.type === 'audio');
      const keep = JSON.stringify(c);
      m.mutate(() => { Object.assign(c, { volumeDb: 0, fadeIn: 0, fadeOut: 0, startAt: 0, endAt: 0, loop: false, preWait: 0, volAuto: [], lightAuto: [], events: [{ id: 'e1', time: 0, sceneId: 'red', fade: 0 }] }); S.selectedCueId = c.id; });
      m.setTlView('wave'); tl.fit(); await wait(200);
      const cv = tl.canvas;
      const at = (x, y) => { const r = cv.getBoundingClientRect(); return { bubbles: true, cancelable: true, clientX: r.left + x, clientY: r.top + y, button: 0, pointerType: 'mouse', pointerId: 1, isPrimary: true }; };
      const pick = (re) => { const b = [...document.querySelectorAll('#ctxmenu button')].find((x) => re.test(x.textContent)); if (b) b.click(); return !!b; };
      const out = {};
      cv.dispatchEvent(new MouseEvent('contextmenu', at(tl.tx(2), tl.volY())));
      out.menu = pick(/Add volume point here/);
      cv.dispatchEvent(new MouseEvent('contextmenu', at(tl.tx(4), tl.volY()))); pick(/Add volume point here/);
      const [px, py] = tl.pointXY(c.volAuto[1]);
      cv.dispatchEvent(new PointerEvent('pointerdown', at(px, py)));
      window.dispatchEvent(new PointerEvent('pointermove', at(px, tl.waveBot - 2)));
      window.dispatchEvent(new PointerEvent('pointerup', at(px, tl.waveBot - 2)));
      out.vol = c.volAuto.map((p) => [Math.round(p.t * 10) / 10, p.db]);
      m.undo(); const c1 = S.show.cues.find((x) => x.id === c.id); out.undo = c1.volAuto.map((p) => p.db); m.redo();
      const c2 = S.show.cues.find((x) => x.id === c.id);
      m.openLane('all', 'bright', 0); await wait(200);
      out.tab = getComputedStyle(document.querySelector('#auto-list')).display !== 'none' && /All lights: Brightness/.test(document.querySelector('#auto-list .on').textContent);
      cv.dispatchEvent(new MouseEvent('dblclick', at(tl.tx(4), tl.laneY(0.5))));
      out.lane = c2.lightAuto[0].points.map((p) => [Math.round(p.t * 10) / 10, p.v]);
      await m.fireCue(c2, 4.5); await wait(500);
      const run = S.runs.get(c2.id);
      out.gain = run.gain.gain.value; out.keep = keep;
      return out;
    })()`);
    await sleep(200);
    au.dmx = last && [last[0], last[1]];
    check('volume automation: right-click adds points, drag moves one, undo works, and you hear it', au.menu && au.vol.length === 2 && au.vol[1][1] === -120 && au.undo[1] === 0 && au.gain === 0, JSON.stringify({ ...au, keep: undefined }));
    check('lighting automation tab: a brightness line dims the DMX output (not the colour)', au.tab && au.lane.length === 2 && Math.abs(au.lane[1][1] - 0.5) < 0.03 && au.dmx && Math.abs(au.dmx[0] - 255 * au.lane[1][1]) <= 2 && au.dmx[1] === 255, JSON.stringify({ tab: au.tab, lane: au.lane, dmx: au.dmx }));
    await js(`window.__msp.stopAll(0)`);
    await sleep(300);
    check('lights hold the automated level when the song ends', last && Math.abs(last[0] - au.dmx[0]) <= 1, last && `[${last[0]}]`);
    await js(`(() => { const m = window.__msp, i = m.S.show.cues.findIndex((x) => x.type === 'audio'); m.setTlView('wave'); m.mutate(() => { m.S.show.cues[i] = ${au.keep}; }); })()`);
    // A lighting cue with a length: made from the page, plays its looks and automation, holds the end, then follows on.
    const tl1 = await js(`(async () => {
      const m = window.__msp, S = m.S, tl = m.timeline, wait = (ms) => new Promise((r) => setTimeout(r, ms));
      m.stopAll(0);
      m.mutate(() => { S.show.cues.push({ id: 'tlA', number: '80', name: 'Timed', type: 'light', sceneId: 'red', fade: 0, follow: 'none' }, { id: 'tlB', number: '81', name: 'Next', type: 'light', sceneId: 'blue', fade: 0, follow: 'none' }); S.selectedCueId = 'tlA'; });
      m.setTlView('wave'); await wait(200);
      const c = () => S.show.cues.find((x) => x.id === 'tlA');
      const out = {};
      await m.fireCue(c()); await wait(100);
      out.plain = S.runs.size === 0 && S.look[1] === 255 && S.look[3] === 0;
      document.querySelector('#tl-give-length').click(); await wait(100);
      out.len = c().length; out.canvas = tl.silent && tl.duration;
      const inp = document.querySelector('#tl-length'); inp.value = '4'; inp.dispatchEvent(new Event('change')); inp.blur(); await wait(200);
      out.typed = c().length;
      const cv = tl.canvas, r = cv.getBoundingClientRect();
      const at = (t, y) => ({ bubbles: true, cancelable: true, clientX: r.left + tl.tx(t), clientY: r.top + y, button: 0 });
      S.tlScene = 'blue'; S.tlSceneUser = true;
      cv.dispatchEvent(new MouseEvent('dblclick', at(2, 60)));
      out.events = c().events.map((e) => [Math.round(e.time), e.sceneId]);
      m.mutate(() => { c().events[0].fade = 0; c().lightAuto = [{ id: 'l1', target: 'all', param: 'bright', points: [{ t: 0, v: 1 }, { t: 3, v: 1 }, { t: 4, v: 0.25 }] }]; });
      m.setTlView('auto'); await wait(200);
      out.lanes = [...document.querySelectorAll('#auto-list .al-row')].map((x) => x.textContent.trim());
      return out;
    })()`);
    await js(`(async () => { const m = window.__msp, c = m.S.show.cues.find((x) => x.id === 'tlA'); await m.fireCue(c); await new Promise((r) => setTimeout(r, 700)); })()`);
    tl1.first = last && [last[0], last[1], last[3]];
    tl1.paused = await js(`(async () => { const m = window.__msp, r = m.S.runs.get('tlA'), wait = (ms) => new Promise((k) => setTimeout(k, ms)); m.pauseCue(m.S.show.cues.find((x) => x.id === 'tlA')); const p = m.audio.position(r); await wait(300); const same = m.audio.position(r) === p; m.audio.seek(r, 2.5); m.resumeCue(m.S.show.cues.find((x) => x.id === 'tlA')); await wait(150); return same; })()`);
    tl1.second = last && [last[0], last[1], last[3]];
    await sleep(1800);
    tl1.end = last && [last[0], last[1], last[3]];
    tl1.runs = await js(`window.__msp.S.runs.size`);
    check('a lighting cue without a length is still a plain fade; + Add a timeline gives it one', tl1.plain && tl1.len === 30 && tl1.canvas === 30 && tl1.typed === 4 && JSON.stringify(tl1.events) === '[[2,"blue"]]' && tl1.lanes.length === 1, JSON.stringify(tl1));
    check('a lighting cue with a length plays its looks and automation, pauses and seeks', JSON.stringify(tl1.first) === '[255,255,0]' && tl1.paused && JSON.stringify(tl1.second) === '[255,0,255]', JSON.stringify(tl1));
    check('at the end its lights hold the last level until the next change', tl1.runs === 0 && JSON.stringify(tl1.end) === '[64,0,255]', JSON.stringify(tl1.end));
    const tl2 = await js(`(async () => {
      const m = window.__msp, S = m.S, wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const c = (id) => S.show.cues.find((x) => x.id === id), out = {};
      m.mutate(() => { c('tlA').follow = 'follow'; });
      await m.fireCue(c('tlA')); await wait(200); await m.fireCue(c('tlB')); await wait(100);
      out.taken = S.runs.size === 0 && S.look[3] === 255;
      m.mutate(() => { c('tlB').sceneId = 'red'; });
      await m.fireCue(c('tlA'), 3.8); await wait(500);
      out.follow = S.runs.size === 0 && S.look[1] === 255 && S.look[3] === 0;
      await m.fireCue(c('tlA')); await wait(100);
      m.mutate(() => { c('tlA').length = 9; }); m.undo(); out.undoRuns = S.runs.get('tlA')?.end;
      m.stopAll(2); out.stopped = S.runs.size === 0;
      m.setTlView('wave');
      m.mutate(() => { S.show.cues = S.show.cues.filter((x) => !['tlA', 'tlB'].includes(x.id)); S.selectedCueId = S.show.cues[0].id; });
      return out;
    })()`);
    check('another cue taking the lights ends it; auto-follow fires at the end of its length; stop all stops it', tl2.taken && tl2.follow && tl2.undoRuns === 4 && tl2.stopped, JSON.stringify(tl2));
    // Chase and effect blocks: fade in and fade out, linked until you split them.
    const bf = await js(`(async () => {
      const m = window.__msp, S = m.S, wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const c = S.show.cues.find((x) => x.type === 'audio'), keep = JSON.stringify(c.events || []);
      if (!S.show.effects.length) m.mutate(() => { S.show.effects.push({ id: 'bfx', name: 'Bfx', type: 'pulse', fixtures: [] }); });
      m.setTlView('wave');
      m.mutate(() => { S.selectedCueId = c.id; c.events = [{ id: 'bf', time: 0, kind: 'effect', refId: S.show.effects[0].id, fade: 1, length: 4 }]; }); await wait(100);
      const ev = () => S.show.cues.find((x) => x.id === c.id).events[0];
      const set = (f, v) => { const i = document.querySelector('#tl-events [data-ef="' + f + '"]'); i.value = v; i.dispatchEvent(new Event('change', { bubbles: true })); };
      const link = () => document.querySelector('#tl-events .fade-link').click();
      const shot = () => [ev().fade, ev().fadeOut ?? null];
      const out = [];
      set('fadeOut', '2'); out.push(shot());
      link(); out.push(shot());
      set('fadeOut', '0.5'); out.push(shot());
      link(); out.push(shot());
      m.mutate(() => { S.show.cues.find((x) => x.id === c.id).events = JSON.parse(keep); });
      return JSON.stringify(out);
    })()`);
    check('chase and effect blocks: linked fades change together, unlinked ones on their own', bf === '[[2,null],[2,2],[2,0.5],[2,null]]', bf);
    // More than one universe, all through the pages: add one, patch lights onto it, connect, light it.
    const mu = await js(`(async () => {
      const m = window.__msp, S = m.S, wait = (ms) => new Promise((r) => setTimeout(r, ms)), $ = (q) => document.querySelector(q);
      const set = (q, v) => { const el = $(q); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
      const r = { keep: JSON.stringify(S.show), size1: S.look.length };
      $('#tabs button[data-tab="patch"]').click(); await wait(200);
      r.selBefore = !!$('#fx-univ');
      $('#patch-add-univ').click(); await wait(100);
      set('#fx-profile', 'drgb'); set('#fx-univ', '2');
      r.addr = $('#fx-addr').value;
      $('#fx-name').value = 'Upstage'; $('#fx-count').value = '3'; $('#fx-add').click(); await wait(200);
      const ups = S.show.fixtures.filter((f) => f.name.startsWith('Upstage'));
      r.ups = ups.map((f) => [f.universe, f.address]);
      r.used = $('#patch-universes').textContent.replace(/\\s+/g, ' ').trim();
      r.clash = !!$('#patch-panel .banner.error');
      r.more = S.show.settings.moreOutputs.map((o) => [o.type, o.host, o.universe]);
      return r;
    })()`);
    await win.webContents.capturePage(); await sleep(200);
    await win.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/universes-patch.png', img.toPNG()));
    Object.assign(mu, await js(`(async () => {
      const m = window.__msp, S = m.S, wait = (ms) => new Promise((r) => setTimeout(r, ms)), $ = (q) => document.querySelector(q);
      const ups = S.show.fixtures.filter((f) => f.name.startsWith('Upstage')), r = {};
      $('#tabs button[data-tab="settings"]').click(); await wait(600);
      r.before = $('#out-state-2').textContent;
      $('#out-connect').click(); await wait(400);
      r.after = [$('#out-state').textContent, $('#out-state-2').textContent, $('#outstatus-text').textContent];
      m.mutate(() => { S.show.scenes.push({ id: 'mu', name: 'Both', color: '#fff', values: { fx1: { 0: 200, 1: 100 }, [ups[0].id]: { 0: 255, 3: 99 } } }); S.show.cues.push({ id: 'muc', type: 'light', name: 'Both', sceneId: 'mu', fade: 0 }); });
      m.fireCue(S.show.cues.find((c) => c.id === 'muc')); await wait(400);
      r.size2 = S.lastFrame.length;
      const sel = $('#mon-univ'); sel.value = '2'; sel.dispatchEvent(new Event('change', { bubbles: true })); await wait(200);
      r.monitor = [...document.querySelectorAll('#dmx-monitor .cell')].slice(0, 4).map((c) => c.lastChild.textContent);
      return r;
    })()`));
    await win.webContents.capturePage(); await sleep(200);
    await win.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/universes-settings.png', img.toPNG()));
    mu.u1 = last && [last[0], last[1]]; mu.u2 = other[1] && [...other[1].subarray(0, 4)];
    await js(`document.querySelector('#outstatus').click()`); await sleep(400);
    await win.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/universes-menu.png', img.toPNG()));
    mu.menu = await js(`document.querySelectorAll('#dmx-menu .dm-univ').length`);
    await js(`(() => { document.body.click(); window.__msp.S.blackout = true; })()`); await sleep(300);
    mu.black = other[1] && [...other[1].subarray(0, 4)];
    Object.assign(mu, await js(`(async () => {
      const m = window.__msp, S = m.S, wait = (ms) => new Promise((r) => setTimeout(r, ms)), r = {};
      S.blackout = false;
      const file = JSON.parse(JSON.stringify(S.show)); // what a save writes; open it again, then an old one-universe show
      m.loadShowData(file, null); await wait(400);
      r.reopened = [S.show.settings.moreOutputs.length, S.look.length, S.show.fixtures.filter((f) => f.universe === 2).length];
      m.loadShowData(JSON.parse(${JSON.stringify(mu.keep)}), null); await wait(400);
      r.old = [S.show.settings.moreOutputs.length, S.look.length];
      document.querySelector('#tabs button[data-tab="show"]').click();
      return r;
    })()`));
    delete mu.keep; const muText = JSON.stringify(mu);
    check('a second universe: add it on Patch, patch lights at the same addresses, no clash', !mu.selBefore && mu.size1 === 512 && mu.addr === '1' && JSON.stringify(mu.ups) === '[[2,1],[2,5],[2,9]]' && /Universe 2: 12 of 512/.test(mu.used) && !mu.clash && JSON.stringify(mu.more) === '[["artnet","127.0.0.1",1]]', muText);
    check('each universe goes out on its own, the monitor shows either, blackout covers both', mu.after[0] === 'Connected' && mu.after[1] === 'Connected' && mu.after[2] === 'DMX: 2 universes' && mu.size2 === 1024 && mu.u1[0] === 200 && mu.u1[1] === 100 && JSON.stringify(mu.u2) === '[255,0,0,99]' && JSON.stringify(mu.monitor) === '["255","","","99"]' && mu.black[0] === 0 && mu.menu === 2, muText);
    check('a two-universe show reopens as saved, and an older show goes back to one', JSON.stringify(mu.reopened) === '[1,1024,3]' && JSON.stringify(mu.old) === '[0,512]', muText);
    // Counting computers: a notice first, nothing sent until it's answered or while a cue runs, then one anonymous message a day.
    check('no usage notice in a development run', await js(`(async () => { const m = window.__msp; document.querySelector('#notice-bar').classList.add('hidden'); await m.usageTick(); return document.querySelector('#notice-bar').classList.contains('hidden'); })()`));
    process.env.MSP_USAGE_URL = `${process.env.MSP_BUG_URL}?usage`;
    const inboxBefore = bugInbox.length;
    const us1 = await js(`(async () => {
      const m = window.__msp; const bar = document.querySelector('#notice-bar'); const shown = () => !bar.classList.contains('hidden') && bar.dataset.id === 'usage';
      m.stopAll(0); for (let i = 0; i < 30 && m.S.runs.size; i++) await new Promise((r) => setTimeout(r, 100));
      m.S.runs.set('e2e-fake', {}); await m.usageTick(); const whilePlaying = shown(); m.S.runs.delete('e2e-fake');
      await m.usageTick();
      return { whilePlaying, shown: shown(), text: bar.textContent };
    })()`);
    await sleep(300);
    fs.writeFileSync('/tmp/msp-e2e/usage-notice.png', (await win.webContents.capturePage()).toPNG());
    const sentEarly = bugInbox.length - inboxBefore;
    const us2 = await js(`(async () => {
      const m = window.__msp; const bar = document.querySelector('#notice-bar');
      [...bar.querySelectorAll('button')].find((b) => b.textContent === 'OK').click();
      await new Promise((r) => setTimeout(r, 1000)); await m.usageTick();
      document.querySelector('#tabs button[data-tab="settings"]').click(); await new Promise((r) => setTimeout(r, 500));
      const box = document.querySelector('#pref-usageCount'); const on = box.checked; box.scrollIntoView({ block: 'center' });
      return { hidden: bar.classList.contains('hidden'), on };
    })()`);
    await sleep(200);
    fs.writeFileSync('/tmp/msp-e2e/usage-setting.png', (await win.webContents.capturePage()).toPNG());
    const sentUse = bugInbox.slice(inboxBefore);
    const idFile = path.join(app.getPath('userData'), 'usage-count.json'); const hadId = fs.existsSync(idFile);
    const offPref = await js(`(async () => { document.querySelector('#pref-usageCount').click(); await new Promise((r) => setTimeout(r, 300)); await window.__msp.usageTick(); return window.__msp.prefs.usageCount; })()`);
    delete process.env.MSP_USAGE_URL;
    check('usage count: notice first, not while a cue runs, then one anonymous message', !us1.whilePlaying && us1.shown && sentEarly === 0 && us2.hidden && us2.on && sentUse.length === 1 && Object.keys(sentUse[0]).sort().join() === 'id,kind,platform,version', JSON.stringify({ us1, us2, sentEarly, sentUse }));
    check('usage count: turning it off sends nothing more and deletes the id', offPref === false && hadId && !fs.existsSync(idFile) && bugInbox.length === inboxBefore + 1);
    // In-app update: wired up end to end (a dev run can't install, so it must say so and offer the download page).
    const up = await js(`(async () => {
      const m = window.__msp; const was = m.S.dirty; m.S.dirty = false;
      await m.installUpdate();
      const bar = document.querySelector('#notice-bar');
      const r = { shown: !bar.classList.contains('hidden'), text: bar.textContent, buttons: [...bar.querySelectorAll('button')].map((b) => b.textContent) };
      bar.classList.add('hidden'); m.S.dirty = was;
      return r;
    })()`);
    check('Install update reports clearly when it cannot install', up.shown && /installed app/.test(up.text) && up.buttons.includes('Download page'), JSON.stringify(up));
    // MIDI: a mapped note toggles blackout; MSC GO with a cue number fires that cue; MSC STOP pauses.
    const bo0 = await js(`window.__msp.S.blackout`);
    await js(`(() => { const m = window.__msp; m.mutate(() => { m.midiMap().map['note:1:60'] = 'blackout'; }); m.handleMidi([0x90, 60, 100]); m.handleMidi([0x80, 60, 0]); })()`);
    check('MIDI note mapped to blackout', (await js(`window.__msp.S.blackout`)) === !bo0);
    await js(`window.__msp.handleMidi([0x90, 60, 100])`);
    const cueNum = await js(`window.__msp.S.show.cues[0].number`);
    await js(`window.__msp.handleMidi([0xf0, 0x7f, 0x7f, 0x02, 0x01, 0x01, ...Array.from(${JSON.stringify(String(cueNum))}, (ch) => ch.charCodeAt(0)), 0xf7])`);
    await sleep(500);
    const mscRun = await js(`(() => { const m = window.__msp; const r = m.S.runs.get(m.S.show.cues[0].id); return !!r && !r.paused; })()`);
    await js(`window.__msp.handleMidi([0xf0, 0x7f, 0x7f, 0x02, 0x01, 0x02, 0xf7])`);
    const mscPaused = await js(`(() => { const m = window.__msp; const r = m.S.runs.get(m.S.show.cues[0].id); return !!r && r.paused; })()`);
    check('MSC GO fires the numbered cue and STOP pauses it', mscRun && mscPaused, `${mscRun} ${mscPaused}`);
    await js(`window.__msp.stopAll(0)`);
    await sleep(200);
    // Remote control: a tablet-sized window opens the remote page over the network, pairs and runs the show.
    await js(`(async () => { document.querySelector('[data-tab="settings"]')?.click(); })()`);
    await js(`(async () => { const m = window.__msp; m.prefs.remotePort = 0; m.prefs.remotePin = '24681357'; m.prefs.remoteOn = true; })()`);
    const rst = await js(`window.msp.remoteStart({ port: 0, pin: '24681357' })`);
    await js(`(async () => { window.__msp.remote.status = await window.msp.remoteStatus(); })()`);
    check('remote server starts with a QR code', rst.running && rst.port > 0 && (rst.urls.length === 0 || rst.qr.startsWith('data:image/png')), JSON.stringify({ port: rst.port, urls: rst.urls }));
    const tablet = new BrowserWindow({ width: 1180, height: 820, show: false, webPreferences: { contextIsolation: true, backgroundThrottling: false } });
    const tlogs = [];
    tablet.webContents.on('console-message', (_e, level, message) => { if (level >= 2) tlogs.push(message); });
    await tablet.loadURL(`http://127.0.0.1:${rst.port}/?pin=24681357`);
    const tjs = (code) => tablet.webContents.executeJavaScript(code);
    let paired = false;
    for (let i = 0; i < 30 && !paired; i++) { paired = await tjs(`document.querySelector('#conn').classList.contains('ok') && document.querySelectorAll('#cues .cue').length > 0`); if (!paired) await sleep(100); }
    const tinfo = await tjs(`({ cues: document.querySelectorAll('#cues .cue').length, url: location.href, sb: document.querySelector('#standby-name').textContent })`);
    const nCues = await js(`window.__msp.S.show.cues.length`);
    check('remote pairs from the QR link and shows the cue list', paired && tinfo.cues === nCues && !tinfo.url.includes('pin='), JSON.stringify(tinfo));
    await js(`(() => { const m = window.__msp; m.stopAll(0); m.S.selectedCueId = m.S.show.cues[0].id; m.S.standbyEnd = false; m.renderAll(); })()`);
    await sleep(300);
    await tjs(`document.querySelector('#go').click()`);
    let rgo = {}, tplay = {};
    for (let i = 0; i < 30; i++) {
      await sleep(100);
      rgo = await js(`(() => { const m = window.__msp; return { running: m.S.runs.has(m.S.show.cues[0].id) }; })()`);
      tplay = await tjs(`({ now: document.querySelectorAll('#playing .now').length, running: document.querySelectorAll('#cues .cue.running').length })`);
      if (rgo.running && tplay.now && tplay.running) break;
    }
    rgo.tdbg = await tjs(`({ toast: document.querySelector('#toast').textContent, go: document.querySelector('#go').className, sb: document.querySelector('#standby-name').textContent, conn: document.querySelector('#conn').className, now: performance.now() })`);
    rgo.dbg = await js(`(() => { const m = window.__msp; return { sel: m.S.selectedCueId, c0: m.S.show.cues[0].id, end: m.S.standbyEnd, file: m.S.show.cues[0].file, missing: [...m.S.missing], toast: document.querySelector('#toast')?.textContent, runs: m.S.runs.size }; })()`);
    check('GO on the remote fires the cue and the remote shows it playing', rgo.running && tplay.now >= 1 && tplay.running >= 1, JSON.stringify({ rgo, tplay }));
    await tablet.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/remote-tablet.png', img.toPNG()));
    await tjs(`document.querySelector('[data-cmd="panic"]').click()`);
    await sleep(400);
    check('PANIC on the remote stops the audio', (await js(`window.__msp.S.runs.size`)) === 0);
    // Cues that follow on by themselves move standby on: everything shows the cue the next GO fires.
    await js(`(() => {
      const m = window.__msp, S = m.S, L = (id, name, follow, fade) => ({ id, number: id.slice(2), name, type: 'light', sceneId: '__blackout', fade, follow, notes: '' });
      window.__af = { cues: S.show.cues, guard: m.prefs.goGuardMs, tab: document.querySelector('#tabs button.active').dataset.tab };
      document.querySelector('#tabs button[data-tab="show"]').click();
      m.prefs.goGuardMs = 0;
      S.show.cues = [L('af1', 'One', 'follow', 0.2), { id: 'af2', number: '2', name: 'Two', type: 'stop', target: 'none', fade: 0.6, follow: 'follow', notes: '' }, L('af3', 'Three', 'none', 0), L('af4', 'Four', 'none', 5), L('af5', 'Five', 'none', 0)];
      S.selectedCueId = 'af1'; S.standbyEnd = false; m.setTlView('info'); m.renderAll(); m.go();
      const n = document.querySelector('#inspector [data-f=notes]'); n.focus(); n.value = 'Typed for two'; // cue 2 is on standby
    })()`);
    let af = {};
    for (let i = 0; i < 40; i++) { await sleep(100); if (await js(`window.__msp.S.selectedCueId === 'af4'`)) break; }
    await sleep(400); // the remote is told 8 times a second
    af = await js(`(() => { const q = (s) => document.querySelector(s), S = window.__msp.S; return { sel: S.selectedCueId, header: q('#standby-name').textContent, row: q('#cuelist tr.sel').dataset.id, perform: q('#perform-panel').textContent, typing: q('#inspector').contains(document.activeElement), info: q('#inspector .cname').value }; })()`);
    af.remote = await tjs(`document.querySelector('#standby-name').textContent`);
    check('after auto-follow, the header, cue list, Perform and remote show the real standby cue', af.sel === 'af4' && af.header === '4  Four' && af.row === 'af4' && af.perform.includes('4  Four') && af.remote === '4  Four', JSON.stringify(af));
    await js(`(() => { const n = document.querySelector('#inspector [data-f=notes]'); n.dispatchEvent(new Event('change', { bubbles: true })); n.blur(); })()`);
    await sleep(100);
    const af2 = await js(`(() => { const m = window.__msp, S = m.S; const o = { notes: S.show.cues.map((c) => c.notes).join('|'), info: document.querySelector('#inspector .cname').value }; m.go(); o.fired = S.lightSource.cueId; return o; })()`);
    check('typing in Cue info carries on through an auto-follow and stays with its own cue', af.typing && af.info === 'Two' && af2.notes === '|Typed for two|||' && af2.info === 'Four', JSON.stringify({ af, af2 }));
    check('the next GO fires the cue shown on standby', af2.fired === af.row, `${af2.fired} fired, ${af.row} shown`);
    // The same while you're part-way through a change under the waveform, with real keys and clicks.
    // Cue 1 (light) follows on to cue 2 (a song with one look), so standby moves on to cue 3.
    const afKeys = async (...codes) => { for (const keyCode of codes) { win.webContents.sendInputEvent({ type: 'keyDown', keyCode }); if (keyCode.length === 1) win.webContents.sendInputEvent({ type: 'char', keyCode }); win.webContents.sendInputEvent({ type: 'keyUp', keyCode }); } await sleep(80); };
    const afMouse = (type, p) => win.webContents.sendInputEvent({ type, x: Math.round(p.x), y: Math.round(p.y), button: 'left', clickCount: 1, ...(type === 'mouseMove' ? { modifiers: ['leftButtonDown'] } : {}) });
    const afClick = async (sel) => { const p = await js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`); afMouse('mouseDown', p); await sleep(60); afMouse('mouseUp', p); await sleep(120); };
    const afSetup = (view, go = true) => js(`(async () => {
      const m = window.__msp, S = m.S, song = window.__af.cues.find((c) => c.type === 'audio');
      m.stopAll(0); S.lightSource = { type: 'static' };
      const A = (id, name) => ({ ...JSON.parse(JSON.stringify(song)), id, number: id.slice(2), name, notes: '', follow: 'none', loop: false, startAt: 0, endAt: 0, fadeIn: 0, fadeOut: 0, volumeDb: 0, volAuto: [], lightAuto: [], events: [{ id: 'ev' + id, time: 1, sceneId: '__blackout', fade: 0.5 }] });
      S.show.cues = [{ id: 'ag1', number: '1', name: 'One', type: 'light', sceneId: '__blackout', fade: 0.9, follow: 'follow', notes: '' }, A('ag2', 'Song two'), A('ag3', 'Song three'), A('ag4', 'Song four')];
      S.selectedCueId = 'ag1'; S.selectedEventId = null; S.standbyEnd = false; m.setTlView('${view}'); m.renderAll(); await m.audio.load(song.file); ${go ? 'm.go();' : "S.selectedCueId = 'ag2'; m.renderAll();"}
    })()`);
    const afMoved = async () => { for (let i = 0; i < 40; i++) { if (await js(`window.__msp.S.selectedCueId === 'ag3'`)) break; await sleep(100); } await sleep(250); };
    const afNow = () => js(`(() => { const S = window.__msp.S, q = (s) => document.querySelector(s), c = (id) => S.show.cues.find((x) => x.id === id) || {}, d = document.activeElement.dataset; return { cues: S.show.cues.length, runs: [...S.runs.keys()].join(), sel: S.selectedCueId, header: q('#standby-name').textContent, title: q('#tl-title').textContent, info: q('#inspector .cname')?.value, box: d.ef || d.f || document.activeElement.id, fade2: c('ag2').events?.[0].fade, fade3: c('ag3').events?.[0].fade, db2: c('ag2').volumeDb, db3: c('ag3').volumeDb, notes: S.show.cues.map((x) => x.notes).join('|') }; })()`);
    const afSong = '#tl-events tr[data-ev="evag2"] [data-ef="fade"]';
    await afSetup('wave'); await sleep(150);
    await afClick(afSong); await js(`document.activeElement.select()`); await afKeys('2');
    await afMoved(); await afKeys('Space', 'Backspace'); await afKeys('3');
    const ag1 = await afNow();
    check('typing in the lighting list while standby moves on: no GO, nothing deleted, the box stays', ag1.box === 'fade' && ag1.cues === 4 && ag1.runs === 'ag2' && ag1.sel === 'ag3' && /Song three/.test(ag1.header) && /Song two/.test(ag1.title), JSON.stringify(ag1));
    await js(`document.activeElement.blur()`); await sleep(150);
    const ag2 = await afNow();
    check('what was typed goes to the cue it was typed for, then the timeline catches up', ag2.fade2 === 3 && ag2.fade3 === 0.5 && /Song three/.test(ag2.title) && ag2.info === 'Song three', JSON.stringify(ag2));
    // A handle on the waveform (the volume line), dragged while standby moves on.
    await afSetup('wave'); await sleep(150);
    const afVol = (dy) => js(`(() => { const t = window.__msp.timeline, r = t.canvas.getBoundingClientRect(); return { x: r.left + t.w / 2, y: r.top + t.volY(0) + ${dy} }; })()`); // asked again each time: the toolbar can grow when a song starts
    const afVolAt = await afVol(0);
    afMouse('mouseDown', afVolAt); await sleep(60); afMouse('mouseMove', await afVol(8)); await afMoved();
    const afVolTo = await afVol(16); afMouse('mouseMove', afVolTo); await sleep(60); afMouse('mouseUp', afVolTo); await sleep(200);
    const ag3 = await afNow();
    check('a volume line dragged while standby moves on changes its own song', ag3.db2 < 0 && ag3.db3 === 0 && /Song three/.test(ag3.title), JSON.stringify({ ...ag3, moved: Math.round(afVolTo.y - 16 - afVolAt.y) }));
    // The cursor held on a song that then starts by itself: moving the mouse mustn't make the song jump.
    const afCur = (dx = 0) => js(`(() => { const t = window.__msp.timeline, r = t.canvas.getBoundingClientRect(); return { x: r.left + t.w * 0.75 + ${dx}, y: r.top + t.volY(-30) }; })()`);
    const afPos = () => js(`(() => { const m = window.__msp, S = m.S, r = S.runs.get('ag2'); return { pos: r ? Math.round(m.audio.position(r) * 10) / 10 : null, runs: [...S.runs.keys()].join(), cursor: S.cursor.get('ag2') || 0, dur: m.timeline.duration }; })()`);
    const afHold = async (change) => { // presses on cue 2's timeline, lets cue 2 start, then moves 3 pixels
      await afSetup('wave'); await js(`(() => { const m = window.__msp, S = m.S; S.cursor.delete('ag2'); ${change} m.renderAll(); })()`); await sleep(150);
      afMouse('mouseDown', await afCur());
      for (let i = 0; i < 40 && !(await js(`window.__msp.S.runs.has('ag2')`)); i++) await sleep(50);
      await sleep(250); afMouse('mouseMove', await afCur(3)); await sleep(150);
      const o = await afPos(); afMouse('mouseUp', await afCur(3)); await sleep(100); return o;
    };
    const held1 = await afHold(`Object.assign(S.show.cues[1], { endAt: 3, follow: 'follow' });`);
    check('a cursor held while its song starts by itself only moves the cursor', held1.runs === 'ag2' && held1.pos < 2 && held1.cursor > 5, JSON.stringify(held1));
    const held2 = await afHold(`S.show.cues.length = 2;`); // standby stays on the last cue
    check('the same for the last cue in the list', held2.runs === 'ag2' && held2.pos < 2 && held2.cursor > 5, JSON.stringify(held2));
    afMouse('mouseDown', await afCur()); await sleep(80);
    const held3 = await afPos(); afMouse('mouseMove', await afCur(-60)); await sleep(80); const held4 = await afPos(); afMouse('mouseUp', await afCur(-60)); await sleep(80);
    check('a new press on the playing song still jumps there, and dragging scrubs', held3.pos > 5.5 && held4.pos < held3.pos && held4.pos > 2, JSON.stringify([held3, held4]));
    // The last cue fired by the one before it: the list is at its end, and one more GO mustn't play it again.
    const afEnd = await js(`(async () => {
      const m = window.__msp, S = m.S, wait = (ms) => new Promise((r) => setTimeout(r, ms));
      m.stopAll(0); const L = (id, follow) => ({ id, number: id.slice(2), name: 'Cue ' + id, type: 'light', sceneId: '__blackout', fade: 0.1, follow, notes: '' });
      S.show.cues = [L('ak1', 'follow'), { ...L('ak2', 'none'), fade: 5 }]; S.selectedCueId = 'ak1'; S.standbyEnd = false; m.renderAll(); m.go(); await wait(600);
      const o = { header: document.querySelector('#standby-name').textContent, fired: S.lightSource.cueId };
      S.lightSource = { type: 'static' }; m.go(); await wait(100); o.again = S.lightSource.type;
      document.querySelector('#cuelist tr[data-id="ak2"] .c-name').dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); await wait(50); o.picked = document.querySelector('#standby-name').textContent; return o;
    })()`);
    check('after the last cue follows on, it shows end of list and GO does not fire it again', afEnd.fired === 'ak2' && /end of list/.test(afEnd.header) && afEnd.again === 'static' && /Cue ak2/.test(afEnd.picked), JSON.stringify(afEnd));
    // GO from the remote while a note is being typed: the note stays with its cue and typing carries on.
    await afSetup('info', false); await sleep(150);
    await afClick('#inspector [data-f=notes]'); await afKeys('a', 'b');
    await tjs(`document.querySelector('#go').click()`); await afMoved(); await afKeys('c');
    const ag4 = await afNow();
    check('GO from the remote leaves the note you are typing alone', ag4.box === 'notes' && ag4.runs === 'ag2' && ag4.sel === 'ag3' && ag4.info === 'Song two' && /Song three/.test(ag4.header), JSON.stringify(ag4));
    await afClick('#cuelist tr[data-id="ag4"] .c-name'); await sleep(100); // straight to another cue
    const ag5 = await afNow();
    check('then picking another cue saves the note to the cue it was typed for', ag5.notes === '|abc||' && ag5.sel === 'ag4' && ag5.info === 'Song four', JSON.stringify(ag5));
    // The Length box of a lighting cue, the same way.
    await afSetup('wave', false);
    await js(`(() => { const m = window.__msp, S = m.S; S.show.cues[1] = { id: 'ag2', number: '2', name: 'Song two', type: 'light', sceneId: '__blackout', fade: 0, length: 20, follow: 'none', notes: '', events: [] }; S.show.cues[2] = { ...S.show.cues[1], id: 'ag3', number: '3', name: 'Song three', length: 30 }; m.renderAll(); })()`);
    await afClick('#tl-length'); await js(`document.activeElement.select()`); await afKeys('9');
    await tjs(`document.querySelector('#go').click()`); await afMoved(); await afKeys('Enter'); await sleep(150);
    const ag6 = await js(`window.__msp.S.show.cues.map((c) => c.length || 0).join()`);
    check('the Length box changes the cue it shows', ag6.startsWith('0,9,30'), ag6);
    // A long list with cues that all start together: drawn once, not once per cue.
    const ag7 = await js(`(async () => {
      const m = window.__msp, S = m.S, list = document.querySelector('#cuelist tbody'); m.stopAll(0);
      S.show.cues = Array.from({ length: 200 }, (_, i) => ({ id: 'ah' + i, number: String(i + 1), name: 'Cue ' + (i + 1), type: 'light', sceneId: '__blackout', fade: 0, follow: i < 10 ? 'continue' : 'none', notes: '' }));
      S.selectedCueId = 'ah0'; m.renderAll(); await new Promise((r) => setTimeout(r, 100));
      let draws = 0; const mo = new MutationObserver((l) => { draws += l.filter((x) => x.addedNodes.length > 100).length; }); mo.observe(list, { childList: true });
      const t = performance.now(); m.go(); const ms = Math.round(performance.now() - t); await new Promise((r) => setTimeout(r, 300)); mo.disconnect();
      return { draws, ms, row: document.querySelector('#cuelist tr.sel').dataset.id, sel: S.selectedCueId };
    })()`);
    check('eleven cues starting together draw the cue list once', ag7.draws === 1 && ag7.row === 'ah11' && ag7.sel === 'ah11', JSON.stringify(ag7));
    await js(`(() => { const m = window.__msp, S = m.S; m.stopAll(0); S.lightSource = { type: 'static' }; S.show.cues = window.__af.cues; m.prefs.goGuardMs = window.__af.guard; S.selectedCueId = S.show.cues[0].id; S.standbyEnd = false; m.setTlView('wave'); m.renderAll(); document.querySelector('#tabs button[data-tab="' + window.__af.tab + '"]').click(); })()`);
    // Lighting cues say what they do; the Stage tab draws the live stage with StageQ's own code.
    await js(`(() => { const m = window.__msp; const sc = m.S.show.scenes[0]; m.S.show.cues.push({ id: 'rlc', number: '77', name: 'Remote look', type: 'light', sceneId: sc ? sc.id : '__blackout', fade: 3, follow: 'none' }); m.renderAll(); })()`);
    let lt = '';
    for (let i = 0; i < 20 && !lt; i++) { await sleep(100); lt = await tjs(`(document.querySelector('.cue[data-id="rlc"] .lt') || {}).textContent || ''`); }
    check('the remote shows what a lighting cue does (look + fade)', /3 s fade/.test(lt), lt);
    await tjs(`document.querySelector('#tab-stage-btn').click()`);
    let st3 = {};
    for (let i = 0; i < 30; i++) { await sleep(100); if (await tjs(`document.querySelector('#stage-canvas').dataset.drawn === '1'`)) break; }
    await sleep(400);
    for (let i = 0; i < 1; i++) {
      st3 = await tjs(`(() => { const c = document.querySelector('#stage-canvas'); const err = document.querySelector('#stage-err'); let lit = 0; if (c.width) { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 0; i < d.length; i += 400) lit += d[i] + d[i + 1] + d[i + 2] > 60 ? 1 : 0; } return { w: c.width, lit, err: err.classList.contains('hidden') ? '' : err.textContent, empty: !document.querySelector('#stage-empty').classList.contains('hidden') }; })()`);
      if (st3.w && st3.lit) break;
    }
    check('the remote Stage tab draws the stage', st3.w > 0 && !st3.err && !st3.empty && st3.lit > 0, JSON.stringify(st3));
    tablet.webContents.invalidate(); await sleep(300);
    await tablet.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/remote-stage.png', img.toPNG()));
    await js(`(() => { const m = window.__msp; m.S.show.cues = m.S.show.cues.filter((c) => c.id !== 'rlc'); m.renderAll(); })()`);
    await js(`(() => { const m = window.__msp; if (m.S.blackout) document.querySelector('#blackout-btn').click(); if (m.S.house) m.setHouse(false); })()`);
    const bad = new BrowserWindow({ width: 800, height: 600, show: false });
    await bad.loadURL(`http://127.0.0.1:${rst.port}/?pin=1111`);
    await sleep(600);
    const badInfo = await bad.webContents.executeJavaScript(`({ pair: !document.querySelector('#pair').classList.contains('hidden'), err: document.querySelector('#pair-err').textContent })`);
    check('a wrong code is refused and asks to pair', badInfo.pair && /Wrong/.test(badInfo.err), JSON.stringify(badInfo));
    await bad.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/remote-pair.png', img.toPNG()));
    bad.destroy();
    const clients = await js(`window.__msp.remote.clients.map((c) => c.name)`);
    await js(`(async () => { document.querySelector('.tab[data-tab="settings"], [data-tab="settings"]')?.click(); await new Promise((r) => setTimeout(r, 600)); document.querySelector('#set-remote')?.scrollIntoView(); })()`);
    await sleep(400);
    const setInfo = await js(`({ qr: !!document.querySelector('#set-remote .remote-qr'), pin: (document.querySelector('#set-remote .remote-pin') || {}).textContent, connected: (document.querySelector('#set-remote') || {}).textContent.includes('Connected: '), help: /can't connect/i.test((document.querySelector('#set-remote details summary') || {}).textContent || '') })`);
    check('Settings has the "Tablet can\'t connect?" checklist', setInfo.help, JSON.stringify(setInfo));
    check('Settings shows the QR code, pairing code and connected remote', setInfo.pin === '24681357' && setInfo.connected && (setInfo.qr || !rst.urls.length), JSON.stringify(setInfo));
    await win.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/remote-settings.png', img.toPNG()));
    check('StageQ lists the connected remote', clients.length === 1, JSON.stringify(clients));
    tablet.destroy();
    await js(`window.msp.remoteStop()`);
    check('remote page has no errors', tlogs.length === 0, tlogs.join(' | '));
    // Incoming LTC: lights follow the cue whose TC range covers it, then hold when it stops.
    const chaseInfo = await js(`(() => { const m = window.__msp; m.prefs.ltcInEnabled = true; m.chase.hold = false;
      const c = m.S.show.cues[0]; c.timecode.start = '01:00:00:00'; m.S.show.settings.audio.ltcRate = '25';
      m.feedLtc(3600 + 2, 1.0); return { tc: m.chase.tc }; })()`);
    await sleep(150);
    const ch1 = await js(`(() => { const L = window.__msp.S.lightSource; return { type: L.type, pos: L.pos, tc: document.querySelector('#clock-tc').textContent }; })()`);
    check('incoming LTC drives the song timeline', ch1.type === 'chase' && Math.abs(ch1.pos - 3.1) < 0.25 && ch1.tc.startsWith('01:00:02'), JSON.stringify({ ...ch1, decoded: chaseInfo.tc }));
    await sleep(1200);
    check('lights hold when timecode stops', (await js(`window.__msp.S.lightSource.type`)) === 'static');
    await js(`(() => { const m = window.__msp; m.prefs.ltcInEnabled = false; m.chase.reader = null; m.S.show.settings.audio.ltcRate = '30'; })()`);
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'F1' });
    await sleep(300);
    await win.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/help.png', img.toPNG()));
    check('F1 opens help', await js(`!document.querySelector('#help').classList.contains('hidden')`));
    // Saving a new show makes a show folder and asks what to do with the audio.
    const { dialog } = require('electron');
    const showDir = path.join(tmp, 'My Show');
    const realSave = dialog.showSaveDialog, realBox = dialog.showMessageBox; let asked = '';
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: path.join(tmp, 'My Show.stageq') });
    dialog.showMessageBox = async (_w, o) => { asked = o.buttons.join('/'); return { response: 0 }; }; // Copy Audio to Folder
    await js(`window.__msp.onMenu('save-as')`);
    for (let i = 0; i < 40 && !fs.existsSync(path.join(showDir, 'My Show.stageq')); i++) await sleep(100);
    await sleep(300);
    dialog.showSaveDialog = realSave; dialog.showMessageBox = realBox;
    const copiedWav = path.join(showDir, 'Audio', 'Opener.wav');
    const savedShow = JSON.parse(fs.readFileSync(path.join(showDir, 'My Show.stageq'), 'utf8'));
    const inApp = await js(`({ file: window.__msp.S.show.cues.find((c) => c.type === 'audio').file, path: window.__msp.S.filePath, loaded: window.__msp.audio.buffers.has(${JSON.stringify(copiedWav)}) })`);
    check('saving a new show makes a show folder with the audio copied in', fs.existsSync(copiedWav) && fs.statSync(copiedWav).size === fs.statSync(wav).size && savedShow.audioFolder === 'copy'
      && savedShow.cues.find((c) => c.type === 'audio').file === copiedWav && inApp.file === copiedWav && inApp.loaded && inApp.path === path.join(showDir, 'My Show.stageq')
      && asked === 'Copy Audio to Folder/Move Audio to Folder/Save Project Only/Cancel' && fs.existsSync(wav), JSON.stringify({ ...inApp, asked }));
    // A later save just saves: no dialogs.
    let askedAgain = false;
    dialog.showSaveDialog = async () => { askedAgain = true; return { canceled: true }; };
    dialog.showMessageBox = async () => { askedAgain = true; return { response: 3 }; };
    await js(`(async () => { const m = window.__msp; m.mutate(() => { m.S.show.scenes[0].name = 'Saved again'; }); await m.onMenu('save'); })()`);
    await sleep(300);
    dialog.showSaveDialog = realSave; dialog.showMessageBox = realBox;
    check('saving again stays in the show folder without asking', !askedAgain && JSON.parse(fs.readFileSync(path.join(showDir, 'My Show.stageq'), 'utf8')).scenes[0].name === 'Saved again');
    // Recent shows: the saved show is listed; open from the start screen; a moved show says Not found and can be removed.
    {
      const movedDir = path.join(tmp, 'Moved');
      fs.mkdirSync(movedDir, { recursive: true });
      fs.copyFileSync(path.join(showDir, 'My Show.stageq'), path.join(movedDir, 'Moved.stageq'));
      const opened = await js(`window.__msp.openShowPath(${JSON.stringify(path.join(movedDir, 'Moved.stageq'))})`);
      fs.rmSync(movedDir, { recursive: true, force: true });
      await js(`document.querySelector('#help-close').click()`);
      await js(`window.__msp.onMenu('start-screen')`);
      await sleep(800);
      const rows = await js(`[...document.querySelectorAll('#start .sq-row')].map((r) => ({ name: r.querySelector('.sq-name').textContent, off: r.classList.contains('off'), side: r.querySelector('.sq-side').textContent.trim() }))`);
      check('start screen lists recent shows, newest first, with their state', opened.ok && rows.length === 3 && rows[0].name === 'Moved' && /Not found/.test(rows[0].side) && rows[1].name === 'My Show' && !rows[1].off && /cue/.test(rows[1].side) && rows[2].off, JSON.stringify(rows));
      await win.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/start-screen-recent.png', img.toPNG()));
      await js(`document.querySelector('#start .sq-row .sq-x').click()`);
      await sleep(400);
      check('× removes a show from the recent list', (await js(`[...document.querySelectorAll('#start .sq-name')].map((n) => n.textContent).join(',')`)) === 'My Show,Gig');
      await js(`(() => { const r = [...document.querySelectorAll('#start .sq-row')].find((x) => x.querySelector('.sq-name').textContent === 'My Show'); r.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); })()`);
      await sleep(800);
      const back = await js(`({ open: !document.querySelector('#start').classList.contains('hidden'), path: window.__msp.S.filePath })`);
      check('double-clicking a recent show opens it', askedDark > 0 && !back.open && back.path === path.join(showDir, 'My Show.stageq'), JSON.stringify(back));
    }
    // crash recovery: unsaved changes come back after a restart
    await js(`window.__msp.mutate(() => { window.__msp.S.show.scenes[0].name = 'Unsaved name'; })`);
    await sleep(900);
    win.webContents.reload();
    await sleep(2500);
    const rec = await js(`({ bar: !document.querySelector('#notice-bar').classList.contains('hidden'), name: window.__msp.S.show.scenes[0].name, text: document.querySelector('#notice-bar').textContent })`);
    check('crash recovery restores unsaved changes', rec.bar && rec.name === 'Unsaved name', rec.text.slice(0, 80));
    check('crash recovery skips the start screen', await js(`document.querySelector('#start').classList.contains('hidden')`));
    await win.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/recovery.png', img.toPNG()));
    // Lighting templates: save the rig + looks, start a new show from it, load it into a show.
    {
      const rigFile = path.join(tmp, 'My rig.stageqlx');
      const before = await js(`(() => { const s = window.__msp.S.show; return { fx: s.fixtures.length, scenes: s.scenes.map((x) => x.id), cues: s.cues.length, trusses: (s.stage.trusses || []).length }; })()`);
      const realSave = dialog.showSaveDialog; const realOpen2 = dialog.showOpenDialog; const realBox2 = dialog.showMessageBox;
      let saveOpts = null, openOpts = null;
      dialog.showSaveDialog = async (_w, o) => { saveOpts = o; return { canceled: false, filePath: rigFile }; };
      await js(`window.__msp.onMenu('save-rig')`);
      for (let i = 0; i < 30 && !fs.existsSync(rigFile); i++) await sleep(100);
      const rig = JSON.parse(fs.readFileSync(rigFile, 'utf8'));
      check('Save Lighting Template writes the rig and looks, no audio', rig.format === 'stageq-lighting' && rig.fixtures.length === before.fx && rig.scenes.length === before.scenes.length && !rig.cues && before.fx > 0,
        JSON.stringify({ before, fx: rig.fixtures.length, scenes: rig.scenes.length }));
      check('lighting templates are saved as .stageqlx', /\.stageqlx$/.test(saveOpts.defaultPath) && saveOpts.filters[0].extensions.join() === 'stageqlx', JSON.stringify(saveOpts.filters));
      dialog.showMessageBox = async (_w, o) => ({ response: o.buttons[0] === 'Save' ? 1 : 0 }); // Don't Save
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [rigFile] });
      await js(`window.__msp.onMenu('new-from-rig')`);
      await sleep(600);
      const fresh = await js(`(() => { const S = window.__msp.S; return { fx: S.show.fixtures.length, scenes: S.show.scenes.map((x) => x.id), cues: S.show.cues.length, path: S.filePath, dirty: S.dirty, trusses: S.show.stage.trusses.length, undo: S.undo.length }; })()`);
      check('New Show from Lighting Template has the rig and looks, no cues', fresh.fx === before.fx && JSON.stringify(fresh.scenes) === JSON.stringify(before.scenes) && fresh.cues === 0 && fresh.path === null && fresh.trusses === before.trusses && fresh.undo === 0,
        JSON.stringify(fresh));
      await js(`document.querySelector('#tabs button[data-tab="patch"]').click()`);
      await sleep(300);
      check('Patch has Save as template / Load template buttons', await js(`!!document.querySelector('#rig-save') && !!document.querySelector('#rig-load')`));
      await win.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/rig-patch.png', img.toPNG()));
      // Into the open show: a window asks which parts to load. The rest stays, and one Undo brings everything back.
      await js(`window.__msp.mutate(() => { const s = window.__msp.S.show; s.live.buttons = [{ id: 'lb_mine', ref: 'sc_mine', label: 'Mine', mode: 'toggle' }]; s.live.bpm = 97; s.settings.defaultFade = 7; s.settings.output = { ...s.settings.output, type: 'artnet', host: '127.0.0.1' }; s.fixtures = [{ id: 'fx_other', name: 'Other', profile: 'dimmer', universe: 1, address: 100, channels: ['Dimmer'] }]; s.scenes = [{ id: 'sc_mine', name: 'Mine', values: {} }]; })`);
      // This one is loaded from a file with the older, longer extension, and has a DMX output of its own.
      const oldRig = path.join(tmp, 'My rig.stageqlights');
      fs.writeFileSync(oldRig, JSON.stringify({ ...rig, settings: { ...rig.settings, output: { type: 'artnet', host: '127.0.0.9', universe: 4 }, defaultFade: 2 } }));
      dialog.showOpenDialog = async (_w, o) => { openOpts = o; return { canceled: false, filePaths: [oldRig] }; };
      const askParts = async () => { await js(`window.__msp.onMenu('load-rig').then(() => 0) && 0`); for (let i = 0; i < 50 && !(await js(`!!document.querySelector('#tpl-parts')`)); i++) await sleep(100); };
      const ticks = () => js(`[...document.querySelectorAll('#tpl-parts [data-part]')].map((x) => x.dataset.part + (x.checked ? '+' : '-')).join(' ')`);
      const nowShow = () => js(`(() => { const s = window.__msp.S.show; return { fx: s.fixtures.map((f) => f.id), scenes: s.scenes.map((x) => x.id), buttons: s.live.buttons.map((b) => b.id), bpm: s.live.bpm, fade: s.settings.defaultFade, host: s.settings.output.host }; })()`);
      const showWas = await nowShow(), press = async (key) => { win.webContents.sendInputEvent({ type: 'keyDown', keyCode: key }); win.webContents.sendInputEvent({ type: 'keyUp', keyCode: key }); await sleep(400); };
      const saidNo = async () => !(await js(`!!document.querySelector('#tpl-parts')`)) && JSON.stringify(await nowShow()) === JSON.stringify(showWas);
      await askParts();
      check('the template picker offers both .stageqlx and the older .stageqlights', ['stageqlx', 'stageqlights'].every((x) => openOpts.filters[0].extensions.includes(x)), JSON.stringify(openOpts.filters));
      const t0 = await ticks();
      check('Load Lighting Template lists its parts, all ticked but the DMX output the show already has', t0 === 'lights+ scenes+ chases+ effects+ live+ house+ fade+ output-', t0);
      await win.webContents.capturePage(); await sleep(200);
      await win.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/tpl-parts.png', img.toPNG()));
      await press('Escape');
      check('Esc closes the window and loads nothing', await saidNo());
      await askParts();
      const tick = (...ids) => js(`for (const id of ${JSON.stringify(ids)}) document.querySelector('#tpl-parts [data-part="' + id + '"]').click()`);
      await tick('lights', 'scenes');
      const warned = await js(`document.querySelector('#tpl-notes').innerText`);
      await win.webContents.capturePage(); await sleep(200);
      await win.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/tpl-parts-notes.png', img.toPNG()));
      await tick('chases', 'effects', 'house', 'fade');
      await js(`document.querySelector('#tpl-go').click()`); await sleep(500);
      const liveOnly = await nowShow();
      check('leaving out what the Live buttons play is pointed out', /Live buttons from the template will do nothing/.test(warned) && /Tick Scenes/.test(warned) && /lights this show doesn't have/.test(warned), warned);
      check('loading only the Live page changes nothing else', JSON.stringify(liveOnly) === JSON.stringify({ ...showWas, buttons: rig.live.buttons.map((b) => b.id), bpm: rig.live.bpm }), JSON.stringify({ liveOnly, showWas }));
      await js(`window.__msp.undo()`); await sleep(200);
      check('Undo takes that back out', await saidNo());
      await askParts(); await tick('lights', 'scenes', 'chases', 'effects', 'live', 'house', 'fade');
      check('with nothing ticked, Load is off', await js(`document.querySelector('#tpl-go').disabled`));
      await tick('lights', 'scenes', 'chases', 'effects', 'live', 'house', 'fade', 'output');
      await js(`document.querySelector('#tpl-go').click()`); await sleep(600);
      const merged = await nowShow();
      check('loading every part replaces the rig, the Live page and the settings, and keeps the show\'s own looks', merged.fx.length === before.fx && !merged.fx.includes('fx_other') && merged.scenes.includes('sc_mine') && before.scenes.every((id) => merged.scenes.includes(id))
        && !merged.buttons.includes('lb_mine') && merged.bpm === rig.live.bpm && merged.fade === 2 && merged.host === '127.0.0.9', JSON.stringify(merged));
      await js(`window.__msp.undo()`); await sleep(200);
      check('one Undo takes the whole template back out', await saidNo(), JSON.stringify(await nowShow()));
      await askParts(); await js(`(() => { const m = window.__msp; m.undo(); m.redo(); document.querySelector('#tpl-go').click(); })()`); await sleep(400);
      check('if the show changed behind the window, nothing is loaded', await saidNo() && /nothing was loaded/.test(await js(`document.querySelector('#toast').textContent`)));
      await js(`window.__msp.mutate(() => { window.__msp.S.show.settings.output = { ...window.__msp.S.show.settings.output, type: 'none' }; })`);
      await js(`window.__msp.S.show.cues = []; window.__msp.S.show.stage.trusses = []; window.__msp.S.show.fixtures = []`);
      fs.writeFileSync(path.join(tmp, 'not-a-rig.stageqlx'), JSON.stringify({ format: 'msp-show', cues: [] }));
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path.join(tmp, 'not-a-rig.stageqlx')] });
      await js(`window.__msp.onMenu('load-rig')`);
      await sleep(300);
      check('a show file is refused as a lighting template', /show file, not a lighting template/.test(await js(`document.querySelector('#toast').textContent`)));
      dialog.showSaveDialog = realSave; dialog.showOpenDialog = realOpen2; dialog.showMessageBox = realBox2;
    }
    {
      // The demo show: opens from the start screen as an untitled show with its songs found,
      // and Save suggests "Demo Show" and copies its songs out of the app into the new show folder.
      const { dialog } = require('electron');
      const realSave = dialog.showSaveDialog, realBox = dialog.showMessageBox;
      dialog.showMessageBox = async (_w, o) => ({ response: o.buttons.indexOf("Don't Save") >= 0 ? o.buttons.indexOf("Don't Save") : 0 });
      await js(`window.__msp.S.dirty = false; window.__msp.startScreen.show()`);
      await sleep(300);
      await js(`document.querySelector('#start [data-act="demo"]').click()`);
      await sleep(1500);
      const demo = await js(`(() => { const S = window.__msp.S; return { start: !document.querySelector('#start').classList.contains('hidden'), path: S.filePath, title: document.querySelector('#showname').textContent, songs: S.show.cues.filter((c) => c.type === 'audio').map((c) => c.file), missing: S.missing.size, fx: S.show.fixtures.length }; })()`);
      check('Open Demo Show opens the demo untitled, with its songs and rig', !demo.start && demo.path === null && demo.title === 'Demo Show' && demo.songs.length >= 2 && demo.songs.every((f) => path.isAbsolute(f) && fs.existsSync(f)) && demo.missing === 0 && demo.fx > 0, JSON.stringify(demo));
      // The demo's Live page (new sizes, fixture mode, Follow BPM) and a song mid-chorus, for the screenshots.
      await js(`document.querySelector('#notice-bar').classList.add('hidden'); document.querySelector('#tabs button[data-tab="live"]').click()`);
      await sleep(400);
      const dl = await js(`(() => { const S = window.__msp.S, L = S.show.live; return { size: L.size, follow: L.followAll, songBpm: L.songBpm, mode: document.querySelector('.lbtn[data-lb="lb-mvstrobe"] .kind')?.textContent, missing: document.querySelectorAll('#live-grid .lbtn.missing').length, dirty: S.dirty }; })()`);
      check('the demo\'s Live page uses small buttons, Follow BPM and a fixture-mode button', dl.size === 'small' && dl.follow && dl.songBpm && dl.mode === 'fixture mode' && dl.missing === 0 && !dl.dirty, JSON.stringify(dl));
      await win.webContents.capturePage(); await sleep(200);
      await win.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/demo-live.png', img.toPNG()));
      await js(`(() => { document.querySelector('#tabs button[data-tab="show"]').click(); const m = window.__msp, c = m.S.show.cues.find((x) => x.name === 'Neon Daze'); m.S.selectedCueId = c.id; m.fireCue(c, 64); m.renderAll(); })()`);
      await sleep(1500);
      await win.webContents.capturePage(); await sleep(200);
      await win.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/demo-show.png', img.toPNG()));
      await js(`window.__msp.stopAll(0)`);
      await sleep(300);
      {
        // Perform: the show runs but can't be edited; unlocking takes a one-second hold.
        const key = (keyCode, modifiers = []) => { win.webContents.sendInputEvent({ type: 'keyDown', keyCode, modifiers }); win.webContents.sendInputEvent({ type: 'keyUp', keyCode, modifiers }); };
        const press = (ms) => js(`(async () => { const b = document.querySelector('#mode-edit'); b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 })); await new Promise((r) => setTimeout(r, ${ms})); b.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0 })); return window.__msp.S.performing; })()`);
        const vis = (sel) => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return !!e && e.getClientRects().length > 0; })()`);
        await js(`(() => { const S = window.__msp.S; S.selectedCueId = S.show.cues[0].id; S.standbyEnd = false; S.record = true; S.liveEdit = true; window.__msp.renderAll(); document.querySelector('#tabs button[data-tab="scenes"]').click(); document.querySelector('#mode-perform').click(); })()`);
        await sleep(300);
        const tabs = await js(`[...document.querySelectorAll('#tabs button[data-tab]')].filter((b) => b.getClientRects().length).map((b) => b.dataset.tab).join()`);
        const on = await js(`(() => { const S = window.__msp.S; return S.performing && !S.record && !S.liveEdit && document.querySelector('#tab-show').classList.contains('active'); })()`);
        check('Perform goes to Show, keeps only Show and Live, and hides the editing panels', on && tabs === 'show,live' && await vis('#perform-panel') && !(await vis('#timeline-panel')) && !(await vis('#inspector')) && !(await vis('#cue-del')), tabs);
        const before = await js(`JSON.stringify(window.__msp.S.show)`);
        for (const k of ['Delete', 'Backspace', 'M', 'R', 'S']) key(k);
        for (const k of ['Z', 'D', 'Down', 'Up', '3', ',']) key(k, ['control']);
        await js(`(() => { const m = window.__msp; m.onMenu('new'); m.onMenu('add-audio'); m.duplicateCue(m.S.show.cues[0]); m.addStopCue(); m.handleMidi([0x90, 1, 1]); document.querySelector('#mini-stage').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); document.querySelector('#cuelist .c-num').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); })()`);
        // a real drag of the first cue down the list
        const box = await js(`(() => { const r = document.querySelector('#cuelist tbody tr .c-name').getBoundingClientRect(); return { x: Math.round(r.left + 30), y: Math.round(r.top + r.height / 2), h: Math.round(r.height) }; })()`);
        win.webContents.sendInputEvent({ type: 'mouseDown', x: box.x, y: box.y, button: 'left', clickCount: 1 });
        for (let i = 1; i <= 5; i++) { win.webContents.sendInputEvent({ type: 'mouseMove', x: box.x, y: box.y + i * box.h / 2, button: 'left', modifiers: ['leftButtonDown'] }); await sleep(30); }
        win.webContents.sendInputEvent({ type: 'mouseUp', x: box.x, y: Math.round(box.y + box.h * 2.5), button: 'left', clickCount: 1 });
        await sleep(300);
        const after = await js(`(() => { const S = window.__msp.S; return { json: JSON.stringify(S.show), tab: document.querySelector('#tabs button.active').dataset.tab, sandbox: !!S.sandbox, record: S.record }; })()`);
        check('nothing in the show can be changed in Perform (keys, menus, MIDI, dragging)', after.json === before && after.tab === 'show' && !after.sandbox && !after.record, JSON.stringify({ ...after, json: after.json === before }));
        const items = await js(`(() => { const r = document.querySelector('#cuelist tbody tr'); r.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 200, clientY: 200 })); return [...document.querySelectorAll('#ctxmenu button')].map((b) => b.textContent.trim()).join('|'); })()`);
        check('right-click in Perform only offers what runs the cue', items === 'Fire now|Set as standby', items);
        await js(`document.querySelector('#ctxmenu').classList.add('hidden')`);
        // GO still works, and the volume slider rides the song without touching the show.
        await js(`(() => { const m = window.__msp, c = m.S.show.cues.find((x) => x.name === 'Neon Daze'); m.fireCue(c, 64); })()`);
        await sleep(1200);
        const ride = await js(`(async () => { const m = window.__msp, c = m.S.show.cues.find((x) => x.name === 'Neon Daze'), run = m.S.runs.get(c.id), v = document.querySelector('.pf-vol'); const vol = c.volumeDb;
          v.value = '-40'; v.dispatchEvent(new Event('input', { bubbles: true })); await new Promise((r) => setTimeout(r, 300)); const low = run.ride.gain.value;
          v.value = '0'; v.dispatchEvent(new Event('input', { bubbles: true })); await new Promise((r) => setTimeout(r, 300));
          return { low, back: run.ride.gain.value, same: c.volumeDb === vol, left: document.querySelector('.pf-left').textContent }; })()`);
        check('the Perform volume slider changes the song now, not the cue', ride.low < 0.001 && Math.abs(ride.back - 1) < 0.001 && ride.same && /^-\d+:\d\d/.test(ride.left), JSON.stringify(ride));
        const late = await js(`(async () => { const m = window.__msp, c = m.S.show.cues.find((x) => x.name === 'Neon Daze'); m.stopAll(0); m.audio.buffers.delete(c.file); const p = m.fireCue(c); m.stopAll(0); await p; await new Promise((r) => setTimeout(r, 200)); const stopped = m.S.runs.size === 0; await m.fireCue(c, 64); return stopped && m.S.runs.size === 1; })()`);
        check('Stop all / Panic also stops a song that is still loading', late);
        const cut = await js(`(async () => { const m = window.__msp, c = m.S.show.cues.find((x) => x.name === 'Neon Daze'), sl = (ms) => new Promise((r) => setTimeout(r, ms)); m.stopAll(3); await sl(200); const fading = m.S.runs.size; m.stopAll(3); m.panic(); await sl(300); const left = m.S.runs.size; m.S.blackout = false; document.querySelector('#blackout-btn').classList.remove('active'); await m.fireCue(c, 64); return { fading, left }; })()`);
        check('Panic cuts a song that is already fading out', cut.fading === 1 && cut.left === 0, JSON.stringify(cut));
        const sb = await js(`window.__msp.S.selectedCueId`);
        key('Space'); await sleep(300);
        check('GO works in Perform', (await js(`window.__msp.S.selectedCueId`)) !== sb);
        await win.webContents.capturePage(); await sleep(200);
        await win.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/perform-show.png', img.toPNG()));
        await js(`window.__msp.panic(); document.querySelector('#tabs button[data-tab="live"]').click()`);
        await sleep(300);
        const live = await js(`(() => { const m = window.__msp, b = m.S.show.live.buttons.find((x) => x.mode !== 'flash'); m.pressLive(b.id); const on = m.S.layers.size > 0; m.releaseAllLive(); m.setTempo(133); return { on, bpm: m.S.show.live.bpm }; })()`);
        check('Live buttons and tempo work in Perform, without the edit controls', live.on && live.bpm === 133 && !(await vis('#live-edit')) && !(await vis('#live-add')) && await vis('#live-grid .lbtn'), JSON.stringify(live));
        await win.webContents.capturePage(); await sleep(200);
        await win.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/perform-live.png', img.toPNG()));
        const short = await press(200);
        const held = await press(1200);
        check('a quick click on Edit stays locked; holding it for a second unlocks', short === true && held === false);
        await js(`document.querySelector('#tabs button[data-tab="show"]').click()`);
        await sleep(300);
        check('back in Edit, the timeline returns and editing works', await vis('#timeline-panel') && !(await vis('#perform-panel')) && await js(`(() => { const m = window.__msp, n = m.S.show.cues.length; m.duplicateCue(m.S.show.cues[0]); const ok = m.S.show.cues.length === n + 1; m.undo(); return ok && m.S.show.cues.length === n; })()`));
        await js(`window.__msp.setTempo(${dl.bpm || 120}); window.__msp.S.dirty = false`);
      }
      let suggested = '';
      const demoDir = path.join(tmp, 'My Demo');
      dialog.showSaveDialog = async (_w, o) => { suggested = path.basename(o.defaultPath); return { canceled: false, filePath: path.join(tmp, 'My Demo.stageq') }; };
      dialog.showMessageBox = async () => ({ response: 0 }); // Copy Audio to Folder
      await js(`window.__msp.onMenu('save')`);
      for (let i = 0; i < 50 && !fs.existsSync(path.join(demoDir, 'My Demo.stageq')); i++) await sleep(100);
      await sleep(300);
      const copied = fs.existsSync(path.join(demoDir, 'Audio')) ? fs.readdirSync(path.join(demoDir, 'Audio')).length : 0;
      check('Saving the demo suggests its name and copies its songs into the show folder', suggested === 'Demo Show.stageq' && copied === demo.songs.length
        && (await js(`window.__msp.S.show.cues.filter((c) => c.type === 'audio').every((c) => c.file.includes('My Demo'))`)), JSON.stringify({ suggested, copied }));
      dialog.showSaveDialog = realSave; dialog.showMessageBox = realBox;
    }
    // A whole StageM plot opens in a show: its lights and looks keep working, and the gear is there in 2D and 3D.
    {
      const realOpen = dialog.showOpenDialog, realBox = dialog.showMessageBox;
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path.join(__dirname, 'fixtures', 'stagem-church.stageqlights')] });
      await js(`window.__steps = []; new MutationObserver(() => { const p = document.querySelector('#plot-progress progress'); if (p && window.__steps.at(-1) !== p.value) window.__steps.push(p.value); }).observe(document.body, { childList: true, subtree: true, attributes: true, characterData: true })`);
      let asked = '';
      dialog.showMessageBox = async (_w, o) => { asked = `${o.message} ${o.detail}`; return { response: 0 }; };
      await js(`(() => { const m = window.__msp; m.loadShowData({ format: 'msp-show', version: 1, cues: [], settings: {},
        fixtures: [{ id: 'mine', name: 'Front 1', profile: 'custom', channels: ['Dimmer', 'Red', 'Green', 'Blue'], address: 401, stage: { x: 0.5, y: 0.2, shape: 'par' } }, { id: 'other', name: 'House wash', channels: ['Dimmer'], address: 410, stage: { x: 0.1, y: 0.2, shape: 'par' } }],
        scenes: [{ id: 's', name: 'Red', values: { mine: { 0: 200, 1: 255 }, other: { 0: 90 } } }], live: { buttons: [{ id: 'b', ref: 's', label: 'Red', mode: 'latch', pos: 0 }] } }, null); })()`);
      const out = `(async () => { const m = window.__msp; m.pressLive('b'); await new Promise((r) => setTimeout(r, 2500)); const f = [...m.computeLook()].slice(0, 512); m.releaseAllLive(); return f; })()`;
      await js(`if (window.__msp.S.blackout) document.querySelector('#blackout-btn').click()`); // left on by the panic check
      const before = await js(out);
      // A Live look that is on stays on while the plot opens.
      const lit = () => js(`(() => { const f = [...window.__msp.computeLook()].slice(400, 410); return f; })()`);
      await js(`window.__msp.pressLive('b')`); await sleep(2500); const on = await lit();
      await js(`window.__msp.onMenu('open-plot').then(() => 0)`);
      for (let i = 0; i < 50 && !(await js(`!!window.__msp.S.show.stage.set`)); i++) await sleep(100);
      const brief = await js(`(async () => { for (let i = 0; i < 50 && !document.querySelector('#plot-brief'); i++) await new Promise((r) => setTimeout(r, 100)); const d = document.querySelector('#plot-brief'), t = d.textContent; d.querySelector('.primary').click(); for (let i = 0; i < 100 && document.querySelector('#plot-brief'); i++) await new Promise((r) => setTimeout(r, 100)); return { t, gone: !document.querySelector('#plot-brief') }; })()`);
      const still = await lit(); await js(`window.__msp.releaseAllLive()`);
      check('a Live look that is on stays on when a plot opens', on[0] > 0 && JSON.stringify(on) === JSON.stringify(still), JSON.stringify([on, still]));
      const steps = await js('window.__steps');
      check('a progress bar moves through the steps while the plot opens', JSON.stringify(steps) === '[0,1,2,3,4,5]' && await js(`!document.querySelector('#plot-progress')`), JSON.stringify(steps));
      check('a briefing says what came in', /Came in correctly.*1 LED wall/s.test(brief.t) && /have no model/.test(brief.t) && brief.gone, brief.t.replace(/\s+/g, ' ').slice(0, 300));
      const plot = await js(`(() => { const s = window.__msp.S.show; return { ids: s.fixtures.slice(0, 2).map((f) => [f.id, f.address]), n: s.fixtures.length, items: s.stage.set.items.length, x: s.fixtures[0].stage.x, tick: !document.querySelector('#stage-set-wrap').classList.contains('hidden') }; })()`);
      const after = await js(out);
      check('a StageM plot opens in the show, after asking', /Test church/.test(asked) && plot.items === 29 && plot.n === 21 && plot.x !== 0.5 && plot.tick, JSON.stringify(plot));
      check('the show’s own lights keep their looks and DMX channels', before[400] > 0 && before[401] > 0 && JSON.stringify(before) === JSON.stringify(after) && JSON.stringify(plot.ids) === '[["mine",401],["other",410]]', JSON.stringify({ ids: plot.ids, before: before.slice(400, 410), after: after.slice(400, 410) }));
      // Lights with only numbered channels ignore Blackout, as the briefing says. Naming one "Dimmer" in Patch, as it advises, fixes that.
      const dark = await js(`(async () => { const m = window.__msp, S = m.S, f = S.show.fixtures.find((x) => x.profile === 'custom' && !x.model && x.id !== 'mine' && x.channels.length > 4), wait = (ms) => new Promise((r) => setTimeout(r, ms)), a = f.address - 1;
        S.show.scenes.push({ id: 'plain', name: 'Plain', values: { [f.id]: { 0: 210, 1: 90 } } }); S.show.live.buttons.push({ id: 'pb', ref: 'plain', label: 'Plain', mode: 'latch', pos: 1 }); S.sceneCache.clear();
        m.pressLive('pb'); await wait(2500); const lit = S.lastFrame[a]; document.querySelector('#blackout-btn').click(); await wait(1500); const before = S.lastFrame[a];
        document.querySelector('#tabs [data-tab="patch"]').click(); await wait(300); document.querySelector('#patch-panel tr[data-fx="' + f.id + '"] [data-act="edit-ch"]').click(); await wait(200);
        document.querySelector('#ch-editor .ce-name').value = 'Dimmer'; document.querySelector('#ce-save').click(); await wait(1500); const after = S.lastFrame[a];
        document.querySelector('#blackout-btn').click(); m.releaseAllLive(); m.undo(); S.show.scenes.pop(); S.show.live.buttons.pop(); document.querySelector('#tabs [data-tab="stage"]').click(); return { lit, before, after }; })()`);
      check('Blackout leaves a light with numbered channels on, the briefing says so, and naming its Dimmer in Patch fixes it', dark.lit === 210 && dark.before === 210 && dark.after === 0 && /Blackout and Panic can leave \d+ lights on/.test(brief.t), JSON.stringify(dark));
      const d3 = await js(`(async () => { const m = window.__msp, tick = document.querySelector('#stage-set'); document.querySelector('#stage-canvas-wrap [data-m="3d"]').click();
        const v = m.stageDual.v3, points = () => (v.setGroup ? v.setGroup.children.reduce((n, o) => n + (o.geometry ? o.geometry.attributes.position.count : 0), 0) : 0);
        const wait = async (ok) => { for (let i = 0; i < 100 && !ok(); i++) await new Promise((r) => setTimeout(r, 100)); return points(); };
        const on = await wait(() => points() > 5000); tick.click(); const off = await wait(() => points() < 1000); tick.click();
        document.querySelector('#stage-canvas-wrap [data-m="2d"]').click(); return { failed: v.failed, on, off }; })()`);
      check('the gear and room are in the 3D view, and can be hidden', !d3.failed && d3.on > 5000 && d3.off < 1000, JSON.stringify(d3));
      const panel = () => js(`(() => { const t = document.querySelector('#stage-props').textContent; return { plot: /From StageM/.test(t), width: Number(document.querySelector('#stage-props [data-ss="w"]').value) }; })()`), opened = await panel();
      await js(`(() => { const m = window.__msp; for (let i = 0; i < 5 && m.S.show.stage.set; i++) m.undo(); })()`);
      const undone = await panel();
      check('the Stage tab shows the old stage after undo', opened.plot && !undone.plot && undone.width !== opened.width, JSON.stringify([opened, undone]));
      check('undo takes the plot out again', await js(`(() => { const s = window.__msp.S.show; return s.fixtures.length === 2 && !s.stage.set && s.fixtures[0].stage.x === 0.5; })()`));
      // Lights whose model was typed in StageM: the person checks the model and picks the mode first.
      const typed = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'stagem-church.stageqlights'), 'utf8')), file = path.join(os.tmpdir(), `msp-models-${process.pid}.stageqlights`);
      typed.plot.models = Object.fromEntries(typed.fixtures.map((f) => [f.id, { make: 'Martin MAC Aura' }]));
      fs.writeFileSync(file, JSON.stringify(typed));
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
      const rows = async () => { for (let i = 0; i < 100 && (await js(`!!document.querySelector('.plot-dlg')`)); i++) await sleep(100); await js(`window.__msp.onMenu('open-plot').then(() => 0)`); for (let i = 0; i < 50 && !(await js(`!!document.querySelector('#model-pick')`)); i++) await sleep(100); return js(`document.querySelectorAll('#model-pick [data-row]').length`); };
      const n = await rows();
      await js(`document.querySelector('#model-cancel').click()`); for (let i = 0; i < 100 && (await js(`!!document.querySelector('#model-pick')`)); i++) await sleep(100);
      check('a plot with models asks first, and Cancel leaves the show alone', n > 0 && await js(`!window.__msp.S.show.stage.set && window.__msp.S.show.fixtures.length === 2 && !document.querySelector('#model-pick')`), await js(`JSON.stringify([${n}, !!window.__msp.S.show.stage.set, window.__msp.S.show.fixtures.length, !!document.querySelector('#model-pick')])`));
      await rows();
      await js(`(() => { for (const s of document.querySelectorAll('#model-pick [data-pick="model"]')) { s.dispatchEvent(new Event('focus')); s.value = 'martin/mac-aura'; s.dispatchEvent(new Event('change')); } for (const s of document.querySelectorAll('#model-pick [data-pick="mode"]')) { s.value = '0'; s.dispatchEvent(new Event('change')); } document.querySelector('#model-pick .primary').click(); })()`);
      for (let i = 0; i < 50 && !(await js(`!!document.querySelector('#plot-moves')`)); i++) await sleep(100);
      await js(`document.querySelector('#plot-moves [value="keep"]').click()`);
      for (let i = 0; i < 50 && !(await js(`!!window.__msp.S.show.stage.set`)); i++) await sleep(100);
      const picked = await js(`(() => { const f = window.__msp.S.show.fixtures; return { mine: f[0].profile, lib: f.filter((x) => x.profile === 'library' && x.model.name === 'MAC Aura' && x.channels.length === 14).length, n: f.length }; })()`);
      const modes = await js(`(async () => { for (let i = 0; i < 50 && !document.querySelector('#plot-brief'); i++) await new Promise((r) => setTimeout(r, 100)); const d = document.querySelector('#plot-brief'), t = d.querySelector('.check').textContent; d.querySelector('.primary').click(); return t; })()`);
      check('the briefing asks to double-check a light with several channel modes', /MAC Aura: is it in the 14-channel mode/.test(modes) && /\(25ch\)/.test(modes), modes.slice(0, 300));
      check('the picked model is patched, and the show’s own lights keep theirs', picked.mine === 'custom' && picked.lib === picked.n - 2, JSON.stringify(picked));
      // A longer mode makes new lights overlap: moved only when asked. An address changed in Patch outlives opening the plot again.
      await js(`window.__msp.undo()`);
      const longer = async (pick) => { await rows(); await js(`(() => { for (const s of document.querySelectorAll('#model-pick [data-pick="mode"]')) { s.value = '1'; s.dispatchEvent(new Event('change')); } document.querySelector('#model-pick .primary').click(); })()`); return js(`(async () => { const till = async (q) => { for (let i = 0; i < 80 && !document.querySelector(q); i++) await new Promise((r) => setTimeout(r, 100)); return document.querySelector(q); }; const d = await till('#plot-moves'), n = d.querySelectorAll('tbody tr').length; d.querySelector('[value="${pick}"]').click(); const b = await till('#plot-brief'), t = b.textContent; b.querySelector('.primary').click(); for (let i = 0; i < 100 && document.querySelector('.plot-dlg'); i++) await new Promise((r) => setTimeout(r, 100)); return { n, clash: /share DMX channels/.test(t), told: /moved to free/.test(t), own: window.__msp.S.show.fixtures.slice(0, 2).map((f) => f.address).join() }; })()`); };
      const kept = await longer('keep'); await js(`window.__msp.undo()`);
      const freed = await longer('move');
      check('new lights that overlap move to free addresses only when asked', kept.n > 0 && kept.clash && !kept.told && freed.n === kept.n && !freed.clash && freed.told && kept.own === '401,410' && freed.own === '401,410', JSON.stringify([kept, freed]));
      const again = await js(`(async () => { const m = window.__msp; document.querySelector('#tabs [data-tab="patch"]').click(); await new Promise((r) => setTimeout(r, 300));
        const set = (i, v) => { const e = document.querySelectorAll('#patch-panel [data-pf="address"]')[i]; e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }; for (let i = 0; i < 100 && document.querySelector('.plot-dlg'); i++) await new Promise((r) => setTimeout(r, 100)); set(0, 480); set(5, 500);
        const was = m.S.show.fixtures.map((f) => [f.id, f.universe || 1, f.address, f.channels, f.model && f.model.mode]); m.onMenu('open-plot'); let b; for (let i = 0; i < 80 && !(b = document.querySelector('#plot-brief')); i++) await new Promise((r) => setTimeout(r, 100));
        const t = b.textContent; b.querySelector('.primary').click(); const now = m.S.show.fixtures.map((f) => [f.id, f.universe || 1, f.address, f.channels, f.model && f.model.mode]); return { same: JSON.stringify(was) === JSON.stringify(now), at: [now[0][2], now[5][2]], told: /Addresses differ from the plot/.test(t) }; })()`);
      check('an address changed in Patch stays when the plot is opened again', again.same && again.at.join() === '480,500' && again.told, JSON.stringify(again));
      const look = await js(`(async () => { const m = window.__msp; m.pressLive('b'); await new Promise((r) => setTimeout(r, 2500)); const f = [...m.computeLook()].slice(476, 484); m.releaseAllLive(); return f; })()`);
      check('the light’s look follows it to the new address', look[3] === 200 && look[4] === 255, JSON.stringify(look));
      // Damaged files: a message instead of silence, and the stage goes on drawing. Esc panics while the progress bar shows, but only closes the briefing.
      const damaged = await js(`(() => { const w = [], el = document.querySelector('#toast'); window.__toasts = w; new MutationObserver(() => w.push(el.textContent)).observe(el, { childList: true }); return JSON.stringify(window.__msp.S.show); })()`);
      fs.writeFileSync(file, JSON.stringify(typed).replace('"notHere"', `"deep":${'['.repeat(20000)}${']'.repeat(20000)},"notHere"`));
      await js(`window.__msp.onMenu('open-plot')`); for (let i = 0; i < 50 && !(await js(`window.__toasts.length`)); i++) await sleep(100);
      check('a file nested too deep says so and changes nothing', /damaged/.test(await js(`window.__toasts.join()`)) && damaged === await js(`JSON.stringify(window.__msp.S.show)`), await js(`window.__toasts.join()`));
      delete typed.plot.models; typed.stage.wall = '#12'; typed.stage.floorTone = 'nope'; typed.fixtures[0].profile = 'constructor'; fs.writeFileSync(file, JSON.stringify(typed));
      const esc = await js(`(async () => { const m = window.__msp, key = () => (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true })), till = async (f) => { for (let i = 0; i < 100 && !f(); i++) await new Promise((r) => setTimeout(r, 20)); return f(); };
        if (m.S.blackout) document.querySelector('#blackout-btn').click(); document.querySelector('#tabs [data-tab="stage"]').click(); m.onMenu('open-plot');
        await till(() => document.querySelector('#plot-progress')); key(); const during = m.S.blackout; if (during) document.querySelector('#blackout-btn').click();
        const b = await till(() => document.querySelector('#plot-brief')); await till(() => !document.querySelector('#plot-progress')); key(); const brief = m.S.blackout; b.querySelector('.primary').click(); await till(() => !document.querySelector('.plot-dlg')); key(); const again = m.S.blackout; document.querySelector('#blackout-btn').click();
        let drew = true; try { m.stageDual.draw(m.S.show.fixtures, m.S.lastFrame, m.S.show.stage); } catch (e) { drew = String(e); } const s = m.S.show.stage; return { during, brief, again, drew, wall: s.wall, floor: s.floorTone }; })()`);
      check('Esc panics while a plot opens, and closes a window about it first', esc.during && !esc.brief && esc.again, JSON.stringify(esc));
      check('damaged colours in a plot are left out, and the stage still draws', esc.drew === true && /^#[0-9a-f]{6}$/i.test(esc.wall) && /^#[0-9a-f]{6}$/i.test(esc.floor), JSON.stringify(esc));
      fs.unlinkSync(file);
      dialog.showOpenDialog = realOpen; dialog.showMessageBox = realBox;
      await js(`window.__msp.S.dirty = false`);
    }
    // Patch → "Copy looks from…": a new light joins what an existing one is in; Live lights it; one Undo; save and reopen.
    {
      const setup = await js(`(async () => { const m = window.__msp, wait = (n) => new Promise((r) => setTimeout(r, n)); for (let i = 0; i < 100 && document.querySelector('.plot-dlg'); i++) await wait(50);
        if (m.S.blackout) document.querySelector('#blackout-btn').click();
        const par = (id, address, more) => ({ id, name: id, profile: 'drgb', address, ...more });
        m.loadShowData({ format: 'msp-show', version: 1, cues: [{ id: 'song', type: 'audio', number: '1', name: 'Song', notes: '', file: '', volumeDb: 0, fadeIn: 0, fadeOut: 0, start: 0, end: null, events: [{ id: 'ev', time: 1, fade: 0, sceneId: 'cl1' }], lightAuto: [{ id: 'ln', target: 'fx:Old', param: 'bright', points: [{ t: 0, v: 1 }] }] }],
          fixtures: [par('Old', 1), par('Other', 11), { id: 'New', name: 'New', profile: 'rgbw', address: 21 }],
          scenes: [{ id: 'cl1', name: 'Red', color: '#ff0000', values: { Old: { 0: 128, 1: 255, 2: 0, 3: 0 }, Other: { 0: 9 } } }, { id: 'cl2', name: 'Not Old', color: '#00ff00', values: { Other: { 0: 50 } } }],
          chases: [{ id: 'ch', name: 'Run', color: '#f39c12', steps: [], bpm: 120, beatsPerStep: 1, fade: 0, mode: 'loop', change: 'both', lights: [{ fx: 'Old' }, { fx: 'Other' }], grid: [['#ff0000', null], [null, '#ff0000']], pattern: 'each', colors: ['#ff0000'], hi: 1, lo: 0 }],
          effects: [{ id: 'ef', name: 'Fade', type: 'rainbow', color: '#9b59b6', fixtures: ['Old'], bpm: 120, beats: 4, useTempo: false, colors: ['#ff0000', '#0000ff'], spread: 1, depth: 1, duty: 0.5, dimmerFull: true }], live: { bpm: 120, columns: 6, buttons: [{ id: 'clb', ref: 'cl1', label: 'Red', mode: 'toggle' }] }, settings: {}, stage: {} }, null);
        document.querySelector('#tabs [data-tab="patch"]').click(); await wait(300);
        for (let i = 0; i < 100 && !m.S.show.fixtures.every((f) => f.stage); i++) await wait(50); // new lights get their place on the stage at the next drawn frame
        window.__was = JSON.stringify(m.S.show); window.__undo = m.S.undo.length;
        document.querySelector('#patch-panel tr[data-fx="New"] [data-act="copy-looks"]').click(); await wait(300);
        const d = document.querySelector('#copy-looks'); return { from: d.querySelector('#copy-from').value, says: d.querySelector('#copy-says').textContent, same: JSON.stringify(m.S.show) === window.__was }; })()`);
      await win.webContents.capturePage().then((img) => fs.writeFileSync('/tmp/msp-e2e/copy-looks.png', img.toPNG()));
      check('copy looks: says what the light will join before anything changes', setup.from === 'Old' && setup.same && /New joins 1 look, 1 chase and 1 effect/.test(setup.says) && /1 song has automation for Old alone/.test(setup.says), JSON.stringify(setup));
      // a closed window leaves the page at the next drawn frame, which can take a while on a busy computer
      const cancelled = await js(`(async () => { const m = window.__msp, wait = (n) => new Promise((r) => setTimeout(r, n)); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true })); const calm = !m.S.blackout; document.querySelector('#copy-looks [value=""]').click(); for (let i = 0; i < 100 && document.querySelector('#copy-looks'); i++) await wait(50); return calm && !document.querySelector('#copy-looks') && JSON.stringify(m.S.show) === window.__was && m.S.undo.length === window.__undo; })()`);
      check('copy looks: Esc does not panic, and Cancel changes nothing', cancelled);
      const copied = await js(`(async () => { const m = window.__msp, S = m.S, wait = (n) => new Promise((r) => setTimeout(r, n));
        document.querySelector('#patch-panel tr[data-fx="New"] [data-act="copy-looks"]').click(); document.querySelector('#copy-go').click(); for (let i = 0; i < 100 && document.querySelector('#copy-looks'); i++) await wait(50);
        const now = JSON.stringify(S.show), steps = S.undo.length - window.__undo, x = JSON.parse(now); const mine = { look: x.scenes[0].values.New, lights: x.chases[0].lights.length, col: x.chases[0].grid.map((r) => r[2]), fx: [...x.effects[0].fixtures] };
        delete x.scenes[0].values.New; x.chases[0].lights.pop(); x.chases[0].grid.forEach((r) => r.pop()); x.chases[0].pattern = 'each'; x.effects[0].fixtures.pop();
        m.pressLive('clb'); await wait(2500); const lit = [...m.computeLook()].slice(20, 24); m.releaseAllLive(); await wait(300);
        m.undo(); const undone = JSON.stringify(S.show) === window.__was; m.redo(); const redone = JSON.stringify(S.show) === now;
        return { mine, rest: JSON.stringify(x) === window.__was, steps, lit, undone, redone, now }; })()`);
      const clFile = path.join(tmp, 'Copied.stageq');
      await js(`(async () => { const m = window.__msp; m.S.filePath = ${JSON.stringify(clFile)}; await m.onMenu('save'); })()`);
      for (let i = 0; i < 50 && !fs.existsSync(clFile); i++) await sleep(100);
      await sleep(300);
      copied.back = await js(`(() => { const S = window.__msp.S, now = ${JSON.stringify(copied.now)}; window.__msp.loadShowData(${fs.readFileSync(clFile, 'utf8')}, null); return JSON.stringify(['scenes', 'chases', 'effects', 'cues', 'fixtures'].map((k) => S.show[k])) === JSON.stringify(['scenes', 'chases', 'effects', 'cues', 'fixtures'].map((k) => JSON.parse(now)[k])); })()`);
      delete copied.now;
      check('copy looks: only the new light changes, as one Undo, and it comes back after reopening', copied.rest && copied.steps === 1 && copied.undone && copied.redone && copied.back && JSON.stringify(copied.mine) === JSON.stringify({ look: { 0: 128, 1: 0, 2: 0, 3: 0 }, lights: 3, col: ['#ff0000', null], fx: ['Old', 'New'] }), JSON.stringify(copied));
      check('copy looks: a Live button now lights the new light', copied.lit.join() === '128,0,0,0', JSON.stringify(copied.lit));
      // Another show opened from outside while the window is up closes it; after an Undo, Copy does nothing.
      const clOther = path.join(tmp, 'Other.stageq');
      fs.writeFileSync(clOther, fs.readFileSync(clFile)); // the same light ids, so a stale window could really copy
      await js(`(async () => { const m = window.__msp; m.S.dirty = false; m.mutate(() => { m.S.show.scenes[0].values.New = { 0: 5 }; }); document.querySelector('#tabs [data-tab="patch"]').click(); await new Promise((r) => setTimeout(r, 200)); document.querySelector('#patch-panel tr[data-fx="New"] [data-act="copy-looks"]').click(); })()`);
      const keyed = await js(`(() => { const n = window.__msp.S.undo.length; for (const k of [{ ctrlKey: true }, { metaKey: true }]) document.querySelector('#copy-from').dispatchEvent(new KeyboardEvent('keydown', { key: 'z', code: 'KeyZ', bubbles: true, cancelable: true, ...k })); const held = window.__msp.S.undo.length === n; window.__msp.undo(); return held; })()`);
      const stale = await js(`(async () => { const m = window.__msp, was = JSON.stringify(m.S.show), n = m.S.undo.length, d = document.querySelector('#copy-looks'); document.querySelector('#copy-go').click(); await new Promise((r) => setTimeout(r, 200)); return { open: !!d, undone: m.S.redo.length === 1, same: JSON.stringify(m.S.show) === was && m.S.undo.length === n, gone: !document.querySelector('#copy-looks'), says: document.querySelector('#toast').textContent }; })()`);
      check('copy looks: the Undo keys wait while the window is open, and after an Undo behind it Copy changes nothing and says so', keyed && stale.open && stale.undone && stale.same && stale.gone && /nothing was copied/.test(stale.says), JSON.stringify(stale));
      await js(`(() => { window.__msp.S.dirty = false; document.querySelector('#patch-panel tr[data-fx="New"] [data-act="copy-looks"]').click(); })()`);
      const clUp = await js(`!!document.querySelector('#copy-looks')`);
      app.emit('open-file', { preventDefault() {} }, clOther);
      for (let i = 0; i < 50 && (await js(`window.__msp.S.filePath`)) !== clOther; i++) await sleep(100);
      await sleep(300);
      const swapped = await js(`({ file: window.__msp.S.filePath, gone: !document.querySelector('#copy-looks'), dirty: window.__msp.S.dirty, undo: window.__msp.S.undo.length })`);
      check('copy looks: opening another show closes the window and leaves that show alone', clUp && swapped.file === clOther && swapped.gone && !swapped.dirty && swapped.undo === 0, JSON.stringify(swapped));
      await js(`window.__msp.S.dirty = false`);
    }
    { // Beam layouts: picked on the Stage tab, drawn in 2D and 3D, followed by an effect and a chase.
      const chs = ['Dimmer', ...Array.from({ length: 6 }, (_, i) => [`Red ${i + 1}`, `Green ${i + 1}`, `Blue ${i + 1}`]).flat()];
      const pan = (id, address, x) => ({ id, name: id, profile: 'custom', channels: chs, address, universe: 1, stage: { x, y: 0.3, shape: 'pixel' } });
      const bl = await js(`(async () => {
        const m = window.__msp, S = m.S, q = (s) => document.querySelector(s), wait = (n) => new Promise((r) => setTimeout(r, n));
        const set = (sel, v) => { const e = q(sel); if (e.type === 'checkbox') e.checked = v; else e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); };
        await m.loadShowData({ format: 'msp-show', name: 'Layouts', cues: [], scenes: [], fixtures: ${JSON.stringify([pan('A', 1, 0.3), pan('B', 101, 0.7)])}, chases: [], effects: [] }, null);
        q('#tabs [data-tab="stage"]').click(); await wait(300);
        const c = q('#stage-canvas'), r = c.getBoundingClientRect(), at = { clientX: r.left + 0.3 * r.width, clientY: r.top + 0.3 * r.height, button: 0, bubbles: true };
        c.dispatchEvent(new MouseEvent('mousedown', at)); window.dispatchEvent(new MouseEvent('mouseup', at)); await wait(100);
        set('#stage-props [data-bl="kind"]', 'grid'); set('#stage-props [data-bl="cols"]', '3');
        const A = () => S.show.fixtures[0].layout, B = () => S.show.fixtures[1].layout, one = [A(), B()];
        const numbers = q('#stage-props .bl-face').querySelectorAll('text').length;
        q('#stage-props [data-bl-all]').click(); const both = [A(), B()], gone = !q('#stage-props [data-bl-all]');
        m.undo(); const undone = B(); m.redo();
        q('#stage-canvas-wrap [data-m="3d"]').click(); await wait(1200); q('#stage-canvas-wrap [data-m="2d"]').click();
        q('#tabs [data-tab="scenes"]').click(); q('#looks-mode [data-mode="effects"]').click(); q('#scene-new').click(); await wait(200);
        set('#ef-path', 'down'); m.saveLook(); const path = S.show.effects[0]?.path;
        q('#looks-mode [data-mode="chases"]').click(); q('#scene-new').click(); await wait(200);
        const ch = S.show.chases[0], first = ch.pattern, cols = ch.grid.length; set('#ch-pattern', 'rows'); m.saveLook(); const rows = ch.grid.length, row1 = ch.grid[0].map((v) => (v ? 1 : 0)).join('');
        q('#tabs [data-tab="stage"]').click(); await wait(200); set('#stage-props [data-bl="cols"]', '2'); // the chase over it gets new steps, and says so
        const told = q('#toast').textContent, now = S.show.chases[0].grid.length; m.undo(); const back = S.show.chases[0].grid.length;
        return { one, numbers, both, gone, undone, path, first, cols, rows, row1, told, now, back };
      })()`);
      check('beam layouts: picked for one light, then for all of its kind, with Undo', JSON.stringify([bl.one, bl.both, bl.undone ?? null]) === JSON.stringify([[{ kind: 'grid', cols: 3 }, null], [{ kind: 'grid', cols: 3 }, { kind: 'grid', cols: 3 }], null]) && bl.numbers === 6 && bl.gone, JSON.stringify(bl));
      check('beam layouts: an effect and a chase follow the rows and columns', bl.path === 'down' && bl.first === 'cols' && bl.cols === 3 && bl.rows === 2 && bl.row1 === '111000111000', JSON.stringify(bl));
      check('beam layouts: changing one says a chase got new steps, and Undo puts them back', /^Chase “.+” has new steps to match/.test(bl.told) && bl.now === 3 && bl.back === 2, JSON.stringify(bl));
      await js(`window.__msp.S.dirty = false`);
    }
    check('no renderer errors', logs.length === 0, logs.join(' | '));
  } catch (e) {
    check('exception', false, e.stack || String(e));
  }
  console.log('\n' + results.join('\n'));
  const failed = results.some((r) => r.startsWith('FAIL'));
  win.__forceClose = true;
  app.exit(failed ? 1 : 0);
});
