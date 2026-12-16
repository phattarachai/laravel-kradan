import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mountAt, settle } from './dom.mjs';
import { FIT_MAX, anchorScroll, frameScale, parseScale, stepZoom, toPage, toScreen, wheelZoom, zoomLabel } from '../src/board/zoom.js';

/*
 * เลื่อนดู's zoom (0.14.0): fitted to the column's width, up to 2× (a 1440 screen fills a wide window instead of
 * sitting at 100% beside an empty strip), or a step from 50% to 200%. Only the screens scale. The pure part is
 * zoom.js; the board runs in linkedom with the column's width stubbed.
 */

test('fitting the width scales a screen up to the column, never past 2×, and down when the column is narrower', () => {
  assert.equal(frameScale({ avail: 2163, w: 1442 }), 1.5);
  assert.equal(frameScale({ avail: 721, w: 1442 }), 0.5);
  assert.equal(frameScale({ avail: 5000, w: 1442 }), FIT_MAX);
  assert.equal(frameScale({ avail: 2000, w: 414, grow: false }), 1, 'a phone side by side stays at 1');
  assert.equal(frameScale({ avail: 300, w: 414, grow: false }), 300 / 414, 'and still shrinks');
  assert.equal(frameScale({ avail: 0, w: 1442 }), 1, 'no column measured yet');
  assert.equal(frameScale({ scale: '125', avail: 721, w: 1442 }), 1.25, 'a zoom is the same for every screen');
  assert.equal(frameScale({ scale: '75', avail: 5000, w: 414, grow: false }), 0.75);
});

test('the steps in and out, from a step or from a fitted scale in between', () => {
  assert.equal(stepZoom(100, 1), 125);
  assert.equal(stepZoom(125, 1), 150);
  assert.equal(stepZoom(150, 1), 200);
  assert.equal(stepZoom(200, 1), 200);
  assert.equal(stepZoom(100, -1), 75);
  assert.equal(stepZoom(50, -1), 50);
  assert.equal(stepZoom(111, 1), 125);
  assert.equal(stepZoom(111, -1), 100);
  assert.equal(stepZoom(124.6, 1), 150, 'a fitted 124.6% reads as 125');
});

test('⌘ + wheel zooms smoothly within 50–200%; the URL and localStorage hold a percent or nothing', () => {
  assert.equal(wheelZoom(100, -10), 111);
  assert.equal(wheelZoom(100, 10), 90);
  assert.equal(wheelZoom(190, -100), 200);
  assert.equal(wheelZoom(60, 100), 50);
  assert.equal(parseScale(null), null);
  assert.equal(parseScale('fit'), null);
  assert.equal(parseScale('150'), '150');
  assert.equal(parseScale('900'), '200');
  assert.equal(parseScale('10'), '50');
  assert.equal(parseScale('abc'), null);
  assert.equal(zoomLabel('fit', 111.4, 'พอดี'), 'พอดี 111%');
  assert.equal(zoomLabel('150', 150, 'พอดี'), '150%');
});

test('a zoom keeps the point being read at the top of the view', () => {
  /* 600px into a screen at 1× that starts at 200: at 2× the screen starts at 260 and the same point is 1200 into it */
  assert.equal(anchorScroll({ top: 800, box: 200, box2: 260, s1: 1, s2: 2 }), 1460);
  assert.equal(anchorScroll({ top: 800, box: 200, box2: 200, s1: 1.5, s2: 0.75 }), 500);
  /* on the option's header, above its screen: the same pixel above the screen */
  assert.equal(anchorScroll({ top: 150, box: 200, box2: 260, s1: 1, s2: 2 }), 210);
  assert.equal(anchorScroll({ top: 0, box: 20, box2: 10, s1: 1, s2: 2 }), 0);
});

