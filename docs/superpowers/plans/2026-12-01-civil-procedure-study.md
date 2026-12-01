# ระบบเรียนรู้ วิ.แพ่ง + ระบบสร้างคลิปสรุปฎีกา — แผนการสร้าง

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** เว็บแอป Google Apps Script สำหรับฝึก วิ.แพ่ง 4 โหมด พร้อมคลังข้อสอบที่ AI ร่างแต่ผู้ใช้ต้องยืนยันก่อนใช้ และปุ่มเดียวสร้างคลิปสรุปฎีกาแนวตั้ง 9:16 มีเสียงพากย์

**Architecture:** ฝั่งเซิร์ฟเวอร์ (`.gs`) จัดการ Sheet/Drive/Gemini ฝั่งหน้าเว็บ (`.html` ผ่าน HtmlService) เป็นแอปหน้าเดียว ตรรกะที่ไม่แตะบริการของ Google แยกไว้ใน `src/logic/*.gs` และ `src/ui/js/*.html` เพื่อทดสอบด้วย Node ได้ คลิปสร้างในเบราว์เซอร์ด้วย canvas + WebAudio + MediaRecorder

**Tech Stack:** Google Apps Script (V8), HtmlService, SpreadsheetApp, DriveApp + Advanced Drive Service v3, Gemini API (ข้อความ, PDF, TTS), Node 22 `node:test` สำหรับทดสอบตรรกะ, `clasp` สำหรับส่งโค้ดขึ้น (หรือคัดลอกวางเองได้)

**Spec:** `docs/superpowers/specs/2026-12-01-civil-procedure-study-design.md`

## Global Constraints

- ข้อสอบ/การ์ดทุกชิ้นที่ AI สร้างบันทึกด้วย `status = 'pending'` โหมดฝึกอ่านเฉพาะ `status = 'verified'`
- ฎีกาแต่ละเรื่องมี `sourceLevel`: `'sheet'` (ป้าย "สรุปจากชีท ยังไม่เทียบฉบับเต็ม") หรือ `'full'` (ป้าย "เทียบฉบับเต็มแล้ว")
- สร้างคลิปได้เฉพาะฎีกาที่ `fullText` ไม่ว่าง บทคลิปเขียนจาก `fullText` เท่านั้น
- บทคลิปมี 5 ช่วงตามลำดับ: `hook` เปิดคดี, `facts` ข้อเท็จจริง, `issue` ประเด็น, `ruling` ศาลวินิจฉัย, `principle` หลักจำ — ป้ายภาษาไทยตามนี้
- คลิป 1080×1920, 30fps, ยาวรวมเป้าหมาย 60–90 วินาที, พื้น `#1F3B2D` ตัวอักษร `#FFFFFF` ไฮไลต์ `#F5C542`, ฟอนต์ `Kanit` (หัวข้อ) และ `Sarabun` (คำบรรยาย)
- ท้ายคลิปแสดง "เพื่อการศึกษา ไม่ใช่คำแนะนำทางกฎหมายสำหรับคดีจริง" และชื่อแบรนด์จาก Settings ค่าเริ่มต้น `ฎีกาเข้าใจง่าย · วิ.แพ่ง` ไม่แสดงชื่อ/ตำแหน่งผู้ใช้เป็นค่าเริ่มต้น
- ห้ามใช้ชื่อ โลโก้ หรือข้อความของ lawdekastory/ฎีกาเล่าเรื่อง/เพจต้นแบบ ในโค้ด หน้าเว็บ หรือคลิป
- ภาพในคลิปมาจากชุด SVG ใน `src/ui/assets/Characters.html` เท่านั้น
- รหัสโมเดลและ API key อยู่ใน Script Properties: `GEMINI_API_KEY`, `GEMINI_TEXT_MODEL` (ค่าเริ่มต้น `gemini-3.8-flash`), `GEMINI_TTS_MODEL` (ค่าเริ่มต้น `gemini-3.1-flash-tts-preview`), `TTS_VOICE` (ค่าเริ่มต้น `Charon`)
- งานฝั่งเซิร์ฟเวอร์ต่อการเรียกหนึ่งครั้งต้องจบใน 5 นาที งานยาวแบ่งเป็นรอบ หน้าเว็บวนเรียกจนเสร็จและแสดงความคืบหน้า
- หน้าจอออกแบบให้ใช้บนมือถือก่อน (กว้าง 360px ขึ้นไป)
- ทบทวนข้อผิด: ข้อหนึ่งหลุดจากคิวเมื่อตอบถูก 2 ครั้งติดกัน

