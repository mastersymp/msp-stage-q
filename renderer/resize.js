// Drag the dividers between panels to resize them. Sizes are remembered on this computer
// (prefs.panelSizes, in pixels). A panel never takes more room than the panels beside it can
// give up (it shrinks back on a smaller window); double-click a divider to put that panel back to its default.
//
// Each split names the panel that gets the size (`target`), which side of the divider it's on
// and which way it grows. The other panels in the row or column share what's left.
// `rest` is the panel that normally takes the leftover room. While it's hidden the target takes
// that room instead of keeping its dragged size (the size comes back when `rest` does).
export const SPLITS = [
  // Show
  { key: 'show-right', parent: 'show-top', target: 'right-col', axis: 'x', side: 'after', rest: 'cuelist-panel', min: 280 },
  { key: 'show-mini', parent: 'right-col', target: 'mini-stage-panel', axis: 'y', side: 'after', rest: 'inspector', min: 100 },
  // Drag it as small as you like: below the smallest waveform, what's under it scrolls (style.css).
  // cap: never taller than what's in it (cue info), so no empty band; the cue list takes the rest.
  // The waveform stretches to fill, so with the waveform showing it can be as tall as you like.
  { key: 'show-timeline', parent: 'tab-show', target: 'timeline-panel', axis: 'y', side: 'after', rest: 'show-top', min: 160, cap: true },
  // fit: never smaller than the cue info's own fields, so none get cut off.
  // grow: once the waveform is as small as it goes, keep going by making the timeline taller.
  { key: 'show-insp-bottom', parent: 'tab-show', target: 'insp-slot-bottom', axis: 'y', side: 'after', min: 60, fit: true, cap: true },
  { key: 'show-insp-under', parent: 'timeline-panel', target: 'insp-slot-under', axis: 'y', side: 'after', min: 60, fit: true, grow: 'show-timeline', cap: true },
  // Live
  { key: 'live-right', parent: 'tab-live', target: 'live-right', axis: 'x', side: 'after', rest: 'live-left', min: 240 },
  { key: 'live-stage-top', parent: 'live-left', target: 'live-stage-panel', axis: 'y', side: 'before', rest: 'live-panel', min: 120 },
  // Scenes & FX
  { key: 'scenes-list', parent: 'tab-scenes', target: 'scene-list-panel', axis: 'x', side: 'before', min: 160 },
  { key: 'scenes-right', parent: 'tab-scenes', target: 'fx-right', axis: 'x', side: 'after', rest: 'scene-editor', min: 220 },
  { key: 'scenes-stage', parent: 'fx-right', target: 'fx-stage-panel', axis: 'y', side: 'before', rest: 'fx-sandbox-panel', min: 120 },
  // Stage
  { key: 'stage-props', parent: 'tab-stage', target: 'stage-props', axis: 'x', side: 'after', rest: 'stage-panel', min: 200 },
];

const OTHER_MIN = 160; // what the panel(s) on the other side keep, at least

function shown(el) {
  if (!el || el.classList.contains('divider')) return false;
  const cs = getComputedStyle(el);
  if (cs.display === 'none') return false;
  if (cs.display === 'contents' || /^insp-slot-/.test(el.id)) return [...el.children].some(shown);
  return true;
}
// The nearest visible panel next to the divider, on the side away from the target.
function neighbour(div, side) {
  let el = side === 'after' ? div.previousElementSibling : div.nextElementSibling;
  while (el && !shown(el)) el = side === 'after' ? el.previousElementSibling : el.nextElementSibling;
  return el;
}

// How tall a panel's contents are (its fields, packed to the top), whatever size it is now.
function contentHeight(slot) {
  const box = slot.firstElementChild;
  if (!box) return 0;
  const top = box.getBoundingClientRect().top, cs = getComputedStyle(box);
  let bottom = 0;
  for (const ch of box.children) if (shown(ch)) bottom = Math.max(bottom, ch.getBoundingClientRect().bottom + box.scrollTop - top);
  return Math.ceil(bottom + (parseFloat(cs.paddingBottom) || 0) + (parseFloat(cs.borderBottomWidth) || 0));
}

// The tallest a `cap` panel needs to be: its fixed parts plus the cue info's fields. Infinity
// when something in it stretches to fill (the waveform), since that never leaves empty room.
function naturalHeight(el) {
  if (!shown(el)) return Infinity;
  if (/^insp-slot-/.test(el.id)) return contentHeight(el);
  const cs = getComputedStyle(el);
  let h = ['borderTopWidth', 'borderBottomWidth', 'paddingTop', 'paddingBottom'].reduce((a, k) => a + (parseFloat(cs[k]) || 0), 0);
  let n = 0;
  for (const ch of el.children) {
    if (!shown(ch) || ch.classList.contains('divider')) continue;
    n++;
    if (/^insp-slot-/.test(ch.id)) { h += contentHeight(ch); continue; }
    if (parseFloat(getComputedStyle(ch).flexGrow) > 0) return Infinity;
    h += ch.getBoundingClientRect().height;
  }
  return Math.ceil(h + Math.max(0, n - 1) * (parseFloat(cs.rowGap) || 0));
}

