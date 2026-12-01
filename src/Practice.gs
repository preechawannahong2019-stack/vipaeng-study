function casesById_() {
  var m = {};
  dbList('Cases').forEach(function (c) { m[c.id] = c; });
  return m;
}

function pickRandom_(arr, n) {
  var a = arr.slice();
  for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
  return a.slice(0, n);
}

function recordAttempt_(mode, itemId, correct, score, part) {
  dbInsertMany('Attempts', [{ ts: Date.now(), mode: mode, itemId: itemId, correct: correct, score: score == null ? '' : score, part: String(part == null ? '' : part) }]);
}

/** ข้อปรนัยสำหรับฝึก (ไม่ส่ง answerIndex) mode: 'random' | 'review' */
function getMcqBatch(opts) {
  opts = opts || {};
  var cases = casesById_();
  var pool = dbList('Mcq', function (m) {
    if (m.status !== 'verified') return false;
    var c = cases[m.caseId];
    if (!c || c.status === 'rejected') return false;
    return !opts.part || (c && String(c.part) === String(opts.part));
  });
  if (opts.mode === 'review') {
    var q = reviewQueue(dbList('Attempts', function (a) { return a.mode === 'mcq'; }));
    var byId = {}; pool.forEach(function (m) { byId[m.id] = m; });
    pool = q.map(function (id) { return byId[id]; }).filter(Boolean);
  } else {
    pool = pickRandom_(pool, opts.n || 10);
  }
  return pool.slice(0, opts.n || 20).map(function (m) {
    var c = cases[m.caseId] || {};
    var s = shuffleMcq(m);
    return { id: m.id, caseId: m.caseId, question: s.question, options: s.options, dekaNo: c.dekaNo, sections: c.sections || [], part: String(c.part || ''), category: c.category || '', facts: c.facts, sourceLevel: c.sourceLevel || 'sheet', caseVerified: c.status === 'verified' };
  });
}

function submitMcq(mcqId, choiceText) {
  var m = dbGet('Mcq', mcqId);
  var c = dbGet('Cases', m.caseId) || {};
  var answerText = m.options[m.answerIndex];
  var correct = String(choiceText) === String(answerText);
  recordAttempt_('mcq', mcqId, correct, null, c.part);
  return { correct: correct, answerText: answerText, explanation: m.explanation, ruling: c.ruling, principle: c.principle, caseId: m.caseId, hasFullText: !!c.fullText, caseVerified: c.status === 'verified' };
}

function getEssay(opts) {
  opts = opts || {};
  var cases = casesById_();
  var tried = {};
  dbList('Attempts', function (a) { return a.mode === 'essay'; }).forEach(function (a) { tried[a.itemId] = true; });
  var pool = dbList('Essay', function (e) {
    var c = cases[e.caseId];
    return e.status === 'verified' && c && c.status !== 'rejected' && (!opts.part || (c && String(c.part) === String(opts.part)));
  });
  if (!pool.length) return null;
  var fresh = pool.filter(function (e) { return !tried[e.id]; });
  var e = pickRandom_(fresh.length ? fresh : pool, 1)[0];
  var c = cases[e.caseId] || {};
  return { id: e.id, prompt: e.prompt, keySectionsCount: (e.keySections || []).length, part: String(c.part || '') };
}

function gradeEssay(essayId, answer) {
  if (!String(answer || '').trim()) throw new Error('กรุณาเขียนคำตอบก่อนส่งตรวจ');
  var e = dbGet('Essay', essayId);
  var c = dbGet('Cases', e.caseId) || {};
  var found = extractSections(answer);
  var missing = (e.keySections || []).filter(function (s) { return found.indexOf(String(s)) < 0; });
  var g = geminiJson(promptGradeEssay(e, answer), validateGrade);
  recordAttempt_('essay', essayId, g.score >= 60, g.score, c.part);
  return { score: g.score, verdictCorrect: g.verdictCorrect, rubricScores: g.rubricScores || [], feedback: g.feedback, missingSections: missing, modelAnswer: e.modelAnswer, ruling: c.ruling, dekaNo: c.dekaNo, caseId: e.caseId };
}

function getFlashcards(opts) {
  opts = opts || {};
  return pickRandom_(dbList('Flashcards', function (f) { return f.status === 'verified' && (!opts.part || String(f.part) === String(opts.part)); }), 200);
}

function getStats() {
  var at = dbList('Attempts');
  var s = computeStats(at);
  s.reviewCount = reviewQueue(at.filter(function (a) { return a.mode === 'mcq'; })).length;
  s.verifiedMcq = dbList('Mcq', function (m) { return m.status === 'verified'; }).length;
  return s;
}

/** ค้นหาฎีกาสำหรับหน้าคลิป */
function searchCases(q) {
  var t = thaiDigitsToArabic(String(q || '')).trim();
  var no = normalizeDekaNo(t);
  return dbList('Cases', function (c) {
    if (c.status === 'rejected') return false;
    if (no) return c.dekaNo === no;
    return !t || (c.dekaNo + ' ' + c.category + ' ' + c.principle + ' ' + (c.sections || []).join(' ')).indexOf(t) >= 0;
  }).slice(0, 20).map(function (c) {
    return { id: c.id, dekaNo: c.dekaNo, category: c.category, principle: c.principle, part: c.part, hasFullText: !!c.fullText };
  });
}
