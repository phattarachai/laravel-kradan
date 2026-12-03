import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DOMParser } from 'linkedom';
import { cleanLayout, groupKey, frameKey, snapShift, movedIn, withShift, withoutMode, extentOf, MAX_SHIFT } from '../src/board/layout.js';
import { LocalStore } from '../src/workbench/local-store.js';
import { reviewLocal } from '../src/board/export.js';

test('a move is whole pixels within bounds; 0,0 and junk keep nothing', () => {
  assert.deepEqual(cleanLayout({ 'options|A|g0': { x: 640.4, y: '-120' }, 'options|B|desktop|0': { x: 0, y: 0 }, bad: 'x', far: { x: 1e9, y: -1e9 }, '': { x: 8, y: 8 } }),
    { 'options|A|g0': { x: 640, y: -120 }, far: { x: MAX_SHIFT, y: -MAX_SHIFT } });
  assert.deepEqual(cleanLayout(null), {});
  assert.deepEqual(cleanLayout([{ x: 8, y: 8 }]), {});
});

test('keys name the mode, then a column or one frame; a drag snaps to 8px, 4 with Alt', () => {
  assert.equal(groupKey('options', 'A', 0), 'options|A|g0');
  assert.equal(frameKey('sizes', 'B', 'phone', 1), 'sizes|B|phone|1');
  assert.equal(snapShift(13), 16);
  assert.equal(snapShift(-13, 4), -12);
  assert.equal(snapShift(3), 0);
});

test('one move changes, a move back to 0,0 drops the key, and จัดเรียงใหม่ clears only the mode on show', () => {
  let lay = withShift({}, 'options|A|g0', 640, 0);
  lay = withShift(lay, 'sizes|A|phone|0', 0, 48);
  assert.ok(movedIn(lay, 'options') && movedIn(lay, 'sizes'));
  assert.deepEqual(withShift(lay, 'options|A|g0', 0, 0), { 'sizes|A|phone|0': { x: 0, y: 48 } });
  assert.deepEqual(withoutMode(lay, 'options'), { 'sizes|A|phone|0': { x: 0, y: 48 } });
  assert.equal(movedIn(withoutMode(lay, 'options'), 'options'), false);
});

test('the extent holds the board and every frame dragged out of it', () => {
  assert.deepEqual(extentOf(1000, 600, []), { x0: 0, y0: 0, x1: 1000, y1: 600, w: 1000, h: 600 });
  assert.deepEqual(extentOf(1000, 600, [{ x: -200, y: 100, w: 400, h: 900 }, { x: 900, y: 0, w: 300, h: 100 }]), { x0: -200, y0: 0, x1: 1200, y1: 1000, w: 1400, h: 1000 });
});

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DESIGN = path.join(HERE, '../dev/design');
const BASE = 'http://localhost/design/';

test('the workbench keeps positions per round and step in their own key, apart from the answers and the review', async () => {
  const map = new Map();
  const storage = { getItem: k => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)) };
  const fetch = async u => {
    const file = path.join(DESIGN, decodeURIComponent(new URL(u).pathname.replace('/design/', '')));
    const ok = fs.existsSync(file) && fs.statSync(file).isFile();
    return { ok, status: ok ? 200 : 404, text: async () => (ok ? fs.readFileSync(file, 'utf8') : ''), json: async () => JSON.parse(fs.readFileSync(file, 'utf8')) };
  };
  const store = LocalStore({ page: `${BASE}2610-90-wb-demo/index.html`, storage, fetch, parse: html => new DOMParser().parseFromString(html, 'text/html'), agentUrl: `${BASE}_workbench/agent.js`, origin: 'http://localhost', now: () => Date.parse('2026-10-28T10:00:00Z') });
  const b = await store.board(store.slug);
  assert.deepEqual(b.layout, {});
  const step = b.rounds[2].steps[0].key;
  const r = await store.layout(store.slug, 3, step, { 'options|A|g0': { x: 640, y: 0 }, junk: 1 });
  assert.deepEqual(r, { layout: { 'options|A|g0': { x: 640, y: 0 } } });
  /* an older round is a way of looking too: arranging it is allowed and kept apart */
  await store.layout(store.slug, 2, step, { 'options|B|g1': { x: 8, y: 8 } });
  assert.deepEqual((await store.board(store.slug)).layout, { [step]: { 'options|A|g0': { x: 640, y: 0 } } });
  assert.deepEqual((await store.board(store.slug, 2)).layout, { [step]: { 'options|B|g1': { x: 8, y: 8 } } });
  assert.equal(map.get('wb:sum:/design/2610-90-wb-demo/index.html'), undefined, 'not an answer: the page list is untouched');
  const { picks, comments } = await store.board(store.slug);
  assert.doesNotMatch(reviewLocal({ title: 'T', steps: b.rounds[2].steps, picks, comments }), /640/);
  await store.layout(store.slug, 3, step, {});
  assert.deepEqual((await store.board(store.slug)).layout, {});
});
