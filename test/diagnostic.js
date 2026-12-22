// Runs the diagnostic shows the way a tester does, in the real app, and checks what comes out:
// the DMX that StageQ sends (Art-Net on 127.0.0.1) and the sound on its left and right outputs.
//   npm run test:diagnostic                    everything (about 12 minutes)
//   ONLY=205,301-305 npm run test:diagnostic   some cues of the main show (U:103 = the two-universe show)
// Parts can run side by side when each has its own HOST_IP (127.0.0.2, 127.0.0.3...). Don't run it with test/e2e.js.
const { app, BrowserWindow } = require('electron');
const dgram = require('dgram');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'msp-diag-'));
app.setPath('userData', path.join(tmp, 'userData'));
app.commandLine.appendSwitch('use-angle', 'swiftshader');
app.commandLine.appendSwitch('enable-unsafe-swiftshader');
app.setVersion(require('../package.json').version);
const SHOTS = process.env.SHOTS || '';
const HOST = process.env.HOST_IP || '127.0.0.1'; // parts run side by side need an address each, e.g. 127.0.0.2
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const frames = []; // { t, d: Buffer(1024) }: both universes, each time something changes
const now = Buffer.alloc(1024);
const rx = dgram.createSocket({ type: 'udp4', reuseAddr: true });
rx.on('message', (m) => {
  if (m.toString('ascii', 0, 7) !== 'Art-Net') return;
  const u = m.readUInt16LE(14), d = m.subarray(18);
  if (u > 1 || now.subarray(u * 512, u * 512 + d.length).equals(d)) return;
  d.copy(now, u * 512);
  frames.push({ t: Date.now(), d: Buffer.from(now) });
});
rx.bind(6454, HOST);
require('../main.js');

const wants = (() => {
  const list = (process.env.ONLY || '').split(',').filter(Boolean);
  return (prefix, n) => !list.length || list.some((x) => { const m = x.match(/^(U:)?(\d+)(?:-(\d+))?$/); return m && (m[1] || '') === prefix && n >= Number(m[2]) && n <= Number(m[3] || m[2]); });
})();

// ---- reading what came out
const near = (a, b, tol) => Math.abs(a - b) <= tol;
function lightsOf(show) {
  const fxs = [...show.fixtures].sort((a, b) => a.stage.x - b.stage.x);
  const PROFILE = { rgbwauv: ['Red', 'Green', 'Blue', 'White', 'Amber', 'UV'], dimmer: ['Dimmer'], mover: ['Pan', 'Tilt', 'Dimmer', 'Red', 'Green', 'Blue', 'White', 'Strobe'] };
  return fxs.map((f) => {
    const chs = f.channels || PROFILE[f.profile], at = (f.universe - 1) * 512 + f.address - 1;
    const idx = (n) => chs.map((c, i) => (c === n ? at + i : -1)).filter((i) => i >= 0);
    const dim = idx('Dimmer'), R = idx('Red'), G = idx('Green'), B = idx('Blue'), W = idx('White');
    const sec = (d, k) => { const w = W.length ? d[W[k]] : 0; return [d[R[k]] + w, d[G[k]] + w, d[B[k]] + w].map((x) => Math.min(255, x)); };
    const colours = (d) => R.map((_, k) => sec(d, k));
    return {
      id: f.id, name: f.name, universe: f.universe, hasColour: R.length > 0, ch: (n) => idx(n)[0], colours,
      level: (d) => (dim.length ? d[dim[0]] / 255 : 1) * (R.length ? Math.max(...colours(d).flat(), ...['Amber', 'UV'].flatMap((n) => idx(n).map((i) => d[i]))) / 255 : 1),
      name3: (d, k = 0) => { const c = colours(d)[k], top = Math.max(...c); if (top < 8 || (dim.length && d[dim[0]] < 8)) return '-'; return c.map((x) => (x > top * 0.5 ? 1 : 0)).join(''); }, // 100 red, 010 green, 001 blue, 111 white
    };
  });
}
const RED = '100', GREEN = '010', BLUE = '001', WHITE = '111';

class Take { // one test: what came out from GO on
  constructor(L, t0, fr, au, extra) { Object.assign(this, { L, t0, fr, au, extra }); }
  d(t) { let k = this.fr[0]; for (const f of this.fr) { if (f.t - this.t0 <= t * 1000) k = f; else break; } return k.d; }
  levels(t) { const d = this.d(t); return this.L.map((l) => l.level(d)); }
  on(t, min = 0.06) { return this.levels(t).map((v) => (v > min ? '#' : '.')).join(''); }
  cols(t, some = (l) => l.hasColour) { const d = this.d(t); return this.L.filter(some).map((l) => l.name3(d)); }
  sound(a, b) { return this.au.filter((s) => s.t - this.t0 >= a * 1000 && s.t - this.t0 <= b * 1000); }
  vol(t) { const s = this.sound(t - 0.05, t + 0.05); return s.length ? s.reduce((m, x) => m + Math.max(x.l, x.r), 0) / s.length : 0; }
  has(t, f) { const s = this.sound(t - 0.06, t + 0.06); return s.some((x) => x.f.some((g) => near(g, f, 13))); }
  notes(a, b) { const out = []; for (const s of this.sound(a, b)) { const k = NOTES.findIndex((f) => s.f.some((g) => near(g, f, 8))); if (k >= 0 && out[out.length - 1] !== k + 1) out.push(k + 1); } return out.join(''); }
}
const NOTES = [262, 294, 330, 349, 392, 440, 494, 523];
const LOW = 220, HIGH = 880, BEEP = 1000;
const N = 11, all = '#'.repeat(N), none = '.'.repeat(N);
const one = (i, n = N) => Array.from({ length: n }, (_, k) => (k === i ? '#' : '.')).join('');
const every = (arr, v) => arr.length > 0 && arr.every((x) => x === v);
const lit = (list) => list.filter((x) => x === '#').length;
// Patterns seen between two times, in order, without repeats
const seen = (T, a, b, f = (t) => T.on(t)) => { const out = []; for (let t = a; t <= b; t += 0.04) { const x = f(t); if (out[out.length - 1] !== x) out.push(x); } return out; };
const inOrder = (list, want) => { let i = 0; for (const x of list) if (x === want[i]) i += 1; return i === want.length; };
const range = (n, f) => Array.from({ length: n }, (_, i) => f(i));

