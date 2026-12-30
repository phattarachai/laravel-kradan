import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DOMParser } from 'linkedom';
import { LocalStore } from '../src/workbench/local-store.js';
import { upgrade, fromReviewJson, reviewJson, syncNotes } from '../src/workbench/state.js';
import { createExt, inboxBases, workbenchApi } from '../src/workbench/ext.js';
import { srcHash, stamp, behindLine } from '../stamp.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DESIGN = path.join(HERE, '../dev/design');
const ROOT = path.resolve(HERE, '../../..');
const BASE = 'http://localhost/design/';
const PAGE = `${BASE}2610-90-wb-demo/index.html`;
const KEY = 'wb:/design/2610-90-wb-demo/index.html:Workbench demo รอบ 2';

/* the fixture design folder over a fake fetch, and localStorage as a Map; `files` adds or replaces files by URL */
function env(seed = {}, more = {}, files = new Map()) {
  const map = new Map(Object.entries(seed).map(([k, v]) => [k, JSON.stringify(v)]));
  const storage = { getItem: k => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)) };
  const fetch = async u => {
    if (files.has(String(u))) { const body = files.get(String(u)); return { ok: true, status: 200, text: async () => body, json: async () => JSON.parse(body) }; }
    const rel = decodeURIComponent(new URL(u).pathname.replace('/design/', ''));
    const file = path.join(DESIGN, rel);
    const ok = fs.existsSync(file) && fs.statSync(file).isFile();
    return { ok, status: ok ? 200 : 404, text: async () => (ok ? fs.readFileSync(file, 'utf8') : ''), json: async () => JSON.parse(fs.readFileSync(file, 'utf8')) };
  };
  const store = LocalStore({ page: PAGE, storage, fetch, parse: html => new DOMParser().parseFromString(html, 'text/html'), agentUrl: `${BASE}_workbench/agent.js`, origin: 'http://localhost', now: () => Date.parse('2026-10-28T10:00:00Z'), ...more });
  return { store, read: k => JSON.parse(map.get(k) || 'null'), write: (k, v) => map.set(k, JSON.stringify(v)) };
}

test('a note on the canvas counts in the page list\'s answered number', async () => {
  const { store, read } = env();
  const b = await store.board(store.slug);
  await store.createItem(store.slug, { step: b.rounds[2].steps[2].key, kind: 'sticky', text: 'ขอย้าย', x: 0, y: 0 });
  assert.equal(read('wb:sum:/design/2610-90-wb-demo/index.html').done, 1);
});

test('the board payload has the shapes of 2-board-payload.md, read from the page and rounds.json', async () => {
  const { store } = env();
  const b = await store.board(store.slug);
  assert.equal(b.slug, '2610-90-wb-demo');
  assert.equal(b.title, 'Workbench demo รอบ 2');
  assert.deepEqual(b.rounds.map(r => [r.number, r.title, r.readonly, !!r.text_only]), [[1, 'Workbench demo รอบ 0', true, true], [2, 'Workbench demo รอบ 1', true, false], [3, 'Workbench demo รอบ 2', false, false]]);
  assert.equal(b.current, 3);
  const [one, two, three] = b.rounds[2].steps;
  assert.deepEqual([one.key, two.key, three.key], ['ตะกร้า|ปุ่มยืนยัน', 'ตะกร้า|ยอดรวม', 'หน้าจอ|หน้ายืนยัน']);
  assert.deepEqual(one.options.map(o => [o.key, o.title, o.trade]), [['A', 'ปุ่มเดียว', 'ง่าย แต่กดพลาดได้'], ['B', 'สองขั้น', 'ช้ากว่าหนึ่งคลิก']]);
  assert.equal(three.kind, 'screen');
  assert.equal(three.frames[0].src, 'screen.html#s=confirm');
  assert.deepEqual(Object.keys(b.rounds[2].prints), [one.key, two.key, three.key]);
  assert.equal(b.rounds[2].page_url, PAGE);
  assert.equal(b.rounds[1].page_url, `${BASE}2610-90-wb-demo/rounds/01/index.html`);
  assert.deepEqual([b.picks, b.comments, b.items, b.viewers, b.seen_prints], [[], [], [], [], null]);
  assert.equal(store.caps.multiUser, false);
});

