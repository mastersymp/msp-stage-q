// Web Audio playback engine with multichannel routing (music pair + LTC channel).
import { renderLtc, parseTimecode } from './ltc.js';
import { loopCount, loopState, loopTime, loopTotal } from './loop.js';
import { volumeGainAt } from './automation.js';

export const dbToGain = (db) => (db <= -60 ? 0 : Math.pow(10, db / 20));

export const RIDE_MIN_DB = -40;

export class AudioEngine {
  constructor() {
    this.ctx = new AudioContext({ latencyHint: 'interactive' });
    this.musicBus = this.ctx.createGain();
    this.ltcBus = this.ctx.createGain();
    this.settings = { deviceId: '', musicCh: 1, ltcCh: 0, ltcLevelDb: -10, ltcRate: '30' };
    this.buffers = new Map(); // path -> {buffer, peaks}
    this.peaks = new Map(); // path -> peaks (kept even when the buffer is evicted)
    this.loading = new Map(); // path -> Promise
    this.ltcCache = new Map(); // key -> AudioBuffer (small LRU)
    this.splitter = null;
    this.merger = null;
    this.setupRouting();
  }

  get maxChannels() { return this.ctx.destination.maxChannelCount || 2; }

  setupRouting() {
    const ctx = this.ctx;
    try { this.musicBus.disconnect(); } catch { /* */ }
    try { this.ltcBus.disconnect(); } catch { /* */ }
    try { this.splitter && this.splitter.disconnect(); } catch { /* */ }
    try { this.merger && this.merger.disconnect(); } catch { /* */ }
    const max = Math.max(2, this.maxChannels);
    const dest = ctx.destination;
    dest.channelCount = max;
    dest.channelCountMode = 'explicit';
    dest.channelInterpretation = 'discrete';
    this.merger = ctx.createChannelMerger(max);
    this.splitter = ctx.createChannelSplitter(2);
    this.musicBus.channelCount = 2;
    this.musicBus.channelCountMode = 'explicit';
    this.musicBus.channelInterpretation = 'speakers'; // mono files go to both sides
    this.musicBus.connect(this.splitter);
    const l = Math.min(max - 1, Math.max(0, (this.settings.musicCh || 1) - 1));
    const r = Math.min(max - 1, l + 1);
    this.splitter.connect(this.merger, 0, l);
    this.splitter.connect(this.merger, 1, r);
    const ltc = Number(this.settings.ltcCh) || 0;
    if (ltc > 0 && ltc <= max) {
      this.ltcBus.connect(this.merger, 0, ltc - 1);
    }
    this.ltcBus.gain.value = dbToGain(Number(this.settings.ltcLevelDb) || -10);
    this.merger.connect(dest);
  }

  get ltcEnabled() {
    const ltc = Number(this.settings.ltcCh) || 0;
    return ltc > 0 && ltc <= Math.max(2, this.maxChannels);
  }

  async applySettings(s) {
    const deviceChanged = s.deviceId !== undefined && s.deviceId !== this.settings.deviceId;
    this.settings = { ...this.settings, ...s };
    if (deviceChanged && this.ctx.setSinkId) {
      try { await this.ctx.setSinkId(this.settings.deviceId || ''); } catch (e) { console.warn('setSinkId failed', e); }
    }
    this.setupRouting();
  }

  static async listOutputDevices() {
    try {
      const devs = await navigator.mediaDevices.enumerateDevices();
      return devs.filter((d) => d.kind === 'audiooutput' && d.deviceId !== 'default' && d.deviceId !== 'communications')
        .map((d) => ({ id: d.deviceId, label: d.label || 'Output device' }));
    } catch { return []; }
  }

