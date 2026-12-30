// The menu for what a value range of a channel does (Patch), and the checks on the numbers. No DOM here.
//
// Most words are only names. A few are read: Strobe and Flash say where flashing starts and Open, White and
// Off mean no gobo (stage.js, looks.js); Closed and Blackout at 0 say the shutter turns the light off
// (closesAtZero in engine.js). range-words.test.mjs checks those.
const STROBE = ['Strobe', ['No flash', 'Strobe slow to fast', 'Strobe fast to slow', 'Strobe', 'Random strobe', 'Pulse', 'Lightning']];
const SHUTTER = ['Shutter', ['Closed', 'Open', 'Blackout']];
const GOBOS = ['Gobos', ['Open', ...Array.from({ length: 10 }, (_, i) => `Gobo ${i + 1}`), 'Gobo shake', 'Gobo scroll']];
const COLOURS = ['Colours', ['White', 'Red', 'Orange', 'Yellow', 'Green', 'Cyan', 'Blue', 'Purple', 'Magenta', 'Pink', 'Amber', 'UV', 'Rainbow']];
const MODES = ['Programs and modes', ['Manual', 'Fixed colors', 'Color fade', 'Color jump', 'Auto program', 'Sound active', 'Speed slow to fast', 'Speed fast to slow']];
const SPIN = ['Movement', ['Stop', 'Rotate clockwise', 'Rotate counterclockwise', 'Position']];
const PLAIN = ['General', ['Off', 'On', 'Dimmer', 'No function', 'Reset']];
const ALL = [PLAIN, STROBE, SHUTTER, MODES, COLOURS, GOBOS, SPIN];
const FIRST = [[/strobe|flash/i, [STROBE, SHUTTER]], [/shutter/i, [SHUTTER, STROBE]], [/gobo.*rot|prism|rotat|spin/i, [SPIN]], [/gobo/i, [GOBOS]], [/colou?r/i, [COLOURS, MODES]], [/mode|program|macro|speed|sound|auto|effect/i, [MODES]], [/reset/i, [PLAIN]]];
// What needs saying next to the word in the menu, because people mix these up.
export const HINTS = { Closed: 'Closed (light is off)', Open: 'Open (light is on)', 'No flash': 'No flash (light stays on)', Blackout: 'Blackout (light is off)' };

// The words for a channel with this name, the likely ones first: [[group, [words]], ...]
export function rangeWords(channel) {
  const top = (FIRST.find(([re]) => re.test(String(channel || ''))) || [0, []])[1];
  return [...top, ...ALL.filter((g) => !top.includes(g))];
}

// Rows as they're typed: { from, to, label }, numbers or '' for an empty box. The last one can be left empty.
export const rowsOf = (ranges) => (ranges || []).map(([from, to, label]) => ({ from, to, label }));
const whole = (n) => Number.isInteger(n) && n >= 0 && n <= 255;

// Where the next box starts, or null when the channel is finished: 255 is reached, or the last box is empty.
export function nextFrom(rows) {
  const last = rows.at(-1);
  if (!last) return 0;
  return whole(last.to) && last.to < 255 && !(whole(last.from) && last.from > last.to) ? last.to + 1 : null;
}

// What's wrong with a row, or ''. `kept` is a row nobody changed: it stays as it is, whatever it says (the
// library has 16-bit channels, with ranges past 255).
export function rowProblem({ from, to, label, kept }) {
  if (kept) return '';
  if (to === '' && !label) return '';
  if (to === '') return 'type where it ends';
  if (!whole(from) || !whole(to)) return 'use numbers from 0 to 255';
  return to < from ? `it can't end before ${from}` : '';
}

// The ranges to save. Rows nobody filled in are left out.
export function rangesOf(rows) {
  return rows.filter((r) => r.to !== '' && !rowProblem(r)).map(({ from, to, label, kept }) => kept || [from, to, String(label || '').trim() || `${from}–${to}`]);
}
