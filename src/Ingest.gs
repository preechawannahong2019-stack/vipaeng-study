var CHUNK_PAGES = 15;
var TIME_BUDGET_MS = 4.5 * 60 * 1000;

/* ---------- คัดลอกไฟล์ทางลัดเข้า Drive ของผู้ใช้ (ทำต่อได้เมื่อเกินเวลา) ---------- */

/**
 * เดินโฟลเดอร์ต้นทางแบบเรียกซ้ำ ไฟล์ทางลัดจะคัดลอกไฟล์ปลายทางจริงมาเก็บ
 * เรียกซ้ำจนได้ done:true (สถานะเก็บใน Script Properties)
 */
function copyShortcutsToMyDrive(srcFolderId, destName) {
  var props = PropertiesService.getScriptProperties();
  var key = 'COPY_JOB_' + srcFolderId;
  var job = props.getProperty(key) ? JSON.parse(props.getProperty(key)) : null;
  if (!job) {
    var dest = DriveApp.createFolder(destName || 'วิแพ่ง (สำเนา)');
    job = { destFolderId: dest.getId(), queue: [{ src: srcFolderId, dest: dest.getId() }], copied: 0, skipped: [] };
  }
  var t0 = Date.now();
  while (job.queue.length && Date.now() - t0 < TIME_BUDGET_MS) {
    var item = job.queue[0];
    var src = DriveApp.getFolderById(item.src);
    var dest = DriveApp.getFolderById(item.dest);
    var existing = {};
    var de = dest.getFiles(); while (de.hasNext()) existing[de.next().getName()] = true;
    var df = dest.getFolders(); var existingFolders = {};
    while (df.hasNext()) { var f0 = df.next(); existingFolders[f0.getName()] = f0.getId(); }

    var files = src.getFiles();
    var timedOut = false;
    while (files.hasNext()) {
      if (Date.now() - t0 > TIME_BUDGET_MS) { timedOut = true; break; }
      var f = files.next();
      var name = f.getName();
      try {
        if (f.getMimeType() === MimeType.SHORTCUT) {
          var targetId = f.getTargetId();
          var targetMime = f.getTargetMimeType();
          if (targetMime === MimeType.FOLDER) {
            var subName = name;
            var subId = existingFolders[subName] || dest.createFolder(subName).getId();
            existingFolders[subName] = subId;
            job.queue.push({ src: targetId, dest: subId });
          } else if (!existing[name]) {
            DriveApp.getFileById(targetId).makeCopy(name, dest); existing[name] = true; job.copied++;
          }
        } else if (!existing[name]) {
          f.makeCopy(name, dest); existing[name] = true; job.copied++;
        }
      } catch (e) {
        job.skipped.push({ name: name, reason: 'ไม่มีสิทธิ์เข้าถึงหรือไฟล์ถูกลบ (' + e.message + ')' });
      }
    }
    if (!timedOut) {
      var folders = src.getFolders();
      while (folders.hasNext()) {
        var sf = folders.next();
        var sid = existingFolders[sf.getName()] || dest.createFolder(sf.getName()).getId();
        existingFolders[sf.getName()] = sid;
        job.queue.push({ src: sf.getId(), dest: sid });
      }
      job.queue.shift();
    }
  }
  var done = job.queue.length === 0;
  if (done) { props.deleteProperty(key); props.setProperty('CONTENT_FOLDER_ID', job.destFolderId); }
  else props.setProperty(key, JSON.stringify(job));
  return { done: done, copied: job.copied, skipped: job.skipped, destFolderId: job.destFolderId, remainingFolders: job.queue.length };
}

/* ---------- ลงทะเบียนไฟล์ PDF ---------- */

function guessPart(name) {
  var n = thaiDigitsToArabic(name);
  if (/ธรรมนูญ/.test(n)) return 'ธรรมนูญ';
  var m = n.match(/ภาค\s*([1-4])/);
  return m ? m[1] : '';
}

