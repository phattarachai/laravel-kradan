import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanStyle, styleWords, styleMark, styleValue } from '../src/board/styles.js';
import { createAgent, selectorOf, findStyled } from '../src/agent.js';
import { reviewLocal } from '../src/board/export.js';
import { createUndo } from '../src/board/undo.js';
import { emptyState, createMapper, addComment, deleteComment, toPayload, answered, reviewJson, fromReviewJson } from '../src/workbench/state.js';

const H2 = { sel: 'main > section:nth-of-type(2) > h2', text: 'เล่างานให้เราฟัง' };

test('a style keeps only listed properties with valid new values, and props win over a move', () => {
  const s = cleanStyle({ ...H2, props: {
    'font-size': { from: '17px', to: '19px' },
    'font-weight': { from: '400', to: '650' },
    color: { from: 'rgb(0, 0, 0)', to: 'red' },
    'background-color': { from: 'transparent', to: 'var(--paper)' },
    'margin-top': { from: '0px', to: '-8px' },
    'padding-block': { from: '8px', to: '-4px' },
    width: { from: '320px', to: 'auto' },
    'text-align': { from: 'left', to: 'left' },
    position: { from: 'static', to: 'fixed' },
    'font-family': { from: 'x', to: 'url(https://x.test/a)' },
  }, move: { dx: 8, dy: 0 } });
  assert.deepEqual(Object.keys(s.props), ['font-size', 'background-color', 'margin-top', 'width'], 'no 650, no red, no negative padding, no same value, no other property');
  assert.equal(s.move, undefined);
  assert.equal(styleValue('color', 'var(--x);background:url(a)'), null);
  assert.equal(styleValue('color', 'var(--accent)'), 'var(--accent)');
});

test('a move is whole pixels within bounds; a zero move or no selector keeps nothing', () => {
  assert.deepEqual(cleanStyle({ sel: '.note', text: 'sticky\n note', move: { dx: 23.6, dy: '-12' } }), { sel: '.note', text: 'sticky note', move: { dx: 24, dy: -12 } });
  assert.deepEqual(cleanStyle({ sel: '.note', move: { dx: 99999, dy: 0 } }).move, { dx: 4000, dy: 0 });
  assert.equal(cleanStyle({ sel: '.note', move: { dx: 0, dy: 0 } }), null);
  assert.equal(cleanStyle({ sel: '', move: { dx: 4, dy: 0 } }), null);
  assert.equal(cleanStyle({ sel: 'x', props: { 'font-size': { from: '17px', to: '17px' } } }), null);
  assert.equal(cleanStyle(['x']), null);
});

test('the review words: px both sides reads 17 → 19px, a move signs both numbers with a real minus', () => {
  assert.equal(styleWords({ ...H2, props: { 'font-weight': { from: '400', to: '600' }, 'font-size': { from: '17px', to: '19px' } } }), 'font-size 17 → 19px, font-weight 400 → 600');
  assert.equal(styleWords({ ...H2, props: { color: { from: 'var(--ink)', to: 'var(--accent)' } } }), 'color var(--ink) → var(--accent)');
  assert.equal(styleWords({ ...H2, props: { width: { from: '', to: 'auto' } } }), 'width auto');
  assert.equal(styleWords({ sel: 'x', move: { dx: 24, dy: -12 } }), 'ย้าย +24, −12');
  assert.equal(styleWords({ sel: 'x', move: { dx: 0, dy: 8 } }, 'moved'), 'moved 0, +8');
  assert.equal(styleMark({ sel: 'x', move: { dx: 4, dy: 0 } }), '↔');
  assert.equal(styleMark({ ...H2, props: { gap: { from: '0px', to: '8px' } } }), '◐');
});

async function page(html) {
  const { parseHTML } = await import('linkedom');
  const { document } = parseHTML(html);
  const win = { parent: { postMessage() {} }, scrollX: 0, getComputedStyle: () => ({ getPropertyValue: () => '' }) };
  return { document, agent: createAgent({ win, doc: document, parentOrigin: 'https://app.example.com' }) };
}

