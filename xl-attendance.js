// قراءة شيتات الحضور الإكسيل (شيبسي / الإمداد / الشرقية) → أيام حضور بنفس شكل att_days
// كل parser بيرجّع { company, days: { "<site>__<yyyy-mm-dd>": { site, date, entries: { code: {...} } } }, issues: [...] }
// الحالة s: P حاضر، A غايب، L إجازة/مرضي/راحة/توقف (مش حاضر ومش غايب). c = الرمز زي ما هو في الشيت.

import { sitesOf, siteByCode, FIXED_PLAN_LINES, FIXED_PLAN_JOBS } from './sites.js?v=20261209a';

const pad = n => String(n).padStart(2, "0");
const ymd = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const dmy = d => "\u2066" + pad(d.getDate()) + "-" + pad(d.getMonth() + 1) + "-" + d.getFullYear() + "\u2069";   // و6: للعرض بس (20-11-2026)
const clean = v => String(v ?? "").replace(/ /g, " ").replace(/\s+/g, " ").trim();
const arNorm = s => clean(s).replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي");
const enD = v => String(v ?? "").replace(/[٠-٩]/g, d => d.charCodeAt(0) - 0x660).replace(/[۰-۹]/g, d => d.charCodeAt(0) - 0x6F0);
const nidOf = v => { const s = clean(enD(v)).replace(/\.0$/, "").replace(/\D/g, ""); return s.length === 14 ? s : ""; };
// SheetJS بيرجّع التاريخ بفرق ثواني/توقيت؛ نقرّبه لأقرب يوم
const asDate = v => {
  if (!(v instanceof Date) || isNaN(v)) return null;
  const t = Math.round((v.getTime() - v.getTimezoneOffset() * 60000) / 864e5) * 864e5, u = new Date(t);
  return new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate());
};
const WEEKDAY = /^(ال)?(سبت|احد|أحد|اثنين|إثنين|ثلاثاء|اربعاء|أربعاء|خميس|جمعه|جمعة|عطله|عطلة)$/;

