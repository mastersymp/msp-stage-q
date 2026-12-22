// CPU + memory profile of the real app in typical show use.
//   node_modules/.bin/electron tools/perf-profile.js            (all scenarios, ~4 min)
//   PERF_AUTO=1 ...   (every song also has heavy automation: 60 volume points and 10 lighting lines)
//   PERF_LONG=600 node_modules/.bin/electron tools/perf-profile.js   (longer leak run, seconds)
//   PERF_PERFORM=1 ...   (the long run is in Perform)
//   PERF_UNIVERSES=4 ...   (the same 24 fixtures again on each of 4 universes)
// Prints one line per scenario: CPU % (100 = one full core) per process kind, and memory.
// On a headless Linux box the GPU work runs on the CPU (SwiftShader), so the absolute
// numbers there are higher than on a Mac; compare runs on the same machine.
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'msp-perf-'));
app.setPath('userData', path.join(tmp, 'userData'));
if (process.env.PERF_SWIFTSHADER !== '0') {
  app.commandLine.appendSwitch('use-angle', 'swiftshader');
  app.commandLine.appendSwitch('enable-unsafe-swiftshader');
}
// Chrome's own JS memory numbers (performance.memory) are coarse without this.
app.commandLine.appendSwitch('enable-precise-memory-info');
app.commandLine.appendSwitch('js-flags', '--expose-gc');

function writeWav(file, seconds, sr = 48000) {
  const n = seconds * sr;
  const fd = fs.openSync(file, 'w');
  const head = Buffer.alloc(44);
  head.write('RIFF', 0); head.writeUInt32LE(36 + n * 4, 4); head.write('WAVE', 8);
  head.write('fmt ', 12); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(2, 22);
  head.writeUInt32LE(sr, 24); head.writeUInt32LE(sr * 4, 28); head.writeUInt16LE(4, 32); head.writeUInt16LE(16, 34);
  head.write('data', 36); head.writeUInt32LE(n * 4, 40);
  fs.writeSync(fd, head);
  const chunk = sr; // one second at a time
  for (let s = 0; s < seconds; s++) {
    const buf = Buffer.alloc(chunk * 4);
    for (let i = 0; i < chunk; i++) {
      const t = (s * chunk + i) / sr;
      const v = Math.round(Math.sin(t * 2 * Math.PI * 220) * 6000 * (0.5 + 0.5 * Math.sin(t * 3)));
      buf.writeInt16LE(v, i * 4); buf.writeInt16LE(v, i * 4 + 2);
    }
    fs.writeSync(fd, buf);
  }
  fs.closeSync(fd);
}

const SONG_SEC = Number(process.env.PERF_SONG || 240);
const songs = [];
for (let i = 1; i <= 8; i++) { const f = path.join(tmp, `Song ${i}.wav`); writeWav(f, SONG_SEC); songs.push(f); }

require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MB = (b) => Math.round(b / 1048576);

