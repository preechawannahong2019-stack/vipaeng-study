// บริการ Google Apps Script จำลองแบบ in-memory สำหรับทดสอบ
function makeSheet(name) {
  const rows = [];
  const width = () => rows.reduce((m, r) => Math.max(m, r.length), 0);
  const sheet = {
    _rows: rows,
    getName: () => name,
    getLastRow: () => rows.length,
    getLastColumn: () => width(),
    getMaxRows: () => 1000,
    _formats: [],
    appendRow: (r) => { rows.push(r.slice()); return sheet; },
    getDataRange: () => sheet.getRange(1, 1, Math.max(rows.length, 1), Math.max(width(), 1)),
    getRange: (r, c, nr = 1, nc = 1) => ({
      getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => (rows[r - 1 + i] || [])[c - 1 + j] ?? '')),
      setValues: (vals) => { vals.forEach((row, i) => { const R = rows[r - 1 + i] || (rows[r - 1 + i] = []); row.forEach((v, j) => { R[c - 1 + j] = v; }); }); },
      setFontWeight: () => {},
      setNumberFormat: (f) => { sheet._formats.push({ r, c, nr, nc, f }); },
    }),
    setFrozenRows: () => {},
  };
  return sheet;
}
function makeSpreadsheet(id) {
  const sheets = [makeSheet('Sheet1')];
  return {
    getId: () => id,
    getSheets: () => sheets,
    getSheetByName: (n) => sheets.find((s) => s.getName() === n) || null,
    insertSheet: (n) => { const s = makeSheet(n); sheets.push(s); return s; },
    deleteSheet: (s) => { sheets.splice(sheets.indexOf(s), 1); },
  };
}
function makeGas() {
  const props = {};
  const books = {};
  let uuid = 0;
  const locks = { held: 0, calls: 0 };
  return {
    PropertiesService: { getScriptProperties: () => ({
      getProperty: (k) => (k in props ? props[k] : null),
      setProperty: (k, v) => { props[k] = String(v); },
      setProperties: (o) => Object.assign(props, o),
      deleteProperty: (k) => { delete props[k]; },
      getProperties: () => ({ ...props }),
    }) },
    SpreadsheetApp: {
      create: (n) => { const id = 'ss' + Object.keys(books).length; books[id] = makeSpreadsheet(id); return books[id]; },
      openById: (id) => books[id],
    },
    Utilities: { getUuid: () => 'id-' + (++uuid) },
    LockService: { getScriptLock: () => ({ waitLock: () => { locks.held++; locks.calls++; }, releaseLock: () => { locks.held--; } }) },
    _locks: locks,
    _props: props,
  };
}
module.exports = { makeGas };
