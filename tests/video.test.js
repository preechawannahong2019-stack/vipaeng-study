const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');
const { makeGas } = require('./helpers/gas-fakes');

function setup() {
  const gas = makeGas();
  const files = {};
  let n = 0;
  const folder = (name) => ({ id: 'fo' + (++n), getId() { return this.id; }, getName: () => name, createFolder: (nm) => folder(nm), getFoldersByName: () => ({ hasNext: () => false }), createFile: (blob) => { const id = 'fi' + (++n); files[id] = blob; return { getId: () => id, getUrl: () => 'https://drive/' + id }; } });
  gas.DriveApp = { createFolder: (nm) => folder(nm), getFolderById: () => folder('x'), getFileById: (id) => ({ getBlob: () => ({ getBytes: () => files[id].bytes }) }) };
  gas.Utilities.base64Decode = (s) => Array.from(Buffer.from(s, 'base64')).map((b) => (b > 127 ? b - 256 : b));
  gas.Utilities.base64Encode = (a) => Buffer.from(a.map((b) => b & 255)).toString('base64');
  gas.Utilities.newBlob = (bytes, mime, name) => ({ bytes, mime, name, getBytes: () => bytes });
  const g = load('src/logic/Normalize.gs', 'src/logic/Validate.gs', 'src/logic/Audio.gs', 'src/logic/Prompts.gs', 'src/Db.gs', 'src/Config.gs', 'src/Video.gs', gas);
  return { g, files };
}
const ids = ['hook', 'facts', 'issue', 'ruling', 'principle'];
const tpl = ['question', 'two-party', 'issue', 'gavel', 'rule'];
const script = { postText: 'โพสต์', scenes: ids.map((id, i) => ({ id, title: 'หัวข้อ', highlight: 'หัว', narration: 'บทพากย์ ' + id, captions: ['ท่อน'], template: tpl[i], characters: [] })) };

test('startVideo asks for full text and never calls AI when missing', () => {
  const { g } = setup();
  let called = false; g.geminiJson = () => { called = true; };
  const cid = g.dbInsert('Cases', { dekaNo: '1/2550', facts: 'f', fullText: '' });
  const r = g.startVideo(cid);
  assert.equal(r.needFullText, true);
  assert.equal(r.dekaNo, '1/2550');
  assert.equal(called, false);
});
test('startVideo creates a video row from the validated script', () => {
  const { g } = setup();
  g.geminiJson = (p, v) => v(script).value;
  const cid = g.dbInsert('Cases', { dekaNo: '1/2550', facts: 'f', fullText: 'เต็ม' });
  const r = g.startVideo(cid);
  const v = g.dbGet('Videos', r.videoId);
  assert.equal(v.postText, 'โพสต์');
  assert.equal(v.script.scenes.length, 5);
});
test('synthesizeScene stores wav and computes duration from pcm length', () => {
  const { g, files } = setup();
  g.geminiJson = (p, v) => v(script).value;
  const cid = g.dbInsert('Cases', { dekaNo: '1/2550', facts: 'f', fullText: 'เต็ม' });
  const { videoId } = g.startVideo(cid);
  let sent = null;
  g.geminiTts = (text) => { sent = text; return { pcmBase64: Buffer.alloc(96000).toString('base64'), sampleRate: 24000 }; };
  const r = g.synthesizeScene(videoId, 1);
  assert.equal(r.duration, 2);
  assert.equal(sent, 'บทพากย์ facts');
  assert.equal(files[r.audioFileId].bytes.length, 96044);
  assert.equal(plain(g.dbGet('Videos', videoId).durations)[1], 2);
});
test('getVideoBundle returns wav data urls and brand settings', () => {
  const { g } = setup();
  g.geminiJson = (p, v) => v(script).value;
  g.geminiTts = () => ({ pcmBase64: Buffer.alloc(48).toString('base64'), sampleRate: 24000 });
  const cid = g.dbInsert('Cases', { dekaNo: '1/2550', facts: 'f', fullText: 'เต็ม' });
  const { videoId } = g.startVideo(cid);
  for (let i = 0; i < 5; i++) g.synthesizeScene(videoId, i);
  const b = g.getVideoBundle(videoId);
  assert.equal(b.audio.length, 5);
  assert.match(b.audio[0], /^data:audio\/wav;base64,UklGR/);
  assert.equal(b.settings.brandName, 'ฎีกาเข้าใจง่าย · วิ.แพ่ง');
  assert.equal(b.dekaNo, '1/2550');
});
test('getVideoBundle refuses when narration is incomplete', () => {
  const { g } = setup();
  g.geminiJson = (p, v) => v(script).value;
  const cid = g.dbInsert('Cases', { dekaNo: '1/2550', facts: 'f', fullText: 'เต็ม' });
  const { videoId } = g.startVideo(cid);
  assert.throws(() => g.getVideoBundle(videoId), /เสียงพากย์ยังไม่ครบ/);
});
test('saveVideoFile rejects files over 45MB', () => {
  const { g } = setup();
  const vid = g.dbInsert('Videos', { caseId: 'c', status: 'script' });
  const big = 'A'.repeat(Math.ceil(46 * 1024 * 1024 * 4 / 3));
  assert.throws(() => g.saveVideoFile(vid, big, 'video/mp4'), /ใหญ่เกิน/);
});
