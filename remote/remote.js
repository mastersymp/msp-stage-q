// StageQ Remote: shows the cue list and sends GO / stop / panic to StageQ over the network.
import { fmt, livePos, liveLoop, loopText, pinFrom, retryDelay, inkOn, isPhoneSize } from './core.js';
import { createLivePress } from './livepress.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const PIN_KEY = `stageq-remote-pin:${location.host}`;
const NAME_KEY = 'stageq-remote-name';
let pin = pinFrom(location.search, localStorage.getItem(PIN_KEY));
let ws = null;
let tries = 0;
let state = null;
let receivedAt = 0;
let connected = false;
let lastGo = -Infinity; // so the very first GO is never taken for a double tap
let listKey = '';
let liveKey = '';
let tab = 'cues';
let retryTimer = 0;
let stageData = null; // { fixtures, stage } from StageQ
let frame = null;     // DMX levels now (Uint8Array)
let stageView = null, stageLoading = null, stageDirty = false;
let taps = [];          // TAP tempo: times of the recent taps (this device's clock)
let tapTempo = null;    // StageQ's tap tempo maths (renderer/tempo.js), loaded from StageQ
const REMAIN_KEY = 'stageq-remote-remain';
let showRemain = localStorage.getItem(REMAIN_KEY) === '1'; // big timers: elapsed or remaining

// Don't leave the code in the address bar (it would end up in the home-screen bookmark too).
if (/[?&]pin=/.test(location.search)) history.replaceState(null, '', location.pathname);

function defaultName() {
  const ua = navigator.userAgent;
  if (/iPad|Macintosh/.test(ua) && 'ontouchend' in document) return 'iPad';
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/Android/.test(ua)) return /Mobile/.test(ua) ? 'Android phone' : 'Android tablet';
  return 'Remote';
}
const deviceName = () => localStorage.getItem(NAME_KEY) || defaultName();

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('show'), 2200);
}

// Phones always show the remote sideways: the cue list or Live buttons on the left, GO on the right.
// Browsers can't lock the screen's direction on a page like this one, so while the phone is held
// upright the page is turned instead (remote.css). If the phone turns its own screen, this stops.
// Pairing stays upright, to match the phone's keyboard.
function layout() {
  const w = window.innerWidth, h = window.innerHeight;
  const phone = isPhoneSize(w, h) && navigator.maxTouchPoints > 0;
  const root = document.documentElement.classList;
  root.toggle('phone', phone);
  root.toggle('turned', phone && h > w && !$('#main').classList.contains('hidden'));
  stageDirty = true;
}

function setConn(ok, text) {
  connected = ok;
  $('#conn').classList.toggle('ok', ok);
  $('#conn-text').textContent = text;
  $('#main').classList.toggle('stale', !ok && !!state);
}

function showPair(err = '') {
  $('#pair').classList.remove('hidden');
  $('#main').classList.add('hidden');
  layout();
  $('#pair-err').textContent = err;
  $('#pair-name').value = deviceName();
  $('#pair-pin').value = '';
  setTimeout(() => $('#pair-pin').focus(), 50);
}

function connect() {
  clearTimeout(retryTimer);
  if (ws && ws.readyState <= 1) return;
  if (!pin) { showPair(); setConn(false, 'Not paired'); return; }
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  const sock = new WebSocket(`${proto}://${location.host}/ws`);
  ws = sock;
  let denied = false;
  setConn(false, tries ? 'Reconnecting…' : 'Connecting…');
  sock.onopen = () => sock.send(JSON.stringify({ t: 'hello', pin, name: deviceName() }));
  sock.onmessage = (ev) => {
    let m; try { m = JSON.parse(ev.data); } catch { return; }
    if (m.t === 'welcome') {
      tries = 0;
      localStorage.setItem(PIN_KEY, pin);
      $('#pair').classList.add('hidden');
      $('#main').classList.remove('hidden');
      layout();
      setConn(true, 'Connected');
    } else if (m.t === 'denied') {
      denied = true;
      pin = '';
      localStorage.removeItem(PIN_KEY);
      showPair(m.why || 'Wrong pairing code');
    } else if (m.t === 'stage') {
      stageData = m; stageDirty = true; ensureStage();
    } else if (m.t === 'frame') {
      try { const b = atob(m.d); const f = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) f[i] = b.charCodeAt(i); frame = f; stageDirty = true; } catch { /* bad frame */ }
    } else if (m.t === 'state') {
      state = m; receivedAt = performance.now();
      render();
    }
  };
  sock.onclose = () => {
    if (ws !== sock) return;
    ws = null;
    if (denied) { setConn(false, 'Not paired'); return; }
    setConn(false, 'Reconnecting…');
    retryTimer = setTimeout(connect, retryDelay(tries++));
  };
}

