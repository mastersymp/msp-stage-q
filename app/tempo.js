// Tap tempo, shared by StageQ (TAP button / T key) and the remote's TAP button.
// No imports: the remote page loads this file straight from StageQ.
//
// - A pause longer than `gap` ms starts a new tapping sequence.
// - A tap that's way off the rhythm so far (under 60% or over 160% of the usual gap)
//   starts a new sequence from the tap before it, so one stray tap can't drag the tempo.
// - The tempo is the average of the recent gaps with the highest and lowest left out
//   (once there are 4 or more), so small wobbles even out.
export function tapTempo(taps, now, { gap = 2000, keep = 8 } = {}) {
  let seq = (taps || []).filter((x) => Number.isFinite(x) && x <= now);
  if (seq.length && now - seq[seq.length - 1] > gap) seq = [];
  if (seq.length >= 2) {
    const ints = seq.slice(1).map((x, i) => x - seq[i]);
    const med = median(ints);
    const d = now - seq[seq.length - 1];
    if (d < med * 0.6 || d > med * 1.6) seq = [seq[seq.length - 1]];
  }
  seq.push(now);
  seq = seq.slice(-keep);
  if (seq.length < 2) return { taps: seq, bpm: null };
  let ints = seq.slice(1).map((x, i) => x - seq[i]).filter((v) => v > 0);
  if (!ints.length) return { taps: seq, bpm: null };
  if (ints.length >= 4) ints = [...ints].sort((a, b) => a - b).slice(1, -1);
  const avg = ints.reduce((s, v) => s + v, 0) / ints.length;
  const bpm = Math.round((60000 / avg) * 10) / 10;
  return { taps: seq, bpm: Math.max(20, Math.min(300, bpm)) };
}

function median(a) {
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
