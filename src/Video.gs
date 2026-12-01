var MAX_VIDEO_BYTES = 45 * 1024 * 1024;

function videoRootFolder_() {
  var p = PropertiesService.getScriptProperties();
  var id = p.getProperty('VIDEO_FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { /* สร้างใหม่ */ } }
  var f = DriveApp.createFolder('คลิปฎีกา');
  p.setProperty('VIDEO_FOLDER_ID', f.getId());
  return f;
}

function videoFolder_(dekaNo) {
  var root = videoRootFolder_();
  var name = 'ฎ.' + String(dekaNo).replace('/', '-');
  var it = root.getFoldersByName(name);
  return it.hasNext() ? it.next() : root.createFolder(name);
}

/** เริ่มทำคลิป: ต้องมีฎีกาฉบับเต็มก่อนเสมอ */
function startVideo(caseId) {
  var c = dbGet('Cases', caseId);
  if (!c) throw new Error('ไม่พบฎีกา');
  if (!c.fullText || !String(c.fullText).trim()) return { needFullText: true, caseId: caseId, dekaNo: c.dekaNo };
  c.fullText = loadFullText_(c.fullText);
  var script = geminiJson(promptVideoScript(c), validateScript);
  var videoId = dbInsert('Videos', { caseId: caseId, script: script, audioIds: [], durations: [], postText: script.postText, status: 'script' });
  return { videoId: videoId, script: script, dekaNo: c.dekaNo };
}

function synthesizeScene(videoId, sceneIndex) {
  var v = dbGet('Videos', videoId);
  var c = dbGet('Cases', v.caseId) || {};
  var scene = v.script.scenes[sceneIndex];
  var tts = geminiTts(scene.narration);
  var pcm = Utilities.base64Decode(tts.pcmBase64);
  var wav = pcmToWavBytes(pcm, tts.sampleRate);
  var file = videoFolder_(c.dekaNo).createFile(Utilities.newBlob(wav, 'audio/wav', (sceneIndex + 1) + '-' + scene.id + '.wav'));
  var duration = Math.round(pcmDurationSec(pcm.length, tts.sampleRate) * 1000) / 1000;
  var audioIds = (v.audioIds || []).slice(); audioIds[sceneIndex] = file.getId();
  var durations = (v.durations || []).slice(); durations[sceneIndex] = duration;
  dbUpdate('Videos', videoId, { audioIds: audioIds, durations: durations, status: 'voiced' });
  return { audioFileId: file.getId(), duration: duration };
}

function getVideoBundle(videoId) {
  var v = dbGet('Videos', videoId);
  var c = dbGet('Cases', v.caseId) || {};
  var n = v.script.scenes.length;
  var ids = v.audioIds || [];
  for (var i = 0; i < n; i++) if (!ids[i]) throw new Error('เสียงพากย์ยังไม่ครบ (ช่วงที่ ' + (i + 1) + ')');
  var s = getSettings();
  return {
    videoId: videoId, dekaNo: c.dekaNo, sections: c.sections || [], script: v.script, durations: v.durations, postText: v.postText,
    audio: ids.map(function (id) { return 'data:audio/wav;base64,' + Utilities.base64Encode(DriveApp.getFileById(id).getBlob().getBytes()); }),
    settings: { brandName: s.brandName, showAuthor: s.showAuthor, authorLine: s.authorLine },
  };
}

function saveVideoFile(videoId, base64, mime) {
  if (String(base64).length * 3 / 4 > MAX_VIDEO_BYTES) throw new Error('ไฟล์ใหญ่เกิน 45MB บันทึกลง Drive ไม่ได้ ใช้ปุ่มดาวน์โหลดแทน');
  var v = dbGet('Videos', videoId);
  var c = dbGet('Cases', v.caseId) || {};
  var ext = /mp4/.test(mime) ? 'mp4' : 'webm';
  var file = videoFolder_(c.dekaNo).createFile(Utilities.newBlob(Utilities.base64Decode(base64), mime.split(';')[0], 'ฎ.' + String(c.dekaNo).replace('/', '-') + '.' + ext));
  dbUpdate('Videos', videoId, { fileId: file.getId(), status: 'done' });
  return { fileId: file.getId(), url: file.getUrl() };
}

function previewVoice(voice, style) {
  var t = geminiTts('สวัสดีครับ วันนี้เรามาดูฎีกาที่หลายคนเข้าใจผิดกันครับ ว่าฟ้องซ้อนจริง ๆ แล้วหมายถึงอะไร', { voice: voice, style: style });
  return 'data:audio/wav;base64,' + Utilities.base64Encode(pcmToWavBytes(Utilities.base64Decode(t.pcmBase64), t.sampleRate));
}

function listVideos() {
  var cases = {};
  dbList('Cases').forEach(function (c) { cases[c.id] = c; });
  return dbList('Videos').reverse().slice(0, 20).map(function (v) {
    return { id: v.id, dekaNo: (cases[v.caseId] || {}).dekaNo, status: v.status, fileId: v.fileId, updatedAt: v.updatedAt };
  });
}

function getCaseBrief(caseId) {
  var c = dbGet('Cases', caseId);
  if (!c) return null;
  return { id: c.id, dekaNo: c.dekaNo, category: c.category, principle: c.principle, part: c.part, hasFullText: !!c.fullText, sourceLevel: c.sourceLevel };
}
