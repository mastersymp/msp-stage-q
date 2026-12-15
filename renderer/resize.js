// Drag the dividers between panels to resize them. Sizes are remembered on this computer
// (prefs.panelSizes, in pixels). A panel never takes more room than the panels beside it can
// give up (it shrinks back on a smaller window); double-click a divider to put that panel back to its default.
//
// Each split names the panel that gets the size (`target`), which side of the divider it's on
// and which way it grows. The other panels in the row or column share what's left.
export const SPLITS = [
  // Show
  { key: 'show-right', parent: 'show-top', target: 'right-col', axis: 'x', side: 'after', min: 280 },
  { key: 'show-mini', parent: 'right-col', target: 'mini-stage-panel', axis: 'y', side: 'after', min: 100 },
  { key: 'show-timeline', parent: 'tab-show', target: 'timeline-panel', axis: 'y', side: 'after', min: 160 },
  { key: 'show-insp-bottom', parent: 'tab-show', target: 'insp-slot-bottom', axis: 'y', side: 'after', min: 60 },
  { key: 'show-insp-under', parent: 'timeline-panel', target: 'insp-slot-under', axis: 'y', side: 'after', min: 60 },
  // Live
  { key: 'live-right', parent: 'tab-live', target: 'live-right', axis: 'x', side: 'after', min: 240 },
  { key: 'live-stage', parent: 'live-right', target: 'live-stage-panel', axis: 'y', side: 'before', min: 120 },
  // Scenes & FX
  { key: 'scenes-list', parent: 'tab-scenes', target: 'scene-list-panel', axis: 'x', side: 'before', min: 160 },
  { key: 'scenes-right', parent: 'tab-scenes', target: 'fx-right', axis: 'x', side: 'after', min: 220 },
  { key: 'scenes-stage', parent: 'fx-right', target: 'fx-stage-panel', axis: 'y', side: 'before', min: 120 },
  // Stage
  { key: 'stage-props', parent: 'tab-stage', target: 'stage-props', axis: 'x', side: 'after', min: 200 },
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
  }

  // Put the saved sizes on the panels, and show each divider only when there's a panel on both sides.
  apply() {
    const sizes = this.get() || {};
    for (const { s, div, target, parent } of this.items) {
      const both = shown(target) && !!neighbour(div, s.side);
      div.style.display = both ? '' : 'none';
      const gap = parseFloat(getComputedStyle(parent)[s.axis === 'x' ? 'columnGap' : 'rowGap']) || 0;
      const w = Math.max(6, gap);
      // sit in the gap between the panels (the flex gap is counted on both sides of the divider)
      // the two flex gaps either side are taken back, so the panels keep their usual spacing
      const m = -gap - (w - gap) / 2;
      if (s.axis === 'x') { div.style.width = `${w}px`; div.style.margin = `0 ${m}px`; }
      else { div.style.height = `${w}px`; div.style.margin = `${m}px 0`; }
      const px = sizes[s.key];
      if (px > 0) {
        target.style.flex = `0 1 ${Math.round(px)}px`;
        target.style[s.axis === 'x' ? 'width' : 'height'] = 'auto';
        target.style[s.axis === 'x' ? 'maxWidth' : 'maxHeight'] = 'none';
        target.classList.add('sized');
      } else {
        target.style.flex = ''; target.style.width = ''; target.style.height = ''; target.style.maxWidth = ''; target.style.maxHeight = '';
        target.classList.remove('sized');
      }
    }
  }

  start(e, s, div, target, parent) {
    if (e.button !== 0) return;
    e.preventDefault();
    try { div.setPointerCapture(e.pointerId); } catch { /* */ }
    const horiz = s.axis === 'x';
    const r = target.getBoundingClientRect(), pr = parent.getBoundingClientRect();
    const start = horiz ? r.width : r.height, p0 = horiz ? e.clientX : e.clientY;
    const room = horiz ? pr.width : pr.height;
    const max = Math.max(s.min, room - OTHER_MIN);
    document.body.classList.add(horiz ? 'resizing-x' : 'resizing-y');
    div.classList.add('active');
    let raf = 0, last = start;
    const move = (ev) => {
      const d = (horiz ? ev.clientX : ev.clientY) - p0;
      const want = Math.max(s.min, Math.min(max, start + (s.side === 'after' ? -d : d)));
      target.style.flex = `0 1 ${Math.round(want)}px`;
      target.style[horiz ? 'width' : 'height'] = 'auto';
      target.style[horiz ? 'maxWidth' : 'maxHeight'] = 'none';
      target.classList.add('sized');
      // The panels beside it keep their own minimum sizes (the waveform, the event list, the
      // toolbar), so the panel stops growing when they can't give any more. Remember the size it
      // really got, not how far the pointer went, so it never ends up taller than it can show.
      const got = target.getBoundingClientRect()[horiz ? 'width' : 'height'];
      last = Math.max(s.min, Math.min(want, Math.round(got) || want));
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
      this.set({ ...(this.get() || {}), [s.key]: Math.round(last) });
      window.dispatchEvent(new Event('resize'));
    };
    window.addEventListener('pointermove', move, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
    div.addEventListener('lostpointercapture', up);
  }
}
