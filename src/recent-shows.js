// Recent shows for the start screen and File → Open Recent.
// Shows often live on an external drive, so every check here is careful: a drive that is
// unplugged makes its shows "unavailable" (never an error), and a drive that is slow to wake
// up can't hold the start screen up.
'use strict';

const fs = require('fs/promises');
const path = require('path');

const MAX_RECENT = 20;

// The removable drive (or network share) a path lives on, if we can tell from the path:
// macOS /Volumes/NAME/…, Windows E:\… or \\server\share\…, Linux /media/USER/NAME/… and /mnt/NAME/….
// Returns { root, name } or null for paths on the main disk.
function driveOf(p, platform = process.platform) {
  const s = String(p || '');
  if (platform === 'win32') {
    let m = /^([a-zA-Z]):[\\/]/.exec(s);
    if (m) {
      const letter = m[1].toUpperCase();
      return letter === 'C' ? null : { root: `${letter}:\\`, name: `${letter}:` };
    }
    m = /^[\\/]{2}([^\\/]+)[\\/]([^\\/]+)/.exec(s);
    if (m) return { root: `\\\\${m[1]}\\${m[2]}\\`, name: `\\\\${m[1]}\\${m[2]}` };
    return null;
  }
  let m = platform === 'darwin' ? /^\/Volumes\/([^/]+)/.exec(s) : null;
  if (m) return { root: `/Volumes/${m[1]}`, name: m[1] };
  m = /^(\/(?:run\/)?media\/[^/]+\/([^/]+))/.exec(s) || /^(\/mnt\/([^/]+))/.exec(s);
  if (m && platform !== 'darwin') return { root: m[1], name: m[2] };
  return null;
}

// Give up waiting after `ms` (a sleeping drive can take seconds to answer).
function withTimeout(promise, ms, onTimeout) {
  let t;
  return Promise.race([
    promise.finally(() => clearTimeout(t)),
    new Promise((resolve) => { t = setTimeout(() => resolve(onTimeout), ms); }),
  ]);
}

async function exists(p) {
  try { await fs.access(p); return true; } catch { return false; }
}

// Is this show there right now?
//   'ok'      the file is there
//   'drive'   the drive it was on is not connected (entry.drive = its name)
//   'missing' the drive (or main disk) is there, but the show file is gone (moved, renamed, deleted)
//   'slow'    the drive didn't answer in time: probably waking up, so let them try to open it
async function checkShow(file, { platform = process.platform, timeoutMs = 2500 } = {}) {
  const drive = driveOf(file, platform);
  const check = (async () => {
    if (drive && !(await exists(drive.root))) return { state: 'drive', drive: drive.name };
    if (await exists(file)) return { state: 'ok' };
    return { state: 'missing', ...(drive ? { drive: drive.name } : {}) };
  })().catch(() => ({ state: 'missing' }));
  return withTimeout(check, timeoutMs, { state: 'slow', ...(drive ? { drive: drive.name } : {}) });
}

const sameKey = (p, platform) => (platform === 'win32' || platform === 'darwin' ? String(p).toLowerCase() : String(p));

class RecentShows {
  constructor(file, { max = MAX_RECENT, platform = process.platform } = {}) {
    this.file = file;
    this.max = max;
    this.platform = platform;
    this.items = [];
    this.loaded = false;
  }

  async load() {
    if (this.loaded) return this.items;
    this.loaded = true;
    try {
      const j = JSON.parse(await fs.readFile(this.file, 'utf8'));
      this.items = (Array.isArray(j) ? j : j.shows || []).filter((e) => e && typeof e.path === 'string' && e.path);
    } catch { this.items = []; }
    return this.items;
  }

  async save() {
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.saving`;
    await fs.writeFile(tmp, JSON.stringify({ shows: this.items }, null, 1), 'utf8');
    await fs.rename(tmp, this.file);
  }

  // A show was opened or saved: put it at the top. `show` (the show data) gives the counts
  // shown on the start screen, so the list never has to read shows from a slow drive.
  async add(file, show) {
    await this.load();
    const key = sameKey(file, this.platform);
    const old = this.items.find((e) => sameKey(e.path, this.platform) === key) || {};
    const entry = {
      path: file,
      name: path.basename(file).replace(/\.(stageq|mspshow|json)$/i, ''),
      lastOpened: Date.now(),
      cues: show ? (show.cues || []).length : old.cues,
      fixtures: show ? (show.fixtures || []).length : old.fixtures,
    };
    const drive = driveOf(file, this.platform);
    if (drive) entry.drive = drive.name;
    this.items = [entry, ...this.items.filter((e) => sameKey(e.path, this.platform) !== key)].slice(0, this.max);
    await this.save();
    return entry;
  }

  async remove(file) {
    await this.load();
    const key = sameKey(file, this.platform);
    this.items = this.items.filter((e) => sameKey(e.path, this.platform) !== key);
    await this.save();
  }

  async clear() {
    this.items = [];
    this.loaded = true;
    await this.save();
  }

  // The list with each show's state right now. Checks run side by side, so one slow drive
  // costs at most `timeoutMs` in total.
  async list(opts = {}) {
    await this.load();
    return Promise.all(this.items.map(async (e) => ({ ...e, ...(await checkShow(e.path, { platform: this.platform, ...opts })) })));
  }
}

module.exports = { RecentShows, checkShow, driveOf, MAX_RECENT };
