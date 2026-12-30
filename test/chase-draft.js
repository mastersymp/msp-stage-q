// Changes to a chase or effect wait for Save changes, as they do for a look (look-draft.js). Real app, real clicks.
// Linux: xvfb-run -a node_modules/.bin/electron --no-sandbox test/chase-draft.js   (SHOTS=folder saves pictures)
const { app, BrowserWindow, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'msp-chase-'));
app.setPath('userData', path.join(dir, 'userData'));
app.setPath('documents', dir);
fs.mkdirSync(path.join(dir, 'userData'), { recursive: true });
require('../main.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (name, ok, info = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${ok ? '' : JSON.stringify(info)}`); if (!ok) failed++; };

const file = path.join(dir, 'Chases.stageq');
const chase = (id, name, colour) => ({ id, name, color: colour, steps: [], bpm: 120, beatsPerStep: 1, fade: 0, mode: 'loop', useTempo: false, change: 'both', lights: [{ fx: 'b1' }, { fx: 'b2' }], pattern: 'together', colors: [colour], grid: [[colour, colour]], hi: 1, lo: 0, param: '', dimmerUp: false });
const effect = (id, name, colour) => ({ id, name, color: '#9b59b6', type: 'colorfade', fixtures: [], bpm: 120, beats: 4, useTempo: false, colors: [colour], spread: 1, depth: 1, duty: 0.5, dimmerFull: true });
fs.writeFileSync(file, JSON.stringify({
  format: 'msp-show', version: 1, scenes: [{ id: 'look', name: 'Blue', color: '#0000ff', values: { b1: { 0: 255, 3: 255 } } }],
  fixtures: ['Bar 1', 'Bar 2'].map((name, i) => ({ id: `b${i + 1}`, name, profile: 'custom', address: 1 + i * 10, channels: ['Dimmer', 'Red', 'Green', 'Blue'], stage: { x: 0.3 + i * 0.4, y: 0.5 } })),
  chases: [chase('one', 'Red run', '#ff0000'), chase('two', 'Green run', '#00ff00')],
  cues: [['chase', 'k1'], ['effect', 'k2']].map(([kind, id], i) => ({ id, number: `${i + 1}`, type: 'light', name: `A song's ${kind}`, sceneId: 'look', fade: 0, follow: 'none', length: 600, events: [{ id: `${id}e`, time: 0, length: 600, fadeIn: 0, fadeOut: 0, kind, refId: 'one' }] })),
  effects: [effect('one', 'Red fade', '#ff0000'), effect('two', 'Green fade', '#00ff00')],
  live: { bpm: 120, columns: 6, buttons: [{ id: 'l1', ref: 'chase:one', mode: 'toggle' }, { id: 'l2', ref: 'fx:one', mode: 'toggle' }] },
}));

app.whenReady().then(async () => {
  await sleep(4500);
  const win = BrowserWindow.getAllWindows()[0];
  const errors = [];
  win.webContents.on('console-message', (e) => { if (e.level === 'error') errors.push(e.message); });
  const js = (code) => win.webContents.executeJavaScript(code);
  const shot = async (name) => { if (!process.env.SHOTS) return; await sleep(3000); fs.writeFileSync(path.join(process.env.SHOTS, `${name}.png`), (await win.webContents.capturePage()).toPNG()); };
  const at = (sel) => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`);
  const mouse = (type, p) => win.webContents.sendInputEvent({ type, button: 'left', clickCount: 1, ...p });
  const click = async (sel, wait = 150) => {
    const p = await at(sel); if (!p) throw new Error(`nothing to click: ${sel}`);
    mouse('mouseDown', p); mouse('mouseUp', p); await sleep(wait);
  };
  const key = async (keyCode) => { for (const type of ['keyDown', 'char', 'keyUp']) win.webContents.sendInputEvent({ type, keyCode }); await sleep(150); };
  const answer = (v) => click(`#look-ask button[value="${v}"]`);
  const item = (id) => `#scene-list li[data-id="${id}"]`;
  const tab = (t) => `#tabs button[data-tab="${t}"]`;
  const mode = (m) => `#looks-mode button[data-mode="${m}"]`;
  // a slider or colour box dragged through some values
  const drag = (sel, ...vs) => js(`(() => { const r = document.querySelector(${JSON.stringify(sel)}); for (const v of ${JSON.stringify(vs)}) { r.value = v; r.dispatchEvent(new Event('input', { bubbles: true })); } r.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  const undo = async () => { await js('window.__msp.undo()'); await sleep(100); };
  const type = async (sel, text) => { await click(sel); await js(`document.querySelector(${JSON.stringify(sel)}).select()`); await win.webContents.insertText(text); };

  try {
    await js(`(() => { const m = window.__msp; document.querySelector('#help').classList.add('hidden'); m.prefs.seenHelp = true; })()`);
    for (const k of [
      { kind: 'chases', one: 'chase', sel: 'selectedChaseId', first: 'Red run', name: '#ch-name', bpm: '#ch-bpm', colour: '#ch-brush-colour', slider: '#ch-hi', prop: 'hi', knob: '.knob[data-knob="ch"]', live: 'l1', cue: 0 },
      { kind: 'effects', one: 'effect', sel: 'selectedEffectId', first: 'Red fade', name: '#ef-name', bpm: '#ef-bpm', colour: '[data-ci="0"][type=color]', slider: '#ef-spread', prop: 'spread', knob: '.knob[data-knob="ef"]', live: 'l2', cue: 1 },
    ]) {
      const c = (name, ok, info) => check(`${k.kind}: ${name}`, ok, info);
      const list = `S.show.${k.kind}`;
      const st = () => js(`(() => { const m = window.__msp, S = m.S, q = (x) => document.querySelector(x), it = m.shown('${k.kind}'); m.computeLook(); return {
        items: ${list}.map((x) => x.name + ' ' + x.colors[0]).join(), full: JSON.stringify(${list}), sel: S.${k.sel}, shown: it && JSON.parse(JSON.stringify(it)), pending: m.lookPending(), dirty: S.dirty,
        bar: !!q('#look-bar') && !q('#look-bar').classList.contains('hidden'), barText: q('#look-bar')?.textContent.replace(/\\s+/g, ' '), ask: !!q('#look-ask'), askText: q('#look-ask')?.textContent, marks: [...document.querySelectorAll('#scene-list li.edited')].map((l) => l.dataset.id).join(),
        tab: q('#tabs button.active').dataset.tab, mode: S.looksMode, title: document.title, preview: [...S.previewFrame || []].slice(1, 4).join(), rig: [...S.lastFrame].slice(1, 4).join() }; })()`);
      const second = k.kind === 'chases' ? 'Green run' : 'Green fade';
      const AS_WAS = `${k.first} #ff0000,${second} #00ff00`, SAVED = AS_WAS.replace('#ff0000', '#0000ff');
      const load = async () => { await js(`window.__msp.S.dirty = false; window.__msp.discardLook(); window.__msp.openShowPath(${JSON.stringify(file)}, { ask: false })`); await click(tab('scenes')); await click(mode(k.kind)); };
      const blue = () => drag(k.colour, '#00ffff', '#0000ff');
      await load();
      let s = await st(); const start = s.full;
      c('opens with no bar and nothing marked', !s.bar && !s.marks && s.sel === 'one' && !/edited/.test(s.title), s);

      // Undo of a drag: this used to leave the new value in place.
      await drag(k.slider, 70, 50); s = await st(); const dragged = s.shown[k.prop]; await undo(); s = await st();
      c('one Undo takes back a whole slider drag', dragged === 0.5 && s.shown[k.prop] === 1 && !s.pending && !s.bar, { dragged, s });
      await js('window.__msp.redo()'); s = await st(); c('and Redo puts it back, still unsaved', s.shown[k.prop] === 0.5 && s.pending && s.full === start, s);
      await undo(); await blue(); const p1 = (await st()).shown.colors[0]; await undo(); s = await st();
      c('one Undo takes back a colour drag', p1 === '#0000ff' && s.shown.colors[0] === '#ff0000' && !s.pending, { p1, s });

      // The same for every other slider and colour in the editor.
      const stuck = [];
      for (const [sel, v] of k.kind === 'chases' ? [['#ch-fade', 40], ['#ch-color', '#123456'], ['#ch-brush-colour', '#123456']] : [['#ef-spread', 20], ['#ef-color', '#123456'], ['[data-ci="0"][type=color]', '#123456']]) {
        await load(); await drag(sel, v); const moved = (await st()).pending; await undo(); s = await st();
        if (!moved || s.pending || s.full !== start || JSON.stringify(s.shown) !== JSON.stringify(JSON.parse(start)[0])) stuck.push(sel);
      }
      await load(); await drag(k.slider, 71); for (let i = 0; i < 130; i++) await drag(k.slider, i % 100); const steps = await js('window.__msp.S.undo.length');
      c('and every slider and colour does, with no more than 100 steps kept', !stuck.length && steps <= 100, { stuck, steps });

      // A timeline, then a Live button, is running it while it's changed.
      await load(); await js(`window.__msp.fireCue(window.__msp.S.show.cues[${k.cue}])`); await sleep(200); const before = (await st()).rig;
      await blue(); await sleep(150); s = await st(); const during = s.rig; await click('#look-save'); await sleep(150);
      c('a timeline that is playing it keeps the saved one until Save changes', before === '255,0,0' && during === '255,0,0' && s.preview === '0,0,255' && (await st()).rig === '0,0,255', { before, during, s });
      await js('window.__msp.panic()'); await sleep(200);
      await load(); await js(`window.__msp.pressLive('${k.live}')`); await sleep(200);
      await blue(); await sleep(150); s = await st();
      c('a change waits: Live keeps the saved one, the preview has the change', s.bar && s.marks === 'one' && s.full === start && s.rig === '255,0,0' && s.preview === '0,0,255' && !s.dirty && /edited/.test(s.title) && s.barText.includes(`Save as new ${k.one}`), s);
      await shot(`${k.kind}-bar`);
      await click('#scene-live'); await sleep(100); s = await st(); c('Send to rig sends the change', s.rig === '0,0,255', s);
      await click('#scene-live');
      await click('#look-save'); await sleep(150); s = await st();
      c('Save changes: Live has it at once', s.items === SAVED && s.rig === '0,0,255' && !s.pending && !s.bar && s.dirty, s);
      await undo(); s = await st(); c('Undo of the save goes back to the unsaved changes', s.items === AS_WAS && s.pending && s.shown.colors[0] === '#0000ff', s);
      await js('window.__msp.releaseAllLive()');

      await load(); await blue(); await click(item('two')); s = await st();
      c('going to another one asks first', s.ask && s.sel === 'one' && s.askText.includes(`Save as new ${k.one}`), s);
      await shot(`${k.kind}-ask`);
      await key('Space'); s = await st(); c('Space (GO) keeps editing', !s.ask && s.pending && s.sel === 'one' && s.full === start, s);
      await click(item('two')); await answer('discard'); s = await st();
      c('Discard goes on, and nothing changed', s.sel === 'two' && !s.pending && s.full === start && !s.dirty, s);
      await undo(); s = await st(); c('Undo brings the discarded change back', s.sel === 'one' && s.pending && s.shown.colors[0] === '#0000ff' && s.full === start, s);

      // Typing: the click that ends it counts.
      await load(); await blue(); await type(k.name, 'Blue one'); await click('#look-new'); s = await st();
      c('Save as new, right after typing a name, leaves the first alone', s.items === `${k.first} #ff0000,Blue one #0000ff,${second} #00ff00` && JSON.parse(s.full)[1].id === s.sel && s.sel !== 'one' && !s.pending, s);
      await load(); await type(k.bpm, '90'); await key('Tab'); await type(k.bpm, '95'); await click('#look-save'); s = await st();
      c('a number being typed when Save changes is clicked is saved too', JSON.parse(s.full)[0].bpm === 95 && !s.pending, s);

      // The speed knob, by mouse.
      await load(); const p = await at(`${k.knob} svg`);
      mouse('mouseDown', p); for (const d of [10, 30, 60]) mouse('mouseMove', { x: p.x, y: p.y - d }); mouse('mouseUp', { x: p.x, y: p.y - 60 }); await sleep(150); s = await st();
      c('the speed knob waits too', s.shown.speed === 2 && s.pending && s.bar && s.full === start, s);
      await undo(); s = await st(); c('and one Undo puts it back', (s.shown.speed ?? 1) === 1 && !s.pending, s);

      if (k.kind === 'chases') {
        await load(); await click('.chg-c[data-r="1"][data-s="0"]'); s = await st();
        c('painting a step waits', s.shown.grid[0][1] === null && s.shown.pattern === 'custom' && s.pending && s.full === start, s);
        await click('[data-act="step-add"]'); await click('[data-chstep="1"]'); s = await st();
        c('adding a step waits', s.shown.grid.length === 2 && s.full === start, s);
        await undo(); await undo(); s = await st(); c('two Undos take both back', !s.pending && s.shown.grid[0][1] === '#ff0000', s);
        await click('[data-chfx="b2"]'); await click('[data-change="looks"]'); await click('#ch-add'); s = await st();
        c('lights, kind and whole-look steps wait', s.shown.steps.join() === 'look' && s.shown.lights.length === 1 && s.full === start, s);
      } else {
        await load(); await click('[data-efx="b2"]'); await click('#ef-add-color'); await js(`(() => { const t = document.querySelector('#ef-type'); t.value = 'rainbow'; t.dispatchEvent(new Event('change', { bubbles: true })); })()`); s = await st();
        c('lights, colours and type wait', s.shown.fixtures.join() === 'b2' && s.shown.colors.length === 2 && s.shown.type === 'rainbow' && s.full === start, s);
      }

      // Everything else that leaves it.
      const asks = {}, other = k.kind === 'chases' ? 'effects' : 'chases';
      for (const [name, sel] of [['patch', tab('patch')], ['live', tab('live')], ['scenes', mode('scenes')], ['other', mode(other)], ['new', '#scene-new'], ['dup', '#scene-dup'], ['perform', '#mode-perform']]) {
        await load(); await blue(); await click(sel); const a = await st(); await answer('save'); await sleep(150); const b = await st();
        asks[name] = { ok: a.ask && a.full === start && a.tab === 'scenes' && a.mode === k.kind && b.items.startsWith(`${k.first} #0000ff`), tab: b.tab, mode: b.mode, n: JSON.parse(b.full).length };
        if (name === 'perform') { asks.performing = await js('window.__msp.S.performing'); await js('window.__msp.setPerform(false)'); }
      }
      c('other pages, Scenes, the other list, + New, Duplicate and Perform ask first, then go on', ['patch', 'live', 'scenes', 'other', 'new', 'dup', 'perform'].every((n) => asks[n].ok)
        && asks.patch.tab === 'patch' && asks.live.tab === 'live' && asks.scenes.mode === 'scenes' && asks.other.mode === other && asks.new.n === 3 && asks.dup.n === 3 && asks.performing, asks);
      await load(); await blue(); await click('#scene-new'); await answer('new'); s = await st();
      c('+ New answered with Save as new makes one, not two', s.items === `${k.first} #ff0000,${k.first} copy #0000ff,${second} #00ff00`, s);
      await load(); await blue(); await js(`(() => { const p = document.querySelector('#looks-preset'); p.value = [...p.options].find((o) => o.value).value; p.dispatchEvent(new Event('change', { bubbles: true })); })()`); await sleep(150);
      const pa = (await st()).ask; await answer('discard'); s = await st();
      c('a preset asks, then is added', pa && JSON.parse(s.full).length === 3 && s.items.startsWith(AS_WAS), s);
      await load(); await blue(); await js(`window.confirm = () => true; document.querySelector('#scene-del').click()`); const deleted = (await st()).items; await undo(); s = await st();
      c('Delete, then Undo, brings back both it and its unsaved changes', deleted === `${second} #00ff00` && s.full === start && s.pending && s.shown.colors[0] === '#0000ff', { deleted, s });
      await load(); await blue(); await click('#look-save'); await click(tab('patch')); await undo(); s = await st();
      c('undoing a save from another page goes back to it', s.tab === 'scenes' && s.mode === k.kind && s.pending && s.bar && s.items === AS_WAS, s);
      await load(); await blue(); await click('#look-save'); await click(mode('scenes')); await undo(); s = await st();
      c('and from Scenes', s.mode === k.kind && s.pending && s.bar, s);

      // Saving the show, opening another, the sandbox, a backup and a crash.
      const disk = () => JSON.parse(fs.readFileSync(file, 'utf8')), was = fs.readFileSync(file, 'utf8');
      const onDisk = () => disk()[k.kind].map((x) => `${x.name} ${x.colors[0]}`).join();
      await load(); await blue();
      js(`window.__msp.onMenu('save')`); await sleep(300); await answer(''); const kept = onDisk();
      js(`window.__msp.onMenu('save')`); await sleep(300); await answer('new'); await sleep(500);
      c('Save asks; Keep editing writes nothing', kept === AS_WAS && onDisk() === `${k.first} #ff0000,${k.first} copy #0000ff,${second} #00ff00` && !('draft' in disk()), { kept, now: onDisk() });
      fs.writeFileSync(file, was);
      await load(); await blue(); js(`window.__msp.onMenu('new')`); await sleep(300); s = await st(); await answer('');
      const still = await st(); c('starting a new show asks', s.ask && still.pending && still.full === start, s);
      await load(); await js('window.__msp.enterSandbox()'); await blue(); await click('#look-save'); const inBox = (await st()).items; await drag(k.slider, 30);
      await js('window.__msp.leaveSandbox(false)'); await sleep(100); s = await st();
      c('Throw away in the sandbox takes saved and unsaved changes with it', inBox === SAVED && s.full === start && !s.pending && !s.dirty, { inBox, s });
      await load(); await blue(); await js(`window.__msp.backupNow('test')`); await sleep(300);
      const found = fs.readdirSync(dir, { recursive: true }).filter((f) => /backup/i.test(f) && /\.stageq$/.test(f)).map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))[k.kind]);
      c('a backup holds it as it was and the unsaved changes beside it', found.some((x) => x[0].colors[0] === '#ff0000' && /unsaved changes/.test(x[1].name) && x[1].colors[0] === '#0000ff'), found.length);
      await sleep(700); win.webContents.reload(); await sleep(5000); s = await st();
      c('after a crash the changes come back unsaved', s.pending && s.mode === k.kind && s.tab === 'scenes' && s.bar && s.full === start && s.shown.colors[0] === '#0000ff' && !s.dirty, s);
    }
    let quit = false; dialog.showMessageBox = async () => ({ response: 1 }); // Don't Save
    win.on('closed', () => { quit = true; });
    win.close(); await sleep(400); const ask = await js(`!!document.querySelector('#look-ask')`); await answer('');
    check('closing StageQ asks; Keep editing stays open', ask && !quit && !win.isDestroyed(), { ask, quit });
    await js('window.__msp.discardLook()');
    const left = await js(`JSON.parse(localStorage.getItem('msp-autosave'))`);
    check('discarded changes are not offered back at the next start', !left.draft && !left.dirty, Object.keys(left));
    check('no errors', !errors.length, errors);
  } catch (e) { check('ran to the end', false, e.stack); }
  app.exit(failed ? 1 : 0);
});