## Review Focus

1. **PDF สแกน/ติดรหัส/ใหญ่เกิน** — Gemini อ่านไม่ได้หรือคืนผลว่าง ต้องตั้ง `Sources.status = 'error'` พร้อมเหตุผลภาษาไทย ไม่หยุดทั้งชุด (ทดสอบใน Task 6)
2. **JSON จาก AI ผิดรูป/ขาดฟิลด์** — ตัวตรวจต้องปฏิเสธ ลองใหม่ 1 ครั้ง แล้วบันทึกข้อผิดพลาด ห้ามเก็บข้อมูลไม่ครบลง Sheet (ทดสอบใน Task 1 และ Task 5)
3. **ฎีกาซ้ำจากหลายชีท/เขียนเลขต่างแบบ** — "ฎ.๗๔๙๗/๒๕๖๘", "7497/2568", "ฎีกาที่ 7497/2568" ต้องรวมเป็นเรื่องเดียว (ทดสอบใน Task 1)
4. **สั่งทำคลิปจากฎีกาที่ไม่มีฉบับเต็ม** — ต้องขอให้วางข้อความก่อน ไม่สร้างบทจากสรุป (ทดสอบใน Task 8)
5. **เบราว์เซอร์ไม่รองรับ MP4 หรือผู้ใช้สลับแท็บระหว่างอัด** — ใช้ WebM แทน และหยุดอัดพร้อมแจ้งเมื่อแท็บถูกซ่อน (ทดสอบใน Task 9)

---

## โครงไฟล์

```
vipaeng/
  appsscript.json                 # V8, timezone Asia/Bangkok, Drive advanced service v3, webapp access MYSELF
  .clasp.json.example
  package.json                    # "test": "node --test tests/"
  src/
    Code.gs                       # doGet, include()
    Config.gs                     # getSettings / saveSettings (Script Properties)
    Db.gs                         # SCHEMA, ensureSchema, dbList/dbInsert/dbUpdate/dbGet
    Gemini.gs                     # geminiJson, geminiJsonWithPdf, geminiTts
    Ingest.gs                     # คัดลอกทางลัด, ดึงฎีกาจาก PDF, ร่างข้อสอบ, ตรวจ/ยืนยัน
    Practice.gs                   # API โหมดฝึกทั้ง 4 + สถิติ
    Video.gs                      # สร้างบท, TTS ทีละช่วง, บันทึกไฟล์
    logic/
      Normalize.gs                # normalizeDekaNo, thaiDigitsToArabic
      Validate.gs                 # validateCase/Mcq/Essay/Script, shuffleMcq
      Review.gs                   # reviewQueue, computeStats
      Audio.gs                    # pcmToWavBytes
      Prompts.gs                  # ตัวสร้าง prompt ทุกตัว
    ui/
      Index.html                  # โครงหน้า + include ทุกส่วน
      Styles.html
      App.html                    # router แท็บ + google.script.run wrapper (promise)
      Practice.html  Review.html  Ingest.html  VideoStudio.html  Settings.html
      js/Timeline.html            # buildTimeline, captionAt (ตรรกะล้วน ทดสอบได้)
      js/Renderer.html            # วาดเฟรมบน canvas
      js/Recorder.html            # MediaRecorder + WebAudio
      assets/Characters.html      # ชุด SVG
  tests/
    helpers/load.js               # โหลด .gs/.html (ตัด <script>) เข้า vm context
    *.test.js
```

---

### Task 1: โครงโปรเจกต์, ตัวโหลดทดสอบ, Normalize และ Validate

**Files:**
- Create: `package.json`, `appsscript.json`, `.clasp.json.example`, `.gitignore`, `tests/helpers/load.js`, `src/logic/Normalize.gs`, `src/logic/Validate.gs`
- Test: `tests/normalize.test.js`, `tests/validate.test.js`

