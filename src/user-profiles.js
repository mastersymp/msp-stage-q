// The light profiles a person made or imported (Patch → User profiles). They're in the app's data folder,
// not inside the app, so updating or reinstalling StageQ leaves them alone.
'use strict';

const fs = require('fs/promises');
const path = require('path');

const MAX_BYTES = 50e6;

class UserProfiles {
  constructor(file, log = () => {}) {
    this.file = file;
    this.log = log;
    this.queue = Promise.resolve();
    this.blocked = false; // the file is there but couldn't be read: writing now would lose it
  }

  // { lights } or { lights: null } when nothing was ever saved here. `damaged` is the name of the copy kept
  // of a file that made no sense.
  async load() {
    this.blocked = false;
    let text;
    try { text = await fs.readFile(this.file, 'utf8'); } catch (e) {
      if (e.code === 'ENOENT') return { lights: null };
      this.blocked = true;
      this.log('error', 'profiles', `can't read the light profiles: ${e.message}`);
      return { lights: [], unreadable: true };
    }
    try {
      const j = JSON.parse(text);
      if (j && Array.isArray(j.lights)) return { lights: j.lights };
    } catch { /* below */ }
    const damaged = `user-profiles.damaged-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
    try { await fs.rename(this.file, path.join(path.dirname(this.file), damaged)); } catch { this.blocked = true; }
    this.log('error', 'profiles', `the light profiles file is damaged; kept as ${damaged}`);
    return { lights: [], damaged };
  }

  save(lights) {
    const run = this.queue.then(async () => {
      if (this.blocked) throw new Error("the profiles already saved here can't be read");
      if (!Array.isArray(lights)) throw new Error('not a list of profiles');
      const text = JSON.stringify({ version: 1, lights });
      if (text.length > MAX_BYTES) throw new Error('too many profiles');
      await fs.mkdir(path.dirname(this.file), { recursive: true });
      const tmp = `${this.file}.saving`;
      await fs.writeFile(tmp, text, 'utf8');
      await fs.rename(tmp, this.file);
    });
    this.queue = run.catch(() => {});
    return run;
  }
}

module.exports = { UserProfiles };
