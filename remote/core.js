// Small helpers for the remote page (kept separate so they can be tested).

export function fmt(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const m = Math.floor(s / 60);
  const r = Math.floor(s - m * 60);
  return `${m}:${String(r).padStart(2, '0')}`;
}

// Where a playing cue is now: the last position StageQ sent, moved on by the time since.
export function livePos(run, receivedAt, now) {
  if (!run) return 0;
  if (run.paused) return run.pos;
  return Math.min(run.end, run.pos + Math.max(0, (now - receivedAt) / 1000));
}

// The pairing code can come from the QR code (?pin=1234) or from what was typed last time.
export function pinFrom(search, saved) {
  const m = /[?&]pin=(\d{4,8})\b/.exec(search || '');
  if (m) return m[1];
  return /^\d{4,8}$/.test(saved || '') ? saved : '';
}

// Wait before reconnecting: quick at first, then every few seconds.
export const retryDelay = (tries) => Math.min(5000, 300 * 2 ** Math.max(0, tries));

// Text colour that reads on a button colour.
export function inkOn(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return '#151510';
  const n = parseInt(m[1], 16);
  const l = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return l > 0.55 ? '#151510' : '#ffffff';
}
