'use strict';
const { app, BrowserWindow, ipcMain, dialog, Menu, session, shell, net, powerSaveBlocker, clipboard } = require('electron');
const path = require('path');
const fs = require('fs/promises');
const { DmxOutputManager } = require('./src/dmx-output');
const { DmxRig } = require('./src/dmx-rig');
const updater = require('./src/updater');
const store = require('./src/store');
const channels = require('./channels.json');
const peakCache = require('./src/peak-cache');
const showFolder = require('./src/show-folder');
const { Logger } = require('./src/logger');
const bugReport = require('./src/bug-report');
const { UsageCount } = require('./src/usage-count');
const { RemoteServer } = require('./src/remote-server');
const { RecentShows, checkShow } = require('./src/recent-shows');
const { UserProfiles } = require('./src/user-profiles');
const { NetworkFiles, serverOf, isForeignUrl, showName } = require('./src/network-files');
const QRCode = require('qrcode');
const os = require('os');

// One StageQ at a time: two would fight over the lights and sound. On Windows, double-clicking a show
// starts StageQ again, so that second one hands the show to the one already open (see 'second-instance')
// and stops here. macOS does this by itself.
if (process.platform !== 'darwin' && !app.requestSingleInstanceLock()) {
  app.exit(0);
  return;
}

// Log file on this computer only (see src/logger.js). Made on first use, after userData is set.
let logger = null;
const log = (level, area, msg) => { if (!logger) logger = new Logger(path.join(app.getPath('userData'), 'logs')); return logger.write(level, area, msg); };
process.on('uncaughtException', (err) => { log('error', 'crash', (err && err.stack) || err); console.error(err); });
process.on('unhandledRejection', (err) => { log('error', 'main', `unhandled: ${(err && err.stack) || err}`); });
function osName() {
  const r = os.release();
  if (process.platform === 'darwin') return `macOS (Darwin ${r})`;
  if (process.platform === 'win32') return `Windows ${r}`;
  return `${process.platform} ${r}`;
}
function dmxLogLine(st) {
  if (!st || !st.type || st.type === 'none') return 'off';
  if (st.outputs && st.outputs.length > 1) return st.outputs.map((o, i) => `universe ${i + 1}: ${dmxLogLine(o)}`).join(', ');
  const name = st.deviceName || (st.config && (st.config.serialPath || st.config.host)) || st.type;
  return st.connected ? `${name} connected` : `${name} not connected${st.error ? ` (${st.error})` : ''}`;
}

const dmx = new DmxRig();
let win = null;
const IS_STORE = store.isStore(app.isPackaged);
// The test version (tools/test-version.js) is a separate app beside StageQ: it never updates or counts itself.
const IS_TEST = app.getName() === 'MSP StageQ Test';
const openStoreUpdates = () => shell.openExternal(store.UPDATES_URL);

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: '#0e0e0b',
    title: IS_TEST ? 'MSP StageQ Test' : 'MSP StageQ',
    icon: path.join(__dirname, 'renderer', 'brand', 'icon-256.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      // A show must keep running (audio + DMX) when the window is in the background.
      backgroundThrottling: false,
      additionalArguments: [`--msp-version=${app.getVersion()}`, `--msp-stable=${channels.stable}`, ...(IS_STORE ? ['--msp-store'] : []), ...(IS_TEST ? ['--msp-test'] : [])],
    },
  });
  // The window only ever shows StageQ itself; web links open in the browser (shell:open-external).
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.on('render-process-gone', (_e, d) => log('error', 'crash', `window stopped: ${d.reason} (exit ${d.exitCode})`));
  win.on('unresponsive', () => log('warn', 'app', 'window not responding'));
  win.on('responsive', () => log('info', 'app', 'window responding again'));
  win.webContents.on('console-message', (e) => { if (e && e.level === 'error') log('error', 'window', e.message); });
  win.on('close', (e) => {
    // Let the renderer warn about unsaved changes.
    if (win && !win.__forceClose) {
      e.preventDefault();
      win.webContents.send('menu', 'request-close');
    }
  });
}

// Everything that tells the window something goes through here. StageQ keeps running for a moment
// after its window has closed (letting go of DMX, phones disconnecting), and writing to it then throws.
function toWindow(channel, ...args) { if (win && !win.isDestroyed()) win.webContents.send(channel, ...args); }
function sendMenu(cmd) { toWindow('menu', cmd); }

// File → Open Recent: the same list as the start screen.
function recentMenu() {
  const items = recent.items.slice(0, 15).map((e) => ({
    label: e.name, sublabel: path.dirname(e.path),
    click: () => { toWindow('show:open-recent', e.path); },
  }));
  return [
    ...(items.length ? items : [{ label: 'No recent shows', enabled: false }]),
    { type: 'separator' },
    { label: 'Clear Menu', enabled: items.length > 0, click: async () => { await recent.clear().catch(() => {}); buildMenu(); toWindow('recent:changed'); } },
  ];
}

