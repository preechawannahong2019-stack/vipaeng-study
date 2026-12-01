// โหลดไฟล์ .gs / .html (เฉพาะเนื้อหาใน <script>) เข้า vm context เดียวกัน
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..', '..');

function source(rel) {
  const txt = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  if (!rel.endsWith('.html')) return txt;
  const parts = [...txt.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  return parts.join('\n');
}

function load(...rels) {
  const last = rels[rels.length - 1];
  const globals = typeof last === 'object' ? rels.pop() : {};
  const ctx = vm.createContext(Object.assign({ console, Math, Date, JSON, setTimeout, clearTimeout, Promise }, globals));
  // ทำให้ const/let ระดับบนสุดมองเห็นจากภายนอก: แปลงเป็น var
  for (const r of rels) {
    const code = source(r).replace(/^(const|let) /gm, 'var ');
    vm.runInContext(code, ctx, { filename: r });
  }
  return ctx;
}
const plain = (x) => JSON.parse(JSON.stringify(x));
module.exports = { load, plain };
