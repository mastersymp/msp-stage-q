// Does StageQ really quit? xvfb-run node_modules/.bin/electron --no-sandbox test/quit.js
// Run it with nothing connected (the default) and with QUIT_USB=/dev/... for a USB interface.
// Prints "quit ok" and exits 0; exits 1 if the app is still there after 6 seconds.
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'msp-quit-')));
const usb = process.env.QUIT_USB;
const { DmxOutputManager } = require('../src/dmx-output');
if (usb) DmxOutputManager.listSerialPorts = async () => [{ path: usb, name: 'Test', serialNumber: '1' }];
require('../main.js');
app.on('quit', () => console.log('quit ok'));

app.whenReady().then(() => setTimeout(async () => {
  const win = BrowserWindow.getAllWindows()[0];
  if (usb) await win.webContents.executeJavaScript(`window.msp.configureDmx({ outputs: [{ type: 'enttec', serialPath: ${JSON.stringify(usb)} }], rateHz: 40 })`);
  setTimeout(() => { console.log('still running 6 s after quitting'); process.exit(1); }, 6000);
  win.__forceClose = true; // as an in-app update does
  app.quit();
}, 2500));
