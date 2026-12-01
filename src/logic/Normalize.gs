/** แปลงเลขไทยเป็นเลขอารบิก */
function thaiDigitsToArabic(s) {
  return String(s == null ? '' : s).replace(/[๐-๙]/g, function (d) {
    return String('๐๑๒๓๔๕๖๗๘๙'.indexOf(d));
  });
}

/**
 * คืนเลขฎีกาในรูป "เลข/ปี" เช่น "7497/2568" หรือ null ถ้าไม่ใช่เลขฎีกา
 * ปี พ.ศ. ต้องเป็นเลข 4 หลักระหว่าง 2400–2700
 */
function normalizeDekaNo(s) {
  if (!s) return null;
  var t = thaiDigitsToArabic(s);
  var m = t.match(/(\d{1,6})\s*\/\s*(\d{4})(?!\d)/);
  if (!m) return null;
  var year = Number(m[2]);
  if (year < 2400 || year > 2700) return null;
  return Number(m[1]) + '/' + year;
}

/** ดึงเลขมาตราทั้งหมดในข้อความ เช่น "ม.๑๙๓/๓๐, 203 ว.1" -> ["193/30","203"] */
function extractSections(text) {
  var t = thaiDigitsToArabic(text || '');
  var out = [];
  var re = /(?:มาตรา|ม\.)\s*(\d+(?:\/\d+)?)((?:\s*,\s*\d+(?:\/\d+)?)*)/g;
  var m;
  while ((m = re.exec(t))) {
    out.push(m[1]);
    if (m[2]) m[2].split(',').map(function (x) { return x.trim(); }).filter(Boolean).forEach(function (x) { out.push(x); });
  }
  return out.filter(function (x, i) { return out.indexOf(x) === i; });
}