test('the old workbench keys carry over: picks, ข้าม, notes, pins, boxes, edits and the last look', async () => {
  const { store } = env({
    [KEY]: {
      picks: { 1: ['B'] }, notes: { 1: 'สองขั้นดีกว่า' }, seen: { 2: true }, overall: '',
      pins: [{ type: 'box', step: 3, key: '', dev: 'phone', crop: false, src: `${BASE}2610-90-wb-demo/screen.html#s=confirm`, x: 10, y: 20, w: 90, h: 40, texts: ['11,651 / 10,000'], text: '11,651 / 10,000', id: 1761400000000, no: 1, note: 'เลขเล็กไป' }],
      edits: [{ step: 1, key: 'A', dev: 'desktop', crop: true, src: 'crop:0:A', id: 1761400001000, from: 'ส่งคำสั่งซื้อ', to: 'ยืนยัน' }],
    },
    'wb:look:/design/2610-90-wb-demo/index.html': { prints: { 'ตะกร้า|ปุ่มยืนยัน': 'old' }, modified: 1 },
  });
  const b = await store.board(store.slug);
  assert.deepEqual(b.picks.map(p => [p.step, p.options, p.seen]), [['ตะกร้า|ปุ่มยืนยัน', ['B'], false], ['ตะกร้า|ยอดรวม', [], true]]);
  const note = b.comments.find(c => !c.pin);
  assert.deepEqual([note.step, note.body, note.user.name], ['ตะกร้า|ปุ่มยืนยัน', 'สองขั้นดีกว่า', 'คุณ']);
  const box = b.comments.find(c => c.pin?.box);
  assert.deepEqual(box.pin, { option: null, device: 'phone', src: 'screen.html#s=confirm', x: 10, y: 20, text: '11,651 / 10,000', box: { w: 90, h: 40, texts: ['11,651 / 10,000'] } });
  const edit = b.comments.find(c => c.edit);
  assert.deepEqual([edit.pin.option, edit.pin.src, edit.edit.to], ['A', 'crop', 'ยืนยัน']);
  assert.deepEqual(b.seen_prints, { 'ตะกร้า|ปุ่มยืนยัน': 'old' });
});

