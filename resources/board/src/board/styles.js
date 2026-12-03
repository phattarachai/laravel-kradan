/*
 * จัดวาง: the reviewer restyles or nudges one element of a frame, and the change is kept like a แก้คำ edit: a comment
 * with a pin (option, device, src) and a style
 *
 *   {sel, text, props: {"font-size": {from: "17px", to: "19px"}, …}}   ◐ restyled
 *   {sel, text, move: {dx: 24, dy: -12}}                               ↔ moved (a translate, never a reflow)
 *
 * `sel` is a CSS path inside the frame's page, `text` the element's first words: the anchor, and what the review
 * quotes. One record per element, kind (props or move) and person. Only these properties, only these values: the
 * frame's agent sets nothing else, and colours come only from the custom properties the page declares (var(--x)),
 * so a change stays inside the project's palette. src/Support/Styles.php is the same rules on the server;
 * tests/Fixtures/export holds the review lines both print.
 */
const PX = /^-?\d{1,4}(\.\d{1,2})?px$/;
const PX_POS = /^\d{1,4}(\.\d{1,2})?px$/;
const VAR = /^var\(--[A-Za-z0-9_-]{1,64}\)$/;

/* the properties in the order the review prints them, with what a new value may be */
export const STYLE_PROPS = {
  'font-size': PX_POS,
  'font-weight': /^[1-9]00$/,
  color: VAR,
  'background-color': VAR,
  'margin-top': PX,
  'margin-bottom': PX,
  'padding-block': PX_POS,
  'padding-inline': PX_POS,
  gap: PX_POS,
  width: /^(\d{1,4}(\.\d{1,2})?px|auto)$/,
  'text-align': /^(left|center|right|justify)$/,
};
export const MAX_MOVE = 4000;
const MAX_SEL = 500;
const MAX_TEXT = 200;
const MAX_VALUE = 100;

const oneLine = s => String(s ?? '').replace(/\s+/g, ' ').trim();
const int = v => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v.trim()) ? Math.round(+v) : null);

/* a value the agent may set for a property */
export const styleValue = (prop, v) => (Object.hasOwn(STYLE_PROPS, prop) && typeof v === 'string' && STYLE_PROPS[prop].test(v) ? v : null);

/*
 * A style as it may be kept: a selector, the element's words, then props (a valid `to` for a listed property, a
 * `from` of plain text, nothing where they are the same) or a move (whole pixels, not both zero). Props win when a
 * record carries both. null when nothing is left.
 */
export function cleanStyle(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) { return null; }
  const sel = typeof raw.sel === 'string' ? raw.sel.trim() : '';
  if (!sel || sel.length > MAX_SEL) { return null; }
  const text = oneLine(typeof raw.text === 'string' ? raw.text : '').slice(0, MAX_TEXT);
  const props = {};
  if (raw.props && typeof raw.props === 'object' && !Array.isArray(raw.props)) {
    Object.keys(STYLE_PROPS).forEach(p => {
      const x = raw.props[p];
      if (!x || typeof x !== 'object') { return; }
      const to = styleValue(p, x.to), from = oneLine(typeof x.from === 'string' ? x.from : '').slice(0, MAX_VALUE);
      if (to !== null && to !== from) { props[p] = { from, to }; }
    });
  }
  if (Object.keys(props).length) { return { sel, text, props }; }
  const m = raw.move && typeof raw.move === 'object' ? raw.move : null;
  const dx = int(m?.dx), dy = int(m?.dy);
  if (dx === null || dy === null) { return null; }
  const clampMove = n => Math.max(-MAX_MOVE, Math.min(MAX_MOVE, n));
  return dx || dy ? { sel, text, move: { dx: clampMove(dx), dy: clampMove(dy) } } : null;
}

/* +24, −12: a sign on every number but zero, the minus a real minus */
const signed = n => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');
/* both sides in px reads as 17 → 19px */
const fromText = (from, to) => (/^-?[\d.]+px$/.test(from) && /^-?[\d.]+px$/.test(to) ? from.slice(0, -2) : from);

/* what the review says after the element: "font-size 17 → 19px, color var(--ink) → var(--accent)" or "ย้าย +24, −12" */
export function styleWords(style, moved = 'ย้าย') {
  const s = cleanStyle(style);
  if (!s) { return ''; }
  if (s.move) { return `${moved} ${signed(s.move.dx)}, ${signed(s.move.dy)}`; }
  return Object.entries(s.props).map(([p, { from, to }]) => `${p} ${from === '' ? '' : `${fromText(from, to)} → `}${to}`).join(', ');
}

/* ◐ for a restyle, ↔ for a move */
export const styleMark = style => (cleanStyle(style)?.move ? '↔' : '◐');
