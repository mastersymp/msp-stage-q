'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');

const verArg = process.argv.find((a) => a.startsWith('--msp-version='));
const stableArg = process.argv.find((a) => a.startsWith('--msp-stable='));

contextBridge.exposeInMainWorld('msp', {
  version: verArg ? verArg.split('=')[1] : '',
  stableVersion: stableArg ? stableArg.split('=')[1] : '', // the stable version when this one was built
  store: process.argv.includes('--msp-store'), // the Microsoft Store version
  test: process.argv.includes('--msp-test'), // the separate test version
  openStoreUpdates: () => ipcRenderer.invoke('update:open-store'),
  openAudioDialog: () => ipcRenderer.invoke('dialog:open-audio'),
  readFile: (p) => ipcRenderer.invoke('file:read', p),
  loadPeaks: (p) => ipcRenderer.invoke('peaks:load', p),
  savePeaks: (p, peaks) => ipcRenderer.invoke('peaks:save', p, peaks),
  checkNetwork: (files) => ipcRenderer.invoke('network:check', files),
  fileExists: (p) => ipcRenderer.invoke('file:exists', p),
  openShow: () => ipcRenderer.invoke('show:open'),
  openShowPath: (p) => ipcRenderer.invoke('show:open-path', p),
  openDemo: () => ipcRenderer.invoke('demo:open'),
  diagnosticAudio: () => ipcRenderer.invoke('diagnostic:audio'),
  recentShows: () => ipcRenderer.invoke('recent:list'),
  removeRecent: (p) => ipcRenderer.invoke('recent:remove', p),
  clearRecent: () => ipcRenderer.invoke('recent:clear'),
  launchFile: () => ipcRenderer.invoke('app:launch-file'),
  onOpenRecent: (fn) => ipcRenderer.on('show:open-recent', (_e, p) => fn(p)),
  onRecentChanged: (fn) => ipcRenderer.on('recent:changed', () => fn()),
  saveShow: (filePath, data, saveAs) => ipcRenderer.invoke('show:save', { filePath, data, saveAs }),
  onCopyProgress: (fn) => ipcRenderer.on('show:copy-progress', (_e, p) => fn(p)),
  loadProfiles: () => ipcRenderer.invoke('profiles:load'),
  saveProfiles: (lights) => ipcRenderer.invoke('profiles:save', lights),
  saveRig: (data, name) => ipcRenderer.invoke('rig:save', { data, name }),
  openRig: (plot) => ipcRenderer.invoke('rig:open', !!plot),
  confirmRigReplace: (name, what, plotDetail) => ipcRenderer.invoke('rig:confirm-replace', { name, what, plotDetail }),
  confirmDiscard: () => ipcRenderer.invoke('show:confirm-discard'),
  confirmRealLights: (what) => ipcRenderer.invoke('show:confirm-real-lights', what),
  confirmStop: () => ipcRenderer.invoke('show:confirm-stop'),
  forceClose: () => ipcRenderer.send('app:force-close'),
  listSerialPorts: () => ipcRenderer.invoke('dmx:list-ports'),
  configureDmx: (cfg) => ipcRenderer.invoke('dmx:configure', cfg),
  dmxStatus: () => ipcRenderer.invoke('dmx:status'),
  dmxDisconnect: () => ipcRenderer.invoke('dmx:disconnect'),
  log: (level, area, msg) => ipcRenderer.send('log:write', level, area, msg),
  revealLog: () => ipcRenderer.invoke('log:reveal'),
  bugPreview: (opts) => ipcRenderer.invoke('bug:preview', opts),
  bugSend: (opts) => ipcRenderer.invoke('bug:send', opts),
  usageAvailable: () => ipcRenderer.invoke('usage:available'),
  usagePing: () => ipcRenderer.invoke('usage:ping'),
  usageOff: () => ipcRenderer.invoke('usage:off'),
  bugCopy: (report) => ipcRenderer.invoke('bug:copy', report),
  onDmxStatus: (cb) => ipcRenderer.on('dmx:status-changed', (_e, st) => cb(st)),
  sendDmxFrame: (u8) => ipcRenderer.send('dmx:frame', u8),
  reveal: (p) => ipcRenderer.invoke('shell:reveal', p),
  openExternal: (url) => ipcRenderer.invoke('shell:open-external', url),
  writeBackup: (name, data) => ipcRenderer.invoke('backup:write', { name, data }),
  openBackup: () => ipcRenderer.invoke('backup:open'),
  backupDir: () => ipcRenderer.invoke('backup:dir'),
  revealBackups: () => ipcRenderer.invoke('backup:reveal'),
  readShow: (p) => ipcRenderer.invoke('show:read', p),
  latestRelease: (beta) => ipcRenderer.invoke('update:latest', beta),
  installUpdate: (beta) => ipcRenderer.invoke('update:install', beta),
  onUpdateProgress: (fn) => ipcRenderer.on('update:progress', (_e, p) => fn(p)),
  remoteStart: (opts) => ipcRenderer.invoke('remote:start', opts),
  remoteStop: () => ipcRenderer.invoke('remote:stop'),
  remoteStatus: (addr) => ipcRenderer.invoke('remote:status', addr),
  remoteState: (json, kind) => ipcRenderer.send('remote:state', json, kind),
  onRemoteCmd: (fn) => ipcRenderer.on('remote:cmd', (_e, cmd, from, id) => fn(cmd, from, id)),
  onRemoteClients: (fn) => ipcRenderer.on('remote:clients', (_e, clients, change) => fn(clients, change)),
  onMenu: (fn) => ipcRenderer.on('menu', (_e, cmd) => fn(cmd)),
  pathForFile: (file) => {
    try {
      const p = webUtils.getPathForFile(file);
      if (p) ipcRenderer.send('network:picked', p); // dropped here by the person (src/network-files.js)
      return p;
    } catch { return ''; }
  },
});