function registerSources(folderId) {
  folderId = folderId || PropertiesService.getScriptProperties().getProperty('CONTENT_FOLDER_ID');
  if (!folderId) throw new Error('ยังไม่ได้ระบุโฟลเดอร์เนื้อหา');
  var known = {};
  dbList('Sources').forEach(function (s) { known[s.fileId] = true; });
  var add = [];
  (function walk(folder) {
    var it = folder.getFilesByType(MimeType.PDF);
    while (it.hasNext()) {
      var f = it.next();
      if (!known[f.getId()]) { known[f.getId()] = true; add.push({ fileId: f.getId(), name: f.getName(), part: guessPart(f.getName()), status: 'new', cursor: 1, emptyRuns: 0 }); }
    }
    var sub = folder.getFolders();
    while (sub.hasNext()) walk(sub.next());
  })(DriveApp.getFolderById(folderId));
  dbInsertMany('Sources', add);
  return add.length;
}

function listSources() {
  return dbList('Sources').map(function (s) {
    var count = dbList('Cases', function (c) { return (c.sourceIds || []).indexOf(s.id) >= 0; }).length;
    return Object.assign(s, { caseCount: count });
  });
}

/* ---------- ดึงฎีกาจาก PDF ทีละช่วงหน้า ---------- */

/** ข้อผิดพลาดชั่วคราว (โควตา 429, เซิร์ฟเวอร์ 5xx, หมดเวลา) — ไม่ใช่ไฟล์เสีย */
function isTransientError_(e) {
  return /\((429|5\d\d)\)|timed? ?out|timeout|หมดเวลา|Address unavailable|Service invoked too many times|Exceeded maximum execution/i.test(String(e && e.message));
}

function retrySource(sourceId) {
  dbUpdate('Sources', sourceId, { status: 'reading', error: '', emptyRuns: 0 });
  return dbGet('Sources', sourceId);
}

function mergeCase(existing, incoming, sourceId) {
  if (!existing) {
    return Object.assign({}, incoming, { sourceIds: [sourceId], sourceLevel: 'sheet', status: 'pending', fullText: '' });
  }
  var out = Object.assign({}, existing);
  out.sourceIds = (existing.sourceIds || []).slice();
  if (out.sourceIds.indexOf(sourceId) < 0) out.sourceIds.push(sourceId);
  var secs = (existing.sections || []).slice();
  (incoming.sections || []).forEach(function (s) { if (secs.indexOf(s) < 0) secs.push(s); });
  out.sections = secs;
  var locked = existing.status === 'verified' || existing.sourceLevel === 'full';
  if (!locked) {
    ['facts', 'issue', 'ruling', 'principle'].forEach(function (k) {
      if (String(incoming[k] || '').length > String(existing[k] || '').length) out[k] = incoming[k];
    });
    if (!out.category && incoming.category) out.category = incoming.category;
  }
  return out;
}