function send(cmd, id, extra) {
  if (!ws || ws.readyState !== 1 || !connected) { toast('Not connected to StageQ'); return; }
  ws.send(JSON.stringify({ t: 'cmd', cmd, ...(id ? { id } : {}), ...(extra || {}) }));
}

// TAP: the tempo is worked out here, on the tablet's own clock (so WiFi delays don't wobble it),
// then sent to StageQ, where chases and effects that follow tap tempo use it.
function onTap(btn) {
  btn.classList.add('hit'); setTimeout(() => btn.classList.remove('hit'), 90);
  if (!tapTempo) { import('/stage/tempo.js').then((m) => { tapTempo = m.tapTempo; }).catch(() => {}); return; }
  const r = tapTempo(taps, performance.now());
  taps = r.taps;
  if (r.bpm) { send('tempo', null, { bpm: r.bpm }); setText($('#bpm'), `${r.bpm} BPM`); }
  else setText($('#bpm'), 'tap…');
}
import('/stage/tempo.js').then((m) => { tapTempo = m.tapTempo; }).catch(() => {});

// ---------------------------------------------------------------- drawing

const runOf = (id) => state && state.runs.find((r) => r.id === id);
const waitOf = (id) => state && state.waits.find((w) => w.id === id);

// One line under the cue name saying what it does to the lights.
function lightLine(c) {
  const L = c.light;
  if (!L) return '';
  if (L.look != null) {
    const kind = L.kind === 'chase' ? 'Chase: ' : L.kind === 'effect' ? 'Effect: ' : '';
    return `<span class="lt"><i class="sw" style="background:${esc(L.color)}"></i>${esc(kind + L.look)}${L.fade ? ` · ${esc(L.fade)} s fade` : ''}</span>`;
  }
  if (L.changes) {
    return `<span class="lt">💡 ${L.changes} lighting change${L.changes === 1 ? '' : 's'}: ${L.looks.map(esc).join(', ')}${L.more ? ` +${L.more}` : ''}</span>`;
  }
  return '';
}

// Stage view: StageQ's own drawing code, loaded from StageQ the first time it's needed.
function ensureStage() {
  if (stageView || stageLoading) return;
  stageLoading = import('/stage/stage.js').then((mod) => {
    stageView = new mod.StageView($('#stage-canvas'));
    stageView.DEFAULT_STAGE = mod.DEFAULT_STAGE;
    stageDirty = true;
  }).catch((e) => {
    stageLoading = null;
    const el = $('#stage-err'); el.textContent = `Can't show the stage: ${e.message || e}`; el.classList.remove('hidden');
  });
}
function drawStage() {
  if (tab !== 'stage' || !stageView || !stageData || !stageDirty) return;
  stageDirty = false;
  const fx = stageData.fixtures || [];
  $('#stage-empty').classList.toggle('hidden', fx.length > 0);
  stageView.draw(fx, frame || new Uint8Array(512), stageData.stage || stageView.DEFAULT_STAGE);
  $('#stage-canvas').dataset.drawn = '1';
}

function render() {
  if (!state) return;
  $('#show-title').textContent = state.title || '';
  document.title = state.title ? `${state.title} · StageQ Remote` : 'StageQ Remote';
  const sb = state.cues.find((c) => c.id === state.standbyId);
  $('#standby-name').textContent = sb ? `${sb.number}  ${sb.name}` : '— end of list —';
  const note = sb ? String(sb.notes || '').trim() : '';
  $('#standby-note').textContent = note;
  $('#standby-note').classList.toggle('hidden', !note);
  $('#house-btn').classList.toggle('on', !!state.house);
  if (state.bpm && !(taps.length && performance.now() - taps[taps.length - 1] < 2500)) setText($('#bpm'), `${state.bpm} BPM`);
  $('#blackout-btn').classList.toggle('on', !!state.blackout);
  const anyPlaying = state.runs.some((r) => !r.paused);
  $('#pause-btn').textContent = state.runs.length && !anyPlaying ? 'Resume' : 'Pause';
  for (const el of document.querySelectorAll('.light-only')) el.classList.toggle('hidden', !state.lighting);
  $('#tab-live-btn').classList.toggle('hidden', !state.lighting);
  $('#tab-stage-btn').classList.toggle('hidden', !state.lighting);

  // Rebuild the list only when it changes; progress is updated every frame.
  const key = JSON.stringify([state.cues, state.standbyId]);
  if (key !== listKey) {
    listKey = key;
    $('#empty').classList.toggle('hidden', state.cues.length > 0);
    $('#cues').innerHTML = state.cues.map((c) => `
      <li class="cue ${c.id === state.standbyId ? 'sb' : ''} ${c.color ? 'cc' : ''}" data-id="${esc(c.id)}" ${c.color ? `style="--cc:${esc(c.color)}"` : ''}>
        <span class="arrow">${c.id === state.standbyId ? '▶' : ''}</span>
        <span class="num">${esc(c.number)}</span>
        <span class="name"><span class="nm">${esc(c.name)}<small>${c.type === 'audio' ? '' : c.type === 'light' ? 'lights' : esc(c.type)}</small></span>${lightLine(c)}</span>
        <span class="meta"><span class="mono tm"></span><button class="endloop hidden" data-endloop="${esc(c.id)}" aria-label="End loop" title="End loop: finish this time through">↻ End</button><button class="pausec hidden" data-pausecue="${esc(c.id)}" aria-label="Pause or resume this cue">❚❚</button><button class="stop hidden" data-stop="${esc(c.id)}" aria-label="Stop this cue">■</button></span>
        <span class="bar"></span>
      </li>`).join('');
    const el = document.querySelector('.cue.sb');
    if (el) el.scrollIntoView({ block: 'nearest' });
  }
  renderLive();
}

