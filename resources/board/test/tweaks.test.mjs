import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTweaks, mergeTweaks, tweakValue, cleanTweaks, effectiveTweaks, tweakPlan, withQuery, tweakLines } from '../src/board/tweaks.js';
import { createAgent, readSteps } from '../src/agent.js';
import { reviewLocal } from '../src/board/export.js';
import { emptyState, createMapper, setPick, toPayload, answered, reviewJson, fromReviewJson } from '../src/workbench/state.js';

const ACCENT = { key: 'accent', label: 'สีหลัก', type: 'color', options: ['#36407A', '#1E9C72'], default: '#36407A', apply: 'var:--accent' };
const DENSITY = { key: 'density', label: 'ความแน่น', type: 'enum', options: ['compact', 'cozy'], default: 'cozy', apply: 'attr' };
const RADIUS = { key: 'radius', label: 'มุมโค้ง', type: 'range', min: 0, max: 24, step: 2, unit: 'px', default: 8, apply: 'var:--radius' };
const VARIANT = { key: 'variant', type: 'enum', options: ['A', 'B'], apply: 'query' };
const DARK = { key: 'dark', label: 'โหมดมืด', type: 'boolean', apply: 'attr' };

test('a declaration keeps the entries it can use, fills defaults and labels, and the last of a key wins', () => {
  const list = parseTweaks(JSON.stringify([
    ACCENT, DENSITY, RADIUS, VARIANT, DARK,
    { key: 'free', type: 'color', apply: 'var:--free' },
    { key: 'bad key', type: 'enum', options: ['a'] },
    { key: 'nope', type: 'slider', min: 0, max: 1 },
    { key: 'noopts', type: 'enum', options: [] },
    { key: 'flat', type: 'range', min: 4, max: 4 },
    { key: 'inject', type: 'color', apply: 'var:--x;color:red' },
    { key: 'shady', type: 'color', options: ['url(https://x.test/a.png)', 'red;background:blue', 'rgb(1, 2, 3)'] },
    { ...DENSITY, default: 'roomy' },
  ]));
  assert.deepEqual(list.map(d => d.key), ['accent', 'density', 'radius', 'variant', 'dark', 'free', 'shady']);
  assert.equal(list[1].default, 'compact', 'an unknown default falls back to the first option, and the later density replaced the first');
  assert.equal(list[3].label, 'variant', 'no label: the key');
  assert.equal(list[3].default, 'A');
  assert.equal(list[4].default, false);
  assert.equal(list[5].default, '#000000');
  assert.equal(list[5].apply, 'var:--free');
  assert.deepEqual(list[6].options, ['rgb(1, 2, 3)'], 'a swatch never carries url() or a second declaration');
  assert.equal(parseTweaks({ x: 1 }).length, 0);
  assert.equal(parseTweaks('not json').length, 0);
  assert.equal(parseTweaks([{ key: 'a', type: 'boolean' }])[0].apply, 'attr', 'apply defaults to attr');
});

test('a step block overrides the page block by key and adds its own', () => {
  const page = parseTweaks([ACCENT, DENSITY]);
  const step = parseTweaks([{ ...ACCENT, options: ['#000000', '#ffffff'], default: '#ffffff' }, DARK]);
  const merged = mergeTweaks(page, step);
  assert.deepEqual(merged.map(d => [d.key, d.default]), [['accent', '#ffffff'], ['density', 'cozy'], ['dark', false]]);
});

test('values are made valid for their entry: options, hex for a free colour, booleans, ranges snapped to the grid', () => {
  const [accent, density, radius, , dark, free] = parseTweaks([ACCENT, DENSITY, RADIUS, VARIANT, DARK, { key: 'free', type: 'color' }]);
  assert.equal(tweakValue(accent, '#1E9C72'), '#1E9C72');
  assert.equal(tweakValue(accent, '#123456'), undefined, 'a colour with swatches takes only its swatches');
  assert.equal(tweakValue(free, '#123456'), '#123456');
  assert.equal(tweakValue(free, 'red'), undefined);
  assert.equal(tweakValue(density, 'roomy'), undefined);
  assert.equal(tweakValue(dark, 'true'), undefined);
  assert.equal(tweakValue(dark, true), true);
  assert.equal(tweakValue(radius, 13), 14);
  assert.equal(tweakValue(radius, '99'), 24);
  assert.equal(tweakValue(radius, -3), 0);
  const [fine] = parseTweaks([{ key: 'o', type: 'range', min: 0, max: 1, step: 0.1 }]);
  assert.equal(tweakValue(fine, 0.30000000000000004), 0.3, 'no float dust');
});