test('writes land in the old shape, so review.json and the old workbench read them', async () => {
  const { store, read, write } = env();
  const b = await store.board(store.slug);
  const step = b.rounds[2].steps[0].key;
  assert.deepEqual((await store.pick(store.slug, 3, step, { options: ['A'], seen: false })).picks.map(p => p.options), [['A']]);
  await store.comment(store.slug, 3, { step, body: 'ข้อแรก' });
  await store.comment(store.slug, 3, { step, body: 'ข้อสอง' });
  const pin = await store.comment(store.slug, 3, { step, body: 'แดงกว่านี้', pin: { option: 'A', device: 'desktop', src: 'crop', x: 5, y: 6, text: 'ส่งคำสั่งซื้อ', box: null } });
  assert.equal(pin.pin.src, 'crop');
  const s = read(KEY);
  assert.deepEqual(s.picks, { 1: ['A'] });
  assert.equal(s.notes[1], 'ข้อแรก\n\nข้อสอง');
  assert.deepEqual([s.pins[0].src, s.pins[0].crop, s.pins[0].no, s.pins[0].note], ['crop:0:A', true, 1, 'แดงกว่านี้']);
  assert.deepEqual(read('wb:sum:/design/2610-90-wb-demo/index.html'), { title: 'Workbench demo รอบ 2', done: 1, total: 3, sentAt: '' });
  await store.pick(store.slug, 3, b.rounds[2].steps[1].key, { options: [], seen: true });
  assert.deepEqual(read(KEY).seen, { 2: true });
  await assert.rejects(store.pick(store.slug, 1, step, { options: ['A'] }), { status: 409 });
  const md = await store.exportMd();
  /* a ภาพรวม note saved before the box was removed still goes out with the review */
  write(KEY, { ...read(KEY), overall: 'ภาพรวมดี' });
  assert.equal(await store.exportMd(), 'Workbench demo รอบ 2\n\nตะกร้า\n1. ปุ่มยืนยัน → A\n   ↳ ข้อแรก\n   ↳ ข้อสอง\n   📍1 A “ส่งคำสั่งซื้อ”: แดงกว่านี้\n2. ยอดรวม → ข้าม\n\nหน้าจอ\n3. หน้ายืนยัน\n\nOverall\n   ↳ ภาพรวมดี\n\nQ1:A  Q2:ข้าม\n');
  const review = await store.review(true, [3]);
  assert.deepEqual([review.slug, review.sent, review.missing, review.steps[0].picks, review.steps[0].note, review.overall], ['2610-90-wb-demo', true, [3], ['A'], 'ข้อแรก\n\nข้อสอง', 'ภาพรวมดี']);
  assert.match(review.text, /^Workbench demo รอบ 2\n/);
});

test('an older round reads its answers from the review.json filed with it', async () => {
  const { store } = env();
  const b = await store.board(store.slug, 2);
  assert.equal(b.current, 2);
  assert.deepEqual(b.rounds[1].steps.map(s => s.title), ['ปุ่มยืนยัน', 'ยอดรวมเดิม', 'หน้ายืนยัน']);
  assert.deepEqual(b.picks.map(p => [p.step, p.options, p.seen]), [['ตะกร้า|ปุ่มยืนยัน', ['B'], false], ['ตะกร้า|ยอดรวมเดิม', [], true], ['หน้าจอ|หน้ายืนยัน', [], true]]);
  assert.equal(b.comments[0].body, 'สองขั้นดีกว่า');
});

test('a v1 state upgrades once: each note becomes a comment, and a v2 state keeps its comments', () => {
  const v1 = upgrade({ picks: {}, notes: { 2: ' โน้ต ' }, pins: [], edits: [], seen: {} });
  assert.deepEqual(v1.comments.map(c => [c.step, c.body]), [[2, 'โน้ต']]);
  const v2 = upgrade({ v: 2, notes: { 2: 'joined' }, comments: [{ id: 9, step: 2, body: 'one' }] });
  assert.deepEqual(v2.comments.map(c => c.body), ['one']);
});

test('the bundle stamp: src_hash is stable, and the build says when a vendored copy is behind', () => {
  const s = stamp(ROOT);
  assert.match(s.src_hash, /^[0-9a-f]{64}$/);
  assert.equal(srcHash(ROOT), s.src_hash);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wb-'));
  assert.equal(behindLine(ROOT, dir), '');
  fs.writeFileSync(path.join(dir, 'workbench.json'), JSON.stringify({ ...s, src_hash: 'old', sha: 'abc1234' }));
  assert.match(behindLine(ROOT, dir), /^workbench core เก่ากว่า kradan \(abc1234 → .*\): npm run sync:workbench$/);
  fs.writeFileSync(path.join(dir, 'workbench.json'), JSON.stringify(s));
  assert.equal(behindLine(ROOT, dir), '');
  fs.rmSync(dir, { recursive: true });
});