test('an element is anchored by a CSS path from the nearest unique id, and found again by its words when it moved', async () => {
  const { document } = await page(`<html><body><main><section><h2>หนึ่ง</h2></section><section><p>x</p><h2>เล่างานให้เราฟัง</h2></section></main>
    <div id="board"><div class="note">a</div><div class="note">sticky note</div></div></body></html>`);
  const h2 = document.querySelectorAll('h2')[1];
  assert.equal(selectorOf(h2), 'body > main > section:nth-of-type(2) > h2');
  assert.equal(selectorOf(document.querySelectorAll('.note')[1]), '#board > div:nth-of-type(2)');
  assert.equal(findStyled(document, 'body > main > section:nth-of-type(2) > h2', 'เล่างานให้เราฟัง'), h2);
  /* the page put a section before it: the path now names another h2, the words still find it */
  document.querySelector('main').insertAdjacentHTML('afterbegin', '<section><h2>ใหม่</h2></section>');
  assert.equal(findStyled(document, 'body > main > section:nth-of-type(2) > h2', 'เล่างานให้เราฟัง'), h2);
  assert.equal(findStyled(document, 'body > main > section:nth-of-type(9) > h2', ''), null);
  assert.equal(findStyled(document, ':::bad', ''), null, 'a broken selector finds nothing');
});

test('the agent sets only listed properties and a translate, and puts the page back when a style goes', async () => {
  const { document, agent } = await page('<html><body><main><h2 style="color: blue">เล่างาน</h2><p class="n">note</p></main></body></html>');
  const h2 = document.querySelector('h2'), p = document.querySelector('p');
  const r = agent.handlers['apply-styles']({ styles: [
    { sel: 'body > main > h2', text: 'เล่างาน', props: { 'font-size': '19px', color: 'var(--accent)', position: 'fixed', 'background-color': 'url(x)' } },
    { sel: 'body > main > p', text: 'note', move: { dx: 24, dy: -12 } },
    { sel: 42 },
  ] });
  assert.equal(r.applied, 2);
  assert.equal(h2.style.getPropertyValue('font-size'), '19px');
  assert.equal(h2.style.getPropertyValue('color'), 'var(--accent)');
  assert.equal(h2.style.getPropertyValue('position') || '', '');
  assert.equal(h2.style.getPropertyValue('background-color') || '', '');
  assert.equal(p.style.getPropertyValue('translate'), '24px -12px');
  agent.handlers['apply-styles']({ styles: [] });
  assert.equal(h2.getAttribute('style'), 'color: blue', 'its own inline style is back');
  assert.equal(p.hasAttribute('style'), false);
});

test('the workbench keeps a restyle and a move as their own records, counts them as answers, and reports them', () => {
  const steps = [{ key: 'g|Q', group: 'g', title: 'Q', kind: 'question', options: [{ key: 'A', title: 'a' }, { key: 'B', title: 'b' }] }];
  const map = createMapper(steps, src => src);
  const s = emptyState();
  const pin = { option: 'A', device: 'desktop', src: 'crop', x: 0, y: 0, text: '', box: null };
  const st = addComment(s, map, { step: 'g|Q', body: '', pin, style: { ...H2, props: { 'font-size': { from: '17px', to: '19px' } } } }, undefined, 1000);
  addComment(s, map, { step: 'g|Q', body: '', pin, style: { sel: '#board > div:nth-of-type(2)', text: 'sticky note', move: { dx: 24, dy: -12 } } }, undefined, 2000);
  assert.throws(() => addComment(s, map, { step: 'g|Q', body: '', pin, style: { sel: 'x', move: { dx: 0, dy: 0 } } }), /nothing to restyle/);
  assert.equal(s.styles.length, 2);
  assert.equal(st.style.props['font-size'].to, '19px');
  assert.equal(st.pin.option, 'A');
  assert.ok(answered(s, 1, steps[0]));
  const { picks, comments } = toPayload(s, map);
  assert.equal(comments.filter(c => c.style).length, 2);
  const text = reviewLocal({ title: 'T', steps, picks, comments });
  assert.match(text, /\n {3}◐ A “เล่างานให้เราฟัง” font-size 17 → 19px\n/);
  assert.match(text, /\n {3}↔ A “sticky note” ย้าย \+24, −12\n/);
  assert.doesNotMatch(text, /📍/, 'a restyle is not a pin');
  const json = reviewJson(s, { slug: 'x', page: 'p', title: 'T', steps, missing: [], text, sent: false });
  assert.equal(json.steps[0].styles.length, 2);
  assert.equal(json.steps[0].styles[0].sel, H2.sel);
  assert.equal(fromReviewJson(json).styles.length, 2, 'review.json brings them back');
  deleteComment(s, st.id);
  assert.equal(s.styles.length, 1);
});

test('the undo stack takes the board\'s own writes: undo and redo call them back', async () => {
  const calls = [];
  const h = createUndo({ create: async () => ({}), patch: async () => {}, remove: async () => {} });
  h.record.fn(async () => calls.push('undo'), async () => calls.push('redo'));
  assert.ok(h.canUndo());
  await h.undo();
  await h.redo();
  assert.deepEqual(calls, ['undo', 'redo']);
});
