// Changes to a look wait for Save changes: the look, and everything that uses it, stays as it was. Real app, real clicks.
// Linux: xvfb-run -a node_modules/.bin/electron --no-sandbox test/look-draft.js   (SHOTS=folder saves pictures)
const { app, BrowserWindow, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'msp-look-'));
app.setPath('userData', path.join(dir, 'userData'));
app.setPath('documents', dir);
fs.mkdirSync(path.join(dir, 'userData'), { recursive: true });
require('../main.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (name, ok, info = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${ok ? '' : JSON.stringify(info)}`); if (!ok) failed++; };

const file = path.join(dir, 'Looks.stageq');
const bar = (r, g) => ({ 0: 255, 1: r, 2: g, 3: 0 });
fs.writeFileSync(file, JSON.stringify({
  format: 'msp-show', version: 1, chases: [], effects: [], cues: [{ id: 'c1', number: '1', type: 'light', name: 'Red', sceneId: 'red', fade: 0, follow: 'none' }],
  fixtures: ['Bar 1', 'Bar 2'].map((name, i) => ({ id: `b${i + 1}`, name, profile: 'custom', address: 1 + i * 10, channels: ['Dimmer', 'Red', 'Green', 'Blue'] })),
  scenes: [{ id: 'red', name: 'Check: red', color: '#ff0000', values: { b1: bar(255, 0), b2: bar(255, 0) } }, { id: 'green', name: 'Check: green', color: '#00ff00', values: { b1: bar(0, 255), b2: bar(0, 255) } }],
}));

app.whenReady().then(async () => {
  await sleep(4500);
  const win = BrowserWindow.getAllWindows()[0];
  const errors = [];
  win.webContents.on('console-message', (e) => { if (e.level === 'error') errors.push(e.message); });
  const js = (code) => win.webContents.executeJavaScript(code);
  const shot = async (name) => { if (process.env.SHOTS) fs.writeFileSync(path.join(process.env.SHOTS, `${name}.png`), (await win.webContents.capturePage()).toPNG()); };
  // a real mouse click in the middle of something
  const click = async (sel, wait = 150) => {
    const p = await js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`);
    if (!p) throw new Error(`nothing to click: ${sel}`);
    for (const type of ['mouseDown', 'mouseUp']) win.webContents.sendInputEvent({ type, button: 'left', clickCount: 1, ...p });
    await sleep(wait);
  };
  const key = async (keyCode) => { for (const type of ['keyDown', 'char', 'keyUp']) win.webContents.sendInputEvent({ type, keyCode }); await sleep(150); };
  const answer = (v) => click(`#look-ask button[value="${v}"]`);
  const look = (id) => `#scene-list li[data-id="${id}"]`;
  const tab = (t) => `#tabs button[data-tab="${t}"]`;
  const red = (n) => js(`(() => { const r = document.querySelector('.fx-card[data-fx="b1"] input[type=range][data-ch="1"]'); r.value = ${n}; r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  const st = () => js(`(() => { const m = window.__msp, S = m.S, q = (x) => document.querySelector(x); return {
    looks: S.show.scenes.map((s) => s.name + ' ' + s.values.b1?.[1]).join(), sel: S.selectedSceneId, shown: m.shownLook()?.values.b1?.[1], pending: m.lookPending(), dirty: S.dirty,
    bar: !!q('#look-bar') && !q('#look-bar').classList.contains('hidden'), ask: !!q('#look-ask'), marks: [...document.querySelectorAll('#scene-list li.edited')].map((l) => l.dataset.id).join(),
    fader: q('.fx-card[data-fx="b1"] input[data-ch="1"]')?.value, tab: q('#tabs button.active').dataset.tab, mode: S.looksMode, title: document.title, preview: S.previewFrame?.[1], rig: S.lastFrame[1] }; })()`);
  const AS_WAS = 'Check: red 255,Check: green 0';
  try {
    await js(`(() => { const m = window.__msp; document.querySelector('#help').classList.add('hidden'); m.prefs.seenHelp = true; })()`);
    const load = async () => { await js(`window.__msp.S.dirty = false; window.__msp.discardLook(); window.__msp.openShowPath(${JSON.stringify(file)}, { ask: false })`); await click(tab('scenes')); };
    await load();
    let s = await st();
    check('a look opens with no bar and nothing marked', !s.bar && !s.marks && s.sel === 'red' && !/edited/.test(s.title), s);

    // MSP's recording: red to 0 in "Check: red", over to "Check: green", and back.
    await js(`window.__msp.fireCue(window.__msp.S.show.cues[0])`); await sleep(150);
    await red(0); await sleep(150); s = await st();
    check('a change waits: the bar shows, the look and the cue on stage stay red, the preview has the change', s.bar && s.marks === 'red' && s.looks === AS_WAS && s.rig === 255 && s.preview === 0 && s.fader === '0' && /edited/.test(s.title) && !s.dirty, s);
    await shot('bar');
    await click('#scene-live'); s = await st();
    check('Send to rig sends the change', s.rig === 0, s);
    await click('#scene-live');
    await click(look('green')); s = await st();
    check('going to another look asks first', s.ask && s.sel === 'red' && s.looks === AS_WAS, s);
    await shot('ask');
    await key('Space'); s = await st();
    check('Space (GO) on the question saves nothing and keeps editing', !s.ask && s.sel === 'red' && s.pending && s.shown === 0 && s.looks === AS_WAS, s);
    await click(look('green')); await key('Escape'); s = await st();
    check('Escape keeps editing', !s.ask && s.pending && s.sel === 'red', s);
    await click(look('green')); await answer('discard'); s = await st();
    check('Discard goes on to the other look', s.sel === 'green' && !s.pending && s.looks === AS_WAS && !s.dirty, s);
    await click(look('red')); s = await st();
    check('and the first one is as it was', s.fader === '255' && !s.bar, s);
    await js('window.__msp.undo()'); await sleep(100); s = await st();
    check('Undo brings the discarded change back', s.pending && s.sel === 'red' && s.fader === '0' && s.looks === AS_WAS, s);
    await js('window.__msp.undo()'); await sleep(100); s = await st();
    check('and another Undo takes the change itself back', !s.pending && !s.bar && s.fader === '255', s);

    // Save as new look, typing its name first: the click that ends the typing must count.
    await load(); await red(0);
    await click('#scene-name'); await js(`document.querySelector('#scene-name').select()`); await win.webContents.insertText('Dark bar');
    await click('#look-new'); s = await st();
    check('Save as new look, right after typing a name: the first look keeps its name and colours', s.looks === 'Check: red 255,Dark bar 0,Check: green 0' && s.sel !== 'red' && !s.pending && !s.bar && s.dirty, s);
    await js('window.__msp.undo()'); await sleep(100); s = await st();
    check('Undo of that goes back to the unsaved changes', s.looks === AS_WAS && s.pending && s.sel === 'red' && s.shown === 0, s);
    await click('#look-save'); s = await st();
    check('Save changes updates the look', s.looks === 'Dark bar 0,Check: green 0' && !s.pending && s.dirty, s);
    await click(tab('patch')); await js('window.__msp.undo()'); await sleep(200); s = await st();
    check('undoing a save from another page goes to the look', s.tab === 'scenes' && s.pending && s.bar && s.looks === AS_WAS, s);
    await js('window.__msp.redo()'); await sleep(100); s = await st();
    check('Redo saves it again', !s.pending && s.looks === 'Dark bar 0,Check: green 0', s);
    await load();
    await click('.fx-card[data-fx="b1"] .fval[data-ch="1"]'); await js(`document.activeElement.select()`); await win.webContents.insertText('77');
    const early = (await st()).bar; await red(76);
    await click('.fx-card[data-fx="b1"] .fval[data-ch="1"]'); await js(`document.activeElement.select()`); await win.webContents.insertText('78');
    await click('#look-save'); s = await st();
    check('a value being typed when Save changes is clicked is saved too', !early && s.looks === 'Check: red 78,Check: green 0' && !s.pending, s);

    // Everything else that leaves the look.
    const asks = {};
    for (const [name, sel] of [['patch', tab('patch')], ['live', tab('live')], ['chases', '#looks-mode button[data-mode="chases"]'], ['new', '#scene-new'], ['dup', '#scene-dup'], ['perform', '#mode-perform']]) {
      await load(); await red(0); await click(sel); const a = await st(); await answer('save'); await sleep(150); const b = await st();
      asks[name] = [a.ask && a.looks === AS_WAS && a.tab === 'scenes', b.looks, b.tab, b.mode];
      if (name === 'perform') { asks.performing = await js('window.__msp.S.performing'); await js('window.__msp.setPerform(false)'); }
      if (name === 'chases') await click('#looks-mode button[data-mode="scenes"]');
    }
    check('other pages, Chases, + New, Duplicate and Perform ask first, then go on', ['patch', 'live', 'chases', 'new', 'dup', 'perform'].every((k) => asks[k][0] && /^Check: red 0/.test(asks[k][1]))
      && asks.patch[2] === 'patch' && asks.live[2] === 'live' && asks.chases[3] === 'chases' && asks.new[1].split(',').length === 3 && asks.dup[1].split(',').length === 3 && asks.performing, asks);
    await load(); await red(0); await click('#scene-new'); await answer('new'); s = await st();
    check('+ New answered with Save as new look makes one look, not two', s.looks === 'Check: red 255,Check: red copy 0,Check: green 0', s);
    await load(); await red(0); await js(`window.confirm = () => true; document.querySelector('#scene-del').click()`); s = await st(); const deleted = s.looks;
    await js('window.__msp.undo()'); await sleep(100); s = await st();
    check('Delete, then Undo, brings back the look and its unsaved changes', deleted === 'Check: green 0' && s.looks === AS_WAS && s.pending && s.shown === 0, { deleted, s });

    // Saving the show, backups, the sandbox, a crash and closing.
    const onDisk = () => JSON.parse(fs.readFileSync(file, 'utf8')).scenes.map((x) => `${x.name} ${x.values.b1[1]}`).join();
    await load(); await red(0);
    js(`window.__msp.onMenu('save')`); await sleep(300); await answer(''); const kept = onDisk();
    js(`window.__msp.onMenu('save')`); await sleep(300); await answer('new'); await sleep(500);
    check('Save asks; Keep editing writes nothing', kept === AS_WAS && onDisk() === 'Check: red 255,Check: red copy 0,Check: green 0', { kept, now: onDisk() });
    fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), scenes: JSON.parse(fs.readFileSync(file, 'utf8')).scenes.filter((x) => !/copy/.test(x.name)) }));
    await load(); await js('window.__msp.enterSandbox()'); await red(0); await click('#look-save'); const inBox = (await st()).looks; await red(9);
    await js('window.__msp.leaveSandbox(false)'); await sleep(100); s = await st();
    check('Throw away in the sandbox takes saved and unsaved look changes with it', inBox === 'Check: red 0,Check: green 0' && s.looks === AS_WAS && !s.pending && !s.dirty, { inBox, s });

    await load(); await red(3); await js(`window.__msp.backupNow('test')`); await sleep(300);
    const found = fs.readdirSync(dir, { recursive: true }).filter((f) => /backup/i.test(f) && /\.stageq$/.test(f)).map((f) => fs.readFileSync(path.join(dir, f), 'utf8'));
    check('a backup holds the look as it was and the unsaved changes beside it', found.some((t) => { const x = JSON.parse(t).scenes; return x[0].values.b1[1] === 255 && /unsaved changes/.test(x[1].name) && x[1].values.b1[1] === 3; }), found.length);
    await sleep(700); win.webContents.reload(); await sleep(5000); s = await st();
    check('after a crash the changes come back unsaved, and the look is as it was', s.pending && s.shown === 3 && s.looks === AS_WAS && s.tab === 'scenes' && s.bar && !s.dirty, s);

    let quit = false; dialog.showMessageBox = async () => ({ response: 1 }); // Don't Save
    win.on('closed', () => { quit = true; });
    win.close(); await sleep(400); s = await st(); await answer('');
    check('closing StageQ asks; Keep editing stays open', s.ask && !quit && !win.isDestroyed(), s);
    await js('window.__msp.discardLook()');
    const left = await js(`JSON.parse(localStorage.getItem('msp-autosave'))`);
    check('discarded changes are not offered back at the next start', !left.lookDraft && !left.dirty, Object.keys(left));
    check('no errors', !errors.length, errors);
  } catch (e) { check('ran to the end', false, e.stack); }
  app.exit(failed ? 1 : 0);
});