test('src_hash is the skill recipe: sha256 over "<sha256>  <path>\\n" lines, paths sorted by bytes, dot names skipped', async () => {
  const crypto = await import('node:crypto');
  const sha = b => crypto.createHash('sha256').update(b).digest('hex');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wbh-'));
  const src = path.join(root, 'resources/board/src');
  const put = (rel, body) => { fs.mkdirSync(path.dirname(path.join(src, rel)), { recursive: true }); fs.writeFileSync(path.join(src, rel), body); };
  put('b.js', 'b'); put('a/Z.js', 'z'); put('a/a.js', 'a'); put('.DS_Store', 'x'); put('.cache/skip.js', 'x'); put('B.css', 'B');
  const manifest = ['B.css', 'a/Z.js', 'a/a.js', 'b.js'].map(rel => `${sha(fs.readFileSync(path.join(src, rel)))}  ${rel}\n`).join('');
  assert.equal(srcHash(root), sha(manifest));
  fs.rmSync(root, { recursive: true });
});

test('src_hash of the board source at 8c37484 is the value harness.sh got', async () => {
  const { execFileSync } = await import('node:child_process');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wb8-'));
  try { execFileSync('sh', ['-c', `git -C "${ROOT}" archive 8c37484 resources/board/src | tar -x -C "${root}"`], { stdio: 'ignore' }); } catch { fs.rmSync(root, { recursive: true }); return; }
  assert.equal(srcHash(root), '0b221b849784556c2dc1da7e55e5d15f0e05ab6eacb567582b2578d08ee9aaeb');
  fs.rmSync(root, { recursive: true });
});

test('a round kept only as text lists, opens as its review.md, and never becomes the shown round', async () => {
  const rounds = JSON.parse(fs.readFileSync(path.join(DESIGN, '2610-90-wb-demo/rounds/rounds.json'), 'utf8'));
  assert.ok(rounds.some(r => r.textOnly), 'the fixture has a textOnly round');
  const { store } = env();
  const b = await store.board(store.slug);
  const t0 = b.rounds.find(r => r.text_only);
  assert.deepEqual([t0.number, t0.steps], [1, []]);
  assert.match(await store.roundText(store.slug, t0.number), /ข้อเดียว/);
  assert.equal((await store.board(store.slug, t0.number)).current, b.latest);
});

test('the page list marks this page and the pages Claude waits on; the rest fold', async () => {
  const { store } = env();
  await store.board(store.slug);
  store.waiting.add('2610-91-wb-plain');
  const rows = (await store.boards()).boards;
  assert.deepEqual(rows.map(r => [r.slug, r.pinned]), [['2610-90-wb-demo', true], ['2610-91-wb-plain', true], ['2610-80-old', false]]);
  store.waiting.clear();
  assert.equal((await store.boards()).boards.find(r => r.slug === '2610-91-wb-plain').pinned, false);
});

test('another tab writing this page moves changed_at, so the next heartbeat refreshes this one', async () => {
  const events = new EventTarget();
  let t = Date.parse('2026-10-28T10:00:00Z');
  const { store } = env({}, { events, now: () => (t += 1000) });
  const first = (await store.heartbeat(store.slug, 3)).changed_at;
  const storage = (key) => Object.assign(new Event('storage'), { key });
  events.dispatchEvent(storage('wb:look:/design/other/index.html'));
  assert.equal((await store.heartbeat(store.slug, 3)).changed_at, first, 'another page is not ours');
  events.dispatchEvent(storage(KEY));
  assert.ok((await store.heartbeat(store.slug, 3)).changed_at > first, 'this page\'s answers were written elsewhere');
});

/* ---------- the design gateway: the inbox on the same origin, and a review carried to another device ---------- */
const REVIEW_URL = `${BASE}2610-90-wb-demo/review.json`;
const PHONE = 'https://design.example.app/mini/shop/2610-90-wb-demo/index.html';

