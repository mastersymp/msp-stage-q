// Light groups: make one, pick its lights with a click, change it, delete it. Real app, real clicks.
// Linux: xvfb-run -a node_modules/.bin/electron --no-sandbox test/light-groups.js   (SHOTS=folder saves pictures)
const { app, BrowserWindow, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'msp-groups-'));
app.setPath('userData', path.join(dir, 'userData'));
app.setPath('documents', dir);
fs.mkdirSync(path.join(dir, 'userData'), { recursive: true });
app.commandLine.appendSwitch('enable-unsafe-swiftshader'); // the 3D view, on a computer with no graphics chip
require('../main.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (name, ok, info = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${ok ? '' : JSON.stringify(info)}`); if (!ok) failed++; };

const file = path.join(dir, 'Groups.stageq');
const names = ['Front wash 1', 'Front wash 2', 'Back 1', 'Dimmer only'];
fs.writeFileSync(file, JSON.stringify({
  format: 'msp-show', version: 1, cues: [],
  fixtures: names.map((name, i) => ({ id: `f${i + 1}`, name, profile: 'custom', address: 1 + i * 10, channels: i === 3 ? ['Dimmer'] : ['Dimmer', 'Red', 'Green', 'Blue'] })),
  scenes: [{ id: 'red', name: 'Red', color: '#ff0000', values: Object.fromEntries([1, 2, 3].map((n) => [`f${n}`, { 0: 255, 1: 255, 2: 0, 3: 0 }])) }],
  chases: [{ id: 'ch', name: 'Chase', color: '#ffffff', change: 'colour', pattern: 'chase', bpm: 120, beatsPerStep: 1, mode: 'loop', colors: ['#ff0000'], lights: [{ fx: 'f3' }], grid: [['#ff0000']], steps: [] }],
  effects: [{ id: 'ef', name: 'Pulse', type: 'pulse', color: '#ffffff', bpm: 120, beats: 1, fixtures: ['f3'] }],
  live: { bpm: 120, columns: 6, touchExclusive: false, buttons: [{ id: 'b1', ref: 'red', mode: 'toggle', fade: 0, w: 1, h: 1, col: 0, row: 0, label: '', color: '', key: '', group: '' }] },
}));

app.whenReady().then(async () => {
  await sleep(4500);
  const win = BrowserWindow.getAllWindows()[0];

  const errors = [];
  win.webContents.on('console-message', (e) => { if (e.level === 'error' && !/WebGL|GPU/.test(e.message)) errors.push(e.message); });
  const js = (code) => win.webContents.executeJavaScript(code);
  const shot = async (name) => { if (process.env.SHOTS) fs.writeFileSync(path.join(process.env.SHOTS, `${name}.png`), (await win.webContents.capturePage()).toPNG()); };
  // a real mouse click in the middle of something
  const click = async (sel, modifiers = [], wait = 200) => {
    const p = await js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`);
    if (!p) throw new Error(`nothing to click: ${sel}`);
    for (const type of ['mouseDown', 'mouseUp']) win.webContents.sendInputEvent({ type, button: 'left', clickCount: 1, modifiers, ...p });
    await sleep(wait);
  };
  const key = async (keyCode) => { for (const type of ['keyDown', 'char', 'keyUp']) win.webContents.sendInputEvent({ type, keyCode }); await sleep(150); };
  const tab = (t) => click(`#tabs button[data-tab="${t}"]`);
  const type = (text) => win.webContents.insertText(text).then(() => sleep(100));
  const chip = (id, where = '#scene-editor') => `${where} [data-lgroup="${id}"]`;
  const menu = async (id, label) => { await click(`[data-lgmenu="${id}"]`); await js(`[...document.querySelectorAll('#ctxmenu button')].find((b) => b.textContent.includes(${JSON.stringify(label)})).setAttribute('data-hit', '')`); await click('#ctxmenu [data-hit]'); };
  const st = () => js(`(() => { const S = window.__msp.S, q = (x) => [...document.querySelectorAll(x)]; return {
    groups: (S.show.lightGroups || []).map((g) => g.name + ':' + g.lights.join('')).join(), has: 'lightGroups' in S.show, ids: (S.show.lightGroups || []).map((g) => g.id),
    ticked: [...S.selectedFixtures].sort().join(''), cards: q('#fixture-cards .fx-card').map((c) => c.dataset.fx).join(''), on: q('#scene-editor .lgroup.on').length,
    live: [...(S.liveSel || [])].sort().join(''), ef: S.draft?.item.fixtures?.join(''), ch: S.draft?.item.lights?.map((l) => l.fx).join(''), says: document.querySelector('#group-name .says')?.textContent, toast: document.querySelector('#toast').textContent,
    look: [1, 2, 3].map((n) => window.__msp.shownLook()?.values['f' + n]?.[0]).join() }; })()`);
  const open = (f = file) => js(`window.__msp.discardLook(); window.__msp.S.dirty = false; window.__msp.openShowPath(${JSON.stringify(f)}, { ask: false })`);
  try {
    await js(`(() => { document.querySelector('#help').classList.add('hidden'); window.__msp.prefs.seenHelp = true; })()`);
    await open(); await tab('scenes');
    let s = await st();
    check('a show without groups opens as before, with a button to make one', !s.has && s.on === 0 && s.cards === 'f1f2f3f4', s);
    await click('[data-lgnew]'); s = await st();
    check('with nothing ticked it says to tick lights first', /Tick the lights/.test(s.toast) && !await js(`!!document.querySelector('#group-name')`), s);

    await click('.fx-card[data-fx="f1"] .fx-sel'); await click('.fx-card[data-fx="f2"] .fx-sel'); await click('[data-lgnew]');
    const start = await js(`document.querySelector('#group-name input').value`);
    await key('Enter'); s = await st();
    check('two ticked lights become a group, with a name taken from theirs', start === 'Front wash' && s.groups === 'Front wash:f1f2' && s.on === 1, { start, s });
    const front = s.ids[0];

    // "fx-all" ticks the rest; the group's click goes back to its own two
    await click('#fx-all'); await click('#fx-all'); if ((await st()).ticked) await click('#fx-all');
    await click('.fx-card[data-fx="f3"] .fx-sel'); await click('.fx-card[data-fx="f4"] .fx-sel'); await click('[data-lgnew]');
    await type('front WASH'); await key('Enter'); s = await st();
    check('a second group with the same name is refused', /already a group/.test(s.says) && s.ids.length === 1, s);
    await js(`document.querySelector('#group-name input').select()`); await type('Back <b>&'); await key('Enter'); s = await st();
    check('any name is shown as typed', s.groups === 'Front wash:f1f2,Back <b>&:f3f4' && await js(`document.querySelectorAll('.lgroup')[1].textContent`) === 'Back <b>& 2', s);
    const back = s.ids[1];

    await click(chip(front)); s = await st();
    check('one click ticks the group and shows only its lights', s.ticked === 'f1f2' && s.cards === 'f1f2' && s.on === 1, s);
    await click('#sel-off'); s = await st();
    check('changing one thing changes all of them, and nothing else', s.look === '0,0,255', s);
    await click('#look-discard');
    await click(chip(back), ['shift']); s = await st();
    check('Shift-click adds a group', s.ticked === 'f1f2f3f4' && s.on === 2, s);
    await click(chip(back)); s = await st(); const only = s.ticked; await click(chip(back)); s = await st();
    check('a click goes to just that group, and another lets go', only === 'f3f4' && s.ticked === '' && s.cards === 'f1f2f3f4', { only, s });

    await tab('live'); const L = '#live-fx-bar';
    await click(chip(front, L)); s = await st(); const l1 = s.live;
    await click('#live-grid [data-lb="b1"]', [], 400); const rig = await js(`[1, 11, 21].map((a) => window.__msp.S.lastFrame[a]).join()`);
    await click(chip(back, L)); s = await st(); const l2 = s.live; await click(chip(front, L), ['shift']); s = await st();
    check('on Live a group picks its lights, and a button works on just those', l1 === 'f1f2' && rig === '255,255,0' && l2 === 'f3f4' && s.live === 'f1f2f3f4', { l1, rig, l2, s });

    await tab('scenes'); await click('#looks-mode [data-mode="effects"]'); await click(chip(front)); s = await st(); const ef = s.ef;
    await click(chip(front), ['shift']); check('an effect runs on the group', ef === 'f1f2' && (await st()).ef === '', { ef }); await click('#look-discard');
    await click('#looks-mode [data-mode="chases"]'); await click(chip(back)); const no = await st(); await click(chip(front), ['shift']); s = await st(); const more = s.ch;
    await click(chip(front)); s = await st();
    check('a chase takes the lights of the group that can do it', no.ch !== 'f3f4' && more.length === 6 && s.ch === 'f1f2', { no, more, s }); await click('#look-discard');

    await click('#looks-mode [data-mode="scenes"]'); await click(chip(front)); await click('#fx-show-all'); await click('.fx-card[data-fx="f3"] .fx-sel');
    await menu(front, 'Change it to'); s = await st(); const three = s.groups;
    await js('window.__msp.undo()'); s = await st();
    check("a group's lights can be changed, and Undo puts them back", /Front wash:f1f2f3,/.test(three) && /Front wash:f1f2,/.test(s.groups), { three, s });
    await menu(front, 'Rename'); await type('Keys'); await key('Enter'); s = await st();
    check('a group can be renamed', /^Keys:f1f2,/.test(s.groups), s);

    // the Stage tab: Shift-click lights on the stage itself, in 2D and in 3D
    const spot = (id, d3) => js(`(() => { const v = window.__msp.stageDual.${d3 ? 'v3' : 'v2'}, c = v.canvas.getBoundingClientRect(), f = window.__msp.S.show.fixtures.find((x) => x.id === '${id}');
      for (let y = 4; y < c.height; y += 4) for (let x = 4; x < c.width; x += 4) { const e = { clientX: c.left + x, clientY: c.top + y, offsetX: x, offsetY: y }; const h = ${d3 ? 'v.pick(e)?.fx' : 'v.hit(v.pos(e))'}; if (h === f) return { x: Math.round(c.left + x) + 1, y: Math.round(c.top + y) + 1 }; } return null; })()`);
    const at = async (id, d3, mods) => { const p = await spot(id, d3);
      if (!p) throw new Error(`no light ${id} on the stage`); for (const type of ['mouseDown', 'mouseUp']) win.webContents.sendInputEvent({ type, button: 'left', clickCount: 1, modifiers: mods, ...p }); await sleep(250); };
    const onStage = () => js(`[...window.__msp.stageDual.v2.selected].sort().join('')`);
    await tab('stage');
    for (const d3 of [false, true]) {
      if (d3) { await click('#stage-canvas-wrap .view-toggle [data-m="3d"]'); await sleep(1500); }
      await at('f1', d3, []); await at('f4', d3, ['shift']); const two = await onStage();
      await click('#stage-props [data-lgnew]'); await type(d3 ? 'Three D' : 'Two D'); await key('Enter'); s = await st();
      check(`lights Shift-clicked on the ${d3 ? '3D' : '2D'} stage become a group`, two === 'f1f4' && s.groups.endsWith(d3 ? ',Three D:f1f4' : ',Two D:f1f4'), { two, s });
      await at('f4', d3, ['shift']); const less = await onStage(); await click(chip(back, '#stage-props')); const g = await onStage();
      check(`Shift-click takes a light out again, and a group picks its lights on the ${d3 ? '3D' : '2D'} stage`, less === 'f1' && g === 'f3f4', { less, g });
      if (d3) { // dragging one picked light moves them all; a click on nothing lets go
        const xs = () => js(`window.__msp.S.show.fixtures.map((f) => [f.stage.x, f.stage.z ?? -1])`), was = await xs(), p = await spot('f3', true);
        const send = (type, dx) => win.webContents.sendInputEvent({ type, button: 'left', clickCount: 1, modifiers: type === 'mouseMove' ? ['leftButtonDown'] : [], x: p.x + dx, y: p.y });
        send('mouseDown', 0); for (const dx of [10, 25, 40]) { await sleep(60); send('mouseMove', dx); } await sleep(60); send('mouseUp', 40); await sleep(250);
        const now = await xs(), by = now.map((v, i) => Math.round((v[0] - was[i][0]) * 1000)), kept = await onStage();
        await js('window.__msp.undo()'); const back0 = JSON.stringify(await xs()) === JSON.stringify(was);
        check('in 3D, dragging one picked light moves all of them the same way, in one Undo step', by[2] > 5 && by[2] === by[3] && !by[0] && !by[1] && kept === 'f3f4' && back0, { by, kept, back0 });
        const e = await js(`(() => { const c = window.__msp.stageDual.v3.canvas.getBoundingClientRect(); return { x: Math.round(c.left + 8), y: Math.round(c.bottom - 8) }; })()`);
        for (const type of ['mouseDown', 'mouseUp']) win.webContents.sendInputEvent({ type, button: 'left', clickCount: 1, ...e }); await sleep(200);
        check('in 3D, a click on nothing lets go of the picked lights', await onStage() === '', await onStage());
      }
      await click(`#stage-props [data-lgmenu="${s.ids[2]}"]`); await click('#ctxmenu .danger');
    }
    await shot('stage-3d'); await click('#stage-canvas-wrap .view-toggle [data-m="2d"]');

    // save, open again, and take a light out of the show
    const plain = path.join(dir, 'Plain.stageq'); fs.copyFileSync(file, plain);
    dialog.showMessageBox = async () => ({ response: 0 });
    await js(`window.__msp.onMenu('save')`); await sleep(500);
    await open(plain); const without = (await st()).has;
    await open(); await sleep(300); s = await st();
    check('groups are saved with the show and come back, and other shows have none of them', !without && /^Keys:f1f2,Back/.test(s.groups), { without, s });
    await tab('patch'); await click('tr[data-fx="f3"] [data-act="copy-looks"]');
    await js(`(() => { const f = document.querySelector('#copy-from'); f.value = 'f1'; f.dispatchEvent(new Event('change', { bubbles: true })); })()`); await shot('copy-looks');
    const offer = await js(`document.querySelector('#copy-groups').textContent`); await click('#copy-go'); s = await st();
    check('Copy looks offers the light groups of the other light', /Keys/.test(offer) && /^Keys:f1f2f3,/.test(s.groups) && /light group/.test(s.toast), { offer, s });
    await js('window.__msp.undo()');
    await click('tr[data-fx="f1"] [data-act="del-fx"]'); s = await st(); const one = s.groups; await click('tr[data-fx="f2"] [data-act="del-fx"]'); s = await st();
    check('a light taken out of the show leaves its groups, and an empty group goes', /^Keys:f2,/.test(one) && /^Back/.test(s.groups), { one, s });
    await tab('scenes'); await menu(back, 'Delete'); s = await st();
    check('the last group deleted leaves the show as one without groups', !s.has, s);
    check('no errors', !errors.length, errors);
  } catch (e) { check('the test ran to the end', false, [String(e.stack || e), errors]); await shot('failed'); }
  console.log(failed ? `${failed} failed` : 'All passed');
  app.exit(failed ? 1 : 0);
});
