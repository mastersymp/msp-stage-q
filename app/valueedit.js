// Exact values without the mouse: click the number beside any slider (or a speed knob's
// number) to type a value, Enter or click away to set it, Esc to cancel. Double-click a
// slider to put it back to its default (data-default).
//
// A slider's number is the <span> right after it, or any element with data-for="<slider id>".
// Sliders without one get a small number added (data-unit sets what follows it, "%" etc.).
// data-scale: what the number shows = slider value x scale (e.g. metres for a 0-100 slider).

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Open a small number box over `el`. onSet(number) gets the typed value; empty text calls
// onEmpty (if given) instead. Returns nothing; the box removes itself.
export function editNumber(el, { value, min = -Infinity, max = Infinity, step = 'any', onSet, onEmpty, width }) {
  if (!el || el.querySelector('input.rv-edit')) return;
  const keep = el.innerHTML;
  const box = document.createElement('input');
  box.type = 'number';
  box.className = 'rv-edit';
  if (Number.isFinite(min)) box.min = String(min);
  if (Number.isFinite(max)) box.max = String(max);
  box.step = String(step);
  box.value = value == null || Number.isNaN(value) ? '' : String(value);
  box.style.width = `${width || Math.max(48, String(box.value).length * 9 + 26)}px`;
  el.classList.add('rv-editing');
  el.innerHTML = '';
  el.appendChild(box);
  box.focus(); box.select();
  let done = false;
  const finish = (apply) => {
    if (done) return; done = true;
    const txt = box.value.trim();
    el.classList.remove('rv-editing');
    el.innerHTML = keep;
    if (!apply) return;
    if (txt === '' || txt === '-') { if (onEmpty) onEmpty(); return; }
    const n = parseFloat(txt);
    if (Number.isFinite(n)) onSet(clamp(n, min, max));
  };
  box.addEventListener('keydown', (e) => {
    e.stopPropagation(); // keep the app's shortcuts (space = GO etc.) out of the box
    if (e.key === 'Enter') { e.preventDefault(); finish(true); }
    else if (e.key === 'Escape') { e.preventDefault(); finish(false); }
  });
  box.addEventListener('keyup', (e) => e.stopPropagation());
  box.addEventListener('blur', () => finish(true));
  box.addEventListener('click', (e) => e.stopPropagation());
  box.addEventListener('dblclick', (e) => e.stopPropagation());
}

// Move a slider to a value as if it had been dragged there (so the app's own handlers run).
export function setSlider(r, v) {
  const min = Number(r.min || 0), max = Number(r.max || 100), step = Number(r.step) || 1;
  const val = clamp(Math.round((v - min) / step) * step + min, min, max);
  r.value = String(val);
  r.dispatchEvent(new Event('input', { bubbles: true }));
  r.dispatchEvent(new Event('change', { bubbles: true }));
  refreshReadout(r);
}

function readoutOf(r) {
  if (r.id) { const f = document.querySelector(`[data-for="${CSS.escape(r.id)}"]`); if (f) return f; }
  const n = r.nextElementSibling;
  return n && n.tagName === 'SPAN' && !n.classList.contains('knob') ? n : null;
}
function sliderOf(el) {
  if (el.dataset.for) return document.getElementById(el.dataset.for);
  const p = el.previousElementSibling;
  return p && p.matches('input[type=range]') ? p : null;
}
const decimals = (x) => (Math.abs(x - Math.round(x)) < 1e-9 ? 0 : Math.abs(x * 10 - Math.round(x * 10)) < 1e-9 ? 1 : 2);
function shownValue(r) {
  const scale = Number(r.dataset.scale) || 1;
  const v = Number(r.value) * scale;
  return Number(v.toFixed(scale === 1 ? 0 : 2));
}
function refreshReadout(r) {
  const out = readoutOf(r);
  if (out && out.classList.contains('rv-auto') && !out.classList.contains('rv-editing')) {
    const v = shownValue(r);
    out.textContent = `${v.toFixed(decimals(v))}${r.dataset.unit || ''}`;
  }
}

// Sliders with no number of their own get one.
function addReadouts(root) {
  for (const r of root.querySelectorAll('input[type=range]')) {
    if (r.dataset.readout === 'none' || r.getAttribute('orient') === 'vertical' || readoutOf(r)) continue;
    const s = document.createElement('span');
    s.className = 'rv rv-auto';
    r.after(s);
    refreshReadout(r);
  }
  for (const r of root.querySelectorAll('input[type=range]')) { const o = readoutOf(r); if (o) { o.classList.add('rv'); if (!o.title) o.title = 'Click to type a value'; } }
}

export function wireValueEditing() {
  document.addEventListener('dblclick', (e) => {
    const r = e.target.closest && e.target.closest('input[type=range]');
    if (!r || r.disabled || r.dataset.default == null) return;
    e.preventDefault();
    setSlider(r, Number(r.dataset.default));
  });
  document.addEventListener('click', (e) => {
    const el = e.target.closest && e.target.closest('.rv');
    if (!el || el.classList.contains('rv-editing')) return;
    const r = sliderOf(el); if (!r || r.disabled) return;
    e.preventDefault(); e.stopPropagation();
    const scale = Number(r.dataset.scale) || 1;
    const min = Number(r.min || 0) * scale, max = Number(r.max || 100) * scale;
    editNumber(el, { value: shownValue(r), min: Math.min(min, max), max: Math.max(min, max), onSet: (n) => setSlider(r, n / scale) });
  });
  document.addEventListener('input', (e) => { if (e.target.matches && e.target.matches('input[type=range]')) refreshReadout(e.target); });
  addReadouts(document);
  // new sliders (panels drawn later) get their number, and the numbers follow the app moving a
  // slider itself (loading a show, undo…); cheap: only touches a number when its value changed
  setInterval(() => {
    addReadouts(document);
    for (const o of document.querySelectorAll('.rv-auto')) {
      const r = sliderOf(o);
      if (r && o.dataset.v !== r.value) { o.dataset.v = r.value; refreshReadout(r); }
    }
  }, 400);
}