  async load(path) {
    if (this.buffers.has(path)) return this.buffers.get(path);
    if (this.loading.has(path)) return this.loading.get(path);
    const p = (async () => {
      const bytes = await window.msp.readFile(path);
      const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      const buffer = await this.ctx.decodeAudioData(ab);
      let peaks = this.peaks.get(path);
      if (!peaks || Math.abs(peaks.duration - buffer.duration) > 0.05) {
        peaks = await computePeaksAsync(buffer);
        if (window.msp.savePeaks) window.msp.savePeaks(path, peaks).catch(() => {});
      }
      this.peaks.set(path, peaks);
      const entry = { buffer, peaks };
      this.buffers.set(path, entry);
      return entry;
    })();
    this.loading.set(path, p);
    try { return await p; } finally { this.loading.delete(path); }
  }

  // Drop decoded audio not in `keep` once more than `max` files are held.
  evict(keep, max = 6) {
    if (this.buffers.size <= max) return;
    for (const path of [...this.buffers.keys()]) {
      if (this.buffers.size <= max) break;
      if (!keep.has(path)) this.buffers.delete(path);
    }
  }

  ltcBufferFor(cue, duration) {
    const rate = this.settings.ltcRate || '30';
    const start = parseTimecode(cue.timecode && cue.timecode.start, rate);
    if (start == null) return null;
    const key = `${cue.id}|${start}|${rate}|${duration.toFixed(3)}|${this.ctx.sampleRate}`;
    if (this.ltcCache.has(key)) {
      const b = this.ltcCache.get(key);
      this.ltcCache.delete(key); this.ltcCache.set(key, b); // LRU bump
      return b;
    }
    const samples = renderLtc({ startFrames: start, durationSec: duration, sampleRate: this.ctx.sampleRate, rate });
    const buf = this.ctx.createBuffer(1, samples.length, this.ctx.sampleRate);
    buf.copyToChannel(samples, 0);
    this.ltcCache.set(key, buf);
    while (this.ltcCache.size > 2) this.ltcCache.delete(this.ltcCache.keys().next().value);
    return buf;
  }

  // Start playback of `cue` from file position `from`. Returns a run object.
  start(cue, entry, from, onEnded) {
    const ctx = this.ctx;
    if (ctx.state === 'suspended') ctx.resume();
    const buffer = entry.buffer;
    const end = cue.endAt && cue.endAt > 0 ? Math.min(cue.endAt, buffer.duration) : buffer.duration;
    const gain = ctx.createGain();
    // A second gain after the cue's own volume, fades and automation: the Perform volume slider.
    const ride = ctx.createGain();
    // A third gain for Pause / Resume fades (down before it pauses, back up as it resumes).
    const hold = ctx.createGain();
    gain.connect(ride);
    ride.connect(hold);
    hold.connect(this.musicBus);
    const vol = dbToGain(Number(cue.volumeDb) || 0);
    const run = {
      cueId: cue.id, entry, gain, ride, hold, rideDb: 0, end, vol, sources: [], paused: false, pausePos: 0,
      auto: cue.volAuto || null, // volume automation points
      startCtx: 0, offset: from, stopping: false, onEnded, ltc: null,
      // Looping: plays Start→End `count` times (Infinity = until stopped); `pass` counts from 0.
      loopStart: Math.max(0, Math.min(end, cue.startAt || 0)), count: loopCount(cue), pass: 0,
    };
    if (cue.timecode && cue.timecode.enabled && this.ltcEnabled) {
      run.ltc = this.ltcBufferFor(cue, buffer.duration);
    }
    // Fade in only when it starts from the top (not when you play from the middle).
    run.env = { startAt: cue.startAt || 0, fadeIn: from <= (cue.startAt || 0) + 0.01 ? Math.max(0, Number(cue.fadeIn) || 0) : 0, fadeOut: Math.max(0, Number(cue.fadeOut) || 0) };
    this._startSources(run, from);
    return run;
  }