**Interfaces:**
- Produces:
  - `load(...relPaths: string[]) -> object` (tests/helpers/load.js) — รันไฟล์ในบริบทเดียว คืน global ของบริบท สำหรับ `.html` ตัดเฉพาะเนื้อหาใน `<script>`
  - `thaiDigitsToArabic(s: string) -> string`
  - `normalizeDekaNo(s: string) -> string | null` — คืน `"7497/2568"` หรือ `null`
  - `validateCase(o) -> {ok: boolean, errors: string[], value?: Case}` — ต้องมี `dekaNo, sections: string[], part: 1|2|3|4|'ธรรมนูญ', facts, issue, ruling, principle` ทุกตัวไม่ว่าง; `value.dekaNo` ผ่าน normalize แล้ว
  - `validateMcq(o)` — `question`, `options` ยาว 4 ไม่ซ้ำ, `answerIndex` 0–3, `explanation`
  - `validateEssay(o)` — `prompt`, `modelAnswer`, `keySections: string[]` ≥1, `rubric: {point: string, weight: number}[]` น้ำหนักรวม 100
  - `validateScript(o)` — `scenes` ยาว 5 ตามลำดับ id ใน Global Constraints; แต่ละ scene มี `title`, `narration`, `captions: string[]` ≥1, `highlight` (ต้องเป็นส่วนหนึ่งของ `title`), `template` ∈ `['question','two-party','issue','gavel','rule']`, `characters` ⊆ รายชื่อใน `CHARACTER_IDS`; และ `postText` ไม่ว่าง
  - `CHARACTER_IDS = ['plaintiff','defendant','judge','lawyer','witness','house','land','contract','money','court','document','car']`
  - `shuffleMcq(mcq, rand: () => number) -> mcq` — สลับตัวเลือกและปรับ `answerIndex`

- [ ] **Step 1: สร้างโครงและ `load.js`** `appsscript.json` ตั้ง `"runtimeVersion":"V8"`, `"timeZone":"Asia/Bangkok"`, `enabledAdvancedServices` Drive v3, `"webapp":{"access":"MYSELF","executeAs":"USER_DEPLOYING"}` แล้ว `git commit`
- [ ] **Step 2: เขียนทดสอบที่ล้มเหลว**

```js
test('normalizeDekaNo', () => {
  assert.equal(g.normalizeDekaNo('ฎ.๗๔๙๗/๒๕๖๘'), '7497/2568');
  assert.equal(g.normalizeDekaNo('คำพิพากษาศาลฎีกาที่ 7497/2568'), '7497/2568');
  assert.equal(g.normalizeDekaNo('ฎีกา 815 / 2551'), '815/2551');
  assert.equal(g.normalizeDekaNo('มาตรา 193/30'), null); // ปีต้องเป็น 4 หลัก 2400–2700
});
test('validateCase rejects missing ruling', () => { const r = g.validateCase({...goodCase, ruling: ''}); assert.equal(r.ok, false); assert.match(r.errors[0], /ruling/); });
test('validateMcq needs 4 distinct options', ...);   // ['ก','ก','ข','ค'] -> ok false
test('validateEssay rubric sums to 100', ...);       // 60+30 -> ok false
test('validateScript order and highlight', ...);     // สลับ facts/issue -> false; highlight ไม่อยู่ใน title -> false; character 'dragon' -> false
test('shuffleMcq keeps correct option text', ...);   // ข้อความ options[answerIndex] เดิม == ใหม่
```

- [ ] **Step 3: รัน `npm test` ต้องล้มเหลว**
- [ ] **Step 4: เขียน `Normalize.gs` และ `Validate.gs`**
- [ ] **Step 5: รัน `npm test` ต้องผ่านทั้งหมด**
- [ ] **Step 6: Commit** `feat: project skeleton, normalizers and validators`

### Task 2: ตรรกะทบทวนข้อผิดและสถิติ

**Files:**
- Create: `src/logic/Review.gs`
- Test: `tests/review.test.js`

**Interfaces:**
- Consumes: ไม่มี
- Produces:
  - `type Attempt = {ts: number, mode: 'mcq'|'essay', itemId: string, correct: boolean, score?: number, part: string}`
  - `reviewQueue(attempts: Attempt[]) -> string[]` — itemId ที่เคยผิดและยังไม่ถูก 2 ครั้งติดกันหลังผิดครั้งล่าสุด เรียงตามเวลาผิดล่าสุด (เก่าก่อน)
  - `computeStats(attempts) -> {total, correct, byPart: {[part]: {total, correct}}, weakestPart: string|null}` — `weakestPart` คือภาคที่อัตราถูกต่ำสุดและทำ ≥5 ข้อ