test('only changed values are kept: "*" at its default goes, unknown keys and options go, an override stays', () => {
  const decls = parseTweaks([ACCENT, DENSITY]);
  assert.deepEqual(cleanTweaks(decls, { '*': { accent: '#36407A', density: 'compact', other: 1 }, B: { accent: '#36407A' }, Z: { accent: '#1E9C72' } }, ['A', 'B']),
    { '*': { density: 'compact' }, B: { accent: '#36407A' } });
  assert.deepEqual(cleanTweaks(decls, null, ['A']), {});
  assert.deepEqual(cleanTweaks(decls, [{ accent: '#1E9C72' }], ['A']), {}, 'a list is not a map');
});

test('scope: a step-wide value reaches every option, an override only its own', () => {
  const decls = parseTweaks([ACCENT, DENSITY]);
  const values = { '*': { accent: '#1E9C72' }, B: { density: 'compact' } };
  assert.deepEqual(effectiveTweaks(decls, values, 'A'), { accent: '#1E9C72', density: 'cozy' });
  assert.deepEqual(effectiveTweaks(decls, values, 'B'), { accent: '#1E9C72', density: 'compact' });
  assert.deepEqual(effectiveTweaks(decls, {}, ''), { accent: '#36407A', density: 'cozy' });
});

test('apply modes: a custom property and a query only off their default, the attribute always', () => {
  const decls = parseTweaks([ACCENT, DENSITY, RADIUS, VARIANT, DARK]);
  assert.deepEqual(tweakPlan(decls, {}, ''), { vars: {}, attrs: { 'data-tweak-density': 'cozy', 'data-tweak-dark': 'false' }, query: {} });
  const plan = tweakPlan(decls, { '*': { accent: '#1E9C72', radius: 12, variant: 'B' }, A: { dark: true } }, 'A');
  assert.deepEqual(plan, { vars: { '--accent': '#1E9C72', '--radius': '12px' }, attrs: { 'data-tweak-density': 'cozy', 'data-tweak-dark': 'true' }, query: { variant: 'B' } });
  assert.equal(withQuery('http://localhost/design/x/screen.html?a=1#s=today', plan.query), 'http://localhost/design/x/screen.html?a=1&variant=B#s=today');
  assert.equal(withQuery('http://localhost/design/x/screen.html#s=today', {}), 'http://localhost/design/x/screen.html#s=today');
});

test('review lines: step-wide first, then overrides that differ from what the option shows without them', () => {
  const decls = [ACCENT, DENSITY, RADIUS, DARK];
  const lines = tweakLines(decls, { '*': { accent: '#1E9C72', radius: 13, dark: true }, B: { accent: '#1E9C72', density: 'compact' }, A: { accent: '#36407A' } }, ['A', 'B'], { on: 'เปิด', off: 'ปิด' });
  assert.deepEqual(lines.map(l => [l.option, l.label, l.text]), [
    [null, 'สีหลัก', '#1E9C72'], [null, 'มุมโค้ง', '14px'], [null, 'โหมดมืด', 'เปิด'],
    ['A', 'สีหลัก', '#36407A'], ['B', 'ความแน่น', 'compact'],
  ]);
  assert.deepEqual(tweakLines(decls, { '*': { accent: '#36407A' } }, ['A']), [], 'a value at its default is not reported');
});

test('the agent reads the page\'s and each step\'s tweaks, and a page without any reads as before', async () => {
  const { parseHTML } = await import('linkedom');
  const { document } = parseHTML(`<body>
    <script type="application/json" data-dp-tweaks>${JSON.stringify([ACCENT, DENSITY])}</script>
    <section data-dp-step data-title="Q"><script type="application/json" data-dp-tweaks>${JSON.stringify([{ ...DENSITY, default: 'compact' }, DARK])}</script>
      <div data-dp-option data-key="A"><img src="a.png" alt=""></div><div data-dp-option data-key="B"><img src="b.png" alt=""></div></section>
    <section data-dp-step data-title="S"><div data-dp-frames data-src="screen.html"></div></section>
  </body>`);
  const [q, s] = readSteps(document);
  assert.deepEqual(q.tweaks.map(d => [d.key, d.default]), [['accent', '#36407A'], ['density', 'compact'], ['dark', false]]);
  assert.deepEqual(s.tweaks.map(d => d.key), ['accent', 'density']);
  const plain = parseHTML('<body><section data-dp-step data-title="Q"><p>x</p></section></body>').document;
  assert.equal('tweaks' in readSteps(plain)[0], false);
});

