import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crossEntropyScore, scoreQuestion, totalPoints } from '../scoring.js';

const question = (values, { R = 10, k = 1 } = {}) => ({
  parameters: { R, k },
  predictions: values.map((value, i) => ({ user: `user${i}`, value })),
});
const points = (question) => scoreQuestion(question).map(({ points }) => points);

test('matches the formula, worked out by hand', () => {
  // 0.9 · ln(0.9/0.5) + 0.1 · ln(0.1/0.5)
  assert.ok(Math.abs(crossEntropyScore(90, 90, 50) - 0.368064) < 1e-6);
});

test('rewards moving towards the reference and punishes moving away from it', () => {
  assert.ok(crossEntropyScore(90, 80, 50) > 0);
  assert.ok(crossEntropyScore(90, 50, 80) < 0);
  assert.equal(crossEntropyScore(90, 70, 70), 0);
});

test('is highest for predicting exactly the reference', () => {
  const scores = Array.from({ length: 99 }, (_, i) => crossEntropyScore(73, i + 1, 50));
  assert.equal(scores.indexOf(Math.max(...scores)) + 1, 73);
});

test('treats yes and no symmetrically', () => {
  assert.ok(Math.abs(crossEntropyScore(90, 80, 50) - crossEntropyScore(10, 20, 50)) < 1e-12);
});

test('scores against the final prediction, not against 50%', () => {
  const [first, second, last] = points(question([90, 50, 90]));
  assert.equal(first, crossEntropyScore(90, 90, 50));
  assert.equal(second, crossEntropyScore(90, 50, 90));
  assert.ok(first > 0 && second < 0);
  assert.equal(last, 10);
});

test('gives exactly the last k users the bonus', () => {
  const isBonus = (question) => points(question).map((p) => p === 10);
  assert.deepEqual(isBonus(question([20, 30, 40, 60], { k: 2 })), [false, false, true, true]);
  assert.deepEqual(isBonus(question([20, 30], { k: 5 })), [true, true]);
});

test('handles a question without predictions', () => {
  assert.deepEqual(scoreQuestion(question([])), []);
});

test('adds up points over several questions', () => {
  const totals = totalPoints([question([90, 90]), question([60, 90], { R: 5 })]);
  assert.equal(totals.get('user0'), crossEntropyScore(90, 90, 50) + crossEntropyScore(90, 60, 50));
  assert.equal(totals.get('user1'), 15);
});