// مواقع كل شركة من sites.js (config/sites) — getters علشان لو القايمة اتحدّثت بعد التحميل
export const SITES = {
  get chipsy() { return sitesOf("chipsy"); },
  get emdad() { return sitesOf("emdad"); },
  get sharqia() { return sitesOf("sharqia"); },
};
// مخطط شيبسي ثابت (HC CFI): مكتوب مرة واحدة في config/sites (fixed_plan) — sites.js بيطلّع منه الشكلين (4ب-2، 3-12)
// CHIPSY_PLAN = سطور المخطط في رفع الإكسيل: قطامية مساعد البيع تجزئة/جملة (من الوظيفة)، وأبو صير مدخل البيانات بيع/مخازن
// (القسم من «ترتيب الكشف» على البوابة — sheet_order/ابوصير)
// CHIPSY_SITE_PLAN = نفس المخطط بأسماء وظايف الكشف (للصفحة بتاعة المشرف وكشف الطباعة). الأقسام نفسها في sheet_order/{الموقع}
// الاتنين بيتحدّثوا في مكانهم لو المستند اتغير.
export const CHIPSY_PLAN = FIXED_PLAN_LINES;
export const CHIPSY_SITE_PLAN = FIXED_PLAN_JOBS;
// وظايف المخطط بتاعها متقسم بالقسم في «ترتيب الكشف»
const CHIPSY_SEC_JOBS = { "ابوصير": ["مدخل بيانات"] };
// سطر المخطط لوظيفة عامل في شيبسي: قطامية مساعد البيع متقسم تجزئة/جملة (من الوظيفة أو العمود الفرعي أو القسم)، والباقي بالوظيفة
export const chipsyPj = (site, job, sub = "") => /^مساعد بيع/.test(job) ? (site === "قطامية" ? (/جمل/.test(job + " " + sub) ? "مساعد بيع / جملة" : "مساعد بيع / تجزئة") : "مساعد بيع") : job;
// وظيفة العامل في يوم معيّن من السجل الموحد: الوظيفة الحالية، ولو اتغيرت بعد اليوم ده بترجع للوظيفة اللي كانت قبل التغيير.
// التغييرات في history (kind = change، from.job → to.job، on = يوم اعتماد الـ HR).
// بيبسي وشيبسي والإمداد: تغيير الوظيفة بيبدأ من أول الشهر الميلادي اللي اتعتمد فيه (قرار 30-11-2026). الباقي من يوم الاعتماد.
// السجل الموحد بيبدأ من 1-11-2026 (مفيش فيه تغييرات قبل كده) — الأيام اللي قبله بتفضل بوظيفة شيت العميل
export const REC_START = "2026-11-01";
export function jobOn(rec, date) {
  if (!rec || !date || date < REC_START) return "";
  const monthly = !/شرقي|سويفل|ادار/.test(arNorm(rec.company || ""));
  const ch = (rec.history || []).filter(h => h && h.kind === "change" && h.to && typeof h.to.job === "string" && h.on)
    .map(h => ({ eff: monthly ? String(h.on).slice(0, 8) + "01" : String(h.on), from: h.from?.job }))
    .sort((a, b) => b.eff.localeCompare(a.eff));            // الأحدث الأول
  let job = rec.job || "";
  for (const c of ch) { if (c.eff > date && typeof c.from === "string" && c.from) job = c.from; else if (c.eff <= date) break; }
  return job;
}
// نوع العامل (اساسي / يومية / بديل راحات) في يوم معيّن: لو اتحوّل بعد اليوم ده بيرجع للنوع اللي كان قبل التحويل (31-12).
// النوع بيتغير من يوم التحويل نفسه (on) في كل الشركات — مش من أول الشهر زي الوظيفة.
export function typeOn(rec, date) {
  if (!rec || !date) return "";
  if (date < REC_START) return rec.type || "";
  const ch = (rec.history || []).filter(h => h && h.kind === "change" && h.to?.type && h.from?.type && h.on)
    .map(h => ({ on: String(h.on), from: h.from.type })).sort((a, b) => b.on.localeCompare(a.on));   // الأحدث الأول
  let type = rec.type || "";
  for (const c of ch) { if (c.on > date) type = c.from; else break; }
  return type;
}
const pjBase = pj => clean(String(pj || "").split(" / ")[0]);
export const sameJob = (a, b) => arNorm(pjBase(a)) === arNorm(pjBase(b));
// سطر المخطط لوظيفة السجل: لو نفس الوظيفة الأساسية اللي في سطر الشيت بيفضل سطر الشيت (عشان القسم/التقسيم)
export function pjFromRecord(company, site, recJob, e) {
  if (company === "emdad") return recJob;
  if (company === "chipsy") return arNorm(pjBase(e.pj)) === arNorm(pjBase(chipsyPj(site, recJob, e.sub))) && e.pj ? e.pj : chipsyPj(site, recJob, e.sub);
  return e.pj;
}
// اسم الوظيفة اللي بيتعرض: لو سطر الشيت بالإنجليزي (الإمداد القديم) يتعرض سطر المخطط بالعربي
export const jobLabel = e => e?.pj && !/[\u0600-\u06FF]/.test(e?.job || "") ? pjBase(e.pj) : (e?.job || "");
// وظيفة الإمداد في الشيت → اسمها في مخطط بيبسي
const EMDAD_JOB = j => /coordinator/i.test(j) ? "منسق ساحة امداد" : /driver/i.test(j) ? "سائق شحن امداد" : /helper/i.test(j) ? "مساعد امداد" : "";
export const COMPANY_LABEL = { chipsy: "شيبسي", emdad: "الإمداد", sharqia: "الشرقية" };