export class PanelResizer {
  constructor({ get, set }) {
    this.get = get;   // () => { key: px }
    this.set = set;   // (sizes) => void (saves)
    this.items = [];
    for (const s of SPLITS) {
      const parent = document.getElementById(s.parent), target = document.getElementById(s.target);
      if (!parent || !target || target.parentElement !== parent) continue;
      const div = document.createElement('div');
      div.className = `divider divider-${s.axis}`;
      div.dataset.split = s.key;
      div.title = 'Drag to resize. Double-click to reset.';
      parent.insertBefore(div, s.side === 'after' ? target : target.nextSibling);
      this.items.push({ s, div, target, parent });
      div.addEventListener('pointerdown', (e) => this.start(e, s, div, target, parent));
      div.addEventListener('dblclick', () => { const z = { ...this.get() }; delete z[s.key]; this.set(z); this.apply(); });
    }
    this.apply();
    // Keep the cue info's fields in view as its contents change (another cue, a narrower window).
    let fr = 0;
    const refit = () => { if (!fr && !this.dragging) fr = requestAnimationFrame(() => { fr = 0; this.fit(); }); };
    const mo = new MutationObserver(refit);
    for (const { s, target } of this.items) if (s.fit || s.cap) mo.observe(target, { childList: true, subtree: true });
    // switching Waveform / Cue info changes how tall the panel may be
    // (right away, not on the next frame: a frame can be a long way off in a window in the background)
    const co = new MutationObserver(() => { if (!this.dragging) this.fit(); });
    for (const { s, target } of this.items) if (s.cap) co.observe(target, { attributes: true, attributeFilter: ['class'] });
    window.addEventListener('resize', refit);
  }

  // A `fit` panel is never shorter than its fields, and the panel it sits in (the timeline) is
  // never shorter than what everything inside it needs, so nothing there gets cut off. The room
  // comes from the cue list, and on a very short window the page scrolls instead of hiding it.
  fit() {
    // `cap` panels: no taller than their contents. (CSS min-height still wins over this.)
    for (const { s, target } of this.items) {
      if (!s.cap) continue;
      target.style.maxHeight = target.classList.contains('sized') ? 'none' : '';
      const nat = naturalHeight(target);
      if (Number.isFinite(nat) && nat > 0) target.style.maxHeight = `${nat}px`;
    }
    for (const { s, target, parent } of this.items) {
      if (!s.fit) continue;
      target.style.minHeight = '';
      if (s.grow) parent.style.minHeight = '';
      if (!shown(target)) continue;
      const box = target.firstElementChild;
      const cap = target.classList.contains('sized') || !box ? Infinity : (parseFloat(getComputedStyle(box).maxHeight) || Infinity);
      const own = Math.min(contentHeight(target), cap);
      target.style.minHeight = `${own}px`;
      if (!s.grow) continue;
      const cs = getComputedStyle(parent);
      let need = ['borderTopWidth', 'borderBottomWidth', 'paddingTop', 'paddingBottom'].reduce((a, k) => a + (parseFloat(cs[k]) || 0), 0);
      for (const el of parent.children) {
        if (el === target) { need += own; continue; }
        if (!shown(el) || el.classList.contains('divider')) continue;
        const ecs = getComputedStyle(el);
        // stretchy parts (the waveform) count at their smallest; the rest at their size now
        need += parseFloat(ecs.flexGrow) > 0 ? (parseFloat(ecs.minHeight) || 0) : el.getBoundingClientRect().height;
      }
      // Its usual smallest size (CSS) still holds, unless the window is too short for that and
      // the cue list's smallest strip together.
      const host = parent.parentElement, hcs = getComputedStyle(host);
      const room = host.clientHeight - (parseFloat(hcs.paddingTop) || 0) - (parseFloat(hcs.paddingBottom) || 0) - (parseFloat(hcs.rowGap) || 0)
        - [...host.children].filter((el) => el !== parent && shown(el) && !el.classList.contains('divider')).reduce((a, el) => a + (parseFloat(getComputedStyle(el).minHeight) || 0), 0);
      const usual = Math.min(parseFloat(cs.minHeight) || 0, Math.max(0, room));
      parent.style.minHeight = `${Math.ceil(Math.max(need, usual))}px`;
    }
  }