test('the inbox is looked for on this origin first, under the design root, then on 127.0.0.1', () => {
  const [same, local] = inboxBases('https://design.example.app/mini/shop/_workbench/index.html?page=x', [8765, 8766]);
  assert.deepEqual(same.map(x => x.base), ['https://design.example.app/mini/shop/_inbox/8765/', 'https://design.example.app/mini/shop/_inbox/8766/']);
  assert.deepEqual(local.map(x => x.base), ['http://127.0.0.1:8765/', 'http://127.0.0.1:8766/']);
  assert.equal(inboxBases('file:///Users/x/design/_workbench/index.html', [8765]).length, 1, 'a file page has no origin to ask');
});

async function inboxRun(answers) {
  const asked = [], posted = [];
  const fetch = async (u, opts = {}) => {
    asked.push(String(u).split('?')[0]);
    if (opts.method === 'POST') { posted.push([String(u), JSON.parse(opts.body)]); return { ok: true, status: 200, json: async () => ({ ok: true }) }; }
    const a = answers(String(u));
    return a ? { ok: true, status: 200, json: async () => a } : { ok: false, status: 404, json: async () => { throw new Error('html'); } };
  };
  const store = { slug: '2610-90-wb-demo', waiting: new Set(), review: async sent => ({ sent }), markSent() {}, onWrite() {} };
  const ext = createExt({ store, fetch, here: 'http://shop.test/design/_workbench/index.html' });
  await ext.findInbox();
  return { ext, asked, posted, store };
}

test('ส่ง goes through the same origin when an inbox there knows this page, else to 127.0.0.1 as before', async () => {
  const one = await inboxRun(u => (u.startsWith('http://shop.test/design/_inbox/8767/') ? { ok: true, accepts: true, has: true, waiting: '2610-90-wb-demo' } : null));
  assert.equal(one.ext.inbox.base, 'http://shop.test/design/_inbox/8767/');
  assert.equal(one.ext.inbox.port, 8767);
  assert.ok(!one.asked.some(u => u.includes('127.0.0.1')), 'found here, so 127.0.0.1 is not asked');
  assert.deepEqual([...one.store.waiting], ['2610-90-wb-demo']);

  /* *.test: the same-origin probe 404s, and the old place answers */
  const two = await inboxRun(u => (u.startsWith('http://127.0.0.1:8765/') ? { ok: true, accepts: true, has: true, waiting: '*' } : null));
  assert.equal(two.ext.inbox.base, 'http://127.0.0.1:8765/');
  assert.deepEqual(two.asked.slice(0, 5), [8765, 8766, 8767, 8768, 8769].map(p => `http://shop.test/design/_inbox/${p}/ping`));

  /* another project's inbox on the same port doesn't have this page: not ours, so 127.0.0.1 is asked */
  const three = await inboxRun(u => (u.includes('/_inbox/8765/') ? { ok: true, accepts: false, has: false, waiting: '2610-01-other' } : u.startsWith('http://127.0.0.1:8766/') ? { ok: true, accepts: true, has: true, waiting: '*' } : null));
  assert.equal(three.ext.inbox.base, 'http://127.0.0.1:8766/');
  assert.deepEqual([...three.store.waiting], []);
});

