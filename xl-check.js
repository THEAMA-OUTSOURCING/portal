// xl-check.js — فحوصات قبل حفظ إكسيل الحضور (النشرة 2 من مراجعة الترابط، 31-12): من غير Firebase، فبتتجرب لوحدها في node.
//  1) leaversBack : عامل «مشى» في السجل وليه حضور في الشيت بعد آخر يوم شغل ليه
//  2) noRequest   : خانة مرضي (م / ض) أو إجازة (ج) في الشيت من غير طلب على البوابة بيغطي اليوم
//  3) diffDays    : اللي هيتغير عن الحضور المحفوظ لو الشيت اترفع
// days = { رقم اليوم: { site, date, entries } } — نفس شكل xl-attendance.js

// نفس قاعدة تقرير الغياب (absence_report.py — محمود 13-12): أي طلب مرضي / إصابة / إجازة غير المرفوض بيغطي أيامه
export const REQ_OK = ["approved", "client_wait", "pending", "returned"], REQ_TYPES = ["sick", "leave"];
const MARK = { "م": "مرضي", "ج": "إجازة", "ط": "عطلة رسمية", "ر": "راحة", "ق": "توقف", "ز": "زيادة عن المخطط" };
export const needsReq = e => e?.s === "L" && (e.c === "م" || e.c === "ج");
export const markTxt = e => !e ? "" : e.s === "P" ? "حاضر" + (e.c ? ` (${e.c})` : "") : e.s === "A" ? "غايب" : MARK[e.c] || e.c || "إجازة";
export const codeOf = (k, e) => String(e?.code || k);

// أيام ورا بعض ← فترات: [[من، لحد]، …]
export function ranges(dates) {
  const out = [], next = d => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); };
  for (const d of [...new Set(dates)].sort()) { const l = out[out.length - 1]; if (l && next(l[1]) === d) l[1] = d; else out.push([d, d]); }
  return out;
}

// 1) recFor(كود السطر) ← سجل العامل أو null. آخر يوم شغل نفسه (left_date) حضوره عادي.
// بيرجّع سطر لكل عامل: { code, rec, site, days: [أيام الحضور بعد الخروج] }
export function leaversBack(days, recFor) {
  const by = {};
  for (const d of Object.values(days).sort((a, b) => a.date.localeCompare(b.date))) for (const [k, e] of Object.entries(d.entries)) {
    if (e.s !== "P") continue;
    const r = recFor(codeOf(k, e)); if (!r || r.status !== "مشى" || (r.left_date && d.date <= r.left_date)) continue;
    const x = by[r.code] = by[r.code] || { code: r.code, rec: r, site: d.site, days: [] };
    x.site = d.site; if (!x.days.includes(d.date)) x.days.push(d.date);
  }
  return Object.values(by);
}

// 2) idsOf(كود السطر، السطر) ← كل أرقام العامل (كود السجل، كود الشرقية، الرقم القومي) — الطلب ممكن يكون متسجل بأي واحد فيهم
const keysOf = ev => [ev.nid, ev.code].map(v => String(v ?? "").trim()).filter(Boolean);
export function reqIndex(events) {
  const ix = new Map();
  for (const ev of events) if (REQ_TYPES.includes(ev.type) && ev.from) for (const k of keysOf(ev)) { if (!ix.has(k)) ix.set(k, []); ix.get(k).push(ev); }
  return ix;
}
const covering = (ix, ids, date) => ids.flatMap(i => ix.get(String(i)) || []).filter(ev => ev.from <= date && date <= (ev.to || ev.from));
// old = { رقم اليوم: سطور اليوم المحفوظ }. سطر لكل عامل + رمز، واللي متسجل غياب على البوابة في سطر لوحده (stored = "A")
export function noRequest(days, ix, idsOf, old = {}) {
  const by = {};
  for (const [id, d] of Object.entries(days)) for (const [k, e] of Object.entries(d.entries)) {
    if (!needsReq(e)) continue;
    const hit = covering(ix, idsOf(k, e), d.date); if (hit.some(ev => REQ_OK.includes(ev.status))) continue;
    const o = findOld(old[id], k, e), stored = o?.s === "A" ? "A" : "", key = [d.site, k, e.c, stored].join("|");
    const x = by[key] = by[key] || { key, site: d.site, k, code: codeOf(k, e), name: e.name || "", mark: e.c, stored, cells: [], was: new Set(), rejected: false };
    x.cells.push({ id, date: d.date, old: !!o && o.s !== "A" && markTxt(o) !== markTxt(e) });
    if (o) x.was.add(markTxt(o));
    if (hit.length) x.rejected = true;      // كل الطلبات اللي بتغطي اليوم مرفوضة
  }
  return Object.values(by);
}

