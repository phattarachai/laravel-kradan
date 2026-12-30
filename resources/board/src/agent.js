/*
 * Kradan frame agent. The server injects it into every HTML page a round serves:
 *
 *   <script src=".../agent.js" data-parent="https://app.example.com"></script>
 *
 * The page runs in an opaque origin (`Content-Security-Policy: sandbox allow-scripts`), so the board
 * can't read its DOM. Everything the local workbench did through `iframe.contentDocument` happens
 * here instead, over postMessage. Messages are `{kradan: 1, type, id?, re?, ...}`:
 *
 *   board → frame (a request with `id`; the reply is the same type with `re: id`)
 *     crop {step, key, option}   hide all but one step or option     → {rect, height}
 *     hit {x, y}                 what sits at a point                → {text, option, editable}
 *     box {rect}                 the text inside a box               → {texts}
 *     edit-begin {x, y}          make the text at a point editable   → {from} or {from: null}
 *     edit-end {keep}            finish the edit (sends edit-end below)
 *     apply-edits {edits}        show these {from, to} edits, undo the rest → {applied}
 *     scroll {y?, ratio?}        scroll the page (scroll sync)
 *     highlight {rect|null}      outline an area
 *     measure                    → {width, height, vw, vh, scrollY}
 *     hash {hash}                follow a sibling frame's hash (tap sync)
 *     tweak {vars, attrs}        set the page's tweaks: custom properties on :root, data-tweak-* on <html>; what an
 *                                earlier tweak set and this one leaves out goes back → {applied}
 *     style-pick {x, y, keep?}   จัดวาง: select the element at a point (keep: the selected one, when the point is on it),
 *     style-pick {sel, text, up} or the box around one → {sel, text, tag, values, vars, flex} or {sel: null}
 *     style-mark {sel?, text?}   outline the selected element, or nothing
 *     style-hover {x?, y?}       a lighter outline on what a press would select, or nothing
 *     apply-styles {styles}      show these [{sel, text, props: {prop: value}, move: {dx, dy}}], put the rest back
 *                                → {applied}
 *
 *   frame → board (events, no `re`)
 *     ready {steps, height, url, deck}   on load: the page's steps as the workbench reads them; deck when
 *                                  <body data-k-deck> (a slide deck, one step per slide)
 *     cropped {rect, height}       the cropped target moved or resized
 *     scrolled {y, ratio}          the page scrolled (mirrored: true when a scroll request caused it)
 *     edit-end {from, to, keep}    an edit finished (Enter, Esc, blur, or edit-end from the board); to '' deletes the text
 *     wheel {x, y, dx, dy, zoom}   a wheel the page can't use: the board pans or zooms instead
 *     contextmenu {x, y}           right-click (Shift + right-click keeps the browser's menu)
 *     pointerdown {}               a press inside the page closes the board's menus
 *     key {code, key, shift, up}   Space, the tool keys, 1–9, the zoom keys (- = 0) and ←/→, outside the page's own inputs
 *     hash {hash}                  the page's hash changed
 *     resized {width, height}      the page grew or shrank after load (mermaid, images, fonts)
 *
 * The agent only takes messages from window.parent whose origin is data-parent, and posts only to that
 * origin. It never evaluates anything it receives; text from the board lands through textContent.
 */

import { parseTweaks, mergeTweaks } from './board/tweaks.js';
import { STYLE_PROPS, MAX_MOVE, styleValue } from './board/styles.js';

const OFF = 'data-wb-off';
const DEFS = 'data-wb-defs';
const SVG_RESOURCES = new Set(['defs', 'symbol', 'lineargradient', 'radialgradient', 'clippath', 'mask', 'filter', 'pattern', 'title', 'desc']);

/* what a crop must leave rendered: the page's scripts and styles, anything marked data-dp-keep, and an <svg> that only
   holds shared resources. Chrome paints no fill="url(#id)" from a display:none element, so hiding a page's defs svg
   emptied every gradient in the cropped option (thongbook 2611-30, 2026-11-28) */
const isSvgResources = el => el.localName === 'svg' && el.children.length > 0
  && [...el.children].every(c => SVG_RESOURCES.has(c.localName.toLowerCase()));