test('review.json carries what rebuilds the state exactly: comments and replies, tweak values, pins, edits, styles, items', async () => {
  const { store } = env();
  const b = await store.board(store.slug);
  const [one, two, three] = b.rounds[2].steps.map(s => s.key);
  await store.pick(store.slug, 3, one, { options: ['B'], seen: false });
  const top = await store.comment(store.slug, 3, { step: one, body: 'ข้อแรก' });
  await store.comment(store.slug, 3, { step: one, body: 'ตอบ', parent_id: top.id });
  await store.comment(store.slug, 3, { step: one, body: 'ข้อสอง' });
  await store.comment(store.slug, 3, { step: three, body: 'เลขเล็ก', pin: { option: null, device: 'phone', src: 'screen.html#s=confirm', x: 4, y: 5, text: 'รวม', box: { w: 20, h: 10, texts: ['รวม'] } } });
  await store.comment(store.slug, 3, { step: three, body: '', pin: { option: null, device: 'phone', src: 'screen.html#s=confirm', x: 0, y: 0, text: '', box: null }, edit: { from: 'ยืนยัน', to: 'ตกลง' } });
  await store.pick(store.slug, 3, two, { options: [], seen: true });
  await store.createItem(store.slug, { step: three, kind: 'note', text: 'เพิ่มกราฟ', x: 1, y: 2 });
  await store.layout(store.slug, 3, one, { 'opt:A': { x: 40, y: 0 } });
  const rv = JSON.parse(JSON.stringify(await store.review(false, [])));
  assert.equal(JSON.stringify(rv).includes('opt:A'), false, 'frame positions never reach the review');
  assert.deepEqual(rv.steps[0].comments.map(c => c.body), ['ข้อแรก', 'ตอบ', 'ข้อสอง']);
  assert.equal(rv.items.length, 1);
  assert.ok(rv.stateAt);
  const back = upgrade(fromReviewJson(rv));
  const own = await store.board(store.slug);
  const again = env({ [KEY]: back });
  const b2 = await again.store.board(again.store.slug);
  assert.deepEqual(b2.picks, own.picks);
  assert.deepEqual(b2.comments, own.comments);
});

test('a phone with nothing saved takes the latest round\'s answers from review.json, frames moved to its own folder', async () => {
  const desk = env();
  const b = await desk.store.board(desk.store.slug);
  const [one, , three] = b.rounds[2].steps.map(s => s.key);
  await desk.store.pick(desk.store.slug, 3, one, { options: ['A'], seen: false });
  await desk.store.comment(desk.store.slug, 3, { step: three, body: 'ตรงนี้', pin: { option: null, device: 'phone', src: 'screen.html#s=confirm', x: 1, y: 2, text: '', box: null } });
  await desk.store.createItem(desk.store.slug, { step: three, kind: 'note', text: 'โน้ต', x: 0, y: 0 });
  const rv = await desk.store.review(false, []);
  assert.equal(rv.steps[2].pins[0].src, `${BASE}2610-90-wb-demo/screen.html#s=confirm`);

  /* the phone reads the same files through the gateway, at another origin and path */
  const phoneFetch = desk => async u => {
    const url = String(u);
    if (url === `${new URL('./', PHONE).href}review.json`) { return { ok: true, status: 200, text: async () => JSON.stringify(rv), json: async () => rv }; }
    return desk(url.replace('https://design.example.app/mini/shop/', BASE));
  };
  const phone = env({}, { page: PHONE, origin: 'https://design.example.app', fetch: phoneFetch(async u => {
    const rel = decodeURIComponent(new URL(u).pathname.replace('/design/', ''));
    const file = path.join(DESIGN, rel);
    const ok = fs.existsSync(file) && fs.statSync(file).isFile();
    return { ok, status: ok ? 200 : 404, text: async () => (ok ? fs.readFileSync(file, 'utf8') : ''), json: async () => JSON.parse(fs.readFileSync(file, 'utf8')) };
  }) });
  const pb = await phone.store.board(phone.store.slug);
  assert.deepEqual(pb.picks.map(p => [p.step, p.options]), [[one, ['A']]]);
  const pin = pb.comments.find(c => c.pin);
  assert.deepEqual([pin.pin.src, pin.body], ['screen.html#s=confirm', 'ตรงนี้']);
  assert.deepEqual(pb.items.map(it => it.text), ['โน้ต']);
  const saved = phone.read('wb:/mini/shop/2610-90-wb-demo/index.html:Workbench demo รอบ 2');
  assert.equal(saved.pins[0].src, 'https://design.example.app/mini/shop/2610-90-wb-demo/screen.html#s=confirm');
  assert.equal(phone.read('wb:sum:/mini/shop/2610-90-wb-demo/index.html').done, 2);
});