app.whenReady().then(async () => {
  await sleep(2500);
  const win = BrowserWindow.getAllWindows()[0];
  win.setSize(1440, 900);
  const js = (code) => win.webContents.executeJavaScript(code);
  const out = [];
  const say = (s) => { out.push(s); console.log(s); };

  // What every process is doing over `sec` seconds.
  async function measure(name, sec = 12) {
    app.getAppMetrics(); // reset the CPU counters
    await sleep(sec * 1000);
    const m = app.getAppMetrics();
    const by = {};
    for (const p of m) {
      const k = p.type === 'Tab' ? 'renderer' : p.type === 'Browser' ? 'main' : p.type === 'GPU' ? 'gpu' : 'other';
      by[k] = by[k] || { cpu: 0, mem: 0 };
      by[k].cpu += p.cpu.percentCPUUsage;
      by[k].mem += p.memory.workingSetSize * 1024;
    }
    const heap = await js('performance.memory ? performance.memory.usedJSHeapSize : 0');
    const total = Object.values(by).reduce((a, b) => a + b.cpu, 0);
    const mem = Object.values(by).reduce((a, b) => a + b.mem, 0);
    say(`${name.padEnd(34)} CPU total ${total.toFixed(1).padStart(5)}%  (renderer ${by.renderer?.cpu.toFixed(1)}, gpu ${(by.gpu?.cpu || 0).toFixed(1)}, main ${by.main?.cpu.toFixed(1)}, other ${(by.other?.cpu || 0).toFixed(1)})  RAM ${MB(mem)} MB (renderer ${MB(by.renderer?.mem || 0)}, JS heap ${MB(heap)})`);
    return { total, mem, heap };
  }

  await js(`document.querySelector('#help-close') && document.querySelector('#help-close').click()`);

  // A medium show: 24 fixtures (pars, bars, movers), 8 songs with lighting timelines, live buttons.
  await js(`(async () => {
    const m = window.__msp, S = m.S;
    m.mutate(() => {
      const nU = ${Math.max(1, Math.min(16, Number(process.env.PERF_UNIVERSES) || 1))}; // PERF_UNIVERSES=4: the same 24 fixtures on each of 4 universes
      let a = 1;
      for (let i = 0; i < 12; i++) { S.show.fixtures.push({ id: 'p' + i, name: 'Par ' + (i + 1), profile: 'czgor7', address: a }); a += 7; }
      for (let i = 0; i < 6; i++) { S.show.fixtures.push({ id: 'b' + i, name: 'Bar ' + (i + 1), profile: 'rgbw', address: a }); a += 4; }
      for (let i = 0; i < 6; i++) { S.show.fixtures.push({ id: 'm' + i, name: 'Mover ' + (i + 1), profile: 'mover', address: a }); a += 12; }
      const first = [...S.show.fixtures];
      for (let u = 2; u <= nU; u++) for (const f of first) S.show.fixtures.push({ ...f, id: f.id + 'u' + u, name: f.name + ' U' + u, universe: u });
      S.show.settings.moreOutputs = Array.from({ length: nU - 1 }, (_, i) => ({ type: 'artnet', host: '127.0.0.1', universe: i + 1 }));
      const vals = (r, g, b) => { const v = {}; for (let i = 0; i < 12; i++) v['p' + i] = { 0: 255, 1: r, 2: g, 3: b }; for (let i = 0; i < 6; i++) v['b' + i] = { 0: r, 1: g, 2: b }; for (let i = 0; i < 6; i++) v['m' + i] = { 0: 40 + i * 30, 2: 120, 4: 255, 5: 200 }; for (let u = 2; u <= nU; u++) for (const f of first) v[f.id + 'u' + u] = v[f.id]; return v; };
      S.show.scenes.push({ id: 'red', name: 'Red', color: '#ff0000', values: vals(255, 0, 0) });
      S.show.scenes.push({ id: 'blue', name: 'Blue', color: '#0000ff', values: vals(0, 0, 255) });
      S.show.scenes.push({ id: 'amber', name: 'Amber', color: '#ffaa00', values: vals(255, 160, 0) });
      S.show.settings.output = { type: 'artnet', host: '127.0.0.1', universe: 0 };
    });
    await m.connectOutput();
    await m.addAudioFiles(${JSON.stringify(songs)});
  })()`);
  for (let i = 0; i < 120; i++) { if (await js(`window.__msp.S.show.cues.length === ${songs.length} && window.__msp.S.show.cues.every((c) => c.duration > 0)`)) break; await sleep(500); }
  await js(`(() => { const m = window.__msp, S = m.S;
    m.mutate(() => { for (const c of S.show.cues) { c.events = []; for (let t = 1, k = 0; t < c.duration; t += 4, k++) c.events.push({ id: c.id + 'e' + k, time: t, sceneId: ['red', 'blue', 'amber'][k % 3], fade: 2 }); } });
    S.selectedCueId = S.show.cues[0].id; m.renderAll(); })()`);
  if (process.env.PERF_AUTO) {
    await js(`(() => { const m = window.__msp, S = m.S; m.mutate(() => { for (const c of S.show.cues) {
      const line = (n, f) => Array.from({ length: n }, (_, i) => ({ t: (c.duration * i) / n, ...f(i) }));
      c.volAuto = line(60, (i) => ({ db: i % 2 ? -12 : 0 }));
      c.lightAuto = [['all', 'bright'], ['all', 'Red'], ['type:Moving head (basic 8ch)', 'Pan'], ['type:Moving head (basic 8ch)', 'Tilt'], ['fx:p0', 'bright'], ['fx:p1', 'bright'], ['fx:p2', 'Blue'], ['fx:b0', 'Green'], ['fx:b1', 'bright'], ['fx:m0', 'Blue']]
        .map(([target, param], k) => ({ id: 'al' + k, target, param, points: line(40, (i) => ({ v: i % 2 ? 0.3 : 1 })) }));
    } }); })()`);
  }
  await js(`if (window.gc) gc()`);
  await sleep(3000);

  const tab = (t) => js(`document.querySelector('#tabs button[data-tab="${t}"]').click()`);
  const mode = (key, m) => js(`(() => { const d = window.__msp[${JSON.stringify(key)}]; if (d) d.set(${JSON.stringify(m)}); })()`);
  await mode('stageDual', '2d');

  say(`MSP StageQ ${require('../package.json').version} perf profile, ${os.cpus().length} cores, ${songs.length} songs x ${SONG_SEC}s, ${24 * (Number(process.env.PERF_UNIVERSES) || 1)} fixtures${Number(process.env.PERF_UNIVERSES) > 1 ? ` on ${process.env.PERF_UNIVERSES} universes` : ''}${process.env.PERF_AUTO ? ', heavy automation on every song' : ''}`);
  await tab('show'); await sleep(1500);
  await measure('Idle, Show page (mini stage)');
  await tab('settings'); await sleep(1500);
  await measure('Idle, Settings page');
  await tab('show');
  await js(`window.__msp.go()`); await sleep(1500);
  await measure('Playing, Show page');
  await js(`window.__msp.setPerform && window.__msp.setPerform(true)`); await sleep(1500); // versions before 1.9.0 have no Perform
  if (await js(`!!window.__msp.S.performing`)) await measure('Playing, Show page in Perform');
  await js(`window.__msp.setPerform && window.__msp.setPerform(false)`);
  await tab('stage'); await sleep(1500);
  await measure('Playing, Stage page 2D');
  await mode('stageDual', '3d'); await sleep(2500);
  await measure('Playing, Stage page 3D');
  await js(`window.__msp.stopAll(0)`); await sleep(1500);
  await measure('Stopped, Stage page 3D');
  await mode('stageDual', '2d');
  await tab('live'); await sleep(1500);
  await measure('Idle, Live page');
  // Live buttons running: a base look, both kinds of chase and an effect on top (and Follow BPM where it exists).
  await js(`(() => { const m = window.__msp, S = m.S;
    m.mutate(() => {
      S.show.chases.push({ id: 'pch', name: 'Red/Blue', color: '#f39c12', steps: ['red', 'blue'], bpm: 120, beatsPerStep: 1, fade: 0.2, mode: 'loop', useTempo: true });
      // a chase made from the lights (1.11.0 on; older versions have no steps in it and do nothing)
      const lit = S.show.fixtures.map((f) => ({ fx: f.id }));
      S.show.chases.push({ id: 'plc', name: 'Runner', color: '#f39c12', steps: [], bpm: 120, beatsPerStep: 0.5, fade: 0.5, mode: 'loop', useTempo: true,
        change: 'both', lights: lit, pattern: 'each', colors: ['#ffffff'], hi: 1, lo: 0, param: '', grid: lit.map((_, s) => lit.map((_, i) => (i === s ? '#ffffff' : null))) });
      S.show.effects.push({ id: 'pef', name: 'Rainbow', type: 'rainbow', color: '#9b59b6', fixtures: [], bpm: 120, beats: 4, useTempo: true, colors: ['#ff0000', '#0000ff'], spread: 1, depth: 1, duty: 0.5, dimmerFull: true });
      const b = (id, ref, col) => ({ id, label: '', ref, color: '', mode: 'toggle', fade: 0, key: '', col, row: 0, w: 1, h: 1 });
      S.show.live.buttons.push(b('pl1', 'amber', 0), b('pl2', 'chase:pch', 1), b('pl3', 'fx:pef', 2), b('pl4', 'chase:plc', 3));
      S.show.live.followAll = true;
    });
    m.renderLive(); m.pressLive('pl1'); m.pressLive('pl2'); m.pressLive('pl3'); m.pressLive('pl4'); })()`);
  await sleep(1500);
  await measure('Live: look + chase + effect');
  await tab('show');
  await js(`window.__msp.go()`); await sleep(1500);
  await measure('Playing + Live chase/effect');
  await js(`(() => { const m = window.__msp; m.releaseAllLive && m.releaseAllLive(); m.stopAll(0); })()`); await sleep(1000);

  // A remote connected over the network while a song plays.
  const rst = await js(`(async () => { const s = await window.msp.remoteStart({ port: 0, pin: '2468' }); window.__msp.remote.status = s; return s; })()`);
  const WebSocket = require('ws');
  const ws = new WebSocket(`ws://127.0.0.1:${rst.port}/ws`);
  let rxBytes = 0, rxMsgs = 0;
  ws.on('message', (d) => { rxBytes += d.length; rxMsgs++; });
  await new Promise((r) => ws.on('open', r));
  ws.send(JSON.stringify({ t: 'hello', pin: '2468', name: 'perf' }));
  await sleep(1500);
  await js(`window.__msp.go()`); await sleep(1500);
  rxBytes = 0; rxMsgs = 0;
  await measure('Playing + remote connected');
  say(`  remote traffic: ${(rxBytes / 12 / 1024).toFixed(1)} KB/s, ${(rxMsgs / 12).toFixed(1)} messages/s`);
  ws.close();
  await js(`window.msp.remoteStop()`);
  await js(`window.__msp.stopAll(0)`);

  // Long run: play through songs one after another, sampling memory.
  const LONG = Number(process.env.PERF_LONG || 120);
  if (process.env.PERF_PERFORM) await js(`window.__msp.setPerform(true)`);
  say(`Long run (${LONG}s): GO through the songs, Show page${process.env.PERF_PERFORM ? ' in Perform' : ''}`);
  await js(`if (window.gc) gc()`);
  const t0 = Date.now();
  let nextGo = 0;
  while (Date.now() - t0 < LONG * 1000) {
    if (Date.now() >= nextGo) { await js(`(() => { const m = window.__msp; m.stopAll(0); m.go(); })()`); nextGo = Date.now() + 20000; }
    await sleep(Math.min(20000, Math.max(1000, nextGo - Date.now())));
    await js(`if (window.gc) gc()`);
    const m = app.getAppMetrics();
    const mem = m.reduce((a, p) => a + p.memory.workingSetSize * 1024, 0);
    const r = m.filter((p) => p.type === 'Tab').reduce((a, p) => a + p.memory.workingSetSize * 1024, 0);
    const heap = await js('performance.memory.usedJSHeapSize');
    say(`  t=${String(Math.round((Date.now() - t0) / 1000)).padStart(4)}s  RAM ${MB(mem)} MB  renderer ${MB(r)} MB  JS heap ${MB(heap)} MB  decoded songs held ${await js('window.__msp.audio.buffers.size')}`);
  }
  await js(`window.__msp.stopAll(0)`);
  const file = process.env.PERF_OUT || path.join(os.tmpdir(), 'msp-perf.txt');
  fs.writeFileSync(file, out.join('\n') + '\n');
  console.log(`saved ${file}`);
  app.exit(0);
}).catch((e) => { console.error(e); app.exit(1); });
