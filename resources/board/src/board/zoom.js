/*
 * เลื่อนดู's zoom (0.14.0): how large each screen shows in the column. Pure, so node tests it; the DOM side is in
 * board.js. A scale is 'fit' (พอดีความกว้าง: the column's width, up to 2×) or a percent string ('150').
 */
export const ZOOM_STEPS = [50, 75, 100, 125, 150, 200];
export const ZOOM_MIN = 50;
export const ZOOM_MAX = 200;
/* fitting a wide column never blows a screen up past this */
export const FIT_MAX = 2;

/* the scale a URL or localStorage holds: 'fit', or a percent within 50–200 */
export function parseScale(v) {
  if (v === null || v === undefined || v === '' || v === 'fit') { return null; }
  const n = Math.round(+v);
  return Number.isFinite(n) && n > 0 ? String(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, n))) : null;
}

/*
 * one frame's scale. `avail` is the column's width, `w` the screen's width with its bezel. Fitted, a screen fills
 * the column, up to FIT_MAX; one that shouldn't grow (a phone side by side, a phone-only screen, a crop) only ever
 * shrinks. A zoom is the same for every screen
 */
export function frameScale({ scale = 'fit', avail = 0, w = 0, grow = true }) {
  if (scale !== 'fit') { return (+scale || 100) / 100; }
  if (!(avail > 0) || !(w > 0)) { return 1; }
  return Math.min(grow ? FIT_MAX : 1, avail / w);
}

/* the next step in (dir 1) or out (dir -1) from where it is, in percent; a fitted 111% steps to 125 or 100 */
export function stepZoom(pct, dir) {
  const p = Math.round(pct);
  if (dir > 0) { return ZOOM_STEPS.find(s => s > p) ?? ZOOM_MAX; }
  return [...ZOOM_STEPS].reverse().find(s => s < p) ?? ZOOM_MIN;
}

/* ⌘/Ctrl + wheel (or a pinch) zooms smoothly, within 50–200% */
export function wheelZoom(pct, deltaY) {
  return Math.round(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, pct * Math.exp(-deltaY * 0.01))));
}

/* what the % button says: "พอดี 111%" fitted, "150%" zoomed */
export const zoomLabel = (scale, pct, fitWord) => (scale === 'fit' ? `${fitWord} ${Math.round(pct)}%` : `${Math.round(pct)}%`);

/*
 * the column's new scrollTop after a zoom, so what was at the top of the view stays there. `top` is the scrollTop
 * before, `box` the top of the screen being read (before and after, in the column's own coordinates), s1 → s2 the
 * scale. Inside a screen the same point of the page stays at the top; above it (its option's header) the same pixel
 */
export function anchorScroll({ top = 0, box = 0, box2 = 0, s1 = 1, s2 = 1 }) {
  const d = (+top || 0) - (+box || 0);
  return Math.max(0, (+box2 || 0) + (d > 0 && s1 > 0 ? d * s2 / s1 : d));
}

/* a point on screen ↔ the same point on the page in a frame scaled by s, whose screen starts at rect */
export const toPage = (cx, cy, rect, s) => ({ x: (cx - rect.left) / s, y: (cy - rect.top) / s });
export const toScreen = (x, y, rect, s) => ({ x: rect.left + x * s, y: rect.top + y * s });
