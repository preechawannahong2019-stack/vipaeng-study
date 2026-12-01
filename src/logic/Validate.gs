var CHARACTER_IDS = ['plaintiff', 'defendant', 'judge', 'lawyer', 'witness', 'house', 'land', 'contract', 'money', 'court', 'document', 'car'];
var SCENE_IDS = ['hook', 'facts', 'issue', 'ruling', 'principle'];
var SCENE_LABELS = { hook: 'เปิดคดี', facts: 'ข้อเท็จจริง', issue: 'ประเด็น', ruling: 'ศาลวินิจฉัย', principle: 'หลักจำ' };
var SCENE_TEMPLATES = ['question', 'two-party', 'issue', 'gavel', 'rule'];
var PARTS = [1, 2, 3, 4, 'ธรรมนูญ'];

function nonEmpty_(v) { return typeof v === 'string' && v.trim().length > 0; }
function result_(errors, value) { return errors.length ? { ok: false, errors: errors } : { ok: true, errors: [], value: value }; }

function validateCase(o) {
  var e = [];
  if (!o || typeof o !== 'object') return result_(['case: not an object']);
  var dekaNo = normalizeDekaNo(o.dekaNo);
  if (!dekaNo) e.push('dekaNo: invalid');
  ['facts', 'issue', 'ruling', 'principle'].forEach(function (k) { if (!nonEmpty_(o[k])) e.push(k + ': required'); });
  if (!Array.isArray(o.sections)) e.push('sections: must be array');
  var part = (typeof o.part === 'string' && /^\d$/.test(o.part)) ? Number(o.part) : o.part;
  if (PARTS.indexOf(part) < 0) e.push('part: must be 1-4 or ธรรมนูญ');
  // ruling ต้องมาก่อนในรายการข้อผิดพลาดถ้ามี เพื่อให้อ่านง่าย
  e.sort(function (a, b) { return (b.indexOf('ruling') === 0) - (a.indexOf('ruling') === 0); });
  return result_(e, Object.assign({}, o, {
    dekaNo: dekaNo, part: part,
    sections: (o.sections || []).map(function (s) { return thaiDigitsToArabic(String(s)).replace(/^(มาตรา|ม\.)\s*/, '').trim(); }),
  }));
}

function validateMcq(o) {
  var e = [];
  if (!o || typeof o !== 'object') return result_(['mcq: not an object']);
  if (!nonEmpty_(o.question)) e.push('question: required');
  if (!Array.isArray(o.options) || o.options.length !== 4) e.push('options: need exactly 4');
  else {
    if (!o.options.every(nonEmpty_)) e.push('options: empty option');
    var trimmed = o.options.map(function (x) { return String(x).trim(); });
    if (trimmed.some(function (x, i) { return trimmed.indexOf(x) !== i; })) e.push('options: duplicates');
  }
  if (!(Number.isInteger(o.answerIndex) && o.answerIndex >= 0 && o.answerIndex <= 3)) e.push('answerIndex: 0-3');
  if (!nonEmpty_(o.explanation)) e.push('explanation: required');
  return result_(e, o);
}

function validateEssay(o) {
  var e = [];
  if (!o || typeof o !== 'object') return result_(['essay: not an object']);
  if (!nonEmpty_(o.prompt)) e.push('prompt: required');
  if (!nonEmpty_(o.modelAnswer)) e.push('modelAnswer: required');
  if (!Array.isArray(o.keySections) || o.keySections.length < 1) e.push('keySections: need at least 1');
  if (!Array.isArray(o.rubric) || !o.rubric.length) e.push('rubric: required');
  else {
    var sum = o.rubric.reduce(function (a, r) { return a + Number(r.weight || 0); }, 0);
    if (sum !== 100) e.push('rubric: weights must sum to 100 (got ' + sum + ')');
    if (!o.rubric.every(function (r) { return nonEmpty_(r.point); })) e.push('rubric: point required');
  }
  return result_(e, Object.assign({}, o, {
    keySections: (o.keySections || []).map(function (s) { return thaiDigitsToArabic(String(s)).replace(/^(มาตรา|ม\.)\s*/, '').trim(); }),
  }));
}