- [ ] **Step 1: ทดสอบที่ล้มเหลว**

```js
// ผิด→ถูก = ยังอยู่คิว ; ผิด→ถูก→ถูก = หลุด ; ผิด→ถูก→ผิด→ถูก = ยังอยู่
// essay: correct = score >= 60
// weakestPart ไม่นับภาคที่ทำ < 5 ข้อ
```

- [ ] **Step 2: รันให้ล้มเหลว → Step 3: เขียนโค้ด → Step 4: รันให้ผ่าน**
- [ ] **Step 5: Commit** `feat: review queue and stats`

### Task 3: เสียงและไทม์ไลน์คลิป

**Files:**
- Create: `src/logic/Audio.gs`, `src/ui/js/Timeline.html`
- Test: `tests/audio.test.js`, `tests/timeline.test.js`

**Interfaces:**
- Produces:
  - `pcmToWavBytes(pcm: number[] /*signed bytes*/, sampleRate = 24000, channels = 1, bits = 16) -> number[]` — header RIFF 44 ไบต์ (ใช้ได้กับ `Utilities.newBlob`)
  - `buildTimeline(scenes: {id, captions: string[]}[], sceneDurations: number[] /*วินาที*/, opts = {intro: 0, outro: 2.5}) -> {total, scenes: {id, start, end, captions: {text, start, end}[]}[]}` — แบ่งเวลาคำบรรยายในแต่ละ scene ตามสัดส่วนจำนวนตัวอักษร (ไม่นับวรรณยุกต์/สระบนล่าง `[ัิ-ฺ็-๎]`)
  - `captionAt(timeline, t) -> {sceneIndex, sceneId, caption: string|null, sceneProgress: 0..1}`

- [ ] **Step 1: ทดสอบที่ล้มเหลว**

```js
test('wav header', () => { const w = g.pcmToWavBytes(new Array(48000).fill(0)); assert.equal(w.length, 48044); assert.deepEqual(w.slice(0,4), [82,73,70,70]); /* sampleRate LE at 24..27 */ });
test('timeline adds up', () => { const tl = g.buildTimeline(fiveScenes, [5,10,6,12,8]); assert.equal(tl.total, 43.5); assert.equal(tl.scenes[1].start, 5); });
test('captions proportional', () => { /* captions 'กขค' และ 'กขคกขค' ใน scene 10 วิ → 3.33 / 6.67 */ });
test('captionAt in outro returns caption null and sceneId "outro"', ...);
```

- [ ] **Step 2–4: ล้มเหลว → เขียน → ผ่าน**
- [ ] **Step 5: Commit** `feat: wav encoding and caption timeline`

### Task 4: ชั้นข้อมูลฝั่งเซิร์ฟเวอร์และหน้าเว็บโครง

**Files:**
- Create: `src/Code.gs`, `src/Config.gs`, `src/Db.gs`, `src/ui/Index.html`, `src/ui/Styles.html`, `src/ui/App.html`, `src/ui/Settings.html`
- Test: `tests/db.test.js` (ใช้ SpreadsheetApp จำลองแบบ in-memory ใน test)

**Interfaces:**
- Consumes: ไม่มี
- Produces:
  - `SCHEMA` — แท็บ/คอลัมน์ตามสเปก 6.1: `Sources[id,fileId,name,part,status,cursor,error,updatedAt]`, `Cases[id,dekaNo,sections,part,category,facts,issue,ruling,principle,fullText,sourceLevel,sourceIds,status,updatedAt]`, `Mcq[id,caseId,question,options,answerIndex,explanation,status]`, `Essay[id,caseId,prompt,modelAnswer,keySections,rubric,status]`, `Flashcards[id,section,text,keywords,status]`, `Attempts[ts,mode,itemId,correct,score,part]`, `Videos[id,caseId,script,audioIds,durations,fileId,postText,status,updatedAt]` — คอลัมน์ที่เป็น array/object เก็บเป็น JSON
  - `ensureSchema() -> void` สร้าง Spreadsheet ชื่อ "ระบบเรียนรู้ วิ.แพ่ง - ข้อมูล" ครั้งแรก เก็บ id ใน Script Properties `DB_ID`
  - `dbList(table, filterFn?) -> object[]`, `dbGet(table, id)`, `dbInsert(table, obj) -> id` (uuid), `dbUpdate(table, id, patch)`
  - `getSettings() -> {brandName, showAuthor, authorLine, ttsVoice, textModel, ttsModel, hasApiKey}` / `saveSettings(patch)` (ไม่ส่ง API key กลับไปหน้าเว็บ)
  - ฝั่งหน้าเว็บ: `api(name, ...args) -> Promise` ห่อ `google.script.run`