// الرموز (قاموس رموز الحضور — 5ب، محمود 6-12): شيبسي والإمداد بيستخدموا ر راحة، ج إجازة، غ غياب، ض مرضي — وبس.
// رمز العميل اللي مختلف عن رمز البوابة بيتحول وقت الرفع، والرمز الأصلي بيتحفظ في k (زي الشرقية): ض ← م.
// ف و ث ص اتشالوا (مش مستخدمين) — لو ظهروا في شيت بيطلعوا «رمز مش مفهوم» وقت الرفع.
const CLIENT_CODES = { "ض": { s: "L", c: "م", k: "ض" } };
// رموز البوابة اللي ممكن تيجي في الشيت زي ما هي: إجازة، مرضي، توقف، عطلة رسمية، راحة
const LEAVE = { "ج": "إجازة", "م": "مرضي", "ق": "توقف", "ط": "عطلة رسمية", "ر": "راحة" };
// رموز شيت مرتبات الشرقية (غير رموزنا) — بتتحول لرموز البوابة. k = الرمز الأصلي (بيظهر في التقرير)،
// xd = أيام إضافي (حضور جمعة/عطلة)، xh = ساعات إضافي نهاري فوق اليوم
const SHARQIA_CODES = {
  "ش": { s: "P", c: "" }, "ر": { s: "P", c: "" }, "د": { s: "P", c: "" }, "خ": { s: "P", c: "" },   // حضور عادي
  "ن": { s: "P", c: "ن" },                                            // نص يوم
  "2ط": { s: "P", c: "", k: "2ط", xd: 1 }, "4ط": { s: "P", c: "", k: "4ط", xd: 2 },   // حضور يوم عطلة: يوم / يومين إضافي
  "ض": { s: "P", c: "", k: "ض", xd: 1 }, "2ض": { s: "P", c: "", k: "2ض", xd: 2 },     // حضور جمعة: يوم / يومين إضافي
  "س": { s: "L", c: "ج", k: "س" }, "ذ": { s: "L", c: "ج", k: "ذ" },    // إجازة سنوي / إجازة بإذن
  "م": { s: "L", c: "م" }, "ط": { s: "L", c: "ط" }, "غ": { s: "A", c: "" },
};
function mark(v, company) {
  const s = clean(enD(v));   // ١ و ٨ و ٧س زي 1 و 8 و 7س
  if (!s || s === "#N/A" || s === "*" ) return null;                 // فاضي / جمعة الشرقية / لسه مااتسجلش
  if (company === "sharqia") {
    if (SHARQIA_CODES[s]) return { ...SHARQIA_CODES[s] };
    const h = s.match(/^(\d+(?:\.\d+)?)\s*س$/);                       // 7س = حاضر + 7 ساعات إضافي نهاري
    if (h) return { s: "P", c: "", k: s, xh: Number(h[1]) };
  }
  const n = Number(s);
  if (!isNaN(n)) return n > 0 ? { s: "P", c: n === 1 ? "" : String(n) } : null;   // 1 حاضر، 8 = ساعات فعلية (جمعة/عطلة/راحة)
  if (company === "sharqia") {
    if (s === "ش") return { s: "P", c: "" };
    if (s === "ن") return { s: "P", c: "ن" };                         // نص يوم
  }
  if (s === "خ" || s === "غ") return { s: "A", c: "" };
  if (CLIENT_CODES[s]) return { ...CLIENT_CODES[s] };
  if (LEAVE[s]) return { s: "L", c: s };
  return { bad: s };
}

// ===== اللي في الشيت ومش هيترفع خالص (23-12) =====
// كل عامل أو يوم متساب بيتكتب في out.lost ويظهر بالأحمر في المراجعة. قبل كده كان بيقع من غير أي رسالة، والعامل بيتحسب غايب.
// العامل اللي ليه صفين في نفس اليوم: الحضور بيكسب، وبعده الإجازة/المرضي، وبعده الغياب (قبل كده آخر صف كان بيمسح اللي قبله)
const RANK = { P: 3, L: 2, A: 1 };
function putter(out) {
  const seen = new Set(), conf = new Map();
  return {
    put(site, d, key, e) {
      seen.add(key);
      const k = site + "__" + ymd(d), day = out.days[k] = out.days[k] || { site, date: ymd(d), entries: {} }, old = day.entries[key];
      if (old && (old.s !== e.s || old.c !== e.c)) {
        const ck = key + "|" + site; if (!conf.has(ck)) conf.set(ck, { name: e.name, site, days: new Set() }); conf.get(ck).days.add(dmy(d));
        if (RANK[old.s] > RANK[e.s]) return;
      }
      day.entries[key] = e;
    },
    done() {
      out.workers = seen.size;
      conf.forEach(c => out.issues.push(`${c.name} ليه صفين في ${c.site} بحالتين مختلفتين (${[...c.days].join("، ")}) — اتاخد الحضور، ولو مفيش حضور اتاخدت الإجازة قبل الغياب`));
    },
  };
}
const hasMarks = (r, dates, company) => dates.some((d, i) => d && mark(r[i], company));
// عمود يوم تاريخه مكتوب نص أو فاضي أو سنة غلط: اليوم كله مش هيترفع
function lostDays(out, dRow, dates, isDay, rows, company) {
  const at = dates.map((d, i) => d ? i : -1).filter(i => i >= 0); if (!at.length) return;
  for (let i = 0; i < Math.max(dRow.length, dates.length); i++) {
    if (dates[i] || !isDay(i, at[0], at[at.length - 1])) continue;
    const n = rows.filter(r => r && mark(r[i], company)).length; if (!n) continue;
    const v = dRow[i], t = v instanceof Date ? dmy(asDate(v)) : clean(v);
    out.lost.push(t ? `يوم «${t}»: التاريخ فوق العمود مكتوب نص أو غلط، فاليوم كله مش هيترفع (${n} خانة). اكتبه تاريخ وارفع الشيت تاني` : `عمود من غير تاريخ بين الأيام فيه ${n} خانة مش هتترفع`);
  }
}
function rowsOf(ws, XLSX) { return XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null }); }
const findHeader = (rows, test, max = 12) => rows.slice(0, max).findIndex(r => (r || []).some(v => test(clean(v))));

