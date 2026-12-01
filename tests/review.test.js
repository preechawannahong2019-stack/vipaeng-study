const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');
const g = load('src/logic/Review.gs');

let t = 0;
const a = (itemId, correct, extra = {}) => ({ ts: ++t, mode: 'mcq', itemId, correct, part: '1', ...extra });

test('wrong then right stays in queue', () => {
  assert.deepEqual(plain(g.reviewQueue([a('x', false), a('x', true)])), ['x']);
});
test('wrong then two rights leaves queue', () => {
  assert.deepEqual(plain(g.reviewQueue([a('x', false), a('x', true), a('x', true)])), []);
});
test('streak resets after another wrong', () => {
  assert.deepEqual(plain(g.reviewQueue([a('x', false), a('x', true), a('x', false), a('x', true)])), ['x']);
});
test('never-wrong items are not queued', () => {
  assert.deepEqual(plain(g.reviewQueue([a('y', true)])), []);
});
test('queue ordered by last wrong time, oldest first', () => {
  const q = g.reviewQueue([a('b', false), a('a', false), a('b', false)]);
  assert.deepEqual(plain(q), ['a', 'b']);
});
test('essay counts correct when score >= 60', () => {
  const q = g.reviewQueue([a('e', false, { mode: 'essay', score: 40 }), a('e', null, { mode: 'essay', score: 60 }), a('e', null, { mode: 'essay', score: 75 })]);
  assert.deepEqual(plain(q), []);
});
test('computeStats totals and weakest part ignores parts under 5', () => {
  const at = [];
  for (let i = 0; i < 5; i++) at.push(a('p1' + i, i < 4, { part: '1' }));     // 4/5
  for (let i = 0; i < 5; i++) at.push(a('p2' + i, i < 2, { part: '2' }));     // 2/5
  at.push(a('p3', false, { part: '3' }));                                    // 0/1 ignored
  const s = g.computeStats(at);
  assert.equal(s.total, 11);
  assert.equal(s.correct, 6);
  assert.deepEqual(plain(s.byPart['2']), { total: 5, correct: 2 });
  assert.equal(s.weakestPart, '2');
});
test('computeStats weakestPart null when no part has 5', () => {
  assert.equal(g.computeStats([a('z', false)]).weakestPart, null);
});