function buildMenu() {
  const isMac = process.platform === 'darwin';
  const template = [
    ...(isMac ? [{
      label: app.name,
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { label: 'Settings…', accelerator: 'CmdOrCtrl+,', registerAccelerator: false, click: () => sendMenu('settings') },
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' },
      ],
    }] : []),
    {
      label: 'File',
      submenu: [
        { label: 'New Show', accelerator: 'CmdOrCtrl+N', click: () => sendMenu('new') },
        { label: 'Open Show…', accelerator: 'CmdOrCtrl+O', click: () => sendMenu('open') },
        { label: 'Open Recent', submenu: recentMenu() },
        { label: 'Start Screen…', click: () => sendMenu('start-screen') },
        { label: 'Open Demo Show', click: () => sendMenu('open-demo') },
        { type: 'separator' },
        { label: 'Save', accelerator: 'CmdOrCtrl+S', click: () => sendMenu('save') },
        { label: 'Save As…', accelerator: 'CmdOrCtrl+Shift+S', click: () => sendMenu('save-as') },
        { type: 'separator' },
        { label: 'Open StageM Plot…', click: () => sendMenu('open-plot') },
        { label: 'Save Lighting Template…', click: () => sendMenu('save-rig') },
        { label: 'Load Lighting Template…', click: () => sendMenu('load-rig') },
        { label: 'New Show from Lighting Template…', click: () => sendMenu('new-from-rig') },
        { type: 'separator' },
        { label: 'Add Audio Cues…', accelerator: 'CmdOrCtrl+Shift+A', click: () => sendMenu('add-audio') },
        { type: 'separator' },
        { label: 'Restore from Backup…', click: () => sendMenu('restore-backup') },
        { label: 'Show Backups Folder', click: () => shell.openPath(store.realPath(backupDir())) },
        ...(isMac ? [] : [{ type: 'separator' }, { label: 'Settings…', accelerator: 'CmdOrCtrl+,', registerAccelerator: false, click: () => sendMenu('settings') }, { type: 'separator' }, { role: 'quit' }]),
      ],
    },
    { role: 'editMenu' },
    {
      label: 'Show',
      submenu: [
        { label: 'Panic (stop everything)', accelerator: 'Escape', registerAccelerator: false, click: () => sendMenu('panic') },
        { label: 'Blackout toggle', accelerator: 'CmdOrCtrl+B', click: () => sendMenu('blackout') },
        { label: 'House lights toggle', click: () => sendMenu('house') },
      ],
    },
    { role: 'viewMenu' },
    { role: 'windowMenu' },
    {
      role: 'help',
      submenu: [
        { label: 'How to Use MSP StageQ', accelerator: 'F1', registerAccelerator: false, click: () => sendMenu('help') },
        { label: 'Keyboard Shortcuts', click: () => sendMenu('shortcuts') },
        { label: 'Open Demo Show', click: () => sendMenu('open-demo') },
        { type: 'separator' },
        { label: IS_STORE ? 'Check for Updates in Microsoft Store…' : 'Check for Updates…', click: () => (IS_STORE ? openStoreUpdates() : sendMenu('check-updates')) },
        { label: 'MSP StageQ on GitHub', click: () => shell.openExternal('https://github.com/mastersymp/msp-stage-q') },
        { label: 'Test StageQ…', click: () => sendMenu('test-stageq') },
        { label: 'Report a Bug…', click: () => sendMenu('report-bug') },
        { label: 'Show Log File', click: () => { if (!logger) log('info', 'app', 'log opened'); shell.showItemInFolder(store.realPath(logger.file)); } },
        { label: 'Support StageQ…', click: () => sendMenu('support') },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ---------- IPC ----------

ipcMain.handle('dialog:open-audio', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Add audio files',
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Audio', extensions: ['wav', 'aif', 'aiff', 'mp3', 'm4a', 'aac', 'flac', 'ogg', 'caf'] }],
  });
  if (r.canceled) return [];
  netFiles.trust(...r.filePaths);
  return r.filePaths;
});

// Songs on another computer (src/network-files.js). Everything that touches a path from a show asks this first.
const netFiles = new NetworkFiles(path.join(app.getPath('userData'), 'network-computers.json'), {
  known: async () => (await recent.load()).map((e) => e.path),
  ask: async (servers) => {
    const names = servers.map(showName);
    const one = names.length === 1;
    const r = await dialog.showMessageBox(win, {
      type: 'warning', buttons: ['Connect', "Don't Connect"], defaultId: 1, cancelId: 1, noLink: true,
      message: one ? `This show has songs on another computer, "${names[0]}". Connect to it?` : 'This show has songs on other computers. Connect to them?',
      detail: `${one ? '' : `${names.map((n) => `"${n}"`).join('\n')}\n\n`}Connecting can send your Windows sign-in to ${one ? 'that computer' : 'those computers'}. Only connect if you know ${one ? 'it, such as your own network drive' : 'them all, such as your own network drives'}.\n\nIf you don't connect, those songs show as missing and everything else in the show works. StageQ asks again the next time you open it.`,
    });
    log('info', 'show', `songs on another computer: ${r.response === 0 ? 'connected' : 'not connected'}`);
    return r.response === 0;
  },
});
ipcMain.handle('network:check', (_e, files) => netFiles.check(Array.isArray(files) ? files : []));
ipcMain.on('network:picked', (_e, file) => { netFiles.trust(file); });
const mayRead = async (p) => { if (!(await netFiles.allowed(p))) throw new Error('This file is on another computer that StageQ is not connected to.'); };

