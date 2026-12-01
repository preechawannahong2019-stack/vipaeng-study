/** ข้อถือว่าถูก: ปรนัยใช้ correct, เขียนตอบใช้ score >= 60 */
function isCorrect_(at) {
  return at.mode === 'essay' ? Number(at.score) >= 60 : at.correct === true || at.correct === 'TRUE';
}

/** itemId ที่เคยผิด และยังไม่ถูก 2 ครั้งติดกันหลังผิดครั้งล่าสุด เรียงตามเวลาผิดล่าสุด เก่าก่อน */
function reviewQueue(attempts) {
  var st = {};
  attempts.slice().sort(function (x, y) { return x.ts - y.ts; }).forEach(function (at) {
    var s = st[at.itemId] || (st[at.itemId] = { lastWrong: null, streak: 0 });
    if (isCorrect_(at)) s.streak++;
    else { s.lastWrong = at.ts; s.streak = 0; }
  });
  return Object.keys(st)
    .filter(function (k) { return st[k].lastWrong !== null && st[k].streak < 2; })
    .sort(function (x, y) { return st[x].lastWrong - st[y].lastWrong; });
}

function computeStats(attempts) {
  var out = { total: 0, correct: 0, byPart: {}, weakestPart: null };
  attempts.forEach(function (at) {
    var ok = isCorrect_(at);
    var p = String(at.part);
    var b = out.byPart[p] || (out.byPart[p] = { total: 0, correct: 0 });
    out.total++; b.total++;
    if (ok) { out.correct++; b.correct++; }
  });
  var worst = Infinity;
  Object.keys(out.byPart).forEach(function (p) {
    var b = out.byPart[p];
    if (b.total < 5) return;
    var rate = b.correct / b.total;
    if (rate < worst) { worst = rate; out.weakestPart = p; }
  });
  return out;
}
