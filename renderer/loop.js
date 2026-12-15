// Loop / repeat maths for audio cues, kept free of Web Audio so it can be tested.
//
// A looping cue plays from its Start point to its End point, then jumps back to Start, again and
// again. `cue.loop` turns it on; `cue.loopTimes` is how many times it plays in all (blank or 0 =
// until it is stopped). Each time through is a "pass", counted from 0.

// How many times a cue plays: 1 when it doesn't loop, Infinity for "until stopped".
export function loopCount(cue) {
  if (!cue || !cue.loop) return 1;
  const n = Math.floor(Number(cue.loopTimes) || 0);
  return n >= 1 ? n : Infinity;
}

// Where a looping run is, `elapsed` seconds after it was started at file position `offset`
// during pass `pass`. Returns the file position, the pass it's in, and whether it has finished.
export function loopState({ offset, pass = 0, loopStart = 0, end, count = 1 }, elapsed) {
  const p = offset + Math.max(0, elapsed);
  if (p < end) return { pos: p, pass, done: false };
  const len = end - loopStart;
  if (count - pass <= 1 || !(len > 0.001)) return { pos: end, pass, done: true };
  const over = p - end;
  const k = Math.floor(over / len);
  if (pass + 1 + k >= count) return { pos: end, pass: count - 1, done: true };
  return { pos: loopStart + (over - k * len), pass: pass + 1 + k, done: false };
}

// Seconds played since the Start point, counting every pass ("virtual time"). Fades use this, so
// a loop fades in only on its first pass and out only at the end of its last one.
export function loopTime({ loopStart = 0, end }, pos, pass = 0) {
  return pass * Math.max(0, end - loopStart) + (pos - loopStart);
}

// Total length of all passes from the Start point (Infinity when it loops until stopped).
export function loopTotal({ loopStart = 0, end, count = 1 }) {
  return count === Infinity ? Infinity : count * Math.max(0, end - loopStart);
}

// Short label for the cue list: "↻ 2/4", or "↻ 3" when it loops until stopped.
export function loopLabel(count, pass) {
  if (!(count > 1)) return '';
  return count === Infinity ? `↻ ${pass + 1}` : `↻ ${pass + 1}/${count}`;
}
