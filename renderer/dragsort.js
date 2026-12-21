// Drag to reorder any list: press on an item, move a few pixels, drop it where the line shows.
// Works with lists that get redrawn (listens on the container, which stays).
// A plain click still works (nothing happens until the pointer moves 6 px), and presses on
// fields, buttons and knobs are left alone.
//
// makeSortable(root, '.item', (from, to) => …): from / to are indexes among the items
// ("to" = where it ends up, already allowing for it leaving its old place).
const IGNORE = 'input, select, textarea, button, a, .knob, .numedit, [contenteditable]';

export function makeSortable(root, itemSel, onMove, { enabled = () => true, ignore = IGNORE } = {}) {
  if (!root) return;
  let d = null;
  const items = () => [...root.querySelectorAll(itemSel)].filter((el) => el.offsetParent !== null || el.getClientRects().length);
  const line = document.createElement('div');
  line.className = 'drop-line';
  const clear = () => { line.remove(); for (const el of root.querySelectorAll('.dragging')) el.classList.remove('dragging'); document.body.classList.remove('sorting'); };
  root.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !enabled()) return;
    const it = e.target.closest(itemSel);
    if (!it || !root.contains(it) || e.target.closest(ignore)) return;
    const list = items();
    d = { el: it, from: list.indexOf(it), x: e.clientX, y: e.clientY, active: false, to: -1, id: e.pointerId };
  });
  window.addEventListener('pointermove', (e) => {
    if (!d || e.pointerId !== d.id) return;
    if (!d.active) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return;
      d.active = true;
      d.el.classList.add('dragging');
      document.body.classList.add('sorting');
      window.getSelection && window.getSelection().removeAllRanges();
    }
    e.preventDefault();
    const list = items();
    if (!list.length) return;
    // which gap is the pointer nearest: before item i (i = 0..n)
    let gap = list.length;
    for (let i = 0; i < list.length; i++) {
      const r = list[i].getBoundingClientRect();
      if (e.clientY < r.top + r.height / 2) { gap = i; break; }
    }
    d.to = gap > d.from ? gap - 1 : gap;
    const ref = list[Math.min(gap, list.length - 1)].getBoundingClientRect();
    const host = root.getBoundingClientRect();
    const y = gap < list.length ? ref.top : ref.bottom;
    line.style.cssText = `position:fixed;left:${host.left + 4}px;width:${host.width - 8}px;top:${y - 1}px;`;
    if (!line.isConnected) document.body.appendChild(line);
    // keep the list scrolling while dragging near its edges
    const sc = root.closest('.scroll, [id$="-scroll"]') || root.parentElement;
    if (sc) { const b = sc.getBoundingClientRect(); if (e.clientY < b.top + 24) sc.scrollTop -= 12; else if (e.clientY > b.bottom - 24) sc.scrollTop += 12; }
  });
  const end = (e) => {
    if (!d || (e && e.pointerId !== d.id)) return;
    const { active, from, to } = d;
    d = null;
    clear();
    if (!active) return;
    // swallow the click that follows a drag
    const eat = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
    window.addEventListener('click', eat, { capture: true, once: true });
    setTimeout(() => window.removeEventListener('click', eat, { capture: true }), 50);
    if (to >= 0 && to !== from) onMove(from, to);
  };
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', () => { d = null; clear(); });
}

// Move one entry of an array (in place). Returns the array.
export function moveItem(arr, from, to) {
  if (from < 0 || from >= arr.length || to < 0 || to >= arr.length || from === to) return arr;
  const [x] = arr.splice(from, 1);
  arr.splice(to, 0, x);
  return arr;
}