function extractNextChunk(sourceId) {
  var src = dbGet('Sources', sourceId);
  if (!src) throw new Error('ไม่พบไฟล์');
  if (src.status === 'done' || src.status === 'error') return { done: true, added: 0, merged: 0, cursor: src.cursor };
  var from = Number(src.cursor) || 1;
  var to = from + CHUNK_PAGES - 1;
  var res;
  try {
    res = geminiJsonWithPdf(src.fileId, promptExtractCases(from, to), validateExtraction);
  } catch (e) {
    if (isTransientError_(e)) {
      dbUpdate('Sources', sourceId, { status: 'reading', error: 'รอโควตา/เครือข่าย แล้วอ่านต่ออัตโนมัติ' });
      return { done: false, transient: true, retryAfter: 45, added: 0, merged: 0, cursor: from };
    }
    var why = /AI_INVALID/.test(e.message) ? 'AI สรุปผลไม่สำเร็จซ้ำสองครั้ง' : e.message;
    dbUpdate('Sources', sourceId, { status: 'error', error: 'อ่านไฟล์นี้ไม่ได้ (อาจติดรหัส เป็นภาพสแกนคุณภาพต่ำ หรือใหญ่เกิน): ' + why });
    return { done: true, added: 0, merged: 0, cursor: from, error: true };
  }
  var byNo = {};
  dbList('Cases').forEach(function (c) { byNo[c.dekaNo] = c; });
  var added = 0, merged = 0;
  var inserts = [];
  res.cases.forEach(function (c) {
    if (c.part === '' || c.part == null) c.part = src.part || '';
    var ex = byNo[c.dekaNo];
    if (ex && ex.id) { dbUpdate('Cases', ex.id, mergeCase(ex, c, sourceId)); merged++; }
    else if (ex) { byNo[c.dekaNo] = mergeCase(ex, c, sourceId); merged++; }
    else { byNo[c.dekaNo] = mergeCase(null, c, sourceId); inserts.push(byNo[c.dekaNo]); added++; }
  });
  dbInsertMany('Cases', inserts);

  var cursor = to + 1;
  var emptyRuns = res.cases.length ? 0 : (Number(src.emptyRuns) || 0) + 1;
  var patch = { cursor: cursor, pageCount: res.pageCount, emptyRuns: emptyRuns, status: 'reading', error: '' };
  var foundAny = dbList('Cases', function (c) { return (c.sourceIds || []).indexOf(sourceId) >= 0; }).length > 0;
  var done = cursor > res.pageCount;
  if (!foundAny && emptyRuns >= 3) {
    patch.status = 'error';
    patch.error = 'ไม่พบฎีกาใน ' + (cursor - 1) + ' หน้าแรก ไฟล์อาจเป็นภาพสแกนที่อ่านไม่ออก หรือไม่มีฎีกาอ้างอิง';
    done = true;
  } else if (done) patch.status = 'done';
  dbUpdate('Sources', sourceId, patch);
  return { done: done, added: added, merged: merged, cursor: cursor, pageCount: res.pageCount };
}

/* ---------- ฎีกาฉบับเต็ม ---------- */

/** แนบฉบับเต็มกับฎีกาที่มีอยู่ หรือสร้างใหม่ถ้ายังไม่มี (caseId ว่างได้) */
function attachFullText(caseId, text) {
  text = String(text || '').trim();
  if (text.length < 200) throw new Error('ข้อความสั้นเกินไป กรุณาวางคำพิพากษาฉบับเต็ม');
  var c = caseId ? dbGet('Cases', caseId) : null;
  if (!c) {
    var no = normalizeDekaNo(text);
    if (!no) throw new Error('ไม่พบเลขฎีกาในข้อความ กรุณาใส่เลขฎีกา เช่น "คำพิพากษาศาลฎีกาที่ 1234/2560" ไว้บรรทัดแรก');
    c = dbList('Cases', function (x) { return x.dekaNo === no; })[0] || { dekaNo: no, sourceIds: [], sections: [] };
  }
  var fresh = geminiJson(promptAttachFullText(c, text), validateCase);
  var next = Object.assign({}, c, fresh, { fullText: storeFullText_(fresh.dekaNo || c.dekaNo, text), sourceLevel: 'full', status: 'pending', draftError: '' });
  if (c.id) {
    dbUpdate('Cases', c.id, next);
    // สรุปเปลี่ยน ข้อสอบเดิมต้องตรวจใหม่
    ['Mcq', 'Essay'].forEach(function (t) {
      dbList(t, function (x) { return x.caseId === c.id && x.status === 'verified'; }).forEach(function (x) { dbUpdate(t, x.id, { status: 'pending' }); });
    });
  } else next.id = dbInsert('Cases', next);
  next.fullText = text;
  return { id: next.id, dekaNo: next.dekaNo };
}

/* ---------- ร่างข้อสอบ ---------- */

function draftItems(caseId) {
  var c = dbGet('Cases', caseId);
  var d = geminiJson(promptDraftItems(c), validateDraft);
  var mcqId = dbInsert('Mcq', Object.assign({ caseId: caseId, status: 'pending' }, d.mcq));
  var essayId = dbInsert('Essay', Object.assign({ caseId: caseId, status: 'pending' }, d.essay));
  return { mcqId: mcqId, essayId: essayId };
}