function validateScript(o) {
  var e = [];
  if (!o || typeof o !== 'object') return result_(['script: not an object']);
  if (!nonEmpty_(o.postText)) e.push('postText: required');
  if (!Array.isArray(o.scenes) || o.scenes.length !== 5) e.push('scenes: need exactly 5');
  else o.scenes.forEach(function (s, i) {
    var p = 'scenes[' + i + ']';
    if (!s || s.id !== SCENE_IDS[i]) { e.push(p + '.id: expected ' + SCENE_IDS[i]); return; }
    if (!nonEmpty_(s.title)) e.push(p + '.title: required');
    if (!nonEmpty_(s.narration)) e.push(p + '.narration: required');
    if (!Array.isArray(s.captions) || !s.captions.length || !s.captions.every(nonEmpty_)) e.push(p + '.captions: need at least 1');
    if (!nonEmpty_(s.highlight) || String(s.title || '').indexOf(s.highlight) < 0) e.push(p + '.highlight: must be part of title');
    if (SCENE_TEMPLATES.indexOf(s.template) < 0) e.push(p + '.template: unknown');
    if (!Array.isArray(s.characters) || s.characters.some(function (c) { return CHARACTER_IDS.indexOf(c) < 0; })) e.push(p + '.characters: unknown id');
  });
  return result_(e, o);
}

function shuffleMcq(mcq, rand) {
  rand = rand || Math.random;
  var idx = [0, 1, 2, 3];
  for (var i = idx.length - 1; i > 0; i--) {
    var j = Math.floor(rand() * (i + 1));
    var t = idx[i]; idx[i] = idx[j]; idx[j] = t;
  }
  return Object.assign({}, mcq, {
    options: idx.map(function (k) { return mcq.options[k]; }),
    answerIndex: idx.indexOf(mcq.answerIndex),
  });
}

/** ผลการอ่าน PDF หนึ่งช่วงหน้า: เก็บเฉพาะฎีกาที่ผ่านการตรวจ และนับจำนวนที่ถูกตัด */
function validateExtraction(o) {
  if (!o || typeof o !== 'object') return result_(['extraction: not an object']);
  var e = [];
  if (!(Number(o.pageCount) > 0)) e.push('pageCount: required positive number');
  if (!Array.isArray(o.cases)) e.push('cases: must be array');
  if (e.length) return result_(e);
  var good = [], rejected = 0;
  o.cases.forEach(function (c) { var r = validateCase(c); if (r.ok) good.push(r.value); else rejected++; });
  return result_([], { pageCount: Number(o.pageCount), cases: good, rejected: rejected });
}

function validateDraft(o) {
  if (!o || typeof o !== 'object') return result_(['draft: not an object']);
  var m = validateMcq(o.mcq), es = validateEssay(o.essay);
  var e = m.errors.map(function (x) { return 'mcq.' + x; }).concat(es.errors.map(function (x) { return 'essay.' + x; }));
  return result_(e, { mcq: m.value, essay: es.value });
}

function validateGrade(o) {
  if (!o || typeof o !== 'object') return result_(['grade: not an object']);
  var e = [];
  var s = Number(o.score);
  if (!(isFinite(s) && s >= 0 && s <= 100)) e.push('score: 0-100');
  if (typeof o.verdictCorrect !== 'boolean') e.push('verdictCorrect: boolean');
  if (!nonEmpty_(o.feedback)) e.push('feedback: required');
  return result_(e, Object.assign({}, o, { score: Math.round(s) }));
}

function validateFlashcards(o) {
  if (!o || !Array.isArray(o.cards) || !o.cards.length) return result_(['cards: need at least 1']);
  var e = [];
  o.cards.forEach(function (c, i) {
    if (!nonEmpty_(String(c.section || ''))) e.push('cards[' + i + '].section: required');
    if (!nonEmpty_(c.text)) e.push('cards[' + i + '].text: required');
    if (!Array.isArray(c.keywords) || !c.keywords.length || c.keywords.some(function (k) { return String(c.text).indexOf(k) < 0; }))
      e.push('cards[' + i + '].keywords: each must appear in text');
  });
  return result_(e, { cards: o.cards.map(function (c) { return Object.assign({}, c, { section: thaiDigitsToArabic(String(c.section)).replace(/^(มาตรา|ม\.)\s*/, '').trim() }); }) });
}
