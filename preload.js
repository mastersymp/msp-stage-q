'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');

const verArg = process.argv.find((a) => a.startsWith('--msp-version='));

contextBridge.exposeInMainWorld('msp', {
  version: verArg ? verArg.split('=')[1] : '',
  openAudioDialog: () => ipcRenderer.invoke('dialog:open-audio'),
  readFile: (p) => ipcRenderer.invoke('file:read', p),
  loadPeaks: (p) => ipcRenderer.invoke('peaks:load', p),
  savePeaks: (p, peaks) => ipcRenderer.invoke('peaks:save', p, peaks),
  fileExists: (p) => ipcRenderer.invoke('file:exists', p),
  openShow: () => ipcRenderer.invoke('show:open'),
  saveShow: (filePath, data, saveAs, withAudio) => ipcRenderer.invoke('show:save', { filePath, data, saveAs, withAudio }),
  onCopyProgress: (fn) => ipcRenderer.on('show:copy-progress', (_e, p) => fn(p)),
  confirmDiscard: () => ipcRenderer.invoke('show:confirm-discard'),
  forceClose: () => ipcRenderer.send('app:force-close'),
  listSerialPorts: () => ipcRenderer.invoke('dmx:list-ports'),
  configureDmx: (cfg) => ipcRenderer.invoke('dmx:configure', cfg),
  dmxStatus: () => ipcRenderer.invoke('dmx:status'),
  dmxDisconnect: () => ipcRenderer.invoke('dmx:disconnect'),
  log: (level, area, msg) => ipcRenderer.send('log:write', level, area, msg),
  revealLog: () => ipcRenderer.invoke('log:reveal'),
  bugPreview: (opts) => ipcRenderer.invoke('bug:preview', opts),
  bugSend: (opts) => ipcRenderer.invoke('bug:send', opts),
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
  latestRelease: () => ipcRenderer.invoke('update:latest'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  onUpdateProgress: (fn) => ipcRenderer.on('update:progress', (_e, p) => fn(p)),
  remoteStart: (opts) => ipcRenderer.invoke('remote:start', opts),
  remoteStop: () => ipcRenderer.invoke('remote:stop'),
  remoteStatus: (addr) => ipcRenderer.invoke('remote:status', addr),
  remoteState: (json, kind) => ipcRenderer.send('remote:state', json, kind),
  onRemoteCmd: (fn) => ipcRenderer.on('remote:cmd', (_e, cmd, from) => fn(cmd, from)),
  onRemoteClients: (fn) => ipcRenderer.on('remote:clients', (_e, clients, change) => fn(clients, change)),
  onMenu: (fn) => ipcRenderer.on('menu', (_e, cmd) => fn(cmd)),
  pathForFile: (file) => {
    try { return webUtils.getPathForFile(file); } catch { return ''; }
  },
});