/** ร่างข้อสอบให้ฎีกาที่ยังไม่มีข้อสอบ ทีละไม่เกิน n เรื่อง คืนจำนวนที่ยังเหลือ */
function draftNextBatch(n) {
  var has = {};
  dbList('Mcq').forEach(function (m) { has[m.caseId] = true; });
  var todo = dbList('Cases', function (c) { return !has[c.id] && c.status !== 'rejected' && !c.draftError; });
  var t0 = Date.now(), done = 0, ok = 0, errors = [];
  for (var i = 0; i < todo.length && done < (n || 5) && Date.now() - t0 < TIME_BUDGET_MS; i++) {
    done++;
    try { draftItems(todo[i].id); ok++; }
    catch (e) {
      errors.push('ฎ.' + todo[i].dekaNo + ': ' + e.message);
      if (!isTransientError_(e)) dbUpdate('Cases', todo[i].id, { draftError: e.message.slice(0, 300) });
    }
  }
  return { drafted: ok, remaining: Math.max(0, todo.length - done), errors: errors };
}

function draftFlashcards(codeFileId, n) {
  n = n || 50;
  var count = {};
  dbList('Cases').forEach(function (c) { (c.sections || []).forEach(function (s) { count[s] = (count[s] || 0) + 1; }); });
  var have = {};
  dbList('Flashcards').forEach(function (f) { have[f.section] = true; });
  var top = Object.keys(count).filter(function (s) { return !have[s]; }).sort(function (a, b) { return count[b] - count[a]; }).slice(0, n);
  var added = 0;
  for (var i = 0; i < top.length; i += 15) {
    var r = geminiJsonWithPdf(codeFileId, promptFlashcards(top.slice(i, i + 15)), validateFlashcards);
    added += dbInsertMany('Flashcards', r.cards.map(function (c) { return { section: c.section, text: c.text, keywords: c.keywords, part: c.part || '', status: 'pending' }; })).length;
  }
  return added;
}

/* ---------- ตรวจ/ยืนยัน ---------- */

var KIND_TABLE = { 'case': 'Cases', mcq: 'Mcq', essay: 'Essay', flashcard: 'Flashcards' };
var KIND_VALIDATOR = { 'case': function (o) { return validateCase(o); }, mcq: function (o) { return validateMcq(o); }, essay: function (o) { return validateEssay(o); }, flashcard: function (o) { return validateFlashcards({ cards: [o] }); } };

function listPending(kind, limit) {
  var t = KIND_TABLE[kind];
  var rows = dbList(t, function (x) { return x.status === 'pending'; }).slice(0, limit || 20);
  if (kind === 'mcq' || kind === 'essay') {
    var cases = {};
    dbList('Cases').forEach(function (c) { cases[c.id] = c; });
    rows.forEach(function (r) { var c = cases[r.caseId] || {}; r.dekaNo = c.dekaNo; r.sourceLevel = c.sourceLevel; r.ruling = c.ruling; });
  }
  return rows;
}

function countPending() {
  return Object.keys(KIND_TABLE).reduce(function (n, k) {
    return n + dbList(KIND_TABLE[k], function (x) { return x.status === 'pending'; }).length;
  }, 0);
}

function verifyItems(kind, ids, edits) {
  var t = KIND_TABLE[kind];
  edits = edits || {};
  ids.forEach(function (id) {
    var cur = dbGet(t, id);
    var next = Object.assign({}, cur, edits[id] || {});
    var r = KIND_VALIDATOR[kind](next);
    if (!r.ok) throw new Error((cur.dekaNo || cur.question || id) + ': ' + r.errors.join('; '));
    dbUpdate(t, id, Object.assign(edits[id] || {}, { status: 'verified' }));
  });
  return countPending();
}

function rejectItems(kind, ids) {
  ids.forEach(function (id) { dbUpdate(KIND_TABLE[kind], id, { status: 'rejected' }); });
  return countPending();
}
