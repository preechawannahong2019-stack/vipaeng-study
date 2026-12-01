var SCHEMA = {
  Sources: ['id', 'fileId', 'name', 'part', 'status', 'cursor', 'pageCount', 'emptyRuns', 'error', 'updatedAt'],
  Cases: ['id', 'dekaNo', 'sections', 'part', 'category', 'facts', 'issue', 'ruling', 'principle', 'fullText', 'sourceLevel', 'sourceIds', 'status', 'updatedAt'],
  Mcq: ['id', 'caseId', 'question', 'options', 'answerIndex', 'explanation', 'status'],
  Essay: ['id', 'caseId', 'prompt', 'modelAnswer', 'keySections', 'rubric', 'status'],
  Flashcards: ['id', 'section', 'text', 'keywords', 'part', 'status'],
  Attempts: ['ts', 'mode', 'itemId', 'correct', 'score', 'part'],
  Videos: ['id', 'caseId', 'script', 'audioIds', 'durations', 'fileId', 'postText', 'status', 'updatedAt'],
};
var JSON_COLS = ['sections', 'sourceIds', 'options', 'keySections', 'rubric', 'keywords', 'script', 'audioIds', 'durations'];
var DB_NAME = 'ระบบเรียนรู้ วิ.แพ่ง - ข้อมูล';

var dbCache_ = null;
function db_() {
  if (dbCache_) return dbCache_;
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('DB_ID');
  var ss = id ? SpreadsheetApp.openById(id) : null;
  if (!ss) {
    ss = SpreadsheetApp.create(DB_NAME);
    props.setProperty('DB_ID', ss.getId());
  }
  dbCache_ = ss;
  return ss;
}

function ensureSchema() {
  var ss = db_();
  Object.keys(SCHEMA).forEach(function (name) {
    var sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);
    if (sh.getLastRow() === 0) {
      sh.appendRow(SCHEMA[name]);
      sh.setFrozenRows(1);
    }
  });
  var def = ss.getSheetByName('Sheet1') || ss.getSheetByName('ชีต1');
  if (def && ss.getSheets().length > 1 && def.getLastRow() === 0) ss.deleteSheet(def);
}

function sheet_(table) {
  if (!SCHEMA[table]) throw new Error('ไม่รู้จักตาราง ' + table);
  var sh = db_().getSheetByName(table);
  if (!sh) { ensureSchema(); sh = db_().getSheetByName(table); }
  return sh;
}

function toRow_(table, obj) {
  return SCHEMA[table].map(function (k) {
    var v = obj[k];
    if (v === undefined || v === null) return '';
    if (JSON_COLS.indexOf(k) >= 0 || (typeof v === 'object')) return JSON.stringify(v);
    return v;
  });
}

function fromRow_(table, row) {
  var o = {};
  SCHEMA[table].forEach(function (k, i) {
    var v = row[i];
    if (JSON_COLS.indexOf(k) >= 0 && typeof v === 'string' && v !== '') {
      try { v = JSON.parse(v); } catch (e) { /* เก็บเป็นข้อความเดิม */ }
    }
    o[k] = v;
  });
  return o;
}

function readAll_(table) {
  var sh = sheet_(table);
  var n = sh.getLastRow();
  if (n < 2) return [];
  return sh.getRange(2, 1, n - 1, SCHEMA[table].length).getValues();
}

function dbList(table, filterFn) {
  var rows = readAll_(table).map(function (r) { return fromRow_(table, r); });
  return filterFn ? rows.filter(filterFn) : rows;
}

function dbGet(table, id) {
  var rows = readAll_(table);
  for (var i = 0; i < rows.length; i++) if (rows[i][0] === id) return fromRow_(table, rows[i]);
  return null;
}

function dbInsert(table, obj) {
  return dbInsertMany(table, [obj])[0];
}

function dbInsertMany(table, objs) {
  if (!objs.length) return [];
  var sh = sheet_(table);
  var hasId = SCHEMA[table][0] === 'id';
  var ids = [];
  var rows = objs.map(function (o) {
    var c = Object.assign({}, o);
    if (hasId && !c.id) c.id = Utilities.getUuid();
    if (SCHEMA[table].indexOf('updatedAt') >= 0) c.updatedAt = new Date().toISOString();
    ids.push(c.id);
    return toRow_(table, c);
  });
  var start = sh.getLastRow() + 1;
  sh.getRange(start, 1, rows.length, SCHEMA[table].length).setValues(rows);
  return ids;
}

function dbUpdate(table, id, patch) {
  var sh = sheet_(table);
  var rows = readAll_(table);
  for (var i = 0; i < rows.length; i++) {
    if (rows[i][0] !== id) continue;
    var cur = fromRow_(table, rows[i]);
    var next = Object.assign(cur, patch, { id: id });
    if (SCHEMA[table].indexOf('updatedAt') >= 0) next.updatedAt = new Date().toISOString();
    sh.getRange(i + 2, 1, 1, SCHEMA[table].length).setValues([toRow_(table, next)]);
    return next;
  }
  throw new Error('ไม่พบรายการ ' + id + ' ในตาราง ' + table);
}