function renderLive() {
  const L = state.live || { buttons: [] };
  // Rebuilt only when the buttons themselves change; on / off just changes how they look, so a
  // button isn't replaced under the finger that's holding it.
  const key = JSON.stringify([L.columns, L.buttons.map((b) => ({ ...b, on: 0 }))]);
  const grid = $('#live-grid');
  if (key === liveKey) {
    L.buttons.forEach((b, i) => grid.children[i].classList.toggle('on', !!b.on));
    return;
  }
  liveKey = key;
  grid.style.gridTemplateColumns = `repeat(${L.columns || 6}, minmax(0, 1fr))`;
  $('#live-empty').classList.toggle('hidden', L.buttons.length > 0);
  grid.innerHTML = L.buttons.map((b) => `<button class="lb ${b.on ? 'on' : ''}" data-lb="${esc(b.id)}" data-flash="${b.flash ? 1 : ''}"
    style="--c:${esc(b.color)};--ink:${inkOn(b.color)};grid-column:${b.col + 1} / span ${b.w};grid-row:${b.row + 1} / span ${b.h}">
    ${b.flash ? '<small>FLASH</small>' : ''}${esc(b.label)}</button>`).join('');
}

// Progress bars and timers, every frame (moves smoothly between updates from StageQ).
// Only touch the page when the text changes: same-text writes still repaint (battery on a tablet).
const setText = (el, t) => { if (el && el.textContent !== t) el.textContent = t; };