test('review.json of another round, or none, leaves an empty page empty', async () => {
  const files = new Map([[REVIEW_URL, JSON.stringify({ title: 'Workbench demo รอบ 1', steps: [{ n: 1, picks: ['B'] }] })]]);
  const { store } = env({}, {}, files);
  const b = await store.board(store.slug);
  assert.deepEqual([b.picks, b.comments], [[], []]);
});

test('a desktop tab left open takes what another device wrote later, on its next heartbeat; its own copy stays otherwise', async () => {
  const files = new Map();
  let t = Date.parse('2026-10-28T10:00:00Z');
  const { store, read } = env({}, { now: () => (t += 1000) }, files);
  const b = await store.board(store.slug);
  const one = b.rounds[2].steps[0].key;
  await store.pick(store.slug, 3, one, { options: ['A'], seen: false });
  const mine = await store.review(false, []);
  files.set(REVIEW_URL, JSON.stringify(mine));
  const first = (await store.heartbeat(store.slug, 3)).changed_at;
  assert.deepEqual(read(KEY).picks, { 1: ['A'] }, 'its own review.json changes nothing');
  /* the phone picked B a minute later */
  const later = JSON.parse(JSON.stringify(mine));
  later.steps[0].picks = ['B'];
  later.stateAt = new Date(t + 60000).toISOString();
  files.set(REVIEW_URL, JSON.stringify(later));
  t += 5000;
  const beat = await store.heartbeat(store.slug, 3);
  assert.ok(beat.changed_at > first, 'the board refreshes');
  assert.deepEqual((await store.board(store.slug)).picks.map(p => p.options), [['B']]);
  /* an older one from elsewhere doesn't win */
  const older = JSON.parse(JSON.stringify(mine));
  older.steps[0].picks = [];
  older.stateAt = '2020-01-01T00:00:00.000Z';
  files.set(REVIEW_URL, JSON.stringify(older));
  t += 5000;
  await store.heartbeat(store.slug, 3);
  assert.deepEqual(read(KEY).picks, { 1: ['B'] });
});

test('state → review.json → state is the same state, tweaks and restyles included', () => {
  const s = upgrade({ v: 2, savedAt: '2026-10-28T10:00:00.000Z', overall: 'ภาพรวม',
    picks: { 1: ['A', 'B'] }, seen: { 2: true },
    comments: [{ id: 5, step: 1, body: 'หนึ่ง', at: 'x' }, { id: 6, step: 1, body: 'ตอบ', at: 'y', parent: 5 }, { id: 7, step: 2, body: 'บนโน้ต', at: 'z', item: 99 }],
    pins: [{ type: 'pin', step: 1, key: 'A', dev: 'phone', crop: false, src: 'http://a/p/s.html', x: 1, y: 2, text: '', id: 8, no: 1, note: 'ปัก', at: 'w' }],
    edits: [{ step: 2, key: '', dev: 'desktop', crop: true, src: 'crop:1:', id: 9, from: 'ก', to: 'ข', at: 'v' }],
    styles: [{ step: 1, key: 'B', dev: 'desktop', crop: true, src: 'crop:0:B', id: 10, at: 'u', sel: 'h1', text: 'หัว', props: { 'font-size': { from: '20px', to: '24px' } } }],
    tweaks: { 1: { '*': { accent: '#ff0000' }, B: { dense: true } } } });
  syncNotes(s);
  const steps = [{ key: 'g|one', group: 'g', title: 'one', options: [{ key: 'A' }, { key: 'B' }], tweaks: [] }, { key: 'g|two', group: 'g', title: 'two', options: [], tweaks: [] }];
  const rv = JSON.parse(JSON.stringify(reviewJson(s, { slug: 'x', page: 'http://a/p/index.html', title: 't', steps, missing: [], text: '', sent: false })));
  assert.deepEqual(upgrade(fromReviewJson(rv)), s);
  /* moved to another folder, only the frame URLs change */
  const moved = fromReviewJson(rv, { rebase: u => u.replace('http://a/p/', 'https://b/q/') });
  assert.deepEqual([moved.pins[0].src, moved.edits[0].src, moved.styles[0].src], ['https://b/q/s.html', 'crop:1:', 'crop:0:B']);
});