ipcMain.handle('file:read', async (_e, filePath) => {
  await mayRead(filePath);
  const buf = await fs.readFile(filePath);
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
});

// Waveform cache (see src/peak-cache.js).
const peakDir = () => path.join(app.getPath('userData'), 'waveforms');
ipcMain.handle('peaks:load', async (_e, p) => ((await netFiles.allowed(p)) ? peakCache.load(peakDir(), p) : null));
ipcMain.handle('peaks:save', async (_e, p, peaks) => ((await netFiles.allowed(p)) ? peakCache.save(peakDir(), p, peaks).catch(() => false) : false));

ipcMain.handle('file:exists', async (_e, filePath) => {
  if (!(await netFiles.allowed(filePath))) return false;
  try { await fs.access(filePath); return true; } catch { return false; }
});

// ---------- Recent shows (start screen, File → Open Recent) ----------

const recent = new RecentShows(path.join(app.getPath('userData'), 'recent-shows.json'));
async function rememberShow(file, data) {
  netFiles.trust(file);
  try { await recent.add(file, data); app.addRecentDocument(file); buildMenu(); } catch (e) { log('warn', 'show', `recent list: ${e.message || e}`); }
}

// Read a show file and find its songs in its show folder. Never throws: a show on a drive
// that was just unplugged comes back as { error, state } for the start screen to explain.
async function readShowFile(file) {
  let text;
  try { text = await fs.readFile(file, 'utf8'); } catch (e) {
    const st = await checkShow(file);
    return { error: e.code === 'ENOENT' || st.state !== 'ok' ? 'not-found' : String(e.message || e), ...st };
  }
  let data;
  try { data = JSON.parse(text); } catch { return { error: 'not-a-show' }; }
  if (!data || data.format !== 'msp-show') return { error: 'not-a-show' };
  netFiles.trust(file); // the person opened it there, so its songs can be there too
  const relinked = await showFolder.relinkFromFolder(data, path.dirname(file), { allowed: (p) => netFiles.allowed(p) }).catch(() => 0);
  return { path: file, data, relinked };
}

ipcMain.handle('show:open', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Open show',
    properties: ['openFile'],
    filters: [{ name: 'MSP StageQ show', extensions: ['stageq', 'mspshow', 'json'] }],
  });
  if (r.canceled || !r.filePaths[0]) return null;
  const res = await readShowFile(r.filePaths[0]);
  if (res.error === 'not-a-show') throw new Error('That file is not an MSP StageQ show, or it is damaged.');
  if (res.error) throw new Error(`Could not open the show: ${res.error}`);
  rememberShow(res.path, res.data);
  return res;
});

ipcMain.handle('show:open-path', async (_e, file) => {
  const res = await readShowFile(String(file || ''));
  if (!res.error) rememberShow(res.path, res.data);
  return res;
});
// The demo show that ships with the app (demo/, built by tools/build-demo.mjs). It opens as an
// untitled show, so the copy inside the app is never saved over; its songs are linked from there.
const demoDir = () => (app.isPackaged ? path.join(process.resourcesPath, 'demo') : path.join(__dirname, 'demo'));
ipcMain.handle('demo:open', async () => {
  const dir = demoDir();
  const data = JSON.parse(await fs.readFile(path.join(dir, 'Demo Show.stageq'), 'utf8'));
  for (const c of data.cues || []) {
    if (c && c.type === 'audio' && c.file && !path.isAbsolute(c.file)) c.file = path.join(dir, c.file);
  }
  delete data.demo;
  log('info', 'show', 'demo show opened');
  return { data, path: null };
});

// The test tones for Help → Test StageQ, by name. The show itself is made in the window (renderer/diagnostic/).
ipcMain.handle('diagnostic:audio', async () => {
  const dir = app.isPackaged ? path.join(process.resourcesPath, 'diagnostic', 'Audio') : path.join(__dirname, 'diagnostic', 'Diagnostic Show', 'Audio');
  log('info', 'show', 'diagnostic show opened');
  return Object.fromEntries((await fs.readdir(dir)).map((f) => [f, path.join(dir, f)]));
});

ipcMain.handle('recent:list', () => recent.list());
ipcMain.handle('recent:remove', async (_e, file) => { await recent.remove(String(file || '')); buildMenu(); return true; });
ipcMain.handle('recent:clear', async () => { await recent.clear(); buildMenu(); return true; });

