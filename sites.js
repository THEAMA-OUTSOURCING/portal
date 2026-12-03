// sites.js — قايمة المواقع وصفاتها في مكان واحد (من غير Firebase — ينفع يتستورد من أي ملف).
// المصدر: مستند config/sites في Firestore (shared.js بيقراه بعد الدخول، مرة كل 6 ساعات بالكتير، ويحفظه في المتصفح).
// لحد ما يتقري — أو لو مش موجود أو مش سليم — القايمة المكتوبة هنا (FALLBACK)، فالصفحة ماتقعش أبداً.
// القوايم المصدّرة بتتملي «في مكانها»: أي صفحة عاملة import ليها بتشوف التحديث من غير ما تعيد التحميل.
// نفس القايمة في السيرفر (site_config.py)، والقواعد (firestore.rules: attSites / supSites / sharedSites) لسه مكتوبة بالإيد.
//
// كل موقع: { name, company, attendance: "photo" | "excel", time?, rest_sub?, shared? }
//   photo = كشوف مصورة من المشرف · excel = الحضور بيترفع إكسيل من المكتب
//   time = الكشف فيه ساعات · rest_sub = فيه بدلاء راحات (ومفهوش يومية) · shared = الحساب المشترك (الشرقية للدخان)
//   period = فترة القبض: "21" (من 21 لـ 20) · "26" · "16" · "cal" (الشهر الميلادي) — صفحة التقارير بتحطها لوحدها لما الموقع يتختار
//   group_periods = لموقع متقسم مجموعات (الشرقية 1 / الشرقية 2): فترة كل مجموعة
// v = نسخة شكل المستند. v1 (3-12 الصبح) مكانش فيه period — الصفات الجديدة بتتاخد من القايمة المكتوبة بالاسم.

const COMPANIES = ["pepsi", "chipsy", "emdad", "sharqia", "swvl"];
const P = "photo", X = "excel";
const PERIODS = ["21", "26", "16", "cal"];
export const SITES_V = 2;
// الترتيب مهم: نفس ترتيب القوايم القديمة
const FALLBACK = [
  { name: "فرع العامرية", company: "pepsi", attendance: P, period: "21" },
  { name: "فرع العجمى", company: "pepsi", attendance: P, time: true, rest_sub: true, period: "21" },
  { name: "مصنع العامرية", company: "pepsi", attendance: P, time: true, rest_sub: true, period: "21" },
  { name: "دمنهور", company: "pepsi", attendance: P, period: "21" },
  { name: "كفر الدوار", company: "pepsi", attendance: P, period: "21" },
  { name: "المنصورة", company: "pepsi", attendance: P, period: "21" },
  { name: "فرع طنطا", company: "pepsi", attendance: P, period: "21" },
  { name: "طنطا مصنع", company: "pepsi", attendance: P, time: true, rest_sub: true, period: "21" },
  { name: "قطامية", company: "chipsy", attendance: X, period: "21" },
  { name: "ابوصير", company: "chipsy", attendance: X, period: "21" },
  { name: "العامرية امداد", company: "emdad", attendance: X, period: "26" },
  { name: "اكتوبر امداد", company: "emdad", attendance: X, period: "26" },
  { name: "مدينة نصر امداد", company: "emdad", attendance: X, period: "26" },
  { name: "طنطا امداد", company: "emdad", attendance: X, period: "26" },
  { name: "الشرقية للدخان", company: "sharqia", attendance: X, shared: true, group_periods: { "الشرقية 1": "16", "الشرقية 2": "cal" } },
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
const PERIOD_OF = {}, GROUPS_OF = {};
// فترة القبض لموقع أو لمجموعة (الشرقية 1 / الشرقية 2) — "" لو مالوش
export const sitePeriod = name => PERIOD_OF[clean(name)] || "";
// مجموعات موقع وفتراتها ({ "الشرقية 1": "16", ... }) — نسخة جديدة كل مرة، {} لو مش متقسم
export const groupsOf = site => ({ ...(GROUPS_OF[clean(site)] || {}) });
// مواقع شركة (pepsi / chipsy / emdad / sharqia) بالترتيب — نسخة جديدة كل مرة
export const sitesOf = co => [...(BY_COMPANY[co] || [])];

const clean = s => String(s ?? "").replace(/\s+/g, " ").trim();
// فترة سليمة؟ (فاضية = مالوش فترة)
const okPeriod = p => p === "" || PERIODS.includes(p);
// القايمة بشكل ثابت، أو null لو مش سليمة. v < 2: period و group_periods من القايمة المكتوبة بالاسم
export function normalizeSites(list, v = SITES_V) {
  if (!Array.isArray(list) || list.length < 1 || list.length > 100) return null;
  const out = [], seen = new Set();
  for (const s of list) {
    if (!s || typeof s !== "object") return null;
    const name = clean(s.name);
    if (!name || name.length > 60 || seen.has(name)) return null;
    if (!COMPANIES.includes(s.company) || (s.attendance !== P && s.attendance !== X)) return null;
    seen.add(name);
    const fb = Number(v) >= 2 ? {} : (FALLBACK.find(f => f.name === name) || {});
    const period = "period" in s ? String(s.period ?? "") : (fb.period || "");
    if (!okPeriod(period)) return null;
    const gpIn = "group_periods" in s ? s.group_periods : fb.group_periods;
    const gp = {};
    if (gpIn != null) {
      if (typeof gpIn !== "object" || Array.isArray(gpIn)) return null;
      // ترتيب ثابت بالاسم (Firestore مابيحفظش ترتيب الـ map)
      for (const [g, p] of Object.entries(gpIn).sort((a, b) => clean(a[0]) < clean(b[0]) ? -1 : clean(a[0]) > clean(b[0]) ? 1 : 0)) { const gn = clean(g); if (!gn || !okPeriod(String(p ?? ""))) return null; gp[gn] = String(p ?? ""); }
    }
    out.push({ name, company: s.company, attendance: s.attendance, time: s.time === true, rest_sub: s.rest_sub === true, shared: s.shared === true, period, group_periods: gp });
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
    PERIOD_OF: Object.assign({}, ...list.map(s => ({ [s.name]: s.period })), ...list.map(s => s.group_periods)),
    GROUPS_OF: Object.fromEntries(list.filter(s => Object.keys(s.group_periods).length).map(s => [s.name, { ...s.group_periods }])),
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
  [[PERIOD_OF, d.PERIOD_OF], [GROUPS_OF, d.GROUPS_OF]].forEach(([o, n]) => { Object.keys(o).forEach(k => delete o[k]); Object.assign(o, n); });
  CURRENT = JSON.stringify(list);
}

// النسخة المحفوظة في المتصفح (localStorage ممكن يبقى مقفول أو فاضي — try/catch)
const KEY = "theama_sites_v2", MAX_AGE = 6 * 3600e3;
function cached() {
  try { const c = JSON.parse(localStorage.getItem(KEY) || "null"); const l = c && normalizeSites(c.list); return l ? { list: l, at: Number(c.at) || 0 } : null; }
  catch (e) { return null; }
}
const FALLBACK_NORM = normalizeSites(FALLBACK);
fill(cached()?.list || FALLBACK_NORM);

// محتاجين نقرا config/sites تاني؟ (آخر قراية أقدم من 6 ساعات أو مفيش)
export const sitesStale = () => { const c = cached(); return !c || Date.now() - c.at >= MAX_AGE; };
// يطبّق قايمة جديدة من المستند. بيرجّع "ok" | "changed" | "invalid"
export function applySites(list, v = SITES_V) {
  const l = normalizeSites(list, v);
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
