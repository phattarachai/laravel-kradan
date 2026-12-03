/*
 * The board on a phone (≤720px wide, board.css keeps the same width): the canvas fills the screen, the steps and the
 * panel slide in from the top bar's buttons, a step opens on its own (1:1, one option at a time; a question in words
 * stays the survey card), the tool bar keeps มือจับ, กดในจอ and ปักโน้ต, and two fingers pinch to zoom. Pure, so node
 * tests it.
 */
export const PHONE_QUERY = '(max-width: 720px)';
export const PHONE_TOOLS = ['hand', 'use', 'pin'];

/* the tools a phone offers: the view tools only on an old round */
export const phoneTools = (canWrite, viewTools) => (canWrite ? PHONE_TOOLS : PHONE_TOOLS.filter(k => viewTools.includes(k)));

/* 1:1 when every option is one screen (the option keys switch them); options stacked when an option has several */
export const phoneMode = st => ((st?.options || []).every(o => (o.shots || []).length <= 1) ? 'real' : 'options');

/* the device a phone opens a step on: the phone frame when the step offers one */
export const phoneDevice = devs => (devs.includes('phone') ? 'phone' : devs[0]);

/* two fingers, before and after: the pan of their midpoint and the zoom of their spread, about that midpoint */
export function pinchOf(a, b) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) || 1 };
}
export function pinchStep(before, after) {
  return { dx: after.x - before.x, dy: after.y - before.y, factor: after.d / before.d, cx: after.x, cy: after.y };
}