// السطر المحفوظ لنفس العامل: بنفس المفتاح، أو بنفس الكود لو المفتاح اتغيّر (رقم قومي اتصلح)
export function findOld(entries, k, e) {
  if (!entries) return null;
  if (entries[k]) return entries[k];
  const c = String(e?.code || ""); if (!c) return null;
  return Object.values(entries).find(x => String(x.code || "") === c) || null;
}

// 3) fresh = { رقم اليوم: السطور اللي هتتكتب }. skip = خانات («رقم اليوم|المفتاح») بتظهر في جدول تاني.
// بيرجّع { rows: [{ key, k, name, code, site, was, now, kind, cells: [رقم اليوم], dates }], added } — kind = change / type / gone
export function diffDays(days, fresh, old, skip = new Set()) {
  const by = {}; let added = 0;
  const add = (id, d, k, e, kind, was, now) => {
    const key = [d.site, k, kind, was, now].join("|"), x = by[key] = by[key] || { key, k, kind, was, now, name: e.name || "", code: codeOf(k, e), site: d.site, cells: [], dates: [] };
    x.cells.push(id); x.dates.push(d.date);
  };
  for (const [id, d] of Object.entries(days)) {
    const o = old[id]; if (!o) continue;
    const f = fresh[id], codes = new Set(Object.entries(f).map(([k, e]) => codeOf(k, e)));
    for (const [k, e] of Object.entries(f)) {
      if (skip.has(id + "|" + k)) continue;
      const w = findOld(o, k, e); if (!w) { added++; continue; }
      if (w === e) continue;
      if (markTxt(w) !== markTxt(e)) add(id, d, k, e, "change", markTxt(w), markTxt(e));
      else if (w.type && e.type && w.type !== e.type) add(id, d, k, e, "type", w.type, e.type);
    }
    for (const [k, w] of Object.entries(o)) if (!(k in f) && !codes.has(codeOf(k, w))) add(id, d, k, w, "gone", markTxt(w), "مش في الشيت");
  }
  return { rows: Object.values(by), added };
}

// السطور النهائية بعد اختيارات المراجعة. pick(رقم اليوم، المفتاح) ← "A" غياب / "O" سيب المحفوظ / غير كده زي الشيت
export function applyPicks(id, entries, old, pick) {
  const out = {};
  for (const [k, e] of Object.entries(entries)) {
    const p = pick(id, k), o = p === "O" ? findOld(old, k, e) : null;
    if (p === "A") { const { k: _sheet, ...x } = e; out[k] = { ...x, s: "A", c: "", was_c: e.c, noreq: 1 }; }   // noreq = الشيت كاتب مرضي / إجازة من غير طلب
    else out[k] = o ? { ...o } : e;
  }
  if (old) for (const [k, w] of Object.entries(old)) if (!(k in out) && pick(id, k) === "O") out[k] = w;   // محفوظ ومش في الشيت
  return out;
}
export const stable = v => Array.isArray(v) ? "[" + v.map(stable).join() + "]" : v && typeof v === "object" ? "{" + Object.keys(v).sort().map(k => k + ":" + stable(v[k])).join() + "}" : JSON.stringify(v) ?? "";