test('the agent sets only custom properties and data-tweak-* attributes, and takes back what a later tweak leaves out', async () => {
  const { parseHTML } = await import('linkedom');
  const { document } = parseHTML('<html><head></head><body></body></html>');
  const win = { parent: { postMessage() {} } };
  const a = createAgent({ win, doc: document, parentOrigin: 'https://app.example.com' });
  const root = document.documentElement;
  const r = a.handlers.tweak({ vars: { '--accent': '#1E9C72', 'color': 'red', '--bad;x': '1' }, attrs: { 'data-tweak-density': 'compact', onload: 'alert(1)', 'data-x': '1' } });
  assert.equal(r.applied, 2);
  assert.equal(root.style.getPropertyValue('--accent'), '#1E9C72');
  assert.equal(root.getAttribute('data-tweak-density'), 'compact');
  assert.equal(root.hasAttribute('onload'), false);
  assert.equal(root.hasAttribute('data-x'), false);
  a.handlers.tweak({ vars: {}, attrs: { 'data-tweak-density': 'cozy' } });
  assert.equal(root.style.getPropertyValue('--accent') || '', '', 'back to the page\'s own value');
  assert.equal(root.getAttribute('data-tweak-density'), 'cozy');
});

test('the workbench keeps tweaks next to the picks, counts a change as an answer, and reports it', () => {
  const steps = [
    { key: 'g|Q', group: 'g', title: 'Q', kind: 'question', options: [{ key: 'A', title: 'a' }, { key: 'B', title: 'b' }], tweaks: parseTweaks([ACCENT, DENSITY]) },
    { key: 'g|S', group: 'g', title: 'S', kind: 'screen', options: [], tweaks: parseTweaks([RADIUS]) },
  ];
  const map = createMapper(steps, src => src);
  const s = emptyState();
  const r = setPick(s, map, 'g|Q', { options: [], seen: false, tweaks: { '*': { accent: '#1E9C72', density: 'cozy' }, B: { density: 'compact' } } });
  assert.deepEqual(s.tweaks, { 1: { '*': { accent: '#1E9C72' }, B: { density: 'compact' } } });
  assert.deepEqual(r.picks[0].tweaks, s.tweaks[1]);
  assert.equal(answered(s, 1, steps[0]), true, 'a changed tweak answers the step');
  setPick(s, map, 'g|Q', { options: ['A'], seen: false });
  assert.deepEqual(s.tweaks[1]['*'], { accent: '#1E9C72' }, 'a pick without tweaks leaves them');
  setPick(s, map, 'g|S', { options: [], seen: false, tweaks: { '*': { radius: 8 } } });
  assert.equal(s.tweaks[2], undefined, 'a default is not kept');
  assert.equal(answered(s, 2, steps[1]), false);
  setPick(s, map, 'g|S', { options: [], seen: false, tweaks: { '*': { radius: 12 } } });

  const { picks, comments } = toPayload(s, map);
  assert.deepEqual(picks.map(p => [p.step, p.options, !!p.tweaks]), [['g|Q', ['A'], true], ['g|S', [], true]]);
  const md = reviewLocal({ title: 'T', steps, picks, comments });
  assert.deepEqual(md.split('\n').slice(2, 8), ['g', '1. Q → A', '   ⚙ สีหลัก → #1E9C72', '   ⚙ B ความแน่น → compact', '2. S', '   ⚙ มุมโค้ง → 12px']);

  const json = reviewJson(s, { slug: 'x', page: 'p', title: 'T', steps, missing: [], text: md, sent: true });
  assert.deepEqual(json.steps[0].tweaks, [
    { option: null, key: 'accent', label: 'สีหลัก', value: '#1E9C72', text: '#1E9C72' },
    { option: 'B', key: 'density', label: 'ความแน่น', value: 'compact', text: 'compact' },
  ]);
  assert.deepEqual(fromReviewJson(json).tweaks, s.tweaks, 'an older round reads its tweaks back from review.json');
});
