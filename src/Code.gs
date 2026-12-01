function doGet() {
  ensureSchema();
  return HtmlService.createTemplateFromFile('ui/Index').evaluate()
    .setTitle('ระบบเรียนรู้ วิ.แพ่ง')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function include(name) {
  return HtmlService.createHtmlOutputFromFile(name).getContent();
}

/** ข้อมูลเริ่มต้นสำหรับหน้าเว็บ */
function getBootstrap() {
  return { settings: getSettings(), stats: getStats(), pendingCount: countPending() };
}
