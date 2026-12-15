import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mountAt, settle, ME } from './dom.mjs';

/*
 * ?host=pane (the board in the Claude desktop app's browser pane), pins that delete and edit in place, and the labels
 * an outside pointer reads on a frame. The board runs in linkedom (dom.mjs).
 */
const URL_ = 'http://localhost/design/_workbench/index.html';
const frames = (key, list) => list.map(([hash, show, cap = '']) => ({ src: `screen.html?look=${key}${hash}`, show, cap }));
const ROUND = {
  number: 1, prints: {}, base_url: 'http://localhost/design/demo/',
  steps: [
    { key: 'look', title: 'หน้าตาแต่ละส่วน', options: [
      { key: 'A', title: 'แยกการ์ด', frames: frames('A', [['#', ['desktop']], ['#', ['phone']], ['#at=money', ['phone'], 'ยอดเงิน']]) },
      { key: 'B', title: 'แผ่นเดียว', frames: frames('B', [['#', ['desktop']], ['#', ['phone']]]) },
    ] },
    { key: 'phone', title: 'บนมือถือ', options: [
      { key: 'A', title: 'ปุ่มล่าง', frames: frames('A', [['#m', ['phone']]]) },
      { key: 'B', title: 'ปุ่มบน', frames: frames('B', [['#m', ['phone']]]) },
    ] },
    { key: 'read', title: 'รวมแบบ', options: [] },
  ],
};
const pin = (id, x = 40) => ({ id, step: 'look', parent_id: null, item_id: null, user: ME, mine: true, body: `โน้ต ${id}`, pin: { option: 'A', device: 'desktop', src: 'screen.html?look=A#', x, y: 30, text: '', box: null }, edit: null, created_at: '2026-12-14T09:00:00.000Z', updated_at: '2026-12-14T09:00:00.000Z', replies: [] });
const mount = (query, seed = {}) => mountAt({ url: `${URL_}?${query}`, seed: { rounds: [ROUND], ...seed } });
const click = (b, el) => { el.dispatchEvent(new b.window.Event('click', { bubbles: true })); return settle(); };
const lastUrl = b => new URLSearchParams(b.window.urls.at(-1));

test('host=pane: the canvas alone, as side, panel and mini off, with no tool bar or copy; the pager, view and a way back stay', async () => {
  const b = await mount('step=1&host=pane');
  const app = b.$('#app');
  assert.ok(app.classList.contains('k-pane'));
  assert.ok(app.classList.contains('noside') && app.classList.contains('nopanel'));
  assert.ok(b.$('#scroll'), 'เลื่อนดู, the default');
  assert.equal(b.$('#tools'), null, 'no drawing tool bar');
  assert.equal(b.$('.k-bar [data-act="copy"]'), null, 'no copy button');
  assert.ok(b.$('#pos') && b.$('#viewb') && b.$('#fullb'));
  assert.equal(b.$$('.grp .pick').length, 2, 'เลือก stays on each option');
  /* the URL is written 150ms after the last change */
  await new Promise(r => setTimeout(r, 200));
  const q = lastUrl(b);
  assert.equal(q.get('host'), 'pane', 'kept in the URL, so a reload stays in pane mode');
  assert.deepEqual(['side', 'panel', 'mini', 'zoom', 'arr', 'mode'].map(k => q.get(k)), [null, null, null, null, null, null], 'pane mode stands for them');

  await click(b, b.$('#fullb'));
  const full = new URL(globalThis.location.href);
  assert.equal(full.searchParams.get('host'), null, 'the way back drops it');
  assert.equal(full.searchParams.get('step'), '1');
});

test('without host=pane the full board keeps its tool bar and copy in เทียบแบบ', async () => {
  const b = await mount('step=1&mode=options');
  assert.ok(!b.$('#app').classList.contains('k-pane'));
  assert.ok(b.$('#tools') && b.$('.k-bar [data-act="copy"]'));
  assert.equal(b.$('#fullb'), null);
  assert.equal(b.$$('figure.k-fr').length, 2, 'one screen per option at desktop, as in pane mode');
});

test('each option shows its screens for the device on show: desktop, or a phone-only screen at 390 marked so', async () => {
  const b = await mount('step=1&host=pane&mode=options');
  assert.deepEqual(b.$$('.scr').map(s => `${s.dataset.option}:${s.dataset.device}:${s.dataset.shot}`), ['A:desktop:1', 'B:desktop:1']);
  assert.ok(!b.$('#board').classList.contains('col'), 'in a row');

  const phone = await mount('step=2&host=pane');
  assert.deepEqual(phone.$$('.scr').map(s => `${s.dataset.option}:${s.dataset.device}`), ['A:phone', 'B:phone']);
  assert.equal(phone.$('figure.k-fr .dim').textContent, 'มือถือ 390', 'a step of phone screens opens on phone');
  /* at desktop, an option that only has a phone screen shows it at 390, not stretched to 1440 */
  const wide = await mount('step=2&host=pane&dev=desktop');
  assert.deepEqual(wide.$$('.scr').map(s => `${s.dataset.option}:${s.dataset.device}`), ['A:phone', 'B:phone']);
  assert.equal(wide.$('figure.k-fr .dim').textContent, 'มือถือ 390 · แบบนี้มีแต่จอมือถือ');

  /* picking phone in the view menu shows each option's phone screens */
  const both = await mount('step=1&host=pane&dev=phone');
  assert.deepEqual(both.$$('.scr').map(s => `${s.dataset.option}:${s.dataset.shot}`), ['A:2', 'A:3', 'B:2']);
});

