// Files on another computer ("\\server\share\Song.wav"). On Windows, just looking at such a path signs in
// to that computer with the person's Windows account, so a show file must not be able to choose it.
// A computer is only contacted once the person has: picked a file there, opened or saved a show there,
// or said yes when a show asked for it.
'use strict';

const fs = require('fs/promises');
const path = require('path');

// Which computer a Windows path is on: null = this one, 'nas' = that one (lower case), '' = none we'd ever
// open: a device, an address like file://…, or a spelling nobody's file dialog makes. A show can hold
// anything here, not only text: Node would take an object with the right parts as a file:// address.
const lower = (s) => s.replace(/[A-Z]/g, (c) => c.toLowerCase()); // plain letters only: a lookalike letter is another name
function serverOf(p) {
  if (typeof p !== 'string') return '';
  let s = p.trimStart();
  const network = /^[\\/]{2}/.test(s), long = /^[\\/]{2}[?.][\\/]|^[\\/]\?\?[\\/]/.test(s);
  // ".." can climb out of a drive letter, or from a computer's name to another one.
  if ((network || long) && /(^|[\\/])[. ]+([\\/]|$)/.test(s.slice(4))) return '';
  if (long) { // only the two spellings Windows itself uses: \\?\C:\… and \\?\UNC\server\…
    if (/^\\\\\?\\[a-z]:\\/i.test(s)) return null;
    return lower(/^\\\\\?\\UNC\\([^\\/]+)/i.exec(s)?.[1] || '');
  }
  if (network) return lower(/^[\\/]+([^\\/]+)/.exec(s)?.[1] || '');
  if (/^[a-z]:/i.test(s)) return null;
  return s.includes(':') ? '' : null;
}

// A computer's name for the question: what can't be shown is marked, and a long one keeps its ending.
function showName(s) {
  const t = s.replace(/[^\p{L}\p{N}\p{P}\p{S} ]/gu, '\uFFFD');
  return t.length > 80 ? `${t.slice(0, 30)} […] ${t.slice(-45)}` : t;
}

// Is this address, asked for by StageQ's own window, on another computer? `own` is the computer StageQ
// itself runs from (null = this one). The window only needs its own files, which are all beside it.
function isForeignUrl(url, own = null, platform = process.platform) {
  let u;
  try { u = new URL(url); } catch { return true; }
  if (u.protocol !== 'file:') return false;
  if (u.host) return u.host.toLowerCase() !== own;
  return platform === 'win32' && !/^\/[a-z](:|%3a|\|)\//i.test(u.pathname);
}

const MAX_ASK = 5; // computers named in one question

class NetworkFiles {
  // file: where the list is kept. ask(servers) resolves to true when the person says yes.
  // known(): paths of shows the person has opened before (the recent list).
  constructor(file, { ask, known = async () => [], platform = NetworkFiles.platform } = {}) {
    this.file = file;
    this.ask = ask;
    this.known = known;
    this.on = platform === 'win32';
    this.servers = new Set();
    this.asking = Promise.resolve(); // one question at a time
    this.loading = null;
  }

  load() {
    this.loading ||= fs.readFile(this.file, 'utf8').then((t) => {
      for (const s of JSON.parse(t).servers) if (typeof s === 'string' && s) this.servers.add(s);
    }).catch(() => {});
    return this.loading;
  }

  // The person chose these files or shows themselves.
  async trust(...paths) {
    if (!this.on) return;
    const fresh = paths.map(serverOf).filter((s) => s && !this.servers.has(s));
    for (const s of fresh) this.servers.add(s); // at once: the window asks for the file straight after
    if (!fresh.length) return;
    await this.load();
    const tmp = `${this.file}.saving`;
    this.saving = Promise.resolve(this.saving).then(async () => {
      await fs.writeFile(tmp, JSON.stringify({ servers: [...this.servers] }), 'utf8');
      await fs.rename(tmp, this.file);
    }).catch(() => {}); // not remembered: asked again next time
    await this.saving;
  }

  async trusted(server) {
    await this.load();
    return this.servers.has(server) || (await this.known()).some((p) => serverOf(p) === server);
  }

  // May StageQ look at this path now? While a question is open the answer is no, so a GO can't be left
  // waiting and then start when someone presses Connect.
  async allowed(p) {
    if (typeof p !== 'string') return false;
    if (!this.on) return true;
    const s = serverOf(p);
    if (s === null) return true;
    if (!s) return false;
    return this.trusted(s);
  }

  // A show was opened: ask once about computers its songs are on that the person hasn't used before.
  // Resolves to true if they said yes to any.
  check(paths) {
    if (!this.on) return Promise.resolve(false);
    const servers = [...new Set(paths.map(serverOf))].filter(Boolean);
    if (!servers.length) return Promise.resolve(false);
    const job = this.asking.then(async () => {
      const fresh = [];
      for (const s of servers) if (fresh.length < MAX_ASK && !(await this.trusted(s))) fresh.push(s);
      if (!fresh.length || !(await this.ask(fresh))) return false;
      await this.trust(...fresh.map((s) => `\\\\${s}\\`));
      return true;
    }).catch(() => false);
    this.asking = job;
    return job;
  }
}
NetworkFiles.platform = process.platform;

module.exports = { NetworkFiles, serverOf, isForeignUrl, showName };
