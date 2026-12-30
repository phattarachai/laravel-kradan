import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mountAt, settle } from './dom.mjs';
import { wantsFiles, filesHtml } from '../src/board/files.js';

/*
 * The workbench's own cut of the board (0.15.0): few tools, and a paste anywhere lands on a comment. The flags are the
 * host's (ext.tools, ext.tweaks, ext.scrollPin, caps.commentFiles); without them the board is as it was.
 */
const URL_ = 'http://localhost/design/_workbench/index.html';
const EXT = { tools: ['hand', 'use', 'arrange', 'pin'], tweaks: false, scrollPin: true };
const frame = key => [{ src: `screen.html?look=${key}`, show: ['desktop'], cap: '' }];
const ROUND = { number: 1, prints: {}, base_url: 'http://localhost/design/demo/', steps: [
  { key: 'a', title: 'หน้าแรก', options: [{ key: 'A', title: 'แบบ A', frames: frame('A') }, { key: 'B', title: 'แบบ B', frames: frame('B') }],
    tweaks: [{ key: 'accent', label: 'สีหลัก', type: 'color', options: ['#111111', '#222222'], default: '#111111', apply: 'var:--accent' }] },
  { key: 'b', title: 'ตะกร้า', options: [{ key: 'A', title: 'แบบ A', frames: frame('A') }] },
] };
const png = (name = 'shot.png') => new File(['x'], name, { type: 'image/png' });
const saved = f => ({ name: f.name, type: f.type, size: f.size, url: `/design/demo/attachments/${f.name}`, path: `attachments/${f.name}` });
async function mount(query = 'step=1', { attach = async f => saved(f), ext = EXT, seed = {} } = {}) {
  let host;
  const b = await mountAt({ url: `${URL_}?${query}`, ext: { ...ext, start: h => { host = h; } }, seed: { rounds: [ROUND], caps: { commentFiles: true }, attach, ...seed } });
  return { ...b, host: () => host, box: () => b.$('#ppane-comments [data-compose=""]'), chips: () => b.$$('#ppane-comments [data-files] .k-file').length };
}
const fire = (b, el, type, more = {}) => { const e = Object.assign(new b.window.Event(type, { bubbles: true, cancelable: true }), more); el.dispatchEvent(e); return e; };
const paste = async (b, { files = [], text = '', on = document.body } = {}) => { const e = fire(b, on, 'paste', { clipboardData: { files, getData: () => text } }); await settle(); return e; };
const submit = async (b, form) => { fire(b, form, 'submit'); await settle(); };

test('a paste with nothing focused goes to the comment box of the step, and is sent with its words', async () => {
  const b = await mount();
  await paste(b, { files: [png()] });
  assert.equal(b.chips(), 1);
  b.box().querySelector('textarea').value = 'แบบนี้';
  await submit(b, b.box());
  assert.deepEqual(b.srv.db.comments.map(c => [c.step, c.body, c.files.map(f => f.path)]), [['a', 'แบบนี้', ['attachments/shot.png']]]);
  assert.equal(b.chips(), 0, 'the box is empty again');
  assert.equal(b.$$('.k-cm .k-files img').length, 1, 'the picture shows under the comment');
});

test('a paste inside the comment box attaches a picture, and leaves words to the browser', async () => {
  const b = await mount();
  const ta = b.box().querySelector('textarea');
  ta.focus();
  assert.equal((await paste(b, { files: [png()], on: ta })).defaultPrevented, true);
  assert.equal(b.chips(), 1);
  assert.equal((await paste(b, { text: 'คำที่ก๊อปมา', on: ta })).defaultPrevented, false);
  assert.equal((await paste(b, { files: [png()], text: 'A1\tB1', on: ta })).defaultPrevented, false, 'a spreadsheet cell brings its picture along: the words win');
  assert.equal(b.chips(), 1);
});

test('a picture alone is a comment; × takes it back first', async () => {
  const b = await mount();
  await paste(b, { files: [png('a.png'), png('b.png')] });
  assert.equal(b.chips(), 2);
  fire(b, b.$('#ppane-comments [data-filex]'), 'click');
  await settle();
  assert.equal(b.chips(), 1);
  await submit(b, b.box());
  assert.deepEqual(b.srv.db.comments.map(c => [c.body, c.files.map(f => f.name)]), [['', ['b.png']]]);
});

