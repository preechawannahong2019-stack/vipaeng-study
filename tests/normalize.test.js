const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./helpers/load');
const g = load('src/logic/Normalize.gs');

test('thaiDigitsToArabic converts Thai digits', () => {
  assert.equal(g.thaiDigitsToArabic('ม.๑๙๓/๓๐'), 'ม.193/30');
});
test('normalizeDekaNo handles Thai digits and prefix', () => {
  assert.equal(g.normalizeDekaNo('ฎ.๗๔๙๗/๒๕๖๘'), '7497/2568');
});
test('normalizeDekaNo handles full prefix', () => {
  assert.equal(g.normalizeDekaNo('คำพิพากษาศาลฎีกาที่ 7497/2568'), '7497/2568');
});
test('normalizeDekaNo tolerates spaces around slash', () => {
  assert.equal(g.normalizeDekaNo('ฎีกา 815 / 2551'), '815/2551');
});
test('normalizeDekaNo rejects section numbers', () => {
  assert.equal(g.normalizeDekaNo('มาตรา 193/30'), null);
});
test('normalizeDekaNo rejects empty', () => {
  assert.equal(g.normalizeDekaNo(''), null);
  assert.equal(g.normalizeDekaNo(null), null);
});