// ===== شيبسي: شيت Payroll، صف عناوين فيه "رقم البطاقة" و"الفرع"، وصف التواريخ فوقه =====
export function parseChipsy(wb, XLSX) {
  const out = { company: "chipsy", days: {}, issues: [], lost: [], workers: 0, ignored: 0 }, P = putter(out);
  const name = wb.SheetNames.find(n => /payroll/i.test(n)) || wb.SheetNames[0];
  const rows = rowsOf(wb.Sheets[name], XLSX);
  const hi = findHeader(rows, v => v.includes("رقم البطاقة"));
  if (hi < 0) throw new Error("مش لاقي صف العناوين (رقم البطاقة) في شيت " + name);
  const H = rows[hi].map(clean);
  // العنوان بالظبط الأول، ولو مش موجود أول عنوان بيبدأ بيه (عشان عمود زي «الاسم بالانجليزي» قبل «الاسم» مايتاخدش غلط)
  const col = t => { const i = H.indexOf(t); return i >= 0 ? i : H.findIndex(h => h.startsWith(t)); };
  const iN = col("رقم البطاقة"), iName = col("الاسم"), iBr = col("الفرع"), iJob = col("الوظيفة 2"), iSub = col("الوظيفة 3"), iType = col("وظيفة 1"), iCode = col("الكود");
  const dRow = rows.slice(0, hi).reverse().find(r => (r || []).filter(v => v instanceof Date).length >= 5) || [];
  // أعمدة الأيام بس: اللي عنوانها اسم يوم (تاريخ التعيين وغيره بيتساب)
  const dates = dRow.map((v, i) => WEEKDAY.test(clean(H[i]).replace(/\s/g, "")) ? asDate(v) : null);
  const body = rows.slice(hi + 1);
  lostDays(out, dRow, dates, i => WEEKDAY.test(clean(H[i]).replace(/\s/g, "")), body.filter(r => r && /[\d٠-٩]/.test(clean(r[iN]))), "chipsy");
  for (const r of body) {
    if (!r || !clean(r[iName])) continue;
    // الرقم مش 14 رقم: السطر بيكمّل برقمه زي ما هو، وصفحة الرفع بتدوّر عليه بالاسم في السجل (زي الإمداد) — ولو مالقتهوش بيظهر في «مش هيترفع حضورهم»
    const nid = nidOf(r[iN]), rawId = clean(enD(r[iN])).replace(/\.0$/, ""), key = nid || rawId || "من غير رقم — " + clean(r[iName]);
    const br = arNorm(r[iBr]).replace(/^ال(?=قطامي)/, "");
    const site = SITES.chipsy.find(s => arNorm(s) === br);
    if (!site) { if (nid || (/\d{6}/.test(rawId) && hasMarks(r, dates, "chipsy"))) out.lost.push(`${clean(r[iName])}: الفرع «${clean(r[iBr])}» مش معروف، فحضوره كله مش هيترفع`); continue; }   // من غير رقم ولا فرع = سطر إجمالي
    const job = clean(r[iJob]), sub = clean(r[iSub]);
    // سطر المخطط: قطامية مساعد البيع متقسم تجزئة/جملة، والباقي بالوظيفة
    const pj = chipsyPj(site, job, sub);
    dates.forEach((d, i) => {
      if (!d) return;
      const m = mark(r[i], "chipsy"); if (!m) return;
      if (m.bad) return out.issues.push(`رمز مش مفهوم "${m.bad}" — ${clean(r[iName])} يوم ${dmy(d)}`);
      P.put(site, d, key, { name: clean(r[iName]), nid, job, sub, pj, type: clean(r[iType]), code: nid ? clean(r[iCode]) : key, ...m });
    });
  }
  P.done();
  return out;
}