- [ ] **Step 1: ทดสอบ round-trip** insert → get คืน JSON field เป็น object; update เปลี่ยนเฉพาะ patch
- [ ] **Step 2–4: ล้มเหลว → เขียน → ผ่าน**
- [ ] **Step 5: ตรวจด้วยตนเอง:** `clasp push` → Deploy web app → เปิด URL เห็นแท็บ 5 แท็บ (ฝึก, ตรวจข้อสอบ, นำเข้า, คลิป, ตั้งค่า) บนมือถือไม่ล้นจอ บันทึกชื่อแบรนด์ได้
- [ ] **Step 6: Commit** `feat: data layer and app shell`

### Task 5: ตัวเรียก Gemini

**Files:**
- Create: `src/Gemini.gs`, `src/logic/Prompts.gs`
- Test: `tests/prompts.test.js`, ฟังก์ชันทดสอบมือ `devTestGemini()` ใน `Gemini.gs`

**Interfaces:**
- Consumes: `getSettings`, ตัวตรวจจาก Task 1
- Produces:
  - `geminiJson(prompt: string, validator: (o) => {ok, errors, value}) -> value` — `responseMimeType: 'application/json'`, ถ้าตรวจไม่ผ่านลองอีก 1 ครั้งโดยแนบ errors กลับไป แล้ว throw `Error('AI_INVALID: ' + errors.join('; '))`
  - `geminiJsonWithPdf(fileId, prompt, validator)` — ไฟล์ ≤18MB ส่ง inline base64; ใหญ่กว่านั้นอัปโหลดผ่าน Gemini File API (resumable) แล้วอ้าง `file_uri`
  - `geminiTts(text, {voice, style}) -> {pcmBase64: string, sampleRate: 24000}` — prompt ขึ้นต้นด้วย `style` เช่น `"เล่าเรื่องแบบเป็นกันเอง ชัดเจน น้ำเสียงอบอุ่น: "`
  - ตัวสร้าง prompt ใน `Prompts.gs`: `promptExtractCases(pageFrom, pageTo)`, `promptDraftItems(caseObj)`, `promptGradeEssay(essay, answer)`, `promptVideoScript(caseObj)` — ทุกตัวระบุ JSON schema ที่ต้องการ และ `promptVideoScript` สั่งให้ "เขียนใหม่จากข้อความฎีกาฉบับเต็มเท่านั้น ห้ามคัดลอกถ้อยคำจากเอกสารสรุป" และเลือกตัวละครจาก `CHARACTER_IDS`
- [ ] **Step 1: ทดสอบ prompt** มีรายชื่อ `CHARACTER_IDS` ครบใน `promptVideoScript`; `promptVideoScript` throw ถ้า `fullText` ว่าง
- [ ] **Step 2: ทดสอบ `geminiJson` ด้วย `UrlFetchApp` จำลอง** ครั้งแรกคืน JSON ขาดฟิลด์ ครั้งสองถูก → คืนค่า; สองครั้งผิด → throw `AI_INVALID`
- [ ] **Step 3–4: เขียน → ผ่าน**
- [ ] **Step 5: ตรวจด้วยตนเอง:** รัน `devTestGemini()` ใน editor ได้ JSON และไฟล์ WAV สั้นใน Drive ที่ฟังเป็นภาษาไทยธรรมชาติ
- [ ] **Step 6: Commit** `feat: gemini client and prompts`

### Task 6: นำเข้าเนื้อหาและหน้าตรวจข้อสอบ

**Files:**
- Create: `src/Ingest.gs`, `src/ui/Ingest.html`, `src/ui/Review.html`
- Test: `tests/ingest.test.js` (ส่วนรวมฎีกาซ้ำและแบ่งช่วงหน้า)