  // A lighting cue with a length: the same kind of run with no sound in it, so pause, seek, loop,
  // stop, the clock and the remote treat it like a song. It keeps its own time, so the lights
  // carry on even if the audio device goes away.
  startSilent(cue, length, from, onEnded) {
    const run = {
      cueId: cue.id, silent: true, rideDb: 0, end: length, vol: 1, sources: [], paused: false, pausePos: 0, auto: null,
      startCtx: 0, offset: from, stopping: false, onEnded, ltc: null, env: null,
      loopStart: 0, count: loopCount(cue), pass: 0,
    };
    this._startSources(run, Math.max(0, Math.min(length, from)));
    return run;
  }

  // A silent run's length changed while it plays. False: it's already past the new end.
  setLength(run, length) {
    if (length === run.end) return true;
    const s = this.state(run);
    if (s.pos >= length) { if (run.count - s.pass <= 1) return false; s.pos = 0; }
    run.end = length; run.pass = s.pass;
    if (run.paused) { run.pausePos = s.pos; return true; }
    this._startSources(run, s.pos);
    return true;
  }

  _now(run) { return run.silent ? performance.now() / 1000 : this.ctx.currentTime; }

  // Where a run is now: file position + which pass of its loop.
  state(run) {
    if (run.paused) return { pos: run.pausePos, pass: run.pass, done: false };
    return loopState(run, this._now(run) - run.startCtx);
  }

  _startSources(run, from) {
    if (run.silent) {
      clearTimeout(run.endTimer);
      run.startCtx = this._now(run);
      run.offset = from;
      const left = loopTotal(run) - loopTime(run, from, run.pass);
      if (left !== Infinity) this._endSilentIn(run, left);
      return;
    }
    const ctx = this.ctx;
    const when = ctx.currentTime + 0.02;
    const dur = Math.max(0, run.end - from);
    const len = run.end - run.loopStart;
    // More passes to come: let the buffer loop itself (gapless, sample accurate) and stop it
    // when the last pass ends.
    const loops = run.count - run.pass > 1 && len > 0.05;
    const stopAt = loops && run.count !== Infinity ? when + dur + (run.count - run.pass - 1) * len : null;
    const play = (buffer, dest) => {
      const s = ctx.createBufferSource();
      s.buffer = buffer;
      s.connect(dest);
      if (loops) {
        s.loop = true; s.loopStart = run.loopStart; s.loopEnd = run.end;
        s.start(when, from);
        if (stopAt != null) s.stop(stopAt);
      } else {
        s.start(when, from, dur);
      }
      return s;
    };
    const src = play(run.entry.buffer, run.gain);
    const sources = [src];
    if (run.ltc) sources.push(play(run.ltc, this.ltcBus));
    src.onended = () => {
      if (run.sources[0] !== src) return; // replaced by seek/pause
      if (!run.stopping && !run.paused) run.onEnded && run.onEnded(run, 'ended');
    };
    run.sources = sources;
    run.startCtx = when;
    run.offset = from;
    this._scheduleEnvelope(run, loopTime(run, from, run.pass), when);
  }

  // Timers can't wait longer than about 24 days, and may fire a touch early: check, then wait again.
  _endSilentIn(run, left) {
    run.endTimer = setTimeout(() => {
      if (run.stopping || run.paused) return;
      const s = this.state(run);
      if (s.done) { run.onEnded && run.onEnded(run, 'ended'); return; }
      this._endSilentIn(run, loopTotal(run) - loopTime(run, s.pos, s.pass));
    }, Math.min(2e9, Math.max(0, left * 1000)));
  }

  // Level at "loop time" `v` (seconds since the Start point, counting every pass):
  // volume (with its automation, which repeats each pass) x fade in (first pass only) x fade out
  // (end of the last pass only).
  envelopeAt(run, v, pass) {
    const e = run.env || {};
    let k = 1;
    if (e.fadeIn > 0) k *= Math.max(0, Math.min(1, v / e.fadeIn));
    const total = loopTotal(run);
    if (e.fadeOut > 0 && total !== Infinity) k *= Math.max(0, Math.min(1, (total - v) / e.fadeOut));
    if (!run.auto || !run.auto.length) return run.vol * k;
    const len = run.end - (run.loopStart || 0);
    const p = pass ?? (len > 0 ? Math.max(0, Math.min((run.count || 1) - 1, Math.floor(v / len))) : 0);
    return volumeGainAt(run.vol, run.auto, (run.loopStart || 0) + v - p * len) * k;
  }

