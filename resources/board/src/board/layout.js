/*
 * จัดเรียง: the reviewer drags frames around the canvas to set them side by side the way they want to compare. What is
 * kept is how far each one moved from where the board put it, per person, round and step:
 *
 *   {"options|A|g0": {x: 640, y: -120}, "options|B|desktop|0": {x: 0, y: 48}}
 *
 * The key is the view mode, then the option (an option's whole column, dragged by its header) or the option, device
 * and screen (one frame, dragged by its caption). A move is a translate in board pixels, so every frame keeps the one
 * shared zoom and sizes stay comparable, and nothing reflows. It is a way of looking, not an answer: it never reaches
 * the review. src/Support/Layouts.php is the same rules on the server.
 */
export const MAX_SHIFT = 20000;
export const MAX_KEYS = 200;
const MAX_KEY = 300;

/* the key of an option's column (gi: its place on the canvas, since เทียบขนาดจอ gives each screen of an option its own
   row), or of one frame in it */
export const groupKey = (mode, opt, gi) => `${mode}|${opt}|g${gi}`;
export const frameKey = (mode, opt, dev, shot) => `${mode}|${opt}|${dev}|${shot}`;

/* a drag lands on whole multiples of 8 board pixels (4 with Alt), so frames line up */
export const snapShift = (v, grid = 8) => Math.round(v / grid) * grid;

const int = v => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v.trim()) ? Math.round(+v) : null);
const clamp = n => Math.max(-MAX_SHIFT, Math.min(MAX_SHIFT, n));

/* a step's moves as they may be kept: whole pixels within bounds, none at 0,0, at most MAX_KEYS; {} when none */
export function cleanLayout(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) { return out; }
  for (const [k, v] of Object.entries(raw)) {
    if (Object.keys(out).length >= MAX_KEYS) { break; }
    if (!k || k.length > MAX_KEY || !v || typeof v !== 'object') { continue; }
    const x = int(v.x), y = int(v.y);
    if (x === null || y === null || (x === 0 && y === 0)) { continue; }
    out[k] = { x: clamp(x), y: clamp(y) };
  }
  return out;
}

/* the moves of one view mode, for the reset button: does this step have any here? */
export const movedIn = (layout, mode) => Object.keys(layout || {}).some(k => k.startsWith(`${mode}|`));

/* the same step with one key moved (or put back at 0,0) */
export function withShift(layout, key, x, y) {
  const next = { ...(layout || {}) };
  delete next[key];
  return cleanLayout(x || y ? { ...next, [key]: { x, y } } : next);
}

/* the step without this mode's moves: จัดเรียงใหม่ */
export const withoutMode = (layout, mode) => Object.fromEntries(Object.entries(layout || {}).filter(([k]) => !k.startsWith(`${mode}|`)));

/* the box around the board and every moved element, in board pixels: what fit() and the minimap should hold */
export function extentOf(w, h, rects) {
  let x0 = 0, y0 = 0, x1 = w, y1 = h;
  rects.forEach(r => { x0 = Math.min(x0, r.x); y0 = Math.min(y0, r.y); x1 = Math.max(x1, r.x + r.w); y1 = Math.max(y1, r.y + r.h); });
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
}
