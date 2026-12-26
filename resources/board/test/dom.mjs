/*
 * The board itself in linkedom, over a store that keeps its rows in id order the way the server does. linkedom has no
 * focus or caret and keeps a textarea's value in its text, so those are filled in here the way a browser has them.
 * Not a test file itself: panel-draft.test.mjs and pane.test.mjs mount the board through it.
 */
import { parseHTML } from 'linkedom';

/* window.location: a URL whose href takes a relative address, as a browser's does */
function place(url) {
  let u = new URL(url);
  return {
    get href() { return u.href; }, set href(v) { u = new URL(v, u); },
    get search() { return u.search; }, get origin() { return u.origin; }, get pathname() { return u.pathname; }, get hash() { return u.hash; },
    reload() {},
  };
}

/* a fresh document at `url` (its query is the board's view); `window.urls` collects what the board writes there */
export function browser(url = 'http://localhost/kradan/b/demo') {
  const { window, document } = parseHTML('<!doctype html><html><body><div id="kradan"></div></body></html>');
  let active = null;
  const ev = (type, related) => Object.assign(new window.Event(type, { bubbles: true }), { relatedTarget: related });
  const H = window.HTMLElement.prototype;
  H.focus = function () { if (active === this) { return; } const prev = active; active = this; prev?.dispatchEvent(ev('focusout', this)); };
  H.blur = function () { if (active !== this) { return; } active = null; this.dispatchEvent(ev('focusout', null)); };
  Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
  Object.defineProperty(document, 'activeElement', { get: () => (active?.isConnected ? active : document.body), configurable: true });
  const T = window.HTMLTextAreaElement.prototype;
  const own = (el, k, d) => (Object.hasOwn(el, k) ? el[k] : d);
  Object.defineProperties(T, {
    value: { get() { return own(this, '_v', this.textContent); }, set(v) { this._v = String(v); this._sel = [this._v.length, this._v.length, 'none']; }, configurable: true },
    defaultValue: { get() { return this.textContent; }, configurable: true },
    selectionStart: { get() { return own(this, '_sel', [this.value.length])[0]; }, configurable: true },
    selectionEnd: { get() { return own(this, '_sel', [0, this.value.length])[1]; }, configurable: true },
    selectionDirection: { get() { return own(this, '_sel', [0, 0, 'none'])[2]; }, configurable: true },
  });
  T.setSelectionRange = function (s, e, d = 'none') { this._sel = [s, e, d]; };

  const ls = new Map();
  window.urls = [];
  /* the heartbeat's timers don't keep the test running */
  const every = globalThis.realSetInterval ??= setInterval;
  Object.assign(globalThis, {
    setInterval: (f, ms) => { const h = every(f, ms); h.unref?.(); return h; },
    window, document, Event: window.Event, innerWidth: 1400, innerHeight: 900,
    getComputedStyle: () => ({}), requestAnimationFrame: f => setTimeout(f, 0), cancelAnimationFrame: () => {},
    matchMedia: () => ({ matches: false, addEventListener() {} }), ResizeObserver: class { observe() {} disconnect() {} },
    localStorage: { getItem: k => ls.get(k) ?? null, setItem: (k, v) => ls.set(k, String(v)), removeItem: k => ls.delete(k) },
    history: { replaceState: (s, title, u) => window.urls.push(u), pushState() {} },
    location: place(url),
    addEventListener: window.addEventListener.bind(window), removeEventListener: window.removeEventListener.bind(window),
  });
  Object.defineProperty(globalThis, 'navigator', { value: { platform: 'MacIntel' }, configurable: true });
  return window;
}

export const ME = { id: 'u1', name: 'ภัทร', avatar: null };
export const OTHER = { id: 'u2', name: 'นก', avatar: null };
export const opts = [{ key: 'A', label: 'แบบ A' }, { key: 'B', label: 'แบบ B' }];
export const ROUND = { number: 1, prints: {}, steps: [{ key: 'a', title: 'หน้าแรก', options: opts, shots: [] }, { key: 'b', title: 'ตะกร้า', options: opts, shots: [] }] };

/* the server: rows in id order, a pick updated in place, its own shape on every answer */
export function server(seed = {}) {
  const { multiUser, caps, attach, ...rows } = seed;
  const db = { picks: [], comments: [], ...structuredClone(rows) };
  let id = 100;
  const at = () => new Date(Date.UTC(2026, 9, 28, 10, 0, id)).toISOString();
  const pickOf = (step, user, body) => ({ step, user: { ...user }, options: body.options, seen: !!body.seen, updated_at: at() });
  return {
    db,
    /* someone else's write, straight into the store */
    theyPick(step, options) { id++; const i = db.picks.findIndex(p => p.step === step && p.user.id === OTHER.id); const p = pickOf(step, OTHER, { options }); if (i < 0) { db.picks.push(p); } else { db.picks[i] = p; } },
    store: {
      caps: { multiUser: !!seed.multiUser, presence: false, decide: false, ...caps },
      ...(attach ? { attach } : {}),
      frames: { load: () => setTimeout(() => window.dispatchEvent(Object.assign(new window.Event('message'), { source: undefined, origin: 'null', data: { kradan: 1, type: 'ready', steps: null } })), 0) },
      board: async () => ({ slug: 'demo', title: 'Demo', status: 'open', current: 1, rounds: [ROUND], viewers: [], items: [], ...structuredClone(db) }),
      boards: async () => [],
      heartbeat: async () => ({}),
      pick: async (slug, round, step, body) => {
        id++;
        const i = db.picks.findIndex(p => p.step === step && p.user.id === ME.id);
        const p = pickOf(step, ME, body);
        if (i < 0) { db.picks.push(p); } else { db.picks[i] = p; }
        return { picks: structuredClone(db.picks.filter(x => x.step === step)) };
      },
      comment: async (slug, round, body) => {
        const c = { id: ++id, step: body.step, parent_id: body.parent_id ?? null, item_id: null, user: { ...ME }, mine: true, body: body.body, ...(body.files ? { files: body.files } : {}), pin: body.pin ?? null, edit: null, created_at: at(), updated_at: at(), replies: [] };
        db.comments.push(c);
        return structuredClone(c);
      },
      editComment: async (cid, text) => { const c = db.comments.find(x => x.id === cid); c.body = text; c.updated_at = at(); return structuredClone(c); },
      deleteComment: async cid => { db.comments = db.comments.filter(x => x.id !== cid); return null; },
    },
  };
}

export const settle = () => new Promise(r => setTimeout(r, 30));

/* the board mounted over server(seed) at `url`, `local` in localStorage; `$`/`$$` query its document */
export async function mountAt({ seed = {}, ext, url, local = {} } = {}) {
  const window = browser(url);
  /* what this viewer's localStorage already holds, as after an earlier visit */
  Object.entries(local).forEach(([k, v]) => localStorage.setItem(k, v));
  const { mountBoard } = await import('../src/board/board.js');
  const srv = server(seed);
  mountBoard({ page: 'board', user: ME, board: await srv.store.board(), presence: { mode: 'off' }, routes: {} }, document.getElementById('kradan'), { store: srv.store, ext });
  await settle();
  return { srv, window, $: s => document.querySelector(s), $$: s => [...document.querySelectorAll(s)] };
}
