const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');
const { makeGas } = require('./helpers/gas-fakes');

function textDrive(gas) {
  const files = {}; let n = 0;
  gas.MimeType = { PLAIN_TEXT: 'text/plain', PDF: 'application/pdf' };
  const folder = (name) => ({ getId: () => 'fo-' + name, createFolder: (nm) => folder(nm), getFoldersByName: () => ({ hasNext: () => false }),
    createFile: (a, b) => { const id = 'tx' + (++n); files[id] = typeof a === 'string' ? b : a; return { getId: () => id, getUrl: () => id }; } });
  gas.DriveApp = { createFolder: folder, getFolderById: () => folder('x'),
    getFileById: (id) => ({ getBlob: () => ({ getDataAsString: () => files[id] }), getSize: () => gas._size || 1000 }) };
  return files;
}
const ALL = ['src/logic/Normalize.gs', 'src/logic/Validate.gs', 'src/logic/Review.gs', 'src/logic/Audio.gs', 'src/logic/Prompts.gs', 'src/Db.gs', 'src/Config.gs', 'src/Gemini.gs', 'src/Ingest.gs', 'src/Practice.gs', 'src/Video.gs'];
function fresh() { const gas = makeGas(); gas._props.GEMINI_API_KEY = 'k'; const files = textDrive(gas); const g = load(...ALL, gas); return { g, gas, files }; }
const base = { dekaNo: '5/2560', sections: ['173'], part: 2, facts: 'f', issue: 'i', ruling: 'r', principle: 'p' };

/* 1. Sheet coercion */
test('ensureSchema sets every table to plain-text format', () => {
  const { g, gas } = fresh(); g.ensureSchema();
  const ss = gas.SpreadsheetApp.openById(gas._props.DB_ID);
  for (const t of Object.keys(g.SCHEMA)) assert.ok(ss.getSheetByName(t)._formats.some((f) => f.f === '@'), t);
});
test('formula-like text is escaped on write and read back unchanged', () => {
  const { g, gas } = fresh();
  const id = g.dbInsert('Cases', { ...base, facts: '- ข้อแรก', issue: '=ประเด็น' });
  const ss = gas.SpreadsheetApp.openById(gas._props.DB_ID);
  const row = ss.getSheetByName('Cases')._rows[1];
  assert.equal(row[g.SCHEMA.Cases.indexOf('facts')], "'- ข้อแรก");
  const c = g.dbGet('Cases', id);
  assert.equal(c.facts, '- ข้อแรก'); assert.equal(c.issue, '=ประเด็น');
});
test('Date cells are returned as ISO strings (safe for google.script.run)', () => {
  const { g, gas } = fresh();
  const id = g.dbInsert('Cases', { ...base });
  const ss = gas.SpreadsheetApp.openById(gas._props.DB_ID);
  ss.getSheetByName('Cases')._rows[1][g.SCHEMA.Cases.indexOf('updatedAt')] = new Date('2026-12-01T00:00:00Z');
  assert.equal(typeof g.dbGet('Cases', id).updatedAt, 'string');
});

/* 2. long full text */
test('full text over the cell limit is stored in Drive and used for the video script', () => {
  const { g } = fresh();
  const long = 'คำพิพากษาศาลฎีกาที่ 5/2560 ' + 'ก'.repeat(60000);
  g.geminiJson = (p, v) => v(v === g.validateCase ? { ...base } : null).value;
  const c = g.attachFullText('', long);
  const stored = g.dbGet('Cases', c.id);
  assert.ok(String(stored.fullText).length < 1000);
  let seen = '';
  g.geminiJson = (p) => { seen = p; throw new Error('stop'); };
  assert.throws(() => g.startVideo(c.id), /stop/);
  assert.ok(seen.includes('ก'.repeat(60000)));
});

/* 3. inline PDF threshold */
test('PDFs over 14MB go through the File API, not inline', () => {
  const { g, gas } = fresh();
  gas._size = 15 * 1024 * 1024;
  let parts = null;
  g.geminiFileUri_ = () => 'files/abc';
  g.geminiJson = (p, v, extra) => { parts = extra; return 'ok'; };
  g.geminiJsonWithPdf('f', 'p', (x) => x);
  assert.equal(parts[0].file_data.file_uri, 'files/abc');
});