// ===== الإمداد: ملف Deployment attendance — شيت لكل شهر، أيام 1..31، بتوعنا وظيفتهم فيها Theama =====
// الموقع من عمود الموقع في الملف: كود الموقع (client_code) في إعدادات المواقع — AM / OCT / NC / TNT (و MN مش تبعنا)
// EMDAD_ALT = كود تاني لنفس الموقع: العميل غيّر كود مدينة نصر من NC لـ «Oct 2» من شيت ديسمبر 2026 (نفس العمال، والموقع على البوابة زي ما هو)
const EMDAD_ALT = { OCT2: "NC" }, EMDAD_NOT_OURS = ["MN"];
const AR_MONTHS = ["يناير", "فبراير", "مارس", "ابريل", "مايو", "يونيو", "يوليو", "اغسطس", "سبتمبر", "اكتوبر", "نوفمبر", "ديسمبر"];
export function emdadMonths(wb) { return wb.SheetNames.filter(n => AR_MONTHS.includes(arNorm(n))); }
export function parseEmdad(wb, XLSX, sheetName, year) {
  const out = { company: "emdad", days: {}, issues: [], lost: [], workers: 0, ignored: 0 }, P = putter(out);
  const mi = AR_MONTHS.indexOf(arNorm(sheetName));
  if (mi < 0) throw new Error("اختار شيت الشهر");
  if (!year) {
    const st = wb.Sheets[wb.SheetNames.find(n => arNorm(n) === "اعدادات")];
    year = Number(st?.B1?.v) || new Date().getFullYear();
  }
  const rows = rowsOf(wb.Sheets[sheetName], XLSX);
  const hi = findHeader(rows, v => v === "GPID");
  if (hi < 0) throw new Error("مش لاقي صف GPID في شيت " + sheetName);
  const H = rows[hi];
  const days = H.map(v => { const n = typeof v === "number" ? v : /^\d{1,2}$/.test(clean(enD(v))) ? Number(clean(enD(v))) : 0; return n >= 1 && n <= 31 ? n : null; });   // رقم اليوم ممكن يبقى مكتوب نص
  const noSite = {};
  for (const r of rows.slice(hi + 1)) {
    if (!r || r[0] == null || !clean(r[1])) continue;
    const job = clean(r[2]), loc = clean(r[3]).toUpperCase().replace(/[\s._-]+/g, "");   // «Oct 2» زي «OCT2»
    const site = siteByCode("emdad", loc) || siteByCode("emdad", EMDAD_ALT[loc]);
    if (!/theama/i.test(job)) { out.ignored++; continue; }  // شركات تانية
    if (!site) {   // عامل تيما وموقعه مش معروف (العميل غيّر الكود): بيظهر بالأحمر في المراجعة، مش بيقع ساكت (28-12)
      out.ignored++;
      if (!EMDAD_NOT_OURS.includes(loc) && hasMarks(r, days, "emdad")) { const k = clean(r[3]) || "فاضي"; (noSite[k] = noSite[k] || []).push(clean(r[1])); }
      continue;
    }
    const gp = clean(enD(r[0])).replace(/\.0$/, ""), nid = nidOf(gp);
    days.forEach((dn, i) => {
      if (!dn) return;
      const d = new Date(year, mi, dn); if (d.getMonth() !== mi) return;
      const m = mark(r[i], "emdad"); if (!m) return;
      if (m.bad) return out.issues.push(`رمز مش مفهوم "${m.bad}" — ${clean(r[1])} يوم ${dmy(d)}`);
      // في الإمداد الرقم غير 1 = ساعات شغل فعلية في يوم الراحة (منسقين) → إضافي
      if (m.s === "P" && m.c) m.x = 1;
      P.put(site, d, nid || gp, { name: clean(r[1]), nid, job: job.replace(/\s*theama\s*/i, "").trim() || job, pj: EMDAD_JOB(job), code: gp, ...m });
    });
  }
  Object.entries(noSite).forEach(([k, n]) => out.lost.push(`موقع «${k}» في الشيت مش معروف للبوابة: ${n.length === 1 ? `${n[0]} حضوره كله مش هيترفع` : `${n.length === 2 ? "عاملين" : n.length + (n.length <= 10 ? " عمال" : " عامل")} من تيما حضورهم كله مش هيترفع (${n.slice(0, 3).join("، ")}${n.length > 3 ? "…" : ""})`}`));
  P.done();
  return out;
}

