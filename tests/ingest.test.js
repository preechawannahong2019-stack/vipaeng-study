const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');
const { makeGas } = require('./helpers/gas-fakes');

const fresh = () => load('src/logic/Normalize.gs', 'src/logic/Validate.gs', 'src/logic/Prompts.gs', 'src/Db.gs', 'src/Config.gs', 'src/Ingest.gs', makeGas());
const base = { sections: ['173'], part: 2, facts: 'f', issue: 'i', ruling: 'r', principle: 'p' };

test('mergeCase unifies different spellings of the same deka number', () => {
  const g = fresh();
  let c = g.mergeCase(null, { ...base, dekaNo: '7497/2568' }, 's1');
  c = g.mergeCase(c, { ...base, dekaNo: '7497/2568' }, 's2');
  c = g.mergeCase(c, { ...base, dekaNo: '7497/2568', sections: ['55'] }, 's3');
  assert.deepEqual(plain(c.sourceIds), ['s1', 's2', 's3']);
  assert.deepEqual(plain(c.sections).sort(), ['173', '55']);
});
test('mergeCase never overwrites full text or verified content', () => {
  const g = fresh();
  const existing = { ...base, dekaNo: '1/2550', fullText: 'เต็ม', sourceLevel: 'full', status: 'verified', facts: 'เดิม', sourceIds: ['a'] };
  const c = g.mergeCase(existing, { ...base, dekaNo: '1/2550', facts: 'ใหม่' }, 'b');
  assert.equal(c.fullText, 'เต็ม');
  assert.equal(c.facts, 'เดิม');
  assert.equal(c.status, 'verified');
});
test('mergeCase new case is pending with sheet source level', () => {
  const c = fresh().mergeCase(null, { ...base, dekaNo: '2/2550' }, 's');
  assert.equal(c.status, 'pending');
  assert.equal(c.sourceLevel, 'sheet');
});

test('extractNextChunk stores cases, merges duplicates across files, advances cursor', () => {
  const g = fresh();
  const s1 = g.dbInsert('Sources', { fileId: 'f1', name: 'a.pdf', status: 'new', cursor: 1 });
  const s2 = g.dbInsert('Sources', { fileId: 'f2', name: 'b.pdf', status: 'new', cursor: 1 });
  g.geminiJsonWithPdf = (fileId, prompt, v) => v({ pageCount: 20, cases: [{ ...base, dekaNo: 'ฎ.๗๔๙๗/๒๕๖๘' }] }).value;
  const r1 = g.extractNextChunk(s1);
  assert.equal(r1.added, 1); assert.equal(r1.cursor, 16); assert.equal(r1.done, false);
  const r2 = g.extractNextChunk(s2);
  assert.equal(r2.merged, 1); assert.equal(r2.added, 0);
  assert.equal(g.dbList('Cases').length, 1);
  g.extractNextChunk(s1);
  assert.equal(g.dbGet('Sources', s1).status, 'done');
});
test('extractNextChunk marks unreadable PDF as error in Thai without throwing', () => {
  const g = fresh();
  const s = g.dbInsert('Sources', { fileId: 'f', name: 'x (Secured).pdf', status: 'new', cursor: 1 });
  g.geminiJsonWithPdf = () => { throw new Error('Gemini ตอบกลับผิดพลาด (400): The document has no pages.'); };
  const r = g.extractNextChunk(s);
  assert.equal(r.done, true);
  const src = g.dbGet('Sources', s);
  assert.equal(src.status, 'error');
  assert.match(src.error, /อ่านไฟล์นี้ไม่ได้/);
});
test('three empty chunks with no cases ever found marks error (likely scanned)', () => {
  const g = fresh();
  const s = g.dbInsert('Sources', { fileId: 'f', name: 'scan.pdf', status: 'new', cursor: 1 });
  g.geminiJsonWithPdf = (f, p, v) => v({ pageCount: 200, cases: [] }).value;
  g.extractNextChunk(s); g.extractNextChunk(s); const r = g.extractNextChunk(s);
  assert.equal(r.done, true);
  assert.match(g.dbGet('Sources', s).error, /สแกน/);
});
test('verifyItems applies edits and sets verified', () => {
  const g = fresh();
  const id = g.dbInsert('Mcq', { caseId: 'c', question: 'q', options: ['a', 'b', 'c', 'd'], answerIndex: 0, explanation: 'e', status: 'pending' });
  g.verifyItems('mcq', [id], { [id]: { question: 'แก้แล้ว' } });
  const m = g.dbGet('Mcq', id);
  assert.equal(m.status, 'verified'); assert.equal(m.question, 'แก้แล้ว');
  assert.equal(g.countPending(), 0);
});
test('verifyItems rejects an edit that breaks validation', () => {
  const g = fresh();
  const id = g.dbInsert('Mcq', { caseId: 'c', question: 'q', options: ['a', 'b', 'c', 'd'], answerIndex: 0, explanation: 'e', status: 'pending' });
  assert.throws(() => g.verifyItems('mcq', [id], { [id]: { options: ['a', 'a', 'c', 'd'] } }), /duplicates/);
});
test('guessPart reads ภาค from file name', () => {
  const g = fresh();
  assert.equal(g.guessPart('5.1 วิชา วิ.แพ่ง ภาค 2 อ.สมชาย.pdf'), '2');
  assert.equal(g.guessPart('พระธรรมนูญศาลยุติธรรม.pdf'), 'ธรรมนูญ');
  assert.equal(g.guessPart('Scopeวิ.แพ่ง.pdf'), '');
});
