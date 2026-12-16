import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mountAt, settle, ME } from './dom.mjs';

/*
 * เลื่อนดู (0.13.0): the default view. The options stacked in a column that scrolls as a page does, one screen each,
 * every option under a header that holds its trade-off; the panel holds only the answers. The board runs in linkedom.
 */
const URL_ = 'http://localhost/design/_workbench/index.html';
const frames = (key, list) => list.map(([hash, show, cap = '']) => ({ src: `screen.html?look=${key}${hash}`, show, cap }));
const ROUND = {
  number: 1, prints: {}, base_url: 'http://localhost/design/demo/',
  steps: [
    { key: 'look', title: 'หน้าตาแต่ละส่วน', group: 'ลูกค้า', sub: 'เลือกแบบที่อ่านง่าย', options: [
      { key: 'A', title: 'แยกการ์ด', trade: 'อ่านง่าย แต่ยาวกว่า', frames: frames('A', [['#', ['desktop']], ['#', ['phone']]]) },
      { key: 'B', title: 'แผ่นเดียว', trade: 'สั้น แต่แน่น', frames: frames('B', [['#', ['desktop']], ['#', ['phone']]]) },
      { key: 'C', title: 'มือถืออย่างเดียว', frames: frames('C', [['#', ['phone']]]) },
    ] },
    { key: 'next', title: 'ข้อสอง', options: [] },
  ],
};
const pin = (id, device = 'desktop', option = 'A') => ({ id, step: 'look', parent_id: null, item_id: null, user: ME, mine: true, body: `โน้ต ${id}`,
  pin: { option, device, src: `screen.html?look=${option}#`, x: 40, y: 30, text: '', box: null }, edit: null,
  created_at: '2026-12-15T09:00:00.000Z', updated_at: '2026-12-15T09:00:00.000Z', replies: [] });
async function mount(query, seed = {}) {
  const b = await mountAt({ url: `${URL_}?${query}`, seed: { rounds: [ROUND], ...seed } });
  b.scrolled = [];
  b.window.HTMLElement.prototype.scrollIntoView = function () { b.scrolled.push(this); };
  return b;
}
const click = (b, el) => { el.dispatchEvent(new b.window.Event('click', { bubbles: true })); return settle(); };
const key = (b, code, more = {}) => { b.window.document.body.dispatchEvent(Object.assign(new b.window.Event('keydown', { bubbles: true }), { key: code, code, ...more })); return settle(); };
const urlAfter = async b => { await new Promise(r => setTimeout(r, 200)); return new URLSearchParams(b.window.urls.at(-1)); };

test('เลื่อนดู is the default, with no mode in the URL: the step once at the top, a chip per option, each option under its own header', async () => {
  const b = await mount('step=1');
  assert.ok(b.$('#app').classList.contains('k-scrollv'));
  assert.ok(b.$('#canvas').classList.contains('scrollmode'));
  assert.equal(b.$('#board'), null, 'no pan-and-zoom board');
  assert.equal(b.$('#tools'), null, 'no drawing tool bar');
  assert.equal(b.$('.k-shead .kick').textContent, 'ลูกค้า');
  assert.equal(b.$('.k-shead h1').textContent, 'หน้าตาแต่ละส่วน');
  assert.equal(b.$('.k-shead .qsub').textContent, 'เลือกแบบที่อ่านง่าย');
  assert.deepEqual(b.$$('.k-jump [data-jumpopt]').map(x => x.textContent), ['A · แยกการ์ด', 'B · แผ่นเดียว', 'C · มือถืออย่างเดียว']);
  assert.deepEqual(b.$$('.k-sopt').map(s => s.dataset.key), ['A', 'B', 'C']);
  assert.deepEqual(b.$$('.k-sohead .tr').map(x => x.textContent), ['อ่านง่าย แต่ยาวกว่า', 'สั้น แต่แน่น'], 'the trade-off shows here only');
  assert.deepEqual(b.$$('.scr').map(s => `${s.dataset.option}:${s.dataset.device}`), ['A:desktop', 'B:desktop', 'C:phone'], 'one screen each; a phone-only one at 390');
  assert.ok(!b.$('#sopts').classList.contains('row'), 'stacked while any is wider than a phone');
  assert.equal((await urlAfter(b)).get('mode'), null);

  await click(b, b.$('[data-jumpopt="B"]'));
  assert.equal(b.scrolled.at(-1).dataset.key, 'B', 'a chip scrolls to its option');
});