test('every frame names its step, option and device for a pointer that can\'t see into it, and its iframe says the same', async () => {
  const b = await mount('step=1&host=pane');
  const scr = b.$('.scr');
  assert.equal(scr.getAttribute('aria-label'), 'ข้อ 1 · A แยกการ์ด · เดสก์ท็อป 1440');
  assert.deepEqual([scr.dataset.step, scr.dataset.option, scr.dataset.device], ['1', 'A', 'desktop']);
  assert.equal(scr.querySelector('iframe').title, scr.getAttribute('aria-label'));

  /* an option on show with several screens numbers them, or uses their caption */
  const both = await mount('step=1&host=pane&dev=phone');
  assert.deepEqual(both.$$('.scr').map(s => s.getAttribute('aria-label')),
    ['ข้อ 1 · A แยกการ์ด · มือถือ 390 · จอ 2', 'ข้อ 1 · A แยกการ์ด · มือถือ 390 · ยอดเงิน', 'ข้อ 1 · B แผ่นเดียว · มือถือ 390']);

  /* a step without options names itself */
  const read = await mount('step=3&host=pane');
  assert.equal(read.$('.scr').getAttribute('aria-label'), 'ข้อ 3 รวมแบบ · เดสก์ท็อป 1440');
});

test('pane mode puts ข้ามข้อนี้ or อ่านแล้ว under the question, since the panel is hidden', async () => {
  const b = await mount('step=3&host=pane');
  const btn = () => b.$('#canvas [data-seentoggle]');
  assert.equal(btn().textContent, 'อ่านแล้ว');
  await click(b, btn());
  assert.deepEqual(b.srv.db.picks.map(p => [p.step, p.seen]), [['read', true]]);
  assert.equal(btn().getAttribute('aria-pressed'), 'true');
  await click(b, btn());
  assert.deepEqual(b.srv.db.picks.map(p => [p.step, p.seen]), [['read', false]]);

  const pick = await mount('step=1&host=pane');
  assert.equal(pick.$('#canvas [data-seentoggle]').textContent, 'ข้ามข้อนี้');
  assert.equal((await mount('step=1')).$('#canvas [data-seentoggle]'), null, 'the full board keeps it in the panel');
});

test('a pin\'s × deletes it without opening it, mine only', async () => {
  const theirs = { ...pin(8, 90), id: 8, user: { id: 'u2', name: 'นก' }, mine: false };
  const b = await mount('step=1&host=pane', { comments: [pin(7), theirs] });
  await settle();
  assert.deepEqual(b.$$('.pinmark').map(p => p.dataset.pin), ['7', '8']);
  assert.ok(b.$('.pinmark[data-pin="7"] [data-pinx="7"]'));
  assert.equal(b.$('.pinmark[data-pin="8"] [data-pinx]'), null, 'no × on someone else\'s pin');
  await click(b, b.$('[data-pinx="7"]'));
  assert.equal(b.$('.k-tpop'), null, 'the thread did not open');
  assert.deepEqual(b.srv.db.comments.map(c => c.id), [8]);
  assert.deepEqual(b.$$('.pinmark').map(p => p.dataset.pin), ['8']);
});

test('my own comment edits in place in the pin\'s popover', async () => {
  const b = await mount('step=1&host=pane', { comments: [pin(7)] });
  await settle();
  await click(b, b.$('.pinmark[data-pin="7"]'));
  const pop = b.$('.k-tpop');
  assert.ok(pop, 'the thread opens next to the pin');
  await click(b, pop.querySelector('[data-cedit="7"]'));
  const ta = pop.querySelector('[data-editform="7"] textarea');
  assert.equal(ta.value, 'โน้ต 7');
  ta.value = 'ย้ายขึ้นไปบนสุด';
  ta.closest('form').dispatchEvent(new b.window.Event('submit', { bubbles: true, cancelable: true }));
  await settle();
  assert.equal(b.srv.db.comments[0].body, 'ย้ายขึ้นไปบนสุด');
  assert.equal(b.$('.k-tpop .k-cm .b').textContent, 'ย้ายขึ้นไปบนสุด', 'the popover shows the new text');
});