function keptByCrop(el) {
  return /^(SCRIPT|STYLE|LINK|TEMPLATE)$/i.test(el.tagName) || el.hasAttribute('data-dp-keep') || isSvgResources(el);
}
const MAX_EDIT = 200;
const TWEAK_VAR = /^--[A-Za-z0-9_-]{1,64}$/;
const TWEAK_ATTR = /^data-tweak-[a-z0-9_-]{1,32}$/;
/* the outlines จัดวาง draws: never selected, never quoted */
const MARKS = ['kradan-hl', 'kradan-sel', 'kradan-hov'];
const MARKED = MARKS.map(id => `#${id}`).join(', ');
const MAX_VARS = 32;

/* a CSS path to an element: from the nearest ancestor with a unique id, else from <body>, :nth-of-type where a
   sibling shares the tag. What a style is anchored by, with the element's words */
export function selectorOf(el) {
  const doc = el.ownerDocument, parts = [];
  for (let x = el; x && x.nodeType === 1 && x !== doc.body && x !== doc.documentElement; x = x.parentElement) {
    if (x.id && /^[A-Za-z][\w-]{0,63}$/.test(x.id) && doc.querySelectorAll(`#${x.id}`).length === 1) { parts.unshift(`#${x.id}`); return parts.join(' > '); }
    const tag = x.localName, sibs = x.parentElement ? [...x.parentElement.children].filter(c => c.localName === tag) : [x];
    parts.unshift(sibs.length > 1 ? `${tag}:nth-of-type(${sibs.indexOf(x) + 1})` : tag);
  }
  return ['body', ...parts].join(' > ');
}

/* the element whose own text sits at a point: what a pin names and what แก้คำ edits */
export function textTarget(el) {
  for (; el && el.nodeType === 1; el = el.parentElement) {
    const own = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
    if (own) { return el; }
  }
  return null;
}

const firstLine = (s, n = 40) => String(s || '').trim().split('\n')[0].trim().slice(0, n);
/* an element's first words, the anchor's text and what the review quotes */
const wordsOf = el => firstLine(el.innerText || el.textContent);

/* the element a style names: its selector when the words still match, else the element with those words (the page
   moved it), else the selector alone (the words were edited) */
export function findStyled(doc, sel, text) {
  let bySel = null;
  try { bySel = doc.querySelector(sel); } catch { bySel = null; }
  if (bySel && (!text || wordsOf(bySel) === text)) { return bySel; }
  if (text) {
    /* a wrapper shares its child's first line: the one with the selector's tag, else the first */
    const tag = (sel.match(/(?:^|[\s>])([a-z][a-z0-9-]*)(?::nth-of-type\(\d+\))?\s*$/) || [])[1];
    const walk = doc.createTreeWalker(doc.body, 1 /* SHOW_ELEMENT */);
    const found = [];
    for (let el = walk.nextNode(); el && found.length < 50; el = walk.nextNode()) {
      if (!el.closest(MARKED) && wordsOf(el) === text) { found.push(el); }
    }
    const best = found.find(el => el.localName === tag) || found[0];
    if (best) { return best; }
  }
  return bySel;
}

/* an option is words only when its body is a few elements of text with no picture, control or colour: an empty
   element is a slot a script fills, so it counts as a picture, and a box may only be a pale, colourless sheet around
   a sentence (a chip or a coloured badge is a design). A question whose options are all words reads as a survey on
   the canvas instead of screens (owner, 2026-11-01). data-dp-form on the step forces it, ="off" stops it */
