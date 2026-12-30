/*
 * The board: the design skill's workbench (~/.claude/skills/design/workbench) ported to Kradan.
 *  - Frames are sandboxed (`sandbox="allow-scripts"`, an opaque origin) and load the round's signed
 *    base_url. Crops, pins, boxes, text edits and scroll sync go through agent.js over postMessage.
 *  - Answers live on the server (picks, comments, pins, edits) and save as they are made. localStorage only
 *    keeps UI conveniences; the view itself (step, mode, zoom…) lives in the URL.
 */
import { t } from './i18n.js';
import { $, $$, esc, clamp, shortDate, when, toast, modal, copyText, getLocal, setLocal } from './util.js';
import { KradanStore } from './api.js';
import { createBridge, allowedOrigins } from '../bridge.js';
import { avatar, avatarRow, bySlide, rowOf, slideAvatars, startPresence } from './presence.js';
import { corner } from './icon.js';
import { createItems, DRAW_TOOLS, STROKES, STICKIES } from './items.js';
import { PANEL_TABS, tabOf, tabKey, panelCounts } from './panel-tabs.js';
import { createKeep, answersKey } from './keep.js';
import { createPresenter, printDeck } from '../present.js';
import { fitScale, showKey, slideOfOption, slideOfStep, slidesOf } from './show.js';
import { ZOOM_STEPS, anchorScroll, frameScale, parseScale, stepZoom, toPage, wheelZoom, zoomLabel } from './zoom.js';
import { groupKey, frameKey, snapShift, movedIn, withoutMode, withShift, extentOf } from './layout.js';
import { openShares, shareItems } from './shares.js';
import { createFiles, filesHtml, wantsFiles } from './files.js';
import { STYLE_PROPS, styleMark, styleValue, styleWords } from './styles.js';
import { ALL, cleanTweaks, effectiveTweaks, parseTweaks, tweakLines, tweakPlan, tweakText, tweakValue, withQuery } from './tweaks.js';
import { PHONE_QUERY, phoneTools, phoneMode, phoneDevice, pinchOf, pinchStep } from './phone.js';