// A show double-clicked in Finder / Explorer (or dropped on the Dock icon) opens straight away.
const showArg = (args) => args.slice(1).find((a) => /\.(stageq|mspshow)$/i.test(a) && !a.startsWith('-')) || null;
let launchFile = process.platform === 'win32' || process.platform === 'linux' ? showArg(process.argv) : null;
function openFromOutside(file) {
  if (win && !win.isDestroyed() && win.__booted) toWindow('show:open-recent', file);
  else launchFile = file;
}
app.on('open-file', (e, file) => { e.preventDefault(); openFromOutside(file); });
// StageQ was started again while this one is open: come to the front, and open the show if there is one.
app.on('second-instance', (_e, args, cwd) => {
  const arg = showArg(args);
  const file = arg && path.resolve(cwd, arg);
  log('info', 'app', `started again while open${file ? ', with a show' : ''}`);
  if (lettingGo) { // already closing: start again once it's done (an update starts the new version itself)
    if (!updating) app.relaunch({ args: [...process.argv.slice(1).filter((a) => a !== showArg(process.argv)), ...(file ? [file] : [])] });
    return;
  }
  if (win && !win.isDestroyed()) {
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  }
  if (file) openFromOutside(file);
});
ipcMain.handle('app:launch-file', () => { const f = launchFile; launchFile = null; if (win) win.__booted = true; return f; });

ipcMain.handle('show:save', async (_e, { filePath, data, saveAs }) => {
  let target = filePath;
  let moveAudio = false; // only on the first save into a folder; later saves always copy
  if (target && !saveAs && !(await fs.access(path.dirname(target)).then(() => true, () => false))) {
    const st = await checkShow(target);
    throw new Error(st.state === 'drive'
      ? `the drive "${st.drive}" isn't connected. Plug it in and save again, or use Save As to save somewhere else.`
      : 'the show\'s folder isn\'t there any more (moved, renamed or on a drive that isn\'t connected). Use Save As to save somewhere else.');
  }
  if (!target || saveAs) {
    // A new show gets its own folder, with the show file and an Audio folder inside.
    const r = await dialog.showSaveDialog(win, {
      title: 'Save show',
      message: 'StageQ makes a folder with this name for the show and its audio.',
      nameFieldLabel: 'Show name:',
      defaultPath: target ? path.join(path.dirname(path.dirname(target)), path.basename(target))
        : path.join(app.getPath('documents'), `${String(data.name || 'Untitled').replace(/[\\/:*?"<>|]/g, '-')}.stageq`),
      filters: [{ name: 'MSP StageQ show', extensions: ['stageq'] }],
    });
    if (r.canceled || !r.filePath) return null;
    target = showFolder.projectPath(r.filePath);
    const m = await dialog.showMessageBox(win, {
      type: 'question',
      buttons: ['Copy Audio to Folder', 'Move Audio to Folder', 'Save Project Only', 'Cancel'],
      defaultId: 0, cancelId: 3,
      message: `Save "${path.basename(target, '.stageq')}" in its own show folder. What about the audio?`,
      detail: 'Copy Audio puts a copy of every song in the show folder\'s Audio folder. Your originals stay where they are.\n\n'
        + 'Move Audio moves the songs into that Audio folder, so any other show that uses the same files will need them found again.\n\n'
        + 'Save Project Only leaves the songs where they are and links to them.\n\n'
        + 'With Copy or Move, songs you add later are copied in when you save.',
    });
    if (m.response === 3) return null;
    if (target !== filePath && (await fs.access(target).then(() => true, () => false))) {
      const c = await dialog.showMessageBox(win, {
        type: 'warning', buttons: ['Replace', 'Cancel'], defaultId: 1, cancelId: 1,
        message: `"${path.basename(target)}" already exists in the folder "${path.basename(path.dirname(target))}". Replace it?`,
      });
      if (c.response !== 0) return null;
    }
    await fs.mkdir(path.dirname(target), { recursive: true });
    data.audioFolder = m.response === 2 ? false : (m.response === 1 ? 'move' : 'copy');
    moveAudio = m.response === 1;
  }
  // A show saved with its audio keeps its Audio folder complete: songs added since are copied in too.
  let audio = null;
  if (data.audioFolder) {
    audio = await showFolder.collectAudio(data, path.dirname(target), (done, total, name) => {
      toWindow('show:copy-progress', { done, total, name, moving: moveAudio });
    }, { move: moveAudio, allowed: (p) => netFiles.allowed(p) });
    audio.moved = moveAudio;
    showFolder.applyMap(data, audio.map);
    if (audio.copied || audio.missing.length) log('info', 'show', `audio folder: ${audio.copied} ${moveAudio ? 'moved' : 'copied'}, ${audio.reused} already there, ${audio.missing.length} missing`);
  }
  // Write to a temp file then rename, so a crash mid-save never leaves a half-written show.
  const tmp = `${target}.saving`;
  await fs.writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
  await fs.rename(tmp, target);
  rememberShow(target, data);
  return { path: target, audio, audioFolder: data.audioFolder || false };
});

