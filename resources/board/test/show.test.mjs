import { test } from 'node:test';
import assert from 'node:assert/strict';
import { slidesOf, slideOfStep, slideOfOption, showKey, fitScale } from '../src/board/show.js';

const STEPS = [
  { key: 'q', pickable: true, options: [{ key: 'A', shots: [{ crop: true }] }, { key: 'B', shots: [{ crop: true }] }, { key: 'C', shots: [{ src: 'a.html' }, { src: 'b.html' }] }] },
  { key: 'w', pickable: true, form: true, options: [{ key: 'A', shots: [{ crop: true }] }, { key: 'B', shots: [{ crop: true }] }] },
  { key: 's', pickable: false, options: [{ key: '', shots: [{ crop: true }] }] },
];

test('the show goes step by step, option by option, each option\'s screens in turn; words show as cards', () => {
  const slides = slidesOf(STEPS);
  assert.deepEqual(slides.map(s => `${s.si}${s.oi}${s.shi}`), ['000', '010', '020', '021', '10-1', '11-1', '200']);
  assert.equal(slideOfStep(slides, 2), 4);
  assert.equal(slideOfStep(slides, 3), 6);
  assert.equal(slideOfOption(slides, 0, 2), 2);
  assert.equal(slidesOf([]).length, 0);
});

test('keys: arrows and space move, 1–9 pick, N a note, F fullscreen, Esc leaves', () => {
  assert.deepEqual(showKey('ArrowRight'), { nav: 1 });
  assert.deepEqual(showKey('Space'), { nav: 1 });
  assert.deepEqual(showKey('ArrowLeft'), { nav: -1 });
  assert.deepEqual(showKey('Digit3'), { pick: 3 });
  assert.deepEqual(showKey('Numpad1'), { pick: 1 });
  assert.equal(showKey('Digit0'), null);
  assert.deepEqual(showKey('KeyN'), { note: true });
  assert.deepEqual(showKey('KeyF'), { full: true });
  assert.deepEqual(showKey('Escape'), { close: true });
  assert.deepEqual(showKey('Home'), { first: true });
  assert.equal(showKey('KeyX'), null);
});

test('a crop fills the width up to 1.5×; a live screen also fits the height', () => {
  assert.equal(fitScale(1000, 3000, 1500, 800), 1.5);
  assert.equal(fitScale(2000, 400, 1000, 800), 0.5);
  assert.equal(fitScale(1440, 900, 1440, 450, { whole: true }), 0.5);
  assert.equal(fitScale(0, 0, 100, 100), 1);
});