  // Schedule the gain from loop time `v` (heard at context time `at`) to the end.
  _scheduleEnvelope(run, v, at) {
    clearTimeout(run.autoTimer);
    if (run.stopping || run.silent) return;
    if (run.auto && run.auto.length) { this._scheduleAutomated(run, v, at); return; }
    const g = run.gain.gain, e = run.env || {};
    const total = loopTotal(run);
    g.cancelScheduledValues(this.ctx.currentTime);
    g.setValueAtTime(this.envelopeAt(run, v), Math.max(this.ctx.currentTime, at));
    const pts = [e.fadeIn || 0, total - (e.fadeOut || 0), total].filter((p) => Number.isFinite(p) && p > v + 0.001).sort((a, b) => a - b);
    for (const p of pts) g.linearRampToValueAtTime(this.envelopeAt(run, p), at + (p - v));
  }

  // The same with volume automation: pass by pass, from point to point. The line is straight in
  // fader travel, not in gain, so each stretch is made of short linear ramps that follow its curve.
  // A loop is scheduled about a minute ahead and topped up from there.
  _scheduleAutomated(run, v, at) {
    const g = run.gain.gain, e = run.env || {}, now = this.ctx.currentTime;
    const total = loopTotal(run), len = run.end - run.loopStart;
    g.cancelScheduledValues(now);
    if (!(len > 0.001)) { g.setValueAtTime(this.envelopeAt(run, v), Math.max(now, at)); return; }
    const until = run.count > 1 ? Math.min(total, v + Math.max(60, 2 * len)) : total;
    for (let p = Math.max(0, Math.floor(v / len)); p * len < until; p++) {
      const base = p * len, from = Math.max(v, p === 0 ? v : base), to = base + len;
      const marks = [...run.auto.map((q) => base + q.t - run.loopStart), e.fadeIn || 0, total - (e.fadeOut || 0)]
        .filter((m) => Number.isFinite(m) && m > from + 0.001 && m < to - 0.001).sort((a, b) => a - b);
      marks.push(to);
      let a = from;
      g.setValueAtTime(this.envelopeAt(run, a, p), Math.max(now, at + a - v));
      for (const b of marks) {
        if (b - a <= 0) continue;
        const n = Math.max(1, Math.min(24, Math.ceil((b - a) / 0.05)));
        for (let i = 1; i <= n; i++) {
          const x = a + ((b - a) * i) / n;
          g.linearRampToValueAtTime(this.envelopeAt(run, x, p), at + x - v);
        }
        a = b;
      }
    }
    if (until < total) run.autoTimer = setTimeout(() => this._rescheduleNow(run), (until - v) * 500);
  }

  // Volume automation points changed (also while it plays).
  setAutomation(run, points) {
    run.auto = points && points.length ? points : null;
    this._rescheduleNow(run);
  }

  _rescheduleNow(run) {
    if (run.paused) return;
    const s = this.state(run);
    this._scheduleEnvelope(run, loopTime(run, s.pos, s.pass), this.ctx.currentTime);
  }

  // Change fades while it plays (dragging the handles on the waveform).
  setEnvelope(run, { fadeIn, fadeOut }) {
    if (!run.env) return;
    if (fadeIn != null && run.env.fadeIn !== 0) run.env.fadeIn = Math.max(0, fadeIn);
    if (fadeOut != null) run.env.fadeOut = Math.max(0, fadeOut);
    this._rescheduleNow(run);
  }

  // Loop turned on/off or the number of times changed while it plays.
  setLoop(run, cue) {
    const s = this.state(run);
    let count = loopCount(cue);
    if (count <= s.pass) count = s.pass + 1; // already past that many: finish this pass
    if (count === run.count) return;
    run.count = count;
    run.pass = s.pass;
    if (run.paused) return;
    this._stopSources(run);
    this._startSources(run, s.pos);
  }

