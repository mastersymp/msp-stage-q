// Edit / Perform. Edit is StageQ as it always was. Perform is for running the show: nothing in the
// show can be changed by accident, only Show and Live are there, and the Show page has a bigger cue
// list, big cue notes and time left (this panel). What still works is listed here; app.js asks
// before it runs a shortcut, a menu command or opens a page.
import { loopLabel } from './loop.js';
import { RIDE_MIN_DB } from './audio.js';

// Shortcuts (and MIDI actions) that run the show. Everything else edits it, or leaves these pages.
export const PERFORM_ACTIONS = new Set(['go', 'panic', 'pause', 'stopAll', 'stopCue', 'pauseCue', 'endLoop', 'house', 'blackout',
  'standbyUp', 'standbyDown', 'tapTempo', 'releaseLive', 'backToShow', 'tabShow', 'tabLive', 'help']);
// Menu bar commands that would change the show, swap it for another one or open a locked page.
export const PERFORM_BLOCKED_MENU = new Set(['new', 'open', 'start-screen', 'open-demo', 'test-stageq', 'load-rig', 'open-plot', 'new-from-rig', 'add-audio', 'restore-backup', 'settings', 'shortcuts']);
export const PERFORM_TABS = new Set(['show', 'live']);
export const HOLD_MS = 1000; // how long to hold Edit to unlock

// Press and hold a button for `ms`. Letting go early, sliding off it or losing the window calls it off.
export function wireHold(btn, { ms = HOLD_MS, enabled, onDone, onShort }) {
  let t = null;
  const begin = () => {
    if (t || !enabled()) return;
    btn.classList.add('holding');
    t = setTimeout(() => { t = null; btn.classList.remove('holding'); onDone(); }, ms);
  };
  const cancel = (tell) => {
    if (!t) return;
    clearTimeout(t); t = null;
    btn.classList.remove('holding');
    if (tell) onShort();
  };
  btn.addEventListener('pointerdown', (e) => { if (e.button === 0) begin(); });
  btn.addEventListener('pointerup', () => cancel(true));
  btn.addEventListener('pointerleave', () => cancel(false));
  btn.addEventListener('pointercancel', () => cancel(false));
  btn.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.repeat) begin(); });
  btn.addEventListener('keyup', (e) => { if (e.key === 'Enter') cancel(true); });
  btn.addEventListener('blur', () => cancel(false));
  btn.addEventListener('contextmenu', (e) => e.preventDefault()); // a long press on a tablet
  window.addEventListener('blur', () => cancel(false));
}

const setText = (el, s) => { if (el.textContent !== s) el.textContent = s; };

// The panel under the cue list in Perform: the standby cue and its notes on the left, every
// playing song on the right with its time left, notes and a volume slider.
export class PerformPanel {
  constructor(root, { formatTime, onRide }) {
    this.formatTime = formatTime;
    this.rows = new Map(); // run -> its elements
    root.innerHTML = `
      <div class="pf-next"><div class="pf-lbl">Standby</div><div class="pf-name"></div><div class="pf-notes"></div></div>
      <div class="pf-now"><div class="pf-lbl">Playing</div><div class="pf-runs"></div><div class="pf-idle muted">Nothing playing</div></div>`;
    this.name = root.querySelector('.pf-name');
    this.notes = root.querySelector('.pf-notes');
    this.runs = root.querySelector('.pf-runs');
    this.idle = root.querySelector('.pf-idle');
    this.runs.addEventListener('input', (e) => {
      if (!e.target.classList.contains('pf-vol')) return;
      for (const [run, r] of this.rows) if (r.vol === e.target) onRide(run, Number(e.target.value));
    });
  }

  standby(cue) {
    setText(this.name, cue ? `${cue.number}  ${cue.name}` : 'End of list');
    const note = cue ? String(cue.notes || '').trim() : '';
    setText(this.notes, note || (cue ? 'No notes for this cue' : ''));
    this.notes.classList.toggle('muted', !note);
  }

  _add(run, cue) {
    const el = document.createElement('div');
    el.className = 'pf-run';
    el.innerHTML = `<div class="pf-top"><span class="pf-rname"></span><span class="pf-left mono"></span></div>
      <div class="pf-bar"><i></i></div>
      <div class="pf-rnotes"></div>
      <label class="pf-vrow" title="Louder or quieter for this time only: it isn't saved in the show. 0 dB is the cue's own volume (double-click to go back to it).">Volume
        <input class="pf-vol" type="range" min="${RIDE_MIN_DB}" max="6" step="0.5" value="${run.rideDb || 0}" data-default="0" data-unit=" dB" /></label>`;
    const q = (s) => el.querySelector(s);
    const r = { el, name: q('.pf-rname'), left: q('.pf-left'), bar: q('.pf-bar i'), vol: q('.pf-vol') };
    const note = String(cue.notes || '').trim();
    q('.pf-rnotes').textContent = note;
    if (run.silent) q('.pf-vrow').remove(); // a lighting cue has no volume
    this.runs.prepend(el); // newest first
    this.rows.set(run, r);
    return r;
  }

  // Called every frame while the panel is showing. list: [{ run, cue, pos, pass }]
  tick(list) {
    const live = new Set(list.map((x) => x.run));
    for (const [run, r] of this.rows) if (!live.has(run)) { r.el.remove(); this.rows.delete(run); }
    for (const { run, cue, pos, pass } of list) {
      const r = this.rows.get(run) || this._add(run, cue);
      const st = cue.startAt || 0, lp = loopLabel(run.count, pass);
      setText(r.name, `${cue.number}  ${cue.name}${run.paused ? ' (paused)' : ''}`);
      setText(r.left, `${lp ? `${lp}  ` : ''}-${this.formatTime(Math.max(0, run.end - pos), false)}`);
      // steps of 1/1000, so the bar only repaints when it really moves
      const w = Math.max(0, Math.min(1, (pos - st) / Math.max(0.01, run.end - st))).toFixed(3);
      if (r.w !== w) { r.w = w; r.bar.style.transform = `scaleX(${w})`; }
      if (r.paused !== !!run.paused) { r.paused = !!run.paused; r.el.classList.toggle('paused', r.paused); }
    }
    if (this.any !== list.length > 0) { this.any = list.length > 0; this.idle.classList.toggle('hidden', this.any); }
  }
}
