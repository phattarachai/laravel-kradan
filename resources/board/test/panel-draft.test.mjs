import { test } from 'node:test';
import assert from 'node:assert/strict';
import { answersKey } from '../src/board/keep.js';
import { mountAt, settle, ME, OTHER } from './dom.mjs';

/* The board in linkedom (dom.mjs) (T192: the เขียนความเห็น box lost what was typed whenever a refresh found a change) */
async function mount({ seed = {}, ext } = {}) {
  const { srv, window, $ } = await mountAt({ seed, ext });
  return {
    srv, window, $,
    composer: () => $('#panel [data-compose=""] textarea'),
    type(ta, text, caret = text.length) { ta.focus(); ta.value = text; ta.setSelectionRange(caret, caret); },
    async pick(key) { const cb = $(`#panel input[name="pick"][value="${key}"]`); cb.checked = !cb.checked; cb.dispatchEvent(new window.Event('change', { bubbles: true })); await settle(); },
    /* back to the tab: what the board does on visibilitychange and on a heartbeat whose changed_at moved */
    async refresh() { document.dispatchEvent(new window.Event('visibilitychange')); await settle(); },
    /* a mouse press: down, the blur it causes, then up (where the release lands, if it reaches this page at all) */
    async press(el, { up = true } = {}) {
      el.dispatchEvent(new window.Event('pointerdown', { bubbles: true }));
      document.activeElement?.blur?.();
      if (up) { el.dispatchEvent(new window.Event('pointerup', { bubbles: true })); }
      await settle();
    },
    async key(k) { document.body.dispatchEvent(Object.assign(new window.Event('keydown', { bubbles: true }), { key: k, code: k })); await settle(); },
  };
}
const caret = ta => [ta.selectionStart, ta.selectionEnd];

test('typing in เขียนความเห็น survives a refresh that brings in someone else\'s pick: same box, text, focus and caret', async () => {
  const b = await mount();
  await b.pick('A');
  const ta = b.composer();
  b.type(ta, 'ปุ่มนี้เล็กไป', 4);
  b.srv.theyPick('b', ['B']);
  await b.refresh();
  const now = b.composer();
  assert.equal(now, ta, 'the box is not rebuilt while it is being typed in');
  assert.equal(now.value, 'ปุ่มนี้เล็กไป');
  assert.equal(document.activeElement, now);
  assert.deepEqual(caret(now), [4, 4]);

  /* typing stops: the panel catches up, and the draft goes with it */
  now.blur();
  await settle();
  assert.notEqual(b.composer(), ta, 'the panel re-rendered with the new answers');
  assert.equal(b.composer().value, 'ปุ่มนี้เล็กไป');
});

test('when the panel is rebuilt under the caret anyway, the box comes back focused with its caret and text', async () => {
  const b = await mount();
  const { createKeep } = await import('../src/board/keep.js');
  const keep = createKeep(), panel = b.$('#panel');
  const html = panel.innerHTML;
  b.type(b.composer(), 'ตัวหนังสือจางไป', 3);
  keep.save(panel, 'a');
  panel.innerHTML = html;
  const back = keep.restore(panel, 'a');
  assert.deepEqual(back, [b.composer()]);
  assert.equal(b.composer().value, 'ตัวหนังสือจางไป');
  assert.equal(document.activeElement, b.composer());
  assert.deepEqual(caret(b.composer()), [3, 3]);
  panel.innerHTML = html;
  keep.restore(panel, 'b');
  assert.equal(b.composer().value, '', 'another step\'s box is its own');
});

test('my own pick coming back from the store is not a change: the refresh leaves the panel alone', async () => {
  const b = await mount({ seed: { picks: [
    { step: 'a', user: ME, options: ['A'], seen: false, updated_at: '2026-10-28T09:00:00.000Z' },
    { step: 'b', user: OTHER, options: ['B'], seen: false, updated_at: '2026-10-28T09:01:00.000Z' },
  ] } });
  await b.pick('B');
  const hr = b.$('#panel .k-hr');
  await b.refresh();
  assert.equal(b.$('#panel .k-hr'), hr, 'no re-render');
  assert.equal(answersKey({ picks: [{ step: 'b', user: { id: 2 } }, { step: 'a', user: { id: 1 }, x: null }] }), answersKey({ picks: [{ step: 'a', user: { id: 1 } }, { step: 'b', user: { id: 2 } }] }));
});