  // Let a looping cue play to the end of this pass and then stop (or follow on), with no gap.
  endLoop(run) {
    const s = this.state(run);
    if (run.count - s.pass <= 1) return false;
    run.count = s.pass + 1;
    if (run.paused) { run.pass = s.pass; return true; }
    if (run.silent) { run.pass = s.pass; this._startSources(run, s.pos); return true; }
    const at = this.ctx.currentTime + Math.max(0, run.end - s.pos);
    // The sources keep their own loop count; moving their stop time ends them after this pass.
    // run.offset/pass stay as they were so state() still counts from the start of the sources.
    try {
      for (const src of run.sources) src.stop(at);
    } catch {
      // Older engines refuse a second stop(): restart from here instead (a tiny skip).
      run.pass = s.pass;
      this._stopSources(run);
      this._startSources(run, s.pos);
      return true;
    }
    this._scheduleEnvelope(run, loopTime(run, s.pos, s.pass), this.ctx.currentTime);
    return true;
  }

  _stopSources(run) {
    clearTimeout(run.autoTimer);
    clearTimeout(run.endTimer);
    const old = run.sources;
    run.sources = [];
    for (const s of old) { try { s.onended = null; s.stop(); } catch { /* */ } try { s.disconnect(); } catch { /* */ } }
  }

  position(run) {
    return this.state(run).pos;
  }

  seek(run, pos) {
    pos = Math.max(0, Math.min(run.end - 0.01, pos));
    const s = this.state(run);
    run.pass = s.pass; // a seek stays in the same pass of a loop
    if (run.paused) { run.pausePos = pos; return; }
    this._stopSources(run);
    this._startSources(run, pos);
  }

  // Pause, fading out over `fade` seconds first (it keeps playing while it fades; run.pausing).
  pause(run, fade = 0) {
    if (run.paused || run.pausing) return;
    const doPause = () => {
      clearTimeout(run.pauseTimer);
      run.pausing = false;
      const s = this.state(run);
      run.pausePos = s.pos;
      run.pass = s.pass;
      run.paused = true;
      this._stopSources(run);
    };
    if (fade > 0 && run.hold) {
      const t = this.ctx.currentTime, g = run.hold.gain;
      g.cancelScheduledValues(t);
      g.setValueAtTime(g.value, t);
      g.linearRampToValueAtTime(0, t + fade);
      run.pausing = true;
      run.pauseTimer = setTimeout(() => { if (run.pausing) { doPause(); run.onPaused && run.onPaused(run); } }, fade * 1000);
      return;
    }
    doPause();
  }

  // Resume, fading back in over `fade` seconds. Resuming while a pause is still fading out
  // takes it straight back up from where the fade got to.
  resume(run, fade = 0) {
    if (!run.paused && !run.pausing) return;
    const t = this.ctx.currentTime, g = run.hold && run.hold.gain;
    if (run.pausing) {
      clearTimeout(run.pauseTimer);
      run.pausing = false;
    } else {
      run.paused = false;
      if (g) { g.cancelScheduledValues(t); g.setValueAtTime(fade > 0 ? 0 : 1, t); }
      this._startSources(run, run.pausePos);
    }
    if (!g) return;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    if (fade > 0) g.linearRampToValueAtTime(1, t + fade);
    else g.setValueAtTime(1, t);
  }

  setVolume(run, db) {
    run.vol = dbToGain(db);
    this._rescheduleNow(run);
  }

  // Louder or quieter for this time only, on top of the cue's volume (the slider in Perform).
  // Glides over a few ms so moving it doesn't click; the bottom of the slider is silence.
  setRide(run, db) {
    if (run.silent) return;
    run.rideDb = db;
    run.ride.gain.setTargetAtTime(db <= RIDE_MIN_DB ? 0 : dbToGain(db), this.ctx.currentTime, 0.02);
  }