// Lighting templates (renderer/rig-template.js): the patch, stage and looks on their own.
// Saved as .stageqlx; templates from 1.13.0 and earlier are .stageqlights and still open.
const profiles = new UserProfiles(path.join(app.getPath('userData'), 'user-profiles.json'), log);
ipcMain.handle('profiles:load', () => profiles.load());
ipcMain.handle('profiles:save', (_e, lights) => profiles.save(lights));

ipcMain.handle('rig:save', async (_e, { data, name }) => {
  const r = await dialog.showSaveDialog(win, {
    title: 'Save lighting template',
    message: 'Saves the patch, stage layout, scenes, chases, effects and live page, so you can load them into other shows.',
    defaultPath: path.join(app.getPath('documents'), `${String(name || 'Lighting').replace(/[\\/:*?"<>|]/g, '-')}.stageqlx`),
    filters: [{ name: 'MSP StageQ lighting template', extensions: ['stageqlx'] }],
  });
  if (r.canceled || !r.filePath) return null;
  const tmp = `${r.filePath}.saving`;
  await fs.writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
  await fs.rename(tmp, r.filePath);
  log('info', 'show', `lighting template saved: ${path.basename(r.filePath)}`);
  return { path: r.filePath };
});

const MAX_RIG_BYTES = 60e6; // a big plot with a photo is 1 or 2 MB
ipcMain.handle('rig:open', async (_e, plot) => {
  const r = await dialog.showOpenDialog(win, {
    title: plot ? 'Open a StageM plot' : 'Load lighting template',
    properties: ['openFile'],
    filters: [{ name: plot ? 'StageQ file from MSP StageM' : 'MSP StageQ lighting template', extensions: ['stageqlx', 'stageqlights', 'json'] }],
  });
  if (r.canceled || !r.filePaths[0]) return null;
  let data;
  try {
    if ((await fs.stat(r.filePaths[0])).size > MAX_RIG_BYTES) return { path: r.filePaths[0], data: null, error: 'This file is too big to be a plot or a lighting template.' };
    data = JSON.parse(await fs.readFile(r.filePaths[0], 'utf8'));
  } catch { data = null; }
  return { path: r.filePaths[0], data };
});

ipcMain.handle('rig:confirm-replace', async (_e, { name, what, plotDetail }) => {
  if (plotDetail) {
    const p = await dialog.showMessageBox(win, { type: 'question', buttons: ['Open Plot', 'Cancel'], defaultId: 0, cancelId: 1, message: `Open the StageM plot "${name}" in this show?`, detail: plotDetail });
    return p.response === 0;
  }
  const r = await dialog.showMessageBox(win, {
    type: 'question', buttons: ['Load Template', 'Cancel'], defaultId: 0, cancelId: 1,
    message: `Load "${name}" into this show?`,
    detail: `This show's fixtures and stage layout will be replaced by the template's (${what}). The template's scenes, chases and effects are added to this show's (older copies from the same template are updated). Audio cues and their timelines are kept.\n\nThe look that is on now is cleared, so lights can go dark until a cue or a Live button sets them.\n\nYou can undo this with Undo (Cmd/Ctrl+Z).`,
  });
  return r.response === 0;
});

ipcMain.handle('show:confirm-stop', async () => {
  const r = await dialog.showMessageBox(win, {
    type: 'warning', buttons: ['Open and Stop Playing', 'Cancel'], defaultId: 1, cancelId: 1,
    message: 'A cue is still playing. Open another show anyway?',
    detail: 'Opening a show stops everything that is playing in this one.',
  });
  return r.response === 0;
});
// Another show while DMX is going out: the demo or a new show would reach the real lights, and any show makes them go dark.
ipcMain.handle('show:confirm-real-lights', async (_e, { demo, dark, playing, output }) => {
  if (dark) { // another show, while lights are on
    const d = await dialog.showMessageBox(win, {
      type: 'warning', buttons: ['Open Show', 'Cancel'], defaultId: 1, cancelId: 1,
      message: 'Your real lights will go dark. Open the other show?',
      detail: `DMX is connected (${output}).\n\nThe lights that are on now go dark, and moving heads go to their zero position, until a cue or a Live button in the other show sets them.${playing ? ' Everything that is playing stops.' : ''}\n\nTo keep some light on stage, choose Cancel and turn on House lights first. They stay on for the lights in the other show.`,
    });
    return d.response === 0;
  }
  const r = await dialog.showMessageBox(win, {
    type: 'warning', buttons: [demo ? 'Open Demo Show' : 'Make New Show', 'Cancel'], defaultId: 1, cancelId: 1,
    message: demo ? 'The demo will play on your real lights. Open it?' : 'Your real lights will follow the new show. Make one?',
    detail: `DMX is connected (${output}) and stays connected.\n\n`
      + (demo ? 'Your lights go dark when it opens. The demo is made for other lights, so once you play it yours may flash, change colour or move.' : 'They go dark now, and then follow whatever you add to the new show.')
      + '\n\nTo leave your lights out of it, choose Cancel, click the DMX status at the top of the window and choose Disconnect.',
  });
  return r.response === 0;
});
ipcMain.handle('show:confirm-discard', async () => {
  const r = await dialog.showMessageBox(win, {
    type: 'warning',
    buttons: ['Save', "Don't Save", 'Cancel'],
    defaultId: 0,
    cancelId: 2,
    message: 'Save changes to this show?',
  });
  return ['save', 'discard', 'cancel'][r.response];
});