test('the view menu leads with เลื่อนดู, marked new; เทียบแบบ is a click away and goes in the URL', async () => {
  const b = await mount('step=1');
  await click(b, b.$('#viewb'));
  const rows = b.$$('.k-ctx [data-vmode]');
  assert.equal(rows[0].dataset.vmode, 'scroll');
  assert.equal(rows[0].querySelector('.k-new').textContent, 'ใหม่');
  await click(b, b.$('.k-ctx [data-vmode="options"]'));
  assert.ok(b.$('#board') && !b.$('#scroll'));
  assert.equal((await urlAfter(b)).get('mode'), 'options');
  await click(b, b.$('#viewb'));
  await click(b, b.$('.k-ctx [data-vmode="scroll"]'));
  assert.ok(b.$('#scroll'));
  assert.equal((await urlAfter(b)).get('mode'), null);
});

test('on phone the options sit side by side', async () => {
  const b = await mount('step=1&dev=phone');
  assert.deepEqual(b.$$('.scr').map(s => `${s.dataset.option}:${s.dataset.device}`), ['A:phone', 'B:phone', 'C:phone']);
  assert.ok(b.$('#sopts').classList.contains('row'));
});

test('the panel holds only the answers: no title or words, chips without the trade-off, skip and comments stay', async () => {
  const b = await mount('step=1');
  const panel = b.$('#panel');
  assert.equal(panel.querySelector('h2'), null);
  assert.equal(panel.querySelector('.k-kicker'), null);
  assert.equal(panel.querySelector('.k-opt .tr'), null);
  assert.equal(panel.querySelector('.k-ph').textContent, 'คำตอบ');
  assert.deepEqual([...panel.querySelectorAll('.k-opt .lb')].map(x => x.textContent), ['แยกการ์ด', 'แผ่นเดียว', 'มือถืออย่างเดียว']);
  assert.ok(panel.querySelector('input[name="seen"]'), 'ข้ามข้อนี้');
  assert.ok(panel.querySelector('#ppane-comments'));
});

test('1–9 pick that option, as its เลือก does; ←/→ still change step', async () => {
  const b = await mount('step=1');
  await key(b, 'Digit2');
  assert.deepEqual(b.srv.db.picks.map(p => [p.step, p.options]), [['look', ['B']]]);
  assert.ok(b.$('.k-sopt[data-key="B"]').classList.contains('picked'));
  assert.ok(b.$('[data-jumpopt="B"]').classList.contains('on'), 'its chip too');
  await key(b, 'Digit2');
  assert.deepEqual(b.srv.db.picks[0].options, []);
  await key(b, 'Digit9');
  assert.deepEqual(b.srv.db.picks[0].options, [], 'no ninth option, nothing happens');
  await key(b, 'ArrowRight');
  assert.equal(b.$('.k-shead h1').textContent, 'ข้อสอง');
});

test('fitted, nothing goes in the URL; 100% (Shift 0) does, and opens at 1:1', async () => {
  const b = await mount('step=1');
  await key(b, 'Digit0', { shiftKey: true });
  assert.equal((await urlAfter(b)).get('scale'), '100');
  await key(b, 'Digit1', { shiftKey: true });
  assert.equal((await urlAfter(b)).get('scale'), null);
  const at = await mount('step=1&scale=100');
  assert.deepEqual(at.$$('.k-sbox > .vp').map(v => v.style.transform || ''), ['', '', ''], 'nothing scaled at 100%');
});

test('a comment clicked in the panel scrolls to its pin and opens it; a pin on another device brings that one up', async () => {
  const b = await mount('step=1', { comments: [pin(7), pin(8, 'phone')] });
  await settle();
  assert.deepEqual(b.$$('.pinmark').map(p => p.dataset.pin), ['7'], 'the phone pin is not on show at desktop');
  await click(b, b.$('#panel [data-cid="7"] .b'));
  assert.equal(b.scrolled.at(-1).dataset.pin, '7');
  assert.ok(b.$('.k-tpop'), 'its thread opens');

  await click(b, b.$('#panel [data-cid="8"] .b'));
  await settle();
  assert.deepEqual(b.$$('.scr').map(s => s.dataset.device), ['phone', 'phone', 'phone']);
  assert.equal(b.scrolled.at(-1).dataset.pin, '8');
  assert.equal(b.$('.k-tpop .k-cm').dataset.cid, '8');
});

test('frames move only under the จัดเรียง tool, in เทียบแบบ too', async () => {
  const down = (b, el) => el.dispatchEvent(Object.assign(new b.window.Event('pointerdown', { bubbles: true }), { button: 0, clientX: 10, clientY: 10, pointerId: 1 }));
  const b = await mount('step=1&mode=options');
  const head = b.$('#grps .grp-h');
  down(b, head);
  assert.ok(!head.closest('[data-lk]').classList.contains('lifting'), 'a press on a header with the hand pans');
  b.window.dispatchEvent(new b.window.Event('pointerup'));
  assert.ok(b.$('#tools [data-tool="arrange"]'), 'จัดเรียง is a tool');
  await key(b, 'KeyG');
  down(b, head);
  assert.ok(head.closest('[data-lk]').classList.contains('lifting'));
  b.window.dispatchEvent(new b.window.Event('pointerup'));
});
