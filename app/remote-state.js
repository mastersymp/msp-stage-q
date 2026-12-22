// What a remote (tablet / phone) is told about the show. Kept small and plain:
// the remote only shows it and sends commands back, it never edits the show.

const r1 = (n) => Math.round((Number(n) || 0) * 10) / 10;

export function cueLength(c) {
  if (c.type === 'light' && Number(c.length) > 0) return Number(c.length);
  if (c.type !== 'audio') return Number(c.fade) || 0;
  const d = Number(c.duration) || 0;
  const end = c.endAt > 0 ? Math.min(c.endAt, d) : d;
  return Math.max(0, end - (Number(c.startAt) || 0));
}

// show: the show object. runs: [{ cueId, pos, end, paused }]. waits: [{ cueId, kind, left }].
// live: { on: Set of button ids }. lightOf(cue): what a cue does to the lights, for the remote's list
// ({ look, color, fade } for a lighting cue, { changes, looks } for a song with a lighting timeline). extra: anything else at the top level (title, flags...).
export function buildRemoteState({ show, standbyId, standbyEnd, runs = [], waits = [], liveOn = new Set(), lightOf = () => null, labelOf = (b) => b.label || '', colorOf = (b) => b.color || '#888888', extra = {} }) {
  const cues = (show.cues || []).map((c) => ({
    id: c.id,
    number: String(c.number ?? ''),
    name: String(c.name ?? ''),
    type: c.type,
    length: r1(cueLength(c)),
    ...(c.type === 'light' && Number(c.length) > 0 ? { timed: true } : {}), // a lighting cue that plays along its own timeline
    startAt: r1(c.startAt),
    follow: c.follow || 'none',
    preWait: r1(c.preWait),
    postWait: r1(c.postWait),
    notes: String(c.notes ?? ''),
    ...(c.color ? { color: String(c.color) } : {}),
    ...(c.target ? { target: String(c.target) } : {}),
    ...(lightOf(c) ? { light: lightOf(c) } : {}),
  }));
  const live = show.live || {};
  return {
    t: 'state',
    ...extra,
    standbyId: standbyEnd ? null : standbyId || null,
    cues,
    runs: runs.map((r) => ({
      id: r.cueId, pos: r1(r.pos), end: r1(r.end), paused: !!r.paused,
      // Looping cues: where it jumps back to, which time through, and how many more (-1 = until stopped).
      ...(r.loopsLeft ? { loopStart: r1(r.loopStart), pass: r.pass || 0, loopsLeft: r.loopsLeft } : {}),
    })),
    waits: waits.map((w) => ({ id: w.cueId, kind: w.kind, left: r1(w.left) })),
    live: {
      columns: Number(live.columns) || 6,
      buttons: (live.buttons || []).filter((b) => b.col != null).map((b) => ({
        id: b.id, label: String(labelOf(b) || ''), color: colorOf(b), flash: b.mode === 'flash',
        col: b.col, row: b.row, w: b.w || 1, h: b.h || 1, on: liveOn.has(b.id),
      })),
    },
  };
}