ipcMain.on('app:force-close', () => {
  if (win) { win.__forceClose = true; win.close(); }
});

ipcMain.handle('dmx:list-ports', async () => dmx.portsToShow(await DmxOutputManager.listSerialPorts()));
// While DMX is going out, stop macOS App Nap (and system sleep) from slowing the
// app down when its window is hidden or in the background, so looks, chases and
// effects keep running on the rig.
let keepAwakeId = null;
function keepRunning(on) {
  if (on && keepAwakeId == null) keepAwakeId = powerSaveBlocker.start('prevent-app-suspension');
  if (!on && keepAwakeId != null) { powerSaveBlocker.stop(keepAwakeId); keepAwakeId = null; }
}
ipcMain.handle('dmx:configure', async (_e, config) => {
  const res = await dmx.configure(config);
  log(res.connected || res.type === 'none' ? 'info' : 'warn', 'dmx', dmxLogLine(res));
  keepRunning(res.type !== 'none');
  return res;
});
ipcMain.handle('dmx:status', () => dmx.status());
ipcMain.handle('dmx:disconnect', () => { log('info', 'dmx', 'disconnected by hand'); return dmx.disconnect(); });
// Notice a USB interface being unplugged / plugged back in, and reconnect by itself.
dmx.startWatch((st) => {
  log(st.connected ? 'info' : 'warn', 'dmx', st.connected ? `${dmxLogLine(st)} (reconnected)` : dmxLogLine(st));
  toWindow('dmx:status-changed', st);
});

// Windows can take a while to tell an interface's name: show it when it comes in.
DmxOutputManager.namesFound = async () => {
  const st = await dmx.updateNames();
  toWindow('dmx:status-changed', { ...st, newNames: true });
};

// ---------- Log + bug reports ----------
ipcMain.on('log:write', (_e, level, area, msg) => {
  if (!['info', 'warn', 'error'].includes(level)) return;
  log(level, `window ${String(area || '').slice(0, 20)}`.trim(), String(msg || '').slice(0, 2000));
});
ipcMain.handle('log:path', () => { log('info', 'app', 'log opened'); return logger.file; });
ipcMain.handle('log:reveal', () => { if (!logger) log('info', 'app', 'log opened'); shell.showItemInFolder(store.realPath(logger.file)); });
function bugInfo(dmxText) { return { version: app.getVersion(), os: osName(), arch: process.arch, dmx: dmxText || dmxLogLine(dmx.status()) }; }
// Where reports go: MSP's Google Apps Script web app. While developing / testing (not packaged),
// MSP_BUG_URL can point at a local test server.
function bugUrl() {
  const dev = !app.isPackaged && process.env.MSP_BUG_URL;
  const url = dev || bugReport.BUG_REPORT_URL;
  return bugReport.isAllowedUrl(url, { allowLocal: !!dev }) ? url : '';
}
// A random id for this computer, so the inbox can limit how many reports one computer sends.
function installId() {
  const f = path.join(app.getPath('userData'), 'install-id');
  try { return require('fs').readFileSync(f, 'utf8').trim(); } catch { /* new */ }
  const id = require('crypto').randomBytes(8).toString('hex');
  try { require('fs').writeFileSync(f, id); } catch { /* ignore */ }
  return id;
}
ipcMain.handle('bug:preview', (_e, { what, includeLog, dmx: dmxText, contact } = {}) => {
  if (!logger) log('info', 'app', 'bug report opened');
  return { text: bugReport.buildReport({ what, contact, info: bugInfo(dmxText), logLines: logger.tail(80), includeLog: includeLog !== false }), canSend: !!bugUrl() };
});
// Sends the report the person has just looked at. Only when they press Send.
let lastBugSend = 0;
ipcMain.handle('bug:send', async (_e, { what, includeLog, dmx: dmxText, contact } = {}) => {
  const url = bugUrl();
  if (!url) return { ok: false, error: 'Sending reports isn\'t set up in this version yet.' };
  if (Date.now() - lastBugSend < 15000) return { ok: false, error: 'Just sent one. Wait a few seconds before sending another.' };
  lastBugSend = Date.now();
  if (!logger) log('info', 'app', 'bug report opened');
  const info = bugInfo(dmxText);
  const report = bugReport.buildReport({ what, contact, info, logLines: logger.tail(80), includeLog: includeLog !== false });
  const res = await bugReport.sendReport(net.fetch, url, bugReport.payload({ report, what, contact, info, install: installId() }));
  log(res.ok ? 'info' : 'warn', 'app', res.ok ? 'bug report sent' : `bug report not sent: ${res.error}`);
  if (!res.ok) lastBugSend = 0;
  return res;
});
ipcMain.handle('bug:copy', (_e, report) => { clipboard.writeText(String(report || '')); return true; });
// ---------- Counting computers that use StageQ (src/usage-count.js) ----------
// Only the installed app counts. While developing / testing, MSP_USAGE_URL can point at a local test server.
function usageUrl() {
  if (IS_TEST) return '';
  const dev = !app.isPackaged && process.env.MSP_USAGE_URL;
  const url = app.isPackaged ? bugReport.BUG_REPORT_URL : dev;
  return bugReport.isAllowedUrl(url, { allowLocal: !!dev }) ? url : '';
}
const usage = new UsageCount(path.join(app.getPath('userData'), 'usage-count.json'));
// No cookies: Google would otherwise be able to recognise the computer by them.
const fetchNoCookies = (url, opts) => net.fetch(url, { ...opts, credentials: 'omit' });
ipcMain.handle('usage:available', () => !!usageUrl());
ipcMain.handle('usage:ping', () => (usageUrl() ? usage.ping({ fetchFn: fetchNoCookies, url: usageUrl(), version: app.getVersion() }) : 'off'));
ipcMain.handle('usage:off', () => usage.off());

