var SETTING_KEYS = {
  brandName: ['BRAND_NAME', 'ฎีกาเข้าใจง่าย · วิ.แพ่ง'],
  showAuthor: ['SHOW_AUTHOR', 'false'],
  authorLine: ['AUTHOR_LINE', ''],
  ttsVoice: ['TTS_VOICE', 'Charon'],
  ttsStyle: ['TTS_STYLE', 'เล่าเรื่องแบบเป็นกันเอง ชัดเจน น้ำเสียงอบอุ่น'],
  textModel: ['GEMINI_TEXT_MODEL', 'gemini-2.5-flash'],
  ttsModel: ['GEMINI_TTS_MODEL', 'gemini-2.5-flash-preview-tts'],
};

function getSettings() {
  var p = PropertiesService.getScriptProperties();
  var out = {};
  Object.keys(SETTING_KEYS).forEach(function (k) {
    var v = p.getProperty(SETTING_KEYS[k][0]);
    out[k] = v === null || v === '' ? SETTING_KEYS[k][1] : v;
  });
  out.showAuthor = out.showAuthor === 'true' || out.showAuthor === true;
  out.hasApiKey = !!p.getProperty('GEMINI_API_KEY');
  return out;
}

function saveSettings(patch) {
  var p = PropertiesService.getScriptProperties();
  Object.keys(patch || {}).forEach(function (k) {
    if (k === 'apiKey') { if (patch.apiKey) p.setProperty('GEMINI_API_KEY', String(patch.apiKey).trim()); return; }
    if (SETTING_KEYS[k]) p.setProperty(SETTING_KEYS[k][0], String(patch[k]));
  });
  return getSettings();
}

function getApiKey_() {
  var k = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
  if (!k) throw new Error('ยังไม่ได้ตั้งค่า Gemini API key (ไปที่แท็บ "ตั้งค่า")');
  return k;
}
