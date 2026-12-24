// ===== حالات يوم الحضور زي ما بتتقري من att_days (24-12-2026) =====
// القواعد بتتأكد من مفاتيح الحالات بس، مش من اللي جواها. كل خانة لازم تبقى نص أو رقم (ماعدا rep = البديل):
//  - خانة ساعة شكلها object كانت بتطلع في ملف البصمة «معادلة» إكسيل (لينك ممكن يبعت رقم قومي لو حد داس عليه).
//  - حالة مش map كانت بتوقف التقرير أو صفحة اليوم كلها.
const isMap = v => v !== null && typeof v === "object" && !Array.isArray(v);
const TXT = ["s", "c", "k", "job", "name", "nid", "code", "in", "out", "tin", "tout"];
const flat = e => {
  const o = {};
  for (const [k, v] of Object.entries(e)) if (v === null || typeof v !== "object") o[k] = TXT.includes(k) && typeof v !== "string" ? String(v ?? "") : v;
  return o;
};
export function cleanEntries(entries) {
  const out = {};
  if (!isMap(entries)) return out;
  for (const [code, e] of Object.entries(entries)) {
    if (!isMap(e)) continue;
    const x = flat(e);
    if (isMap(e.rep)) x.rep = flat(e.rep); else delete x.rep;
    out[code] = x;
  }
  return out;
}
