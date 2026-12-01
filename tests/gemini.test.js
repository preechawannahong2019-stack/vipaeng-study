const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./helpers/load');
const { makeGas } = require('./helpers/gas-fakes');

function withFetch(responses) {
  const gas = makeGas();
  gas._props.GEMINI_API_KEY = 'k';
  const calls = [];
  gas.UrlFetchApp = { fetch: (url, opt) => { calls.push({ url, body: JSON.parse(opt.payload) }); const r = responses.shift(); return { getResponseCode: () => r.code || 200, getContentText: () => JSON.stringify(r.body) }; } };
  gas.Utilities.sleep = () => {};
  const g = load('src/logic/Normalize.gs', 'src/logic/Validate.gs', 'src/Config.gs', 'src/Gemini.gs', gas);
  return { g, calls };
}
const reply = (obj) => ({ body: { candidates: [{ content: { parts: [{ text: typeof obj === 'string' ? obj : JSON.stringify(obj) }] } }] } });
const mcq = { question: 'q', options: ['a', 'b', 'c', 'd'], answerIndex: 0, explanation: 'e' };

test('geminiJson returns validated value', () => {
  const { g } = withFetch([reply(mcq)]);
  assert.equal(g.geminiJson('p', g.validateMcq).question, 'q');
});
test('geminiJson strips code fences', () => {
  const { g } = withFetch([reply('```json\n' + JSON.stringify(mcq) + '\n```')]);
  assert.equal(g.geminiJson('p', g.validateMcq).answerIndex, 0);
});
test('geminiJson retries once with errors then succeeds', () => {
  const { g, calls } = withFetch([reply({ ...mcq, explanation: '' }), reply(mcq)]);
  assert.equal(g.geminiJson('p', g.validateMcq).explanation, 'e');
  assert.equal(calls.length, 2);
  assert.match(JSON.stringify(calls[1].body), /explanation/);
});
test('geminiJson throws AI_INVALID after two bad replies', () => {
  const { g } = withFetch([reply({}), reply('not json')]);
  assert.throws(() => g.geminiJson('p', g.validateMcq), /AI_INVALID/);
});
test('geminiJson surfaces http errors in Thai', () => {
  const { g } = withFetch([{ code: 400, body: { error: { message: 'API key not valid' } } }]);
  assert.throws(() => g.geminiJson('p', g.validateMcq), /Gemini ตอบกลับผิดพลาด \(400\)/);
});
test('geminiJson retries once on 503', () => {
  const { g, calls } = withFetch([{ code: 503, body: { error: { message: 'overloaded' } } }, reply(mcq)]);
  assert.equal(g.geminiJson('p', g.validateMcq).question, 'q');
  assert.equal(calls.length, 2);
});
test('geminiTts sends voice config and returns pcm', () => {
  const { g, calls } = withFetch([{ body: { candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/L16;codec=pcm;rate=24000', data: 'AAAA' } }] } }] } }]);
  const r = g.geminiTts('สวัสดี', { voice: 'Kore', style: 'อบอุ่น' });
  assert.equal(r.pcmBase64, 'AAAA');
  assert.equal(r.sampleRate, 24000);
  assert.equal(calls[0].body.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName, 'Kore');
  assert.match(calls[0].url, /gemini-2.5-flash-preview-tts/);
});
