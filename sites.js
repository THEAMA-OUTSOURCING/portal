// sites.js — قايمة المواقع وصفاتها في مكان واحد (من غير Firebase — ينفع يتستورد من أي ملف).
// المصدر: مستند config/sites في Firestore (shared.js بيقراه بعد الدخول، مرة كل 6 ساعات بالكتير، ويحفظه في المتصفح).
// لحد ما يتقري — أو لو مش موجود أو مش سليم — القايمة المكتوبة هنا (FALLBACK)، فالصفحة ماتقعش أبداً.
// القوايم المصدّرة بتتملي «في مكانها»: أي صفحة عاملة import ليها بتشوف التحديث من غير ما تعيد التحميل.
// نفس القايمة في السيرفر (site_config.py)، والقواعد (firestore.rules: attSites / supSites / sharedSites) لسه مكتوبة بالإيد.
//
// كل موقع: { name, company, attendance: "photo" | "excel", time?, rest_sub?, shared? }
//   photo = كشوف مصورة من المشرف · excel = الحضور بيترفع إكسيل من المكتب
//   time = الكشف فيه ساعات · rest_sub = فيه بدلاء راحات (ومفهوش يومية) · shared = الحساب المشترك (الشرقية للدخان)

const COMPANIES = ["pepsi", "chipsy", "emdad", "sharqia", "swvl"];
const P = "photo", X = "excel";
// الترتيب مهم: نفس ترتيب القوايم القديمة
const FALLBACK = [
  { name: "فرع العامرية", company: "pepsi", attendance: P },
  { name: "فرع العجمى", company: "pepsi", attendance: P, time: true, rest_sub: true },
  { name: "مصنع العامرية", company: "pepsi", attendance: P, time: true, rest_sub: true },
  { name: "دمنهور", company: "pepsi", attendance: P },
  { name: "كفر الدوار", company: "pepsi", attendance: P },
  { name: "المنصورة", company: "pepsi", attendance: P },
  { name: "فرع طنطا", company: "pepsi", attendance: P },
  { name: "طنطا مصنع", company: "pepsi", attendance: P, time: true, rest_sub: true },
  { name: "قطامية", company: "chipsy", attendance: X },
  { name: "ابوصير", company: "chipsy", attendance: X },
  { name: "العامرية امداد", company: "emdad", attendance: X },
  { name: "اكتوبر امداد", company: "emdad", attendance: X },
  { name: "مدينة نصر امداد", company: "emdad", attendance: X },
  { name: "طنطا امداد", company: "emdad", attendance: X },
  { name: "الشرقية للدخان", company: "sharqia", attendance: X, shared: true },
];

// القوايم اللي الصفحات بتستخدمها — بتتملي في مكانها (fill)
export const ATT_SITES = [];       // كشوف مصورة (بوابة الحضور)
export const XL_SUP_SITES = [];    // إكسيل + حساب مشرف منفصل (شيبسي والإمداد)
export const SUP_SITES = [];       // مواقع المشرفين المنفصلة = ATT_SITES + XL_SUP_SITES
export const XL_SITES = [];        // كل مواقع الإكسيل (ومعاها الشرقية)
export const SHARED_SITES = [];    // الحساب المشترك
export const TIME_SITES = [];      // مواقع الساعات
export const REST_SUB_SITES = [];  // مواقع بدلاء الراحات
const BY_COMPANY = {};
// مواقع شركة (pepsi / chipsy / emdad / sharqia) بالترتيب — نسخة جديدة كل مرة
export const sitesOf = co => [...(BY_COMPANY[co] || [])];

const clean = s => String(s ?? "").replace(/\s+/g, " ").trim();
// القايمة بشكل ثابت، أو null لو مش سليمة
export function normalizeSites(list) {
  if (!Array.isArray(list) || list.length < 1 || list.length > 100) return null;
  const out = [], seen = new Set();
  for (const s of list) {
    if (!s || typeof s !== "object") return null;
    const name = clean(s.name);
    if (!name || name.length > 60 || seen.has(name)) return null;
    if (!COMPANIES.includes(s.company) || (s.attendance !== P && s.attendance !== X)) return null;
    seen.add(name);
    out.push({ name, company: s.company, attendance: s.attendance, time: s.time === true, rest_sub: s.rest_sub === true, shared: s.shared === true });
  }
  if (!out.some(s => s.attendance === P && !s.shared)) return null;   // من غير ولا موقع كشوف مصورة = أكيد غلطة
  return out;
}

export function deriveSites(list) {
  const names = f => list.filter(f).map(s => s.name);
  const att = names(s => s.attendance === P && !s.shared), xlSup = names(s => s.attendance === X && !s.shared);
  const byCo = {};
  list.forEach(s => (byCo[s.company] = byCo[s.company] || []).push(s.name));
  return {
    ATT_SITES: att, XL_SUP_SITES: xlSup, SUP_SITES: [...att, ...xlSup],
    XL_SITES: names(s => s.attendance === X), SHARED_SITES: names(s => s.shared),
    TIME_SITES: names(s => s.time), REST_SUB_SITES: names(s => s.rest_sub), BY_COMPANY: byCo,
  };
}

const put = (arr, vals) => { arr.length = 0; arr.push(...vals); };
let CURRENT = "";
function fill(list) {
  const d = deriveSites(list);
  put(ATT_SITES, d.ATT_SITES); put(XL_SUP_SITES, d.XL_SUP_SITES); put(SUP_SITES, d.SUP_SITES);
  put(XL_SITES, d.XL_SITES); put(SHARED_SITES, d.SHARED_SITES);
  put(TIME_SITES, d.TIME_SITES); put(REST_SUB_SITES, d.REST_SUB_SITES);
  Object.keys(BY_COMPANY).forEach(k => delete BY_COMPANY[k]);
  Object.assign(BY_COMPANY, d.BY_COMPANY);
  CURRENT = JSON.stringify(list);
}

// النسخة المحفوظة في المتصفح (localStorage ممكن يبقى مقفول أو فاضي — try/catch)
const KEY = "theama_sites_v1", MAX_AGE = 6 * 3600e3;
function cached() {
  try { const c = JSON.parse(localStorage.getItem(KEY) || "null"); const l = c && normalizeSites(c.list); return l ? { list: l, at: Number(c.at) || 0 } : null; }
  catch (e) { return null; }
}
const FALLBACK_NORM = normalizeSites(FALLBACK);
fill(cached()?.list || FALLBACK_NORM);

// محتاجين نقرا config/sites تاني؟ (آخر قراية أقدم من 6 ساعات أو مفيش)
export const sitesStale = () => { const c = cached(); return !c || Date.now() - c.at >= MAX_AGE; };
// يطبّق قايمة جديدة من المستند. بيرجّع "ok" | "changed" | "invalid"
export function applySites(list) {
  const l = normalizeSites(list);
  if (!l) return "invalid";
  try { localStorage.setItem(KEY, JSON.stringify({ list: l, at: Date.now() })); } catch (e) {}
  if (JSON.stringify(l) === CURRENT) return "ok";
  fill(l);
  return "changed";
}
export const sitesSameAsFallback = () => CURRENT === JSON.stringify(FALLBACK_NORM);
// القراية فشلت أو المستند مش موجود/مش سليم: نفضل بالقايمة الحالية، ومانحاولش تاني غير بعد 6 ساعات
export function sitesTried() {
  try { localStorage.setItem(KEY, JSON.stringify({ list: JSON.parse(CURRENT), at: Date.now() })); } catch (e) {}
}