// number: [seconds to watch, check(T, js) -> true or anything else (shown as the reason), act(js, key) while it runs]
const MAIN = {
  100: [1, (T) => T.on(0.9) === none],
  101: [6.2, (T) => { const s = (t) => T.sound(t - 0.2, t + 0.2).map((x) => [x.l > 0.02, x.r > 0.02].map(Number).join('')); return [every(s(0.9), '10') && T.has(0.9, LOW), every(s(2.9), '01') && T.has(2.9, HIGH), every(s(4.9), '11')]; }],
  102: [8.3, (T) => [T.notes(0, 8.2) === '12345678', T.sound(0.3, 7.5).filter((x) => x.l > 0.02).every((x) => near(x.l / x.r, 1, 0.02))]],
  ...Object.fromEntries([103, 104, 105, 106].map((n) => [n, [2.4, (T) => T.notes(0, 2.3) === '1234' || T.notes(0, 2.3)]])),
  107: [4.4, (T) => [T.has(1, HIGH) && T.has(3.2, HIGH), near(20 * Math.log10(T.vol(3.2) / T.vol(1)), -18, 1)]],
  108: [8.4, (T) => [T.vol(0.3) < 0.25 * T.vol(4), T.vol(1.5) > 0.3 * T.vol(4) && T.vol(1.5) < 0.7 * T.vol(4), T.vol(6.5) < 0.7 * T.vol(4), T.vol(8.3) < 0.01]],
  109: [4.5, (T) => T.notes(0, 4.4) === '3456' || T.notes(0, 4.4)],
  110: [9.5, (T) => [T.notes(0, 9.4) === '123123123' || T.notes(0, 9.4), T.extra.status.some((x) => x.includes('2/3')) && T.extra.status.some((x) => x.includes('3/3'))]],
  111: [6.4, (T) => { const s = T.sound(0.3, 5.7).map((x) => x.l), m = s.reduce((a, b) => a + b) / s.length; return [s.every((x) => near(x / m, 1, 0.03)) || Math.min(...s) / m, T.vol(6.35) < 0.01]; }],
  112: [7.6, (T) => [T.notes(0, 6) === '123123' || T.notes(0, 6), T.sound(5.9, 7.2).some((x) => x.f.some((g) => near(g, BEEP, 15)))], async (js, key) => { await sleep(4000); key('L'); }],
  113: [4.2, (T) => [T.sound(0, 2.9).every((x) => x.l < 0.005), T.has(3.12, BEEP), T.extra.status.some((x) => /[0-3]\.\d/.test(x)) || T.extra.status.slice(0, 3)]],
  114: [6.3, (T) => [T.has(1, LOW) && !T.has(1, HIGH), T.has(3, LOW) && T.has(3, HIGH), !T.has(5, LOW) && T.has(5, HIGH)]],
  115: [5.3, (T) => [T.has(1, LOW), T.vol(3) < 0.005, T.has(4.15, BEEP) || T.has(4.25, BEEP)]],
  116: [12.5, (T) => [T.has(0.5, NOTES[0]) && T.has(0.5, LOW), T.has(4, LOW) && T.notes(3.4, 4.8) === '' || T.notes(3.4, 4.8), /^3?456?$/.test(T.notes(5.3, 7.4)) || T.notes(5.3, 7.4), T.notes(8.95, 9.8) === '' && T.has(9.3, LOW), T.vol(12) < 0.005]],
  117: [8.8, (T) => [T.has(1, LOW) && T.notes(0, 2) === '12', T.vol(3.5) < 0.005, T.has(5.5, LOW) && T.notes(4.8, 6.5) !== '', T.vol(8.5) < 0.005]],
  118: [8.3, (T) => [2, 6].map((t) => near(20 * Math.log10(T.vol(t) / T.vol(0.5)), -24, 1.5)).concat(near(T.vol(3.6) / T.vol(0.5), 1, 0.1))],

  201: [0.8, (T) => T.levels(0.6).every((v) => v === 1) && every(T.cols(0.6), WHITE)],
  202: [12.3, (T) => range(N, (i) => T.on(i + 0.5) === one(i)).concat(T.on(11.5) === one(0))],
  203: [8.9, (T) => [T.on(0.35) === none, near(T.levels(2.55)[0], 0.5, 0.06), T.levels(4.55).every((v) => v > 0.95), near(T.levels(6.55)[0], 0.5, 0.06), T.on(8.8) === none]],
  204: [10.2, (T) => [1, 0.75, 0.5, 0.25, 0.1].map((l, i) => T.levels(i * 2 + 1).every((v) => near(v, l, 0.01)))],
  205: [8.3, (T) => [T.on(4.15) === all && T.on(4.42) === none, late(T)]],
  206: [11.6, (T) => [T.on(1.25) !== T.on(1.75) && lit([...T.on(1.25)]) >= 5, T.on(2.6) === T.on(3.4), near(T.levels(4.5)[0], 0.3, 0.02) && T.on(4.5) === all, seen(T, 7, 9).length >= 4, T.has(6.05, BEEP) || T.sound(5.8, 8).some((x) => x.l > 0.02)]],
  207: [5.2, (T) => [T.on(0.5) !== T.on(1.5), T.on(0.5) === T.on(2.5), T.levels(4.8).every((v) => near(v, 0.3, 0.02))]],
  208: [15.8, (T) => [inOrder(seen(T, 0, 7.8), range(N, (i) => one(i))), inOrder(seen(T, 8, 15.8), range(N, (i) => one(N - 1 - i)))]],
  209: [15, (T) => [inOrder(seen(T, 0, 7.8), ['##.........', '..##.......', '....##.....', '..........#']), inOrder(seen(T, 8.2, 14.8), ['#..#..#..#.', '.#..#..#..#', '..#..#..#..'])]],
  210: [15, (T) => [inOrder(seen(T, 0, 4), ['#.#.#.#.#.#', '.#.#.#.#.#.', '#.#.#.#.#.#']), inOrder(seen(T, 8.2, 14), ['######.....', '......#####', '######.....'])]],
  211: [15.8, (T) => [inOrder(seen(T, 0, 7.8), ['#..........', '###........', '##########.', all]), inOrder(seen(T, 8.2, 15.8), ['.##########', '##.########', '##########.'])]],
  212: [15.8, (T) => [inOrder(seen(T, 0, 7.8), ['#.........#', '.#.......#.', '.....#.....', '#.........#']), inOrder(seen(T, 8.1, 15.8), ['.....#.....', '....#.#....', '#.........#'])]],
  213: [15.8, (T) => { const r = seen(T, 8.2, 15.8); return [inOrder(seen(T, 0, 7.9), [one(0), one(10), one(9), one(8)]), new Set(r).size >= 6 && r.every((x) => lit([...x]) === 1)]; }],
  214: [23, (T) => [range(20, (i) => T.levels(2 + i * 0.1).some((v) => v > 0.1 && v < 0.9)).filter(Boolean).length > 12, range(40, (i) => Math.min(...T.levels(13 + i * 0.2))).every((v) => v > 0.28)]],
  215: [12, (T) => { const c = [0, 4, 8].map((t) => seen(T, t + 0.05, t + 3.95).length); return [near(c[0], 4, 1), near(c[1], 8, 1), near(c[2], 16, 2), c.join()]; }],
  216: [14.6, (T) => { const c = [seen(T, 0.1, 7.9).length, seen(T, 8.2, 14.2).length]; return [near(c[0], 8, 1), near(c[1], 15, 1), late(T, 1, 0.99), c.join()]; }],
  217: [5, (T) => inOrder(seen(T, 0, 4.5), ['######.....', '......#####', '######.....', '......#####'])],
  218: [4.2, (T) => [near(T.levels(2.02)[0], 1, 0.06), near(T.levels(1)[0], 0, 0.06), new Set(T.levels(0.5).map((v) => v.toFixed(2))).size === 1]],
  219: [4.2, (T) => { const s = seen(T, 0.2, 1.9, (t) => { const l = T.levels(t); return l.indexOf(Math.max(...l)); }); return [inOrder(s, [2, 5, 8]) && s.every((x, i) => !i || x > s[i - 1]), s.join()]; }],
  220: [6, (T) => new Set(seen(T, 0.5, 5.8)).size > 8],
  221: [4.4, (T) => [near(T.levels(1)[3], 0.5, 0.06), T.levels(1.9)[3] > 0.9, T.levels(2.15)[3] < 0.15]],
  222: [7, (T) => [near(T.levels(0.6)[0], 0.3, 0.02), near(T.levels(3)[0], 0.65, 0.06), near(T.levels(5.6)[0], 1, 0.01), near(T.levels(6.3)[0], 0.3, 0.02)]],
  223: [8, (T) => [T.levels(2).every((v) => near(v, 0.5, 0.04)), T.levels(4).every((v) => near(v, 1, 0.03)), T.levels(6).every((v) => near(v, 0.5, 0.04))]],
  224: [8, (T) => [near(T.levels(2)[0], 0.5, 0.04), T.levels(2).slice(1).every((v) => v === 1), T.levels(6).slice(1).every((v) => v === 1)]],
  225: [8, (T) => [near(Math.max(...T.levels(2.2)), 0.55, 0.05), T.on(3.7) !== T.on(4.2), Math.max(...T.levels(4)) > 0.95]],

  300: [1, (T) => T.on(0.9) === none],
  301: [8, (T) => [RED, GREEN, BLUE, WHITE].map((c, i) => every(T.cols(i * 2 + 1), c)).concat(T.on(1)[5] === '.')],
  302: [6, (T) => ['011', '101', '110'].map((c, i) => every(T.cols(i * 2 + 1), c))],
  303: [6, (T) => ['White', 'Amber', 'UV'].map((c, i) => T.L.filter((l) => l.ch(c) !== undefined).every((l) => T.d(i * 2 + 1)[l.ch(c)] === 255) && T.L.filter((l) => l.ch(c) === undefined).every((l) => l.level(T.d(i * 2 + 1)) === 0))],
  304: [7, (T) => { const v = range(24, (i) => Math.max(...T.L[1].colours(T.d(1.6 + i * 0.2))[0])); return [every(T.cols(1), BLUE), Math.min(...v) > 120 || Math.min(...v), T.cols(4)[1] === '101', every(T.cols(6.8), RED)]; }],
  305: [4, (T) => [every(T.cols(1), BLUE), T.cols(3)[0] === RED && every(T.cols(3).slice(1), BLUE)]],
  306: [6, (T) => [range(20, (i) => T.levels(0.3 + i * 0.25).filter((_, k) => T.L[k].hasColour && T.L[k].ch('Dimmer') !== undefined).every((v) => near(v, 0.3, 0.02))).every(Boolean), inOrder(seen(T, 0, 3, (t) => T.cols(t).slice(0, 3).join()), ['100,010,001', '001,100,010', '010,001,100'])]],
  307: [6, (T) => range(40, (i) => { const d = T.d(0.2 + i * 0.13), c = T.L.filter((l) => l.level(d) > 0.06); return c.length === 1 && c[0].name3(d) === BLUE; }).filter(Boolean).length > 36],
  308: [5, (T) => [RED, GREEN, BLUE, RED].map((c, i) => every(T.cols(i + 0.5), c))],
  309: [3, (T) => [RED, GREEN, BLUE].map((c, i) => every(T.cols(i + 0.5), c)).concat(T.levels(0.5).filter((_, k) => T.L[k].hasColour).every((v) => v === 1))],
  310: [5, (T) => [T.cols(0.5).join() === range(10, (i) => (i % 2 ? '-' : RED)).join(), T.cols(1.5).join() === range(10, (i) => (i % 2 ? GREEN : '-')).join(), T.on(2.5) === none, every(T.cols(3.5), WHITE), T.on(4.5) === none]],
  311: [4.5, (T) => [new Set(T.cols(1)).size >= 5, T.cols(1)[0] !== T.cols(3)[0]]],
  312: [4.5, (T) => [every(T.cols(0.3), RED), every(T.cols(1), '101'), every(T.cols(2), BLUE), every(T.cols(4), RED)]],
  313: [4.5, (T) => [new Set(T.cols(2)).size >= 5, Math.max(...T.levels(1)) < 0.1, T.cols(0.2)[0] !== T.cols(2)[0]]],
  314: [4, (T) => [every(T.cols(1).slice(5), WHITE), new Set(T.cols(1).slice(0, 5)).size >= 3]],
  315: [8, (T) => [every(T.cols(0.2), RED), every(T.cols(4), '101'), every(T.cols(7.8), RED), near(T.d(2)[T.L[1].ch('Blue')], 128, 10)]],

  401: [3, (T) => [near(seen(T, 0.05, 2.95).filter((x) => x === all).length, 12, 1), seen(T, 0, 3).includes(none)]],
  402: [1, (T) => T.L.every((l) => (l.ch('Strobe') !== undefined ? T.d(0.8)[l.ch('Strobe')] > 100 && l.level(T.d(0.8)) === 1 : l.level(T.d(0.8)) === 0))],
  403: [1, (T) => T.on(0.8) === all && T.L.every((l) => l.ch('Strobe') === undefined || T.d(0.8)[l.ch('Strobe')] === 0)],

  501: [12, async (T, js) => {
    const hits = await js(`(async () => { const A = await import('./aim.js'); const st = window.__msp.S.show.stage; return ${JSON.stringify([1.5, 4.5, 7.5, 10.5].map((t) => [...T.d(t).subarray(0, 512)]))}.map((f) => window.__msp.S.show.fixtures.filter(A.isMover).map((fx) => A.beamHit(A.fixturePos(fx, st), A.beamDir(fx, st, A.readPanTilt(fx, f)), st))); })()`);
    const x = (k, a, b) => hits[k].every((h) => h.surface === 'floor' && h.point[0] > a && h.point[0] < b);
    return [x(0, -0.6, 0.6), x(1, -5.4, -4.2), x(2, 4.2, 5.4), hits[3].every((h) => h.surface === 'wall'), JSON.stringify(hits.map((h) => h.map((q) => `${q.surface} ${q.point.map((v) => v.toFixed(1))}`)))];
  }],
  502: [13, (T) => T.L.filter((l) => l.ch('Pan') !== undefined).map((l) => { const p = range(26, (i) => T.d(0.9 + i * 0.2)[l.ch('Pan')]), up = Math.sign(p[25] - p[0]); return p[0] !== p[25] && p.every((v, i) => !i || (v - p[i - 1]) * up >= 0) && T.d(12.6)[l.ch('Pan')] === p[0]; })],
  503: [15, (T) => { const l = T.L.find((x) => x.ch('Pan') !== undefined), r = (c, a) => { const v = range(70, (i) => T.d(a + i * 0.1)[l.ch(c)]); return Math.max(...v) - Math.min(...v); }; return [r('Pan', 0.5) > 40, r('Tilt', 0.5) === 0, r('Tilt', 8.1) > 40]; }],
  504: [8, (T) => T.L.filter((l) => l.ch('Tilt') !== undefined).map((l) => near(T.d(4)[l.ch('Tilt')], 166, 2) && near(T.d(2)[l.ch('Tilt')], 147, 3))],
  505: [2.5, (T) => [T.on(1.6) === none, T.L.filter((l) => l.ch('Pan') !== undefined).every((l) => T.d(1.6)[l.ch('Pan')] === T.d(0.8)[l.ch('Pan')]), T.on(2.4) === T.on(0.8)], async (js, key) => { await sleep(1000); key('B'); await sleep(1000); key('B'); }],

  601: [1, (T) => T.L.map((l) => (l.name.startsWith('Bar') ? range(4, (k) => l.name3(T.d(0.8), k)).join() === '100,010,001,111' : l.level(T.d(0.8)) === 0))],
  602: [7, (T) => { const s = seen(T, 0.2, 6.8, (t) => bars(T, t)); return [inOrder(s, range(8, (i) => one(i, 8))), s.every((x) => lit([...x]) <= 1)]; }],
  603: [3, (T) => [bars(T, 0.5) === '####....' && T.L[2].name3(T.d(0.5)) === RED, bars(T, 1.5) === '....####' && T.L[8].name3(T.d(1.5)) === BLUE]],
  604: [6, (T) => [new Set(range(4, (k) => T.L[2].colours(T.d(1.6))[k].join())).size === 4, T.L[2].name3(T.d(0.4)) !== T.L[2].name3(T.d(1.9))]],
  605: [6, (T) => [seen(T, 0.4, 5.8, (t) => bars(T, t)).every((x) => lit([...x]) === 7), T.L[2].name3(T.d(3), 0) === BLUE || T.L[2].name3(T.d(3), 1) === BLUE]],

  701: [5, (T) => [T.on(1.1) === T.on(3), T.vol(2.5) < 0.005, T.notes(3.5, 4.8).length >= 1 && T.on(4.8) !== T.on(3)], async (js, key) => { await sleep(1300); key('P'); await sleep(1900); key('P'); }],
  702: [6, (T) => [T.has(0.8, LOW) && T.has(0.8, HIGH), T.has(3, LOW) && !T.has(3, HIGH), T.vol(5.7) < 0.005], async (js, key) => { await sleep(1200); key(','); await sleep(2300); key('.'); }],
  703: [3, (T) => [T.has(0.8, LOW) && T.on(0.8) === all, T.vol(1.6) < 0.005 && T.on(1.6) === none, T.on(2.8) === all], async (js, key) => { await sleep(1100); key('Escape'); await sleep(1100); key('B'); }],
  704: [2.8, (T) => [T.levels(1.4).every((v) => near(v, 0.5, 0.02)), T.levels(2.6).every((v) => v === 1)], async (js) => {
    await sleep(700); await js(GM(50)); await sleep(1000); await js(`document.querySelector('#gm').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`);
  }],
  705: [7, (T) => [T.on(1.3) === none, T.on(3.6) === all && T.levels(3.6)[1] < 0.95, T.on(5.5) === none, T.levels(6.8).every((v) => v === 1)], async (js, key) => { await sleep(700); key('B'); await sleep(1000); key('H'); await sleep(2200); key('H'); await sleep(2000); key('B'); }],
  706: [4.6, (T) => [T.on(0.5) !== T.on(2.5), T.notes(2.2, 2.8) === '7' || T.notes(2.2, 2.8), T.on(4.4) === T.on(0.4)], async (js, key, sec) => {
    await sleep(1500);
    await js(`(() => { const m = window.__msp; m.S.selectedCueId = 't706'; m.S.standbyEnd = false; m.renderAll(); })()`);
    await sleep(400);
    const p = await js(`(() => { const t = window.__msp.timeline, r = t.canvas.getBoundingClientRect(); return { x: Math.round(r.left + t.tx(6.1)), y: Math.round(r.top + r.height * 0.3) }; })()`);
    sec.click(p.x, p.y);
  }],
  707: [0, async (T, js) => { const v = await js(`(async () => { const m = window.__msp; m.S.selectedCueId = 't707'; m.S.standbyEnd = false; m.renderAll(); m.setTlView('info'); await new Promise((r) => setTimeout(r, 600)); const b = [...document.querySelectorAll('#inspector button')].find((x) => /detect/i.test(x.textContent)); b.click(); await new Promise((r) => setTimeout(r, 4000)); const v = m.S.show.cues.find((c) => c.id === 't707').bpm; m.undo(); m.setTlView('wave'); return v; })()`); return [60, 120, 240].some((x) => near(v || 0, x, 0.6)) || v; }],
  ...live({
    801: [3, (T) => [baseOn(T, 0.6), every(T.cols(1.6), RED), baseOn(T, 2.8)], async (B) => { await sleep(1000); B.click('b801'); await sleep(1000); B.click('b801'); }],
    802: [3, (T) => [T.on(1.6) === all && T.levels(1.6).every((v) => v === 1), baseOn(T, 2.8)], async (B) => { await sleep(1000); await B.down('b802'); await sleep(1000); await B.up('b802'); }],
    803: [7.5, (T) => [new Set(seen(T, 1.2, 2.3)).size === 2, new Set(seen(T, 2.6, 3.8)).size === 2 && T.cols(3).includes(GREEN) && !T.cols(3).includes(BLUE), seen(T, 4.6, 5).length === 1 && every(T.cols(4.8), GREEN), baseOn(T, 7.4)], async (B, js) => { await sleep(900); B.click('b803a'); await sleep(1500); B.click('b803b'); await sleep(1700); B.click('b803a'); await sleep(1000); await js(`document.querySelector('#back-to-show').click()`); }],
    804: [7, (T) => { const a = seen(T, 1, 3.4).length, b = seen(T, 3.8, 6.2).length; return [b > a * 1.5, `${a} then ${b}`]; }, async (B, js) => { await sleep(700); B.click('b804'); await sleep(2800); await js(`window.__msp.mutate(() => { window.__msp.S.show.live.buttons.find((b) => b.id === 'b804').speed = 2; })`); }],
    805: [8, (T) => { const s = seen(T, 4.8, 7.8).length; return [near(s, 4.5, 1), s]; }, async (B, js, key) => { await sleep(500); B.click('b805'); for (let i = 0; i < 5; i++) { await sleep(800); key('T'); } }],
    806: [3, (T) => [T.cols(2)[1] === RED && T.cols(2).filter((x) => x === RED).length === 1], async (B, js) => { await sleep(900); const ok = await js(`(() => { const e = [...document.querySelectorAll('#live-fx-bar .fxchip')].find((x) => x.textContent.trim().startsWith('Par 1')); if (e) e.click(); return !!e; })()`); if (!ok) throw new Error('Par 1 is not in the strip above the buttons'); await sleep(200); B.click('b806'); await sleep(1300); await js(`(() => { const e = [...document.querySelectorAll('#live-fx-bar .fxchip')].find((x) => /All fixtures/.test(x.textContent)); e.click(); })()`); }],
    807: [3.5, (T) => [every(T.cols(1.6), RED), T.on(3) === all && every(T.cols(3), WHITE), T.extra.live === 'b807b' || T.extra.live], async (B) => { await sleep(900); B.click('b807a'); await sleep(1200); B.click('b807b'); }],
    808: [3, (T) => [every(T.cols(1.6), RED), baseOn(T, 2.8)], async (B, js, key) => { await sleep(1000); key('Q'); await sleep(1000); key('Q'); }],
    809: [9.5, (T) => [near(T.levels(2)[1], 0.65, 0.1), T.levels(3.6).every((v) => v === 1), near(T.levels(4.6)[1], 0.65, 0.05), T.levels(5.4).every((v) => v === 1), T.levels(6.6)[1] < 0.95 && T.levels(6.6)[1] > 0.35, baseOn(T, 9.2)], async (B, js) => {
      const lm = (v) => js(`(() => { const g = document.querySelector('#live-master'); g.value = ${v}; g.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      await sleep(1000); B.click('b809'); await sleep(3000); await lm(50); await sleep(900); await lm(100); await sleep(700); await js(`document.querySelector('#back-to-show').click()`);
    }],
    810: [3.5, (T) => [T.L.every((l) => l.ch('Strobe') === undefined || T.d(2)[l.ch('Strobe')] > 90), T.L.every((l) => l.ch('Strobe') === undefined || T.d(3.3)[l.ch('Strobe')] === 0)], async (B) => { await sleep(700); B.click('b810a'); await sleep(500); B.click('b810b'); await sleep(1100); B.click('b810b'); await sleep(200); B.click('b810a'); }],
    811: [4, (T) => { const l = T.L.find((x) => x.name === 'Mover 1'), p = (t) => T.d(t)[l.ch('Pan')] * 1000 + T.d(t)[l.ch('Tilt')]; return [p(2.6) !== p(1.3), p(3.8) !== p(2.6), l.level(T.d(1.3)) === 1]; }, async (B, js, key) => { await sleep(800); B.click('b811'); await sleep(700); await js(`(() => { const m = window.__msp; const f = m.S.show.fixtures.find((x) => x.id === 'mover-1'); m.aimLive(f, [3, 0, 6], 'start'); m.aimLive(f, [3, 0, 6], 'end'); })()`); await sleep(1300); key('X'); }],
  }),

  901: [3, (T) => T.extra.tc.some((x) => x.startsWith('01:00:02')) || T.extra.tc.slice(-2)],
  902: [6, (T) => [T.extra.tc.some((x) => x.startsWith('10:59:59')), T.extra.tc.some((x) => x.startsWith('11:00:00'))]],
  903: [5, (T) => { const s = [...new Set(T.extra.tc.map((x) => x.slice(6, 8)))]; return [T.extra.tc.some((x) => x.startsWith('02:00:02')), !s.includes('04'), T.notes(0, 4.9) === '12312']; }],
  904: [8.2, (T) => inOrder(seen(T, 0, 8), stepsSeen)],
  905: [4.2, (T) => [T.has(2, LOW), inOrder(seen(T, 0, 4), stepsSeen.slice(0, 4))], async (js) => {
    // The cable: decode the timecode this song sends and hand it to the input, as if it came back in.
    await js(`(() => { const m = window.__msp; m.prefs.ltcInEnabled = true; m.chase.hold = false; const t0 = performance.now(); m.__ltc = setInterval(() => { m.feedLtc(5 * 3600 + (performance.now() - t0) / 1000, 0.1); }, 100); })()`);
    await sleep(4100);
    await js(`(() => { const m = window.__msp; clearInterval(m.__ltc); m.prefs.ltcInEnabled = false; m.chase.reader = null; m.chase.lastSec = null; })()`);
  }],
  1000: [1, (T) => T.on(0.9) === none],
};
const GM = (v) => `(() => { const g = document.querySelector('#gm'); g.value = ${v}; g.dispatchEvent(new Event('input', { bubbles: true })); })()`;
const stepsSeen = range(8, (s) => range(N, (i) => (Math.floor((i * 8) / N) === s ? '#' : '.')).join(''));
const UNIV = {
  101: [1, (T) => [T.on(0.8) === '####....', every(T.cols(0.8).slice(0, 4), RED)]],
  102: [1, (T) => [T.on(0.8) === '....####', every(T.cols(0.8).slice(4), BLUE)]],
  103: [1, (T) => T.cols(0.8).join() === [RED, RED, RED, RED, BLUE, BLUE, BLUE, BLUE].join()],
  104: [8, (T) => range(8, (i) => T.on(i + 0.5) === one(i, 8))],
  105: [4.5, (T) => inOrder(seen(T, 0, 4), range(8, (i) => one(i, 8)))],
  106: [4, (T) => new Set(T.cols(1)).size >= 5],
  // From dark, dimmer and colour fade together, so halfway is a quarter of the light.
  107: [8.9, (T) => [T.on(0.35) === '........', T.levels(2.55).every((v) => near(v, 0.25, 0.06)), T.levels(4.55).every((v) => v > 0.95), T.levels(6.55).every((v) => near(v, 0.25, 0.06)), T.on(8.8) === '........']],
  108: [8.3, (T) => [[4.1, 4.16, 4.22, 4.28].some((t) => T.on(t) === '########'), late(T)]],
  109: [6, (T) => [T.levels(1.6).every((v) => near(v, 0.5, 0.02)), T.on(2.9) === '........', T.on(5.8) === '########'], async (js, key) => {
    const gm = (v) => js(GM(v));
    await sleep(900); await gm(50); await sleep(1000); await gm(100); await sleep(300); key('B'); await sleep(1200); key('B');
  }],
  110: [1, (T) => T.on(0.8) === '########'],
};
const bars = (T, t) => T.L.filter((l) => l.name.startsWith('Bar')).flatMap((l) => l.colours(T.d(t)).map((c) => (Math.max(...c) > 15 && l.level(T.d(t)) > 0 ? '#' : '.'))).join('');
const baseOn = (T, t) => { const d = T.d(t); return T.L.filter((l) => l.hasColour).every((l) => l.name3(d) === BLUE && near(l.level(d), 0.3, 0.02)) || T.levels(t).map((v) => v.toFixed(2)).join(); };
// Does the light change land with the beep? Middle gap between each beep heard and the nearest rise in light.
function late(T, minBeeps = 6) {
  const beeps = [], loud = 0.03; let was = 0;
  for (const s of T.au) { if (s.p > loud && was <= loud) beeps.push(s.t); was = s.p; }
  const flips = []; let w = null;
  for (const f of T.fr) { const x = T.L.map((l) => (l.level(f.d) > 0.5 ? 1 : 0)).join(''); if (w !== null && x !== w && x.includes('1')) flips.push(f.t); w = x; }
  const gaps = beeps.map((b) => flips.reduce((m, f) => (Math.abs(f - b) < Math.abs(m) ? f - b : m), 9999)).filter((g) => Math.abs(g) < 400).sort((a, b) => a - b);
  const mid = gaps[gaps.length >> 1];
  T.extra.gap = `${beeps.length} beeps, light ${mid} ms after`;
  return (gaps.length >= minBeeps && Math.abs(mid) < 80) || T.extra.gap;
}
function live(list) { return Object.fromEntries(Object.entries(list).map(([n, [len, check, act]]) => [n, [len, check, act, 'live']])); }

app.whenReady().then(async () => {
  await sleep(2500);
  const win = BrowserWindow.getAllWindows()[0], wc = win.webContents;
  win.setContentSize(1440, 900);
  const errors = [];
  wc.on('console-message', (_e, level, message) => { if (level >= 3) errors.push(message); });
  const js = (code) => wc.executeJavaScript(code);
  const key = (k) => { wc.sendInputEvent({ type: 'keyDown', keyCode: k }); wc.sendInputEvent({ type: 'keyUp', keyCode: k }); };
  const mouse = { click: (x, y) => { mouse.down(x, y); mouse.up(x, y); }, down: (x, y) => wc.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: 1 }), up: (x, y) => wc.sendInputEvent({ type: 'mouseUp', x, y, button: 'left', clickCount: 1 }) };
  const btnAt = (id) => js(`(() => { const e = document.querySelector('.lbtn[data-lb="${id}"]'); e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height * 0.35) }; })()`);
  const B = { click: (id) => btnAt(id).then((p) => mouse.click(p.x, p.y)), down: (id) => btnAt(id).then((p) => mouse.down(p.x, p.y)), up: (id) => btnAt(id).then((p) => mouse.up(p.x, p.y)) };
  const shot = async (name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); const img = await wc.capturePage(); fs.writeFileSync(path.join(SHOTS, `${name}.png`), img.toPNG()); };
  const results = [];
  const report = (id, name, ok, info = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${id} ${name}${info ? `  [${info}]` : ''}`); };
  try {
    for (let i = 0; i < 40 && await js(`document.querySelector('#help').classList.contains('hidden')`); i++) await sleep(200); // it opens by itself on a first start
    await js(`(() => { document.querySelector('#help-close').click(); window.__msp.startScreen.hide(); })()`);
    // Listen to the left and right music outputs, before the speakers.
    await js(`(() => { const a = window.__msp.audio, c = a.ctx, sp = c.createChannelSplitter(2), tap = c.createGain();
      tap.channelCount = 2; tap.channelCountMode = 'explicit'; a.musicBus.connect(tap); tap.connect(sp);
      const re = a.setupRouting.bind(a); a.setupRouting = () => { re(); a.musicBus.connect(tap); };
      const an = [0, 1].map((k) => { const n = c.createAnalyser(); n.fftSize = 4096; n.smoothingTimeConstant = 0; n.minDecibels = -100; sp.connect(n, k); return n; });
      const td = new Float32Array(1024), fd = new Float32Array(2048);
      const fast = c.createAnalyser(); fast.fftSize = 256; sp.connect(fast, 0); const qd = new Float32Array(256);
      window.__rec = null;
      setInterval(() => { const R = window.__rec; if (!R) return;
        const rms = an.map((n) => { n.getFloatTimeDomainData(td); let s = 0; for (const v of td) s += v * v; return Math.sqrt(s / td.length); });
        fast.getFloatTimeDomainData(qd); let pk = 0; for (const v of qd) pk = Math.max(pk, Math.abs(v));
        const f = []; for (const n of an) { n.getFloatFrequencyData(fd); for (let i = 3; i < 400; i++) if (fd[i] > -50 && fd[i] >= fd[i - 1] && fd[i] > fd[i + 1]) { const y0 = fd[i - 1], y1 = fd[i], y2 = fd[i + 1]; const o = 0.5 * (y0 - y2) / (y0 - 2 * y1 + y2); f.push(Math.round((i + o) * c.sampleRate / 4096)); } }
        const st = document.querySelector('#cuelist tr.' + 'running .ptxt') || [...document.querySelectorAll('#cuelist .ptxt')].find((e) => e.textContent.trim());
        R.push({ t: Date.now(), l: rms[0], r: rms[1], p: pk, f, st: st ? st.textContent : '', tc: document.querySelector('#clock-tc').textContent });
      }, 15); })()`);

    for (const [prefix, folder, checks] of [['', 'Diagnostic Show', MAIN], ['U:', 'Two Universes Test', UNIV]]) {
      const src = path.join(__dirname, '..', 'diagnostic', folder), dir = path.join(tmp, folder);
      const file = path.join(dir, `${folder}.stageq`);
      fs.cpSync(src, dir, { recursive: true });
      const show = JSON.parse(fs.readFileSync(file, 'utf8')), L = lightsOf(show);
      if (!show.cues.some((c) => /^\d+$/.test(c.number) && wants(prefix, Number(c.number)))) continue;
      const opened = await js(`window.__msp.openShowPath(${JSON.stringify(file)}, { ask: false })`);
      await sleep(1200);
      // Every file decodes and is as long as the show says, so the show doesn't open as "edited".
      const durs = await js(`(async () => { const m = window.__msp, out = {}; for (const c of m.S.show.cues) if (c.type === 'audio' && !out[c.file]) { try { out[c.file] = (await m.audio.load(c.file)).buffer.duration; } catch (e) { out[c.file] = String(e); } } return { out, dirty: m.S.dirty, missing: [...m.S.missing] }; })()`);
      const off = show.cues.filter((c) => c.type === 'audio').map((c) => [c.file, c.duration, durs.out[path.join(dir, c.file)] ?? durs.out[c.file]]).filter(([, a, b]) => !(Math.abs(a - b) <= 0.01));
      report(`${prefix}open`, `${folder} opens with all its audio`, opened.ok && !off.length && !durs.missing.length, off.map(([f, a, b]) => `${f}: ${a} should be ${b}`).filter((x, i, l) => l.indexOf(x) === i).join('; '));
      await js(`(async () => { const s = window.__msp.S.show.settings; s.output = { type: 'artnet', host: '${HOST}', universe: 0 }; if (s.moreOutputs.length) s.moreOutputs[0] = { type: 'artnet', host: '${HOST}', universe: 1 }; s.audio.ltcCh = 0; await window.__msp.connectOutput(); })()`);
      await shot(`${prefix.replace(':', '')}open`);
      for (const c of show.cues.filter((x) => /^\d+$/.test(x.number) && wants(prefix, Number(x.number)))) {
        const test = checks[c.number];
        if (!test) { report(prefix + c.number, c.name, true, 'heading, not checked'); continue; }
        const [len, check, act, page] = test;
        const run = async () => {
          await js(`(() => { const m = window.__msp; m.stopAll(0); m.releaseAllLive(); m.S.layers.clear(); if (m.S.blackout) document.querySelector('#blackout-btn').click(); document.querySelector('#tabs button[data-tab="show"]').click(); m.S.selectedCueId = '${c.id}'; m.S.standbyEnd = false; m.renderAll(); })()`);
          if (/^90[1-5]$/.test(c.number)) await js(`window.__msp.audio.applySettings({ ltcCh: 2 }); window.__msp.S.show.settings.audio.ltcCh = 2;`);
          await sleep(350);
          const first = { t: Date.now(), d: Buffer.from(now) };
          frames.length = 0;
          const err = errors.length;
          await js(`window.__rec = []`);
          const t0 = Date.now();
          let acting = Promise.resolve();
          if (len) {
            if (c.number !== '707') key('Space');
            if (page === 'live') await js(`document.querySelector('#tabs button[data-tab="live"]').click()`);
            if (act) acting = page === 'live' ? act(B, js, key) : act(js, key, mouse);
            if (SHOTS) sleep(Math.min(len * 500, 3400)).then(() => shot(`${prefix.replace(':', '')}${c.number}`));
            await Promise.all([sleep(len * 1000), acting]);
          }
          const au = await js(`(() => { const r = window.__rec; window.__rec = null; return r; })()`);
          const sb = await js(`window.__msp.S.selectedCueId`);
          const lv = await js(`[...window.__msp.S.layers.entries()].filter(([, l]) => l.releasedAt == null).map(([k, l]) => l.btn || k).join()`);
          const T = new Take(L, t0, [first, ...frames.map((f) => ({ ...f }))], au, { status: [...new Set(au.map((s) => s.st))], tc: [...new Set(au.map((s) => s.tc))], live: lv });
          const got = [await check(T, js)].flat();
          // GO has moved on to the next thing to press, past the parts that ran by themselves.
          const rest = show.cues.slice(show.cues.indexOf(c) + 1), next = c.number === '112' ? rest[1] : rest.find((x) => !x.notes.startsWith('Runs by itself'));
          if (next && !['706', '707'].includes(c.number) && sb !== next.id) got.push(false, `standby is ${sb}, not ${next.id}`);
          const parts = got.filter((x) => typeof x === 'boolean');
          const bad = got.some((x) => x === false) || (typeof got[0] !== 'boolean' && got[0] !== true);
          return { ok: !bad && parts.length > 0 && errors.length === err, info: [bad ? JSON.stringify(got) : '', T.extra.gap || '', errors.slice(err).join(' | ')].filter(Boolean).join(' ') };
        };
        let r;
        try { r = await run(); } catch (e) { r = { ok: false, info: e.stack.split('\n').slice(0, 2).join(' ') }; }
        report(prefix + c.number, c.name, r.ok, r.info.slice(0, 600));
      }
    }
  } catch (e) { report('run', 'the run finished', false, e.stack); }
  console.log(`${results.filter(Boolean).length} passed, ${results.filter((x) => !x).length} failed`);
  await js(`window.__msp.S.dirty = false`).catch(() => {});
  app.exit(results.every(Boolean) ? 0 : 1);
});