// ===== الشرقية: الرقم الوظيفي (ثابت)، الموقع عمود، ش حاضر، غ غايب، * جمعة، ن نص يوم =====
export function parseSharqia(wb, XLSX) {
  const out = { company: "sharqia", days: {}, issues: [], lost: [], workers: 0, ignored: 0, hire: {} }, P = putter(out);   // hire = { كود: تاريخ التعيين } لو الشيت فيه العمود
  const site = SITES.sharqia[0];
  const rows = rowsOf(wb.Sheets[wb.SheetNames[0]], XLSX);
  const hi = findHeader(rows, v => v === "القطاع");
  if (hi < 0) throw new Error("مش لاقي صف العناوين (القطاع)");
  const H = rows[hi].map(clean);
  const hk = H.map(h => arNorm(h).replace(/[ـ\s]/g, ""));
  const col = t => { const i = hk.indexOf(t); return i >= 0 ? i : hk.findIndex(h => h.startsWith(t)); };
  const iCode = col("الرقم"), iName = col("الاسم"), iJob = col("الوظيفه"), iLoc = col("الموقع"), iSec = col("القطاع");
  const iHire = hk.findIndex(h => h.startsWith("تاريخالتع"));   // «تاريخ التعين» / «تاريخ التعيين» — أول يوم شغل للعامل الجديد (عمال-الشرقية-الجداد 10-12)
  const dRow = rows.slice(hi + 1, hi + 3).find(r => (r || []).filter(v => v instanceof Date).length >= 5) || [];
  // أيام الشهر بس: الأعمدة بعد بيانات العامل (تاريخ التعيين وغيره قبلها)، وقريبة من باقي أيام الشيت
  const firstDay = Math.max(iCode, iName, iJob, iLoc, iSec) + 1;
  const raw = dRow.map((v, i) => i >= firstDay ? asDate(v) : null);
  const ts = raw.filter(Boolean).map(d => d.getTime()).sort((a, b) => a - b), mid = ts[Math.floor(ts.length / 2)];
  const dates = raw.map(d => d && Math.abs(d.getTime() - mid) <= 40 * 864e5 ? d : null);
  const body = rows.slice(hi + 1).filter(r => r && r !== dRow);
  // يوم تاريخه نص أو سنته غلط: بين أول وآخر يوم، أو مكتوب فيه شكل تاريخ
  lostDays(out, dRow, dates, (i, a, b) => i >= firstDay && ((i > a && i < b) || /^\d{1,4}\s*[\/.-]\s*\d{1,2}/.test(clean(enD(typeof dRow[i] === "string" ? dRow[i] : "")))), body.filter(r => /[\d٠-٩]/.test(clean(r[iCode]))), "sharqia");
  for (const r of body) {
    const code = clean(enD(r[iCode])).replace(/\.0$/, "");
    if (!clean(r[iName])) continue;
    if (!/^\d+$/.test(code)) {   // سطر الإجمالي مالوش كود واسمه كلمة أو اتنين
      if ((/\d/.test(code) || clean(r[iName]).split(" ").length >= 3) && hasMarks(r, dates, "sharqia")) out.lost.push(`${clean(r[iName])}: كود الشرقية ${code ? `«${code}» مش رقم` : "فاضي"}، فحضوره كله مش هيترفع`);
      continue;
    }
    const hd = iHire >= 0 ? asDate(r[iHire]) : null;
    if (hd) out.hire[code] = ymd(hd);
    dates.forEach((d, i) => {
      if (!d) return;
      const m = mark(r[i], "sharqia"); if (!m) return;
      if (m.bad) return out.issues.push(`رمز مش مفهوم "${m.bad}" — ${clean(r[iName])} يوم ${dmy(d)}`);
      P.put(site, d, code, { name: clean(r[iName]), nid: "", job: clean(r[iJob]), loc: clean(r[iLoc]), sector: clean(r[iSec]), code, ...m });
    });
  }
  P.done();
  return out;
}

