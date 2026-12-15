// StageQ GO: when the app runs as a web app (iPad / Android home screen) there is
// no Electron, so this file stands in for preload.js. Audio files and shows are kept in the
// browser's own storage (IndexedDB) on the tablet, so the app works with no network.
// Lighting, DMX and the desktop-only bits are switched off (the page gets class "web").

const WEB_VERSION = '__STAGEQ_VERSION__';

if (!window.msp) {
  const DB_NAME = 'stageq';
  let dbp = null;
  const db = () => dbp || (dbp = new Promise((resolve, reject) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('files'); r.result.createObjectStore('kv'); };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  }));
  const tx = async (store, mode, fn) => {
    const d = await db();
    return new Promise((resolve, reject) => {
      const t = d.transaction(store, mode);
      const req = fn(t.objectStore(store));
      t.oncomplete = () => resolve(req && req.result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  };
  const put = (store, key, val) => tx(store, 'readwrite', (s) => s.put(val, key));
  const get = (store, key) => tx(store, 'readonly', (s) => s.get(key));
  const del = (store, key) => tx(store, 'readwrite', (s) => s.delete(key));
  const keys = (store) => tx(store, 'readonly', (s) => s.getAllKeys());

  // iPad / iPhone: play like a music app, so the silent (ring/mute) switch doesn't mute the show.
  // Safari 16.4+ has the Audio Session API; older ones need an <audio> element playing (silence)
  // to switch the sound over to the "playback" channel. Done on the first touch.
  const IS_IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && 'ontouchend' in document);
  const hasSession = !!(navigator.audioSession && 'type' in navigator.audioSession);
  try { if (hasSession) navigator.audioSession.type = 'playback'; } catch { /* */ }
  let silentEl = null;
  function silentWavUrl() {
    const sr = 8000, n = sr; // 1 s of silence
    const buf = new ArrayBuffer(44 + n * 2); const v = new DataView(buf);
    const w = (o, str) => { for (let i = 0; i < str.length; i++) v.setUint8(o + i, str.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
    return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
  }
  function unmuteIOS() {
    try { if (hasSession) navigator.audioSession.type = 'playback'; } catch { /* */ }
    if (!IS_IOS || silentEl) return;
    silentEl = document.createElement('audio');
    silentEl.setAttribute('x-webkit-airplay', 'deny');
    silentEl.setAttribute('playsinline', '');
    silentEl.loop = true;
    silentEl.preload = 'auto';
    silentEl.src = silentWavUrl();
    silentEl.play().catch(() => { silentEl = null; });
  }
  for (const ev of ['touchend', 'pointerdown', 'keydown']) window.addEventListener(ev, unmuteIOS, { capture: true, passive: true });
  // Coming back to the app: iOS may have paused the silent player.
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && silentEl && silentEl.paused) silentEl.play().catch(() => {}); });

  // Ask the browser not to clear our storage when space runs low.
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

  const AUDIO_RE = /\.(wav|aiff?|mp3|m4a|aac|flac|ogg|caf|mp4)$/i;
  const SHOW_RE = /\.(stageq|mspshow|json)$/i;
  const baseName = (p) => String(p || '').split(/[\\/]/).pop();
  const memory = new Map(); // path -> File, for files picked this session (before they're stored)

  // A file picker. iPad and Android show their Files app (iCloud Drive, Google Drive, USB...).
  function pick({ accept, multiple }) {
    return new Promise((resolve) => {
      const inp = document.createElement('input');
      inp.type = 'file';
      if (accept) inp.accept = accept;
      inp.multiple = !!multiple;
      inp.style.display = 'none';
      document.body.appendChild(inp);
      let done = false;
      const finish = (files) => { if (done) return; done = true; inp.remove(); resolve(files); };
      inp.addEventListener('change', () => finish([...(inp.files || [])]));
      inp.addEventListener('cancel', () => finish([]));
      inp.click();
    });
  }

  // Keep an audio file on the tablet. Same name + size = same file, so it's stored once.
  async function storeAudio(file) {
    const path = `tablet:/Audio/${file.size}/${file.name}`;
    memory.set(path, file);
    if (!(await get('kv', `has:${path}`))) {
      await put('files', path, file);
      await put('kv', `has:${path}`, { name: file.name, size: file.size, added: Date.now() });
    }
    return path;
  }

  function download(name, text) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }

  // A small in-page dialog (window.prompt / confirm look out of place in a home-screen app).
  function ask({ title, text = '', input = null, buttons }) {
    return new Promise((resolve) => {
      const wrap = document.createElement('div');
      wrap.className = 'web-dlg';
      wrap.innerHTML = `<div class="web-dlg-box"><h3></h3><p></p>${input != null ? '<input type="text" />' : ''}<div class="web-dlg-btns"></div></div>`;
      wrap.querySelector('h3').textContent = title;
      wrap.querySelector('p').textContent = text;
      const field = wrap.querySelector('input');
      if (field) field.value = input;
      const row = wrap.querySelector('.web-dlg-btns');
      for (const [value, label, primary] of buttons) {
        const b = document.createElement('button');
        b.textContent = label;
        if (primary) b.className = 'primary';
        b.onclick = () => { wrap.remove(); resolve(field ? (value ? field.value.trim() : null) : value); };
        row.appendChild(b);
      }
      document.body.appendChild(wrap);
      if (field) { field.focus(); field.select(); field.onkeydown = (e) => { if (e.key === 'Enter') { wrap.remove(); resolve(field.value.trim()); } }; }
    });
  }

  const logLines = [];
  const handlers = { menu: [] };

  window.msp = {
    web: true,
    ios: IS_IOS,
    iosAudioSession: hasSession,
    version: WEB_VERSION.startsWith('__') ? '' : WEB_VERSION,

    async openAudioDialog() {
      const files = (await pick({ accept: 'audio/*,.wav,.aif,.aiff,.mp3,.m4a,.flac,.ogg', multiple: true })).filter((f) => AUDIO_RE.test(f.name) || /^audio\//.test(f.type));
      const out = [];
      for (const f of files) out.push(await storeAudio(f));
      return out;
    },
    async readFile(p) {
      const f = memory.get(p) || (await get('files', p));
      if (!f) throw new Error(`${baseName(p)} is not on this tablet. Add it again with Open Show or Replace file.`);
      return new Uint8Array(await f.arrayBuffer());
    },
    async fileExists(p) { return memory.has(p) || !!(await get('kv', `has:${p}`)); },
    loadPeaks: (p) => get('kv', `peaks:${p}`).then((v) => v || null),
    savePeaks: (p, peaks) => put('kv', `peaks:${p}`, peaks).then(() => true).catch(() => false),
    pathForFile(file) {
      // Drag and drop (Android with a mouse, iPad split view): keep it now, store it in the background.
      const p = `tablet:/Audio/${file.size}/${file.name}`;
      memory.set(p, file);
      storeAudio(file).catch(() => {});
      return p;
    },

    // Open: pick the show file, and its audio (select them all together, e.g. the whole
    // folder from "Save Show with Audio" on the computer). Cues find their audio by file name.
    async openShow() {
      const files = await pick({ multiple: true });
      if (!files.length) return null;
      const showFile = files.find((f) => SHOW_RE.test(f.name));
      const audioFiles = files.filter((f) => AUDIO_RE.test(f.name) || /^audio\//.test(f.type));
      let data;
      if (showFile) {
        try { data = JSON.parse(await showFile.text()); } catch { data = null; }
        if (!data) { await ask({ title: 'Not a show file', text: `${showFile.name} could not be read.`, buttons: [[true, 'OK', true]] }); return null; }
      } else {
        // No show picked: offer the shows already on this tablet.
        return this.openStoredShow();
      }
      const byName = new Map();
      for (const f of audioFiles) byName.set(f.name.toLowerCase(), await storeAudio(f));
      let relinked = 0;
      const missing = [];
      for (const c of data.cues || []) {
        if (!c || c.type !== 'audio' || !c.file) continue;
        const hit = byName.get(baseName(c.file).toLowerCase());
        if (hit) { c.file = hit; relinked++; } else if (!(await this.fileExists(c.file))) missing.push(baseName(c.file));
      }
      const name = showFile.name.replace(SHOW_RE, '');
      const path = `tablet:/Shows/${name}.stageq`;
      await put('kv', `show:${path}`, data);
      if (missing.length) {
        setTimeout(() => ask({ title: 'Some audio is missing', text: `Open the show again and select these files with it: ${missing.slice(0, 8).join(', ')}${missing.length > 8 ? ` and ${missing.length - 8} more` : ''}.`, buttons: [[true, 'OK', true]] }), 300);
      }
      return { path, data, relinked: 0 };
    },
    async openStoredShow() {
      const list = (await keys('kv')).filter((k) => String(k).startsWith('show:')).map((k) => String(k).slice(5));
      if (!list.length) {
        await ask({ title: 'No shows on this tablet yet', text: 'Pick a .stageq show file (with its audio files) to bring a show onto this tablet.', buttons: [[true, 'OK', true]] });
        return null;
      }
      const choice = await ask({ title: 'Open a show on this tablet', buttons: [...list.map((p) => [p, baseName(p).replace(SHOW_RE, '')]), [null, 'Cancel']] });
      if (!choice) return null;
      return { path: choice, data: await get('kv', `show:${choice}`) };
    },
    async saveShow(filePath, data, saveAs) {
      let path = filePath && filePath.startsWith('tablet:/Shows/') ? filePath : null;
      if (saveAs || !path) {
        const name = await ask({ title: 'Save show', text: 'Saved on this tablet. Use Export to send a copy to Files.', input: path ? baseName(path).replace(SHOW_RE, '') : 'My show', buttons: [[true, 'Save', true], [false, 'Cancel']] });
        if (!name) return null;
        path = `tablet:/Shows/${name.replace(/[\\/:*?"<>|]/g, '-')}.stageq`;
      }
      await put('kv', `show:${path}`, JSON.parse(JSON.stringify(data)));
      return { path };
    },
    exportShow(name, data) { download(`${name}.stageq`, JSON.stringify(data, null, 1)); },
    readShow: (p) => get('kv', `show:${p}`).then((v) => v || null),
    async deleteShow(p) { await del('kv', `show:${p}`); },
    async confirmDiscard() {
      return ask({ title: 'Save changes to this show?', buttons: [['save', 'Save', true], ['discard', "Don't Save"], ['cancel', 'Cancel']] });
    },
    forceClose() {},

    // Backups: the newest 30 kept on the tablet.
    async writeBackup(name, data) {
      const k = `backup:${new Date().toISOString()}|${name}`;
      await put('kv', k, data);
      const all = (await keys('kv')).filter((x) => String(x).startsWith('backup:')).sort();
      for (const old of all.slice(0, Math.max(0, all.length - 30))) await del('kv', old);
      return k;
    },
    async openBackup() {
      const all = (await keys('kv')).filter((x) => String(x).startsWith('backup:')).sort().reverse().slice(0, 12);
      if (!all.length) { await ask({ title: 'No backups yet', buttons: [[true, 'OK', true]] }); return null; }
      const label = (k) => { const [iso, ...n] = String(k).slice(7).split('|'); return `${new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })} · ${n.join('|')}`; };
      const choice = await ask({ title: 'Restore from backup', buttons: [...all.map((k) => [k, label(k)]), [null, 'Cancel']] });
      return choice ? { data: await get('kv', choice) } : null;
    },
    backupDir: async () => 'this tablet',
    revealBackups: async () => {},
    reveal: async () => {},

    log(level, area, msg) { logLines.push(`${new Date().toISOString()} ${String(level).toUpperCase()} ${area}: ${msg}`); if (logLines.length > 200) logLines.shift(); },
    revealLog: async () => {},
    async bugPreview({ what = '', contact = '', includeLog = true } = {}) {
      const text = `What happened:\n${what}\n${contact ? `\nContact: ${contact}\n` : ''}\n---\nStageQ GO ${this.version}\nDevice: ${navigator.userAgent}\n${includeLog ? `\nRecent log:\n${logLines.slice(-40).join('\n')}` : ''}`;
      return { text, canSend: false };
    },
    bugSend: async () => ({ ok: false, error: 'Sending reports works from the computer app. Use Copy report.' }),
    bugCopy: async (t) => { try { await navigator.clipboard.writeText(String(t || '')); } catch { /* */ } return true; },

    // No DMX on a tablet.
    listSerialPorts: async () => [],
    configureDmx: async () => ({ type: 'none', connected: false }),
    dmxStatus: async () => ({ type: 'none', connected: false }),
    dmxDisconnect: async () => true,
    onDmxStatus() {},
    sendDmxFrame() {},

    // A tablet doesn't host a remote; it controls a computer instead (Settings, Control a computer).
    remoteStart: async () => ({ running: false, urls: [], clients: [], pin: '', error: '' }),
    remoteStop: async () => ({ running: false, urls: [], clients: [] }),
    remoteStatus: async () => ({ running: false, urls: [], clients: [] }),
    remoteState() {},
    onRemoteCmd() {},
    onRemoteClients() {},

    // The web app updates itself (see sw.js); there is no installer.
    latestRelease: async () => null,
    installUpdate: async () => ({ ok: false }),
    onUpdateProgress() {},
    onCopyProgress() {},
    openExternal: async (url) => { window.open(url, '_blank', 'noopener'); return true; },
    onMenu(fn) { handlers.menu.push(fn); },
    menu(cmd) { for (const fn of handlers.menu) fn(cmd); },
  };
  document.documentElement.classList.add('web');

  // Offline: the service worker keeps a copy of the app on the tablet.
  let swReg = null;
  // Check for a newer StageQ GO on the site: { latest, current, newer } (null when offline).
  window.msp.checkWebUpdate = async () => {
    let latest = '';
    try {
      const r = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
      latest = (await r.json()).version || '';
    } catch { return null; }
    const cur = window.msp.version;
    const n = (v) => String(v).replace(/^v/, '').split('.').map((x) => parseInt(x, 10) || 0);
    const [a, b] = [n(latest), n(cur)];
    const newer = a.some((x, i) => x !== b[i]) && (a[0] - b[0] || a[1] - b[1] || a[2] - b[2]) > 0;
    if (newer && swReg) { try { await swReg.update(); } catch { /* */ } }
    return { latest, current: cur, newer, waiting: !!(swReg && (swReg.waiting || swReg.installing)) };
  };
  // Reload once the new version has finished downloading (or after 15 s at most).
  window.msp.reloadForUpdate = async () => {
    const until = Date.now() + 15000;
    while (swReg && swReg.installing && Date.now() < until) await new Promise((r) => setTimeout(r, 300));
    location.reload();
  };
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').then((reg) => {
      swReg = reg;
      // Look for an update whenever the app comes back to the front.
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
      reg.addEventListener('updatefound', () => {
        const w = reg.installing;
        if (w) w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) window.dispatchEvent(new Event('stageq-update-ready')); });
      });
    }).catch(() => {});
  }
}
