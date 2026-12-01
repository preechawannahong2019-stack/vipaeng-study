const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');
const { makeGas } = require('./helpers/gas-fakes');

function seed() {
  const g = load('src/logic/Normalize.gs', 'src/logic/Validate.gs', 'src/logic/Review.gs', 'src/logic/Prompts.gs', 'src/Db.gs', 'src/Config.gs', 'src/Practice.gs', makeGas());
  const caseId = g.dbInsert('Cases', { dekaNo: '8172/2551', sections: ['193/30'], part: 1, facts: 'f', issue: 'i', ruling: 'r', principle: 'p', sourceLevel: 'sheet', status: 'verified' });
  const ok = g.dbInsert('Mcq', { caseId, question: 'ถามจริง', options: ['a', 'b', 'c', 'd'], answerIndex: 1, explanation: 'e', status: 'verified' });
  const pend = g.dbInsert('Mcq', { caseId, question: 'ยังไม่ตรวจ', options: ['a', 'b', 'c', 'd'], answerIndex: 0, explanation: 'e', status: 'pending' });
  const essay = g.dbInsert('Essay', { caseId, prompt: 'โจทย์', modelAnswer: 'ธง', keySections: ['193/30', '203'], rubric: [{ point: 'x', weight: 100 }], status: 'verified' });
  return { g, caseId, ok, pend, essay };
}

test('extractSections reads Thai digits, ม. and comma lists', () => {
  const { g } = seed();
  assert.deepEqual(plain(g.extractSections('ตาม ม.๑๙๓/๓๐, 203 และมาตรา 55')), ['193/30', '203', '55']);
});
test('getMcqBatch serves only verified items and hides the answer', () => {
  const { g } = seed();
  const b = g.getMcqBatch({ n: 10, mode: 'random' });
  assert.equal(b.length, 1);
  assert.equal(b[0].question, 'ถามจริง');
  assert.equal('answerIndex' in b[0], false);
  assert.equal(b[0].dekaNo, '8172/2551');
  assert.equal(b[0].sourceLevel, 'sheet');
});
test('getMcqBatch filters by part', () => {
  const { g } = seed();
  assert.equal(g.getMcqBatch({ part: '2', n: 10, mode: 'random' }).length, 0);
  assert.equal(g.getMcqBatch({ part: '1', n: 10, mode: 'random' }).length, 1);
});
test('submitMcq grades by option text and records attempt', () => {
  const { g, ok } = seed();
  const r = g.submitMcq(ok, 'a');
  assert.equal(r.correct, false);
  assert.equal(r.answerText, 'b');
  assert.equal(g.dbList('Attempts').length, 1);
  assert.equal(String(g.dbList('Attempts')[0].part), '1');
});
test('review mode serves only wrong items not yet mastered', () => {
  const { g, ok } = seed();
  assert.equal(g.getMcqBatch({ mode: 'review' }).length, 0);
  g.submitMcq(ok, 'a');
  assert.equal(g.getMcqBatch({ mode: 'review' }).length, 1);
  g.submitMcq(ok, 'b'); g.submitMcq(ok, 'b');
  assert.equal(g.getMcqBatch({ mode: 'review' }).length, 0);
});
test('gradeEssay finds missing sections in code, not AI', () => {
  const { g, essay } = seed();
  g.geminiJson = (p, v) => v({ score: 72, verdictCorrect: true, feedback: 'ดี' }).value;
  const r = g.gradeEssay(essay, 'วินิจฉัยว่า ตาม ม.๑๙๓/๓๐ อายุความเริ่มนับ...');
  assert.deepEqual(plain(r.missingSections), ['203']);
  assert.equal(r.score, 72);
  assert.equal(r.modelAnswer, 'ธง');
  assert.equal(g.dbList('Attempts')[0].mode, 'essay');
});
test('gradeEssay rejects empty answer', () => {
  const { g, essay } = seed();
  assert.throws(() => g.gradeEssay(essay, '  '), /เขียนคำตอบ/);
});
test('getStats includes review count', () => {
  const { g, ok } = seed();
  g.submitMcq(ok, 'a');
  const s = g.getStats();
  assert.equal(s.total, 1);
  assert.equal(s.reviewCount, 1);
});
