const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');
const g = load('src/logic/Audio.gs');

test('wav has 44-byte header plus data', () => {
  const w = g.pcmToWavBytes(new Array(48000).fill(0));
  assert.equal(w.length, 48044);
  assert.deepEqual(plain(w.slice(0, 4)), [82, 73, 70, 70]);       // RIFF
  assert.deepEqual(plain(w.slice(8, 12)), [87, 65, 86, 69]);      // WAVE
});
test('wav stores sample rate little-endian and data size', () => {
  const w = g.pcmToWavBytes(new Array(10).fill(1), 24000);
  const u = (i) => (w[i] & 255) | ((w[i + 1] & 255) << 8) | ((w[i + 2] & 255) << 16) | ((w[i + 3] & 255) << 24);
  assert.equal(u(24), 24000);
  assert.equal(u(40), 10);
  assert.equal(u(28), 48000); // byte rate
});
test('wav bytes are signed (-128..127) for Utilities.newBlob', () => {
  const w = g.pcmToWavBytes(new Array(70000).fill(0));
  assert.ok(w.every((b) => b >= -128 && b <= 127));
});
test('pcmDurationSec', () => {
  assert.equal(g.pcmDurationSec(96000, 24000), 2);
});