  // Put the saved sizes on the panels, and show each divider only when there's a panel on both sides.
  apply() {
    const sizes = this.get() || {};
    for (const { s, div, target, parent } of this.items) {
      const nb = neighbour(div, s.side);
      const fills = !!s.rest && (!nb || !shown(document.getElementById(s.rest)));
      const both = shown(target) && !fills && !!nb;
      div.style.display = both ? '' : 'none';
      const gap = parseFloat(getComputedStyle(parent)[s.axis === 'x' ? 'columnGap' : 'rowGap']) || 0;
      const w = Math.max(6, gap);
      // sit in the gap between the panels (the flex gap is counted on both sides of the divider)
      // the two flex gaps either side are taken back, so the panels keep their usual spacing
      const m = -gap - (w - gap) / 2;
      if (s.axis === 'x') { div.style.width = `${w}px`; div.style.margin = `0 ${m}px`; }
      else { div.style.height = `${w}px`; div.style.margin = `${m}px 0`; }
      const px = sizes[s.key];
      // A size saved for a panel that isn't showing now (cue info along the bottom, from when the
      // timeline was hidden) must not hold that room open as an empty band.
      if (px > 0 && shown(target) && !fills) {
        target.style.flex = `0 1 ${Math.round(px)}px`;
        target.style[s.axis === 'x' ? 'width' : 'height'] = 'auto';
        target.style[s.axis === 'x' ? 'maxWidth' : 'maxHeight'] = 'none';
        target.classList.add('sized');
      } else {
        target.style.flex = ''; target.style.width = ''; target.style.height = ''; target.style.maxWidth = ''; target.style.maxHeight = '';
        target.classList.remove('sized');
      }
    }
    this.fit();
  }

  start(e, s, div, target, parent) {
    if (e.button !== 0) return;
    e.preventDefault();
    try { div.setPointerCapture(e.pointerId); } catch { /* */ }
    const horiz = s.axis === 'x';
    const r = target.getBoundingClientRect(), pr = parent.getBoundingClientRect();
    const start = horiz ? r.width : r.height, p0 = horiz ? e.clientX : e.clientY;
    const room = horiz ? pr.width : pr.height;
    // With `grow`, the panel this one sits in can get bigger too (up to its own limit).
    const g = s.grow && this.items.find((it) => it.s.key === s.grow && it.div.style.display !== 'none');
    const gr = g && g.target.getBoundingClientRect();
    const gStart = g ? (horiz ? gr.width : gr.height) : 0;
    const gNb = g && neighbour(g.div, g.s.side); // what it takes the room from keeps OTHER_MIN
    const gMax = g ? gStart + Math.max(0, (gNb ? gNb.getBoundingClientRect()[horiz ? 'width' : 'height'] : 0) - OTHER_MIN) : 0;
    // The panel next to it (on the far side of the divider) keeps at least OTHER_MIN.
    const nb = neighbour(div, s.side);
    const give = nb ? Math.max(0, (horiz ? nb.getBoundingClientRect().width : nb.getBoundingClientRect().height) - OTHER_MIN) : room - OTHER_MIN - start;
    // With `cap`, no taller than what's in it (the room goes to the cue list instead).
    const nat = s.cap ? naturalHeight(target) : Infinity;
    const max = Math.max(s.min, Math.min(nat, start + give + (g ? gMax - gStart : 0)));
    // With `fit`, never smaller than what's inside it (cue info fields would get cut off).
    const fitMin = s.fit ? contentHeight(target) : 0;
    const min = Math.max(s.min, Math.min(max, fitMin));
    let gLast = gStart;
    const setSize = (el, px) => {
      el.style.flex = `0 1 ${Math.round(px)}px`;
      el.style[horiz ? 'width' : 'height'] = 'auto';
      el.style[horiz ? 'maxWidth' : 'maxHeight'] = 'none';
      el.classList.add('sized');
    };
    const sizeOf = (el) => el.getBoundingClientRect()[horiz ? 'width' : 'height'];
    this.dragging = true;
    document.body.classList.add(horiz ? 'resizing-x' : 'resizing-y');
    div.classList.add('active');
    let raf = 0, last = start;
    const move = (ev) => {
      const d = (horiz ? ev.clientX : ev.clientY) - p0;
      const want = Math.max(min, Math.min(max, start + (s.side === 'after' ? -d : d)));
      setSize(target, want);
      // The panels beside it keep their own minimum sizes (the waveform, the event list, the
      // toolbar), so the panel stops growing when they can't give any more. Remember the size it
      // really got, not how far the pointer went, so it never ends up taller than it can show.
      let got = sizeOf(target);
      if (g) {
        // out of room: make the panel around it bigger by what's missing (back down as it shrinks)
        if (gLast !== gStart) { setSize(g.target, gStart); got = sizeOf(target); }
        const need = Math.max(0, want - got);
        gLast = Math.min(gMax, gStart + need);
        if (gLast !== gStart) { setSize(g.target, gLast); got = sizeOf(target); }
      }
      last = Math.max(min, Math.min(want, Math.round(got) || want));
      if (!raf) raf = requestAnimationFrame(() => { raf = 0; window.dispatchEvent(new Event('resize')); });
    };
    let done = false;
    const up = () => {
      if (done) return;
      done = true;
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', up, true);
      div.removeEventListener('lostpointercapture', up);
      document.body.classList.remove('resizing-x', 'resizing-y');
      div.classList.remove('active');
      this.dragging = false;
      this.fit(); // it can't end up smaller than its fields: remember the size it shows
      const z = { ...(this.get() || {}), [s.key]: Math.round(Math.max(last, sizeOf(target))) };
      if (g && Math.round(gLast) !== Math.round(gStart)) z[g.s.key] = Math.round(sizeOf(g.target));
      this.set(z);
      window.dispatchEvent(new Event('resize'));
    };
    window.addEventListener('pointermove', move, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
    div.addEventListener('lostpointercapture', up);
  }
}
