const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./helpers/load');
const g = load('src/ui/js/Timeline.html');

const five = ['hook', 'facts', 'issue', 'ruling', 'principle'].map((id) => ({ id, captions: ['ก'] }));

test('timeline total includes outro', () => {
  const tl = g.buildTimeline(five, [5, 10, 6, 12, 8]);
  assert.equal(tl.total, 43.5);
  assert.equal(tl.scenes[1].start, 5);
  assert.equal(tl.scenes[4].end, 41);
});
test('captions split proportional to base characters', () => {
  const scenes = [{ id: 'hook', captions: ['กขค', 'กขคกขค'] }];
  const tl = g.buildTimeline(scenes, [9]);
  const c = tl.scenes[0].captions;
  assert.equal(c[0].end, 3);
  assert.equal(c[1].start, 3);
  assert.equal(c[1].end, 9);
});
test('tone marks and upper/lower vowels do not count', () => {
  const scenes = [{ id: 'hook', captions: ['ที่', 'ทอ'] }]; // ที่ = ท only base
  const tl = g.buildTimeline(scenes, [3]);
  assert.equal(tl.scenes[0].captions[0].end, 1);
});
test('captionAt finds caption and scene progress', () => {
  const tl = g.buildTimeline(five, [5, 10, 6, 12, 8]);
  const r = g.captionAt(tl, 10);
  assert.equal(r.sceneId, 'facts');
  assert.equal(r.sceneIndex, 1);
  assert.equal(r.caption, 'ก');
  assert.equal(r.sceneProgress, 0.5);
});
test('captionAt in outro', () => {
  const tl = g.buildTimeline(five, [5, 10, 6, 12, 8]);
  const r = g.captionAt(tl, 42);
  assert.equal(r.sceneId, 'outro');
  assert.equal(r.caption, null);
});
