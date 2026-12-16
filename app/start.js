// Start screen: recent shows, New Show, Open, New from a
// lighting template. Shows on an external drive that isn't plugged in are listed as
// unavailable rather than failing, and show up as available again once the drive is back.

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dirOf = (p) => String(p || '').replace(/[\\/][^\\/]*$/, '');
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// "Today 11:42", "Yesterday 18:03", "Mon 12 Dec", "3 Mar 2025".
export function whenText(ts, now = Date.now()) {
  if (!ts) return '';
  const d = new Date(ts), n = new Date(now);
  const time = d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((day(n) - day(d)) / 86400000);
  if (days === 0) return `Today ${time}`;
  if (days === 1) return `Yesterday ${time}`;
  if (days > 1 && days < 7) return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(d.getFullYear() !== n.getFullYear() ? { year: 'numeric' } : {}) });
}

export const isAvailable = (e) => e && (e.state === 'ok' || e.state === 'slow');

// Why a show can't be opened right now ('' when it can).
export function statusText(e) {
  if (!e) return '';
  if (e.state === 'drive') return `Drive "${e.drive}" not connected`;
  if (e.state === 'missing') return e.drive ? `Not found on "${e.drive}"` : 'Not found: moved, renamed or deleted';
  if (e.state === 'slow') return `Drive "${e.drive || ''}" is slow to answer`.replace(' "" ', ' ');
  return '';
}

// Longer help for the message line when an unavailable show is picked.
export function helpText(e) {
  if (!e) return '';
  if (e.state === 'drive') return `"${e.name}" is on the drive "${e.drive}", which isn't connected. Plug it in and the show becomes available here.`;
  if (e.state === 'missing') return `"${e.name}" isn't where it was saved. If you moved or renamed its folder, use Find It… to open it from its new place.`;
  return '';
}

export function metaText(e) {
  const parts = [];
  if (Number.isFinite(e.cues)) parts.push(plural(e.cues, 'cue'));
  if (Number.isFinite(e.fixtures) && e.fixtures) parts.push(plural(e.fixtures, 'light'));
  return parts.join(' · ');
}

export class StartScreen {
  // api: window.msp. actions: { newShow, openShow, newFromTemplate, restoreBackup, openDemo, openPath(path) → {ok} | {error, state},
  // reveal(path), menu(x, y, items) }. prefs: { get(), set(on) } for "Show at launch".
  constructor({ root, api, actions, prefs, version }) {
    this.root = root; this.api = api; this.actions = actions; this.prefs = prefs;
    this.items = []; this.sel = null; this.timer = null; this.busy = false;
    root.innerHTML = `
      <div class="sq-card" role="dialog" aria-label="Start">
        <div class="sq-left">
          <div class="brand sq-brand"><img class="mlogo" src="brand/msp-logo.png" alt="MSP" /><i class="lrule"></i><span class="mword">STAGE<em>Q</em></span></div>
          <div class="sq-ver muted small">${version ? `Version ${esc(version)}` : ''}</div>
          <button class="primary" data-act="new">New Show</button>
          <button data-act="open">Open Show…</button>
          <button data-act="template">New from Lighting Template…</button>
          <button data-act="demo" title="A short show with songs and lighting already cued, to try StageQ out">Open Demo Show</button>
          <button data-act="backup">Restore from Backup…</button>
          <div class="spacer"></div>
          <label class="small"><input type="checkbox" id="sq-at-launch" /> Show this screen when StageQ opens</label>
        </div>
        <div class="sq-right">
          <div class="sq-head"><h2>Recent Shows</h2><div class="spacer"></div>
            <button class="link small" data-act="clear" title="Empty this list (your shows aren't touched)">Clear list</button>
          </div>
          <div class="sq-list" tabindex="0"></div>
          <div class="sq-foot">
            <div class="sq-msg muted small"></div>
            <div class="spacer"></div>
            <button data-act="find" class="hidden">Find It…</button>
            <button data-act="close">Close</button>
            <button class="primary" data-act="go" disabled>Open</button>
          </div>
        </div>
      </div>`;
    this.list = root.querySelector('.sq-list');
    this.msg = root.querySelector('.sq-msg');
    root.querySelector('#sq-at-launch').addEventListener('change', (e) => this.prefs.set(e.target.checked));
    root.addEventListener('click', (e) => this.onClick(e));
    root.addEventListener('dblclick', (e) => { const r = e.target.closest('.sq-row'); if (r && !e.target.closest('.sq-x')) this.open(r.dataset.path); });
    root.addEventListener('contextmenu', (e) => this.onContext(e));
    if (api.onRecentChanged) api.onRecentChanged(() => { if (this.isOpen()) this.refresh(); });
  }

  isOpen() { return !this.root.classList.contains('hidden'); }

  show() {
    this.root.querySelector('#sq-at-launch').checked = this.prefs.get();
    this.root.classList.remove('hidden');
    this.say('');
    this.refresh();
    // Notice a drive being plugged in (or pulled out) while the screen is up.
    clearInterval(this.timer);
    this.timer = setInterval(() => this.refresh(), 3000);
    this.list.focus();
  }

  hide() {
    this.root.classList.add('hidden');
    clearInterval(this.timer); this.timer = null;
  }

  say(text, bad = false) { this.msg.textContent = text; this.msg.classList.toggle('bad', bad); }

  async refresh() {
    if (this.refreshing) return;
    this.refreshing = true;
    try { this.items = (await this.api.recentShows()) || []; } catch { this.items = []; } finally { this.refreshing = false; }
    if (this.sel && !this.items.some((e) => e.path === this.sel)) this.sel = null;
    if (!this.sel) this.sel = (this.items.find(isAvailable) || {}).path || null;
    this.render();
  }

