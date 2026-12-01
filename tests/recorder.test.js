const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./helpers/load');

function fakes({ hiddenAfterMs = null } = {}) {
  const listeners = {};
  const doc = { hidden: false, addEventListener: (n, f) => { listeners[n] = f; }, removeEventListener: (n) => { delete listeners[n]; } };
  let ctxStart = Date.now();
  class AC { constructor() { ctxStart = Date.now(); this.state = 'running'; }
    get currentTime() { return (Date.now() - ctxStart) / 1000; }
    decodeAudioData(buf) { return Promise.resolve({ duration: 0.05 }); }
    createBufferSource() { return { connect() {}, start() {}, stop() {} }; }
    createMediaStreamDestination() { return { stream: { getAudioTracks: () => [] } }; }
    resume() { return Promise.resolve(); } close() { return Promise.resolve(); } }
  class MR { constructor(stream, opt) { this.opt = opt; this.state = 'inactive'; }
    static isTypeSupported(t) { return t.startsWith('video/webm'); }
    start() { this.state = 'recording'; }
    stop() { this.state = 'inactive'; this.ondataavailable && this.ondataavailable({ data: { size: 3 } }); setTimeout(() => this.onstop && this.onstop(), 0); } }
  const deps = {
    AudioContext: AC, MediaRecorder: MR, MediaStream: class { constructor(t) { this.t = t; } }, document: doc,
    fetch: () => Promise.resolve({ arrayBuffer: () => Promise.resolve(new ArrayBuffer(4)) }),
    requestAnimationFrame: (f) => setTimeout(f, 5), Blob: class { constructor(parts, o) { this.type = o.type; } },
  };
  if (hiddenAfterMs !== null) setTimeout(() => { doc.hidden = true; listeners.visibilitychange && listeners.visibilitychange(); }, hiddenAfterMs);
  const canvas = { captureStream: () => ({ getVideoTracks: () => [] }) };
  return { deps, canvas };
}
const g = load('src/ui/js/Recorder.html');

test('pickMime prefers H.264 + AAC mp4 when supported', () => {
  assert.equal(g.pickMime({ isTypeSupported: () => true }), 'video/mp4;codecs=avc1.640028,mp4a.40.2');
});
test('pickMime takes H.264 + Opus mp4 before generic mp4 (avoids VP9-in-MP4)', () => {
  const ok = ['video/mp4;codecs=avc1.42E028,opus', 'video/mp4'];
  assert.equal(g.pickMime({ isTypeSupported: (t) => ok.includes(t) }), 'video/mp4;codecs=avc1.42E028,opus');
});
test('pickMime falls back to webm vp9/opus', () => {
  assert.equal(g.pickMime({ isTypeSupported: (t) => t.startsWith('video/webm') }), 'video/webm;codecs=vp9,opus');
});
test('pickMime returns empty string when nothing is supported', () => {
  assert.equal(g.pickMime({ isTypeSupported: () => false }), '');
});
test('recordVideo resolves with a blob of the chosen type after total time', async () => {
  const { deps, canvas } = fakes();
  let frames = 0;
  const blob = await g.recordVideo({ canvas, audioUrls: ['data:a', 'data:b'], durations: [0.05, 0.05], total: 0.15, onFrame: () => frames++, onProgress: () => {}, deps });
  assert.equal(blob.type, 'video/webm;codecs=vp9,opus');
  assert.ok(frames > 0);
});
test('recordVideo rejects TAB_HIDDEN when the tab is hidden mid-recording', async () => {
  const { deps, canvas } = fakes({ hiddenAfterMs: 40 });
  await assert.rejects(g.recordVideo({ canvas, audioUrls: ['data:a'], durations: [1], total: 3, onFrame: () => {}, onProgress: () => {}, deps }), /TAB_HIDDEN/);
});
test('recordVideo refuses to start in a hidden tab', async () => {
  const { deps, canvas } = fakes();
  deps.document.hidden = true;
  await assert.rejects(g.recordVideo({ canvas, audioUrls: [], durations: [], total: 1, onFrame: () => {}, onProgress: () => {}, deps }), /TAB_HIDDEN/);
});
test('dataUrlToBase64 handles mime types containing commas', () => {
  assert.equal(g.dataUrlToBase64('data:video/mp4;codecs=avc1.42E028,opus;base64,QUJD'), 'QUJD');
  assert.equal(g.dataUrlToBase64('data:video/webm;base64,WFla'), 'WFla');
});
test('recordVideo uses a bitrate that keeps 90s under the 45MB Drive limit', async () => {
  const { deps, canvas } = fakes();
  let opt = null;
  const MR = deps.MediaRecorder;
  deps.MediaRecorder = class extends MR { constructor(s, o) { super(s, o); opt = o; } };
  deps.MediaRecorder.isTypeSupported = MR.isTypeSupported;
  await g.recordVideo({ canvas, audioUrls: [], durations: [], total: 0.05, onFrame: () => {}, onProgress: () => {}, deps });
  assert.ok(opt.videoBitsPerSecond * 92 / 8 < 40 * 1024 * 1024, String(opt.videoBitsPerSecond));
});