test('a point on screen and the same point on the page agree at 0.5, 1 and 1.5', () => {
  const rect = { left: 100, top: 50 };
  for (const s of [0.5, 1, 1.5]) {
    const p = toScreen(300, 120, rect, s);
    assert.deepEqual(toPage(p.x, p.y, rect, s), { x: 300, y: 120 }, `at ${s}`);
  }
  assert.deepEqual(toScreen(300, 120, rect, 1.5), { x: 550, y: 230 });
});

/* ---------- the board ---------- */
const URL_ = 'http://localhost/design/_workbench/index.html';
const frames = (key, list) => list.map(([hash, show]) => ({ src: `screen.html?look=${key}${hash}`, show, cap: '' }));
const ROUND = {
  number: 1, prints: {}, base_url: 'http://localhost/design/demo/',
  steps: [
    { key: 'look', title: 'หน้ารายการ', options: [
      { key: 'A', title: 'ตาราง', frames: frames('A', [['#', ['desktop']], ['#', ['phone']]]) },
      { key: 'B', title: 'การ์ด', frames: frames('B', [['#', ['desktop']], ['#', ['phone']]]) },
      { key: 'C', title: 'มือถืออย่างเดียว', frames: frames('C', [['#', ['phone']]]) },
    ] },
    { key: 'next', title: 'ข้อสอง', options: [] },
  ],
};
const PAD = 36, DESK = 1442;
/* the column `col` wide (#scroll is that plus its padding), every frame's window answering `hit`, and each screen
   drawn at (100, 50) */
async function mount(query, { col = DESK, local = {} } = {}) {
  const b = await mountAt({ url: `${URL_}?${query}`, seed: { rounds: [ROUND] }, local });
  const W = b.window, H = W.HTMLElement.prototype;
  b.col = col;
  Object.defineProperty(H, 'clientWidth', { get() { return this.id === 'scroll' ? b.col + PAD * 2 : 0; }, configurable: true });
  H.getBoundingClientRect = function () { const at = this.matches?.('.scr, iframe'); return { left: at ? 100 : 0, top: at ? 50 : 0, right: 0, bottom: 0, width: 0, height: 0 }; };
  const wins = new WeakMap();
  b.send = (win, data) => W.dispatchEvent(Object.assign(new W.Event('message'), { source: win, origin: 'null', data: { kradan: 1, ...data } }));
  Object.defineProperty(W.HTMLIFrameElement.prototype, 'contentWindow', { configurable: true, get() {
    if (!wins.has(this)) { wins.set(this, { postMessage(m) { if (m.id !== undefined) { setTimeout(() => b.send(this, { re: m.id, type: m.type, text: '' }), 0); } } }); }
    return wins.get(this);
  } });
  /* to a step and back, so the frames are made again with these in place */
  await key(b, 'ArrowRight');
  await key(b, 'ArrowLeft');
  return b;
}
const key = (b, code, more = {}) => { b.window.document.body.dispatchEvent(Object.assign(new b.window.Event('keydown', { bubbles: true }), { key: code, code, ...more })); return settle(); };
const click = (b, el) => { el.dispatchEvent(new b.window.Event('click', { bubbles: true })); return settle(); };
const urlAfter = async b => { await new Promise(r => setTimeout(r, 200)); return new URLSearchParams(b.window.urls.at(-1)); };
const scales = b => b.$$('.k-sbox > .vp').map(v => v.style.transform || '');
const pct = b => b.$('#zpct').textContent;

test('fitted is the default: a 1440 screen grows to a wide column; the phone-only screen stays at 1; nothing in the URL', async () => {
  const b = await mount('step=1', { col: DESK * 1.5 });
  assert.deepEqual(scales(b), ['scale(1.5)', 'scale(1.5)', '']);
  assert.equal(b.$('.scr[data-option="A"]').closest('.k-sbox').style.width, `${DESK * 1.5}px`);
  assert.equal(pct(b), 'พอดี 150%');
  assert.equal(b.$('#fitb').getAttribute('aria-pressed'), 'true');
  assert.equal((await urlAfter(b)).get('scale'), null);
  assert.equal(b.$('.k-scol').style.width, '', 'it fits: nothing to scroll sideways');
});