test('a phone opens a step 1:1 unless an option has several screens, on the phone frame when there is one; two fingers pinch', async () => {
  const { phoneMode, phoneDevice, phoneTools, pinchOf, pinchStep, PHONE_QUERY } = await import('../src/board/phone.js');
  assert.equal(PHONE_QUERY, '(max-width: 720px)');
  assert.equal(phoneMode({ options: [{ shots: [{}] }, { shots: [{}] }] }), 'real');
  assert.equal(phoneMode({ options: [{ shots: [{}, {}] }, { shots: [{}] }] }), 'options');
  assert.deepEqual([phoneDevice(['desktop', 'phone']), phoneDevice(['desktop'])], ['phone', 'desktop']);
  assert.deepEqual([phoneTools(true, ['hand', 'use']), phoneTools(false, ['hand', 'use'])], [['hand', 'use', 'pin'], ['hand', 'use']]);
  const s = pinchStep(pinchOf({ x: 100, y: 100 }, { x: 200, y: 100 }), pinchOf({ x: 90, y: 120 }, { x: 290, y: 120 }));
  assert.deepEqual(s, { dx: 40, dy: 20, factor: 2, cx: 190, cy: 120 });
});

test('window.workbench: review() is the text คัดลอกให้ Claude copies, reviewJson() the draft ส่ง posts to inbox.py', async () => {
  const { store } = env();
  const b = await store.board(store.slug);
  await store.pick(store.slug, 3, b.rounds[2].steps[0].key, { options: ['B'], seen: false });
  const api = workbenchApi({ store, host: { missing: () => [2, 3] }, stamp: { version: '9.9.9' } });
  assert.equal(api.version, '9.9.9');
  const text = await api.review();
  assert.equal(text, await store.exportMd());
  assert.match(text, /→ B/);
  const { slug, review } = await api.reviewJson();
  assert.equal(slug, '2610-90-wb-demo');
  assert.deepEqual([review.sent, review.missing, review.text], [false, [2, 3], text]);
});

test('a reply under a pin and files on comments reach the payload, the review and review.json', async () => {
  const { store } = env();
  const b = await store.board(store.slug);
  const step = b.rounds[2].steps[0].key;
  const f = name => ({ name, type: 'image/png', size: 3, url: `/design/2610-90-wb-demo/attachments/${name}`, path: `attachments/${name}` });
  const pin = await store.comment(store.slug, 3, { step, body: 'เล็กไป', files: [f('a.png')], pin: { option: 'A', device: 'desktop', src: 'crop', x: 5, y: 6, text: 'ส่ง', box: null } });
  const reply = await store.comment(store.slug, 3, { step, body: 'อีกนิด', parent_id: pin.id });
  assert.equal(reply?.body, 'อีกนิด', 'the reply comes back to the board');
  await store.comment(store.slug, 3, { step, body: '', files: [f('b.png')] });
  const md = await store.exportMd(store.slug);
  assert.match(md, /📍1 A[^\n]*: เล็กไป\n\s+🖼 a\.png \(attachments\/a\.png\)\n\s+↳ อีกนิด/);
  assert.match(md, /🖼 b\.png \(attachments\/b\.png\)/);
  const again = (await store.board(store.slug)).comments;
  assert.deepEqual(again.find(c => c.pin).replies.map(r => r.body), ['อีกนิด']);
  const edited = await store.editComment(pin.id, 'ใหญ่ไป', [f('c.png')]);
  assert.deepEqual([edited.body, edited.files.map(x => x.name)], ['ใหญ่ไป', ['a.png', 'c.png']]);
});
