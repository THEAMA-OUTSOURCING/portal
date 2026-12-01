// مكتبة الإكسيل (930 ك) بتتحمّل بس لما حد يدوس زرار إكسيل — مش مع فتح الصفحة (1-12-2026).
// نفس الملف ونفس البصمة (integrity) اللي كانت في الصفحة: لو الملف اتغيّر المتصفح مايشغّلوش.
let ready = null;
export function loadXlsx() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  if (!ready) ready = new Promise((ok, fail) => {
    const sc = document.createElement("script");
    sc.src = "vendor/xlsx-0.20.3.full.min.js";
    sc.integrity = "sha384-EnyY0/GSHQGSxSgMwaIPzSESbqoOLSexfnSMN2AP+39Ckmn92stwABZynq1JyzdT";
    sc.onload = () => window.XLSX ? ok(window.XLSX) : fail(new Error("مكتبة الإكسيل مااشتغلتش"));
    sc.onerror = () => { ready = null; fail(new Error("مكتبة الإكسيل مااتحمّلتش — اتأكد من النت وجرّب تاني")); };
    document.head.appendChild(sc);
  });
  return ready;
}