test('a column narrower than the screen shrinks it, as before', async () => {
  const b = await mount('step=1', { col: DESK / 2 });
  assert.deepEqual(scales(b), ['scale(0.5)', 'scale(0.5)', ''], 'the phone-only screen still fits at 1');
  assert.equal(pct(b), 'พอดี 50%');
});

test('phones side by side stay at 1 when fitted, and scale with a zoom', async () => {
  const b = await mount('step=1&dev=phone', { col: 2000 });
  assert.ok(b.$('#sopts').classList.contains('row'));
  assert.deepEqual(scales(b), ['', '', '']);
  await key(b, 'Equal');
  assert.deepEqual(scales(b), ['scale(1.25)', 'scale(1.25)', 'scale(1.25)']);
  assert.equal(b.$('.k-sopt').style.width, `${Math.round(414 * 1.25)}px`, 'each option as wide as its phone');
});

test('- and = step the zoom, Shift 0 is 100% and Shift 1 fits again; each goes in the URL and this viewer\'s localStorage', async () => {
  const b = await mount('step=1', { col: 1600 });
  assert.equal(pct(b), 'พอดี 111%');
  await key(b, 'Equal');
  assert.equal(pct(b), '125%');
  assert.equal((await urlAfter(b)).get('scale'), '125');
  assert.equal(b.window.localStorage.getItem('kradan:scroll-scale'), '"125"');
  await key(b, 'Equal', { key: '+', shiftKey: true });
  assert.equal(pct(b), '150%');
  await key(b, 'Minus');
  await key(b, 'Minus');
  await key(b, 'Minus');
  assert.equal(pct(b), '75%');
  assert.deepEqual(scales(b), ['scale(0.75)', 'scale(0.75)', 'scale(0.75)']);
  await key(b, 'Digit0', { shiftKey: true });
  assert.equal(pct(b), '100%');
  assert.deepEqual(scales(b), ['', '', '']);
  await key(b, 'Digit1', { shiftKey: true });
  assert.equal(pct(b), 'พอดี 111%');
  assert.equal((await urlAfter(b)).get('scale'), null);
  assert.equal(b.window.localStorage.getItem('kradan:scroll-scale'), '"fit"');
  assert.deepEqual(b.srv.db.picks, [], 'Shift 1 fits; it doesn\'t pick option 1');
});

test('the −/+ buttons step it too, and the % opens a menu: พอดีความกว้าง and 50–200', async () => {
  const b = await mount('step=1', { col: 1600 });
  await click(b, b.$('[data-act="zout"]'));
  assert.equal(pct(b), '100%');
  await click(b, b.$('[data-act="zin"]'));
  assert.equal(pct(b), '125%');
  await click(b, b.$('#zpct'));
  const rows = b.$$('.k-zmenu [data-zoom]');
  assert.deepEqual(rows.map(r => r.dataset.zoom), ['fit', '50', '75', '100', '125', '150', '200']);
  assert.ok(rows[0].textContent.includes('พอดีความกว้าง'));
  assert.ok(b.$('.k-zmenu [data-zoom="125"]').classList.contains('on'));
  await click(b, b.$('.k-zmenu [data-zoom="200"]'));
  assert.equal(b.$('.k-zmenu'), null, 'a choice closes it');
  assert.equal(pct(b), '200%');
  assert.equal((await urlAfter(b)).get('scale'), '200');
  await click(b, b.$('#zpct'));
  await click(b, b.$('.k-zmenu [data-zoom="fit"]'));
  assert.equal(pct(b), 'พอดี 111%');
});

