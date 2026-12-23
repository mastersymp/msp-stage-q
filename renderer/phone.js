// StageQ GO on a phone: a Perform screen laid out like StageQ Remote (big GO, standby, what's
// playing, the cue list), with everything else (editing, Settings, StageQ Remote, File, Help)
// in a slide-out sidebar. Only loaded in the web app (StageQ GO); tablets keep the full layout.
// The screen is fed the same state the Remote gets (remoteStateJson) and runs the same commands.
import { fmt, livePos, liveLoop, loopText } from './remote-core.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Phones: narrow in portrait, or short in landscape.
export const PHONE_QUERY = '(max-width: 640px), (max-height: 500px) and (max-width: 1000px)';

export function initPhone({ stateJson, command, showTab, openFileMenu, openHelp, onEnter, onLeave }) {
  const mq = window.matchMedia(PHONE_QUERY);
  let state = null, receivedAt = 0, lastJson = '', listKey = '', lastGo = -Infinity, page = 'perform';

  // ---- markup
  const bar = document.createElement('div');
  bar.id = 'phone-bar';
  bar.innerHTML = `
    <button id="phone-menu" aria-label="Menu" title="Menu">☰</button>
    <div class="p-brand"><b>STAGE<span>Q</span></b> <em>GO</em></div>
    <div id="phone-title" class="p-title"></div>
    <span id="phone-clock" class="mono"></span>
    <button id="phone-stop" class="p-bar-btn" title="Fade out all audio">Stop all</button>
    <button id="phone-go" class="p-bar-go" title="GO">GO</button>`;
  document.body.insertBefore(bar, document.body.firstChild);

  const drawer = document.createElement('div');
  drawer.id = 'phone-drawer';
  drawer.innerHTML = `
    <div class="p-scrim"></div>
    <nav class="p-side" aria-label="StageQ GO menu">
      <div class="p-side-head"><b>STAGE<span>Q</span></b> <em>GO</em><div id="phone-side-title" class="muted"></div></div>
      <button data-page="perform">▶ Perform</button>
      <button data-page="show">✎ Edit cues</button>
      <button data-page="settings">⚙ Settings</button>
      <button data-page="remote">📡 StageQ Remote</button>
      <hr />
      <button data-act="file">📁 File…</button>
      <button data-act="help">? Help</button>
    </nav>`;
  document.body.appendChild(drawer);

  const perf = document.createElement('section');
  perf.id = 'tab-perform';
  perf.className = 'tab';
  perf.innerHTML = `
    <div class="p-ctl">
      <div id="p-playing" class="p-playing"></div>
      <div class="p-standby">
        <div class="lbl">Standby</div>
        <div id="p-sb-name" class="sb-name">—</div>
        <div id="p-sb-note" class="sb-note hidden"></div>
        <div class="sb-move">
          <button data-cmd="standbyUp" aria-label="Standby up">▲</button>
          <button data-cmd="standbyDown" aria-label="Standby down">▼</button>
        </div>
      </div>
      <button id="p-go" class="p-go" data-cmd="go">GO</button>
      <div class="p-bottom">
        <div class="p-row3">
          <button data-cmd="stopCue">Stop one</button>
          <button data-cmd="stopAll">Fade all</button>
          <button data-cmd="pause" id="p-pause">Pause</button>
        </div>
        <button class="p-panic" data-cmd="panic">PANIC</button>
      </div>
    </div>
    <div class="p-list">
      <ol id="p-cues"></ol>
      <p id="p-empty" class="muted hidden">No cues yet. Open the menu ☰ and choose Edit cues, or File to open a show.</p>
    </div>`;
  $('main').appendChild(perf);

  // ---- pages
  const closeDrawer = () => drawer.classList.remove('open');
  function setPage(p) {
    page = p;
    document.documentElement.classList.toggle('perform', p === 'perform');
    for (const b of drawer.querySelectorAll('[data-page]')) b.classList.toggle('on', b.dataset.page === p);
    if (p === 'perform') {
      for (const t of document.querySelectorAll('main > .tab')) t.classList.toggle('active', t === perf);
      listKey = ''; lastJson = '';
    } else {
      perf.classList.remove('active');
      if (p === 'remote') { showTab('settings'); setTimeout(() => $('#set-remote')?.scrollIntoView(), 60); }
      else showTab(p);
    }
  }
  function apply() {
    const on = mq.matches;
    const was = document.documentElement.classList.contains('phone');
    document.documentElement.classList.toggle('phone', on);
    if (on && !was) { onEnter && onEnter(); setPage('perform'); }
    if (!on && was) { closeDrawer(); document.documentElement.classList.remove('perform'); perf.classList.remove('active'); onLeave && onLeave(); }
  }
  mq.addEventListener ? mq.addEventListener('change', apply) : mq.addListener(apply);
  apply();

  $('#phone-menu').addEventListener('click', () => drawer.classList.add('open'));
  // While editing: a small GO and Stop all stay in the top bar.
  $('#phone-go').addEventListener('click', () => command({ cmd: 'go' }));
  $('#phone-stop').addEventListener('click', () => command({ cmd: 'stopAll' }));
  drawer.addEventListener('click', (e) => {
    if (e.target.classList.contains('p-scrim')) { closeDrawer(); return; }
    const b = e.target.closest('button');
    if (!b) return;
    closeDrawer();
    if (b.dataset.page) setPage(b.dataset.page);
    else if (b.dataset.act === 'file') setTimeout(() => openFileMenu($('#phone-menu')), 0);
    else if (b.dataset.act === 'help') openHelp();
  });

  // ---- Settings and Help: the section names are a strip along the top (see style.css); the one
  // you're reading is marked, and the strip slides along to keep it in view.
  function markSection(body, strip, key) {
    if (!body || !strip || !body.clientHeight) return;
    const btns = [...strip.querySelectorAll('button')].filter((b) => b.offsetParent);
    const line = body.getBoundingClientRect().top + 40;
    const headOf = (b) => document.getElementById(`${key === 'sec' ? 'set' : 'help'}-${b.dataset[key]}`);
    const passed = btns.filter((b) => headOf(b) && headOf(b).getBoundingClientRect().top <= line);
    // At the very end the last section can be too short to reach the top.
    const atEnd = body.scrollTop > 0 && body.scrollTop + body.clientHeight >= body.scrollHeight - 2;
    const cur = atEnd ? btns[btns.length - 1] : passed[passed.length - 1] || btns[0];
    if (!cur || cur.classList.contains('on')) return;
    for (const b of btns) b.classList.toggle('on', b === cur);
    strip.scrollLeft = cur.offsetLeft - strip.offsetLeft - (strip.clientWidth - cur.offsetWidth) / 2;
  }
  const markSettings = () => markSection($('.set-body'), $('.set-nav'), 'sec');
  const markHelp = () => markSection($('#help-body'), $('#help-toc'), 'help');
  document.addEventListener('scroll', (e) => {
    if (!mq.matches || !e.target.matches) return;
    if (e.target.matches('.set-body')) markSettings();
    else if (e.target.id === 'help-body') markHelp();
  }, { capture: true, passive: true });
  // Settings is redrawn whole after some changes, and Help each time it opens.
  new MutationObserver(() => { if (mq.matches) markSettings(); }).observe($('#settings-panel'), { childList: true });
  new MutationObserver(() => { if (mq.matches) markHelp(); }).observe($('#help'), { attributes: true, attributeFilter: ['class'] });

  // ---- Perform screen input
  perf.addEventListener('click', (e) => {
    const t = e.target.closest('button, .p-cue');
    if (!t) return;
    if (t.dataset.stop) { command({ cmd: 'stop', id: t.dataset.stop }); return; }
    if (t.dataset.pausecue) { command({ cmd: 'pauseCue', id: t.dataset.pausecue }); return; }
    if (t.dataset.endloop) { command({ cmd: 'endLoop', id: t.dataset.endloop }); return; }
    if (t.dataset.cmd === 'go') {
      // Same GO protection as the desktop: the button goes red, a second tap is ignored.
      const guard = (state && state.guardMs) || 0;
      if (guard && performance.now() - lastGo < guard) return;
      lastGo = performance.now();
      command({ cmd: 'go' });
      if (guard) { t.classList.add('guard'); setTimeout(() => t.classList.remove('guard'), guard); }
      return;
    }
    if (t.dataset.cmd) { command({ cmd: t.dataset.cmd }); return; }
    if (t.classList.contains('p-cue')) command({ cmd: 'standby', id: t.dataset.id });
  });

  // ---- drawing
  const runOf = (id) => state && state.runs.find((r) => r.id === id);
  const waitOf = (id) => state && state.waits.find((w) => w.id === id);
  const setText = (el, s) => { if (el && el.textContent !== s) el.textContent = s; };

  function render() {
    const title = state.title || '';
    setText($('#phone-title'), title);
    setText($('#phone-side-title'), title);
    const sb = state.cues.find((c) => c.id === state.standbyId);
    setText($('#p-sb-name'), sb ? `${sb.number}  ${sb.name}` : '— end of list —');
    const note = sb ? String(sb.notes || '').trim() : '';
    setText($('#p-sb-note'), note);
    $('#p-sb-note').classList.toggle('hidden', !note);
    const anyPlaying = state.runs.some((r) => !r.paused);
    setText($('#p-pause'), state.runs.length && !anyPlaying ? 'Resume' : 'Pause');
    const key = JSON.stringify([state.cues, state.standbyId]);
    if (key === listKey) return;
    listKey = key;
    $('#p-empty').classList.toggle('hidden', state.cues.length > 0);
    $('#p-cues').innerHTML = state.cues.map((c) => `
      <li class="p-cue ${c.id === state.standbyId ? 'sb' : ''}" data-id="${esc(c.id)}">
        <span class="arrow">${c.id === state.standbyId ? '▶' : ''}</span>
        <span class="num">${esc(c.number)}</span>
        <span class="name">${esc(c.name)}${c.type === 'audio' ? '' : `<small>${esc(c.type)}</small>`}</span>
        <span class="meta"><span class="mono tm"></span><button class="endloop hidden" data-endloop="${esc(c.id)}" title="End loop: finish this time through">↻ End</button><button class="pausecue hidden" data-pausecue="${esc(c.id)}" aria-label="Pause or resume this cue">❚❚</button><button class="stop hidden" data-stop="${esc(c.id)}" aria-label="Stop this cue">■</button></span>
        <span class="bar"></span>
      </li>`).join('');
    const el = $('#p-cues .p-cue.sb');
    if (el) el.scrollIntoView({ block: 'nearest' });
  }

  function tick() {
    requestAnimationFrame(tick);
    if (!document.documentElement.classList.contains('phone')) return;
    setText($('#phone-clock'), new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    if (page !== 'perform') return;
    const json = stateJson();
    if (json !== lastJson) { lastJson = json; state = JSON.parse(json); receivedAt = performance.now(); render(); }
    if (!state) return;
    const now = performance.now();
    for (const li of document.querySelectorAll('#p-cues .p-cue')) {
      const id = li.dataset.id;
      const c = state.cues.find((x) => x.id === id);
      const run = runOf(id);
      const w = waitOf(id);
      li.classList.toggle('running', !!run);
      li.querySelector('.stop').classList.toggle('hidden', !run && !w);
      const pb = li.querySelector('.pausecue');
      pb.classList.toggle('hidden', !run);
      setText(pb, run && run.paused ? '▶' : '❚❚');
      pb.setAttribute('aria-label', run && run.paused ? 'Resume this cue' : 'Pause this cue');
      li.querySelector('.endloop').classList.toggle('hidden', !(run && run.loopsLeft));
      const tm = li.querySelector('.tm');
      const barEl = li.querySelector('.bar');
      if (run) {
        const { pos, pass } = liveLoop(run, receivedAt, now);
        const st = c ? c.startAt : 0;
        barEl.style.width = `${Math.max(0, Math.min(1, (pos - st) / Math.max(0.01, run.end - st))) * 100}%`;
        const lt = loopText(run, pass);
        setText(tm, `${run.paused ? '❚❚ ' : ''}${lt ? `${lt} ` : ''}-${fmt(run.end - pos)}`);
      } else if (w) {
        barEl.style.width = '0';
        setText(tm, `${w.kind === 'pre' ? 'wait' : 'next in'} ${Math.max(0, w.left - (now - receivedAt) / 1000).toFixed(1)}s`);
      } else {
        barEl.style.width = '0';
        setText(tm, c && c.length ? (c.type === 'audio' || c.timed ? fmt(c.length) : `${c.length}s`) : '');
      }
    }
    drawPlaying(now);
  }

  // ---- what's playing: name, a seek bar with a playhead (tap or drag it to jump), times
  let playKey = null, seekDrag = null;
  const playing = $('#p-playing');
  function drawPlaying(now) {
    const runs = state.runs.slice(-2).reverse();
    const key = runs.map((r) => r.id).join('|');
    if (key !== playKey) {
      playKey = key;
      playing.innerHTML = runs.map((r) => `<div class="now" data-id="${esc(r.id)}"><div class="n"></div>
        <div class="p-seek" data-seek="${esc(r.id)}" title="Tap or drag to jump to a point in the song"><span class="fill"></span><span class="knob"></span></div>
        <div class="t mono"><span class="el"></span><span class="rem"></span></div></div>`).join('');
    }
    for (const el of playing.querySelectorAll('.now')) {
      const r = runOf(el.dataset.id);
      if (!r) continue;
      const c = state.cues.find((x) => x.id === r.id);
      const st = c ? c.startAt || 0 : 0;
      const dragging = seekDrag && seekDrag.id === r.id;
      const pos = dragging ? seekDrag.pos : livePos(r, receivedAt, now);
      const frac = Math.max(0, Math.min(1, (pos - st) / Math.max(0.01, r.end - st)));
      el.classList.toggle('paused', !!r.paused);
      el.classList.toggle('seeking', !!dragging);
      setText(el.querySelector('.n'), `${c ? `${c.number}  ${c.name}` : ''}${r.paused ? ' (paused)' : ''}`);
      setText(el.querySelector('.el'), fmt(pos - st));
      setText(el.querySelector('.rem'), `-${fmt(r.end - pos)}`);
      const pct = `${(frac * 100).toFixed(2)}%`;
      el.querySelector('.fill').style.width = pct;
      el.querySelector('.knob').style.left = pct;
    }
  }
  function seekAt(e) {
    const r = runOf(seekDrag.id);
    if (!r) return;
    const c = state.cues.find((x) => x.id === r.id);
    const st = c ? c.startAt || 0 : 0;
    const box = seekDrag.el.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (e.clientX - box.left) / Math.max(1, box.width)));
    seekDrag.pos = st + frac * Math.max(0, r.end - st - 0.05);
  }
  playing.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('.p-seek');
    if (!el || !state) return;
    e.preventDefault();
    try { el.setPointerCapture(e.pointerId); } catch { /* */ }
    seekDrag = { id: el.dataset.seek, el, pos: 0, pointer: e.pointerId };
    seekAt(e);
  });
  playing.addEventListener('pointermove', (e) => { if (seekDrag && e.pointerId === seekDrag.pointer) seekAt(e); });
  const endSeek = (e, send) => {
    if (!seekDrag || e.pointerId !== seekDrag.pointer) return;
    // the song jumps when the finger lets go, so dragging doesn't stutter the audio
    if (send) command({ cmd: 'seek', id: seekDrag.id, pos: seekDrag.pos });
    seekDrag = null;
  };
  playing.addEventListener('pointerup', (e) => endSeek(e, true));
  playing.addEventListener('pointercancel', (e) => endSeek(e, false));
  requestAnimationFrame(tick);

  return { setPage, isPhone: () => mq.matches };
}
