const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./helpers/load');
const g = load('src/logic/Normalize.gs', 'src/logic/Validate.gs');

const goodCase = { dekaNo: 'ฎ.๘๑๗๒/๒๕๕๑', sections: ['193/30'], part: 1, facts: 'ข้อเท็จจริง', issue: 'ประเด็น', ruling: 'วินิจฉัย', principle: 'หลัก' };
const goodMcq = { question: 'ถาม', options: ['ก', 'ข', 'ค', 'ง'], answerIndex: 1, explanation: 'เพราะ' };
const goodEssay = { prompt: 'โจทย์', modelAnswer: 'ธง', keySections: ['55'], rubric: [{ point: 'ธง', weight: 60 }, { point: 'มาตรา', weight: 40 }] };
const ids = ['hook', 'facts', 'issue', 'ruling', 'principle'];
const tpl = ['question', 'two-party', 'issue', 'gavel', 'rule'];
const goodScript = () => ({
  postText: 'โพสต์',
  scenes: ids.map((id, i) => ({ id, title: 'ด่าใครผิดไหม', narration: 'บท', captions: ['คำบรรยาย'], highlight: 'ผิด', template: tpl[i], characters: ['plaintiff'] })),
});

test('validateCase accepts good case and normalizes dekaNo', () => {
  const r = g.validateCase(goodCase);
  assert.equal(r.ok, true);
  assert.equal(r.value.dekaNo, '8172/2551');
});
test('validateCase rejects missing ruling', () => {
  const r = g.validateCase({ ...goodCase, ruling: '' });
  assert.equal(r.ok, false);
  assert.match(r.errors[0], /ruling/);
});
test('validateCase rejects bad part and bad dekaNo', () => {
  assert.equal(g.validateCase({ ...goodCase, part: 7 }).ok, false);
  assert.equal(g.validateCase({ ...goodCase, dekaNo: 'abc' }).ok, false);
});
test('validateMcq needs 4 distinct options', () => {
  assert.equal(g.validateMcq(goodMcq).ok, true);
  assert.equal(g.validateMcq({ ...goodMcq, options: ['ก', 'ก', 'ข', 'ค'] }).ok, false);
  assert.equal(g.validateMcq({ ...goodMcq, answerIndex: 4 }).ok, false);
});
test('validateEssay rubric sums to 100', () => {
  assert.equal(g.validateEssay(goodEssay).ok, true);
  assert.equal(g.validateEssay({ ...goodEssay, rubric: [{ point: 'a', weight: 60 }, { point: 'b', weight: 30 }] }).ok, false);
  assert.equal(g.validateEssay({ ...goodEssay, keySections: [] }).ok, false);
});
test('validateScript accepts good script', () => {
  assert.equal(g.validateScript(goodScript()).ok, true);
});
test('validateScript rejects wrong scene order', () => {
  const s = goodScript(); [s.scenes[1], s.scenes[2]] = [s.scenes[2], s.scenes[1]];
  assert.equal(g.validateScript(s).ok, false);
});
test('validateScript rejects highlight outside title', () => {
  const s = goodScript(); s.scenes[0].highlight = 'ไม่มี';
  assert.equal(g.validateScript(s).ok, false);
});
test('validateScript rejects unknown character', () => {
  const s = goodScript(); s.scenes[0].characters = ['dragon'];
  assert.equal(g.validateScript(s).ok, false);
});
test('shuffleMcq keeps correct option text', () => {
  let seed = 0.7; const rand = () => (seed = (seed * 9301 + 0.49297) % 1);
  const m = { ...goodMcq, options: ['ก', 'ข', 'ค', 'ง'], answerIndex: 2 };
  const s = g.shuffleMcq(m, rand);
  assert.equal(s.options[s.answerIndex], 'ค');
  assert.deepEqual([...s.options].sort(), ['ก', 'ข', 'ค', 'ง']);
});
