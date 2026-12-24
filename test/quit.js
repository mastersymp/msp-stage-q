// Does StageQ really quit? xvfb-run node_modules/.bin/electron --no-sandbox test/quit.js
// Run it with nothing connected (the default) and with QUIT_USB=/dev/... for a USB interface.
// QUIT_REMOTE=stop has the phone remote on, and a phone connected, when StageQ closes.
// QUIT_REMOTE=late has the phone leave, press GO and join just after the window has closed.
// Prints "quit ok" and exits 0; exits 1 if the app is still there after 6 seconds, or if
// anything went wrong on the way out (an error in StageQ's log).
const { app, BrowserWindow } = require('electron');
const WebSocket = require('ws');
const path = require('path');
const fs = require('fs');
const os = require('os');

app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'msp-quit-')));
const usb = process.env.QUIT_USB;
const { DmxOutputManager } = require('../src/dmx-output');
if (usb) DmxOutputManager.listSerialPorts = async () => [{ path: usb, name: 'Test', serialNumber: '1' }];
require('../main.js');
const remoteMode = process.env.QUIT_REMOTE || '';
app.on('quit', () => {
  const log = fs.readdirSync(path.join(app.getPath('userData'), 'logs')).map((f) => fs.readFileSync(path.join(app.getPath('userData'), 'logs', f), 'utf8')).join('');
  const errors = log.split('\n').filter((l) => / ERROR /.test(l));
  if (errors.length) { console.log(`errors while quitting:\n${errors.join('\n')}`); process.exit(1); }
  console.log('quit ok');
});
const PIN = '12345678';
const phone = (port, name) => new Promise((resolve, reject) => {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  ws.on('open', () => ws.send(JSON.stringify({ t: 'hello', pin: PIN, name })));
  ws.on('message', (d) => { if (JSON.parse(String(d)).t === 'welcome') resolve(ws); });
  ws.on('error', reject);
});

app.whenReady().then(() => setTimeout(async () => {
  const win = BrowserWindow.getAllWindows()[0];
  if (usb) await win.webContents.executeJavaScript(`window.msp.configureDmx({ outputs: [{ type: 'enttec', serialPath: ${JSON.stringify(usb)} }], rateHz: 40 })`);
  if (remoteMode) {
    const { port } = await win.webContents.executeJavaScript(`window.msp.remoteStart({ port: 0, pin: '${PIN}' })`);
    const leaver = await phone(port, 'Leaver');
    const presser = await phone(port, 'Presser');
    if (remoteMode === 'late') {
      // Hold the quit open for a second, as letting go of a USB interface can.
      const { DmxRig } = require('../src/dmx-rig');
      const { RemoteServer } = require('../src/remote-server');
      const { shutdown } = DmxRig.prototype;
      DmxRig.prototype.shutdown = async function () { await new Promise((r) => setTimeout(r, 1000)); return shutdown.call(this); };
      const { stop } = RemoteServer.prototype;
      RemoteServer.prototype.stop = async function () { await new Promise((r) => setTimeout(r, 500)); return stop.call(this); };
      win.on('closed', () => { leaver.close(); presser.send(JSON.stringify({ t: 'cmd', cmd: 'go' })); phone(port, 'Joiner').catch(() => {}); });
    }
  }
  setTimeout(() => { console.log('still running 6 s after quitting'); process.exit(1); }, 6000);
  win.__forceClose = true; // as an in-app update does
  app.quit();
}, 2500));
