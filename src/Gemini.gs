var GEMINI_BASE_ = 'https://generativelanguage.googleapis.com';
// base64 ขยายไฟล์ ~33% และคำขอ inline รวมต้องไม่เกิน ~20MB
var INLINE_PDF_MAX = 14 * 1024 * 1024;

function geminiCall_(model, body) {
  var url = GEMINI_BASE_ + '/v1beta/models/' + model + ':generateContent';
  var opt = { method: 'post', contentType: 'application/json', payload: JSON.stringify(body), muteHttpExceptions: true, headers: { 'x-goog-api-key': getApiKey_() } };
  for (var attempt = 0; attempt < 2; attempt++) {
    var res = UrlFetchApp.fetch(url, opt);
    var code = res.getResponseCode();
    var data;
    try { data = JSON.parse(res.getContentText()); } catch (e) { data = {}; }
    if (code === 200) return data;
    if ((code === 429 || code >= 500) && attempt === 0) { Utilities.sleep(3000); continue; }
    var msg = (data.error && data.error.message) || res.getContentText().slice(0, 200);
    throw new Error('Gemini ตอบกลับผิดพลาด (' + code + '): ' + msg);
  }
}

function textOf_(data) {
  var parts = (((data.candidates || [])[0] || {}).content || {}).parts || [];
  return parts.map(function (p) { return p.text || ''; }).join('');
}

function parseJsonLoose_(text) {
  var t = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  return JSON.parse(t);
}

/**
 * ส่ง prompt (และส่วนแนบ) แล้วตรวจผลด้วย validator ผิดรูปลองใหม่ 1 ครั้งพร้อมแจ้งข้อผิดพลาด
 * extraParts: [{inline_data:{...}}] หรือ [{file_data:{...}}]
 */
function geminiJson(prompt, validator, extraParts) {
  var model = getSettings().textModel;
  var userParts = (extraParts || []).concat([{ text: prompt }]);
  var contents = [{ role: 'user', parts: userParts }];
  var lastErrors = [];
  for (var round = 0; round < 2; round++) {
    var data = geminiCall_(model, { contents: contents, generationConfig: { responseMimeType: 'application/json', temperature: 0.3 } });
    var text = textOf_(data);
    var obj = null;
    try { obj = parseJsonLoose_(text); lastErrors = []; } catch (e) { lastErrors = ['JSON ไม่ถูกต้อง: ' + e.message]; }
    if (obj) {
      var r = validator(obj);
      if (r.ok) return r.value;
      lastErrors = r.errors;
    }
    contents = contents.concat([
      { role: 'model', parts: [{ text: text || '{}' }] },
      { role: 'user', parts: [{ text: 'คำตอบก่อนหน้าไม่ผ่านการตรวจ: ' + lastErrors.join('; ') + '\nแก้ไขแล้วตอบ JSON ใหม่ทั้งหมดตามรูปแบบเดิม' }] },
    ]);
  }
  throw new Error('AI_INVALID: ' + lastErrors.join('; '));
}

/** อ่าน PDF ใน Drive: ≤18MB แนบ inline, ใหญ่กว่านั้นอัปโหลดผ่าน Gemini File API (เก็บ uri ไว้ใช้ซ้ำ 40 ชม.) */
function geminiJsonWithPdf(fileId, prompt, validator) {
  var file = DriveApp.getFileById(fileId);
  var part;
  if (file.getSize() <= INLINE_PDF_MAX) {
    part = { inline_data: { mime_type: 'application/pdf', data: Utilities.base64Encode(file.getBlob().getBytes()) } };
  } else {
    part = { file_data: { mime_type: 'application/pdf', file_uri: geminiFileUri_(file) } };
  }
  return geminiJson(prompt, validator, [part]);
}

function geminiFileUri_(file) {
  var props = PropertiesService.getScriptProperties();
  var key = 'GFILE_' + file.getId();
  var cached = props.getProperty(key);
  if (cached) {
    var c = JSON.parse(cached);
    if (c.exp > Date.now()) return c.uri;
  }
  var blob = file.getBlob();
  var size = blob.getBytes().length;
  var start = UrlFetchApp.fetch(GEMINI_BASE_ + '/upload/v1beta/files', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { 'x-goog-api-key': getApiKey_(), 'X-Goog-Upload-Protocol': 'resumable', 'X-Goog-Upload-Command': 'start', 'X-Goog-Upload-Header-Content-Length': String(size), 'X-Goog-Upload-Header-Content-Type': 'application/pdf' },
    payload: JSON.stringify({ file: { display_name: file.getName() } }),
  });
  var h = start.getAllHeaders();
  var uploadUrl = h['x-goog-upload-url'] || h['X-Goog-Upload-URL'];
  if (!uploadUrl) throw new Error('อัปโหลดไฟล์ใหญ่ไป Gemini ไม่สำเร็จ: ' + start.getContentText().slice(0, 200));
  var up = UrlFetchApp.fetch(uploadUrl, {
    method: 'post', muteHttpExceptions: true, contentType: 'application/pdf',
    headers: { 'X-Goog-Upload-Offset': '0', 'X-Goog-Upload-Command': 'upload, finalize' }, payload: blob.getBytes(),
  });
  var info = JSON.parse(up.getContentText());
  if (!info.file || !info.file.uri) throw new Error('อัปโหลดไฟล์ใหญ่ไป Gemini ไม่สำเร็จ');
  props.setProperty(key, JSON.stringify({ uri: info.file.uri, exp: Date.now() + 40 * 3600 * 1000 }));
  return info.file.uri;
}

/** เสียงพากย์: คืน PCM 16-bit mono base64 */
function geminiTts(text, opts) {
  var s = getSettings();
  opts = opts || {};
  var voice = opts.voice || s.ttsVoice;
  var style = opts.style || s.ttsStyle;
  var body = {
    contents: [{ parts: [{ text: (style ? style + ': ' : '') + text }] }],
    generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } } },
  };
  var data = geminiCall_(s.ttsModel, body);
  var parts = (((data.candidates || [])[0] || {}).content || {}).parts || [];
  var audio = parts.filter(function (p) { return p.inlineData && p.inlineData.data; })[0];
  if (!audio) throw new Error('Gemini ไม่ได้ส่งเสียงกลับมา ลองใหม่อีกครั้ง');
  var m = String(audio.inlineData.mimeType || '').match(/rate=(\d+)/);
  return { pcmBase64: audio.inlineData.data, sampleRate: m ? Number(m[1]) : 24000 };
}

/** ทดสอบด้วยมือใน editor: ต้องได้ JSON และไฟล์ WAV สั้นใน Drive */
function devTestGemini() {
  var r = geminiJson('ตอบ JSON {"question":"ฟ้องซ้อนคืออะไร","options":["ก","ข","ค","ง"],"answerIndex":0,"explanation":"ทดสอบ"}', validateMcq);
  Logger.log(JSON.stringify(r));
  var t = geminiTts('สวัสดีครับ วันนี้เรามาเล่าฎีกาเรื่องฟ้องซ้อนกัน');
  var bytes = pcmToWavBytes(Utilities.base64Decode(t.pcmBase64), t.sampleRate);
  var f = DriveApp.createFile(Utilities.newBlob(bytes, 'audio/wav', 'ทดสอบเสียง.wav'));
  Logger.log(f.getUrl());
}