  stop(run, fade = 0) {
    if (run.silent) { // nothing to fade: the lights hold where they are
      if (run.stopping) return;
      run.stopping = true;
      this._stopSources(run);
      run.onEnded && run.onEnded(run, 'stopped');
      return;
    }
    const t = this.ctx.currentTime;
    // Already fading out: only a quicker stop takes over (Panic during a long fade).
    if (run.stopping && t + fade >= run.stopBy) return;
    run.stopping = true;
    run.stopBy = t + fade;
    clearTimeout(run.stopTimer);
    clearTimeout(run.pauseTimer);
    run.pausing = false;
    clearTimeout(run.autoTimer);
    const g = run.gain.gain;
    const finish = () => {
      this._stopSources(run);
      try { run.gain.disconnect(); run.ride.disconnect(); run.hold && run.hold.disconnect(); } catch { /* */ }
      run.onEnded && run.onEnded(run, 'stopped');
    };
    if (fade > 0 && !run.paused) {
      g.cancelScheduledValues(t);
      g.setValueAtTime(g.value, t);
      g.linearRampToValueAtTime(0, t + fade);
      run.stopTimer = setTimeout(finish, fade * 1000 + 30);
    } else {
      finish();
    }
  }
}

// Waveform from the on-disk cache (made the last time this file was decoded), so long files
// show their waveform at once without decoding.
AudioEngine.prototype.loadCachedPeaks = async function (path) {
  if (this.peaks.has(path) || !window.msp.loadPeaks) return this.peaks.get(path) || null;
  try {
    const p = await window.msp.loadPeaks(path);
    if (p && p.min && p.max) { const q = { ...p, min: new Float32Array(p.min), max: new Float32Array(p.max) }; this.peaks.set(path, q); return q; }
  } catch { /* no cache */ }
  return null;
};

// Same as computePeaks, but gives the screen a turn every ~25 ms so a long file (a 35-minute
// recording is ~100 million samples) doesn't freeze the app while its waveform is made.
export async function computePeaksAsync(buffer, bucket = 512) {
  const n = Math.ceil(buffer.length / bucket);
  const min = new Float32Array(n), max = new Float32Array(n);
  const a = buffer.getChannelData(0);
  const b = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : null;
  const len = buffer.length;
  let t0 = performance.now();
  for (let k = 0; k < n; k++) {
    let lo = 1, hi = -1;
    const s0 = k * bucket, s1 = Math.min(len, s0 + bucket);
    if (b) for (let i = s0; i < s1; i++) { const v = (a[i] + b[i]) * 0.5; if (v < lo) lo = v; if (v > hi) hi = v; }
    else for (let i = s0; i < s1; i++) { const v = a[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
    min[k] = lo; max[k] = hi;
    if ((k & 1023) === 0 && performance.now() - t0 > 25) { await new Promise((r) => setTimeout(r, 0)); t0 = performance.now(); }
  }
  return { min, max, bucket, sampleRate: buffer.sampleRate, duration: buffer.duration };
}

// Min/max peaks per 512-sample bucket (mono mix) for waveform drawing.
export function computePeaks(buffer, bucket = 512) {
  const n = Math.ceil(buffer.length / bucket);
  const min = new Float32Array(n);
  const max = new Float32Array(n);
  const chans = [];
  for (let c = 0; c < Math.min(2, buffer.numberOfChannels); c++) chans.push(buffer.getChannelData(c));
  for (let b = 0; b < n; b++) {
    let lo = 1, hi = -1;
    const s0 = b * bucket, s1 = Math.min(buffer.length, s0 + bucket);
    for (let i = s0; i < s1; i++) {
      let v = 0;
      for (const ch of chans) v += ch[i];
      v /= chans.length;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    min[b] = lo; max[b] = hi;
  }
  return { min, max, bucket, sampleRate: buffer.sampleRate, duration: buffer.duration };
}