// يتعرف على نوع الملف لوحده
export function detect(wb, XLSX) {
  if (emdadMonths(wb).length) return "emdad";
  const first = rowsOf(wb.Sheets[wb.SheetNames.find(n => /payroll/i.test(n)) || wb.SheetNames[0]], XLSX);
  if (findHeader(first, v => v === "القطاع") >= 0) return "sharqia";
  if (findHeader(first, v => v.includes("رقم البطاقة")) >= 0) return "chipsy";
  return null;
}

export function counts(entries) {
  const v = Object.values(entries);
  return { present: v.filter(e => e.s === "P").length, absent: v.filter(e => e.s === "A").length,
    leave: v.filter(e => e.s === "L").length, total: v.length };
}

// اللي بيتحسب في المخطط: الحاضر، ومش مشرف. في شيبسي اليومية والبديل بيتحسبوا كمان (زي بيبسي)،
// وفي الإمداد لأ (زي ما كان)
export const countsForPlan = (e, company) => e.s === "P" && !/مشرف/.test(e.type || "")
  && (company === "chipsy" || !/يومي|بديل/.test(e.type || "")) && !!e.pj;

// شيبسي: قسم الوظايف المتقسمة (أبو صير مدخل البيانات) من «ترتيب الكشف». orders = { الموقع: مستند sheet_order }
// العامل اللي مالوش قسم بيفضل «مدخل بيانات» من غير مخطط، وبيظهر في الملاحظات
export function chipsySections(res, orders) {
  const miss = new Set();
  Object.values(res.days).forEach(d => {
    const jobs = CHIPSY_SEC_JOBS[d.site]; if (!jobs) return;
    const sm = orders?.[d.site]?.sections || {};
    Object.values(d.entries).forEach(e => {
      if (!jobs.some(j => arNorm(j) === arNorm(e.job))) return;
      const sec = sm[e.code] || (e.nid ? sm["N" + e.nid] : "");
      const base = jobs.find(j => arNorm(j) === arNorm(e.job));
      if (sec) e.pj = base + " / " + sec;
      else miss.add(`${e.name} (${d.site} — ${e.job})`);
    });
  });
  miss.forEach(m => res.issues.push(`مالوش قسم في «ترتيب الكشف» — مش هيتقارن بالمخطط: ${m}`));
}

// شيبسي: الحاضرين في اليوم ميعدوش المطلوب (زي بيبسي). الزيادة البوابة بتشيلها من العدد لوحدها:
// اليومية الأول، وبعدين البديل، وبعدين آخر حد اتعيّن (أكبر كود). الخانة بتبقى «ز» = زيادة مش محسوبة (مالهاش يوم)
const trimRank = e => /يومي/.test(e.type || "") ? 0 : /بديل/.test(e.type || "") ? 1 : 2;
const codeNum = e => Number(String(e.code || "").replace(/\D/g, "")) || 0;
export function trimOverPlan(res, planOf) {
  const out = [];
  Object.values(res.days).forEach(d => {
    const plan = planOf(d.site) || {}, by = {};
    Object.values(d.entries).forEach(e => { if (countsForPlan(e, res.company) && plan[e.pj] != null) (by[e.pj] = by[e.pj] || []).push(e); });
    Object.entries(by).forEach(([pj, list]) => {
      const extra = list.length - plan[pj]; if (extra <= 0) return;
      list.sort((a, b) => trimRank(a) - trimRank(b) || codeNum(b) - codeNum(a)).slice(0, extra).forEach(e => {
        Object.assign(e, { s: "L", c: "ز", over: 1, was_c: e.c || "" });
        out.push({ date: d.date, site: d.site, job: pj, name: e.name, type: e.type || "", plan: plan[pj], n: list.length });
      });
    });
  });
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.site.localeCompare(b.site) || a.job.localeCompare(b.job));
}