test('typed, then left, then a pick: the draft is still there', async () => {
  const b = await mount();
  const ta = b.composer();
  b.type(ta, 'ขอสีเข้มกว่านี้');
  ta.blur();
  await b.pick('A');
  assert.notEqual(b.composer(), ta);
  assert.equal(b.composer().value, 'ขอสีเข้มกว่านี้');
  assert.notEqual(document.activeElement, b.composer(), 'focus is not pulled back');
});

test('a draft stays with its step: the next step starts empty, coming back brings it', async () => {
  const b = await mount();
  b.type(b.composer(), 'หน้าแรกยาวไป');
  b.composer().blur();
  await b.key('ArrowRight');
  assert.equal(b.$('#canvas h1').textContent, 'ตะกร้า');
  assert.equal(b.composer().value, '');
  await b.key('ArrowLeft');
  assert.equal(b.$('#canvas h1').textContent, 'หน้าแรก');
  assert.equal(b.composer().value, 'หน้าแรกยาวไป');
});

test('a sent comment does not come back into the box', async () => {
  const b = await mount();
  b.type(b.composer(), 'ส่งแล้ว');
  b.composer().closest('form').dispatchEvent(new b.window.Event('submit', { bubbles: true, cancelable: true }));
  await settle();
  assert.equal(b.composer().value, '');
  assert.match(b.$('#panel .k-thread').textContent, /ส่งแล้ว/);
});

test('an edit going on comes back after a re-render, with what was typed', async () => {
  const b = await mount({ seed: { comments: [{ id: 7, step: 'a', parent_id: null, item_id: null, user: ME, mine: true, body: 'เดิม', pin: null, edit: null, created_at: '2026-10-28T09:00:00.000Z', updated_at: '2026-10-28T09:00:00.000Z', replies: [] }] } });
  b.$('#panel [data-cedit="7"]').dispatchEvent(new b.window.Event('click', { bubbles: true }));
  const ta = b.$('#panel [data-editform="7"] textarea');
  b.type(ta, 'เดิม แก้แล้ว');
  ta.blur();
  await b.pick('A');
  assert.equal(b.$('#panel [data-editform="7"] textarea')?.value, 'เดิม แก้แล้ว');
});

test('a host\'s box (ภาพรวม) keeps what was typed before its own save, and later shows what the host has', async () => {
  let saved = 'ภาพรวมโอเค';
  const ext = { panelEnd: () => `<textarea data-wboverall data-keep="overall">${saved}</textarea>` };
  const b = await mount({ ext });
  const box = () => b.$('#panel [data-keep="overall"]');
  b.type(box(), 'ภาพรวมโอเค แต่', 5);
  await b.pick('A');
  assert.equal(box().value, 'ภาพรวมโอเค แต่');
  assert.equal(document.activeElement, box());
  assert.deepEqual(caret(box()), [5, 5]);

  /* its own save lands; from then on a render shows what the host has, not an old copy */
  saved = 'ภาพรวมโอเค แต่';
  box().blur();
  await b.pick('A');
  assert.equal(box().value, 'ภาพรวมโอเค แต่');
  saved = 'ใหม่จากที่อื่น';
  await b.pick('A');
  assert.equal(box().value, 'ใหม่จากที่อื่น');
});

/* a screen step (no options) that already holds something of mine needs no อ่านแล้ว tick */
const screenRound = { number: 1, prints: {}, steps: [{ key: 's', title: 'หน้าจอ', options: [], shots: [] }] };
const rowOf = b => b.$('[data-step="1"]');

test('a note on the canvas answers a screen step, so อ่านแล้ว is not asked for', async () => {
  const note = { id: 9, step: 's', kind: 'sticky', text: 'recent ไว้ทางขวา', x: 0, y: 0, user: { ...ME }, mine: true, created_at: '', updated_at: '', reply_count: 0 };
  const b = await mount({ seed: { rounds: [screenRound], items: [note] } });
  assert.ok(rowOf(b).classList.contains('done'));
  assert.equal(b.$('#panel input[name="seen"]'), null);
});

