// A show that names songs and pictures on another computer: nothing may contact it before the person says yes.
// Linux or Mac: npx electron test/network-songs.js (xvfb-run -a … --no-sandbox on Linux). Windows' rules are switched on,
// and every look at a file there is counted and given a local song instead.
const { app, BrowserWindow, dialog, session, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'msp-network-'));
app.setPath('userData', path.join(tmp, 'userData'));
app.setVersion(require('../package.json').version);
const tones = path.join(__dirname, '..', 'diagnostic', 'Diagnostic Show', 'Audio');
const tone = path.join(tones, fs.readdirSync(tones)[0]);

let hits = [], asked = [], answer = 1;
let hold = null; // while set, the question stays open
const remote = (p) => (typeof p === 'string' ? /^[\\/]{2}/.test(p) : !!(p && p.href));
const fp = require('fs/promises');
for (const k of ['access', 'stat', 'readFile', 'copyFile']) { const real = fp[k]; fp[k] = (p, ...a) => { if (remote(p)) { hits.push(`${k} ${JSON.stringify(p)}`); p = tone; } return real(p, ...a); }; }
shell.showItemInFolder = (p) => { hits.push(`reveal ${p}`); };
dialog.showMessageBox = async (_w, o) => { asked.push(o); if (hold) await hold; return { response: answer }; };
require('../src/network-files').NetworkFiles.platform = 'win32';
app.commandLine.appendSwitch('use-angle', 'swiftshader');
app.commandLine.appendSwitch('enable-unsafe-swiftshader');
require('../main.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (name, ok, info = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${ok ? '' : JSON.stringify(info)}`); if (!ok) failed++; };

app.whenReady().then(async () => {
  const blocked = [], tried = [];
  session.defaultSession.webRequest.onErrorOccurred((d) => { if (/^file:\/\/pc-/.test(d.url)) (d.error === 'net::ERR_BLOCKED_BY_CLIENT' ? blocked : tried).push(d.url); });
  await sleep(3500);
  const win = BrowserWindow.getAllWindows()[0];
  const js = (code) => win.webContents.executeJavaScript(code);
  const until = async (code) => { for (let i = 0; i < 40; i++) { if (await js(code)) return true; await sleep(100); } return false; };
  const file = path.join(tmp, 'Show', 'Show.stageq');
  fs.mkdirSync(path.dirname(file));
  const cue = (n, f) => ({ id: `c${n}`, type: 'audio', name: `Song ${n}`, number: String(n), file: f, duration: 1 });
  fs.writeFileSync(file, JSON.stringify({ format: 'msp-show', audioFolder: 'copy', fixtures: [], stage: { backdrop: 'file://pc-picture/share/b.png' },
    scenes: [{ id: 's1', name: 'Look', color: 'url(file://pc-colour/share/c.png)', values: {} }],
    cues: [cue(1, '\\\\pc-one\\share\\a.wav'), cue(2, '//pc-one/share/b.wav'), cue(3, tone)] }));
  const odd = path.join(tmp, 'Odd', 'Odd.stageq'); // spellings that once got past
  fs.mkdirSync(path.dirname(odd));
  fs.writeFileSync(odd, JSON.stringify({ format: 'msp-show', audioFolder: 'copy', fixtures: [], scenes: [], cues: [
    cue(1, '\\\\?\\C:\\..\\UNC\\pc-odd\\share\\a.wav'), cue(2, '//./C:/../UNC/pc-odd/share/a.wav'), cue(3, { href: 'file://pc-odd/share/a.wav', protocol: 'file:', hostname: 'pc-odd', pathname: '/share/a.wav' }), cue(4, '\\\\?\\UNC\\pc-one\\..\\pc-odd\\a.wav')] }));
  const open = async () => { hits = []; asked = []; win.webContents.send('show:open-recent', file); await until(`window.__msp.S.filePath === ${JSON.stringify(file)}`); };

  await open();
  check('the song on this computer loads', await until('window.__msp.S.show.cues[2].duration !== 1'));
  for (const t of ['stage', 'scenes', 'show']) { await js(`document.querySelector('[data-tab="${t}"]').click()`); await sleep(700); }
  check('asks once, naming the computer', asked.length === 1 && asked[0].message.includes('"pc-one"') && asked[0].defaultId === 1, asked);
  check("Don't Connect: nothing there is looked at", !hits.length, hits);
  check('those songs show as missing', await js('window.__msp.S.missing.size') === 2);
  check('a picture address is dropped', await js('window.__msp.S.show.stage.backdrop') === '');
  check('a colour that is an address is stopped', blocked.length > 0 && !tried.length, { blocked, tried });
  const saved = await js('window.msp.saveShow(window.__msp.S.filePath, window.__msp.S.show, false)');
  await js('window.msp.reveal(window.__msp.S.show.cues[1].file)');
  await js('window.msp.readFile(window.__msp.S.show.cues[0].file)').then(() => check('reading is refused', false), () => {});
  check('saving and Show in Explorer do not either', !hits.length && saved.audio.missing.length === 2, hits);

  answer = 0;
  let letGo; hold = new Promise((r) => { letGo = r; });
  await js('window.__msp.S.dirty = false; window.__msp.S.filePath = ""; 0');
  await open();
  check('asks again on the next open', asked.length === 1, asked);
  await js('window.__msp.fireCue(window.__msp.S.show.cues[0])').catch(() => {});
  check('GO while the question is open does not start the song', await js('window.__msp.S.runs.size') === 0 && !hits.length, hits);
  hold = null; letGo();
  check('Connect: the songs load', await until('window.__msp.S.missing.size === 0 && window.__msp.S.show.cues[0].duration !== 1 && window.__msp.S.show.cues[1].duration !== 1'), hits);
  await js('window.__msp.S.dirty = false; window.__msp.S.filePath = ""; 0');
  await open(); await sleep(500);
  check('and it is not asked about again', asked.length === 0, asked);
  check('the song from that GO does not start late', await js('window.__msp.S.runs.size') === 0);

  hits = []; asked = []; // pc-one is trusted by now
  win.webContents.send('show:open-recent', odd); await until(`window.__msp.S.filePath === ${JSON.stringify(odd)}`);
  for (let i = 0; i < 4; i++) await js(`window.__msp.fireCue(window.__msp.S.show.cues[${i}])`).catch(() => {});
  await js('window.msp.saveShow(window.__msp.S.filePath, window.__msp.S.show, false)').catch(() => {});
  for (let i = 0; i < 4; i++) await js(`window.msp.reveal(window.__msp.S.show.cues[${i}].file)`).catch(() => {});
  check('odd spellings contact nothing: open, GO, save, Show in Explorer', await js('window.__msp.S.show.cues.length') === 4 && !hits.length && !asked.length, { hits, asked });
  app.exit(failed ? 1 : 0);
}).catch((e) => { console.log('FAIL ran to the end', e); app.exit(1); });