const VISUAL = 'img, svg, canvas, video, iframe, picture, object, input, select, textarea, button, table, hr';
const MAX_TEXT_ELEMENTS = 8;
const SHEET_TEXT = 20;
const channels = c => (String(c).match(/^rgba?\(([^)]*)\)$/)?.[1] || '').split(/[\s,/]+/).filter(Boolean).map(Number);
const clear = c => { const [, , , a = 1] = channels(c); return c === 'transparent' || a === 0; };
const grey = (c, floor) => { const [r, g, b] = channels(c); return r !== undefined && Math.max(r, g, b) - Math.min(r, g, b) <= 16 && Math.min(r, g, b) >= floor; };
function looksDrawn(el) {
  const text = el.textContent.trim();
  if (!text && el.tagName !== 'BR') { return true; }
  const cs = el.ownerDocument.defaultView?.getComputedStyle?.(el);
  if (!cs) { return /background|border|shadow/i.test(el.getAttribute('style') || ''); }
  const sides = ['Top', 'Right', 'Bottom', 'Left'].filter(side => parseFloat(cs[`border${side}Width`]) > 0 && cs[`border${side}Style`] !== 'none');
  const filled = !clear(cs.backgroundColor) || (cs.backgroundImage || 'none') !== 'none';
  if (!filled && !sides.length && (cs.boxShadow || 'none') === 'none') { return false; }
  const sheet = text.length >= SHEET_TEXT && (cs.backgroundImage || 'none') === 'none'
    && (clear(cs.backgroundColor) || grey(cs.backgroundColor, 230)) && sides.every(side => grey(cs[`border${side}Color`], 0));
  return !sheet;
}
export function wordsOnly(opt) {
  const els = [...opt.querySelectorAll('*')];
  return els.length <= MAX_TEXT_ELEMENTS && !opt.querySelector(`${VISUAL}, [data-dp-frames]`) && !els.some(looksDrawn);
}
/* the words of an option, a line per block so a sheet of three lines stays three lines */
function plainText(el) {
  const blocks = [...el.querySelectorAll('div, p, li')].filter(b => !b.querySelector('div, p, li'));
  const flat = b => b.textContent.replace(/\s+/g, ' ').trim();
  const lines = blocks.map(flat).filter(Boolean);
  return lines.join('').replace(/\s/g, '').length === flat(el).replace(/\s/g, '').length ? lines.join('\n') : flat(el);
}

/* the page's tweaks (a data-dp-tweaks script outside every step), or one step's own */
const tweakScripts = (doc, step) => [...doc.querySelectorAll('script[data-dp-tweaks]')].filter(el => (el.closest('[data-dp-step]') || null) === step);
const tweaksIn = (doc, step) => tweakScripts(doc, step).reduce((all, el) => mergeTweaks(all, parseTweaks(el.textContent)), []);
export const pageTweaks = doc => tweaksIn(doc, null);

/* the steps of a review page, read from the same markup as the harness and the workbench */
export function readSteps(doc) {
  const taken = new Set();
  const page = pageTweaks(doc);
  return [...doc.querySelectorAll('[data-dp-step]')].map((s, index) => {
    const group = (s.closest('[data-dp-group]')?.dataset.title || s.dataset.group || '').trim();
    const title = (s.dataset.title || '').trim();
    let key = `${group}|${title}`;
    for (let n = 2; taken.has(key); n++) { key = `${group}|${title}|${n}`; }
    taken.add(key);
    const frames = el => [...el.querySelectorAll('[data-dp-frames]')].map(b => ({
      src: b.dataset.src || '',
      show: (b.dataset.show || 'desktop phone').split(/\s+/).map(x => x === 'responsive' ? 'desktop' : x).filter(Boolean),
      height: +b.dataset.height || 0,
      cap: b.previousElementSibling?.classList.contains('lbl') ? b.previousElementSibling.textContent.trim() : '',
    }));
    const opts = [...s.querySelectorAll('[data-dp-option]')];
    const asked = s.dataset.dpForm;
    const form = opts.length > 0 && (asked === undefined ? opts.every(wordsOnly) : asked !== 'off');
    const tweaks = mergeTweaks(page, tweaksIn(doc, s));
    return {
      index, key, group, title, sub: (s.dataset.sub || '').trim(),
      kind: opts.length ? 'question' : 'screen', form,
      frames: opts.length ? [] : frames(s),
      options: opts.map(o => ({ key: (o.dataset.key || '').trim(), title: (o.dataset.label || '').trim(), trade: (o.dataset.trade || '').trim(), frames: frames(o), ...(form ? { text: plainText(o) } : {}) })),
      ...(tweaks.length ? { tweaks } : {}),
    };
  });
}

