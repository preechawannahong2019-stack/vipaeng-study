const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./helpers/load');
const g = load('src/logic/Normalize.gs', 'src/logic/Validate.gs', 'src/logic/Prompts.gs');

const c = { dekaNo: '8172/2551', sections: ['193/30'], part: 1, facts: 'ข้อเท็จจริง', issue: 'ประเด็น', ruling: 'วินิจฉัย', principle: 'หลัก', fullText: 'ข้อความฉบับเต็ม' };

test('promptVideoScript lists every character id', () => {
  const p = g.promptVideoScript(c);
  for (const id of g.CHARACTER_IDS) assert.ok(p.includes(id), id);
});
test('promptVideoScript forbids copying from summaries and uses full text', () => {
  const p = g.promptVideoScript(c);
  assert.match(p, /ห้ามคัดลอก/);
  assert.ok(p.includes('ข้อความฉบับเต็ม'));
});
test('promptVideoScript throws without full text', () => {
  assert.throws(() => g.promptVideoScript({ ...c, fullText: '' }), /NEED_FULL_TEXT/);
});
test('promptExtractCases names the page range', () => {
  assert.match(g.promptExtractCases(16, 30), /16.*30/);
});
test('validateExtraction keeps valid cases and counts rejects', () => {
  const r = g.validateExtraction({ pageCount: 40, cases: [c, { ...c, ruling: '' }] });
  assert.equal(r.ok, true);
  assert.equal(r.value.cases.length, 1);
  assert.equal(r.value.rejected, 1);
});
test('validateExtraction requires pageCount', () => {
  assert.equal(g.validateExtraction({ cases: [] }).ok, false);
});
test('validateDraft requires both mcq and essay', () => {
  const mcq = { question: 'q', options: ['a', 'b', 'c', 'd'], answerIndex: 0, explanation: 'e' };
  const essay = { prompt: 'p', modelAnswer: 'm', keySections: ['1'], rubric: [{ point: 'x', weight: 100 }] };
  assert.equal(g.validateDraft({ mcq, essay }).ok, true);
  assert.equal(g.validateDraft({ mcq }).ok, false);
});
test('validateGrade clamps nothing and needs 0..100', () => {
  assert.equal(g.validateGrade({ score: 70, verdictCorrect: true, feedback: 'ดี' }).ok, true);
  assert.equal(g.validateGrade({ score: 120, verdictCorrect: true, feedback: 'ดี' }).ok, false);
});
test('validateFlashcards needs keywords present in text', () => {
  assert.equal(g.validateFlashcards({ cards: [{ section: '55', text: 'บุคคลใดถูกโต้แย้งสิทธิ', keywords: ['โต้แย้งสิทธิ'] }] }).ok, true);
  assert.equal(g.validateFlashcards({ cards: [{ section: '55', text: 'บุคคลใด', keywords: ['ไม่มี'] }] }).ok, false);
});
