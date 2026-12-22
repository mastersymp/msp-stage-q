// Counts how many computers use StageQ. About once a day, once the person has pressed OK on the notice, StageQ
// sends a random id, its version and "Mac" or "Windows" to MSP's own Google Sheet (the same
// Apps Script web app as bug reports; see tools/bug-report-apps-script.gs). Nothing else goes:
// no names, no show details. It never raises an error: no internet just means trying later.
'use strict';

const fs = require('fs/promises');
const crypto = require('crypto');
const { sendReport } = require('./bug-report');

const RETRY_MS = 60 * 60 * 1000; // after a failed try (no internet), wait an hour

const dayOf = (ms) => { const d = new Date(ms); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
const platformName = (p) => ({ darwin: 'Mac', win32: 'Windows' }[p] || 'Other');

function payload({ id, version, platform }) {
  return { kind: 'usage', id, version: String(version || ''), platform: platformName(platform) };
}

class UsageCount {
  // file: where the random id and the last day sent are kept. The id is only for this count: it is
  // not the id bug reports carry, so a count can't be matched to a report with someone's email in it.
  constructor(file) { this.file = file; this.gen = 0; this.sending = null; this.retryAt = 0; }

  async read() {
    try {
      const j = JSON.parse(await fs.readFile(this.file, 'utf8'));
      return j && typeof j.id === 'string' && j.id ? j : null;
    } catch { return null; }
  }

  // Send today's count unless it already went. Answers 'sent', 'already', 'off' or 'later'.
  ping(opts) {
    if (!this.sending) this.sending = this.send(opts).catch(() => 'later').finally(() => { this.sending = null; });
    return this.sending;
  }

  async send({ fetchFn, url, version, platform = process.platform, now = Date.now(), timeoutMs = 15000 }) {
    const gen = this.gen;
    if (now < this.retryAt) return 'later';
    this.retryAt = now + RETRY_MS; // cleared again below once it has gone
    const today = dayOf(now);
    let st = await this.read();
    if (st && st.day === today) { this.retryAt = 0; return 'already'; }
    if (!st) {
      st = { id: crypto.randomUUID(), day: '' };
      // Saved before sending: if it can't be saved, a new id every day would count one computer many times.
      await fs.writeFile(this.file, JSON.stringify(st));
    }
    if (gen !== this.gen) { await fs.rm(this.file, { force: true }); return 'off'; }
    const r = await sendReport(fetchFn, url, payload({ id: st.id, version, platform }), { timeoutMs });
    if (gen !== this.gen) return 'off'; // turned off while it was on its way
    if (!r.ok) return 'later';
    await fs.writeFile(this.file, JSON.stringify({ id: st.id, day: today }));
    if (gen !== this.gen) { await fs.rm(this.file, { force: true }); return 'off'; }
    this.retryAt = 0;
    return 'sent';
  }

  // Turned off: forget the id too.
  async off() { this.gen++; this.retryAt = 0; await fs.rm(this.file, { force: true }).catch(() => {}); }
}

module.exports = { UsageCount, payload, dayOf };