  entry(p) { return this.items.find((e) => e.path === p); }

  render() {
    if (!this.items.length) {
      this.list.innerHTML = '<div class="sq-empty muted">No recent shows yet.<br />Shows you open or save will be listed here.</div>';
    } else {
      this.list.innerHTML = this.items.map((e) => {
        const off = !isAvailable(e);
        const status = statusText(e);
        return `<div class="sq-row${off ? ' off' : ''}${e.path === this.sel ? ' sel' : ''}" data-path="${esc(e.path)}" title="${esc(e.path)}">
          <div class="sq-main"><div class="sq-name">${esc(e.name)}</div><div class="sq-path"><bdi>${esc(dirOf(e.path))}</bdi></div></div>
          <div class="sq-side">${off ? `<div class="sq-badge">${esc(status)}</div>` : `<div class="sq-when">${esc(whenText(e.lastOpened))}</div><div class="sq-meta">${esc(e.state === 'slow' ? status : metaText(e))}</div>`}</div>
          <button class="sq-x" title="Remove from this list (the show itself isn't touched)" aria-label="Remove from list">×</button>
        </div>`;
      }).join('');
    }
    const e = this.entry(this.sel);
    this.root.querySelector('[data-act="go"]').disabled = !isAvailable(e);
    this.root.querySelector('[data-act="find"]').classList.toggle('hidden', !(e && e.state === 'missing'));
    this.root.querySelector('[data-act="clear"]').classList.toggle('hidden', !this.items.length);
    if (e && !isAvailable(e) && !this.msg.classList.contains('bad')) this.say(helpText(e));
    else if (!e || isAvailable(e)) { if (!this.msg.classList.contains('bad')) this.say(''); }
  }

  select(p) {
    this.sel = p;
    this.say('');
    this.render();
    this.list.querySelector('.sq-row.sel')?.scrollIntoView({ block: 'nearest' });
  }

  async open(p) {
    const e = this.entry(p);
    if (!e || this.busy) return;
    this.select(p);
    if (!isAvailable(e)) {
      // Maybe the drive was plugged in a moment ago: look again before saying no.
      await this.refresh();
      const now = this.entry(p);
      if (!isAvailable(now)) { this.say(helpText(now), true); return; }
    }
    this.busy = true;
    this.say(`Opening "${e.name}"…`);
    let r;
    try { r = await this.actions.openPath(p); } catch (err) { r = { error: String(err.message || err) }; } finally { this.busy = false; }
    if (r && r.ok) { this.hide(); return; }
    if (r && r.cancelled) { this.say(''); return; }
    await this.refresh();
    const why = r && r.error === 'not-a-show' ? `"${e.name}" is not a StageQ show, or it is damaged.`
      : r && (r.state === 'drive' || r.state === 'missing') ? helpText({ ...e, ...r })
        : `Could not open "${e.name}"${r && r.error ? `: ${r.error}` : ''}.`;
    this.say(why, true);
  }

  async remove(p) {
    await this.api.removeRecent(p);
    if (this.sel === p) this.sel = null;
    this.say('');
    await this.refresh();
  }

  async run(act) {
    const a = this.actions;
    if (act === 'close') { this.hide(); return; }
    if (act === 'go') { if (this.sel) this.open(this.sel); return; }
    if (act === 'clear') {
      if (!confirm('Empty the Recent Shows list? Your shows stay where they are.')) return;
      await this.api.clearRecent(); this.sel = null; this.refresh(); return;
    }
    if (act === 'find') {
      const old = this.sel;
      if (await a.openShow()) { if (old) await this.api.removeRecent(old); this.hide(); }
      return;
    }
    const fn = { new: a.newShow, open: a.openShow, template: a.newFromTemplate, backup: a.restoreBackup, demo: a.openDemo }[act];
    if (fn && (await fn())) this.hide();
  }

  onClick(e) {
    const x = e.target.closest('.sq-x');
    if (x) { e.stopPropagation(); this.remove(x.closest('.sq-row').dataset.path); return; }
    const b = e.target.closest('button[data-act]');
    if (b) { this.run(b.dataset.act); return; }
    const r = e.target.closest('.sq-row');
    if (r) this.select(r.dataset.path);
  }

  onContext(e) {
    const r = e.target.closest('.sq-row');
    if (!r) return;
    e.preventDefault();
    const p = r.dataset.path, it = this.entry(p);
    this.select(p);
    this.actions.menu(e.clientX, e.clientY, [
      { label: 'Open', disabled: !isAvailable(it), run: () => this.open(p) },
      { label: 'Show in Finder / Explorer', disabled: !isAvailable(it), run: () => this.actions.reveal(p) },
      '-',
      { label: 'Remove from list', run: () => this.remove(p) },
    ]);
  }

  // Keys while the screen is up. Nothing reaches the show behind it (Space must not GO).
  onKey(e) {
    if (e.metaKey || e.ctrlKey) return; // menu shortcuts (New, Open…) still work
    const avail = this.items;
    const i = avail.findIndex((x) => x.path === this.sel);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!avail.length) return;
      const n = e.key === 'ArrowDown' ? Math.min(avail.length - 1, i + 1) : Math.max(0, i - 1);
      this.select(avail[n].path);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (e.target && e.target.tagName === 'BUTTON' && e.target.closest('#start')) { e.target.click(); return; }
      if (this.sel) this.open(this.sel);
    } else if (e.key === 'Escape') {
      e.preventDefault(); this.hide();
    } else if (e.key === 'Tab') {
      // let Tab move between the buttons
    } else {
      e.preventDefault();
    }
  }
}