test('sending waits for an upload still on its way; one that fails is dropped and said so', async () => {
  let up;
  const b = await mount('step=1', { attach: f => new Promise((ok, no) => { up = { ok: () => ok(saved(f)), no }; }) });
  await paste(b, { files: [png()] });
  assert.ok(b.$('#ppane-comments .k-file.pending'));
  await submit(b, b.box());
  assert.equal(b.srv.db.comments.length, 0);
  up.ok();
  await settle();
  assert.equal(b.srv.db.comments.length, 1);
  await paste(b, { files: [png('big.png')] });
  up.no(new Error('413'));
  await settle();
  assert.equal(b.chips(), 0);
});

test('words pasted outside a field land in the comment box; with the panel hidden a note on the step opens', async () => {
  const b = await mount();
  await paste(b, { text: 'ข้อความ' });
  assert.equal(b.box().querySelector('textarea').value, 'ข้อความ');
  const off = await mount('step=1&panel=off');
  await paste(off, { files: [png()] });
  assert.equal(off.$$('.k-pop [data-files] .k-file').length, 1);
  fire(off, off.$('.k-pop [data-ok]'), 'click');
  await settle();
  assert.deepEqual(off.srv.db.comments.map(c => [c.step, c.pin, c.files.length]), [['a', null, 1]]);
});

test('what is typed or attached but not added yet goes with the review, on its own step, once', async () => {
  const b = await mount();
  b.box().querySelector('textarea').value = 'ค้างอยู่';
  fire(b, b.box().querySelector('textarea'), 'input');
  b.host().go(2);
  await settle();
  await paste(b, { files: [png()] });
  await b.host().flush();
  await b.host().flush();
  assert.deepEqual(b.srv.db.comments.map(c => [c.step, c.body, (c.files || []).length]).sort(), [['a', 'ค้างอยู่', 0], ['b', '', 1]]);
});

test('the workbench keeps four tools, no colour or undo, no ปรับ, no ภาพวาด tab', async () => {
  const b = await mount('step=1&mode=options');
  assert.deepEqual(b.$$('#tools [data-tool]').map(x => x.dataset.tool), EXT.tools);
  assert.equal(b.$$('#tools button').length, 4);
  assert.equal(b.$('[data-tweaks], [data-ptab]'), null);
  fire(b, document.body, 'keydown', { key: 'p', code: 'KeyP' });
  await settle();
  assert.equal(b.$('#tools [aria-pressed="true"]').dataset.tool, 'hand', 'a removed tool has no key');
});

test('เลื่อนดู has กดในจอ and ปักโน้ต; C and Esc switch them', async () => {
  const b = await mount();
  assert.deepEqual(b.$$('#tools [data-tool]').map(x => x.dataset.tool), ['hand', 'pin']);
  fire(b, document.body, 'keydown', { key: 'c', code: 'KeyC' });
  await settle();
  assert.ok(b.$('#canvas').classList.contains('tool-pin'));
  fire(b, document.body, 'keydown', { key: 'Escape', code: 'Escape' });
  await settle();
  assert.ok(!b.$('#canvas').classList.contains('tool-pin'));
});

test('without the flags the board is as it was: every tool, ปรับ, two tabs, no file slot', async () => {
  const b = await mount('step=1&mode=options', { ext: {}, seed: { caps: {} } });
  assert.equal(b.$$('#tools [data-tool]').length, 12);
  assert.equal(b.$$('[data-ptab]').length, 2);
  assert.equal(b.$$('[data-files]').length, 0);
  const s = await mount('step=1', { ext: {}, seed: { caps: {} } });
  assert.equal(s.$('#tools'), null);
});

test('wantsFiles: a file copied in Finder brings its name as text and is still a file; filesHtml escapes names', () => {
  assert.equal(wantsFiles([png('a.png')], 'a.png', true), true);
  assert.equal(wantsFiles([png()], '', true), true);
  assert.equal(wantsFiles([], 'คำ', false), false);
  assert.match(filesHtml([{ name: '<b>.pdf', type: 'application/pdf', url: '/x' }]), /&lt;b&gt;\.pdf/);
  assert.equal(filesHtml([]), '');
});