ipcMain.on('dmx:frame', (_e, data) => dmx.setFrame(data));

ipcMain.handle('shell:reveal', async (_e, p) => { if (await netFiles.allowed(p)) shell.showItemInFolder(p); });

// Only our own download page / repo can be opened from the renderer.
// Donation links (PayPal), shown under Help → Support StageQ.
const SUPPORT_LINKS = ['https://paypal.me/OJSymister', 'https://paypal.me/OSymister'];
ipcMain.handle('shell:open-external', (_e, url) => {
  if (typeof url === 'string' && /^https:\/\/(mastersymp\.github\.io\/msp-stage-q|github\.com\/mastersymp\/msp-stage-q)(\/|$)/.test(url)) return shell.openExternal(url);
  if (SUPPORT_LINKS.includes(url)) return shell.openExternal(url);
  return false;
});

// ---------- Backups ----------

function backupDir() { return path.join(app.getPath('userData'), 'Backups'); }
const KEEP_BACKUPS = 30;

ipcMain.handle('backup:write', async (_e, { name, data }) => {
  const dir = backupDir();
  await fs.mkdir(dir, { recursive: true });
  const safe = String(name || 'Untitled').replace(/[^\w\- .()&]+/g, '_').slice(0, 80) || 'Untitled';
  const d = new Date();
  const p2 = (n) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}-${p2(d.getMinutes())}-${p2(d.getSeconds())}`;
  const file = path.join(dir, `${safe} ${stamp}.stageq`);
  await fs.writeFile(file, JSON.stringify(data), 'utf8');
  // keep the newest KEEP_BACKUPS for this show
  const mine = (await fs.readdir(dir)).filter((f) => f.startsWith(`${safe} `) && f.endsWith('.stageq')).sort();
  for (const old of mine.slice(0, Math.max(0, mine.length - KEEP_BACKUPS))) await fs.unlink(path.join(dir, old)).catch(() => {});
  return file;
});

ipcMain.handle('backup:open', async () => {
  const dir = backupDir();
  await fs.mkdir(dir, { recursive: true });
  const r = await dialog.showOpenDialog(win, {
    title: 'Restore from backup', defaultPath: dir, properties: ['openFile'],
    filters: [{ name: 'MSP StageQ show', extensions: ['stageq', 'mspshow', 'json'] }],
  });
  if (r.canceled || !r.filePaths[0]) return null;
  return { path: r.filePaths[0], data: JSON.parse(await fs.readFile(r.filePaths[0], 'utf8')) };
});
ipcMain.handle('backup:dir', () => backupDir());

// Latest release info for the in-app update alert (fetched here so the page's CSP stays closed).
ipcMain.handle('update:open-store', () => IS_STORE && openStoreUpdates());
ipcMain.handle('update:latest', async (_e, beta) => {
  if (IS_STORE) return { error: 'The Microsoft Store updates this version.' };
  if (IS_TEST) return { error: 'The test version does not update.' };
  try {
    const { release, stable, newest } = await updater.findRelease(net, !!beta);
    return { tag_name: release.tag_name, html_url: release.html_url, prerelease: !!release.prerelease, stable: stable.tag_name, newestBeta: newest && newest.prerelease ? { tag_name: newest.tag_name, html_url: newest.html_url } : null };
  } catch (e) { return { error: String(e && e.message || e) }; }
});
ipcMain.handle('backup:reveal', () => shell.openPath(store.realPath(backupDir())));

// In-app update: download the new version (no quarantine, so no Terminal step on a Mac),
// then quit and let the new version take this one's place and start.
let updating = false;
ipcMain.handle('update:install', async (e, beta) => {
  if (IS_STORE) return { error: 'The Microsoft Store updates this version.' };
  if (IS_TEST) return { error: 'The test version does not update.' };
  if (updating) return { error: 'An update is already downloading.' };
  updating = true;
  try {
    const u = await updater.prepareUpdate({
      net, currentVersion: app.getVersion(), exePath: app.getPath('exe'), isPackaged: app.isPackaged, beta: !!beta,
      onProgress: (p) => { try { e.sender.send('update:progress', p); } catch { /* */ } },
    });
    log('info', 'update', `installing ${u.version} (from ${app.getVersion()})`);
    u.start();
    setTimeout(() => { if (win) win.__forceClose = true; app.quit(); }, 400);
    return { ok: true, version: u.version };
  } catch (err) {
    updating = false;
    log('error', 'update', `install failed: ${(err && err.message) || err}`);
    return { error: String((err && err.message) || err) };
  }
});

// ---------- Remote control (tablet / phone over WiFi or LAN) ----------

const remote = new RemoteServer({
  dir: path.join(__dirname, 'remote'),
  stageDir: path.join(__dirname, 'renderer'),
  log: (level, msg) => log(level, 'remote', msg),
  onCommand: (cmd, from, id) => { toWindow('remote:cmd', cmd, from, id); },
  onClients: (clients, change) => { toWindow('remote:clients', clients, change || null); },
});
let remoteAddr = ''; // address the QR code uses (picked in Settings)
async function remoteStatus() {
  const st = remote.status(remoteAddr);
  st.qr = st.urls[0] ? await QRCode.toDataURL(`${st.urls[0]}?pin=${st.pin}`, { margin: 1, width: 240 }).catch(() => '') : '';
  return st;
}
ipcMain.handle('remote:start', async (_e, opts) => { remoteAddr = String(opts?.addr || ''); await remote.start(opts || {}); return remoteStatus(); });
ipcMain.handle('remote:stop', async () => { await remote.stop(); return remoteStatus(); });
ipcMain.handle('remote:status', (_e, addr) => { if (typeof addr === 'string') remoteAddr = addr; return remoteStatus(); });
ipcMain.on('remote:state', (_e, json, kind) => remote.setState(json, kind));

ipcMain.handle('show:read', async (_e, p) => {
  const res = await readShowFile(String(p || ''));
  return res.error ? null : res.data;
});

// ---------- App lifecycle ----------

// Audio devices (output list + timecode input) and MIDI input/MSC.
const ALLOWED_PERMISSIONS = new Set(['media', 'speaker-selection', 'midi', 'midiSysex']);

app.whenReady().then(() => {
  log('info', 'app', `MSP StageQ ${app.getVersion()} started on ${osName()} ${process.arch}, Electron ${process.versions.electron}`);
  app.on('child-process-gone', (_e, d) => { if (d.reason !== 'clean-exit') log('error', 'crash', `${d.type} process stopped: ${d.reason}`); });
  session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => {
    cb(ALLOWED_PERMISSIONS.has(permission));
  });
  // The window itself never fetches anything from another computer either (a picture or colour in a show could name one).
  if (netFiles.on) {
    const own = serverOf(__dirname);
    session.defaultSession.webRequest.onBeforeRequest({ urls: ['file://*/*'] }, (d, cb) => cb({ cancel: isForeignUrl(d.url, own) }));
  }
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => ALLOWED_PERMISSIONS.has(permission));
  app.setAboutPanelOptions({
    applicationName: 'MSP StageQ',
    applicationVersion: app.getVersion(),
    copyright: 'MasterSym Productions',
    iconPath: path.join(__dirname, 'renderer', 'brand', 'icon-256.png'),
  });
  recent.load().catch(() => {}).then(() => buildMenu());
  buildMenu();
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => app.quit());

// Every way of quitting (closing the window, Quit, an update) comes through here. Hold it until the
// DMX interfaces are let go: quitting while the USB code is still busy crashes on the way out.
let lettingGo = false, letGo = false;
app.on('will-quit', (e) => {
  if (letGo) return;
  e.preventDefault();
  if (lettingGo) return;
  lettingGo = true;
  remote.stop();
  // Not straight away: with nothing to let go of, this quit is still being called off, and asking
  // again before that's done is ignored (the app would stay open with no window).
  dmx.shutdown().catch(() => {}).then(() => setTimeout(() => { letGo = true; app.quit(); }, 20));
});

app.on('before-quit', () => {
  if (win) win.__forceClose = win.__forceClose || false;
});