**Interfaces:**
- Consumes: `db*`, `geminiJsonWithPdf`, `geminiJson`, `normalizeDekaNo`, ตัวตรวจ
- Produces:
  - `copyShortcutsToMyDrive(srcFolderId, destName = 'วิแพ่ง (สำเนา)') -> {copied: number, skipped: {name, reason}[], destFolderId}` — เดินโฟลเดอร์ย่อยแบบเรียกซ้ำ, ทางลัดใช้ `targetId`, เก็บสถานะใน Properties เพื่อทำต่อเมื่อเกินเวลา
  - `registerSources(folderId) -> number` — ลงทะเบียน PDF ใหม่ใน `Sources` (`status:'new', cursor:1`)
  - `extractNextChunk(sourceId) -> {done: boolean, added: number, merged: number, cursor}` — อ่านทีละ 15 หน้า; ผลว่างสามรอบติดหรือ error → `status:'error'` + เหตุผล
  - `mergeCase(existing: Case|null, incoming: Case) -> Case` (ตรรกะล้วนใน `Ingest.gs`) — dedupe ด้วย `dekaNo`, รวม `sourceIds`, ไม่ทับ `fullText`/`status:'verified'` ที่มีอยู่
  - `attachFullText(caseId, text) -> Case` — `sourceLevel:'full'`, ร่างข้อเท็จจริง/วินิจฉัยใหม่จากฉบับเต็ม, กลับเป็น `pending`
  - `draftItems(caseId) -> {mcqId, essayId}`
  - `draftFlashcards(codeFileId, n = 50) -> number` — ผู้ใช้ชี้ไฟล์ตัวบท ป.วิ.พ. (PDF) ระบบเลือกมาตราที่ `Cases.sections` อ้างถึงบ่อยที่สุด n มาตรา ให้ AI ดึงตัวบทตามจริงและเสนอ `keywords` ที่ใช้ซ่อนได้ แล้วบันทึกเป็น `pending`
  - `listPending(kind: 'case'|'mcq'|'essay'|'flashcard', limit) -> object[]`, `verifyItems(kind, ids: string[], edits?: {[id]: patch})`
- [ ] **Step 1: ทดสอบ `mergeCase`** เลขฎีกาเขียนต่างแบบสามแบบ → เคสเดียว sourceIds 3 ตัว; ไม่ทับ fullText เดิม
- [ ] **Step 2: ทดสอบ `extractNextChunk` กับ PDF อ่านไม่ได้** (Gemini จำลอง throw) → Source `status:'error'`, `error` เป็นภาษาไทย, ไม่ throw ออก
- [ ] **Step 3–4: เขียน → ผ่าน**
- [ ] **Step 5: หน้า Ingest** ปุ่ม "คัดลอกไฟล์ทางลัดเข้า Drive ของฉัน", รายการไฟล์พร้อมสถานะ/แถบความคืบหน้า, ปุ่ม "อ่านไฟล์นี้" วน `extractNextChunk` จน `done`, ช่อง "วางเลขหรือข้อความฎีกาฉบับเต็ม"
- [ ] **Step 6: หน้าตรวจข้อสอบ** การ์ดละข้อ แก้ไขในที่, ติ๊กหลายข้อ → "ยืนยันที่เลือก", แสดงป้าย sourceLevel
- [ ] **Step 7: ตรวจด้วยตนเอง** กับ "สรุปหลักกฎหมายฉบับรวบรัด วิแพ่ง สมัย 75.pdf" ได้ฎีกา ≥20 เรื่อง, ไฟล์ "(Secured)" ขึ้นสถานะ error อย่างสุภาพ
- [ ] **Step 8: Commit** `feat: content ingest and verification screen`

### Task 7: หน้าฝึก 4 โหมดและสถิติ

**Files:**
- Create: `src/Practice.gs`, `src/ui/Practice.html`
- Test: `tests/practice.test.js`

**Interfaces:**
- Consumes: `db*`, `reviewQueue`, `computeStats`, `shuffleMcq`, `geminiJson`, `promptGradeEssay`
- Produces:
  - `getMcqBatch({part?, n = 10, mode: 'random'|'review'}) -> McqView[]` — `McqView` ไม่มี `answerIndex`; รวม `dekaNo, sections, partLabel, facts, sourceLevel`
  - `submitMcq(mcqId, choice) -> {correct, answerIndex, explanation, ruling, principle, caseId}` บันทึก Attempt
  - `getEssay({part?}) -> {id, prompt, keySectionsCount}` / `gradeEssay(essayId, answer) -> {score: 0..100, verdictCorrect, missingSections: string[], feedback, modelAnswer, ruling}` — `missingSections` คำนวณด้วยโค้ด (เทียบมาตราที่พบในคำตอบหลัง normalize เลขไทย) ไม่พึ่ง AI
  - `getFlashcards({part?}) -> Flashcard[]`, `getStats() -> computeStats(...)`