test('someone else\'s note leaves my screen step unanswered, with อ่านแล้ว still there', async () => {
  const note = { id: 9, step: 's', kind: 'sticky', text: 'ของนก', x: 0, y: 0, user: { ...OTHER }, created_at: '', updated_at: '', reply_count: 0 };
  const b = await mount({ seed: { rounds: [screenRound], items: [note] } });
  assert.ok(rowOf(b).classList.contains('todo'));
  assert.ok(b.$('#panel input[name="seen"]'));
});

test('อ่านแล้ว shows on a screen step until it has my comment, and stays on a question', async () => {
  const comment = { id: 5, step: 's', parent_id: null, item_id: null, user: { ...ME }, mine: true, body: 'ขอย้าย', pin: null, edit: null, created_at: '', updated_at: '', replies: [] };
  const bare = await mount({ seed: { rounds: [screenRound] } });
  assert.ok(bare.$('#panel input[name="seen"]'));
  const commented = await mount({ seed: { rounds: [screenRound], comments: [comment] } });
  assert.ok(rowOf(commented).classList.contains('done'));
  assert.equal(commented.$('#panel input[name="seen"]'), null);
  const question = await mount({ seed: { comments: [{ ...comment, step: 'a' }] } });
  assert.ok(question.$('#panel input[name="seen"]'), 'ข้ามข้อนี้ stays: a comment does not choose for a question');
});

/* T192 round 2: the workbench session's Chrome retry */
test('typed, a click on empty panel space, then a click on an option: the draft is kept', async () => {
  const b = await mount();
  const ta = b.composer();
  b.type(ta, 'ร่างสอง');
  await b.press(b.$('#panel .k-hr'));
  const opt = b.$('#panel input[name="pick"][value="B"]');
  await b.press(opt.closest('label'));
  opt.checked = true; opt.dispatchEvent(new b.window.Event('change', { bubbles: true }));
  await settle();
  assert.ok(b.$('#panel input[name="pick"][value="B"]').hasAttribute('checked'), 'B is picked');
  assert.equal(b.composer().value, 'ร่างสอง');
});

test('held stale while typing, then a click on empty panel space: the panel catches up', async () => {
  const b = await mount();
  b.type(b.composer(), 'ร่างสาม');
  b.srv.theyPick('a', ['B']);
  await b.refresh();
  const hr = b.$('#panel .k-hr');
  await b.press(b.$('#panel .k-hr'));
  assert.notEqual(b.$('#panel .k-hr'), hr, 'rendered with the new answers');
  assert.equal(b.composer().value, 'ร่างสาม');
});

test('held stale, then a press whose release never reaches the page (a frame, outside the window): it still catches up', async () => {
  const b = await mount();
  b.type(b.composer(), 'ร่างสี่');
  b.srv.theyPick('a', ['B']);
  await b.refresh();
  const hr = b.$('#panel .k-hr');
  await b.press(b.$('#panel .k-hr'), { up: false });
  await new Promise(r => setTimeout(r, 1100));
  assert.notEqual(b.$('#panel .k-hr'), hr);
  assert.equal(b.composer().value, 'ร่างสี่');
});

test('a reply being written stays when ตอบ is pressed again or the panel re-renders', async () => {
  const b = await mount({ seed: { multiUser: true, comments: [{ id: 7, step: 'a', parent_id: null, item_id: null, user: ME, mine: true, body: 'ปุ่มเล็กไป', pin: null, edit: null, created_at: '2026-10-28T09:00:00.000Z', updated_at: '2026-10-28T09:00:00.000Z', replies: [] }] } });
  const reply = () => b.$('#panel [data-reply="7"]').dispatchEvent(new b.window.Event('click', { bubbles: true }));
  reply();
  const ta = b.$('#panel [data-compose="7"] textarea');
  b.type(ta, 'ขยายเป็น 44');
  ta.dispatchEvent(new b.window.Event('input', { bubbles: true }));
  reply();
  assert.equal(b.$('#panel [data-compose="7"] textarea').value, 'ขยายเป็น 44', 'pressing ตอบ again keeps it');
  ta.blur();
  await b.pick('A');
  assert.equal(b.$('#panel [data-compose="7"] textarea')?.value, 'ขยายเป็น 44');
});