/* 4. transient errors */
test('a 429 keeps the source readable and asks the client to wait', () => {
  const { g } = fresh();
  const s = g.dbInsert('Sources', { fileId: 'f', name: 'a.pdf', status: 'new', cursor: 1 });
  g.geminiJsonWithPdf = () => { throw new Error('Gemini ตอบกลับผิดพลาด (429): quota'); };
  const r = g.extractNextChunk(s);
  assert.equal(r.done, false); assert.equal(r.transient, true); assert.ok(r.retryAfter >= 30);
  assert.equal(g.dbGet('Sources', s).status, 'reading');
});
test('retrySource resets an errored source', () => {
  const { g } = fresh();
  const s = g.dbInsert('Sources', { fileId: 'f', name: 'a.pdf', status: 'error', error: 'x', cursor: 16 });
  g.retrySource(s);
  const src = g.dbGet('Sources', s);
  assert.equal(src.status, 'reading'); assert.equal(src.error, ''); assert.equal(Number(src.emptyRuns), 0);
});

/* 5. draft loop */
test('draftNextBatch records failures and does not retry them forever', () => {
  const { g } = fresh();
  for (let i = 1; i <= 5; i++) g.dbInsert('Cases', { ...base, dekaNo: i + '/2560', status: 'pending' });
  g.geminiJson = () => { throw new Error('AI_INVALID: bad'); };
  const r1 = g.draftNextBatch(4);
  assert.equal(r1.errors.length, 4); assert.equal(r1.remaining, 1);
  const r2 = g.draftNextBatch(4);
  assert.equal(r2.remaining, 0);
  assert.ok(g.dbList('Cases').every((c) => c.draftError));
});

/* 6. unverified / rejected cases */
test('draftNextBatch skips rejected cases', () => {
  const { g } = fresh();
  g.dbInsert('Cases', { ...base, status: 'rejected' });
  assert.equal(g.draftNextBatch(4).remaining, 0);
});
test('practice hides items whose case was rejected and flags unverified cases', () => {
  const { g } = fresh();
  const rej = g.dbInsert('Cases', { ...base, dekaNo: '1/2560', status: 'rejected' });
  const pen = g.dbInsert('Cases', { ...base, dekaNo: '2/2560', status: 'pending' });
  const m = { question: 'q', options: ['a', 'b', 'c', 'd'], answerIndex: 0, explanation: 'e', status: 'verified' };
  g.dbInsert('Mcq', { ...m, caseId: rej }); const mp = g.dbInsert('Mcq', { ...m, caseId: pen });
  const b = g.getMcqBatch({ mode: 'random', n: 10 });
  assert.equal(b.length, 1); assert.equal(b[0].caseVerified, false);
  assert.equal(g.submitMcq(mp, 'a').caseVerified, false);
});
test('attaching full text sends the case questions back for review', () => {
  const { g } = fresh();
  const cid = g.dbInsert('Cases', { ...base, status: 'verified' });
  const mid = g.dbInsert('Mcq', { caseId: cid, question: 'q', options: ['a', 'b', 'c', 'd'], answerIndex: 0, explanation: 'e', status: 'verified' });
  const eid = g.dbInsert('Essay', { caseId: cid, prompt: 'p', modelAnswer: 'm', keySections: ['1'], rubric: [{ point: 'x', weight: 100 }], status: 'verified' });
  g.geminiJson = (p, v) => v({ ...base }).value;
  g.attachFullText(cid, 'คำพิพากษาศาลฎีกาที่ 5/2560 ' + 'ข'.repeat(300));
  assert.equal(g.dbGet('Mcq', mid).status, 'pending');
  assert.equal(g.dbGet('Essay', eid).status, 'pending');
});

/* 7. locking */
test('inserts and updates hold the script lock and release it', () => {
  const { g, gas } = fresh();
  const id = g.dbInsert('Cases', { ...base });
  g.dbUpdate('Cases', id, { facts: 'x' });
  assert.ok(gas._locks.calls >= 2); assert.equal(gas._locks.held, 0);
});