- [ ] **Step 1: ทดสอบ** `getMcqBatch` ไม่คืนข้อ `pending`; ไม่มี `answerIndex` ใน payload; `gradeEssay` หา `missingSections` ได้เมื่อคำตอบเขียน "ม.๑๙๓/๓๐"
- [ ] **Step 2–4: ล้มเหลว → เขียน → ผ่าน**
- [ ] **Step 5: UI** ตามโครงในสเปก 6.3 — แถบภาค, 4 ปุ่มโหมด, สถิติ; หน้าข้อ: ป้ายภาค/เลขฎีกา/มาตรา/ป้าย sourceLevel, ตัวเลือก 4 ข้อ, เฉลยพร้อมปุ่ม "ทำคลิปจากฎีกานี้" (ส่ง caseId ไปแท็บคลิป); โหมดเขียนตอบมี textarea + ตัวนับคำ + ผลตรวจแยก 3 ด้าน; แฟลชการ์ดแตะคำเพื่อซ่อน/แสดง
- [ ] **Step 6: ตรวจด้วยตนเองบนมือถือ** ทำ 10 ข้อ ผิด 2 → ปรากฏใน "ทบทวนข้อผิด"
- [ ] **Step 7: Commit** `feat: practice modes and stats`

### Task 8: สร้างบทและเสียงคลิป (ฝั่งเซิร์ฟเวอร์ + หน้าสตูดิโอ)

**Files:**
- Create: `src/Video.gs`, `src/ui/VideoStudio.html`
- Test: `tests/video.test.js`

**Interfaces:**
- Consumes: `geminiJson`, `promptVideoScript`, `validateScript`, `geminiTts`, `pcmToWavBytes`, `db*`
- Produces:
  - `startVideo(caseId) -> {videoId} | {needFullText: true}` — ไม่มี fullText คืน `needFullText` ไม่เรียก AI
  - `synthesizeScene(videoId, sceneIndex) -> {audioFileId, duration}` — สร้าง WAV ลงโฟลเดอร์ Drive "คลิปฎีกา/<dekaNo แทน / ด้วย ->" ; ความยาว = ไบต์ PCM / 48000
  - `getVideoBundle(videoId) -> {script, audio: string[] /*data:audio/wav;base64*/, durations, settings: {brandName, showAuthor, authorLine}}`
  - `previewVoice(voice: string) -> string /*data:audio/wav;base64 ประโยคตัวอย่างสั้น*/` ใช้ในหน้าตั้งค่าเพื่อฟังตัวอย่างเสียงก่อนเลือก
  - `saveVideoFile(videoId, base64: string, mime: string) -> {fileId, url}` (ไม่เกิน 45MB ต่อไฟล์ ถ้าเกินคืน error ให้ดาวน์โหลดอย่างเดียว)
- [ ] **Step 1: ทดสอบ** `startVideo` กับเคสที่ไม่มี fullText → `{needFullText:true}` และ geminiJson จำลองไม่ถูกเรียก; `synthesizeScene` คำนวณ duration 2.0 วิจาก PCM 96000 ไบต์
- [ ] **Step 2–4: ล้มเหลว → เขียน → ผ่าน**
- [ ] **Step 5: หน้าสตูดิโอ** ค้น/เลือกฎีกา หรือรับ caseId จากหน้าฝึก; ถ้า `needFullText` แสดงช่องวางข้อความแล้วเรียก `attachFullText`; แถบขั้นตอน "เขียนบท → พากย์เสียง 1/5…5/5 → ประกอบคลิป"; แสดงบทให้ดู (แก้ไม่จำเป็น); ข้อความโพสต์พร้อมปุ่มคัดลอก
- [ ] **Step 6: Commit** `feat: video script and narration`

### Task 9: ชุดภาพ, ตัววาดเฟรม และการอัดคลิป