function tick() {
  requestAnimationFrame(tick);
  setText($('#clock'), new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
  drawStage();
  if (!state) return;
  const now = performance.now();
  for (const li of document.querySelectorAll('#cues .cue')) {
    const id = li.dataset.id;
    const c = state.cues.find((x) => x.id === id);
    const run = runOf(id);
    const w = waitOf(id);
    li.classList.toggle('running', !!run);
    li.querySelector('.stop').classList.toggle('hidden', !run && !w);
    const pb = li.querySelector('.pausec');
    pb.classList.toggle('hidden', !run);
    setText(pb, run && run.paused ? '▶' : '❚❚');
    li.querySelector('.endloop').classList.toggle('hidden', !(run && run.loopsLeft));
    const tm = li.querySelector('.tm');
    const bar = li.querySelector('.bar');
    if (run) {
      const { pos, pass } = liveLoop(run, receivedAt, now);
      const st = c ? c.startAt : 0;
      bar.style.width = `${Math.max(0, Math.min(1, (pos - st) / Math.max(0.01, run.end - st))) * 100}%`;
      const lt = loopText(run, pass);
      setText(tm, `${run.paused ? '❚❚ ' : ''}${lt ? `${lt} ` : ''}-${fmt(run.end - pos)}`);
    } else if (w) {
      bar.style.width = '0';
      setText(tm, `${w.kind === 'pre' ? 'wait' : 'next in'} ${Math.max(0, w.left - (now - receivedAt) / 1000).toFixed(1)}s`);
    } else {
      bar.style.width = '0';
      setText(tm, c && c.length ? (c.type === 'audio' || c.timed ? fmt(c.length) : `${c.length}s`) : '');
    }
  }
  // Big timers for what's playing (newest first, up to 3).
  const html = state.runs.slice(-3).reverse().map((r) => {
    const c = state.cues.find((x) => x.id === r.id);
    const pos = livePos(r, receivedAt, now);
    return `<div class="now ${r.paused ? 'paused' : ''}"><div class="n">${c ? `${esc(c.number)}  ${esc(c.name)}` : ''}${r.paused ? ' (paused)' : ''}</div>
      <div class="t mono" title="Tap to switch elapsed / remaining">${showRemain ? `<span class="rem big">-${fmt(r.end - pos)}</span><span>${fmt(pos - (c ? c.startAt : 0))}</span>` : `<span>${fmt(pos - (c ? c.startAt : 0))}</span><span class="rem">-${fmt(r.end - pos)}</span>`}</div></div>`;
  }).join('');
  const playing = $('#playing');
  if (playing.innerHTML !== html) playing.innerHTML = html;
}

// ---------------------------------------------------------------- input

document.addEventListener('click', (e) => {
  if (e.target.closest('#playing .t')) { showRemain = !showRemain; localStorage.setItem(REMAIN_KEY, showRemain ? '1' : '0'); return; }
  const t = e.target.closest('button, .cue');
  if (!t) return;
  if (t.dataset.tab) {
    tab = t.dataset.tab;
    for (const b of document.querySelectorAll('.tabs button')) b.classList.toggle('on', b.dataset.tab === tab);
    $('#pane-cues').classList.toggle('hidden', tab !== 'cues');
    $('#pane-live').classList.toggle('hidden', tab !== 'live');
    $('#pane-stage').classList.toggle('hidden', tab !== 'stage');
    if (tab === 'stage') { ensureStage(); stageDirty = true; }
    return;
  }
  if (t.dataset.stop) { send('stop', t.dataset.stop); return; }
  if (t.dataset.pausecue) { send('pauseCue', t.dataset.pausecue); return; }
  if (t.id === 'tap') return; // handled on pointerdown (quicker on a touch screen)
  if (t.dataset.endloop) { send('endLoop', t.dataset.endloop); return; }
  if (t.dataset.cmd === 'go') {
    // Same GO protection as StageQ: the button goes red, a second tap is ignored.
    const guard = (state && state.guardMs) || 0;
    if (guard && performance.now() - lastGo < guard) return;
    lastGo = performance.now();
    send('go');
    if (guard) { t.classList.add('guard'); setTimeout(() => t.classList.remove('guard'), guard); }
    return;
  }
  if (t.dataset.cmd) { send(t.dataset.cmd); return; }
  if (t.classList.contains('cue')) send('standby', t.dataset.id);
});

// Live buttons: a tap presses, scrolling over them doesn't, and flash buttons are on while held.
const livePress = createLivePress({ press: (id) => send('livePress', id), release: (id) => send('liveRelease', id) });
let tapUndo = null; // the taps before this touch, in case it turns into a scroll
document.addEventListener('pointerdown', (e) => {
  const tb = e.target.closest('#tap');
  if (tb) { e.preventDefault(); tapUndo = { pointer: e.pointerId, taps }; onTap(tb); return; }
  const b = e.target.closest('.lb');
  if (!b || e.button > 0) return;
  livePress.down({ pointerId: e.pointerId, id: b.dataset.lb, flash: !!b.dataset.flash, touch: e.pointerType !== 'mouse', x: e.clientX, y: e.clientY, now: performance.now() });
});
window.addEventListener('pointermove', (e) => livePress.move({ pointerId: e.pointerId, x: e.clientX, y: e.clientY }));
window.addEventListener('pointerup', (e) => { if (tapUndo && tapUndo.pointer === e.pointerId) tapUndo = null; livePress.up({ pointerId: e.pointerId }); });
window.addEventListener('pointercancel', (e) => {
  if (tapUndo && tapUndo.pointer === e.pointerId) { taps = tapUndo.taps; tapUndo = null; }
  livePress.cancel({ pointerId: e.pointerId });
});
$('#pane-live').addEventListener('scroll', () => livePress.scrolled(performance.now()), { passive: true });
$('#live-grid').addEventListener('touchmove', (e) => { if (livePress.holding() && e.cancelable) e.preventDefault(); }, { passive: false });

$('#pair-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const p = $('#pair-pin').value.replace(/\s/g, '');
  if (!/^\d{4,8}$/.test(p)) { $('#pair-err').textContent = 'The code is 8 numbers.'; return; }
  const n = $('#pair-name').value.trim();
  if (n) localStorage.setItem(NAME_KEY, n);
  pin = p; tries = 0;
  $('#pair-err').textContent = '';
  connect();
});

// Reconnect straight away when the tablet wakes up or comes back to this page.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && (!ws || ws.readyState > 1) && pin) { tries = 0; connect(); }
});

connect();
requestAnimationFrame(tick);
window.addEventListener('resize', layout);
layout();
