const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');
const { makeGas } = require('./helpers/gas-fakes');

const fresh = () => load('src/Db.gs', 'src/Config.gs', makeGas());

test('ensureSchema creates every table with headers', () => {
  const g = fresh();
  g.ensureSchema();
  const ss = g.SpreadsheetApp.openById(g.PropertiesService.getScriptProperties().getProperty('DB_ID'));
  for (const t of Object.keys(g.SCHEMA)) {
    const sh = ss.getSheetByName(t);
    assert.ok(sh, t);
    assert.deepEqual(plain(sh._rows[0]), plain(g.SCHEMA[t]));
  }
});
test('ensureSchema is idempotent', () => {
  const g = fresh();
  g.ensureSchema(); g.ensureSchema();
  const ss = g.SpreadsheetApp.openById(g.PropertiesService.getScriptProperties().getProperty('DB_ID'));
  assert.equal(ss.getSheetByName('Cases')._rows.length, 1);
});
test('insert then get round-trips JSON columns', () => {
  const g = fresh();
  const id = g.dbInsert('Mcq', { caseId: 'c1', question: 'q', options: ['a', 'b', 'c', 'd'], answerIndex: 2, explanation: 'e', status: 'pending' });
  const m = g.dbGet('Mcq', id);
  assert.deepEqual(plain(m.options), ['a', 'b', 'c', 'd']);
  assert.equal(m.answerIndex, 2);
});
test('update changes only patch fields', () => {
  const g = fresh();
  const id = g.dbInsert('Cases', { dekaNo: '1/2550', facts: 'f', status: 'pending', sections: ['55'] });
  g.dbUpdate('Cases', id, { status: 'verified' });
  const c = g.dbGet('Cases', id);
  assert.equal(c.status, 'verified');
  assert.equal(c.facts, 'f');
  assert.deepEqual(plain(c.sections), ['55']);
});
test('dbList filters', () => {
  const g = fresh();
  g.dbInsert('Cases', { dekaNo: '1/2550', status: 'pending' });
  g.dbInsert('Cases', { dekaNo: '2/2550', status: 'verified' });
  assert.equal(g.dbList('Cases', (c) => c.status === 'verified').length, 1);
});
test('dbInsertMany appends in one call', () => {
  const g = fresh();
  g.dbInsertMany('Attempts', [{ ts: 1, itemId: 'a' }, { ts: 2, itemId: 'b' }]);
  assert.equal(g.dbList('Attempts').length, 2);
});
test('settings never expose api key', () => {
  const g = fresh();
  g.saveSettings({ apiKey: 'SECRET', brandName: 'แบรนด์' });
  const s = g.getSettings();
  assert.equal(s.hasApiKey, true);
  assert.equal(s.brandName, 'แบรนด์');
  assert.ok(!JSON.stringify(plain(s)).includes('SECRET'));
});
test('settings defaults', () => {
  const s = fresh().getSettings();
  assert.equal(s.brandName, 'ฎีกาเข้าใจง่าย · วิ.แพ่ง');
  assert.equal(s.showAuthor, false);
  assert.equal(s.ttsVoice, 'Charon');
  assert.equal(s.textModel, 'gemini-3.8-flash');
  assert.equal(s.ttsModel, 'gemini-3.1-flash-tts-preview');
});
