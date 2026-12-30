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
  // The window that asks which parts of a template to load: as it opens, or only the parts named.
  const pick = async (parts) => {
    for (let i = 0; i < 40 && !(await js(`!!document.querySelector('#tpl-parts')`)); i++) await sleep(100);
    await js(`(() => { const want = ${JSON.stringify(parts || null)}; if (want) for (const x of document.querySelectorAll('#tpl-parts [data-part]')) if (x.checked !== want.includes(x.dataset.part)) x.click(); document.querySelector('#tpl-go').click(); })()`);
  };
  const menu = async (cmd, carryOn, parts) => { answer = carryOn || 'Cancel'; asked.length = 0; wc.send('menu', cmd); if (cmd === 'load-rig') await pick(parts); await sleep(1500); return warnings(); };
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

    // The old show's look must not stay on, or mix into the next show's cues.
    const profile = 'rgb', scene = (id, fx, ch) => ({ id, name: id, color: '#fff', values: { [fx]: { [ch]: 255 } } });
    const showFile = (name, fx, addr, ch) => { const f = path.join(tmp, `${name}.stageq`); fs.writeFileSync(f, JSON.stringify({ format: 'msp-show', version: 1, fixtures: [{ id: fx, name: fx, profile, universe: 1, address: addr }, { id: `${fx}m`, name: 'Mover', profile: 'mover', universe: 1, address: 100 + addr }], scenes: [scene('s', fx, ch)], chases: [], effects: [], cues: [{ id: 'c1', number: '1', name: 'Look', type: 'light', sceneId: 's', fade: 0, follow: 'none' }], live: { buttons: [] }, settings: { output: { type: 'artnet', host: HOST, universe: 0 } } })); return f; };
    const oldShow = showFile('Old', 'a', 1, 1), nextShow = showFile('Next', 'b', 1, 0);
    const open = (f) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] }); };
    const go = () => js(`window.__msp.fireCue(window.__msp.S.show.cues[0])`);
    const lit = () => ({ dmx: [...last[0].subarray(0, 512)].flatMap((v, i) => (v ? [`${i + 1}:${v}`] : [])).join() });
    const seen = () => js(`[...window.__msp.S.lastFrame].flatMap((v, i) => (v ? [(i + 1) + ':' + v] : [])).join()`);
    const oldLook = async () => { open(oldShow); await menu('open', 'Open Show'); await go(); await sleep(300); await js(`(() => { const S = window.__msp.S; S.livePos = new Map([['am', { pan: 0.5, tilt: 0.5 }]]); })()`); await sleep(200); return lit().dmx; };
    const ways = { 'a saved show': ['open', nextShow, 'Open Show'], 'a new show': ['new', null, 'Make New Show'], 'the demo': ['open-demo', null, 'Open Demo Show'], 'a new show from a template': ['new-from-rig', tpl, 'Make New Show'], 'a template into the open show': ['load-rig', tpl], 'a backup': ['restore-backup', nextShow, 'Open Show'] };
    for (const [name, [cmd, file, yes]] of Object.entries(ways)) {
      const was = await oldLook();
      if (file) open(file);
      const w2 = await menu(cmd, yes); await sleep(300);
      if (yes) check(`and opening ${name} asks first`, w2.length === 1 && /go dark/.test(w2[0].message + w2[0].detail), w2);
      check(`opening ${name} clears the old look, on screen and in DMX`, /^2:255,/.test(was) && lit().dmx === '' && await seen() === '' && await js(`!window.__msp.S.livePos.size`), { was, dmx: lit().dmx, seen: await seen() });
    }
    let was = await oldLook();
    const same0 = async () => JSON.stringify([await state(), lit().dmx, await js(`[window.__msp.S.filePath, window.__msp.S.livePos.size]`)]), as = await same0();
    for (const cmd of ['new', 'open', 'restore-backup']) {
      open(nextShow);
      const n = await menu(cmd); check(`Cancel (${cmd}) changes nothing`, n.length === 1 && asked.length === 1 && await same0() === as, { n: n.length, as, now: await same0() });
    }
    asked.length = 0; answer = 'Cancel'; wc.send('show:open-recent', nextShow); await sleep(1000);
    check('a recent show asks too, and Cancel changes nothing', warnings().length === 1 && await same0() === as, { asked: asked.length });
    answer = 'Open Show'; wc.send('show:open-recent', nextShow); await sleep(1500);
    check('carrying on opens it, dark', lit().dmx === '' && await js(`window.__msp.S.filePath`) === nextShow, lit());
    w = await menu('open'); check('no question when no lights are on', !w.length, w);
    // A light with only a shutter rests with it open; Blackout and the grand master at 0 close it. Dark either way: no question.
    const spots = path.join(tmp, 'Spots.stageq');
    fs.writeFileSync(spots, JSON.stringify({ format: 'msp-show', version: 1, fixtures: [{ id: 'sp', name: 'Spot', profile: 'library', universe: 1, address: 1, channels: ['Pan', 'Tilt', 'Shutter'], defaults: { 2: 4 } }, { id: 'pl', name: 'Plain', profile: 'custom', universe: 1, address: 11, channels: ['Ch 1'] }], scenes: [], chases: [], effects: [], cues: [], live: { buttons: [] }, settings: { output: { type: 'artnet', host: HOST, universe: 0 } } }));
    const asksWhen = async (set) => {
      open(spots); await menu('open', 'Open Show'); await js(`(() => { const m = window.__msp, S = m.S; ${set} })()`); await sleep(400);
      const dmx = lit().dmx, n = (await menu('open')).length;
      await js(`(() => { const S = window.__msp.S; S.blackout = false; S.master = 1; S.sandbox = null; S.look.fill(0); })()`); await sleep(300);
      return `${dmx}|${n}`;
    };
    const asks = { rest: await asksWhen(''), blackout: await asksWhen('S.blackout = true;'), master0: await asksWhen('S.master = 0;'), plainOn: await asksWhen('S.blackout = true; S.look[10] = 200;'), shutterOn: await asksWhen('S.look[2] = 200;') };
    check('a closed shutter in Blackout or with the grand master at 0 is not asked about; a light still on is', JSON.stringify(asks) === JSON.stringify({ rest: '3:4|0', blackout: '|0', master0: '|0', plainOn: '11:200|1', shutterOn: '3:200|1' }), asks);
    open(spots); await menu('open', 'Open Show'); await js(`(() => { window.__msp.S.blackout = true; })()`); await sleep(300);
    await js(`document.querySelector('#fx-sandbox').click()`); await sleep(200); await js(`(() => { window.__msp.S.blackout = false; })()`); await sleep(300);
    const heldDark = lit().dmx === '' && await js(`!!window.__msp.S.sandbox && window.__msp.S.lastFrame[2] === 4`); // on screen it's back at rest
    w = await menu('open'); check('nor when the sandbox is holding the real lights dark', heldDark && !w.length, { w, heldDark });
    open(nextShow); await menu('open'); await go(); await sleep(300);
    check('the next show\'s first cue is only its own look', lit().dmx === '1:255', lit());
    await oldLook(); await js(`(() => { const m = window.__msp; m.S.look.fill(0); m.S.show.cues[0].fade = 4; m.fireCue(m.S.show.cues[0]); })()`); await sleep(500); was = lit().dmx;
    open(nextShow); await menu('open', 'Open Show'); await sleep(300); const mid = lit().dmx; await sleep(2500);
    check('a fade under way stops with the old show', was !== '' && mid === '' && lit().dmx === '', { was, mid, now: lit().dmx });
    // A lighting cue playing along its timeline while a template with the same look comes in: it carries on, without the old levels.
    await oldLook(); await js(`(() => { const m = window.__msp, c = m.S.show.cues[0]; m.S.look[9] = 200; c.length = 30; c.events = []; m.fireCue(c); })()`); await sleep(400); was = lit().dmx;
    const same = path.join(tmp, 'Same.stageqlx');
    fs.writeFileSync(same, JSON.stringify({ format: 'stageq-lighting', version: 1, fixtures: [{ id: 'a', name: 'a', profile, universe: 1, address: 4 }], scenes: [scene('s', 'a', 1)], chases: [], effects: [], stage: {}, live: { buttons: [] }, settings: {} }));
    open(same); await menu('load-rig'); await sleep(300);
    check('a template loaded while a cue plays keeps that cue\'s lighting, on the new lights', /10:200/.test(was) && lit().dmx === '5:255' && await js(`window.__msp.S.runs.size`) === 1, { was, now: lit().dmx });
    await js(`window.__msp.undo()`); await sleep(500);
    check('and Undo brings back all the old lights', lit().dmx === was, { was, now: lit().dmx });
    // The same with a look that is just holding, plus a mover aimed by hand and a Live button.
    const undo = (what) => js(`window.__msp.${what}()`).then(() => sleep(500));
    await oldLook(); await js(`(() => { const m = window.__msp; m.mutate(() => { m.S.show.live.buttons.push({ id: 'lb', w: 1, h: 1, col: 0, row: 0, speed: 1, label: 'x', ref: 's', mode: 'toggle', fade: 0 }); }); m.pressLive('lb'); })()`); await sleep(300); was = lit().dmx;
    open(same); await menu('load-rig'); const loaded = lit().dmx; await undo('undo'); const back = lit().dmx, live = await js(`[window.__msp.S.layers.size, window.__msp.S.livePos.size].join()`);
    await undo('redo'); const again = lit().dmx; await undo('undo');
    check('Undo brings the look, mover aim and Live button back, Redo clears them, Undo again brings them back', was !== '' && loaded === '' && back === was && live === '1,1' && again === '' && lit().dmx === was && !(await js(`'rigSwap' in window.__msp.S.show`)), { was, loaded, back, live, again, now: lit().dmx });
    const other = path.join(tmp, 'Other.stageqlx'), d5 = JSON.parse(fs.readFileSync(same, 'utf8'));
    d5.settings = { output: { type: 'artnet', host: HOST, universe: 5 } }; fs.writeFileSync(other, JSON.stringify(d5));
    open(other); await menu('load-rig', null, ['lights', 'scenes', 'output']); const u5 = !!last[5]; await undo('undo'); await sleep(500); last[0] = null; await sleep(300);
    check('Undo of a template with another DMX output sends the lights to the old output again', u5 && !!last[0] && lit().dmx === was, { u5, back: !!last[0] });
    // Parts that aren't the lights: what's on stays on. Live buttons that go take their light with them, and Undo brings it back.
    const some = path.join(tmp, 'Some.stageqlx');
    fs.writeFileSync(some, JSON.stringify({ ...d5, live: { buttons: [{ id: 'other', ref: 's', label: 'y', mode: 'toggle' }] }, settings: { ...d5.settings, defaultFade: 4 } }));
    delete last[5]; open(some); await menu('load-rig', null, ['fade']); const faded = [lit().dmx, await js(`window.__msp.S.show.settings.defaultFade`), !!last[5]];
    await undo('undo'); const unfaded = [lit().dmx, await js(`window.__msp.S.show.settings.defaultFade`)];
    check('loading only the New look fade leaves every light and the DMX output alone, and so does Undo', JSON.stringify([faded, unfaded]) === JSON.stringify([[was, 4, false], [was, 1]]), { was, faded, unfaded });
    const layers = () => js(`window.__msp.S.layers.size`);
    await menu('load-rig', null, ['live']); const noBtn = await layers(); await undo('undo'); const btn = await layers(); await undo('redo'); const noBtn2 = await layers(); await undo('undo');
    check('loading only the Live page: its old buttons let go, and Undo brings back the one that was on', [noBtn, btn, noBtn2, await layers()].join() === '0,1,0,1' && lit().dmx === was, { noBtn, btn, noBtn2, now: lit().dmx, was });
    open(same);
    await menu('load-rig'); await go(); await sleep(300); const fired = lit().dmx; await undo('undo');
    check('Undo leaves the lights to a cue fired since', fired === '5:255' && lit().dmx !== was, { fired, now: lit().dmx });

    await undo('redo');
    check('and so does Redo', lit().dmx === '5:255', lit());
    // A song's lighting plays on through the template; stopped, then Undo: the old look is back and holds.
    const timed = () => js(`(() => { const m = window.__msp, c = m.S.show.cues[0]; c.length = 30; c.events = []; m.fireCue(c); })()`);
    await oldLook(); await timed(); await sleep(400); was = lit().dmx;
    open(same); await menu('load-rig'); await js(`window.__msp.stopAll(0)`); await sleep(300); const stopped = lit().dmx; await undo('undo');
    check('Stop all after a template, then Undo: the old lights are back', was !== '' && stopped !== was && lit().dmx === was && await js(`window.__msp.S.runs.size`) === 0, { was, stopped, now: lit().dmx });

    // Anything that's on counts, not only dimmers and colours. A resting value doesn't.
    const set = (code) => js(`(() => { const S = window.__msp.S; S.look.fill(0); S.livePos && S.livePos.clear(); S.lightSource = { type: 'static' }; ${code} })()`).then(() => sleep(300));
    await oldLook(); await js(`window.__msp.mutate(() => { window.__msp.S.show.fixtures.push({ id: 'pl', name: 'Plain', profile: 'generic', universe: 1, address: 200, channelNames: ['Ch 1', 'Ch 2'], channels: ['Ch 1', 'Ch 2'] }, { id: 'rs', name: 'Rest', profile: 'rgb', universe: 1, address: 210, defaults: { 0: 40 } }); })`);
    await js(`window.__msp.S.dirty = false`); open(nextShow);
    await set(`S.look[200] = 90;`); w = await menu('open'); check('a plain channel that is on: asks', w.length === 1 && /201:90/.test(lit().dmx), { w: w.length, dmx: lit().dmx });
    await set(`S.look[399] = 90;`); w = await menu('open'); check('an unpatched channel that is on: asks', w.length === 1 && /400:90/.test(lit().dmx), { w: w.length, dmx: lit().dmx });
    await set(''); const rest = lit().dmx; w = await menu('open'); check('only a resting value: doesn\'t ask', rest === '210:40' && !w.length && await js(`window.__msp.S.filePath`) === nextShow, { rest, w });
    // A recent show, with a cue playing and unsaved changes: the lights and the changes, no third question.
    await oldLook(); await timed(); await js(`window.__msp.S.dirty = true`); await sleep(300);
    asked.length = 0; answer = 'Open Show'; wc.send('show:open-recent', nextShow); await sleep(1500);
    check('a recent show with a cue playing and unsaved changes asks two questions', asked.length === 2 && /Everything that is playing stops/.test(asked[0].detail) && await js(`window.__msp.S.filePath`) === nextShow, asked.map((o) => o.message));
    // A cue started from the phone while the file window is open.
    dialog.showOpenDialog = async () => { await go(); await sleep(400); return { canceled: false, filePaths: [oldShow] }; };
    for (const cmd of ['open', 'restore-backup']) {
      await set(''); w = await menu(cmd);
      check(`a cue started while choosing a file (${cmd}): asks before opening`, w.length === 1 && lit().dmx === '1:255' && await js(`window.__msp.S.filePath`) === nextShow, { w: w.length, dmx: lit().dmx });
    }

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