test('wider than the column, the column scrolls sideways and the headers keep the column\'s width', async () => {
  const b = await mount('step=1&scale=200', { col: 1000 });
  assert.equal(b.$('.k-scol').style.width, `${DESK * 2 + PAD * 2}px`);
  assert.equal(b.$('#scroll').style.getPropertyValue('--colw'), '1000px');
  assert.equal(b.$('#scroll').style.getPropertyValue('--cpad'), `${PAD}px`);
});

test('⌘ + wheel over the column zooms; a plain wheel scrolls it', async () => {
  const b = await mount('step=1', { col: 1600 });
  const wheel = more => b.$('.k-sohead').dispatchEvent(Object.assign(new b.window.Event('wheel', { bubbles: true, cancelable: true }), { deltaX: 0, ...more }));
  wheel({ deltaY: 40 });
  assert.equal(pct(b), 'พอดี 111%');
  wheel({ deltaY: -10, ctrlKey: true });
  assert.equal(pct(b), `${Math.round(111.0957 * Math.exp(0.1))}%`);
  wheel({ deltaY: -400, metaKey: true });
  assert.equal(pct(b), '200%');
  /* and from inside a frame, where the agent sends it */
  b.send(b.$('.scr[data-option="A"] iframe').contentWindow, { type: 'wheel', x: 0, y: 0, dx: 0, dy: 400, zoom: true });
  assert.equal(pct(b), '50%');
});

test('the URL wins over localStorage; with none, the viewer\'s last zoom opens', async () => {
  const last = await mount('step=1', { col: 1600, local: { 'kradan:scroll-scale': '"150"' } });
  assert.equal(pct(last), '150%');
  assert.equal((await urlAfter(last)).get('scale'), '150');
  const url = await mount('step=1&scale=75', { col: 1600, local: { 'kradan:scroll-scale': '"150"' } });
  assert.equal(pct(url), '75%');
  const old = await mount('step=1&scale=100', { col: 1600 });
  assert.equal(pct(old), '100%', '0.13.0\'s scale=100 still opens 1:1');
});

test('zoom keys from inside a frame work as on the board; Shift 1 there no longer picks option 1', async () => {
  const b = await mount('step=1', { col: 1600 });
  const win = b.$('.scr[data-option="A"] iframe').contentWindow;
  b.send(win, { type: 'key', code: 'Equal', key: '=' });
  assert.equal(pct(b), '125%');
  b.send(win, { type: 'key', code: 'Digit1', key: '!', shift: true });
  assert.equal(pct(b), 'พอดี 111%');
  b.send(win, { type: 'key', code: 'Digit0', key: ')', shift: true });
  assert.equal(pct(b), '100%');
  await settle();
  assert.deepEqual(b.srv.db.picks, []);
});

for (const [s, query, col] of [[0.5, 'step=1', DESK / 2], [1, 'step=1&scale=100', 2000], [1.5, 'step=1', DESK * 1.5]]) {
  test(`a right-click pin lands where it was clicked at ${s}×, and shows there`, async () => {
    const b = await mount(query, { col });
    assert.equal(b.$('.scr[data-option="A"] iframe').closest('.vp').style.transform, s === 1 ? '' : `scale(${s})`);
    b.send(b.$('.scr[data-option="A"] iframe').contentWindow, { type: 'contextmenu', x: 300, y: 120 });
    await settle();
    const pop = b.$('.k-pop');
    assert.ok(pop, 'the note opens');
    pop.querySelector('textarea').value = 'ตรงนี้';
    await click(b, pop.querySelector('[data-ok]'));
    await settle();
    const c = b.srv.db.comments.at(-1);
    assert.deepEqual([c.pin.option, c.pin.device, c.pin.x, c.pin.y], ['A', 'desktop', 300, 120]);
    const mark = b.$('.scr[data-option="A"] .pinmark');
    assert.ok(mark, 'its pin shows on the screen');
    assert.deepEqual([mark.style.left, mark.style.top], ['300px', '120px'], 'in page pixels, which the screen\'s scale carries');
  });
}