const DEV = {
  desktop: { w: 1440, h: 900, icon: '<rect x="2" y="4" width="20" height="13" rx="1.5"/><path d="M8 21h8M12 17v4"/>' },
  laptop: { w: 1280, h: 800, icon: '<rect x="4" y="5" width="16" height="11" rx="1.5"/><path d="M2 19h20"/>' },
  tablet: { w: 820, h: 1180, icon: '<rect x="5" y="2" width="14" height="20" rx="2"/><path d="M11 18h2"/>' },
  phone: { w: 390, h: 844, icon: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>' },
  /* a deck's slide: the 1920×1080 canvas of the deck runtime, fitted to the canvas */
  slide: { w: 1920, h: 1080, icon: '<rect x="2" y="5" width="20" height="12" rx="1.5"/><path d="M12 17v3M8 21h8"/>' },
};
const DEV_ORDER = ['desktop', 'laptop', 'tablet', 'phone'];
/* toolbar A (owner's pick, item 11): look, then mark the screens, then add to the board */
const TOOLS = ['hand', 'use', 'arrange', 'pin', 'edit', 'style', ...DRAW_TOOLS];
const TOOL_KEYS = { hand: 'H', use: 'V', arrange: 'G', pin: 'C', edit: 'E', style: 'L', note: 'N', text: 'T', pen: 'P', arrow: 'A', rect: 'R', ellipse: 'O' };
const VIEW_TOOLS = ['hand', 'use'];
/* frames move only with จัดเรียง picked: they used to move by accident from any header (owner, 2026-12-15) */
const LOOK_TOOLS = ['hand', 'use', 'arrange'];
const MODES = ['scroll', 'options', 'sizes', 'real'];
const devName = d => (d === 'custom' ? t('width') : t(`dev_${d}`));

const IC = {
  side: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
  panel: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/>',
  prev: '<path d="M15 6l-6 6 6 6"/>', next: '<path d="M9 6l6 6-6 6"/>',
  options: '<rect x="3" y="5" width="8" height="14" rx="1.5"/><rect x="13" y="5" width="8" height="14" rx="1.5"/>',
  sizes: '<rect x="2" y="5" width="13" height="10" rx="1.5"/><path d="M6 19h5"/><rect x="17" y="8" width="5" height="11" rx="1.2"/>',
  zout: '<path d="M6 12h12"/>', zin: '<path d="M6 12h12M12 6v12"/>',
  fit: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  arr: '<rect x="4" y="3" width="16" height="7" rx="1.5"/><rect x="4" y="14" width="16" height="7" rx="1.5"/>',
  arrange: '<path d="M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>',
  sync: '<path d="M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3"/><path d="M18 3v4h-4M6 21v-4h4"/>',
  mini: '<rect x="3" y="5" width="18" height="14" rx="2"/><rect x="12" y="11" width="6" height="5" rx="1"/>',
  reload: '<path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v5h-5"/>',
  comments: '<path d="M5 4.5h14a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5h-8l-4.5 4v-4H5A1.5 1.5 0 0 1 3.5 15V6A1.5 1.5 0 0 1 5 4.5z"/>',
  drawings: '<path d="M3.5 20.5l1-4L14 7l3 3-9.5 9.5z"/><path d="M12 9l3 3"/><circle cx="18" cy="18" r="2.8"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>',
  redo: '<path d="M15 14l5-5-5-5"/><path d="M20 9H9a5 5 0 0 0 0 10h3"/>',
  reply: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 6 6v4"/>',
  pencil: '<path d="M4 20l4-1L19 8a2.1 2.1 0 0 0-3-3L5 16z"/><path d="M14 7l3 3"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6"/><path d="M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5"/><path d="M5 20h14"/>',
  copy: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h2"/>',
  hand: '<path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V12"/><path d="M11 11.5V4a1.5 1.5 0 0 1 3 0v7.5"/><path d="M14 11.5V5.5a1.5 1.5 0 0 1 3 0V14"/><path d="M8 12.5 6.6 11a1.6 1.6 0 0 0-2.4 2.1L8 18.5A5 5 0 0 0 12 21h1a5 5 0 0 0 5-5v-4.5a1.5 1.5 0 0 0-3 0"/>',
  use: '<path d="M5 3l14 7-6 2-2 6z"/>',
  note: '<path d="M5 4h14v10l-5 6H5z"/><path d="M14 20v-6h5"/>',
  text: '<path d="M5 6V4h14v2M12 4v16M9 20h6"/>',
  pen: '<path d="M4 20l4-1L19 8a2.1 2.1 0 0 0-3-3L5 16z"/><path d="M14 7l3 3"/>',
  arrow: '<path d="M5 19L19 5M10 5h9v9"/>',
  rect: '<rect x="4" y="6" width="16" height="12" rx="1.5"/>',
  ellipse: '<ellipse cx="12" cy="12" rx="8.5" ry="6.5"/>',
  edit: '<path d="M4 7V5h11v2M9.5 5v14M7 19h5"/><path d="M15 15l4-4 2 2-4 4h-2z"/>',
  pin: '<path d="M12 21s-6-5.6-6-11a6 6 0 0 1 12 0c0 5.4-6 11-6 11z"/><circle cx="12" cy="10" r="2.2"/>',
  style: '<rect x="4" y="4" width="10" height="10" rx="1.5" stroke-dasharray="2.4 2"/><rect x="10" y="10" width="10" height="10" rx="1.5"/>',
  present: '<path d="M8 5.5v13l11-6.5z"/>',
  pdf: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  share: '<path d="M12 15V4M8 8l4-4 4 4"/><path d="M5 12v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/>',
  full: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M8 4v16M16 4v16"/>',
};
const svg = (k, inner = IC[k]) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
const ib = (attrs, k, tip, end = false) => `<button class="k-ib" ${attrs} data-tip="${esc(tip)}" ${end ? 'data-tip-end' : ''}>${svg(k)}</button>`;

/*
 * `store` is where everything is read and written (KradanStore by default, the workbench's LocalStore locally);
 * `ext` holds the hooks a host adds (3-shared-core.md). The core never asks which store it has.
 */
export function mountBoard(boot, root, { store, ext = {} } = {}) {
  const api = store || KradanStore(boot);
  /* what this store offers; a missing cap means the board's own behaviour */
  const caps = { multiUser: true, presence: true, decide: true, ...(api.caps || {}) };
  /* what a host trims (ext): its tools (all of them by default), the tweak controls, and a pin button in เลื่อนดู. The
     workbench keeps few (owner, 2026-12-27): จัดวาง, ปรับ and the drawing tools went almost unused there */
  const TOOLSET = TOOLS.filter(k => (ext.tools || TOOLS).includes(k));
  const DRAWS = TOOLSET.some(k => DRAW_TOOLS.includes(k));
  const SCROLL_PIN = !!ext.scrollPin;
  /* where frames load from: the store may serve them same-origin (the workbench), else the sandboxed signed prefix */
  const hosting = api.frames || {};
  const Q = new URLSearchParams(location.search);
  /* ?host=pane: the board inside the Claude desktop app's browser pane (owner, 2026-12-14). The pane has its own
     point-and-comment and is narrow, so only the canvas stays: no step list, panel, minimap, tool bar or copy; each
     option at one device, side by side; ข้าม and อ่านแล้ว under the question. Pins, เลือก, the pager, the view
     button and the host's own bar (ส่ง) stay. Without it the board is as it was */
  const PANE = Q.get('host') === 'pane';
  /* the view a board opens at; the workbench keeps its own (fit, side by side when it fits) */
  const DEF = { zoom: '100', arr: 'col', ...(ext.view || {}), ...(PANE ? { zoom: 'fit', arr: 'row' } : {}) };
  /* เลื่อนดู's zoom stays per viewer, so a reload or the next page opens at it (owner, 2026-12-16) */
  const SCALE_KEY = ext.localKeys?.scale || 'kradan:scroll-scale';
  const ME = boot.user || {};
  let B = boot.board;
  const LATEST = () => B.rounds.at(-1)?.number;
  let R = B.rounds.find(r => r.number === B.current) || B.rounds.at(-1);
  const OLD = () => R.number !== LATEST();
  const CAN_PICK = () => !OLD() && B.status === 'open' && !B.picks_locked;
  const CAN_WRITE = () => !OLD();
  /* a deck (<body data-k-deck>): one slide per step, no picks to decide, a ▶ to present. The workbench learns it
     from the probe */
  let DECK = B.kind === 'deck';
  /* a phone (phone.js): the same width as board.css's; it can change (a rotated phone, a narrowed window) */
  const PHONE_MQ = globalThis.matchMedia?.(PHONE_QUERY);
  let phone = !!PHONE_MQ?.matches;
  /* no ?mode: on a phone each step picks its own (phoneMode), and that never goes into the URL */
  let modeAuto = !Q.get('mode');

  const ui = {
    step: Math.max(1, +Q.get('step') || 1),
    /* เลื่อนดู is where a board opens (owner, 2026-12-15); a deck shows its slides on the canvas */
    mode: MODES.includes(Q.get('mode')) ? Q.get('mode') : DECK ? 'options' : 'scroll',
    dev: (Q.get('dev') || '').split(',').filter(d => DEV[d]),
    /* a board opens at 100% with the options stacked (owner, 2026-10-28) */
    zoom: Q.get('zoom') || (DECK || phone ? 'fit' : DEF.zoom),
    arr: ['row', 'col', 'auto'].includes(Q.get('arr')) ? Q.get('arr') : DEF.arr,
    opt: Q.get('opt') || '',
    w: +Q.get('w') || 0,
    sync: Q.get('sync') !== 'off',
    side: !PANE && Q.get('side') !== 'off',
    panel: !PANE && Q.get('panel') !== 'off',
    tool: (PANE ? VIEW_TOOLS : TOOLSET).includes(Q.get('tool')) ? Q.get('tool') : 'hand',
    /* เลื่อนดู: 'fit' (the column's width, up to 2×) or a percent, from the URL, else this viewer's last (zoom.js) */
    scale: (Q.has('scale') ? parseScale(Q.get('scale')) : parseScale(getLocal(SCALE_KEY))) || 'fit',
    mini: !PANE && Q.get('mini') !== 'off',
  };
  const view = { x: 32, y: 32, z: 1 };

  /* ---------- steps: the payload's, then the agent's detail (trade-offs, frames) ---------- */
  let STEPS = [];
  function stepsFrom(payload, detail) {
    const byKey = new Map((detail || []).map(s => [s.key, s]));
    const list = payload.length ? payload : (detail || []);
    const steps = list.map((s, si) => {
      const d = byKey.get(s.key) || {};
      const opts = (s.options || []).map(o => ({ ...o, ...(d.options || []).find(x => x.key === o.key) }));
      const shots = (frames, key) => (frames || []).length
        ? frames.map(b => ({ src: safeSrc(b.src), raw: b.src, show: (b.show || []).filter(x => DEV[x]), height: +b.height || 0, cap: b.cap || '' })).filter(x => x.src)
        : [{ crop: true, si, key }];
      return {
        key: s.key, group: s.group || '', title: s.title || '', sub: s.sub || d.sub || '',
        pickable: opts.length > 0, index: d.index ?? si, form: opts.length > 0 && !!d.form,
        /* the page's and the step's levers (tweaks.js): the payload's, as the server read the page, else the agent's */
        tweaks: parseTweaks((s.tweaks?.length ? s.tweaks : d.tweaks) || []),
        options: opts.length
          ? opts.map(o => ({ key: o.key, label: o.title || o.label || '', trade: o.trade || '', text: o.text || '', shots: shots(o.frames, o.key) }))
          : [{ key: '', label: '', trade: '', shots: shots(d.frames, '') }],
      };
    });
    /* a page with no data-dp-step (a flow written as one page) is one screen */
    return steps.length ? steps : [{ key: `|${R.title}`, group: '', title: B.title, sub: '', pickable: false, index: 0, whole: true, tweaks: [],
      options: [{ key: '', label: '', trade: '', shots: [{ crop: true, si: 0, key: '', whole: true }] }] }];
  }
  /* a frame may only load files under this round's signed prefix */
  function safeSrc(src) {
    try {
      const base = new URL(R.base_url, location.href);
      const u = new URL(src, pageUrl());
      if (hosting.allow) { return hosting.allow(u) ? u.href : ''; }
      return /^https?:$/.test(u.protocol) && u.origin === base.origin && u.pathname.startsWith(base.pathname) ? u.href : '';
    } catch { return ''; }
  }
  const pageUrl = () => R.page_url || new URL('index.html', new URL(R.base_url, location.href)).href;
  const step = () => STEPS[ui.step - 1];

  /* ---------- answers ---------- */
  let PICKS = B.picks || [];
  let COMMENTS = B.comments || [];
  const isMe = u => String(u?.id) === String(ME.id);
  const picksFor = key => PICKS.filter(p => p.step === key);
  const myPick = key => picksFor(key).find(p => isMe(p.user));
  /* จัดเรียง (layout.js): how far I dragged this round's frames, per step; only mine, never in the review */
  let LAYOUT = B.layout && typeof B.layout === 'object' && !Array.isArray(B.layout) ? { ...B.layout } : {};
  const myKeys = key => myPick(key)?.options || [];
  const mySeen = key => !!myPick(key)?.seen;
  /* tweaks are kept per step and person, {"*": {key: value}, "B": {key: value}} (tweaks.js) */
  const myTweaks = key => myPick(key)?.tweaks || {};
  const optionKeys = st => (st?.pickable ? st.options.map(o => o.key) : []);
  const tweaked = p => { const st = STEPS.find(x => x.key === p.step); return !!st?.tweaks?.length && tweakLines(st.tweaks, p.tweaks, optionKeys(st)).length > 0; };
  /* comment threads of a step; replies to an item (item_id) belong to that item */
  const threads = key => COMMENTS.filter(c => c.step === key && !c.item_id);
  const pinned = key => threads(key).filter(c => c.pin && !c.edit && !c.style);
  const edits = key => threads(key).filter(c => c.edit);
  const pinNo = c => pinned(c.step).indexOf(c) + 1;
  function pickLabel(st, keys) { return keys.length > 1 && keys.length === st.options.length ? t('all') : keys.join(' + '); }
  /* someone left a comment, a pin, an edit, or anything on the canvas (a note, a drawing, a file) on a step */
  const remarkedBy = (uid, key) => COMMENTS.some(c => c.step === key && (String(c.user.id) === String(uid) || (c.replies || []).some(r => String(r.user.id) === String(uid))))
    || items?.forStep(key).some(it => !it.draft && String(it.user?.id) === String(uid));
  /* someone answered a step with a pick, a ข้าม/อ่านแล้ว tick, a changed tweak or a remark */
  const answeredBy = (uid, key) => picksFor(key).some(p => String(p.user.id) === String(uid) && (p.options.length || p.seen || tweaked(p))) || remarkedBy(uid, key);

  /* ---------- มีอัปเดต: this viewer's seen_prints against the round's prints ---------- */
  const looked = { upd: new Set(), pending: {} };
  function loadLooked() {
    looked.upd.clear();
    if (OLD()) { return; }
    const seen = B.seen_prints;
    const prints = R.prints || {};
    if (!seen) { Object.assign(looked.pending, prints); return; }
    STEPS.forEach((s, i) => { if (prints[s.key] && seen[s.key] !== prints[s.key]) { looked.upd.add(i + 1); } });
    /* the steps that didn't change count as seen now */
    STEPS.forEach((s, i) => { if (!looked.upd.has(i + 1) && prints[s.key] && seen[s.key] !== prints[s.key]) { looked.pending[s.key] = prints[s.key]; } });
  }
  function lookAt(n) {
    const s = STEPS[n - 1];
    if (!s || !looked.upd.has(n)) { return; }
    looked.upd.delete(n);
    if (R.prints?.[s.key]) { looked.pending[s.key] = R.prints[s.key]; presence?.beat(); }
  }
  const isNew = s => !!B.seen_prints && !(s.key in B.seen_prints);

  /* ---------- url ---------- */
  /* query params that belong to the host, kept on every URL the board writes (the workbench's ?page=) */
  const kept = () => ({ ...Object.fromEntries((ext.keepParams || []).filter(k => Q.get(k)).map(k => [k, Q.get(k)])), ...(PANE ? { host: 'pane' } : {}) });
  let urlTimer;
  function writeUrl() {
    clearTimeout(urlTimer);
    urlTimer = setTimeout(() => history.replaceState(null, '', '?' + urlParams().toString()), 150);
  }
  /* the view as query params; pane mode stands for side, panel and mini off, so it doesn't write them */
  function urlParams() {
    const p = new URLSearchParams(kept());
    if (OLD()) { p.set('round', R.number); }
    p.set('step', ui.step);
    if (ui.mode !== 'scroll' && !modeAuto) { p.set('mode', ui.mode); }
    if (ui.mode === 'scroll' && ui.scale !== 'fit') { p.set('scale', ui.scale); }
    if (ui.dev.length) { p.set('dev', ui.dev.join(',')); }
    if (ui.zoom !== DEF.zoom && !(phone && ui.zoom === 'fit')) { p.set('zoom', ui.zoom); }
    if (ui.arr !== DEF.arr) { p.set('arr', ui.arr); }
    if (ui.opt) { p.set('opt', ui.opt); }
    if (ui.mode === 'real' && ui.w) { p.set('w', ui.w); }
    if (!ui.sync) { p.set('sync', 'off'); }
    if (ui.tool !== 'hand') { p.set('tool', ui.tool); }
    if (!PANE && !ui.mini) { p.set('mini', 'off'); }
    if (!PANE && !ui.side) { p.set('side', 'off'); }
    if (!PANE && !ui.panel) { p.set('panel', 'off'); }
    if (presenting) { p.set('present', presenter.state.n); }
    if (show) { p.set('present', ui.step); }
    return p;
  }
  /* out of pane mode: the same view in the full board */
  function fullUrl() {
    const p = urlParams();
    p.delete('host');
    return '?' + p.toString();
  }

  /* ---------- shell ---------- */
  root.innerHTML = `<div class="k-app ${PANE ? 'k-pane' : ''}" id="app">
    <header class="k-bar">
      ${ib('data-act="side"', 'side', t('side'))}
      ${corner(boot)}
      <span class="k-crumb">/</span>
      <button class="k-ttl" id="ttl" data-act="rounds"></button>
      <span class="k-old" id="oldr" hidden>${t('old_round')}</span>
      <button class="k-btn k-fresh" data-act="latest" id="latestb" hidden>${t('latest_round')}</button>
      <span class="k-sep"></span>
      <span class="k-pager tnum">${ib('data-act="prev"', 'prev', t('prev'))}<span id="pos"></span>${ib('data-act="next"', 'next', t('next'))}</span>
      <span class="k-sep"></span>
      <button class="k-viewb" id="viewb" data-act="view" data-tip="${esc(t('view_menu'))}"></button>
      <button class="k-btn k-presentb" id="presentb" data-act="present" data-tip="${esc(t('present_tip'))}" aria-label="${esc(t('present'))}" hidden>${svg('present')}</button>
      <span class="k-sp"></span>
      <button class="k-ib k-fresh" data-act="reload" id="freshb" hidden data-tip="${esc(t('fresh'))}">${svg('reload')}</button>
      <span class="k-avs" id="avs"></span>
      <button class="k-btn k-shareb" id="shareb" data-act="share" aria-haspopup="menu" aria-expanded="false" hidden>${svg('share')}${esc(t('share'))}<span class="k-caret">▾</span></button>
      <span class="k-sep"></span>
      <span class="k-zoom tnum">${ib('data-act="zout"', 'zout', t('zoom_out'))}<button class="k-pct" id="zpct" data-act="z100" data-tip="${esc(t('zoom_100'))}"></button>${ib('data-act="zin"', 'zin', t('zoom_in'))}${ib('data-act="fit" id="fitb"', 'fit', t('fit'))}</span>
      <button class="k-btn k-rearr" id="rearr" data-act="rearr" hidden data-tip="${esc(t('rearrange_tip'))}">${esc(t('rearrange'))}</button>
      ${ib('data-act="arr" id="arr"', 'arr', t('arrange'))}${ib('data-act="sync" id="sync"', 'sync', t('sync'))}${ib('data-act="mini" id="minib"', 'mini', t('mini'), true)}
      ${ib('data-act="panel"', 'panel', t('panel'), true)}
      <span id="statusb"></span>
      <span class="k-extbar" id="extbar"></span>
      ${PANE ? ib('data-act="unpane" id="fullb"', 'full', t('pane_full'), true) : ib('data-act="copy"', 'copy', t('copy'), true)}
    </header>
    <nav class="k-side" id="side"></nav>
    <main class="k-canvas" id="canvas" data-drop="${esc(t('drop_here'))}"></main>
    <aside class="k-panel" id="panel"></aside>
    <button class="k-scrim" data-act="scrim" tabindex="-1" aria-label="${esc(t('close'))}"></button>
    <div class="k-rsz" data-rsz="side"></div>
    <div class="k-rsz" data-rsz="panel"></div>
  </div>`;
  /* both sidebars widen by dragging their inner edge, within a min that keeps titles and options readable and a max
     that keeps the canvas usable (owner, 2026-10-28). Each viewer's widths stay in localStorage */
  const SIDE_W = {
    side: { min: 180, max: 480, prop: '--swo', key: ext.localKeys?.side || 'kradan:side-w' },
    panel: { min: 260, max: 640, prop: '--pwo', key: ext.localKeys?.panel || 'kradan:panel-w' },
  };
  Object.values(SIDE_W).forEach(x => { const w = +getLocal(x.key); if (w) { $('#app').style.setProperty(x.prop, clamp(w, x.min, x.max) + 'px'); } });
  /* on a phone the steps and the panel are drawers over the canvas, one open at a time, from their bar buttons */
  let drawer = null;
  function setDrawer(d) {
    drawer = phone ? d : null;
    const app = $('#app');
    app.classList.toggle('k-phone', phone);
    app.classList.toggle('drawer-side', drawer === 'side');
    app.classList.toggle('drawer-panel', drawer === 'panel');
    $$('.k-bar [data-act="side"], .k-bar [data-act="panel"]').forEach(b => (phone ? b.setAttribute('aria-pressed', String(drawer === b.dataset.act)) : b.removeAttribute('aria-pressed')));
  }
  setDrawer(null);

  /* ---------- frames, through the agent ---------- */
  const bridge = createBridge({ win: window });
  const ORIGINS = allowedOrigins(R.base_url, location.origin);
  (hosting.origins || []).forEach(o => ORIGINS.add(o));
  let frames = [];
  let userMoved = false;

  function newFrame(attrs = {}) {
    const ifr = document.createElement('iframe');
    if (hosting.sandbox !== null) { ifr.setAttribute('sandbox', hosting.sandbox || 'allow-scripts'); }
    ifr.setAttribute('referrerpolicy', 'no-referrer');
    ifr.title = 'preview';
    Object.assign(ifr, attrs);
    return ifr;
  }
  const loadFrame = (ifr, url) => (hosting.load ? hosting.load(ifr, url) : (ifr.src = url));

  /* one hidden frame of index.html tells the board each step's trade-offs and frames */
  function probeSteps() {
    return new Promise(resolve => {
      const ifr = newFrame();
      ifr.className = 'k-probe';
      document.body.appendChild(ifr);
      const done = (steps, deck = false) => { clearTimeout(timer); bridge.remove(ifr.contentWindow); ifr.remove(); resolve({ steps, deck }); };
      const timer = setTimeout(() => done(null), 8000);
      bridge.add(ifr.contentWindow, { origins: ORIGINS, on: (type, d) => { if (type === 'ready') { done(Array.isArray(d.steps) ? d.steps : null, !!d.deck); } } });
      loadFrame(ifr, pageUrl());
    });
  }

  function onFrame(type, d, f) {
    if (!frames.includes(f)) { return; }
    if (type === 'ready') { hookFrame(f); growLive(f, +d.height); return; }
    if (type === 'cropped' && f.crop && d.rect) { recrop(f, d.rect); return; }
    if (type === 'resized') { if (f.cell.shot.whole && f.crop) { growWhole(f, +d.height); } else { growLive(f, +d.height); } return; }
    const r = () => f.ifr.getBoundingClientRect(), z = zOf(f), list = $('#scroll');
    if (type === 'wheel') {
      const b = r();
      /* เลื่อนดู: the page is as tall as its frame, so a wheel over it scrolls the column */
      if (list) { if (d.zoom) { setScale(String(wheelZoom(scrollPct(), d.dy))); } else { list.scrollBy(d.dx, d.dy); } return; }
      if (d.zoom) { zoomAt(b.left + d.x * z, b.top + d.y * z, Math.exp(-d.dy * 0.01)); } else { pan(-d.dx, -d.dy); }
      return;
    }
    if (type === 'contextmenu') {
      const b = r(), x = b.left + d.x * z, y = b.top + d.y * z;
      /* เลื่อนดู has no tools: a right-click on a screen drops a pin there */
      if (list && CAN_WRITE()) { closeCtx(); dropPin(f, { clientX: x, clientY: y }); return; }
      openCtx(x, y, list ? null : f);
      return;
    }
    if (type === 'pointerdown') { closeCtx(); return; }
    /* a paste while the focus is inside a screen */
    if (type === 'paste') { if (FILES) { takePaste([...(d.files || [])].filter(x => x instanceof File), String(d.text || ''), null); } return; }
    if (type === 'key') {
      if (d.code === 'Space') { if (list) { if (!d.up) { pageScroll(d.shift ? -1 : 1); } } else { spacePan(!d.up); } return; }
      if (d.code === 'KeyF') { present(); return; }
      if (d.code === 'Escape') { closeCtx(); closePop(false); if (list && ui.tool === 'pin') { setTool('hand'); } return; }
      if (d.code === 'ArrowLeft' || d.code === 'ArrowRight') { if (list) { go(ui.step + (d.code === 'ArrowRight' ? 1 : -1)); } return; }
      if (list && zoomKey(d.code, d.shift)) { return; }
      if (d.shift && d.code === 'Digit1') { ui.zoom = 'fit'; writeUrl(); fit(); return; }
      if (d.shift && d.code === 'Digit0') { zoomCenter(1 / view.z); return; }
      if (/^Digit[1-9]$/.test(d.code) && !d.shift) { pickNth(+d.code.slice(5)); return; }
      toolKey(d.code);
      return;
    }
    if (type === 'scrolled') {
      f.scrollY = +d.y || 0;
      renderPins();
      const fl = $('.k-flin', f.fig);
      if (fl) { fl.style.transform = `translateY(${-f.scrollY}px)`; }
      if (ui.sync && !d.mirrored && !f.crop) { peers(f).forEach(p => bridge.tell(p.ifr.contentWindow, 'scroll', { ratio: d.ratio })); }
      return;
    }
    if (type === 'hash') { if (ui.sync) { peers(f).forEach(p => bridge.tell(p.ifr.contentWindow, 'hash', { hash: d.hash })); } return; }
    if (type === 'edit-end') { editEnded(f, d); }
  }

  async function hookFrame(f) {
    f.scrollY = 0;
    applyTweaks(f);
    if (f.crop) {
      const st = step();
      const r = f.cell.shot.whole ? null : await bridge.ask(f.ifr.contentWindow, 'crop', { step: f.cell.shot.si, key: st?.key, option: f.cell.shot.key });
      /* no such step in the page: a page without data-dp-step (a markdown flow), which the backend sends as one
         "|title" step. It shows whole */
      if (r?.rect) { recrop(f, r.rect); } else if (r || f.cell.shot.whole) { f.cell.shot.whole = true; wholePage(f); }
    }
    applyEdits(f);
    applyStyles(f);
    if (styling?.f === f) { bridge.tell(f.ifr.contentWindow, 'style-mark', { sel: styling.sel, text: styling.text }); }
    /* a live screen that never scrolls sends no scrolled, and its pins came only with someone's next write */
    renderPins();
  }
  /* a page with no steps shows whole, at its own height */
  /* a page without steps opens fitted to its width, like a document, unless the URL asks for a zoom */
  async function wholePage(f) {
    const m = await bridge.ask(f.ifr.contentWindow, 'measure');
    if (!m) { return; }
    f.crop = { x: 0, y: 0, w: f.size.w, h: Math.min(16000, m.height) };
    f.ifr.style.height = f.crop.h + 'px';
    sizeFrames();
    if ((ui.zoom === 'fit' || !Q.get('zoom')) && !userMoved) { fit(); } else { applyView(); }
  }
  /* the whole page grew after load (a mermaid diagram, an image): the frame follows its height */
  function growWhole(f, height) {
    const h = Math.min(16000, Math.max(1, Math.ceil(height || 0)));
    if (!h || Math.abs(h - f.crop.h) < 2) { return; }
    f.crop.h = h;
    f.ifr.style.height = h + 'px';
    sizeFrames();
    applyView();
    renderPins();
  }
  function recrop(f, rect) {
    f.crop = { x: rect.x, y: rect.y, w: rect.w, h: rect.h };
    f.ifr.style.height = Math.min(6000, Math.max(f.size.h, Math.ceil(rect.y + rect.h + 40))) + 'px';
    sizeFrames();
    if (ui.zoom === 'fit' && !userMoved) { fit(); } else { applyView(); }
    renderPins();
  }
  const frameSrc = f => (f.crop ? 'crop' : f.cell.shot.raw);
  const frameEdits = f => edits(step().key).filter(c => c.pin?.option === (f.opt.key || null) && c.pin?.src === frameSrc(f)).map(c => ({ from: c.edit.from, to: c.edit.to }));
  function applyEdits(f) { bridge.ask(f.ifr.contentWindow, 'apply-edits', { edits: frameEdits(f) }); }
  /* จัดวาง: this viewer's restyles and moves in one frame (each person sees their own, like tweaks); `extra` is a drag
     on its way, shown on top until it is saved */
  const styleOf = c => (c.style && !c.parent_id && !c.item_id && isMe(c.user) && c.step === step().key);
  const onThisFrame = (c, f) => (c.pin?.option || null) === (f.opt.key || null) && c.pin?.device === f.cell.dev && c.pin?.src === frameSrc(f);
  const frameStyles = f => COMMENTS.filter(c => styleOf(c) && onThisFrame(c, f))
    .map(c => ({ sel: c.style.sel, text: c.style.text, props: Object.fromEntries(Object.entries(c.style.props || {}).map(([p, v]) => [p, v.to])), move: c.style.move || null }));
  function applyStyles(f, extra = null) { bridge.ask(f.ifr.contentWindow, 'apply-styles', { styles: extra ? [...frameStyles(f), extra] : frameStyles(f) }); }
  /* a step's tweaks in one frame: what this viewer set, for the frame's option. A query tweak changes the frame's URL,
     which reloads it; the agent's ready then applies the rest again. A step without tweaks sends nothing */
  const tweakPlanOf = f => { const st = step(); return st?.tweaks?.length ? tweakPlan(st.tweaks, myTweaks(st.key), f.opt.key || '') : null; };
  const frameUrl = (f, plan = tweakPlanOf(f)) => (f.crop ? pageUrl() : withQuery(f.cell.shot.src, plan?.query));
  function applyTweaks(f) {
    const plan = tweakPlanOf(f);
    if (!plan) { return; }
    const url = frameUrl(f, plan);
    if (url !== f.url) { f.url = url; loadFrame(f.ifr, url); return; }
    bridge.tell(f.ifr.contentWindow, 'tweak', { vars: plan.vars, attrs: plan.attrs });
  }

  /* ---------- what the canvas shows ---------- */
  function stepDevs(st) {
    const all = new Set(st.options.flatMap(o => o.shots.flatMap(s => s.show || [])));
    return DEV_ORDER.filter(d => all.has(d));
  }
  const currentOpt = st => st.options.find(o => o.key === ui.opt) || st.options[0];
  function devsFor(st) {
    if (DECK) { return ['slide']; }
    if (ui.mode === 'sizes') { return ui.dev.length ? ui.dev : ['desktop', 'tablet', 'phone']; }
    return [ui.dev[0] || (phone ? phoneDevice(stepDevs(st)) : stepDevs(st)[0]) || 'desktop'];
  }
  /*
   * An option's screens at one device (owner, 2026-12-15): a computer or a tablet takes the screens that aren't phone
   * only (data-show="responsive" reads as desktop); a phone takes its phone screens, else the responsive ones. An
   * option that only has a phone screen shows it at 390 whatever the device, marked phone only. A crop is made for
   * any device. Before, เทียบแบบ drew a phone screen at 1440 next to the responsive one.
   */
  function cellsAt(shots, dev) {
    if (dev === 'slide' || dev === 'custom') { return shots.map(shot => ({ shot, dev })); }
    const phoneOnly = sh => !sh.crop && !!sh.show?.length && sh.show.every(d => d === 'phone');
    const once = list => list.filter((sh, i) => !sh.raw || list.findIndex(x => x.raw === sh.raw && phoneOnly(x) === phoneOnly(sh)) === i);
    if (dev === 'phone') {
      const made = shots.filter(sh => sh.crop || !sh.show?.length || sh.show.includes('phone'));
      return once(made.length ? made : shots).map(shot => ({ shot, dev }));
    }
    const big = shots.filter(sh => !phoneOnly(sh));
    return big.length ? once(big).map(shot => ({ shot, dev })) : once(shots).map(shot => ({ shot, dev: 'phone', only: true }));
  }
  function frameSize(dev, shot) {
    if (dev === 'custom') { return { w: ui.w || 1024, h: 900 }; }
    if (dev === 'slide') { return { w: DEV.slide.w, h: DEV.slide.h }; }
    const d = DEV[dev];
    return { w: d.w, h: (dev === 'desktop' || dev === 'laptop') && shot.height ? shot.height : d.h };
  }
  function plan() {
    const st = step();
    if (ui.mode === 'options' || ui.mode === 'scroll') {
      const dev = devsFor(st)[0];
      return st.options.map(o => ({ opt: o, cells: cellsAt(o.shots, dev) }));
    }
    /* every option at every size, one row per screen, so B is there to compare too (owner, 2026-10-30) */
    if (ui.mode === 'sizes') {
      return st.options.flatMap(o => o.shots.map((sh, si) => ({ opt: o, head: si === 0, shotCap: sh.cap, cells: devsFor(st).map(dev => ({ shot: sh, dev })) })));
    }
    const o = currentOpt(st);
    return [{ opt: o, cells: [{ shot: o.shots[0], dev: ui.w ? 'custom' : devsFor(st)[0] }] }];
  }

  /* ---------- render ---------- */
  function render() {
    const st = step();
    if (modeAuto) { ui.mode = DECK ? 'options' : phone ? phoneMode(st) : 'scroll'; }
    writeUrl();
    const app = $('#app');
    app.classList.toggle('k-scrollv', scrolling());
    /* in เลื่อนดู the % opens the zoom menu, and the fit button fits the width */
    $('#zpct').dataset.tip = t(scrolling() ? 'zoom_menu' : 'zoom_100');
    $('#zpct').setAttribute('aria-haspopup', scrolling() ? 'menu' : 'false');
    $('#fitb').dataset.tip = t(scrolling() ? 'fit_col' : 'fit');
    $('#fitb').setAttribute('aria-label', t(scrolling() ? 'fit_col' : 'fit'));
    app.classList.toggle('noside', !ui.side);
    app.classList.toggle('nopanel', !ui.panel);
    app.classList.toggle('ro', OLD());
    renderBar();
    $('#sync').setAttribute('aria-pressed', ui.sync);
    $('#minib').setAttribute('aria-pressed', ui.mini);
    $('#arr').style.display = ui.mode === 'real' || DECK || st.form ? 'none' : '';
    $('#sync').style.display = $('#viewb').style.display = DECK || st.form ? 'none' : '';
    /* ▶ presents a deck as slides, any other page one step and one option at a time (show.js) */
    $('#presentb').hidden = false;
    $('#presentb').dataset.tip = t(DECK ? 'present_tip' : 'show_tip');
    /* แชร์ holds a deck's public links and its PDF; a decision board has neither, so the button stays greyed out
       there (for people who could share) to say why */
    const canShare = !!(caps.share && ME.can?.share);
    $('#shareb').hidden = !DECK && !canShare;
    $('#shareb').setAttribute('aria-disabled', String(!shareItems({ deck: DECK, share: canShare }).length));
    /* on a deck the menu says what it holds; the tooltip only says why a greyed-out button does nothing */
    if (DECK) { delete $('#shareb').dataset.tip; } else { $('#shareb').dataset.tip = t('share_deck_only'); }
    renderView(st);
    renderSide();
    renderPanel();
    renderCanvas();
  }
  function renderBar() {
    $('#ttl').innerHTML = `<span class="k-t">${esc(B.label || B.title)}</span><span class="k-round">${esc(t('round_n', { n: R.number }))}</span><span class="k-caret">▾</span>`;
    $('#ttl').dataset.tip = R.title;
    $('#oldr').hidden = $('#latestb').hidden = !OLD();
    $('#pos').textContent = `${ui.step}/${STEPS.length}`;
    $('#statusb').innerHTML = B.status !== 'open'
      ? `<span class="k-status">${esc(t(B.status === 'decided' ? 'decided_on' : 'archived_on', { date: shortDate(B.decided_at) }))}</span>` : '';
  }
  /* mode and device fold into one button (owner, 2026-10-28): it shows the current device, and opens to choose, like
     Chrome DevTools' device toolbar. Most boards never touch it */
  function viewLabel(st) {
    if (ui.mode === 'sizes') { return { icon: svg('sizes'), text: t('mode_sizes') }; }
    const d = ui.mode === 'real' && ui.w ? null : devsFor(st)[0];
    const text = d ? `${ui.mode === 'scroll' ? `${t('mode_scroll')} · ` : ''}${devName(d)}${ui.mode === 'real' ? ' 1:1' : ''}` : `1:1 ${ui.w}`;
    return { icon: d ? svg(d, DEV[d].icon) : '<span class="k-one">1:1</span>', text };
  }
  function renderView(st) {
    const v = viewLabel(st);
    /* an icon is enough (owner, 2026-10-28); what it shows is in the tooltip */
    $('#viewb').innerHTML = v.icon;
    $('#viewb').dataset.tip = `${t('view_menu')} · ${v.text}`;
  }
  function setMode(m) { modeAuto = false; ui.mode = m; ui.dev = ui.mode === 'sizes' ? [] : ui.dev.slice(0, 1); ui.opt = ''; if (ui.mode !== 'real') { ui.w = 0; } render(); }
  /* เลื่อนดู on show: the column scrolls, nothing pans or zooms (a deck and a question in words keep their own) */
  const scrolling = () => ui.mode === 'scroll' && !DECK && !step()?.form;
  function setDev(dv) {
    if (ui.mode === 'sizes') {
      const cur = devsFor(step());
      ui.dev = cur.includes(dv) ? cur.filter(x => x !== dv) : DEV_ORDER.filter(x => x === dv || cur.includes(x));
      if (!ui.dev.length) { ui.dev = [dv]; }
    } else { ui.dev = [dv]; ui.w = 0; }
    render();
  }
  function openView(anchor) {
    closeCtx();
    const el = document.createElement('div');
    el.className = 'k-ctx k-viewmenu';
    const row = (attr, val, label, ic, on, kb = '') => `<button ${attr}="${val}" class="${on ? 'on' : ''}"><span class="ck">${on ? '✓' : ''}</span><span class="ic">${ic}</span>${esc(label)}<span class="kb">${esc(kb)}</span></button>`;
    const draw = () => {
      el.innerHTML = `<div class="lab">${esc(t('view_mode'))}</div>`
        + row('data-vmode', 'scroll', t('mode_scroll'), svg('scroll', '<path d="M12 4v16M8 8l4-4 4 4M8 16l4 4 4-4"/>'), ui.mode === 'scroll').replace('<span class="kb">', `<span class="kb"><span class="k-new">${esc(t('mode_new'))}</span>`)
        + row('data-vmode', 'options', t('mode_options'), svg('options'), ui.mode === 'options')
        + row('data-vmode', 'sizes', t('mode_sizes'), svg('sizes'), ui.mode === 'sizes')
        + row('data-vmode', 'real', t('mode_real_short'), '<span class="k-one">1:1</span>', ui.mode === 'real')
        + `<hr><div class="lab">${esc(t('view_device'))}</div>`
        + DEV_ORDER.map(d => row('data-vdev', d, devName(d), svg(d, DEV[d].icon), devsFor(step()).includes(d) && !(ui.mode === 'real' && ui.w), `${DEV[d].w}`)).join('');
    };
    draw();
    document.body.appendChild(el);
    const b = anchor.getBoundingClientRect();
    el.style.left = Math.min(b.left, innerWidth - el.offsetWidth - 8) + 'px';
    el.style.top = b.bottom + 4 + 'px';
    ctx = el;
    el.addEventListener('click', e => {
      const x = e.target.closest('button');
      if (!x) { return; }
      if (x.dataset.vmode) { setMode(x.dataset.vmode); closeCtx(); return; }
      /* in เทียบขนาดจอ several devices toggle, so the menu stays open */
      if (x.dataset.vdev) { setDev(x.dataset.vdev); if (ui.mode === 'sizes') { draw(); } else { closeCtx(); } }
    });
  }

  /* one line under each step in the list: picks (grey), and มีอัปเดต (the one coloured state) */
  /* one line per step, as in the design workbench (2026-10-30): a ring with the number until this viewer answered
     it, then a check; their own answer on the right; มีอัปเดต in orange; everyone's counts in the title */
  const CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  const DOC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h3"/></svg>';
  const GRID = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/></svg>';
  /* what ความเห็น counts: comments, notes, uploads and drawings with a note; plain drawings don't (owner, 2026-10-28) */
  const noteCount = key => (items ? items.split(key, COMMENTS).notes.length : 0);
  function everyone(s) {
    const ps = picksFor(s.key);
    const counts = s.options.filter(o => o.key).map(o => [o.key, ps.filter(p => p.options.includes(o.key)).length]).filter(([, c]) => c);
    const seen = ps.filter(p => p.seen).length;
    const cm = threads(s.key).length + noteCount(s.key);
    return [...counts.map(([k, c]) => `${k} ${c}`), seen ? `${s.pickable ? t('skipped') : t('read')} ${seen}` : '', cm ? t('comments_n', { n: cm }) : ''].filter(Boolean).join(' · ');
  }
  function stepRow(s, n) {
    const done = answeredBy(ME.id, s.key), upd = looked.upd.has(n), keys = myKeys(s.key);
    const noted = threads(s.key).length + noteCount(s.key) > 0;
    const mark = done && !upd ? `<span class="st done">${CHECK}</span>` : `<span class="st tnum ${upd ? 'upd' : ''}">${n}</span>`;
    const right = upd ? `<span class="key upd">${isNew(s) ? t('new_step') : t('updated')}</span>`
      : s.pickable && keys.length ? `<span class="key">${esc(pickLabel(s, keys))}</span>`
      : mySeen(s.key) ? `<span class="key plain">${s.pickable ? t('skipped') : t('read')}</span>` : '';
    const tip = [s.title, everyone(s)].filter(Boolean).join(' · ');
    return `<a href="#" class="r ${done ? 'done' : 'todo'}" data-step="${n}" aria-current="${n === ui.step}" title="${esc(tip)}">${mark}<span class="t">${esc(s.title)}</span><span class="k-avs who" data-who="${n}"></span>${noted ? '<i class="dot"></i>' : ''}${right}</a>`;
  }
  /* the open boards sit on top, like Figma's Pages over Layers, all of them (owner, 2026-10-28): a board leaves the list
     when it is filed into history, from the title menu or a right-click here. Then the steps of this board */
  let BOARDS = null;
  const BOARDS_OPEN = ext.localKeys?.boardsFold || 'kradan:boards-open';
  let boardsOpen = !!getLocal(BOARDS_OPEN);
  async function loadBoards() {
    try { BOARDS = (await api.boards())?.boards || []; } catch { BOARDS = []; }
    renderSide();
  }
  function boardRow(b) {
    const cur = b.slug === B.slug;
    return `<a class="pg" href="${esc(b.url)}" data-board="${esc(b.slug)}" aria-current="${cur}" title="${esc(b.label || b.title)}">${DOC}<span class="t">${esc(b.label || b.title)}</span>${b.waiting ? `<span class="wt">${t('waiting')}</span>` : b.updated && !cur ? `<span class="wt">${t('updated')}</span>` : ''}</a>`;
  }
  function boardsHtml() {
    if (!BOARDS?.length) { return ''; }
    const open = BOARDS.filter(b => b.status === 'open' || b.slug === B.slug)
      .sort((a, b) => String(b.last_activity_at || b.round?.pushed_at || b.updated_at || '').localeCompare(String(a.last_activity_at || a.round?.pushed_at || a.updated_at || '')));
    /* a store may mark the rows that stay in view (the workbench: this page and the pages Claude waits on); the rest
       fold under อื่น N, which remembers whether it was open. Kradan marks none, so it lists them all */
    const marked = open.some(b => 'pinned' in b);
    const top = marked ? open.filter(b => b.pinned || b.slug === B.slug) : open, rest = marked ? open.filter(b => !top.includes(b)) : [];
    const fold = rest.length ? `<button class="k-fold k-bfold" data-boardfold aria-expanded="${boardsOpen}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M9 6l6 6-6 6"/></svg>${esc(t('boards_more', { n: rest.length }))}</button>${boardsOpen ? rest.map(boardRow).join('') : ''}` : '';
    return `<div class="pages"><div class="hd"><span>${t('boards')}</span><span class="sp"></span>${ext.boardsTool ? ext.boardsTool(host) : `<a class="k-ib" href="${esc(boot.routes?.index || '/kradan')}" data-tip="${esc(t('all_boards'))}" aria-label="${esc(t('all_boards'))}">${GRID}</a>`}</div>
      ${top.map(boardRow).join('')}${fold}</div><div class="divide"></div>`;
  }
  /* a deck lists its slides as thumbnails (Google Slides' filmstrip): each a still frame of the slide (?k=thumb),
     loaded when it scrolls into view, with its comment count and มีอัปเดต. The frames are built once per round and
     only their marks repaint, since moving or rebuilding a frame reloads it */
  let strip = null;
  function renderStrip() {
    const side = $('#side'), sig = `${R.number}|${STEPS.length}`;
    if (!strip || strip.sig !== sig || !side.contains(strip.list)) {
      strip?.io?.disconnect();
      side.innerHTML = '<div id="sidetop"></div><div class="k-strip"></div>';
      const list = $('.k-strip', side);
      list.innerHTML = STEPS.map((s, i) => `<a href="#" class="k-thumb" data-step="${i + 1}"><span class="n tnum">${i + 1}</span><span class="pv"></span><span class="k-avs who" data-who="${i + 1}"></span><span class="tt"><span class="t">${esc(s.title)}</span><span class="meta"></span></span></a>`).join('');
      const load = pv => {
        if (pv.firstChild) { return; }
        const ifr = newFrame({ tabIndex: -1, title: '' });
        ifr.setAttribute('loading', 'lazy');
        pv.appendChild(ifr);
        loadFrame(ifr, thumbUrl(+pv.parentElement.dataset.step));
      };
      const io = window.IntersectionObserver ? new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { load(e.target); io.unobserve(e.target); } }), { root: side, rootMargin: '200px' }) : null;
      $$('.pv', list).forEach(pv => (io ? io.observe(pv) : load(pv)));
      strip = { sig, list, io };
    }
    $('#sidetop').innerHTML = boardsHtml() + `<div class="hd"><span>${t('slides')}</span><span class="sp"></span><span class="num tnum">${STEPS.length}</span></div>`;
    $$('.k-thumb', strip.list).forEach(a => {
      const n = +a.dataset.step, s = STEPS[n - 1], cm = threads(s.key).length + noteCount(s.key), upd = looked.upd.has(n);
      a.setAttribute('aria-current', n === ui.step);
      a.title = [s.title, cm ? t('comments_n', { n: cm }) : ''].filter(Boolean).join(' · ');
      $('.meta', a).innerHTML = `${cm ? `<span class="cm tnum">${svg('comments')}${cm}</span>` : ''}${upd ? `<span class="key upd">${isNew(s) ? t('new_step') : t('updated')}</span>` : ''}`;
    });
    $('.k-thumb[aria-current="true"]', strip.list)?.scrollIntoView?.({ block: 'nearest' });
  }
  const thumbUrl = n => { const u = new URL(pageUrl()); u.searchParams.set('k', 'thumb'); u.searchParams.set('n', n); return u.href; };

  function renderSide() {
    if (DECK) { renderStrip(); paintWho(); return; }
    const mine = STEPS.filter(s => answeredBy(ME.id, s.key)).length;
    $('#side').innerHTML = boardsHtml()
      + `<div class="hd"><span>${t('steps_here')}</span><span class="sp"></span>${STEPS.length > 1 ? `<span class="num tnum">${esc(t('answered_n', { done: mine, total: STEPS.length }))}</span>` : ''}</div>`
      + STEPS.map((s, i) => {
        /* a section whose only step has the section's name adds nothing, so it gets no heading */
        const alone = s.group === s.title && STEPS[i + 1]?.group !== s.group;
        const head = s.group && s.group !== STEPS[i - 1]?.group && !alone ? `<h4 class="k-sec">${esc(s.group)}</h4>` : '';
        return head + stepRow(s, i + 1);
      }).join('')
      + (phone ? `<div class="k-sidecopy"><button class="k-btn" data-act="copy">${esc(t('copy'))}</button></div>` : '')
      + (ext.sideEnd ? ext.sideEnd(host) : '');
    paintWho();
  }

  /* who picked an option: avatars, the name on hover (owner's pick B + C, 2026-10-27) */
  function pickers(key, opt, cls = 'sm') {
    if (!caps.multiUser) { return ''; }
    const ps = picksFor(key).filter(p => p.options.includes(opt));
    return ps.length ? `<span class="k-avs k-pickers">${ps.map(p => avatar(p.user, { cls, tip: isMe(p.user) ? `${p.user.name} (${t('you')})` : p.user.name })).join('')}</span>` : '';
  }
  /* what is typed in the panel outlives its re-render: drafts per step, and the focus and caret (T192) */
  const keep = createKeep(), popKeep = createKeep();
  /* what each comment box holds in files; boxes are named by step, as the drafts are */
  const FILES = !!caps.commentFiles;
  const files = FILES ? createFiles({ upload: f => api.attach(f), allowed: f => items.allowed(f), onFail: f => toast(t('upload_failed', { name: f.name })), remove: t('delete') }) : null;
  const boxKey = what => `${step().key}|${what}`;
  let panelKey = null, panelStale = false;
  const grow = ta => { ta.style.height = 'auto'; ta.style.height = Math.min(innerHeight * 0.5, ta.scrollHeight + 2) + 'px'; };
  /* a draft whose box the render left out: a reply box that was open, an edit that was going on */
  function reopen(what) {
    const [kind, id] = [what.slice(0, what.indexOf(':')), what.slice(what.indexOf(':') + 1)];
    if (kind === 'edit') { openEdit(+id, false); }
    if (kind === 'compose' && /^\d+$/.test(id)) { openReply(id, false); }
  }
  function renderPanel() {
    const st = step(), key = st.key;
    const keys = myKeys(key);
    const seenBy = picksFor(key).filter(p => p.seen);
    const scroll = $('#panel').scrollTop;
    if (panelKey !== null) { keep.save($('#panel'), panelKey); }
    panelStale = false;
    const { notes, drawings } = items.split(key, COMMENTS);
    const count = panelCounts({ threads: threads(key), notes, drawings });
    /* comments and the notes people added, one thread by time (owner's pick C) */
    const entries = [...threads(key).map(c => ({ at: c.created_at, html: commentHtml(c, true) })),
      ...notes.map(it => ({ at: it.created_at, html: items.threadEntry(it, COMMENTS, commentHtml, composer) }))]
      .sort((a, b) => String(a.at).localeCompare(String(b.at)));
    /* answers only: the question, its words and each option's trade-off are on the canvas, once (owner, 2026-12-15) */
    $('#panel').innerHTML = `${stylerHtml()}
      ${st.pickable ? `<div class="k-ph">${esc(t('answers'))}</div>` : ''}
      ${st.pickable && CAN_PICK() ? `<div class="k-picktools"><button data-pickall ${keys.length === st.options.length ? 'disabled' : ''}>${t('pick_all')}</button><button data-pickclear ${keys.length ? '' : 'disabled'}>${t('clear')}</button></div>` : ''}
      ${st.pickable ? `<div class="k-ol" data-n="${st.options.length}">${st.options.map(o => `
        <label class="k-opt"><input type="checkbox" name="pick" value="${esc(o.key)}" ${keys.includes(o.key) ? 'checked' : ''} ${CAN_PICK() ? '' : 'disabled'}>
          <span class="k-optkey">${esc(o.key)}</span>
          <span class="k-optbody"><span class="lb" title="${esc(o.label)}">${esc(o.label)}</span>${pickers(key, o.key)}</span>
          <span class="k-optmark">${CHECK}</span></label>`).join('')}</div>` : ''}
      ${!st.pickable && remarkedBy(ME.id, key) ? '' : `<label class="k-seen"><input type="checkbox" name="seen" ${mySeen(key) ? 'checked' : ''} ${CAN_PICK() ? '' : 'disabled'}><span>${st.pickable ? `${t('skip')}<br><span class="tr">${t('skip_sub')}</span>` : t('read_box')}</span>${seenBy.length && caps.multiUser ? `<span class="k-avs k-pickers">${seenBy.map(p => avatar(p.user, { cls: 'sm', tip: p.user.name })).join('')}</span>` : ''}</label>`}
      ${tweaksHtml(st)}
      <div class="k-hr"></div>
      ${tabsHtml(count)}
      <div class="k-ppane" role="tabpanel" id="ppane-comments" aria-labelledby="ptab-comments" ${panelTab === 'comments' || oneTab(count) ? '' : 'hidden'}>
        ${entries.length ? '' : `<div class="k-lab">${esc(t('no_comments'))}</div>`}
        <div class="k-thread">${entries.map(x => x.html).join('')}</div>
        ${CAN_WRITE() ? composer('') : ''}</div>
      <div class="k-ppane" role="tabpanel" id="ppane-drawings" aria-labelledby="ptab-drawings" ${panelTab === 'drawings' && !oneTab(count) ? '' : 'hidden'}>
        ${drawings.length ? items.rowsHtml(drawings) : `<div class="k-lab">${esc(t('no_drawings'))}</div>`}</div>
      ${ext.panelEnd ? ext.panelEnd(host) : ''}`;
    panelKey = key;
    keep.restore($('#panel'), key, reopen).forEach(ta => { const box = ta.closest('.k-replybox'); if (box) { box.hidden = false; } grow(ta); });
    $('#panel').scrollTop = scroll;
    renderThread();
    items.markRows();
    paintSeen();
  }
  /* ปรับ: the step's levers under its options. Swatches for a colour (a free picker when the page gives none), a
     segmented control for a choice, a switch, a slider with its value; each with a reset. With two options or more,
     ใช้กับ says whether a change goes to every option (fair to compare) or overrides one */
  function tweaksHtml(st) {
    if (ext.tweaks === false || !st.tweaks?.length || st.form) { return ''; }
    const opts = optionKeys(st), scope = scopeOf(st), vals = myTweaks(st.key);
    const eff = effectiveTweaks(st.tweaks, vals, scope), own = vals[scope || ALL] || {};
    const words = { on: t('tweak_on'), off: t('tweak_off') }, dis = CAN_PICK() ? '' : 'disabled';
    const seg = (key, list) => `<div class="k-seg" role="group">${list.map(([v, label, on]) => `<button data-twset="${esc(key)}" data-v="${esc(v)}" aria-pressed="${on}" ${dis}>${esc(label)}</button>`).join('')}</div>`;
    const control = d => {
      const v = eff[d.key], k = esc(d.key);
      if (d.type === 'color' && d.options) { return `<div class="k-sws" role="group">${d.options.map(c => `<button class="k-sw" data-twset="${k}" data-v="${esc(c)}" style="--c:${esc(c)}" aria-pressed="${c === v}" aria-label="${esc(c)}" data-tip="${esc(c)}" ${dis}></button>`).join('')}</div>`; }
      if (d.type === 'color') { return `<input class="k-twcolor" type="color" data-twin="${k}" value="${esc(/^#[0-9a-f]{6}$/i.test(v) ? v : '#000000')}" aria-label="${esc(t('tweak_free'))}" ${dis}>`; }
      if (d.type === 'enum') { return seg(d.key, d.options.map(o => [o, o, o === v])); }
      if (d.type === 'boolean') { return `<label class="k-switch"><input type="checkbox" data-twin="${k}" ${v ? 'checked' : ''} ${dis}><span></span></label>`; }
      return `<input class="k-range" type="range" data-twin="${k}" min="${d.min}" max="${d.max}" step="${d.step}" value="${v}" aria-label="${esc(d.label)}" ${dis}>`;
    };
    /* on ทุกแบบ, a lever an option overrides says so */
    const overrides = d => (scope ? [] : opts.filter(o => vals[o] && d.key in vals[o]).map(o => t('tweak_own', { k: o, v: tweakText(d, vals[o][d.key], words) })));
    const scopeBtn = (v, label, tip = '') => `<button data-twscope data-v="${esc(v)}" aria-pressed="${v === scope}" ${tip ? `data-tip="${esc(tip)}"` : ''}>${esc(label)}</button>`;
    const scopeRow = opts.length > 1 ? `<div class="k-twscope"><span>${esc(t('tweak_scope'))}</span><div class="k-seg" role="group">${scopeBtn('', t('tweak_all'))}${opts.map(o => scopeBtn(o, o, t('tweak_only', { k: o }))).join('')}</div></div>` : '';
    return `<section class="k-tweaks" data-tweaks>
      <div class="k-twh">${esc(t('tweaks'))}</div>${scopeRow}
      ${scope ? `<div class="k-twnote">${esc(t('tweak_only_sub', { k: scope }))}</div>` : ''}
      ${st.tweaks.map(d => `<div class="k-tw" data-tw="${esc(d.key)}" data-type="${d.type}">
        <div class="k-twl"><span class="lb">${esc(d.label)}</span><span class="v tnum" data-twout>${esc(tweakText(d, eff[d.key], words))}</span>
          <button class="k-twreset" data-twreset="${esc(d.key)}" ${d.key in own && CAN_PICK() ? '' : 'disabled'} data-tip="${esc(t('tweak_reset'))}" data-tip-end aria-label="${esc(t('tweak_reset'))}">${svg('undo')}</button></div>
        ${control(d)}
        ${overrides(d).map(x => `<div class="k-twown">${esc(x)}</div>`).join('')}
      </div>`).join('')}
    </section>`;
  }
  /* ความเห็น and ภาพวาด as two icon tabs where the ความเห็น header was (owner, 2026-10-28); the open one per viewer */
  const PANEL_TAB = ext.localKeys?.panelTab || 'kradan:panel-tab';
  let panelTab = tabOf(getLocal(PANEL_TAB));
  /* without the drawing tools there is one tab's worth; an old review that holds drawings still gets both */
  const oneTab = count => !DRAWS && !count.drawings;
  function tabsHtml(count) {
    if (oneTab(count)) { return `<div class="k-ph">${esc(t('comments'))}${count.comments ? ` <span class="tnum">${count.comments}</span>` : ''}</div>`; }
    return `<div class="k-ptabs" role="tablist">${PANEL_TABS.map(k => {
      const on = k === panelTab, name = t(k === 'comments' ? 'comments' : 'drawings');
      return `<button class="k-ptab" role="tab" id="ptab-${k}" data-ptab="${k}" aria-controls="ppane-${k}" aria-selected="${on}" tabindex="${on ? 0 : -1}" title="${esc(name)}" aria-label="${esc(`${name} ${count[k]}`)}">${svg(k)}<span class="tnum">${count[k]}</span></button>`;
    }).join('')}</div>`;
  }
  /* switch in place, so what is typed in the composer stays */
  function setTab(k, focus = false) {
    panelTab = tabOf(k);
    setLocal(PANEL_TAB, panelTab);
    $$('#panel [data-ptab]').forEach(b => {
      const on = b.dataset.ptab === panelTab;
      b.setAttribute('aria-selected', on);
      b.tabIndex = on ? 0 : -1;
      if (on && focus) { b.focus(); }
    });
    $$('#panel .k-ppane').forEach(p => { p.hidden = p.id !== `ppane-${panelTab}`; });
    items.markRows();
  }
  /* “from” → “to”, or ลบ “from” when the text was emptied */
  const editLine = e => (e.to === '' ? t('edit_removed', { text: e.from }) : `“${e.from}” → “${e.to}”`);
  function where(c) {
    const p = c.pin;
    if (!p) { return ''; }
    const dev = p.src === 'crop' ? '' : devName(p.device);
    if (c.edit) { return `<div class="k-at"><span class="k-pnum edit">✎</span>${esc([p.option, dev].filter(Boolean).join(' '))} ${esc(editLine(c.edit))}</div>`; }
    if (c.style) { return `<div class="k-at"><span class="k-pnum edit">${styleMark(c.style)}</span>${esc([p.option, dev, c.style.text ? `“${c.style.text}”` : ''].filter(Boolean).join(' '))} ${esc(styleWords(c.style, t('style_moved')))}</div>`; }
    return `<div class="k-at" data-pinref="${c.id}"><span class="k-pnum ${p.box ? 'box' : ''}">${pinNo(c)}</span>${esc([p.option, dev, p.text ? `“${p.text}”` : ''].filter(Boolean).join(' '))}</div>`;
  }
  /* in the pin's popover (pop) the reply box is always open, and my own comment edits in place there too, so a pin
     never needs the panel (owner, 2026-12-14) */
  function commentHtml(c, top, pop = false) {
    const mine = c.mine ?? isMe(c.user);
    /* small actions are icons with a tooltip (owner, 2026-10-28) */
    const act = (attr, k, label) => `<button ${attr}="${c.id}" data-tip="${esc(label)}" aria-label="${esc(label)}">${svg(k)}</button>`;
    const acts = CAN_WRITE() ? [top && !pop && caps.multiUser ? act('data-reply', 'reply', t('reply')) : '', mine && !c.edit && !c.style && c.body ? act('data-cedit', 'pencil', t('edit')) : '', mine && typeof c.id === 'number' ? act('data-cdel', 'trash', t('delete')) : ''].join('') : '';
    const edited = c.updated_at && c.created_at && Date.parse(c.updated_at) - Date.parse(c.created_at) > 1000 ? ` · ${t('edited')}` : '';
    return `<div class="k-cm" ${pop ? '' : `id="c-${c.id}"`} data-cid="${c.id}">${avatar(c.user, { tip: c.user.name })}<div class="h"><b>${esc(c.user.name)}</b><span data-tip="${esc(shortDate(c.created_at, true))}">${esc(when(c.created_at))}${edited}</span>${acts ? `<span class="acts">${acts}</span>` : ''}</div>
      ${where(c)}${c.body ? `<div class="b">${esc(c.body)}</div>` : ''}${filesHtml(c.files)}
      ${top && (c.replies || []).length ? `<div class="k-replies">${c.replies.map(r => commentHtml(r, false, pop)).join('')}</div>` : ''}
      ${top && !pop ? `<div class="k-replybox" data-replybox="${c.id}" hidden></div>` : ''}</div>`;
  }
  function openReply(id, focus = true) {
    const box = $(`#panel [data-replybox="${id}"]`);
    if (!box) { return; }
    box.hidden = false;
    /* pressing ตอบ again keeps what is already written */
    if (!$('textarea', box)) { box.innerHTML = composer(id, t('reply_ph')); }
    if (focus) { $('textarea', box).focus(); }
  }
  /* in the panel, or in a pin's popover (root) */
  function openEdit(id, focus = true, root = $('#panel')) {
    const c = COMMENTS.flatMap(x => [x, ...(x.replies || [])]).find(x => x.id === id);
    const b = root && $(`[data-cid="${id}"] > .b`, root);
    if (!c || !b) { return; }
    b.innerHTML = `<form class="k-compose" data-editform="${c.id}">${FILES ? files.slot(boxKey(`edit:${c.id}`)) : ''}<textarea rows="2">${esc(c.body)}</textarea><button class="k-btn" type="submit">${t('save')}</button></form>`;
    const ta = $('textarea', b);
    grow(ta);
    if (focus) { ta.focus(); ta.setSelectionRange?.(ta.value.length, ta.value.length); }
  }
  const composer = (parent, ph = t('comment_ph')) => `<form class="k-compose" data-compose="${parent}">${FILES ? files.slot(boxKey(`compose:${parent}`)) : ''}<textarea rows="1" placeholder="${esc(ph)}"></textarea><button class="k-btn" type="submit">${t('send')}</button></form>`;

  function renderCanvas() {
    closePop();
    closeThread();
    styling = null;
    hovered = null;
    const st = step();
    const cv = $('#canvas');
    bridge.clear();
    cv.classList.toggle('formmode', !!st.form);
    cv.classList.toggle('scrollmode', scrolling());
    cv.classList.toggle('scrollpin', scrolling() && SCROLL_PIN);
    $('#rearr').hidden = true;
    if (st.form) { renderForm(st); return; }
    const groups = plan();
    if (scrolling()) {
      /* phone screens sit side by side; anything wider stacks, each under its own sticky header */
      const row = groups.every(g => g.cells.every(c => c.dev === 'phone'));
      cv.style.setProperty('--z', 1);
      cv.innerHTML = `<div class="k-scroll" id="scroll"><div class="k-scol">${scrollHeadHtml(st)}<div class="k-sopts ${row ? 'row' : ''}" id="sopts">${groups.map((g, gi) => scrollGroupHtml(st, g, gi)).join('')}</div></div></div>${SCROLL_PIN && !PANE && CAN_WRITE() ? `<div class="k-tools k-stools" id="tools">${scrollbar()}</div>` : ''}`;
      $('#scroll').addEventListener('scroll', () => { closeCtx(); placeThread(); }, { passive: true });
    } else {
      cv.innerHTML = `<div class="k-board" id="board">${questionHtml(st)}<div class="grps" id="grps">${groups.map((g, gi) => groupHtml(st, g, gi)).join('')}</div></div>
      <div class="k-hint">${t('hint')}</div>
      ${PANE ? '' : `<div class="k-tools" id="tools">${toolbar()}</div>`}
      <div class="k-mini ${ui.mini ? '' : 'off'}" id="mini"><div class="k-mini-in"></div></div>`;
    }
    setTool((CAN_WRITE() || LOOK_TOOLS.includes(ui.tool)) && (!phone || phoneTools(CAN_WRITE(), VIEW_TOOLS).includes(ui.tool)) ? ui.tool : 'hand');
    frames = [];
    $$('figure.k-fr', cv).forEach(fig => {
      const g = groups[+fig.dataset.g], c = g.cells[+fig.dataset.c];
      const f = { fig, scr: $('.scr', fig), cell: c, opt: g.opt, size: frameSize(c.dev, c.shot), crop: c.shot.crop ? { x: 0, y: 0, w: 0, h: 0 } : null, scrollY: 0 };
      const ifr = newFrame({ title: f.scr.getAttribute('aria-label') });
      f.ifr = ifr;
      $('.scr', fig).prepend(ifr);
      if (f.crop) { ifr.style.width = f.size.w + 'px'; ifr.style.height = '1200px'; }
      bridge.add(ifr.contentWindow, { origins: ORIGINS, on: onFrame, f });
      /* the frame object is what onFrame gets as its third argument */
      bridge.frames.set(ifr.contentWindow, Object.assign(f, { win: ifr.contentWindow, origins: ORIGINS, on: onFrame }));
      f.url = frameUrl(f);
      loadFrame(ifr, f.url);
      frames.push(f);
    });
    sizeFrames();
    if (!scrolling()) {
      applyLayout();
      userMoved = false;
      if (ui.zoom === 'fit') { fit(); } else { $('#board').classList.toggle('col', ui.mode !== 'real' && ui.arr !== 'row'); view.z = clamp(+ui.zoom / 100 || 1, 0.05, 4); view.x = 32; view.y = 32; applyView(); }
    }
    items.render();
    paintColor();
    paintUndo();
  }
  /* a question asked in words only reads like a survey: one card in the middle of the canvas, the options as the
     panel's vote cards with what each one means, nothing to pan or draw on. Zoom scales the card (owner, 2026-11-01) */
  function renderForm(st) {
    const cv = $('#canvas');
    frames = [];
    cv.innerHTML = `<div class="k-form" id="form"><div class="k-form-in">
      ${st.group && st.group !== st.title ? `<div class="k-kicker">${esc(st.group)}</div>` : ''}<h1>${esc(st.title)}</h1>
      ${looked.upd.has(ui.step) ? `<div class="upd">${isNew(st) ? t('new_since') : t('updated_since')}</div>` : ''}
      ${st.sub ? `<p class="qsub">${esc(st.sub)}</p>` : ''}
      <div class="k-ol">${formOptions(st)}</div>${seenSlot(st)}</div></div>`;
    fitForm();
  }
  /* the card opens as large as the canvas comfortably holds, whatever the screens' zoom was */
  const FORM_Z = { min: 0.75, max: 2, fitMax: 1.35, width: 820 };
  function fitForm() {
    view.z = clamp(($('#canvas').clientWidth - 96) / FORM_Z.width, 1, FORM_Z.fitMax);
    applyView();
  }
  function formOptions(st) {
    const keys = myKeys(st.key);
    return st.options.map(o => `<label class="k-opt"><input type="checkbox" name="pick" value="${esc(o.key)}" ${keys.includes(o.key) ? 'checked' : ''} ${CAN_PICK() ? '' : 'disabled'}>
      <span class="k-optkey">${esc(o.key)}</span>
      <span class="k-optbody"><span class="lb">${esc(o.label)}</span>${o.text ? `<span class="tx">${esc(o.text)}</span>` : ''}${o.trade ? `<span class="tr">${esc(o.trade)}</span>` : ''}${pickers(st.key, o.key)}</span>
      <span class="k-optmark">${CHECK}</span></label>`).join('');
  }
  /* มือจับ กดในจอ | ปักโน้ต แก้คำ | โน้ต ข้อความ ปากกา ลูกศร สี่เหลี่ยม วงรี | สี */
  /* เลื่อนดู's two (ext.scrollPin): press the screens, or pin a note with a plain click. Right-click pins as before */
  function scrollbar() {
    return [['hand', 'use', 'V'], ['pin', 'pin', 'C']].map(([tool, k, kb]) => `<button class="k-ib k-lbl" data-tool="${tool}" data-tip="${esc(t(`tool_${k}`))} (${kb})">${svg(k)}<span>${esc(t(`tool_${k}`))}</span></button>`).join('');
  }
  function toolbar() {
    const btn = k => `<button class="k-ib" data-tool="${k}" data-tip="${esc(t(`tool_${k}`))} (${TOOL_KEYS[k]})">${svg(k)}</button>`;
    const sep = '<span class="k-tsep"></span>';
    if (phone) { return phoneTools(CAN_WRITE(), VIEW_TOOLS).map(btn).join(''); }
    if (!CAN_WRITE()) { return LOOK_TOOLS.map(btn).join(''); }
    const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+';
    const groups = [LOOK_TOOLS, ['pin', 'edit', 'style'], DRAW_TOOLS].map(g => g.filter(k => TOOLSET.includes(k)).map(btn).join('')).filter(Boolean).join(sep);
    /* the colour, undo and redo belong to what is drawn or restyled */
    if (!DRAWS && !TOOLSET.includes('style')) { return groups; }
    return groups
      + `${sep}<button class="k-ib k-colorb" data-act="colors" data-tip="${esc(t('colour'))}"><span class="k-dot" id="colordot"></span></button>`
      + `${sep}<button class="k-ib" data-act="undo" data-tip="${esc(t('undo'))} (${mod}Z)" aria-label="${esc(t('undo'))}" disabled>${svg('undo')}</button><button class="k-ib" data-act="redo" data-tip="${esc(t('redo'))} (${mod}⇧Z)" aria-label="${esc(t('redo'))}" disabled>${svg('redo')}</button>`;
  }
  /* the undo and redo buttons follow the stack */
  function paintUndo() {
    const u = $('#tools [data-act="undo"]'), r = $('#tools [data-act="redo"]');
    if (u) { u.disabled = !items.canUndo(); }
    if (r) { r.disabled = !items.canRedo(); }
  }
  function paintColor() {
    const dot = $('#colordot');
    if (!dot || !items) { return; }
    dot.style.background = ui.tool === 'note' ? STICKIES[items.state.noteColor] : STROKES[items.state.color];
  }
  function openColors(anchor) {
    closeCtx();
    const el = document.createElement('div');
    el.className = 'k-ctx k-colors';
    const row = (pal, cur, attr) => `<div class="row">${Object.entries(pal).map(([k, c]) => `<button class="sw ${k === cur ? 'on' : ''}" ${attr}="${k}" style="background:${c}" aria-label="${k}"></button>`).join('')}</div>`;
    el.innerHTML = row(STROKES, items.state.color, 'data-stroke') + row(STICKIES, items.state.noteColor, 'data-sticky');
    document.body.appendChild(el);
    const b = anchor.getBoundingClientRect();
    el.style.left = Math.min(b.left - 40, innerWidth - el.offsetWidth - 8) + 'px';
    el.style.top = b.top - el.offsetHeight - 8 + 'px';
    ctx = el;
    el.addEventListener('click', e => {
      const x = e.target.closest('button');
      if (!x) { return; }
      if (x.dataset.stroke) { items.state.color = x.dataset.stroke; if (ui.tool === 'note' || !DRAW_TOOLS.includes(ui.tool)) { setTool('pen'); } }
      if (x.dataset.sticky) { items.state.noteColor = x.dataset.sticky; setTool('note'); }
      closeCtx();
      paintColor();
    });
  }

  /* the question sits on the canvas above its screens, so the eye reads top to bottom instead of across to the panel
     (owner, 2026-10-28); it grows with a zoom-in like the screens (board.css --lz). At 1:1 it also names the option on show and its trade-off, with a key
     per option to switch */
  function questionHtml(st) {
    const n = ui.step, o = st.pickable && ui.mode === 'real' ? currentOpt(st) : null;
    const keys = o && st.options.length > 1
      ? `<span class="k-optsw">${st.options.map(x => `<button class="key ${x === o ? 'on' : ''}" data-showopt="${esc(x.key)}">${esc(x.key)}</button>`).join('')}</span>` : '';
    return `<header class="qhead"><div class="qin">${st.group && st.group !== st.title ? `<div class="kick">${esc(st.group)}</div>` : ''}<h1>${esc(st.title)}</h1>
      ${looked.upd.has(n) ? `<div class="upd">${isNew(st) ? t('new_since') : t('updated_since')}</div>` : ''}
      ${st.sub ? `<p class="qsub">${esc(st.sub)}</p>` : ''}${seenSlot(st)}
      ${o ? `<div class="qopt">${keys}<b>${esc(o.key)} ${esc(o.label)}</b>${phone && CAN_PICK() ? qpick(st, o) : ''}${o.trade ? `<br><span>${esc(o.trade)}</span>` : ''}</div>` : ''}</div></header>`;
  }
  /* pane mode has no panel, so ข้ามข้อนี้ (or อ่านแล้ว) sits under the question; a step remarked on needs no อ่านแล้ว */
  function seenHtml(st) {
    if (!CAN_PICK() || (!st.pickable && remarkedBy(ME.id, st.key))) { return ''; }
    const on = mySeen(st.key);
    return `<button class="k-qseen ${on ? 'on' : ''}" data-seentoggle aria-pressed="${on}" ${st.pickable ? `data-tip="${esc(t('skip_sub'))}"` : ''}>${on ? '✓ ' : ''}${esc(st.pickable ? t('skip') : t('read'))}</button>`;
  }
  const seenSlot = st => (PANE ? `<div class="k-qseenw" data-seenw>${seenHtml(st)}</div>` : '');
  function paintSeen() { $$('[data-seenw]').forEach(w => { w.innerHTML = seenHtml(step()); }); }
  /* what an outside pointer reads on a frame (the desktop app's element picker stops at the iframe): which step,
     option, device and screen, as the frame's label and its iframe's title */
  function frameLabel(n, st, o, cell, many = o.shots.length > 1) {
    const shot = o.shots.indexOf(cell.shot), size = frameSize(cell.dev, cell.shot);
    return [t('frame_step', { n }) + (st.pickable ? '' : ` ${st.title}`), st.pickable ? [o.key, o.label].filter(Boolean).join(' ') : '',
      cell.dev === 'slide' ? '' : `${devName(cell.dev)} ${size.w}`, many ? cell.shot.cap || t('screen_n', { n: shot + 1 }) : '']
      .filter(Boolean).join(' · ');
  }
  /* เลื่อนดู: the step once at the top, its words, and a chip per option that scrolls to it */
  function scrollHeadHtml(st) {
    const keys = myKeys(st.key);
    const jump = st.pickable && st.options.length > 1
      ? `<div class="k-jump">${st.options.map(o => `<button data-jumpopt="${esc(o.key)}" class="${keys.includes(o.key) ? 'on' : ''}">${esc(o.key)} · ${esc(o.label)}</button>`).join('')}</div>` : '';
    return `<header class="k-shead">${st.group && st.group !== st.title ? `<div class="kick">${esc(st.group)}</div>` : ''}<h1>${esc(st.title)}</h1>
      ${looked.upd.has(ui.step) ? `<div class="upd">${isNew(st) ? t('new_since') : t('updated_since')}</div>` : ''}
      ${st.sub ? `<p class="qsub">${esc(st.sub)}</p>` : ''}${jump}${seenSlot(st)}</header>`;
  }
  /* an option: its header (key, label, trade-off, เลือก) stays on top while its screen scrolls past; the only place
     the trade-off shows */
  function scrollGroupHtml(st, g, gi) {
    const picked = st.pickable && myKeys(st.key).includes(g.opt.key);
    const head = st.pickable ? `<div class="k-sohead"><span class="key">${esc(g.opt.key)}</span>
      <div class="t"><div class="lbl">${esc(g.opt.label)}</div>${g.opt.trade ? `<div class="tr">${esc(g.opt.trade)}</div>` : ''}</div>
      <span class="k-headwho">${pickers(st.key, g.opt.key, '')}</span>${CAN_PICK() ? `<button class="pick" data-pick="${esc(g.opt.key)}">${myKeys(st.key).includes(g.opt.key) ? t('picked') : t('pick')}</button>` : ''}</div>` : '';
    const many = new Set(g.cells.map(c => c.shot)).size > 1;
    const cells = g.cells.map((c, ci) => `<figure class="k-fr" data-g="${gi}" data-c="${ci}">
        <figcaption><span class="cap">${esc(c.shot.cap)}</span><span class="dim tnum"></span></figcaption>
        <div class="k-sbox">${vpHtml(st, g, c, many)}</div></figure>`).join('');
    return `<section class="grp k-sopt ${picked ? 'picked' : ''}" data-key="${esc(g.opt.key)}">${head}<div class="k-sshots">${cells}</div></section>`;
  }
  /* each frame at its device width, scaled to the column's width (up to 2×, zoom.js) or to the zoom. Phones side by
     side, a phone-only screen and a crop only ever shrink to fit. A screen wider than the column scrolls it sideways;
     the step's header and each option's stay at reading width, on the left (board.css) */
  const bezelOf = f => (f.crop ? 2 : (f.cell.dev === 'phone' || f.cell.dev === 'tablet') ? 24 : 2);
  const scrollPad = scol => parseFloat(getComputedStyle(scol).paddingLeft) || 36;
  function layoutScroll() {
    const list = $('#sopts'), scol = $('.k-scol'), box0 = $('#scroll');
    if (!list || !scol || !box0) { return; }
    const pad = scrollPad(scol), avail = box0.clientWidth - pad * 2, row = list.classList.contains('row');
    let widest = 0;
    frames.forEach(f => {
      const w = f.crop ? (f.crop.w || Math.min(f.size.w, 480)) : f.size.w, h = f.crop ? (f.crop.h || 240) : f.size.h;
      const bezel = bezelOf(f);
      f.grow = !row && !f.crop && f.cell.dev !== 'phone';
      const s = frameScale({ scale: ui.scale, avail, w: w + bezel, grow: f.grow });
      f.s = s;
      const vp = $('.vp', f.fig), box = $('.k-sbox', f.fig), fw = Math.round((w + bezel) * s);
      vp.style.transform = s === 1 ? '' : `scale(${s})`;
      vp.style.setProperty('--z', s);
      box.style.width = f.fig.style.width = `${fw}px`;
      box.style.height = `${Math.round((h + bezel) * s)}px`;
      widest = Math.max(widest, fw);
      if (row) { f.fig.closest('.k-sopt').style.width = `${Math.max(fw, 0)}px`; }
    });
    /* wider than the column: the column grows to it and scrolls sideways */
    scol.style.width = avail > 0 && widest > avail ? `${widest + pad * 2}px` : '';
    box0.style.setProperty('--colw', avail > 0 ? `${avail}px` : '100%');
    box0.style.setProperty('--cpad', `${pad}px`);
    $('#zpct').textContent = zoomLabel(ui.scale, scrollPct(), t('fit_short'));
    $('#fitb').setAttribute('aria-pressed', ui.scale === 'fit');
  }
  /* a live screen in เลื่อนดู is as tall as its page, so nothing scrolls inside it; never shorter than the device */
  function growLive(f, height) {
    if (!$('#scroll') || f.crop || !frames.includes(f) || !(height > 0)) { return; }
    const h = Math.min(16000, Math.max(frameSize(f.cell.dev, f.cell.shot).h, Math.ceil(height)));
    if (Math.abs(h - f.size.h) < 2) { return; }
    f.size.h = h;
    sizeFrames();
    renderPins();
  }
  /* a zoom in เลื่อนดู: 'fit' or a percent. What was at the top of the view stays there: the screen being read keeps
     the same point of its page at the top (zoom.js anchorScroll). It goes in the URL and this viewer's localStorage */
  function setScale(v) {
    const next = v === 'fit' ? 'fit' : parseScale(v) || 'fit';
    const list = $('#scroll');
    const at = list && readingAt(list);
    ui.scale = next;
    setLocal(SCALE_KEY, next);
    writeUrl();
    layoutScroll();
    if (at) { list.scrollTop = anchorScroll({ top: at.top, box: at.box, box2: boxTop(list, at.f), s1: at.s, s2: at.f.s || 1 }); }
    renderPins();
    placeThread();
  }
  /* the screen whose option is under the top of the column: its top and scale as they are now */
  const boxTop = (list, f) => { const b = $('.k-sbox', f.fig).getBoundingClientRect(); return b.top - list.getBoundingClientRect().top + list.scrollTop; };
  function readingAt(list) {
    const top = list.scrollTop;
    const shown = frames.filter(f => f.fig.isConnected);
    if (!shown.length) { return null; }
    const tops = shown.map(f => ({ f, box: boxTop(list, f), h: $('.k-sbox', f.fig).getBoundingClientRect().height }));
    const f = tops.find(x => x.box + x.h > top) || tops.at(-1);
    return { top, box: f.box, f: f.f, s: f.f.s || 1 };
  }
  /* the current zoom, in percent: the main screens' (a phone-only one beside them stays at 1 when fitted) */
  function scrollPct() {
    const main = frames.filter(f => f.grow);
    const list = main.length ? main : frames;
    return (list.length ? Math.max(...list.map(f => f.s || 1)) : 1) * 100;
  }
  const zoomStep = dir => setScale(String(stepZoom(scrollPct(), dir)));
  /* เลื่อนดู's zoom keys, from the board or a frame: - and = (or +) step, Shift 1 fits the width, Shift 0 is 100% */
  function zoomKey(code, shift) {
    if (shift && code === 'Digit1') { setScale('fit'); return true; }
    if (shift && code === 'Digit0') { setScale('100'); return true; }
    if (code === 'Minus' || code === 'NumpadSubtract') { zoomStep(-1); return true; }
    if (code === 'Equal' || code === 'NumpadAdd') { zoomStep(1); return true; }
    return false;
  }
  /* the % button's menu: พอดีความกว้าง and the steps */
  function openZoomMenu(anchor) {
    closeCtx();
    const el = document.createElement('div');
    el.className = 'k-ctx k-zmenu';
    const cur = ui.scale;
    const row = (v, label, kb = '') => `<button data-zoom="${v}" class="${cur === v ? 'on' : ''}"><span class="ck">${cur === v ? '✓' : ''}</span>${esc(label)}<span class="kb">${esc(kb)}</span></button>`;
    el.innerHTML = row('fit', t('fit_w'), '⇧1') + '<hr>' + ZOOM_STEPS.map(p => row(String(p), `${p}%`, p === 100 ? '⇧0' : '')).join('');
    document.body.appendChild(el);
    const b = anchor.getBoundingClientRect();
    el.style.left = Math.max(8, Math.min(b.left, innerWidth - el.offsetWidth - 8)) + 'px';
    el.style.top = b.bottom + 6 + 'px';
    ctx = el;
    el.addEventListener('click', e => {
      const x = e.target.closest('button[data-zoom]');
      if (!x) { return; }
      closeCtx();
      setScale(x.dataset.zoom);
    });
  }
  /* on a phone, 1:1 picks the option on show from the canvas too, as the option heads do side by side */
  const qpick = (st, o) => { const on = myKeys(st.key).includes(o.key); return `<button class="k-qpick ${on ? 'on' : ''}" data-pick="${esc(o.key)}">${on ? t('picked') : t('pick')}</button>`; };
  const vpHtml = (st, g, c, many) => `<div class="vp ${c.shot.crop ? 'crop' : c.dev}"><div class="scr" role="group" aria-label="${esc(frameLabel(ui.step, st, g.opt, c, many))}" data-step="${ui.step}" data-option="${esc(g.opt.key)}" data-device="${esc(c.dev)}" data-shot="${Math.max(0, g.opt.shots.indexOf(c.shot)) + 1}"><div class="k-flayer"><div class="k-flin"></div></div><div class="pinlayer"></div></div>${ui.mode === 'real' ? `<div class="handle" data-tip="${esc(t('drag_width'))}"></div>` : ''}</div>`;
  function groupHtml(st, g, gi) {
    const picked = st.pickable && myKeys(st.key).includes(g.opt.key);
    const head = st.pickable && (ui.mode === 'options' || g.head)
      ? `<div class="grp-h"><span class="key">${esc(g.opt.key)}</span><span class="lbl">${esc(g.opt.label)}</span>
         <span class="k-headwho">${pickers(st.key, g.opt.key, '')}</span>
         ${CAN_PICK() ? `<button class="pick" data-pick="${esc(g.opt.key)}">${picked ? t('picked') : t('pick')}</button>` : ''}</div>${g.opt.trade ? `<div class="grp-t">${esc(g.opt.trade)}</div>` : ''}`
      : (g.shotCap ? `<div class="grp-h"><span class="lbl">${esc(g.shotCap)}</span></div>` : '');
    /* a screen number in the label only when this option shows more than one screen */
    const many = ui.mode === 'sizes' ? g.opt.shots.length > 1 : new Set(g.cells.map(c => c.shot)).size > 1;
    const cells = g.cells.map((c, ci) => `<figure class="k-fr" data-g="${gi}" data-c="${ci}" data-lk="${esc(frameKey(ui.mode, g.opt.key, c.dev, Math.max(0, g.opt.shots.indexOf(c.shot))))}">
        <figcaption><span class="cap">${esc(ui.mode === 'sizes' ? '' : c.shot.cap)}</span><span class="dim tnum"></span></figcaption>
        ${vpHtml(st, g, c, many)}
      </figure>`).join('');
    return `<section class="grp ${picked ? 'picked' : ''}" data-key="${esc(g.opt.key)}" data-lk="${esc(groupKey(ui.mode, g.opt.key, gi))}">${head}<div class="shots">${cells}<div class="k-ilayer" data-opt="${esc(g.opt.key)}"></div></div></section>`;
  }
  /* a pick only changes marks; the canvas, its frames and the view stay as they are */
  function refreshPicks() {
    /* the show is in front, and the canvas behind still holds the step it was opened on */
    if (show) { paintShow(); return; }
    const st = step(), keys = myKeys(st.key);
    $$('.grp[data-key]').forEach(g => {
      const on = keys.includes(g.dataset.key);
      g.classList.toggle('picked', on);
      const b = $('.pick', g);
      if (b) { b.textContent = on ? t('picked') : t('pick'); }
      const w = $('.k-headwho', g);
      if (w) { w.innerHTML = pickers(st.key, g.dataset.key, ''); }
    });
    $$('#scroll [data-jumpopt]').forEach(b => b.classList.toggle('on', keys.includes(b.dataset.jumpopt)));
    $$('.qhead .k-qpick').forEach(b => { const on = keys.includes(b.dataset.pick); b.classList.toggle('on', on); b.textContent = on ? t('picked') : t('pick'); });
    const ol = $('#form .k-ol');
    if (ol) { ol.innerHTML = formOptions(st); }
    frames.forEach(applyTweaks);
    renderSide();
    panelSoon();
  }

  function sizeFrames() {
    frames.forEach(f => {
      let w = f.size.w, h = f.size.h;
      if (f.crop) {
        w = f.crop.w || Math.min(f.size.w, 480);
        h = f.crop.h || 240;
        f.ifr.style.left = -f.crop.x + 'px';
        f.ifr.style.top = -f.crop.y + 'px';
      } else {
        f.ifr.style.width = w + 'px';
        f.ifr.style.height = h + 'px';
      }
      f.scr.style.width = w + 'px';
      f.scr.style.height = h + 'px';
      const bezel = f.crop ? 2 : (f.cell.dev === 'phone' || f.cell.dev === 'tablet') ? 24 : 2;
      f.fig.style.width = (w + bezel) + 'px';
      $('.dim', f.fig).textContent = DECK ? `${DEV.slide.w}×${DEV.slide.h}` : f.crop ? t('page_width', { w: f.size.w }) : `${devName(f.cell.dev)} ${f.size.w}${f.cell.only ? ` · ${t('phone_only')}` : ''}`;
    });
    layoutScroll();
  }
  /* fits what is on show again: เลื่อนดู's column, or the canvas */
  const reflow = () => ($('#scroll') ? layoutScroll() : ui.zoom === 'fit' ? fit() : applyView());
  function pageScroll(dir) { const l = $('#scroll'); l?.scrollBy({ top: dir * l.clientHeight * 0.85, behavior: 'smooth' }); }
  /* 1–9 picks that option, as a click on its เลือก */
  function pickNth(n) {
    const st = step(), o = st?.options[n - 1];
    if (!o || !st.pickable || !CAN_PICK() || OLD() || show) { return; }
    togglePick(o.key);
  }
  let repaintTimer;
  function applyView() {
    if ($('#scroll')) { layoutScroll(); return; }
    const form = $('#form');
    if (form) {
      view.z = clamp(view.z, FORM_Z.min, FORM_Z.max);
      form.style.setProperty('--fz', view.z);
      $('#zpct').textContent = Math.round(view.z * 100) + '%';
      $('#fitb').setAttribute('aria-pressed', ui.zoom === 'fit');
      return;
    }
    const board = $('#board');
    if (!board) { return; }
    board.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.z})`;
    $('#canvas').style.setProperty('--z', view.z);
    $('#zpct').textContent = Math.round(view.z * 100) + '%';
    $('#fitb').setAttribute('aria-pressed', ui.zoom === 'fit');
    $('#arr').setAttribute('aria-pressed', board.classList.contains('col'));
    renderMini();
    clearTimeout(repaintTimer);
    repaintTimer = setTimeout(repaintFrames, 150);
  }
  /* Chrome skips painting a frame's fixed layers when it loaded off screen; a 1px nudge brings them back */
  function repaintFrames() {
    const cv = $('#canvas').getBoundingClientRect();
    frames.forEach(f => {
      const r = f.scr.getBoundingClientRect();
      if (r.right < cv.left || r.left > cv.right || r.bottom < cv.top || r.top > cv.bottom) { return; }
      const w = f.ifr.style.width;
      f.ifr.style.width = f.ifr.offsetWidth + 1 + 'px';
      requestAnimationFrame(() => requestAnimationFrame(() => { f.ifr.style.width = w; }));
    });
  }
  /* ---------- จัดเรียง: frames dragged into place (layout.js) ---------- */
  /* a phone pans with one finger, so nothing there drags frames */
  const canArrange = () => !phone && ui.tool === 'arrange' && ui.mode !== 'real' && !!$('#grps');
  const stepLayout = () => LAYOUT[step().key] || {};
  function applyLayout() {
    const lay = stepLayout();
    $$('#grps [data-lk]').forEach(el => {
      const s = lay[el.dataset.lk];
      el.style.translate = s ? `${s.x}px ${s.y}px` : '';
      el.classList.toggle('moved', !!s);
    });
    /* จัดเรียงใหม่ shows whenever something was moved, whatever the tool, so a move by accident can be undone */
    $('#rearr').hidden = phone || ui.mode === 'real' || !movedIn(lay, ui.mode);
  }
  /* the box around the board and every frame dragged out of it, in board pixels */
  function boardExtent() {
    const board = $('#board'), b = board.getBoundingClientRect(), s = b.width / board.offsetWidth || 1;
    const rects = $$('#grps [data-lk].moved').map(el => { const r = el.getBoundingClientRect(); return { x: (r.left - b.left) / s, y: (r.top - b.top) / s, w: r.width / s, h: r.height / s }; });
    return extentOf(board.offsetWidth, board.offsetHeight, rects);
  }
  /* one step's moves, sent in order (a drag then จัดเรียงใหม่ lands as made), undone with ⌘Z */
  let layoutQ = Promise.resolve();
  function putLayout(key, next, record = true) {
    const before = LAYOUT[key] || {};
    if (JSON.stringify(before) === JSON.stringify(next)) { applyLayout(); return; }
    if (Object.keys(next).length) { LAYOUT[key] = next; } else { delete LAYOUT[key]; }
    if (record) { items.record(() => putLayout(key, before, false), () => putLayout(key, next, false)); }
    if (step().key === key && !show) { applyLayout(); renderMini(); }
    const round = R.number;
    layoutQ = layoutQ.then(() => api.layout?.(B.slug, round, key, next)).catch(() => toast(t('save_failed')));
  }
  function dragShift(el, e) {
    const cv = $('#canvas'), key = el.dataset.lk, stKey = step().key, from = stepLayout()[key] || { x: 0, y: 0 };
    const sx = e.clientX, sy = e.clientY;
    let x = from.x, y = from.y, moved = false;
    cv.classList.add('dragging');
    el.classList.add('lifting');
    const move = ev => {
      moved ||= Math.abs(ev.clientX - sx) + Math.abs(ev.clientY - sy) > 3;
      if (!moved) { return; }
      const grid = ev.altKey ? 4 : 8;
      x = snapShift(from.x + (ev.clientX - sx) / view.z, grid);
      y = snapShift(from.y + (ev.clientY - sy) / view.z, grid);
      el.style.translate = `${x}px ${y}px`;
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      cv.classList.remove('dragging');
      el.classList.remove('lifting');
      if (!moved || step().key !== stKey) { applyLayout(); return; }
      /* the view stays put under a frame just placed, as after a pan */
      userMoved = true;
      putLayout(stKey, withShift(LAYOUT[stKey], key, x, y));
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }
  function fit() {
    if ($('#scroll')) { layoutScroll(); return; }
    if ($('#form')) { fitForm(); return; }
    const cv = $('#canvas'), board = $('#board');
    if (!board) { return; }
    const pad = phone ? 12 : 32, cw = cv.clientWidth - pad * 2, ch = cv.clientHeight - pad * 2 - 60;
    const measure = col => {
      board.classList.toggle('col', col);
      let z = view.z || 1;
      for (let i = 0; i < 3; i++) { cv.style.setProperty('--z', z); z = Math.min(1, cw / board.offsetWidth, col ? Infinity : ch / board.offsetHeight); }
      return z;
    };
    let col = false;
    if (ui.mode !== 'real' && $('#grps').children.length > 1) {
      if (ui.arr === 'col' || phone) { col = true; } else if (ui.arr === 'auto') { const zr = measure(false), zc = measure(true); col = zr < 0.6 && zc > zr * 1.3; }
    }
    /* a whole page (a flow without steps) reads like a document: fit its width, start at the top */
    const whole = frames.length > 0 && frames.every(f => f.cell.shot.whole);
    /* 1:1 on a phone fits the screen's width: a desktop frame at 100% would be a corner of it */
    view.z = ui.mode === 'real' ? (phone ? Math.min(1, cw / board.offsetWidth) : 1) : whole ? Math.min(1, cw / board.offsetWidth) : measure(col);
    board.classList.toggle('col', col);
    cv.style.setProperty('--z', view.z);
    /* frames dragged out of the board's own box still fit */
    applyView();
    const ext = boardExtent();
    if (ui.mode !== 'real' && (ext.x0 < 0 || ext.y0 < 0 || ext.w > board.offsetWidth || ext.h > board.offsetHeight)) {
      view.z = Math.min(view.z, cw / ext.w, col || whole ? Infinity : ch / ext.h);
      cv.style.setProperty('--z', view.z);
    }
    view.x = Math.max(pad, (cv.clientWidth - ext.w * view.z) / 2) - ext.x0 * view.z;
    view.y = pad - ext.y0 * view.z;
    applyView();
  }
  function zoomAt(cx, cy, factor) {
    const r = $('#canvas').getBoundingClientRect();
    const px = cx - r.left, py = cy - r.top, z2 = $('#form') ? clamp(view.z * factor, FORM_Z.min, FORM_Z.max) : clamp(view.z * factor, 0.05, 4);
    view.x = px - (px - view.x) * z2 / view.z;
    view.y = py - (py - view.y) * z2 / view.z;
    view.z = z2;
    ui.zoom = String(Math.round(z2 * 100));
    userMoved = true;
    applyView();
    writeUrl();
  }
  function zoomCenter(factor) { const r = $('#canvas').getBoundingClientRect(); zoomAt(r.left + r.width / 2, r.top + r.height / 2, factor); }
  function pan(dx, dy) { view.x += dx; view.y += dy; userMoved = true; applyView(); }
  /* frames that started on the same hash move together, as in the workbench */
  const hashOf = f => (f.cell.shot.raw || '').split('#')[1] || '';
  const peers = f => frames.filter(p => p !== f && !p.crop && hashOf(p) === hashOf(f));

  /* ---------- pins and boxes: comments with a place on a frame ---------- */
  const zOf = f => f.s || view.z;
  function framePoint(f, ev) {
    return toPage(ev.clientX, ev.clientY, f.scr.getBoundingClientRect(), zOf(f));
  }
  const docPoint = (f, x, y) => (f.crop ? { x: x + f.crop.x, y: y + f.crop.y } : { x, y });
  const pinMatches = (c, f) => c.pin && c.step === step().key && (c.pin.option || '') === (f.opt.key || '') && c.pin.device === f.cell.dev && c.pin.src === frameSrc(f);
  /* my own pin has an × on hover that deletes it without opening it (owner, 2026-12-14) */
  const pinX = c => (CAN_WRITE() && (c.mine ?? isMe(c.user)) && typeof c.id === 'number'
    ? `<button class="pinx" data-pinx="${c.id}" title="${esc(t('pin_remove'))}" aria-label="${esc(t('pin_remove'))}">×</button>` : '');
  function renderPins() {
    frames.forEach(f => {
      const sy = f.crop ? 0 : f.scrollY;
      $('.pinlayer', f.fig).innerHTML = pinned(step().key).filter(c => pinMatches(c, f)).map(c => c.pin.box
        ? `<span class="boxmark" data-pin="${c.id}" style="left:${+c.pin.x}px;top:${+c.pin.y - sy}px;width:${+c.pin.box.w}px;height:${+c.pin.box.h}px" title="${esc(c.user.name)}"><b>${pinNo(c)}</b>${pinX(c)}</span>`
        : `<span class="pinmark" data-pin="${c.id}" style="left:${+c.pin.x}px;top:${+c.pin.y - sy}px" title="${esc(c.user.name)}">${pinNo(c)}${pinX(c)}</span>`).join('');
    });
    const want = pendingPin && $(`#canvas [data-pin="${pendingPin}"]`);
    if (want) { pendingPin = null; revealPin(want); }
  }
  /* a comment clicked in the panel shows its pin: scrolled to (เลื่อนดู) or centred (canvas), its thread open beside
     it. A pin on a size or option not on show brings that one up first */
  let pendingPin = null;
  function goPin(id) {
    const c = COMMENTS.find(x => x.id === id);
    if (!c?.pin || c.step !== step().key) { return; }
    const mark = $(`#canvas [data-pin="${id}"]`);
    if (mark) { revealPin(mark); return; }
    const shown = frames.some(f => (f.opt.key || '') === (c.pin.option || '') && f.cell.dev === c.pin.device);
    const dev = c.pin.device;
    if (shown || !DEV[dev] || dev === 'slide') { return; }
    pendingPin = id;
    if (!ui.dev.includes(dev)) { ui.dev = ui.mode === 'sizes' ? [...ui.dev, dev] : [dev]; }
    if (ui.mode === 'real') { ui.opt = c.pin.option || ''; }
    render();
  }
  function revealPin(mark) {
    const id = +mark.dataset.pin;
    if ($('#scroll')) {
      mark.scrollIntoView({ block: 'center', behavior: 'smooth' });
    } else {
      centerOn(mark);
    }
    mark.classList.add('hl');
    setTimeout(() => mark.classList.remove('hl'), 1400);
    openThread(id, mark);
  }
  /* a pin's thread opens next to it on the canvas (owner's pick C), and stays in the panel too (A) */
  let threadPop = null;
  function closeThread() { if (threadPop) { popKeep.save(threadPop.el, 'pop'); threadPop.el.remove(); } threadPop = null; }
  function openThread(id, anchor) {
    closeThread();
    closePop(true);
    const el = document.createElement('div');
    el.className = 'k-pop k-tpop';
    document.body.appendChild(el);
    threadPop = { el, id, anchor };
    renderThread();
    $('textarea', el)?.focus();
  }
  function renderThread() {
    if (!threadPop) { return; }
    const c = COMMENTS.find(x => x.id === threadPop.id);
    if (!c) { closeThread(); return; }
    popKeep.save(threadPop.el, 'pop');
    threadPop.el.innerHTML = `<div class="k-thread">${commentHtml(c, true, true)}</div>${CAN_WRITE() ? composer(c.id, t('reply_ph')) : ''}`;
    popKeep.restore(threadPop.el, 'pop', what => { if (what.startsWith('edit:')) { openEdit(+what.slice(5), false, threadPop.el); } }).forEach(grow);
    placeThread();
  }
  function placeThread() {
    if (!threadPop) { return; }
    const r = (threadPop.anchor.isConnected ? threadPop.anchor : $(`[data-pin="${threadPop.id}"]`) || threadPop.anchor).getBoundingClientRect();
    const el = threadPop.el;
    el.style.left = Math.max(8, Math.min(innerWidth - el.offsetWidth - 8, r.right + 10)) + 'px';
    el.style.top = Math.max(60, Math.min(innerHeight - el.offsetHeight - 8, r.top - 8)) + 'px';
  }

  let pop = null;
  function closePop(save = false) {
    if (!pop) { return; }
    const p = pop;
    pop = null;
    const note = $('textarea', p.el).value.trim();
    p.el.remove();
    if (!save) { files?.clear('pop'); return null; }
    return (note || files?.has('pop')) ? sendFiles('pop', { step: p.step, body: note, pin: p.pin }) : null;
  }
  async function dropPin(f, ev) {
    if (!CAN_WRITE()) { return; }
    closePop(true);
    const { x, y } = framePoint(f, ev);
    const hit = await bridge.ask(f.ifr.contentWindow, 'hit', docPoint(f, x, y));
    openPop({ option: f.opt.key || null, device: f.cell.dev, src: frameSrc(f), x: Math.round(x), y: Math.round(y + (f.crop ? 0 : f.scrollY)), text: hit?.text || '', box: null }, ev);
  }
  function openPop(pin, ev) {
    const el = document.createElement('div');
    el.className = 'k-pop';
    el.style.left = Math.min(innerWidth - 300, ev.clientX + 12) + 'px';
    el.style.top = Math.min(innerHeight - 180, ev.clientY + 12) + 'px';
    /* no pin: a note on the step, for a paste where no comment box is in view */
    const at = pin ? [pin.option, pin.src === 'crop' ? '' : devName(pin.device), pin.text ? `“${pin.text}”` : ''].filter(Boolean).join(' ') : step().title;
    el.innerHTML = `<div class="at">${esc(at)}</div>${FILES ? files.slot('pop') : ''}<textarea placeholder="${esc(t('pin_ph'))}"></textarea><div class="row"><button class="k-btn" data-x>${t('cancel')}</button><button class="k-btn k-primary" data-ok>${!pin || pin.box ? t('box_ok') : t('pin_ok')}</button></div>`;
    document.body.appendChild(el);
    pop = { el, pin, step: step().key };
    $('textarea', el).focus();
    $('[data-x]', el).onclick = () => closePop(false);
    $('[data-ok]', el).onclick = () => closePop(true);
    $('textarea', el).addEventListener('keydown', e => {
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { closePop(true); }
      if (e.key === 'Escape') { closePop(false); }
    });
  }

  /* ---------- แก้คำ: the agent makes the text editable; an edit is a comment with edit {from, to} ---------- */
  let editing = null;
  async function startEdit(f, ev) {
    if (!CAN_WRITE()) { return; }
    endEdit(true);
    const { x, y } = framePoint(f, ev);
    f.ifr.focus();
    const r = await bridge.ask(f.ifr.contentWindow, 'edit-begin', docPoint(f, x, y));
    if (!r?.from) { return; }
    editing = { f };
    $('#canvas').classList.add('editing');
  }
  function endEdit(keep) {
    if (!editing) { return; }
    bridge.ask(editing.f.ifr.contentWindow, 'edit-end', { keep });
  }
  async function editEnded(f, d) {
    editing = null;
    $('#canvas').classList.remove('editing');
    window.focus();
    if (!d.keep || !CAN_WRITE()) { return; }
    const pin = { option: f.opt.key || null, device: f.cell.dev, src: frameSrc(f), x: 0, y: 0, text: '', box: null };
    const mine = edits(step().key).filter(c => isMe(c.user) && c.edit.from === d.from && c.pin?.src === pin.src && (c.pin?.option || '') === (pin.option || '') && c.pin?.device === pin.device);
    for (const c of mine) { await removeComment(c.id, false); }
    if (typeof d.to === 'string' && d.to !== d.from) { await postComment({ step: step().key, body: '', pin, edit: { from: d.from, to: d.to } }); }
    frames.forEach(applyEdits);
  }

  /* ---------- จัดวาง: restyle or nudge one element of a frame; kept as comments with a style (styles.js) ---------- */
  let styling = null, hovered = null, stylePending = 0, styleQ = Promise.resolve(), styleTemp = 0;
  const NUM_STEP = { 'font-size': 1, width: 8 };
  const SAFE_VAR = /^--[A-Za-z0-9_-]{1,64}$/, SAFE_COLOUR = /^[#A-Za-z0-9 (),.%/-]{1,64}$/;
  const anchorOf = (f, sel) => ({ option: f.opt.key || null, device: f.cell.dev, src: frameSrc(f), sel });
  const styleKind = st => (st?.move ? 'move' : 'props');
  const sameAnchor = (c, a, kind) => styleOf(c) && (c.pin?.option || null) === a.option && c.pin?.device === a.device && c.pin?.src === a.src && c.style.sel === a.sel && styleKind(c.style) === kind;
  const myStyle = (a, kind) => COMMENTS.find(c => sameAnchor(c, a, kind))?.style || null;
  /* what the agent says about an element, taken as data: only known properties, short text, colours that can't
     carry anything but a colour into the swatch's style attribute */
  function fromAgent(f, r) {
    const text = v => (typeof v === 'string' ? v.slice(0, 120) : null);
    const values = Object.fromEntries(Object.keys(STYLE_PROPS).map(p => [p, text(r.values?.[p])]));
    const vars = (Array.isArray(r.vars) ? r.vars : []).filter(v => SAFE_VAR.test(v?.name) && typeof v.value === 'string' && SAFE_COLOUR.test(v.value) && !/url\s*\(/i.test(v.value)).slice(0, 32);
    const move = { dx: Math.round(+r.move?.dx || 0), dy: Math.round(+r.move?.dy || 0) };
    return { f, sel: String(r.sel).slice(0, 500), text: text(r.text) || '', tag: String(r.tag || '').slice(0, 20), values, vars, flex: !!r.flex, move };
  }
  function unselectStyle() {
    if (styling) { bridge.tell(styling.f.ifr.contentWindow, 'style-mark', {}); }
    if (hovered) { bridge.tell(hovered.ifr.contentWindow, 'style-hover', {}); }
    styling = hovered = null;
  }
  function selectStyle(s) {
    styling = s;
    if (!ui.panel) { ui.panel = true; $('#app').classList.remove('nopanel'); writeUrl(); }
    renderStyler();
  }
  /* a press on a frame selects what is under it; a drag moves it by whole steps of the grid (4px, 8px with Shift),
     as a translate, so nothing around it reflows */
  async function styleDown(f, e) {
    if (!CAN_WRITE()) { return; }
    const p = framePoint(f, e), sx = e.clientX, sy = e.clientY;
    const keep = styling?.f === f ? { sel: styling.sel, text: styling.text } : null;
    if (styling && styling.f !== f) { bridge.tell(styling.f.ifr.contentWindow, 'style-mark', {}); }
    let picked = null, dragging = false, to = null;
    const layer = $('.pinlayer', f.fig);
    const move = ev => {
      if (!picked || (!dragging && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 4)) { return; }
      dragging = true;
      layer.classList.add('moving');
      const g = ev.shiftKey ? 8 : 4, snap = n => Math.round(n / g) * g;
      to = { dx: snap(picked.move.dx + (ev.clientX - sx) / view.z), dy: snap(picked.move.dy + (ev.clientY - sy) / view.z) };
      applyStyles(f, { sel: picked.sel, text: picked.text, move: to });
    };
    const up = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      layer.classList.remove('moving');
      if (dragging && picked && to) { setMove(to.dx, to.dy); }
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    const r = await bridge.ask(f.ifr.contentWindow, 'style-pick', { ...docPoint(f, p.x, p.y), keep });
    if (!r?.sel) { styling = null; renderStyler(); return; }
    picked = fromAgent(f, r);
    selectStyle(picked);
  }
  async function styleUp() {
    if (!styling) { return; }
    const r = await bridge.ask(styling.f.ifr.contentWindow, 'style-pick', { sel: styling.sel, text: styling.text, up: true });
    if (r?.sel) { selectStyle(fromAgent(styling.f, r)); }
  }
  let hoverRaf = 0;
  function styleHover(f, e) {
    cancelAnimationFrame(hoverRaf);
    hoverRaf = requestAnimationFrame(() => {
      if (hovered && hovered !== f) { bridge.tell(hovered.ifr.contentWindow, 'style-hover', {}); }
      hovered = f;
      if (f) { const p = framePoint(f, e); bridge.tell(f.ifr.contentWindow, 'style-hover', docPoint(f, p.x, p.y)); }
    });
  }

  /* one property of the selected element: kept with the value it had before anyone changed it, gone when it is back */
  function setStyle(prop, value) {
    if (!styling || !CAN_WRITE() || (value !== null && styleValue(prop, value) === null)) { return; }
    const a = anchorOf(styling.f, styling.sel), props = structuredClone(myStyle(a, 'props')?.props || {});
    const from = props[prop]?.from ?? styling.values[prop] ?? '';
    if (value === null || value === from) { delete props[prop]; } else { props[prop] = { from, to: value }; }
    styling.values[prop] = value === null ? from : value;
    writeStyle(a, 'props', Object.keys(props).length ? { sel: a.sel, text: styling.text, props } : null);
  }
  function setMove(dx, dy) {
    if (!styling || !CAN_WRITE()) { return; }
    const a = anchorOf(styling.f, styling.sel);
    styling.move = { dx, dy };
    writeStyle(a, 'move', dx || dy ? { sel: a.sel, text: styling.text, move: { dx, dy } } : null);
  }
  function bump(prop, d) {
    const n = parseFloat(styling?.values[prop]) || 0, min = prop.startsWith('margin') ? -9999 : prop === 'width' ? 1 : 0;
    setStyle(prop, `${Math.max(min, Math.round((n + d) * 100) / 100)}px`);
  }
  /*
   * A record replaces the one before it (like แก้คำ): the frames and the panel change now, the server catches up in
   * order. Each write is one step on the undo stack, whose undo writes the record as it was.
   */
  function writeStyle(a, kind, style, record = true) {
    const old = COMMENTS.filter(c => sameAnchor(c, a, kind)), before = old[0] ? structuredClone(old[0].style) : null;
    if (JSON.stringify(before) === JSON.stringify(style)) { return Promise.resolve(); }
    const key = step().key, pin = { option: a.option, device: a.device, src: a.src, x: 0, y: 0, text: '', box: null };
    if (!record && styling && JSON.stringify(anchorOf(styling.f, styling.sel)) === JSON.stringify(a)) { syncStyling(a, kind, style); }
    const temp = style ? { id: `s${++styleTemp}`, step: key, user: { id: ME.id, name: ME.name, avatar: ME.avatar ?? null }, mine: true, body: '', pin, edit: null, style,
      parent_id: null, item_id: null, created_at: new Date().toISOString(), replies: [] } : null;
    COMMENTS = [...COMMENTS.filter(c => !old.includes(c)), ...(temp ? [temp] : [])];
    if (record) { items.record(() => writeStyle(a, kind, before, false), () => writeStyle(a, kind, style, false)); }
    frames.forEach(f => applyStyles(f));
    renderSide();
    panelSoon();
    stylePending++;
    styleQ = styleQ.then(async () => {
      try {
        for (const c of old) {
          const id = c.real ?? c.id;
          if (typeof id === 'number') { try { await api.deleteComment(id); } catch { /* already gone */ } }
        }
        if (!temp) { return; }
        const res = await api.comment(B.slug, R.number, { step: key, body: '', pin, style });
        const c = res?.comment ?? res;
        if (!c?.id) { throw new Error('no comment'); }
        temp.real = c.id;
        COMMENTS = COMMENTS.map(x => (x === temp ? { replies: [], ...c, mine: true } : x));
      } catch { toast(t('save_failed')); } finally { stylePending--; }
    });
    return styleQ;
  }
  /* an undo or a redo of the selected element: the panel shows the values it put back */
  function syncStyling(a, kind, style) {
    if (kind === 'move') { styling.move = style?.move || { dx: 0, dy: 0 }; return; }
    const before = myStyle(a, 'props')?.props || {};
    Object.entries(before).forEach(([p, v]) => { styling.values[p] = v.from; });
    Object.entries(style?.props || {}).forEach(([p, v]) => { styling.values[p] = v.to; });
  }
  function resetStyle() {
    if (!styling) { return; }
    const a = anchorOf(styling.f, styling.sel), props = myStyle(a, 'props')?.props || {};
    Object.entries(props).forEach(([p, v]) => { styling.values[p] = v.from; });
    writeStyle(a, 'props', null);
    setMove(0, 0);
  }

  function stylerHtml() {
    if (ui.tool !== 'style' || !CAN_WRITE() || step()?.form) { return ''; }
    if (!styling) { return `<section class="k-tweaks k-styler" data-styler><div class="k-twh">${esc(t('tool_style'))}</div><div class="k-twnote">${esc(t('style_hint'))}</div></section>`; }
    const s = styling, a = anchorOf(s.f, s.sel), own = myStyle(a, 'props')?.props || {};
    const label = p => t(`st_${p.replace(/-/g, '_')}`);
    const reset = (attr, on) => `<button class="k-twreset" ${attr} ${on ? '' : 'disabled'} data-tip="${esc(t('tweak_reset'))}" data-tip-end aria-label="${esc(t('tweak_reset'))}">${svg('undo')}</button>`;
    const row = (p, control, shown = s.values[p]) => `<div class="k-tw" data-st="${p}"><div class="k-twl"><span class="lb">${esc(label(p))}</span><span class="v tnum">${esc(shown ?? '')}</span>${reset(`data-streset="${p}"`, p in own)}</div>${control}</div>`;
    const num = p => { const d = NUM_STEP[p] || 4; return `<div class="k-stnum"><button data-stbump="${p}" data-d="${-d}" aria-label="−${d}">−</button><input type="number" data-stnum="${p}" value="${esc(String(parseFloat(s.values[p]) || 0))}" step="${d}" aria-label="${esc(label(p))}"><span>px</span><button data-stbump="${p}" data-d="${d}" aria-label="+${d}">+</button></div>`; };
    const seg = (p, list) => `<div class="k-seg" role="group">${list.map(([v, l]) => `<button data-stset="${p}" data-v="${esc(v)}" aria-pressed="${s.values[p] === v}">${esc(l)}</button>`).join('')}</div>`;
    const swatches = p => `<div class="k-sws" role="group">${s.vars.map(v => `<button class="k-sw" data-stset="${p}" data-v="var(${esc(v.name)})" style="--c:${esc(v.value)}" aria-pressed="${s.values[p] === `var(${v.name})`}" aria-label="${esc(v.name)}" data-tip="${esc(v.name)}"></button>`).join('')}</div>`;
    const colours = s.vars.length ? row('color', swatches('color')) + row('background-color', swatches('background-color'))
      : `<div class="k-twnote">${esc(t('style_no_vars'))}</div>`;
    const moved = s.move.dx || s.move.dy;
    return `<section class="k-tweaks k-styler" data-styler>
      <div class="k-sth"><span class="k-twh">${esc(t('tool_style'))}</span><code class="k-stag">${esc(s.tag)}</code><span class="t">${esc(s.text ? `“${s.text}”` : '')}</span>
        <button class="k-twreset" data-stup data-tip="${esc(t('style_up'))}" data-tip-end aria-label="${esc(t('style_up'))}">${svg('up', '<path d="M12 19V5M6 11l6-6 6 6"/>')}</button>
        <button class="k-twreset" data-stclose data-tip="${esc(t('style_close'))}" data-tip-end aria-label="${esc(t('style_close'))}">${svg('x', '<path d="M6 6l12 12M18 6L6 18"/>')}</button></div>
      ${row('font-size', num('font-size'))}
      ${row('font-weight', seg('font-weight', ['300', '400', '500', '600', '700'].map(v => [v, v])))}
      ${colours}
      ${row('margin-top', num('margin-top'))}${row('margin-bottom', num('margin-bottom'))}
      ${row('padding-block', num('padding-block'))}${row('padding-inline', num('padding-inline'))}
      ${s.flex ? row('gap', num('gap')) : ''}
      ${s.values.width !== null ? row('width', num('width')) : ''}
      ${row('text-align', seg('text-align', [['left', t('align_left')], ['center', t('align_center')], ['right', t('align_right')]]))}
      <div class="k-tw"><div class="k-twl"><span class="lb">${esc(t('st_move'))}</span><span class="v tnum">${esc(moved ? styleWords({ sel: 'x', move: s.move }, t('style_moved')) : t('style_drag'))}</span>${reset('data-stmove', moved)}</div></div>
    </section>`;
  }
  function renderStyler() {
    const panel = $('#panel'), el = $('#panel [data-styler]'), html = stylerHtml();
    if (!panel) { return; }
    if (el && !html) { el.remove(); return; }
    if (el) { el.outerHTML = html; return; }
    if (html) { panel.insertAdjacentHTML('afterbegin', html); }
  }

  /* ---------- writes ---------- */
  /* tweaks left out stay as they are; {} clears them */
  async function setPicks(keys, seen = false, st = step(), tweaks = undefined) {
    if (!CAN_PICK()) { return; }
    const want = new Set(keys);
    const options = st.options.map(o => o.key).filter(k => want.has(k));
    const kept = tweaks === undefined ? myPick(st.key)?.tweaks : tweaks;
    const has = !!kept && Object.keys(kept).length > 0;
    /* optimistic: the mark moves now, the server's answer replaces it */
    const mine = { step: st.key, user: { id: ME.id, name: ME.name, avatar: ME.avatar ?? null }, options, seen: options.length ? false : seen, ...(has ? { tweaks: kept } : {}), updated_at: new Date().toISOString() };
    const before = PICKS;
    PICKS = [...PICKS.filter(p => !(p.step === st.key && isMe(p.user))), ...(options.length || mine.seen || has ? [mine] : [])];
    refreshPicks();
    try {
      const r = await api.pick(B.slug, R.number, st.key, { options, seen: mine.seen, ...(tweaks === undefined ? {} : { tweaks }) });
      /* {picks} is every pick on the step (2-board-payload.md); a lone {pick} is only mine */
      PICKS = Array.isArray(r?.picks) ? [...PICKS.filter(p => p.step !== st.key), ...r.picks]
        : [...PICKS.filter(p => !(p.step === st.key && isMe(p.user))), ...(r?.pick ? [r.pick] : [])];
      refreshPicks();
    } catch { PICKS = before; refreshPicks(); toast(t('save_failed')); }
  }
  function togglePick(key) { const cur = myKeys(step().key); setPicks(cur.includes(key) ? cur.filter(k => k !== key) : [...cur, key]); }

  /* ---------- ปรับ: a lever's value for every option of the step, or (the scope) for one option ---------- */
  let tweakScope = '';
  const scopeOf = st => (optionKeys(st).includes(tweakScope) ? tweakScope : '');
  function nextTweaks(st, key, value) {
    const scope = scopeOf(st) || ALL, cur = myTweaks(st.key);
    const map = { ...(cur[scope] || {}) };
    if (value === undefined) { delete map[key]; } else { map[key] = value; }
    return cleanTweaks(st.tweaks, { ...cur, [scope]: map }, optionKeys(st));
  }
  /* a slider or a colour picker being dragged: the frames follow, nothing is saved until it lets go */
  function liveTweak(key, raw) {
    const st = step(), d = st.tweaks.find(x => x.key === key), value = tweakValue(d, raw);
    if (!CAN_PICK() || value === undefined) { return; }
    const tweaks = nextTweaks(st, key, value), mine = myPick(st.key);
    const me = { step: st.key, user: { id: ME.id, name: ME.name, avatar: ME.avatar ?? null }, options: mine?.options || [], seen: !!mine?.seen, updated_at: mine?.updated_at || '' };
    PICKS = [...PICKS.filter(p => !(p.step === st.key && isMe(p.user))), { ...me, tweaks }];
    frames.forEach(applyTweaks);
    const out = $(`#panel [data-tw="${CSS.escape(key)}"] [data-twout]`);
    if (out) { out.textContent = tweakText(d, value, { on: t('tweak_on'), off: t('tweak_off') }); }
  }
  function saveTweak(key, raw, reset = false) {
    const st = step(), d = st.tweaks.find(x => x.key === key);
    const value = reset ? undefined : tweakValue(d, raw);
    if (!d || (!reset && value === undefined)) { return; }
    setPicks(myKeys(st.key), mySeen(st.key), st, nextTweaks(st, key, value));
  }
  function renderTweaks() { const el = $('#panel [data-tweaks]'); if (el) { el.outerHTML = tweaksHtml(step()); } }

  async function postComment(body) {
    try {
      const res = await api.comment(B.slug, R.number, body);
      const c = res?.comment ?? res;
      if (body.parent_id && !body.item_id) {
        const top = COMMENTS.find(x => x.id === body.parent_id);
        if (top) { top.replies = [...(top.replies || []), c]; }
      } else {
        COMMENTS = [...COMMENTS, { replies: [], ...c }];
      }
      renderSide(); renderPanel(); renderPins();
      return c;
    } catch { toast(t('save_failed')); return null; }
  }
  async function removeComment(id, refresh = true) {
    try { await api.deleteComment(id); } catch { toast(t('save_failed')); return; }
    COMMENTS = COMMENTS.filter(c => c.id !== id).map(c => ({ ...c, replies: (c.replies || []).filter(r => r.id !== id) }));
    if (refresh) { renderSide(); renderPanel(); renderPins(); frames.forEach(applyEdits); frames.forEach(f => applyStyles(f)); }
  }
  /* a box with files: they finish uploading, then the comment goes with them; a comment that can't be saved keeps them */
  async function sendFiles(key, body, post = postComment) {
    if (!FILES) { return post(body); }
    const held = files.take(key), list = await held.saved;
    if (!list.length && !String(body.body || '').trim()) { return null; }
    const c = await post(list.length ? { ...body, files: list } : body);
    if (c) { held.done(); } else { held.back(); }
    return c;
  }
  async function patchComment(id, text, more = []) {
    try {
      const res = await api.editComment(id, text, ...(more.length ? [more] : []));
      const c = res?.comment ?? res;
      COMMENTS = COMMENTS.map(x => (x.id === id ? { ...x, ...c, replies: x.replies } : { ...x, replies: (x.replies || []).map(r => (r.id === id ? { ...r, ...c } : r)) }));
      renderPanel();
      return c;
    } catch { toast(t('save_failed')); return null; }
  }

  /* ---------- pictures and files on a comment (files.js) ---------- */
  /* the comment box a paste or a drop belongs to: the one it happened in, else the one open, else the panel's; with no
     panel in view (the pane, a phone, a hidden panel) a note on the step opens */
  function boxFor(target) {
    const near = target?.closest?.('.k-compose, .k-pop, .k-shownote');
    if (near && $('[data-files]', near)) { return near; }
    if (show) { openShowNote(); return $('.k-shownote', show.el); }
    if (pop) { return pop.el; }
    if (threadPop && $('[data-compose]', threadPop.el)) { return $('[data-compose]', threadPop.el); }
    if (!PANE && !phone && ui.panel) { return $('#ppane-comments > .k-compose'); }
    openPop(null, { clientX: innerWidth / 2 - 150, clientY: innerHeight / 3 });
    return pop.el;
  }
  function takePaste(list, text, target) {
    if (!CAN_WRITE() || document.querySelector('.k-modal')) { return false; }
    const typed = target?.closest?.('input, textarea, [contenteditable]'), ours = target?.closest?.('.k-compose, .k-pop, .k-shownote');
    if (typed && !ours) { return false; }
    const bring = wantsFiles(list, text, !!typed);
    if (!bring && (typed || !text.trim())) { return false; }
    const box = boxFor(target), ta = box && $('textarea', box);
    if (!ta) { return false; }
    if (bring) { files.add($('[data-files]', box).dataset.files, list); } else {
      ta.value = ta.value ? `${ta.value}\n${text.trim()}` : text.trim();
      ta.dispatchEvent(new Event('input', { bubbles: true }));
    }
    ta.focus();
    return true;
  }
  /* what is typed or attached but not added yet goes with the review instead of being left behind (one local user) */
  async function flushDrafts() {
    if (!FILES || !CAN_WRITE()) { return; }
    await closePop(true);
    if (threadPop) { closeThread(); }
    if (panelKey !== null) { keep.save($('#panel'), panelKey); }
    /* a pin's popover keeps its drafts under "pop"; its reply names the pin, whose step it is */
    const stepOf = id => COMMENTS.find(c => String(c.id) === String(id))?.step;
    const boxes = new Map();
    const note = (map, scoped) => [...map.drafts].forEach(([k, text]) => {
      const at = k.lastIndexOf('|compose:');
      if (at < 0) { return; }
      const to = k.slice(at + 9), st = scoped ? k.slice(0, at) : stepOf(to);
      if (st && STEPS.some(s => s.key === st)) { boxes.set(`${st}|compose:${to}`, { step: st, to, text: String(text).trim() }); }
      map.drafts.delete(k);
    });
    note(keep, true);
    note(popKeep, false);
    files.keys().forEach(k => { const at = k.lastIndexOf('|compose:'); if (at >= 0 && !boxes.has(k)) { boxes.set(k, { step: k.slice(0, at), to: k.slice(at + 9), text: '' }); } });
    if (!boxes.size) { return; }
    /* the boxes on screen are sent now: their text must not come back as a draft */
    $$('#panel .k-compose textarea').forEach(ta => { ta.disabled = true; });
    for (const [key, b] of boxes) {
      const c = await sendFiles(key, { step: b.step, body: b.text, ...(/^\d+$/.test(b.to) ? { parent_id: +b.to } : {}), ...(b.to.startsWith('item:') ? { item_id: +b.to.slice(5) } : {}) });
      if (!c && b.text) { keep.drafts.set(key, b.text); }
    }
    renderPanel();
  }

  /* ---------- fresh answers from everyone, and a re-push of this round ---------- */
  async function refresh() {
    if (document.visibilityState === 'hidden') { return; }
    let fresh;
    try { fresh = await api.board(B.slug, R.number); } catch { return; }
    const latest = fresh.rounds.at(-1);
    const same = fresh.rounds.find(r => r.number === R.number);
    $('#freshb').hidden = !(latest.number !== LATEST() || JSON.stringify(same?.prints || {}) !== JSON.stringify(R.prints || {}));
    /* my own write comes back in the store's order and shape; only a real change re-renders */
    const changed = answersKey(fresh) !== answersKey({ picks: PICKS, comments: COMMENTS, items: items.all().filter(x => !x.pending && !x.draft) });
    B = { ...B, status: fresh.status, decided_at: fresh.decided_at, decided_by: fresh.decided_by, picks_locked: fresh.picks_locked, uploads: fresh.uploads ?? B.uploads };
    /* a restyle still on its way would vanish and come back: the next refresh brings it */
    if (!changed || stylePending > 0) { return; }
    items.merge(fresh.items || []);
    PICKS = fresh.picks || [];
    COMMENTS = fresh.comments || [];
    if (show) { paintShow(); return; }
    renderPins();
    frames.forEach(f => applyStyles(f));
    refreshPicks();
  }
  /* a box being typed in is never rebuilt under the caret (T192): the panel catches up once typing stops. A blur that a
     press caused waits for its release, so the click still lands, or a second when the release lands in a frame or
     outside the window */
  const TYPING = '.k-panel textarea, .k-pop textarea';
  const typing = () => !!document.activeElement?.closest?.(TYPING);
  function panelSoon() { if (typing()) { panelStale = true; return; } renderPanel(); }
  function catchUp() { if (panelStale && !typing()) { renderPanel(); } }
  let pressAt = -1e9;
  document.addEventListener('pointerdown', () => { pressAt = performance.now(); }, true);
  document.addEventListener('focusout', e => {
    if (!panelStale || !e.target.closest?.(TYPING)) { return; }
    if (performance.now() - pressAt > 250) { setTimeout(catchUp, 0); return; }
    const done = () => { clearTimeout(timer); ['pointerup', 'pointercancel'].forEach(k => document.removeEventListener(k, done, true)); setTimeout(catchUp, 0); };
    const timer = setTimeout(done, 1000);
    ['pointerup', 'pointercancel'].forEach(k => document.addEventListener(k, done, true));
  });

  /* ---------- right-click menu ---------- */
  let ctx = null;
  function closeCtx() { ctx?.remove(); ctx = null; }
  async function openCtx(x, y, f) {
    closeCtx();
    closePop(true);
    const ev = { clientX: x, clientY: y };
    const st = step(), key = f?.opt.key;
    let hasText = false;
    if (f && CAN_WRITE()) {
      const p = framePoint(f, ev);
      const hit = await bridge.ask(f.ifr.contentWindow, 'hit', docPoint(f, p.x, p.y));
      hasText = !!hit?.editable;
    }
    const picked = key && myKeys(st.key).includes(key);
    const icon = k => svg(k);
    const item = (act, label, kb = '', { check = false, disabled = false, ic = '' } = {}) =>
      `<button data-ctx="${act}" class="${check ? 'on' : ''}" ${disabled ? 'disabled' : ''}><span class="ck">${check ? '✓' : ''}</span><span class="ic">${ic}</span>${esc(label)}<span class="kb">${esc(kb)}</span></button>`;
    const here = f ? [
      CAN_WRITE() ? item('pin', t('pin_here'), '', { ic: icon('pin') }) : '',
      CAN_WRITE() ? item('edit', t('edit_here'), '', { disabled: !hasText, ic: icon('edit') }) : '',
      item('zoomto', t('zoom_here'), t('dblclick'), { ic: icon('zin') }),
      st.pickable && key && CAN_PICK() ? item('pick', picked ? t('unpick', { k: key }) : t('pick_k', { k: key })) : '',
      '<hr>',
    ].join('') : '';
    /* pane mode has no tool bar, minimap or copy, so the menu doesn't offer them either */
    const tools = (PANE || $('#scroll') ? [] : TOOLSET.filter(k => CAN_WRITE() || LOOK_TOOLS.includes(k)))
      .map(k => item(`tool:${k}`, t(`tool_${k}`), TOOL_KEYS[k], { check: ui.tool === k, ic: icon(k) })).join('');
    const el = document.createElement('div');
    el.className = 'k-ctx';
    el.innerHTML = here + (tools ? tools + '<hr>' : '')
      + item('fit', t('fit').replace(/ \(.*\)/, ''), '⇧1', { ic: icon('fit') }) + item('z100', t('view_100'), '⇧0', { ic: '<span class="k-one">100</span>' })
      + (PANE || $('#scroll') ? '' : item('mini', t('mini').replace(/ \(.*\)/, ''), 'M', { check: ui.mini, ic: icon('mini') }))
      + '<hr>' + (PANE ? '' : item('copy', t('copy'))) + (ext.menu ? ext.menu(host, item) : '')
      + `<div class="foot">${esc(t('browser_menu'))}</div>`;
    document.body.appendChild(el);
    el.style.left = Math.min(x, innerWidth - el.offsetWidth - 8) + 'px';
    el.style.top = Math.min(y, innerHeight - el.offsetHeight - 8) + 'px';
    ctx = el;
    el.addEventListener('click', e => {
      const b = e.target.closest('button[data-ctx]');
      if (!b || b.disabled) { return; }
      const a = b.dataset.ctx;
      closeCtx();
      if (a.startsWith('tool:')) { setTool(a.slice(5)); writeUrl(); }
      if (a === 'pin') { dropPin(f, ev); }
      if (a === 'edit') { startEdit(f, ev); }
      if (a === 'zoomto') { zoomTo($('.vp', f.fig)); }
      if (a === 'pick') { togglePick(key); }
      if (a === 'fit') { if ($('#scroll')) { setScale('fit'); } else { ui.zoom = 'fit'; writeUrl(); fit(); } }
      if (a === 'z100') { if ($('#scroll')) { setScale('100'); } else { zoomCenter(1 / view.z); } }
      if (a === 'mini') { toggleMini(); }
      if (a === 'copy') { openCopy(); }
      if (a.startsWith('ext:')) { ext.act?.(a.slice(4), host); }
    });
  }

  /* ---------- คัดลอกให้ Claude: the server's export.md ---------- */
  async function openCopy() {
    if (FILES) { await flushDrafts(); } else { closePop(true); }
    const m = modal(`<div class="box">${ext.copyHead ? `<div data-exthead>${ext.copyHead(host)}</div>` : ''}<pre>${esc(t('loading'))}</pre><div class="row"><button class="k-btn" data-x>${t('close')}</button><button class="k-btn k-primary" data-copy disabled>${t('copy')}</button></div></div>`);
    let text = '';
    const fill = async () => {
      try { text = await api.exportMd(B.slug); } catch { $('pre', m).textContent = t('offline'); return false; }
      $('pre', m).textContent = text;
      return true;
    };
    if (!await fill()) { return; }
    ext.copyOpened?.(host, m, fill);
    const btn = $('[data-copy]', m);
    btn.disabled = false;
    btn.onclick = async () => {
      if (!await copyText(text)) {
        getSelection().selectAllChildren($('pre', m));
        btn.textContent = t('copy_manual');
        return;
      }
      btn.textContent = t('copied');
      ext.copied?.(host);
    };
  }

  /* ---------- จัดเก็บ: a decision board becomes decided, a flow archived (the backend's decide) ---------- */
  /* file a board into history: this one from its title menu, any open one by right-clicking it in the list */
  function openArchive(slug = B.slug) {
    const other = BOARDS?.find(b => b.slug === slug);
    const name = slug === B.slug ? (B.label || B.title) : (other?.label || other?.title || slug);
    const m = modal(`<div class="box narrow"><h2>${t('archive_title')}</h2><p class="k-sub"><b>${esc(name)}</b><br>${t('archive_decision')}</p>
      <div class="row"><button class="k-btn" data-x>${t('cancel')}</button><button class="k-btn k-primary" data-yes>${t('archive')}</button></div></div>`);
    $('[data-yes]', m).onclick = async () => {
      try {
        const r = await api.decide(slug);
        const fresh = r?.board ?? r;
        m.remove();
        if (BOARDS) { BOARDS = BOARDS.map(b => (b.slug === slug ? { ...b, status: fresh?.status || 'decided' } : b)); }
        if (slug === B.slug) {
          B = { ...B, status: fresh?.status || 'decided', decided_at: fresh?.decided_at || new Date().toISOString(), picks_locked: true };
          render();
        } else { renderSide(); toast(t('archived_board', { name })); }
      } catch { toast(t('save_failed')); }
    };
  }
  function openBoardMenu(x, y, slug) {
    closeCtx();
    const el = document.createElement('div');
    el.className = 'k-ctx';
    const b = BOARDS?.find(z => z.slug === slug);
    el.innerHTML = `<button data-bopen><span class="ck"></span>${esc(t('open_new_tab'))}</button>`
      + (caps.decide && ME.can?.manage && b?.status === 'open' && b?.kind !== 'deck' ? `<hr><button data-barchive><span class="ck"></span>${esc(t('archive'))}</button>` : '');
    document.body.appendChild(el);
    el.style.left = Math.min(x, innerWidth - el.offsetWidth - 8) + 'px';
    el.style.top = Math.min(y, innerHeight - el.offsetHeight - 8) + 'px';
    ctx = el;
    el.addEventListener('click', e => {
      const z = e.target.closest('button');
      if (!z) { return; }
      closeCtx();
      if (z.dataset.bopen !== undefined && b) { window.open(b.url, '_blank', 'noopener'); }
      if (z.dataset.barchive !== undefined) { openArchive(slug); }
    });
  }

  /* ---------- rounds: the title opens the list; ดูทุกรอบ shows every round's answers ---------- */
  const roundUrl = (r, n = 1) => `?${new URLSearchParams({ ...kept(), ...(r.number !== LATEST() ? { round: r.number } : {}), step: n })}`;
  function openRounds(anchor) {
    closeCtx();
    const el = document.createElement('div');
    el.className = 'k-ctx k-rmenu';
    el.innerHTML = [...B.rounds].reverse().map(r => `<button data-round="${r.number}"><span class="ck">${r.number === R.number ? '✓' : ''}</span><span class="rt"><b>${esc(r.title)}</b><span>${esc([shortDate(r.pushed_at, true), r.text_only ? t('text_only') : t('steps_n', { n: (r.steps || []).length })].join(' · '))}</span></span></button>`).join('')
      + `<hr><button data-allrounds><span class="ck"></span>${t('all_rounds')}</button>`
      + (DECK && caps.share && ME.can?.share ? `<button data-shares><span class="ck"></span>${t('share_links')}</button>` : '')
      + (caps.decide && !DECK && ME.can?.manage && B.status === 'open' && !OLD() ? `<button data-archive><span class="ck"></span>${t('archive')}</button>` : '');
    document.body.appendChild(el);
    const b = anchor.getBoundingClientRect();
    el.style.left = Math.min(b.left, innerWidth - el.offsetWidth - 8) + 'px';
    el.style.top = b.bottom + 4 + 'px';
    ctx = el;
    el.addEventListener('click', e => {
      const x = e.target.closest('button');
      if (!x) { return; }
      closeCtx();
      if (x.dataset.allrounds !== undefined) { openAllRounds(); return; }
      if (x.dataset.archive !== undefined) { openArchive(); return; }
      if (x.dataset.shares !== undefined) { share(); return; }
      const r = B.rounds.find(y => y.number === +x.dataset.round);
      /* a round kept only as its review text (the workbench's textOnly) opens as text in ดูทุกรอบ */
      if (r?.text_only) { openAllRounds(r.number); return; }
      if (r && r.number !== R.number) { location.href = roundUrl(r); }
    });
  }
  async function openAllRounds(focus) {
    const m = modal(`<div class="box wide"><h2>${t('all_rounds')}</h2><div class="k-rounds">${esc(t('loading'))}</div><div class="row"><button class="k-btn" data-x>${t('close')}</button></div></div>`);
    const parts = await Promise.all(B.rounds.map(async r => {
      if (r.text_only) {
        let text = '';
        try { text = await api.roundText?.(B.slug, r.number) || ''; } catch { /* none kept */ }
        return `<section id="round-${r.number}"><div class="rh"><b>${esc(r.title)}</b><span>${esc([shortDate(r.pushed_at), t('text_only_sub')].filter(Boolean).join(' · '))}</span></div><pre>${esc(text.trim())}</pre></section>`;
      }
      let p;
      try { p = r.number === R.number ? { picks: PICKS, comments: COMMENTS } : await api.board(B.slug, r.number); } catch { p = { picks: [], comments: [] }; }
      const people = new Set([...(p.picks || []).map(x => x.user.id), ...(p.comments || []).map(x => x.user.id)]);
      const body = (r.steps || []).map((s, i) => {
        const ps = (p.picks || []).filter(x => x.step === s.key);
        const ans = (s.options || []).map(o => [o.key, ps.filter(x => x.options.includes(o.key)).map(x => x.user.name)]).filter(([, n]) => n.length).map(([k, n]) => (caps.multiUser ? `${k}: ${n.join(', ')}` : k)).join(caps.multiUser ? ' · ' : ' + ');
        const cms = (p.comments || []).filter(c => c.step === s.key);
        const head = s.group && s.group !== r.steps[i - 1]?.group ? `<div class="grp">${esc(s.group)}</div>` : '';
        return `${head}<a class="q" href="${roundUrl(r, i + 1)}"><span class="tnum">${i + 1}.</span><span class="t">${esc(s.title)}</span>${ans ? `<span class="a">→ ${esc(ans)}</span>` : ''}</a>${cms.length ? `<div class="d">${cms.map(c => `${caps.multiUser ? `${esc(c.user.name)}: ` : ''}${esc(c.edit ? editLine(c.edit) : c.style ? `${styleMark(c.style)} ${c.style.text ? `“${c.style.text}” ` : ''}${styleWords(c.style, t('style_moved'))}` : c.body)}`).join('<br>')}</div>` : ''}`;
      }).join('');
      return `<section id="round-${r.number}" class="${r.number === R.number ? 'cur' : ''}"><div class="rh"><b>${esc(r.title)}</b><span>${esc([shortDate(r.pushed_at), t('answered_people', { n: people.size })].join(' · '))}</span><a href="${roundUrl(r)}">${t('open_round')}</a></div>${body}</section>`;
    }));
    $('.k-rounds', m).innerHTML = parts.join('');
    (focus ? $(`#round-${focus}`, m) : $('.k-rounds', m).lastElementChild)?.scrollIntoView({ block: 'start' });
  }

  /* ---------- present: the deck full screen, driven over its own bridge (present.js) ---------- */
  let presenting = false;
  const presenter = createPresenter({
    pageUrl: pageUrl(), origins: ORIGINS, load: hosting.load, sandbox: hosting.sandbox === null ? null : (hosting.sandbox || 'allow-scripts'),
    printable: true,
    labels: { prev: t('prev'), next: t('next'), full: t('fullscreen'), close: t('present_end'), pdf: t('pdf_tip'), title: B.title },
    onMove: () => writeUrl(),
    onClose: n => { presenting = false; if (n !== ui.step && STEPS[n - 1]) { go(n); } else { writeUrl(); } },
  });
  function share() {
    closeCtx();
    if (!DECK) { toast(t('share_deck_only')); return; }
    openShares({ api, slug: B.slug, rounds: B.rounds, current: R.number, t });
  }
  /* the แชร์ menu, built like the title menu: a click outside, Esc or a choice closes it */
  function openShare(anchor) {
    const open = ctx?.classList.contains('k-smenu');
    closeCtx();
    const list = shareItems({ deck: DECK, share: !!(caps.share && ME.can?.share) });
    if (open) { return; }
    if (!list.length) { toast(t('share_deck_only')); return; }
    const item = (k, ic, label) => `<button data-s="${k}" role="menuitem"><span class="ic">${svg(ic)}</span>${esc(label)}</button>`;
    const el = document.createElement('div');
    el.className = 'k-ctx k-smenu';
    el.setAttribute('role', 'menu');
    el.innerHTML = list.map(k => (k === 'links' ? item('links', 'share', t('share_links')) : item('pdf', 'pdf', t('pdf_save')))).join('');
    document.body.appendChild(el);
    const b = anchor.getBoundingClientRect();
    el.style.left = Math.max(8, Math.min(b.right - el.offsetWidth, innerWidth - el.offsetWidth - 8)) + 'px';
    el.style.top = b.bottom + 4 + 'px';
    ctx = el;
    anchor.setAttribute('aria-expanded', 'true');
    const gone = new MutationObserver(() => { if (!el.isConnected) { anchor.setAttribute('aria-expanded', 'false'); gone.disconnect(); } });
    gone.observe(document.body, { childList: true });
    $('button', el).focus();
    el.addEventListener('keydown', e => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') { return; }
      e.preventDefault();
      const bs = [...el.querySelectorAll('button')], i = bs.indexOf(document.activeElement);
      bs[(i + (e.key === 'ArrowDown' ? 1 : -1) + bs.length) % bs.length].focus();
    });
    el.addEventListener('click', e => {
      const x = e.target.closest('button');
      if (!x) { return; }
      closeCtx();
      anchor.focus();
      if (x.dataset.s === 'links') { share(); }
      if (x.dataset.s === 'pdf') { printDeck(pageUrl()); }
    });
  }
  function present(n = ui.step, full = true) {
    if (!DECK) { openShow(n, full); return; }
    closeCtx(); closePop(true); closeThread();
    presenting = true;
    presenter.open(n, { full });
    writeUrl();
  }

  /* ---------- present for any review page: the steps full screen, one option at a time (show.js) ----------
     The slide is the board's own frame of that step and option (crop, tweaks, edits, จัดวาง), and ui.step follows
     the show, so a pick (1–9) or a note (N) is the board's own answer on that step. The canvas behind catches up
     when the show ends. */
  let show = null;
  function openShow(n = ui.step, full = true) {
    if (show || !STEPS.length) { return; }
    closeCtx(); closePop(true); closeThread(); endEdit(true); unselectStyle();
    const el = document.createElement('div');
    el.className = 'k-present k-show awake';
    el.tabIndex = -1;
    el.innerHTML = `<div class="k-showscroll"><div class="k-showstage"></div></div><div class="k-showhead"></div>
      <form class="k-shownote" hidden>${FILES ? files.slot('show') : ''}<textarea rows="3" placeholder="${esc(t('show_note_ph'))}"></textarea>
        <div class="row"><span>${esc(t('show_note_keys'))}</span><button class="k-btn" type="button" data-show="unnote">${esc(t('cancel'))}</button><button class="k-btn k-primary" type="submit">${esc(t('save'))}</button></div></form>
      <div class="k-pbar"><button data-show="prev" title="${esc(t('prev'))}">${svg('prev')}</button><span class="k-pnum"></span><button data-show="next" title="${esc(t('next'))}">${svg('next')}</button>
        <span class="k-showkeys">${esc(t('show_keys'))}</span>
        <button data-show="full" title="${esc(t('fullscreen'))}">${svg('fit')}</button><button data-show="close" title="${esc(t('present_end'))}">${svg('x', '<path d="M6 6l12 12M18 6L6 18"/>')}</button></div>`;
    document.body.appendChild(el);
    show = { el, slides: slidesOf(STEPS), i: -1, f: null, fullByKey: false };
    el.addEventListener('click', onShowClick);
    el.addEventListener('submit', e => { e.preventDefault(); saveShowNote(); });
    el.addEventListener('pointermove', wakeShow);
    el.addEventListener('wheel', onShowWheel, { passive: false });
    addEventListener('keydown', onShowKey, true);
    addEventListener('resize', layoutShow);
    document.addEventListener('fullscreenchange', onShowFull);
    showAt(slideOfStep(show.slides, n));
    el.focus();
    if (full) { el.requestFullscreen?.().catch(() => { /* not from a gesture: the window stays */ }); }
    wakeShow();
  }
  function closeShow() {
    if (!show) { return; }
    const s = show;
    removeEventListener('keydown', onShowKey, true);
    removeEventListener('resize', layoutShow);
    document.removeEventListener('fullscreenchange', onShowFull);
    if (document.fullscreenElement) { s.fullByKey = true; document.exitFullscreen?.(); }
    if (s.f) { bridge.remove(s.f.ifr.contentWindow); }
    s.el.remove();
    show = null;
    render();
  }
  function showAt(i) {
    const slides = show.slides, to = clamp(i, 0, slides.length - 1), s = slides[to], was = slides[show.i];
    show.i = to;
    if (s.si + 1 !== ui.step) { lookAt(ui.step); ui.step = s.si + 1; ui.opt = ''; tweakScope = ''; lookAt(ui.step); presence?.moved(); }
    writeUrl();
    paintShow();
    if (!was || was.si !== s.si || was.oi !== s.oi || was.shi !== s.shi) { mountSlide(s); }
  }
  function mountSlide(s) {
    const st = STEPS[s.si], o = st.options[s.oi], stage = $('.k-showstage', show.el);
    if (show.f) { bridge.remove(show.f.ifr.contentWindow); }
    show.f = null;
    $('.k-showscroll', show.el).scrollTop = 0;
    if (s.shi < 0) {
      stage.style.cssText = '';
      stage.innerHTML = `<div class="k-showcard">${o.key ? `<span class="key">${esc(o.key)}</span>` : ''}<h2>${esc(o.label || st.title)}</h2>${o.text ? `<p class="tx">${esc(o.text)}</p>` : ''}${o.trade ? `<p class="tr">${esc(o.trade)}</p>` : ''}</div>`;
      return;
    }
    const shot = o.shots[s.shi], dev = shot.crop ? (ui.dev[0] || stepDevs(st)[0] || 'desktop') : (ui.dev[0] || shot.show?.[0] || stepDevs(st)[0] || 'desktop');
    const f = { opt: o, cell: { shot, dev }, size: frameSize(dev === 'slide' ? 'desktop' : dev, shot), crop: shot.crop ? { x: 0, y: 0, w: 0, h: 0 } : null, scrollY: 0 };
    stage.innerHTML = '<div class="k-showclip"></div>';
    const ifr = newFrame({ tabIndex: -1, title: frameLabel(s.si + 1, st, o, f.cell) });
    f.ifr = ifr;
    ifr.style.width = f.size.w + 'px';
    ifr.style.height = (f.crop ? 1200 : f.size.h) + 'px';
    $('.k-showclip', stage).appendChild(ifr);
    bridge.add(ifr.contentWindow, { origins: ORIGINS, on: onShowFrame, f });
    bridge.frames.set(ifr.contentWindow, Object.assign(f, { win: ifr.contentWindow, origins: ORIGINS, on: onShowFrame }));
    f.url = frameUrl(f);
    loadFrame(ifr, f.url);
    show.f = f;
    layoutShow();
  }
  function onShowFrame(type, d, f) {
    if (!show || show.f !== f) { return; }
    if (type === 'ready') { hookShow(f); return; }
    if (type === 'cropped' && f.crop && d.rect) { f.crop = { ...d.rect }; layoutShow(); return; }
    if (type === 'resized' && f.crop && f.cell.shot.whole) { f.crop.h = Math.min(16000, Math.ceil(+d.height || 0)); layoutShow(); return; }
    if (type === 'scrolled') { f.scrollY = +d.y || 0; return; }
    if (type === 'wheel') { $('.k-showscroll', show.el).scrollBy(d.dx, d.dy); return; }
    if (type === 'key' && !d.up) { showAct(d.code); }
  }
  async function hookShow(f) {
    applyTweaks(f);
    if (f.crop) {
      const r = f.cell.shot.whole ? null : await bridge.ask(f.ifr.contentWindow, 'crop', { step: f.cell.shot.si, key: step()?.key, option: f.cell.shot.key });
      if (r?.rect) { f.crop = { ...r.rect }; } else {
        const m = await bridge.ask(f.ifr.contentWindow, 'measure');
        f.cell.shot.whole = true;
        f.crop = { x: 0, y: 0, w: f.size.w, h: Math.min(16000, m?.height || f.size.h) };
      }
    }
    applyEdits(f);
    applyStyles(f);
    layoutShow();
  }
  /* a crop fills the width (up to 1.5×) and scrolls when taller than the window; a live screen fits whole */
  function layoutShow() {
    const f = show?.f;
    if (!f) { return; }
    const box = $('.k-showscroll', show.el), stage = $('.k-showstage', show.el), clip = $('.k-showclip', stage);
    const w = f.crop ? (f.crop.w || Math.min(f.size.w, 960)) : f.size.w, h = f.crop ? (f.crop.h || 480) : f.size.h;
    const z = fitScale(w, h, box.clientWidth - 96, box.clientHeight - 200, { whole: !f.crop });
    stage.style.width = `${Math.round(w * z)}px`;
    stage.style.height = `${Math.round(h * z)}px`;
    Object.assign(clip.style, { width: `${w}px`, height: `${h}px`, transform: `scale(${z})` });
    if (f.crop) {
      f.ifr.style.left = `${-f.crop.x}px`;
      f.ifr.style.top = `${-f.crop.y}px`;
      f.ifr.style.height = `${Math.min(16000, Math.max(f.size.h, Math.ceil(f.crop.y + f.crop.h + 40)))}px`;
    }
  }
  /* the step, the option on show and its trade-off, which options this viewer picked, and how to pick */
  function paintShow() {
    const s = show.slides[show.i], st = STEPS[s.si], o = st.options[s.oi], keys = myKeys(st.key), picked = keys.includes(o.key);
    const opts = st.pickable && st.options.length > 1 ? `<div class="k-showopts">${st.options.map((x, i) => `<button data-showopt="${i}" aria-current="${i === s.oi}" class="${keys.includes(x.key) ? 'picked' : ''}" title="${esc(x.label)}">${esc(x.key)}</button>`).join('')}</div>` : '';
    const pick = st.pickable && CAN_PICK()
      ? `<button class="k-showpick ${picked ? 'on' : ''}" data-show="pick">${esc(picked ? t('show_picked', { k: o.key }) : t('show_pick', { n: s.oi + 1, k: o.key }))}</button>` : '';
    const shots = o.shots.length > 1 && s.shi >= 0 ? ` · ${s.shi + 1}/${o.shots.length}${o.shots[s.shi].cap ? ` ${o.shots[s.shi].cap}` : ''}` : '';
    $('.k-showhead', show.el).innerHTML = `<div class="k-showq"><div class="n">${esc(t('show_step', { n: s.si + 1, total: STEPS.length }))}${st.group && st.group !== st.title ? ` · ${esc(st.group)}` : ''}</div>
      <h2>${esc(st.title)}</h2>
      ${st.pickable ? `<div class="k-showopt"><b>${esc(o.key)}</b> ${esc(o.label)}${esc(shots)}${o.trade ? `<span class="tr">${esc(o.trade)}</span>` : ''}</div>` : st.sub ? `<div class="k-showopt"><span class="tr">${esc(st.sub)}</span></div>` : ''}</div>
      <div class="k-showside">${opts}${pick}</div>`;
    $('.k-pnum', show.el).textContent = `${show.i + 1} / ${show.slides.length}`;
  }
  function showAct(code) {
    const a = showKey(code);
    if (!a || !show) { return false; }
    if (a.nav) { showAt(show.i + a.nav); }
    if (a.first) { showAt(0); }
    if (a.last) { showAt(show.slides.length - 1); }
    if (a.pick) { pickInShow(a.pick - 1); }
    if (a.note) { openShowNote(); }
    if (a.full) { toggleShowFull(); }
    if (a.close) { closeShow(); }
    return true;
  }
  /* 1–9: pick that option of the step, or take the pick back, and show it */
  function pickInShow(oi) {
    const st = step(), o = st?.options[oi];
    if (!o || !st.pickable || !CAN_PICK()) { return; }
    togglePick(o.key);
    const at = slideOfOption(show.slides, ui.step - 1, oi);
    if (at >= 0 && show.slides[show.i].oi !== oi) { showAt(at); } else { paintShow(); }
  }
  function openShowNote() {
    if (!CAN_WRITE()) { return; }
    const form = $('.k-shownote', show.el);
    form.hidden = false;
    $('textarea', form).focus();
  }
  function closeShowNote() {
    const form = $('.k-shownote', show.el);
    form.hidden = true;
    $('textarea', form).value = '';
    files?.clear('show');
    show.el.focus();
  }
  async function saveShowNote() {
    const ta = $('.k-shownote textarea', show.el), text = ta.value.trim();
    if (!text && !files?.has('show')) { closeShowNote(); return; }
    ta.disabled = true;
    const c = await sendFiles('show', { step: step().key, body: text });
    ta.disabled = false;
    if (c) { closeShowNote(); toast(t('show_noted')); }
  }
  function onShowKey(e) {
    if (!show) { return; }
    if (e.target.closest?.('.k-shownote')) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closeShowNote(); }
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); e.stopImmediatePropagation(); saveShowNote(); }
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) { return; }
    if (showAct(e.code)) { e.preventDefault(); e.stopImmediatePropagation(); }
  }
  function onShowClick(e) {
    const b = e.target.closest('[data-show], [data-showopt]');
    if (!b) { return; }
    if (b.dataset.showopt !== undefined) { showAt(slideOfOption(show.slides, ui.step - 1, +b.dataset.showopt)); }
    const a = b.dataset.show;
    if (a === 'prev') { showAt(show.i - 1); }
    if (a === 'next') { showAt(show.i + 1); }
    if (a === 'pick') { pickInShow(show.slides[show.i].oi); }
    if (a === 'unnote') { closeShowNote(); return; }
    if (a === 'full') { toggleShowFull(); }
    if (a === 'close') { closeShow(); return; }
    show?.el.focus();
  }
  /* a live screen scrolls itself; the stage scrolls a tall crop */
  function onShowWheel(e) {
    const f = show?.f;
    if (!f || f.crop || e.target.closest('.k-shownote')) { return; }
    e.preventDefault();
    bridge.tell(f.ifr.contentWindow, 'scroll', { y: Math.max(0, (f.scrollY || 0) + e.deltaY) });
  }
  function toggleShowFull() {
    if (document.fullscreenElement) { show.fullByKey = true; document.exitFullscreen?.(); return; }
    show.el.requestFullscreen?.().catch(() => {});
  }
  /* leaving fullscreen with the browser's own Esc ends the show, as with a deck */
  function onShowFull() {
    if (!show) { return; }
    if (!document.fullscreenElement && !show.fullByKey) { closeShow(); return; }
    show.fullByKey = false;
    layoutShow();
  }
  let showIdle;
  function wakeShow() {
    show?.el.classList.add('awake');
    clearTimeout(showIdle);
    showIdle = setTimeout(() => show?.el.classList.remove('awake'), 2600);
  }

  /* ---------- tools, minimap, zoom-to ---------- */
  function go(n, { following = false } = {}) {
    if (!following) { stopFollowing(); }
    const moved = clamp(n, 1, STEPS.length) !== ui.step;
    /* a phone opens each step fitted, whatever the last one was pinched to */
    if (phone && moved) { ui.zoom = 'fit'; }
    lookAt(ui.step); ui.step = clamp(n, 1, STEPS.length); ui.opt = ''; tweakScope = ''; render(); lookAt(ui.step);
    if (moved) { presence?.moved(); }
  }
  function toolKey(code) {
    if ($('#scroll')) {
      const to = SCROLL_PIN && !PANE && CAN_WRITE() ? { KeyC: 'pin', KeyV: 'hand', KeyH: 'hand' }[code] : null;
      if (to) { setTool(to); writeUrl(); }
      return !!to;
    }
    const tool = (PANE ? VIEW_TOOLS : TOOLSET).find(k => `Key${TOOL_KEYS[k]}` === code);
    if (tool) { setTool(tool); writeUrl(); return true; }
    if (code === 'KeyM') { toggleMini(); return true; }
    return false;
  }
  function spacePan(on) { $('#canvas').classList.toggle('spacepan', on); }
  function setTool(tool) {
    if ((!CAN_WRITE() && !LOOK_TOOLS.includes(tool)) || !TOOLSET.includes(tool)) { tool = 'hand'; }
    /* เลื่อนดู knows two: pin, or the screens as they are */
    if (SCROLL_PIN && $('#scroll') && tool !== 'pin') { tool = 'hand'; }
    ui.tool = tool;
    const cv = $('#canvas');
    TOOLS.forEach(k => cv.classList.toggle(`tool-${k}`, k === tool));
    if (tool !== 'edit') { endEdit(true); }
    if (tool !== 'style') { unselectStyle(); }
    renderStyler();
    $$('#tools button').forEach(b => b.setAttribute('aria-pressed', b.dataset.tool === tool));
    if (tool !== 'pin') { closePop(false); }
    if (!LOOK_TOOLS.includes(tool)) { items?.deselect(); }
    paintColor();
  }
  function toggleMini() {
    ui.mini = !ui.mini;
    $('#mini')?.classList.toggle('off', !ui.mini);
    $('#minib').setAttribute('aria-pressed', ui.mini);
    writeUrl();
    renderMini();
  }
  function zoomTo(el) {
    const cv = $('#canvas'), c = cv.getBoundingClientRect(), r = el.getBoundingClientRect();
    const bx = (r.left - c.left - view.x) / view.z, by = (r.top - c.top - view.y) / view.z;
    const bw = r.width / view.z, bh = r.height / view.z;
    const z = clamp(Math.min((cv.clientWidth - 64) / bw, (cv.clientHeight - 64) / bh), 0.05, 4);
    view.z = z;
    view.x = (cv.clientWidth - bw * z) / 2 - bx * z;
    view.y = Math.max(32, (cv.clientHeight - bh * z) / 2) - by * z;
    ui.zoom = String(Math.round(z * 100));
    userMoved = true;
    applyView();
    writeUrl();
  }
  let miniScale = 1, miniAt = { x: 0, y: 0 };
  function renderMini() {
    const mini = $('#mini'), board = $('#board'), cv = $('#canvas');
    if (!mini || !board || !ui.mini) { return; }
    if (!board.offsetWidth || !board.offsetHeight) { return; }
    /* the board's box, grown to hold any frame dragged out of it */
    const ext = boardExtent(), bw = ext.w, bh = ext.h;
    miniAt = { x: ext.x0, y: ext.y0 };
    const m = miniScale = Math.min(184 / bw, 120 / bh);
    const c = cv.getBoundingClientRect(), b = board.getBoundingClientRect();
    const toMini = r => ({ x: ((r.left - b.left) / view.z - ext.x0) * m, y: ((r.top - b.top) / view.z - ext.y0) * m, w: r.width / view.z * m, h: r.height / view.z * m });
    const blocks = frames.map(f => { const q = toMini($('.vp', f.fig).getBoundingClientRect()); return `<i class="mini-f" style="left:${q.x}px;top:${q.y}px;width:${Math.max(2, q.w)}px;height:${Math.max(2, q.h)}px"></i>`; });
    const keys = $$('.grp[data-key]', board).filter(g => g.dataset.key).map(g => { const q = toMini($('.shots', g).getBoundingClientRect()); return `<span class="mini-k" style="left:${q.x}px;top:${q.y}px">${esc(g.dataset.key)}</span>`; });
    const vx = (-view.x / view.z - ext.x0) * m, vy = (-view.y / view.z - ext.y0) * m, vw = c.width / view.z * m, vh = c.height / view.z * m;
    const inner = $('.k-mini-in', mini);
    inner.style.width = bw * m + 'px';
    inner.style.height = bh * m + 'px';
    inner.innerHTML = blocks.join('') + keys.join('') + `<i class="mini-v" style="left:${vx}px;top:${vy}px;width:${vw}px;height:${vh}px"></i>`;
  }
  function miniJump(e) {
    const inner = $('#mini .k-mini-in'), r = inner.getBoundingClientRect(), cv = $('#canvas');
    const bx = (e.clientX - r.left) / miniScale + miniAt.x, by = (e.clientY - r.top) / miniScale + miniAt.y;
    view.x = cv.clientWidth / 2 - bx * view.z;
    view.y = cv.clientHeight / 2 - by * view.z;
    userMoved = true;
    applyView();
  }
  function focusComment(id, open = true) {
    if (!ui.panel && !open) { return; }
    if (!ui.panel) { ui.panel = true; $('#app').classList.remove('nopanel'); }
    const el = $(`#c-${id}`);
    if (!el) { return; }
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.classList.add('flash');
    setTimeout(() => el.classList.remove('flash'), 1200);
  }

  /* ---------- events ---------- */
  document.addEventListener('click', e => {
    /* a comment with a pin, clicked in the panel, shows its pin */
    const cm = e.target.closest?.('#panel .k-cm[data-cid]');
    if (cm && !e.target.closest('button, a, form, textarea, input, label')) {
      const c = COMMENTS.find(x => x.id === +cm.dataset.cid);
      if (c?.pin && !c.edit && !c.style) { goPin(c.id); return; }
    }
    const t0 = e.target.closest('button, a, .pinlayer, .pinmark, .boxmark, [data-goitem]');
    if (!t0) { return; }
    if (t0.dataset.filex) { files.drop(t0.dataset.filex); return; }
    if (t0.dataset.pinx) { removeComment(+t0.dataset.pinx); return; }
    if (t0.matches('.pinmark, .boxmark') && t0.dataset.pin) { openThread(+t0.dataset.pin, t0); focusComment(t0.dataset.pin, false); return; }
    if (t0.classList.contains('pinlayer')) {
      const f = frames.find(x => x.fig.contains(t0));
      if (f && ui.tool === 'pin') { dropPin(f, e); }
      if (f && ui.tool === 'edit') { startEdit(f, e); }
      return;
    }
    if (t0.closest('.k-pop:not(.k-tpop), .k-modal, .k-ctx')) { return; }
    if (items.click(e)) { return; }
    if (t0.dataset.boardfold !== undefined) { boardsOpen = !boardsOpen; setLocal(BOARDS_OPEN, boardsOpen); renderSide(); return; }
    if (t0.dataset.ptab) { setTab(t0.dataset.ptab); return; }
    const d = t0.dataset;
    if (d.step) { e.preventDefault(); setDrawer(null); go(+d.step); return; }
    if (d.tool) { setTool(d.tool); writeUrl(); return; }
    if (d.pick) { togglePick(d.pick); return; }
    if (d.jumpopt !== undefined) { $$('#sopts .k-sopt').find(x => x.dataset.key === d.jumpopt)?.scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
    if (d.seentoggle !== undefined) { setPicks([], !mySeen(step().key)); return; }
    if (d.showopt) { ui.opt = d.showopt; render(); return; }
    if (d.twset !== undefined) { saveTweak(d.twset, d.v); return; }
    if (d.twreset !== undefined) { saveTweak(d.twreset, undefined, true); return; }
    if (d.twscope !== undefined) { tweakScope = d.v; renderTweaks(); return; }
    if (d.stbump) { bump(d.stbump, +d.d); return; }
    if (d.stset) { setStyle(d.stset, d.v); return; }
    if (d.streset) { setStyle(d.streset, null); return; }
    if (d.stmove !== undefined) { setMove(0, 0); return; }
    if (d.stup !== undefined) { styleUp(); return; }
    if (d.stclose !== undefined) { unselectStyle(); renderStyler(); return; }
    if (d.pickall !== undefined) { setPicks(step().options.map(o => o.key)); return; }
    if (d.pickclear !== undefined) { setPicks([]); return; }
    if (d.reply) { openReply(d.reply); return; }
    if (d.cdel) { removeComment(+d.cdel); return; }
    if (d.cedit) { openEdit(+d.cedit, true, t0.closest('.k-tpop') || $('#panel')); return; }
    const act = d.act;
    if (act && ext.act?.(act, host, t0)) { return; }
    if (act === 'prev') { go(ui.step - 1); }
    if (act === 'next') { go(ui.step + 1); }
    if (act === 'sync') { ui.sync = !ui.sync; $('#sync').setAttribute('aria-pressed', ui.sync); writeUrl(); }
    if (act === 'mini') { toggleMini(); }
    if (act === 'arr') { ui.arr = $('#board')?.classList.contains('col') ? 'row' : 'col'; writeUrl(); if (ui.zoom === 'fit') { fit(); } else { $('#board')?.classList.toggle('col', ui.arr === 'col'); applyView(); } }
    if (act === 'fit') { if ($('#scroll')) { setScale('fit'); } else { ui.zoom = 'fit'; writeUrl(); fit(); } }
    if (act === 'rearr') { putLayout(step().key, withoutMode(stepLayout(), ui.mode)); if (ui.zoom === 'fit') { userMoved = false; fit(); } }
    if (act === 'z100') { if ($('#scroll')) { if (ctx?.classList.contains('k-zmenu')) { closeCtx(); } else { openZoomMenu(t0); } } else { zoomCenter(1 / view.z); } }
    if (act === 'zin') { if ($('#scroll')) { zoomStep(1); } else { zoomCenter(1.25); } }
    if (act === 'zout') { if ($('#scroll')) { zoomStep(-1); } else { zoomCenter(0.8); } }
    if (act === 'scrim') { setDrawer(null); }
    if ((act === 'side' || act === 'panel') && phone) { setDrawer(drawer === act ? null : act); return; }
    if (act === 'copy' && drawer) { setDrawer(null); }
    if (act === 'side') { ui.side = !ui.side; $('#app').classList.toggle('noside', !ui.side); writeUrl(); requestAnimationFrame(reflow); }
    if (act === 'panel') { ui.panel = !ui.panel; $('#app').classList.toggle('nopanel', !ui.panel); writeUrl(); requestAnimationFrame(reflow); }
    if (act === 'copy') { openCopy(); }
    if (act === 'colors') { openColors(t0); }
    if (act === 'undo') { items.undo(); }
    if (act === 'redo') { items.redo(); }
    if (act === 'view') { openView(t0); }
    if (act === 'rounds') { openRounds(t0); }
    if (act === 'latest') { location.href = roundUrl(B.rounds.at(-1), 1); }
    if (act === 'reload') { location.reload(); }
    if (act === 'unpane') { location.href = fullUrl(); }
    if (act === 'present') { present(); }
    if (act === 'share') { openShare(t0); }
  });
  document.addEventListener('submit', async e => {
    const form = e.target.closest('.k-compose');
    if (!form) { return; }
    e.preventDefault();
    const ta = $('textarea', form), text = ta.value.trim(), box = $('[data-files]', form)?.dataset.files;
    if (!text && !(box && files.has(box))) { return; }
    ta.disabled = true;
    if (form.dataset.editform) {
      const id = +form.dataset.editform;
      if (box) { await sendFiles(box, { body: text }, b => patchComment(id, b.body, b.files)); } else { await patchComment(id, text); }
      return;
    }
    /* "item:12" is a reply to an item (its comments carry item_id), a number a reply to a comment */
    const to = form.dataset.compose || '';
    const parent = /^\d+$/.test(to) ? +to : null, itemId = to.startsWith('item:') ? +to.slice(5) : null;
    const c = await sendFiles(box, { step: step().key, body: text, ...(parent ? { parent_id: parent } : {}), ...(itemId ? { item_id: itemId } : {}) });
    if (!c) { ta.disabled = false; }
  });
  document.addEventListener('keydown', e => {
    if (e.target.closest?.('.k-compose textarea') && e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); e.target.form?.requestSubmit(); return; }
    if (e.target.closest?.('textarea, input, [contenteditable="true"], [contenteditable="plaintext-only"]')) { return; }
    const tk = e.target.closest?.('[data-ptab]') && !e.metaKey && !e.ctrlKey && !e.altKey && tabKey(e.key, panelTab);
    if (tk) { e.preventDefault(); setTab(tk, true); return; }
    if (items.keyDown(e)) { return; }
    if (e.code === 'Space') { e.preventDefault(); if ($('#scroll')) { pageScroll(e.shiftKey ? -1 : 1); } else { spacePan(true); } return; }
    if (/^Digit[1-9]$/.test(e.code) && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) { pickNth(+e.code.slice(5)); return; }
    if (e.code === 'KeyF' && !e.metaKey && !e.ctrlKey && !e.altKey) { present(); return; }
    if (!e.metaKey && !e.ctrlKey && !e.altKey && toolKey(e.code)) { return; }
    /* จัดวาง: the arrows nudge the selected element by the grid, Esc lets it go */
    if (ui.tool === 'style' && styling && !e.metaKey && !e.ctrlKey && !e.altKey && /^Arrow/.test(e.key)) {
      e.preventDefault();
      const g = e.shiftKey ? 8 : 4, d = { ArrowLeft: [-g, 0], ArrowRight: [g, 0], ArrowUp: [0, -g], ArrowDown: [0, g] }[e.key];
      setMove(styling.move.dx + d[0], styling.move.dy + d[1]);
      return;
    }
    if (ui.tool === 'style' && styling && e.key === 'Escape') { unselectStyle(); renderStyler(); return; }
    if (e.key === 'ArrowRight') { go(ui.step + 1); }
    if (e.key === 'ArrowLeft') { go(ui.step - 1); }
    if ($('#scroll') && !e.metaKey && !e.ctrlKey && !e.altKey && zoomKey(e.code, e.shiftKey)) { e.preventDefault(); return; }
    if (e.shiftKey && e.code === 'Digit1') { ui.zoom = 'fit'; writeUrl(); fit(); }
    if (e.shiftKey && e.code === 'Digit0') { zoomCenter(1 / view.z); }
    if (e.key === 'Escape' && $('#scroll') && ui.tool === 'pin' && !pop && !threadPop && !ctx) { setTool('hand'); writeUrl(); return; }
    if (e.key === 'Escape') { closeCtx(); closePop(false); closeThread(); $$('.k-modal').pop()?.remove(); setDrawer(null); }
  });
  document.addEventListener('keyup', e => { if (e.code === 'Space') { spacePan(false); } });
  document.addEventListener('change', e => {
    if (e.target.name === 'pick') { togglePick(e.target.value); }
    if (e.target.name === 'seen') { setPicks([], e.target.checked); }
    const sn = e.target.dataset?.stnum;
    if (sn && e.target.value !== '') { setStyle(sn, `${Math.round(+e.target.value * 100) / 100}px`); }
    const tw = e.target.dataset?.twin;
    if (tw) { saveTweak(tw, e.target.type === 'checkbox' ? e.target.checked : e.target.type === 'range' ? +e.target.value : e.target.value); }
  });
  document.addEventListener('input', e => {
    const tw = e.target.dataset?.twin;
    if (tw && e.target.type !== 'checkbox') { liveTweak(tw, e.target.type === 'range' ? +e.target.value : e.target.value); }
    /* every note box grows with what is typed (owner, round 2) */
    if (e.target.matches('.k-compose textarea, .k-pop textarea')) { grow(e.target); }
    /* a draft is kept from the first keystroke, whatever renders next */
    if (panelKey !== null && e.target.closest?.('#panel')) { keep.note(e.target, panelKey); }
    if (threadPop?.el.contains(e.target)) { popKeep.note(e.target, 'pop'); }
  });
  document.addEventListener('contextmenu', e => {
    const row = !e.shiftKey && e.target.closest('#side [data-board]');
    if (row) { e.preventDefault(); openBoardMenu(e.clientX, e.clientY, row.dataset.board); return; }
    if (e.shiftKey || !e.target.closest('#canvas') || e.target.closest('#form')) { return; }
    closeCtx();
    if (items.contextMenu(e)) { return; }
    e.preventDefault();
    openCtx(e.clientX, e.clientY, $('#scroll') ? null : frames.find(f => f.fig.contains(e.target)));
  });
  /* a press on แชร์ while its menu is open is left to the button, which closes it: the button toggles */
  document.addEventListener('pointerdown', e => { if (ctx && !e.target.closest('.k-ctx') && !(ctx.classList.contains('k-smenu') && e.target.closest('#shareb')) && !(ctx.classList.contains('k-zmenu') && e.target.closest('#zpct'))) { closeCtx(); } }, true);
  addEventListener('blur', () => closeCtx());
  document.addEventListener('wheel', e => {
    closeCtx();
    if (!e.target.closest('#canvas')) { return; }
    if (e.target.closest('#form') && !e.ctrlKey && !e.metaKey) { return; }
    /* เลื่อนดู scrolls as a page does; a pinch there doesn't zoom the whole workbench */
    if (e.target.closest('#scroll')) { if (e.ctrlKey || e.metaKey) { e.preventDefault(); setScale(String(wheelZoom(scrollPct(), e.deltaY))); } return; }
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) { zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.01)); } else { pan(-e.deltaX, -e.deltaY); }
  }, { passive: false });
  document.addEventListener('pointerdown', e => {
    const rsz = e.target.closest('.k-rsz');
    if (!rsz || e.button !== 0) { return; }
    e.preventDefault();
    const x = SIDE_W[rsz.dataset.rsz], app = $('#app');
    let w = 0, raf = 0;
    app.classList.add('resizing');
    rsz.classList.add('on');
    const move = ev => {
      w = clamp(Math.round(rsz.dataset.rsz === 'side' ? ev.clientX : innerWidth - ev.clientX), x.min, x.max);
      app.style.setProperty(x.prop, w + 'px');
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(reflow);
    };
    const up = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      app.classList.remove('resizing');
      rsz.classList.remove('on');
      if (w) { setLocal(x.key, w); }
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  });
  document.addEventListener('pointerdown', e => {
    if (pop && !e.target.closest('.k-pop') && !e.target.closest('.pinlayer')) { closePop(true); }
    if (threadPop && !e.target.closest('.k-tpop, .pinmark, .boxmark')) { closeThread(); }
    if (e.target.closest('#form, #scroll')) { return; }
    if (items.pointerDown(e)) { return; }
    const cv = $('#canvas');
    const styleLayer = ui.tool === 'style' && e.button === 0 && !cv.classList.contains('spacepan') ? e.target.closest('.pinlayer') : null;
    const styleFrame = styleLayer && frames.find(x => x.fig.contains(styleLayer));
    if (styleFrame) { e.preventDefault(); styleDown(styleFrame, e); return; }
    /* จัดเรียง: an option's header moves its whole column, a frame's caption that one frame */
    const grip = e.button === 0 && canArrange() && !cv.classList.contains('spacepan') && !e.target.closest('button') ? e.target.closest('#grps .grp-h, #grps figure.k-fr > figcaption') : null;
    if (grip) { e.preventDefault(); dragShift(grip.closest('[data-lk]'), e); return; }
    const h = e.target.closest('.handle');
    if (h) {
      e.preventDefault();
      const f = frames[0], startX = e.clientX, startW = f.size.w;
      f.ifr.style.pointerEvents = 'none';
      const move = ev => { ui.w = Math.round(clamp(startW + (ev.clientX - startX) / view.z, 320, 1920)); f.size.w = ui.w; f.cell.dev = 'custom'; sizeFrames(); applyView(); };
      const up = () => { f.ifr.style.pointerEvents = ''; removeEventListener('pointermove', move); removeEventListener('pointerup', up); writeUrl(); renderView(step()); };
      addEventListener('pointermove', move);
      addEventListener('pointerup', up);
      return;
    }
    if (e.target.closest('#mini')) {
      e.preventDefault();
      miniJump(e);
      const move = ev => miniJump(ev);
      const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
      addEventListener('pointermove', move);
      addEventListener('pointerup', up);
      return;
    }
    if (!e.target.closest('#canvas') || e.target.closest('button, .pinlayer, .pinmark, .boxmark, .handle, .k-tools, [data-item]')) { return; }
    const onBackground = e.target === cv || e.target.id === 'board' || e.target.matches('.grp, .grps, .shots, .k-hint, .grp-t') || !!e.target.closest('.qhead');
    const handy = cv.classList.contains('tool-hand') || cv.classList.contains('spacepan');
    if (!(handy || onBackground || e.button === 1)) { return; }
    e.preventDefault();
    let lx = e.clientX, ly = e.clientY;
    const id = e.pointerId;
    cv.classList.add('dragging');
    /* one pointer's drag: a second finger pinches (below), and this one picks up again where it is */
    const move = ev => {
      if (ev.pointerId !== id) { return; }
      if (!pinch) { pan(ev.clientX - lx, ev.clientY - ly); }
      lx = ev.clientX; ly = ev.clientY;
    };
    const up = ev => {
      if (ev.pointerId !== id) { return; }
      cv.classList.remove('dragging');
      ['pointermove', 'pointerup', 'pointercancel'].forEach((k, i) => removeEventListener(k, i ? up : move));
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  });
  /* two fingers on the canvas pinch to zoom about their midpoint and pan with it (board.css: touch-action none) */
  const fingers = new Map();
  let pinch = null;
  document.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'touch' || !e.target.closest?.('#canvas') || e.target.closest('#form, #scroll')) { return; }
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size === 2) { pinch = pinchOf(...fingers.values()); closeCtx(); }
  }, true);
  addEventListener('pointermove', e => {
    if (!fingers.has(e.pointerId)) { return; }
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!pinch || fingers.size < 2) { return; }
    const now = pinchOf(...[...fingers.values()].slice(0, 2)), s = pinchStep(pinch, now);
    pan(s.dx, s.dy);
    zoomAt(s.cx, s.cy, s.factor);
    pinch = now;
  }, true);
  const lift = e => { fingers.delete(e.pointerId); if (fingers.size < 2) { pinch = null; } };
  addEventListener('pointerup', lift, true);
  addEventListener('pointercancel', lift, true);
  PHONE_MQ?.addEventListener?.('change', e => {
    phone = e.matches;
    setDrawer(null);
    if (!started) { return; }
    if (phone) { ui.zoom = 'fit'; }
    render();
  });
  document.addEventListener('pointermove', e => {
    if (ui.tool !== 'style' || e.buttons) { return; }
    const layer = e.target.closest?.('.pinlayer');
    const f = layer ? frames.find(x => x.fig.contains(layer)) : null;
    if (f || hovered) { styleHover(f, e); }
  });
  addEventListener('resize', () => reflow());
  document.addEventListener('dblclick', e => {
    if (e.target.closest?.('#scroll')) { return; }
    if (items.dblclick(e)) { return; }
    const vp = e.target.closest('#canvas .vp');
    if (vp && !e.target.closest('.pinlayer, .handle')) { zoomTo(vp); }
  });
  document.addEventListener('mousedown', e => { if (e.button === 1 && e.target.closest('#canvas')) { e.preventDefault(); } });
  /* hovering a comment with a pin lights it up on the canvas */
  document.addEventListener('mouseover', e => {
    const ref = e.target.closest?.('[data-pinref]');
    $$('.pinmark.hl, .boxmark.hl').forEach(x => x.classList.remove('hl'));
    if (ref) { $$(`[data-pin="${ref.dataset.pinref}"]`).forEach(x => x.classList.add('hl')); }
  });

  /* ---------- presence ---------- */
  let presence = null;
  let lastChanged = B.changed_at || null;
  let followed = null;
  /* where a viewer is, for their avatar: only someone on this round can be followed, a key means nothing across rounds */
  function placeOf(v) {
    if (!v.step) { return null; }
    if (v.round !== R.number) { return { text: t('round_n', { n: v.round }), can: false }; }
    const s = STEPS.find(x => x.key === v.step);
    return s ? { text: t('viewing', { title: s.title }), can: true } : null;
  }
  function renderAvatars(viewers, online) {
    if (!caps.presence) { return; }
    $('#avs').innerHTML = avatarRow(viewers, { me: ME.id, online, place: placeOf, following: followed });
    paintWho();
    followOn(viewers, online);
  }
  /* repaints only the avatars: a thumbnail's frame must not be rebuilt, it would reload */
  function paintWho() {
    if (!caps.presence || !presence) { return; }
    const slides = bySlide(presence.state.viewers, { me: ME.id, round: R.number, online: presence.state.online });
    $$('[data-who]', $('#side')).forEach(el => { el.innerHTML = slideAvatars(slides.get(STEPS[+el.dataset.who - 1]?.key)); });
  }
  /* go along with the followed person; they left, or moved to another round: stop. The show keeps its own slide */
  function followOn(viewers, online) {
    if (followed === null) { return; }
    const v = rowOf(viewers, { me: ME.id, online }).find(x => String(x.user.id) === String(followed));
    if (!v || v.state !== 'active' || v.round !== R.number) { stopFollowing(); return; }
    const n = STEPS.findIndex(s => s.key === v.step) + 1;
    if (n && n !== ui.step && !presenting) { go(n, { following: true }); }
  }
  function stopFollowing() {
    if (followed === null) { return; }
    followed = null;
    if (presence) { renderAvatars(presence.state.viewers, presence.state.online); }
  }
  $('#avs')?.addEventListener('click', e => {
    const id = e.target.closest('[data-follow]')?.dataset.follow;
    if (id === undefined) { return; }
    if (String(followed) === id) { stopFollowing(); return; }
    followed = id;
    renderAvatars(presence.state.viewers, presence.state.online);
  });

  /* ---------- what people add to the board (item 11) ---------- */
  function centerOn(el) {
    const cv = $('#canvas').getBoundingClientRect(), r = el.getBoundingClientRect();
    view.x += cv.left + cv.width / 2 - (r.left + r.width / 2);
    view.y += cv.top + cv.height / 2 - (r.top + r.height / 2);
    userMoved = true;
    applyView();
    items.renderSelection();
  }
  /* ---------- what a host's ext sees: the steps, the answers' state and a few moves ---------- */
  const unanswered = () => STEPS.map((s, i) => i + 1).filter(n => !answeredBy(ME.id, STEPS[n - 1].key) || looked.upd.has(n));
  const host = {
    t, store: api, caps, boot,
    board: () => B, round: () => R, steps: () => STEPS, step, old: OLD, pane: PANE,
    flush: () => flushDrafts(),
    go: n => go(n), renderSide: () => renderSide(), reloadBoards: () => loadBoards(),
    /* the steps this viewer hasn't answered, or whose update they haven't looked at (numbered from 1) */
    missing: unanswered,
    why: n => (looked.upd.has(n) ? 'unseen' : STEPS[n - 1].pickable ? 'unpicked' : 'unread'),
    /* ข้ามที่เหลือ: every update counts as looked at, and every unanswered step gets ข้าม or อ่านแล้ว */
    async skipRest() {
      for (const n of unanswered()) {
        lookAt(n);
        const st = STEPS[n - 1];
        if (!answeredBy(ME.id, st.key)) { await setPicks([], true, st); }
      }
      renderSide(); renderPanel();
    },
  };
  const items = createItems({
    api, bridge, ME, view, frameSrc, docPoint,
    board: () => B, round: () => R, step, frames: () => frames, tool: () => ui.tool, canWrite: CAN_WRITE, centerOn, multiUser: caps.multiUser,
    onChange: () => { renderSide(); panelSoon(); },
    onHistory: () => paintUndo(),
    /* pasted and dropped files go on a comment, not on the canvas */
    ownFiles: FILES,
  });
  if (FILES) {
    document.addEventListener('paste', e => {
      const cd = e.clipboardData;
      if (cd && takePaste([...(cd.files || [])], cd.getData('text/plain') || '', e.target)) { e.preventDefault(); }
    });
    /* a drag over a screen would drop into its frame, so the frames let go while files are dragged (filedrag) */
    const dragging = on => $('#app')?.classList.toggle('filedrag', on);
    const withFiles = e => CAN_WRITE() && [...(e.dataTransfer?.types || [])].includes('Files');
    document.addEventListener('dragenter', e => { if (withFiles(e)) { dragging(true); } });
    document.addEventListener('dragover', e => { if (withFiles(e)) { e.preventDefault(); } });
    document.addEventListener('dragleave', e => { if (!e.relatedTarget) { dragging(false); } });
    document.addEventListener('drop', e => {
      dragging(false);
      if (!withFiles(e)) { return; }
      e.preventDefault();
      takePaste([...e.dataTransfer.files], '', e.target);
    });
  }

  /* ---------- start ---------- */
  let started = false;
  STEPS = stepsFrom(R.steps || [], null);
  ui.step = Math.min(ui.step, STEPS.length || 1);
  renderBar();
  renderSide();
  $('#canvas').innerHTML = `<div class="k-empty">${esc(t('loading'))}</div>`;
  probeSteps().then(({ steps: detail, deck }) => {
    if (deck && !DECK) { DECK = true; if (!Q.get('zoom')) { ui.zoom = 'fit'; } }
    STEPS = stepsFrom(R.steps || [], detail);
    ui.step = Math.min(ui.step, STEPS.length || 1);
    loadLooked();
    started = true;
    render();
    lookAt(ui.step);
    presence = startPresence({
      boot, api, slug: B.slug, round: R.number, me: ME.id,
      where: () => ({ round: R.number, step: STEPS[(presenting ? presenter.state.n : ui.step) - 1]?.key }),
      onChange: renderAvatars,
      seen: () => { const p = looked.pending; looked.pending = {}; return p; },
      /* live refresh: the heartbeat's changed_at moving on means someone wrote; a server without it is polled */
      onBeat: r => {
        if (r.changed_at === undefined) { refresh(); return; }
        if (r.changed_at && r.changed_at > (lastChanged || '')) { refresh(); }
        lastChanged = r.changed_at;
      },
    });
    presence.start(B.viewers || []);
    loadBoards();
    if (ext.bar) { $('#extbar').innerHTML = ext.bar(host); }
    /* ?present=N opens the show where it was; fullscreen needs a key or a click, so it starts in the window */
    if (Q.has('present')) { present(clamp(+Q.get('present') || 1, 1, STEPS.length), false); }
    ext.start?.(host);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { refresh(); } });
  });
}
