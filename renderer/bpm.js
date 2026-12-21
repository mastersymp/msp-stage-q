// Song tempo finder ("Detect" next to Song tempo in an audio cue's info).
// Works on the decoded audio: an onset envelope (how suddenly the sound gets louder, 100 times
// a second), then the repeat time that lines up best with itself (autocorrelation), with a gentle
// preference for 70-180 BPM so a half- or double-time answer is folded back into that range.
// Pure maths, no DOM, so it's unit-tested.

const FPS = 100; // envelope frames per second

// channels: Float32Array per channel. Returns { bpm, firstBeat (s), confidence 0-1 } or null.
export function detectBpm(channels, sampleRate, { from = 0, to = Infinity, maxSeconds = 90 } = {}) {
  if (!channels || !channels.length || !sampleRate) return null;
  const len = channels[0].length;
  const s0 = Math.max(0, Math.floor(from * sampleRate));
  const s1 = Math.min(len, Math.floor(Math.min(to, from + maxSeconds) * sampleRate));
  const hop = Math.max(1, Math.round(sampleRate / FPS));
  const n = Math.floor((s1 - s0) / hop);
  if (n < FPS * 4) return null; // under 4 s: not enough to tell
  // energy of the "changes" in the signal (a simple high-pass), per frame, log-compressed
  const env = new Float32Array(n);
  let prev = 0;
  for (let f = 0; f < n; f++) {
    let e = 0;
    const a = s0 + f * hop;
    for (let i = a; i < a + hop; i++) {
      let x = 0;
      for (const ch of channels) x += ch[i];
      x /= channels.length;
      const d = x - prev; prev = x;
      e += d * d;
    }
    env[f] = Math.log1p(1000 * e / hop);
  }
  const r = bpmFromEnvelope(env);
  return r && { ...r, firstBeat: Math.round((from + r.firstBeat) * 1000) / 1000 };
}

// The tempo of a loudness envelope (log energy, FPS frames per second). Shared with the live
// input listener, which builds the same envelope from a microphone or desk feed as it arrives.
export function bpmFromEnvelope(env) {
  const n = env.length;
  if (n < FPS * 4) return null;
  // onset strength: rises only, minus the local average
  const on = new Float32Array(n);
  for (let f = 1; f < n; f++) on[f] = Math.max(0, env[f] - env[f - 1]);
  const W = 8;
  const sm = new Float32Array(n);
  let acc = 0;
  for (let f = 0; f < n; f++) { acc += on[f]; if (f >= 2 * W + 1) acc -= on[f - 2 * W - 1]; sm[f] = acc / Math.min(f + 1, 2 * W + 1); }
  for (let f = 0; f < n; f++) on[f] = Math.max(0, on[f] - sm[Math.min(n - 1, f + W)]);
  let mean = 0; for (let f = 0; f < n; f++) mean += on[f]; mean /= n;
  if (mean <= 1e-9) return null;
  // autocorrelation over 40-240 BPM
  const minLag = Math.floor((60 * FPS) / 240), maxLag = Math.ceil((60 * FPS) / 40);
  const acf = new Float32Array(maxLag * 2 + 2);
  for (let L = minLag; L <= Math.min(maxLag * 2, n - 1); L++) {
    let s = 0;
    for (let f = 0; f + L < n; f++) s += on[f] * on[f + L];
    acf[L] = s / (n - L);
  }
  const at = (L) => { const i = Math.floor(L), k = L - i; return i + 1 < acf.length ? acf[i] * (1 - k) + acf[i + 1] * k : 0; };
  let best = null;
  for (let L = minLag; L <= maxLag; L++) {
    const bpm = (60 * FPS) / L;
    // a real beat also lines up at twice the gap; prefer tempos near 120 a little
    const w = Math.exp(-0.5 * (Math.log2(bpm / 120) / 1.0) ** 2);
    const score = (at(L) + 0.5 * at(2 * L)) * w;
    if (!best || score > best.score) best = { L, score };
  }
  if (!best) return null;
  // refine to a fraction of a frame (parabola through the peak)
  const L = best.L;
  const y0 = acf[L - 1] || 0, y1 = acf[L], y2 = acf[L + 1] || 0;
  const den = y0 - 2 * y1 + y2;
  const Lf = den < 0 ? L + Math.max(-0.5, Math.min(0.5, (0.5 * (y0 - y2)) / den)) : L;
  let bpm = (60 * FPS) / Lf;
  while (bpm < 70) bpm *= 2;
  while (bpm > 180) bpm /= 2;
  bpm = Math.round(bpm * 10) / 10;
  // where the first beat falls: the offset whose every-beat frames have the most onsets
  const step = (60 * FPS) / bpm;
  let bestP = 0, bestS = -1;
  for (let p = 0; p < step; p++) {
    let s = 0;
    for (let t = p; t < n; t += step) s += on[Math.round(t)] || 0;
    if (s > bestS) { bestS = s; bestP = p; }
  }
  const peakRatio = acf[L] / (mean * mean + 1e-12);
  const confidence = Math.max(0, Math.min(1, (peakRatio - 1) / 4));
  return { bpm, firstBeat: bestP / FPS, confidence: Math.round(confidence * 100) / 100 };
}

export const ENVELOPE_FPS = FPS;