export function createAgent({ win, doc, parentOrigin }) {
  const parent = win.parent;
  const state = { target: null, editing: null, mirrorY: null, observer: null, overlay: null, tweaked: { vars: new Set(), attrs: new Set() },
    styled: new Map(), selected: null };

  const post = msg => parent.postMessage({ kradan: 1, ...msg }, parentOrigin);
  const emit = (type, data = {}) => post({ type, ...data });

  /* only our board, from the app origin the server named */
  function accepts(e) {
    return e.source === parent && e.origin === parentOrigin
      && !!e.data && typeof e.data === 'object' && e.data.kradan === 1 && typeof e.data.type === 'string';
  }

  const scroller = () => doc.scrollingElement || doc.documentElement;
  function rectOf(el) {
    const r = el.getBoundingClientRect(), pad = 16;
    const x = Math.max(0, Math.floor(r.left - pad)), y = Math.max(0, Math.floor(r.top - pad));
    return { x, y, w: Math.ceil(r.right + pad) - x, h: Math.ceil(r.bottom + pad) - y };
  }
  const docHeight = () => Math.max(scroller().scrollHeight || 0, doc.body?.scrollHeight || 0);

  const handlers = {
    crop({ step, key, option }) {
      const steps = [...doc.querySelectorAll('[data-dp-step]')];
      const keyed = key ? readSteps(doc).find(s => s.key === key) : null;
      const st = steps[keyed ? keyed.index : +step || 0];
      const t = !st ? null : option ? [...st.querySelectorAll('[data-dp-option]')].find(o => o.dataset.key === option) : st;
      if (!t) { return { rect: null, height: docHeight() }; }
      doc.querySelectorAll(`[${OFF}], [${DEFS}]`).forEach(el => { el.removeAttribute(OFF); el.removeAttribute(DEFS); });
      if (!doc.getElementById('kradan-crop')) {
        const style = doc.createElement('style');
        style.id = 'kradan-crop';
        style.textContent = `[${OFF}]{display:none!important}[${DEFS}]{position:absolute!important;width:0!important;height:0!important;overflow:hidden!important}html,body{overflow:hidden!important}`;
        doc.head.appendChild(style);
      }
      for (let el = t; el && el !== doc.body && el.parentElement; el = el.parentElement) {
        for (const c of el.parentElement.children) {
          if (c === el) { continue; }
          if (!keptByCrop(c)) { c.setAttribute(OFF, ''); } else if (isSvgResources(c)) { c.setAttribute(DEFS, ''); }
        }
      }
      state.target = t;
      const report = () => emit('cropped', { rect: rectOf(t), height: docHeight() });
      state.observer?.disconnect();
      if (win.ResizeObserver) { state.observer = new win.ResizeObserver(report); state.observer.observe(t); }
      doc.fonts?.ready?.then(report);
      return { rect: rectOf(t), height: docHeight() };
    },

    hit({ x, y }) {
      const el = doc.elementFromPoint(+x, +y);
      const own = textTarget(el);
      return {
        text: firstLine(el?.innerText || el?.textContent),
        option: el?.closest?.('[data-dp-option]')?.dataset.key || null,
        editable: !!own && (own.innerText || own.textContent || '').trim().length <= MAX_EDIT,
      };
    },

    /* every piece of text whose middle sits inside the box, so Claude reads what was boxed */
    box({ rect }) {
      const out = [];
      const b = rect || {};
      const walk = doc.createTreeWalker(doc.body, 4 /* SHOW_TEXT */);
      const range = doc.createRange();
      for (let n = walk.nextNode(); n && out.length < 8; n = walk.nextNode()) {
        const s = n.textContent.trim();
        if (!s || n.parentElement.closest(`[${OFF}], script, style, ${MARKED}`)) { continue; }
        range.selectNodeContents(n);
        const r = range.getBoundingClientRect();
        const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        if (r.width && cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h && !out.includes(s.slice(0, 40))) { out.push(s.slice(0, 40)); }
      }
      return { texts: out };
    },

    'edit-begin'({ x, y }) {
      finishEdit(true);
      const el = textTarget(doc.elementFromPoint(+x, +y));
      if (!el || (el.innerText || el.textContent).trim().length > MAX_EDIT) { return { from: null }; }
      const from = el.dataset.wbOrig ?? (el.innerText || el.textContent).trim();
      state.editing = { el, from, before: (el.innerText || el.textContent).trim(), outline: el.style.outline };
      el.dataset.wbOrig = from;
      el.contentEditable = 'true';
      el.style.outline = '2px solid #2563eb';
      win.focus();
      el.focus();
      win.getSelection?.()?.selectAllChildren(el);
      el.addEventListener('keydown', editKeys);
      el.addEventListener('blur', onBlur);
      return { from };
    },

    'edit-end'({ keep }) {
      finishEdit(keep !== false);
      return {};
    },

    'apply-edits'({ edits }) {
      const want = Array.isArray(edits) ? edits.filter(e => e && typeof e.from === 'string' && typeof e.to === 'string') : [];
      /* undo what is no longer wanted */
      doc.querySelectorAll('[data-wb-orig]').forEach(el => {
        if (state.editing?.el === el) { return; }
        const now = (el.innerText || el.textContent).trim();
        if (!want.some(e => e.from === el.dataset.wbOrig && e.to === now)) { el.textContent = el.dataset.wbOrig; el.removeAttribute('data-wb-orig'); }
      });
      let applied = 0;
      want.forEach(x => {
        const walk = doc.createTreeWalker(doc.body, 1 /* SHOW_ELEMENT */);
        for (let el = walk.nextNode(); el; el = walk.nextNode()) {
          const now = (el.innerText || el.textContent).trim();
          if (el.dataset.wbOrig === x.from && now === x.to) { applied++; break; }
          if (textTarget(el) === el && !el.dataset.wbOrig && now === x.from) { el.dataset.wbOrig = x.from; el.textContent = x.to; applied++; break; }
        }
      });
      return { applied };
    },

    scroll({ y, ratio }) {
      const el = scroller();
      const max = el.scrollHeight - win.innerHeight;
      /* instant, or a page with scroll-behavior: smooth glides there and every step on the way reads as a scroll by
         hand */
      el.scrollTo({ top: typeof ratio === 'number' ? ratio * max : +y || 0, behavior: 'instant' });
      state.mirrorY = el.scrollTop;
      return { y: el.scrollTop };
    },

    highlight({ rect }) {
      state.overlay?.remove();
      state.overlay = null;
      if (!rect) { return {}; }
      const o = doc.createElement('div');
      o.id = 'kradan-hl';
      o.style.cssText = `position:absolute;z-index:2147483647;pointer-events:none;border:2px solid #e8590c;background:rgba(232,89,12,.08);border-radius:3px;left:${+rect.x || 0}px;top:${(+rect.y || 0) + scroller().scrollTop}px;width:${+rect.w || 0}px;height:${+rect.h || 0}px`;
      doc.body.appendChild(o);
      state.overlay = o;
      return {};
    },

    measure() {
      const el = scroller();
      return { width: el.scrollWidth, height: docHeight(), vw: win.innerWidth, vh: win.innerHeight, scrollY: el.scrollTop };
    },

    hash({ hash }) {
      if (typeof hash === 'string' && win.location.hash !== hash) { win.location.hash = hash; }
      return {};
    },

    /* only custom properties and data-tweak-* attributes, values as text: nothing here can run */
    tweak({ vars, attrs }) {
      const root = doc.documentElement;
      if (!root) { return { applied: 0 }; }
      const pick = (o, ok) => Object.entries(o && typeof o === 'object' ? o : {}).filter(([k, v]) => ok.test(k) && typeof v === 'string' && v.length <= 200);
      const v = pick(vars, TWEAK_VAR), a = pick(attrs, TWEAK_ATTR);
      state.tweaked.vars.forEach(k => { if (!v.some(([x]) => x === k)) { root.style.removeProperty(k); } });
      state.tweaked.attrs.forEach(k => { if (!a.some(([x]) => x === k)) { root.removeAttribute(k); } });
      v.forEach(([k, val]) => root.style.setProperty(k, val));
      a.forEach(([k, val]) => root.setAttribute(k, val));
      state.tweaked = { vars: new Set(v.map(([k]) => k)), attrs: new Set(a.map(([k]) => k)) };
      return { applied: v.length + a.length };
    },

    'style-pick'({ x, y, keep, sel, text, up }) {
      let el = null;
      if (up && typeof sel === 'string') {
        const cur = findStyled(doc, sel, typeof text === 'string' ? text : '');
        el = cur && pickable(cur.parentElement);
      } else {
        const kept = keep && typeof keep.sel === 'string' ? findStyled(doc, keep.sel, typeof keep.text === 'string' ? keep.text : '') : null;
        el = kept && inside(kept, +x, +y) ? kept : pickable(doc.elementFromPoint(+x, +y));
      }
      if (!el) { mark('kradan-sel', null); return { sel: null }; }
      state.selected = el;
      mark('kradan-sel', el);
      mark('kradan-hov', null);
      return describe(el);
    },

    'style-mark'({ sel, text }) {
      const el = typeof sel === 'string' ? findStyled(doc, sel, typeof text === 'string' ? text : '') : null;
      state.selected = el;
      mark('kradan-sel', el);
      if (!el) { mark('kradan-hov', null); }
      return { found: !!el };
    },

    'style-hover'({ x, y }) {
      const el = typeof x === 'number' ? pickable(doc.elementFromPoint(x, y)) : null;
      mark('kradan-hov', el && el !== state.selected ? el : null);
      return {};
    },

    /* only listed properties with valid values (styles.js), and a whole-pixel translate: nothing here can run */
    'apply-styles'({ styles }) {
      const want = Array.isArray(styles) ? styles.slice(0, 500) : [];
      state.styled.forEach((orig, el) => { if (orig === null) { el.removeAttribute('style'); } else { el.setAttribute('style', orig); } });
      state.styled.clear();
      let applied = 0;
      want.forEach(s => {
        if (!s || typeof s.sel !== 'string') { return; }
        const el = findStyled(doc, s.sel, typeof s.text === 'string' ? s.text : '');
        if (!el || el.closest(MARKED)) { return; }
        if (!state.styled.has(el)) { state.styled.set(el, el.getAttribute('style')); }
        Object.entries(s.props && typeof s.props === 'object' ? s.props : {}).forEach(([p, v]) => {
          const value = styleValue(p, v);
          if (value === null) { return; }
          /* padding-block and padding-inline set both sides; important, so the page's own rule can't win */
          el.style.setProperty(p, value, 'important');
        });
        const dx = Math.round(+s.move?.dx || 0), dy = Math.round(+s.move?.dy || 0);
        if ((dx || dy) && Math.abs(dx) <= MAX_MOVE && Math.abs(dy) <= MAX_MOVE) { el.style.setProperty('translate', `${dx}px ${dy}px`, 'important'); }
        applied++;
      });
      mark('kradan-sel', state.selected?.isConnected ? state.selected : null);
      return { applied };
    },
  };

  /* what a press selects: the element under it, a drawing as a whole, never the page itself or an outline */
  function pickable(el) {
    if (!el || el.nodeType !== 1) { return null; }
    let x = el;
    for (let s = el.closest('svg'); s; s = s.parentElement?.closest('svg')) { x = s; }
    if (x === doc.body || x === doc.documentElement || x.closest(MARKED)) { return null; }
    return x;
  }
  function inside(el, x, y) {
    const r = el.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  }
  /* an outline over an element, in page coordinates so scrolling carries it */
  function mark(id, el) {
    let o = doc.getElementById(id);
    if (!el) { o?.remove(); return; }
    if (!o) {
      o = doc.createElement('div');
      o.id = id;
      doc.body.appendChild(o);
    }
    const r = el.getBoundingClientRect(), sx = win.scrollX || 0, sy = scroller().scrollTop || 0;
    const line = id === 'kradan-sel' ? '2px solid #2563eb' : '1.5px dashed #2563eb';
    o.style.cssText = `position:absolute;z-index:2147483646;pointer-events:none;box-sizing:border-box;border:${line};border-radius:2px;left:${r.left + sx - 2}px;top:${r.top + sy - 2}px;width:${r.width + 4}px;height:${r.height + 4}px`;
  }
  /* the page's colours: custom properties declared on :root, html or body whose value is a colour */
  function colourVars() {
    const names = new Set();
    const root = doc.documentElement;
    const walk = rules => [...(rules || [])].forEach(r => {
      if (r.cssRules && !r.selectorText) { walk(r.cssRules); return; }
      if (!r.style || !/(^|,)\s*(:root|html|body)\s*(,|$)/.test(r.selectorText || '')) { return; }
      for (let i = 0; i < r.style.length; i++) { if (r.style[i].startsWith('--')) { names.add(r.style[i]); } }
    });
    [...doc.styleSheets].forEach(sheet => { try { walk(sheet.cssRules); } catch { /* a stylesheet from another origin */ } });
    for (let i = 0; i < root.style.length; i++) { if (root.style[i].startsWith('--')) { names.add(root.style[i]); } }
    const cs = win.getComputedStyle(root);
    return [...names].map(name => ({ name, value: cs.getPropertyValue(name).trim() }))
      .filter(v => v.value && /^--[A-Za-z0-9_-]{1,64}$/.test(v.name) && (win.CSS?.supports?.('color', v.value) ?? false)).slice(0, MAX_VARS);
  }
  /* a colour as the computed style writes it, to tell which variable an element already uses */
  function resolved(colour) {
    const probe = doc.createElement('i');
    probe.style.color = colour;
    probe.style.display = 'none';
    doc.body.appendChild(probe);
    const out = win.getComputedStyle(probe).color;
    probe.remove();
    return out;
  }
  const px = v => { const n = parseFloat(v); return Number.isFinite(n) ? `${Math.round(n * 10) / 10}px` : v; };
  const pair = (a, b) => (px(a) === px(b) ? px(a) : `${px(a)} ${px(b)}`);
  function describe(el) {
    const cs = win.getComputedStyle(el), vars = colourVars();
    const byColour = new Map(vars.map(v => [resolved(v.value), `var(${v.name})`]));
    const colour = c => (/^rgba\(0, 0, 0, 0\)$|^transparent$/.test(c) ? 'transparent' : byColour.get(c) || c);
    const flex = /flex|grid/.test(cs.display);
    const values = {
      'font-size': px(cs.fontSize), 'font-weight': String(cs.fontWeight), color: colour(cs.color), 'background-color': colour(cs.backgroundColor),
      'margin-top': px(cs.marginTop), 'margin-bottom': px(cs.marginBottom),
      'padding-block': pair(cs.paddingTop, cs.paddingBottom), 'padding-inline': pair(cs.paddingLeft, cs.paddingRight),
      gap: flex ? px(cs.rowGap === 'normal' ? '0px' : cs.rowGap) : null, width: cs.display === 'inline' ? null : px(cs.width), 'text-align': cs.textAlign,
    };
    Object.keys(values).forEach(k => { if (!Object.hasOwn(STYLE_PROPS, k)) { delete values[k]; } });
    return { sel: selectorOf(el), text: wordsOf(el), tag: el.localName, values, vars, flex, move: currentMove(el) };
  }
  /* the translate a style already put on the element, so a drag continues from it */
  function currentMove(el) {
    const m = String(el.style.getPropertyValue('translate') || '').match(/^(-?\d+)px(?:\s+(-?\d+)px)?$/);
    return m ? { dx: +m[1], dy: +(m[2] || 0) } : { dx: 0, dy: 0 };
  }

  function editKeys(e) {
    if (e.key === 'Enter') { e.preventDefault(); finishEdit(true); }
    if (e.key === 'Escape') { e.preventDefault(); finishEdit(false); }
  }
  function onBlur() { finishEdit(true); }
  function finishEdit(keep) {
    const ed = state.editing;
    if (!ed) { return; }
    state.editing = null;
    const { el, from, before, outline } = ed;
    el.removeEventListener('keydown', editKeys);
    el.removeEventListener('blur', onBlur);
    el.removeAttribute('contenteditable');
    el.style.outline = outline;
    win.getSelection?.()?.removeAllRanges();
    if (!keep) { el.textContent = before; emit('edit-end', { from, to: before, keep: false }); return; }
    /* an emptied text is a deletion: it stays empty, and the board saves it as an edit to '' */
    const to = (el.innerText || el.textContent).replace(/\s+/g, ' ').trim();
    if (!to) { el.textContent = ''; }
    if (to === from) { el.removeAttribute('data-wb-orig'); }
    emit('edit-end', { from, to, keep: true });
  }

  function onMessage(e) {
    if (!accepts(e)) { return false; }
    const { type, id } = e.data;
    const h = Object.prototype.hasOwnProperty.call(handlers, type) ? handlers[type] : null;
    if (!h) { return false; }
    let out;
    try { out = h(e.data) || {}; } catch (err) { out = { error: String(err?.message || err) }; }
    if (id !== undefined) { post({ type, re: id, ...out }); }
    return true;
  }

  /* can the element under the wheel scroll that way itself? if not, the board pans */
  function canScroll(el, dx, dy) {
    const vertical = Math.abs(dy) >= Math.abs(dx), d = vertical ? dy : dx;
    for (; el && el.nodeType === 1; el = el.parentElement) {
      const cs = win.getComputedStyle(el);
      const root = el === scroller();
      if (!root && !/(auto|scroll)/.test(vertical ? cs.overflowY : cs.overflowX)) { continue; }
      if (root && /hidden/.test(win.getComputedStyle(doc.documentElement)[vertical ? 'overflowY' : 'overflowX'])) { continue; }
      const pos = vertical ? el.scrollTop : el.scrollLeft;
      const max = vertical ? el.scrollHeight - el.clientHeight : el.scrollWidth - el.clientWidth;
      if ((d > 0 && pos < max - 1) || (d < 0 && pos > 0)) { return true; }
    }
    return false;
  }
  const inField = t => !!t?.closest?.('input, textarea, select, [contenteditable="true"]');
  const TOOL_KEYS = ['Space', 'KeyH', 'KeyV', 'KeyG', 'KeyE', 'KeyC', 'KeyL', 'KeyN', 'KeyT', 'KeyP', 'KeyA', 'KeyR', 'KeyO', 'KeyM', 'KeyF', 'Escape',
    'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9',
    /* zoom: - and = (or +) step it, Shift 0 is 100% */
    'Digit0', 'Minus', 'Equal', 'NumpadSubtract', 'NumpadAdd'];
  /* told to the board but left to the page too: in เลื่อนดู they change step, on the canvas they scroll the page */
  const NAV_KEYS = ['ArrowLeft', 'ArrowRight'];

  function listen() {
    win.addEventListener('message', onMessage);
    win.addEventListener('wheel', e => {
      const zoom = e.ctrlKey || e.metaKey;
      if (!zoom && !state.target && canScroll(e.target, e.deltaX, e.deltaY)) { return; }
      e.preventDefault();
      emit('wheel', { x: e.clientX, y: e.clientY, dx: e.deltaX, dy: e.deltaY, zoom });
    }, { passive: false });
    win.addEventListener('contextmenu', e => {
      if (e.shiftKey) { return; }
      e.preventDefault();
      emit('contextmenu', { x: e.clientX, y: e.clientY });
    });
    win.addEventListener('pointerdown', () => emit('pointerdown'));
    win.addEventListener('keydown', e => {
      if (inField(e.target) || e.metaKey || e.ctrlKey || e.altKey) { return; }
      const nav = NAV_KEYS.includes(e.code);
      if (!nav && !TOOL_KEYS.includes(e.code)) { return; }
      if (!nav) { e.preventDefault(); }
      emit('key', { code: e.code, key: e.key, shift: e.shiftKey, up: false });
    });
    /* a paste while the focus is in this screen goes to the board, which puts it on a comment; a field keeps its own */
    win.addEventListener('paste', e => {
      const files = [...(e.clipboardData?.files || [])], text = e.clipboardData?.getData('text/plain') || '';
      if (e.defaultPrevented || inField(e.target) || (!files.length && !text.trim())) { return; }
      emit('paste', { files, text });
    });
    win.addEventListener('keyup', e => { if (e.code === 'Space') { emit('key', { code: e.code, key: e.key, up: true }); } });
    let ticking = false;
    win.addEventListener('scroll', () => {
      if (ticking) { return; }
      ticking = true;
      win.requestAnimationFrame(() => {
        ticking = false;
        const el = scroller(), max = el.scrollHeight - win.innerHeight;
        /* still where the board put it: an echo of a sibling's scroll. A time-based guard let late scroll events
           echo back and yank the scrolled frame to the top (owner, 2026-10-30) */
        const mirrored = state.mirrorY !== null && Math.abs(el.scrollTop - state.mirrorY) < 2;
        if (!mirrored) { state.mirrorY = null; }
        emit('scrolled', { y: el.scrollTop, ratio: max > 0 ? el.scrollTop / max : 0, mirrored });
      });
    }, { passive: true });
    win.addEventListener('hashchange', () => emit('hash', { hash: win.location.hash }));
    /* a page drawn after load (mermaid, late images) changes height: the board resizes the frame to follow */
    if (win.ResizeObserver && doc.documentElement) {
      let last = docHeight();
      const ro = new win.ResizeObserver(() => {
        const h = docHeight();
        if (Math.abs(h - last) < 2) { return; }
        last = h;
        emit('resized', { width: scroller().scrollWidth, height: h });
      });
      ro.observe(doc.documentElement);
      if (doc.body) { ro.observe(doc.body); }
    }
  }

  function ready() {
    emit('ready', { steps: readSteps(doc), height: docHeight(), url: String(win.location.href), deck: !!doc.body?.hasAttribute?.('data-k-deck') });
  }

  return { accepts, onMessage, handlers, listen, ready, state };
}

/* a real origin only: never "*" and never "null" */
export function validParent(origin) {
  return typeof origin === 'string' && /^https?:\/\/[^/\s]+$/.test(origin);
}

export function boot(win = globalThis.window, script = globalThis.document?.currentScript) {
  if (!win || !script || win.parent === win) { return null; }
  const parentOrigin = script.dataset?.parent;
  if (!validParent(parentOrigin)) { return null; }
  const agent = createAgent({ win, doc: win.document, parentOrigin });
  agent.listen();
  if (win.document.readyState === 'loading') { win.document.addEventListener('DOMContentLoaded', () => agent.ready()); } else { agent.ready(); }
  return agent;
}
