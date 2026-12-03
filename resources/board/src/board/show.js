/*
 * Present mode for any review page (a deck keeps its own, present.js): the board's steps full screen, one step at
 * a time and one option at a time, A → B → C, each option's screens in turn. The DOM side lives in board.js, since a
 * slide is the board's own frame (the same crop, tweaks, edits and จัดวาง styles) and a pick or a note made here is
 * the board's own answer. What is here is pure, so node tests it.
 *
 * Keys: → Space PageDown Enter: next · ← PageUp Backspace: back · Home End · 1–9: pick that option of the step (or
 * take the pick back) and show it · N: a note on the step · F: fullscreen · Esc: close the note, else leave.
 */
const NEXT = ['ArrowRight', 'ArrowDown', 'Space', 'PageDown', 'Enter'];
const BACK = ['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'];

/* every slide of the show, in order: {si, oi, shi} = step, option and screen indexes (shi -1 for a question asked
   in words, which shows its options as cards) */
export function slidesOf(steps = []) {
  return steps.flatMap((st, si) => (st.options || []).flatMap((o, oi) => (st.form ? [{ si, oi, shi: -1 }]
    : (o.shots || []).length ? o.shots.map((_, shi) => ({ si, oi, shi })) : [{ si, oi, shi: -1 }])));
}

/* the first slide of a step (1-based), and the step a slide belongs to */
export const slideOfStep = (slides, n) => Math.max(0, slides.findIndex(s => s.si === n - 1));
export const slideOfOption = (slides, si, oi) => slides.findIndex(s => s.si === si && s.oi === oi);

/* what a key does */
export function showKey(code) {
  if (NEXT.includes(code)) { return { nav: 1 }; }
  if (BACK.includes(code)) { return { nav: -1 }; }
  if (code === 'Home') { return { first: true }; }
  if (code === 'End') { return { last: true }; }
  const digit = /^(?:Digit|Numpad)([1-9])$/.exec(code);
  if (digit) { return { pick: +digit[1] }; }
  if (code === 'KeyN') { return { note: true }; }
  if (code === 'KeyF') { return { full: true }; }
  if (code === 'Escape') { return { close: true }; }
  return null;
}

/* how large a slide shows: the whole width of the window, never past 1.5×; a screen at its device size also fits
   the height. A crop taller than the window scrolls */
export function fitScale(w, h, W, H, { whole = false } = {}) {
  if (!(w > 0) || !(h > 0)) { return 1; }
  const s = Math.min(1.5, W / w);
  return whole ? Math.min(s, H / h) : s;
}