**Files:**
- Create: `src/ui/assets/Characters.html`, `src/ui/js/Renderer.html`, `src/ui/js/Recorder.html`
- Modify: `src/ui/VideoStudio.html` (ปุ่ม "สร้างคลิป", ตัวอย่างก่อนอัด, ดาวน์โหลด)
- Test: `tests/recorder.test.js` (ส่วนเลือก mime และการยกเลิกเมื่อซ่อนแท็บ ด้วย stub)

**Interfaces:**
- Consumes: `buildTimeline`, `captionAt`, `getVideoBundle`, `saveVideoFile`, `CHARACTER_IDS`
- Produces:
  - `CHARACTERS: {[id]: string /*SVG markup, ลายเส้นขาว stroke 6px บนพื้นโปร่ง, viewBox 0 0 400 400*/}` วาดใหม่ทั้งหมด ครบทุก id
  - `preloadAssets() -> Promise<{[id]: HTMLImageElement}>` และรอ `document.fonts.load` สำหรับ Kanit/Sarabun
  - `drawFrame(ctx, timeline, script, assets, t, settings) -> void` — แถบขั้นตอน 5 ช่องด้านบน (ช่องปัจจุบันเติมเหลืองตาม `sceneProgress`), ชื่อแบรนด์, หัวข้อ scene พร้อมคำไฮไลต์พื้นเหลือง, ฉากตาม `template` (ตัวละครเลื่อน/จางเข้า 0.4 วิ), คำบรรยายล่างกรอบมน, outro ข้อความเพื่อการศึกษา
  - `pickMime() -> string` — ลำดับ `video/mp4;codecs=avc1,mp4a`, `video/mp4`, `video/webm;codecs=vp9,opus`, `video/webm`
  - `recordVideo({canvas, audioUrls, durations, onFrame, onProgress}) -> Promise<Blob>` — ต่อเสียงด้วย WebAudio เข้า `MediaStreamDestination` + `canvas.captureStream(30)`; ฟัง `visibilitychange` ถ้าซ่อน → หยุดและ reject `Error('TAB_HIDDEN')`
- [ ] **Step 1: ทดสอบ** `pickMime` เมื่อ `isTypeSupported` คืน true เฉพาะ webm → `'video/webm;codecs=vp9,opus'`; stub document `hidden=true` ระหว่างอัด → reject `TAB_HIDDEN`
- [ ] **Step 2–4: ล้มเหลว → เขียน → ผ่าน**
- [ ] **Step 5: ตรวจด้วยตนเอง** สร้างคลิปจากฎีกาจริง 1 เรื่อง: เปิดไฟล์ที่ได้ ตรวจ 1080×1920, ยาว 60–90 วิ, เสียงตรงกับคำบรรยาย, ตัวอักษรไทยไม่ขาด/สระไม่ลอย, ท้ายคลิปมีข้อความเพื่อการศึกษา; ข้อความเตือน "อย่าสลับแท็บระหว่างอัด" ปรากฏ; ลองสลับแท็บ → ได้ข้อความแจ้งภาษาไทยและอัดใหม่ได้
- [ ] **Step 6: Commit** `feat: canvas renderer, character set and recorder`

### Task 10: ตรวจครบวงจรและคู่มือติดตั้ง

**Files:**
- Create: `README.md` (ภาษาไทย: ตั้งค่า API key, `clasp push`, Deploy, คัดลอกไฟล์ทางลัด, ข้อควรระวังลิขสิทธิ์ของคลิป)

- [ ] **Step 1:** รัน `npm test` ผ่านทั้งหมด
- [ ] **Step 2:** ไล่ตามเส้นทางจริง: คัดลอกไฟล์ → อ่าน PDF 1 ไฟล์ → ยืนยัน 10 ข้อ → ทำปรนัย 10 ข้อ + เขียนตอบ 1 ข้อ → ทบทวนข้อผิด → วางฎีกาฉบับเต็ม 1 เรื่อง → สร้างคลิป → ดาวน์โหลดและบันทึกลง Drive
- [ ] **Step 3:** ตรวจ Global Constraints ทีละบรรทัด (ไม่มีชื่อเว็บต้นแบบใน `grep -ri "lawdeka\|ฎีกาเล่าเรื่อง" src/` ต้องว่าง)
- [ ] **Step 4: Commit** `docs: setup guide`
