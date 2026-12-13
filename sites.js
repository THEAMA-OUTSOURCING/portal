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
//   fixed_plan = مخطط ثابت (شيبسي — HC CFI) للموقع اللي مالوش شيت احتياج: [{ line, job, n }]
//   sick_client = المرضي محتاج رد عميل: "pepsi" (ملف بيبسي والإمداد) · "chipsy" · "" (HR تيما بس — الشرقية)
//     line = سطر المخطط في رفع الإكسيل (ممكن فيه قسم: «مدخل بيانات / مخازن»)، job = وظيفة الكشف، n = العدد
//   stop = التقارير فيها «توقف» (ق) جنب حاضر وغايب، والمحاسب يقدر يضيف عامل القراية نسيته (مصنع العامرية وطنطا مصنع)
//   client_code = كود الموقع في ملف العميل (الإمداد: عمود الموقع في Deployment attendance — AM / OCT / NC / TNT)
// v = نسخة شكل المستند. كل صفة جديدة ليها نسخة (SINCE)، والمستند الأقدم منها بياخدها من القايمة المكتوبة بالاسم.

const COMPANIES = ["pepsi", "chipsy", "emdad", "sharqia", "swvl"];
const P = "photo", X = "excel";
const PERIODS = ["21", "26", "16", "cal"];
export const SITES_V = 6;   // 5 = aliases (للسيرفر بس، الصفحات مابتقراهاش)
const SINCE = { period: 2, group_periods: 2, fixed_plan: 3, sick_client: 4, stop: 6, client_code: 6 };
const CLIENTS = ["", "pepsi", "chipsy"];
// الترتيب مهم: نفس ترتيب القوايم القديمة
const FALLBACK = [
  { name: "فرع العامرية", company: "pepsi", attendance: P, period: "21", sick_client: "pepsi" },
  { name: "فرع العجمى", company: "pepsi", attendance: P, time: true, rest_sub: true, period: "21", sick_client: "pepsi" },
  { name: "مصنع العامرية", company: "pepsi", attendance: P, time: true, rest_sub: true, period: "21", sick_client: "pepsi", stop: true },
  { name: "دمنهور", company: "pepsi", attendance: P, period: "21", sick_client: "pepsi" },
  { name: "كفر الدوار", company: "pepsi", attendance: P, period: "21", sick_client: "pepsi" },
  { name: "المنصورة", company: "pepsi", attendance: P, period: "21", sick_client: "pepsi" },
  { name: "فرع طنطا", company: "pepsi", attendance: P, period: "21", sick_client: "pepsi" },
  { name: "طنطا مصنع", company: "pepsi", attendance: P, time: true, rest_sub: true, period: "21", sick_client: "pepsi", stop: true },
  { name: "قطامية", company: "chipsy", attendance: X, period: "21", sick_client: "chipsy", fixed_plan: [
    { line: "مساعد بيع / تجزئة", job: "مساعد بيع", n: 28 }, { line: "مساعد بيع / جملة", job: "مساعد بيع بالجملة", n: 10 },
    { line: "مدخل بيانات", job: "مدخل بيانات", n: 4 }] },   // 4 من شيت مخطط شيبسي 13-12 (كان 3)
  { name: "ابوصير", company: "chipsy", attendance: X, period: "21", sick_client: "chipsy", fixed_plan: [
    { line: "مساعد بيع", job: "مساعد بيع", n: 25 }, { line: "عامل", job: "عامل", n: 2 },
    { line: "مدخل بيانات / بيع", job: "مدخل بيانات", n: 1 }, { line: "مدخل بيانات / مخازن", job: "مدخل بيانات", n: 2 }] },
  { name: "العامرية امداد", company: "emdad", attendance: X, period: "26", sick_client: "pepsi", client_code: "AM" },
  { name: "اكتوبر امداد", company: "emdad", attendance: X, period: "26", sick_client: "pepsi", client_code: "OCT" },
  { name: "مدينة نصر امداد", company: "emdad", attendance: X, period: "26", sick_client: "pepsi", client_code: "NC" },
  { name: "طنطا امداد", company: "emdad", attendance: X, period: "26", sick_client: "pepsi", client_code: "TNT" },
  { name: "الشرقية للدخان", company: "sharqia", attendance: X, shared: true, sick_client: "", group_periods: { "الشرقية 1": "16", "الشرقية 2": "cal" } },
];

// القوايم اللي الصفحات بتستخدمها — بتتملي في مكانها (fill)
export const ATT_SITES = [];       // كشوف مصورة (بوابة الحضور)
export const XL_SUP_SITES = [];    // إكسيل + حساب مشرف منفصل (شيبسي والإمداد)
export const SUP_SITES = [];       // مواقع المشرفين المنفصلة = ATT_SITES + XL_SUP_SITES
export const XL_SITES = [];        // كل مواقع الإكسيل (ومعاها الشرقية)
export const SHARED_SITES = [];    // الحساب المشترك
export const TIME_SITES = [];      // مواقع الساعات
export const REST_SUB_SITES = [];  // مواقع بدلاء الراحات
export const STOP_SITES = [];      // مواقع «التوقف» في التقارير
const BY_COMPANY = {};
const PERIOD_OF = {}, GROUPS_OF = {};
// فترة القبض لموقع أو لمجموعة (الشرقية 1 / الشرقية 2) — "" لو مالوش
export const sitePeriod = name => PERIOD_OF[clean(name)] || "";
// مجموعات موقع وفتراتها ({ "الشرقية 1": "16", ... }) — نسخة جديدة كل مرة، {} لو مش متقسم
export const groupsOf = site => ({ ...(GROUPS_OF[clean(site)] || {}) });
// المخطط الثابت (بيتملي في مكانه): بسطور رفع الإكسيل { موقع: { "مساعد بيع / تجزئة": 28, ... } }،
// وبوظايف الكشف { موقع: { "مساعد بيع": 28, "مساعد بيع بالجملة": 10, ... } } — المواقع اللي ليها fixed_plan بس
export const FIXED_PLAN_LINES = {}, FIXED_PLAN_JOBS = {};
const SITE_ROW = {};
// صفات موقع معروف — null لو الاسم مش موقع في القايمة (زي فرع جاي من شيت الشرقية أو إكسيل الـ HR)
export const siteInfo = name => { const r = SITE_ROW[clean(name)]; return r ? { name: r.name, company: r.company, sick_client: r.sick_client } : null; };
// مواقع شركة (pepsi / chipsy / emdad / sharqia) بالترتيب — نسخة جديدة كل مرة
export const sitesOf = co => [...(BY_COMPANY[co] || [])];
// الموقع بكوده في ملف العميل لشركة معينة («AM» في ملف الإمداد ← العامرية امداد) — null لو مش تبعنا
const BY_CODE = {};
export const siteByCode = (co, code) => { const n = BY_CODE[String(code ?? "").trim().toUpperCase()]; return n && SITE_ROW[n]?.company === co ? n : null; };

const clean = s => String(s ?? "").replace(/\s+/g, " ").trim();
// فترة سليمة؟ (فاضية = مالوش فترة)
const okPeriod = p => p === "" || PERIODS.includes(p);
// المخطط الثابت بشكل ثابت، أو null لو مش سليم
function normPlan(fp) {
  if (fp == null) return [];
  if (!Array.isArray(fp) || fp.length > 50) return null;
  const out = [], lines = new Set();
  for (const r of fp) {
    if (!r || typeof r !== "object") return null;
    const line = clean(r.line), job = clean(r.job) || line, n = typeof r.n === "number" ? r.n : NaN;
    if (!line || line.length > 80 || job.length > 80 || lines.has(line) || !Number.isInteger(n) || n < 0 || n > 10000) return null;
    lines.add(line); out.push({ line, job, n });
  }
  return out;
}
// القايمة بشكل ثابت، أو null لو مش سليمة. الصفات الأحدث من نسخة المستند (SINCE) بتتاخد من القايمة المكتوبة بالاسم
export function normalizeSites(list, v = SITES_V) {
  if (!Array.isArray(list) || list.length < 1 || list.length > 100) return null;
  const out = [], seen = new Set();
  for (const s of list) {
    if (!s || typeof s !== "object") return null;
    const name = clean(s.name);
    if (!name || name.length > 60 || seen.has(name)) return null;
    if (!COMPANIES.includes(s.company) || (s.attendance !== P && s.attendance !== X)) return null;
    seen.add(name);
    const fbRow = FALLBACK.find(f => f.name === name) || {};
    const pick = k => k in s ? s[k] : (Number(v) >= SINCE[k] ? undefined : fbRow[k]);
    const period = String(pick("period") ?? "");
    if (!okPeriod(period)) return null;
    const gpIn = pick("group_periods");
    const gp = {};
    if (gpIn != null) {
      if (typeof gpIn !== "object" || Array.isArray(gpIn)) return null;
      // ترتيب ثابت بالاسم (Firestore مابيحفظش ترتيب الـ map)
      for (const [g, p] of Object.entries(gpIn).sort((a, b) => clean(a[0]) < clean(b[0]) ? -1 : clean(a[0]) > clean(b[0]) ? 1 : 0)) { const gn = clean(g); if (!gn || !okPeriod(String(p ?? ""))) return null; gp[gn] = String(p ?? ""); }
    }
    const fixed_plan = normPlan(pick("fixed_plan"));
    if (!fixed_plan) return null;
    const sick_client = String(pick("sick_client") ?? "");
    if (!CLIENTS.includes(sick_client)) return null;
    const ccIn = pick("client_code");
    if (ccIn != null && typeof ccIn !== "string") return null;
    const client_code = clean(ccIn).toUpperCase();
    if (client_code && !/^[A-Z0-9]{1,10}$/.test(client_code)) return null;
    out.push({ name, company: s.company, attendance: s.attendance, time: s.time === true, rest_sub: s.rest_sub === true, shared: s.shared === true, period, group_periods: gp, fixed_plan, sick_client,
      stop: pick("stop") === true, client_code });
  }
  const codes = out.map(s => s.client_code).filter(Boolean);
  if (new Set(codes).size !== codes.length) return null;   // نفس الكود لموقعين = غلطة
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
    TIME_SITES: names(s => s.time), REST_SUB_SITES: names(s => s.rest_sub), STOP_SITES: names(s => s.stop), BY_COMPANY: byCo,
    BY_CODE: Object.fromEntries(list.filter(s => s.client_code).map(s => [s.client_code, s.name])),
    PERIOD_OF: Object.assign({}, ...list.map(s => ({ [s.name]: s.period })), ...list.map(s => s.group_periods)),
    SITE_ROW: Object.fromEntries(list.map(s => [s.name, s])),
    FIXED_PLAN_LINES: Object.fromEntries(list.filter(s => s.fixed_plan.length).map(s => [s.name, Object.fromEntries(s.fixed_plan.map(r => [r.line, r.n]))])),
    FIXED_PLAN_JOBS: Object.fromEntries(list.filter(s => s.fixed_plan.length).map(s => [s.name,
      s.fixed_plan.reduce((o, r) => (o[r.job] = (o[r.job] || 0) + r.n, o), {})])),
    GROUPS_OF: Object.fromEntries(list.filter(s => Object.keys(s.group_periods).length).map(s => [s.name, { ...s.group_periods }])),
  };
}

const put = (arr, vals) => { arr.length = 0; arr.push(...vals); };
let CURRENT = "";
function fill(list) {
  const d = deriveSites(list);
  put(ATT_SITES, d.ATT_SITES); put(XL_SUP_SITES, d.XL_SUP_SITES); put(SUP_SITES, d.SUP_SITES);
  put(XL_SITES, d.XL_SITES); put(SHARED_SITES, d.SHARED_SITES);
  put(TIME_SITES, d.TIME_SITES); put(REST_SUB_SITES, d.REST_SUB_SITES); put(STOP_SITES, d.STOP_SITES);
  Object.keys(BY_COMPANY).forEach(k => delete BY_COMPANY[k]);
  Object.assign(BY_COMPANY, d.BY_COMPANY);
  [[PERIOD_OF, d.PERIOD_OF], [GROUPS_OF, d.GROUPS_OF], [FIXED_PLAN_LINES, d.FIXED_PLAN_LINES], [FIXED_PLAN_JOBS, d.FIXED_PLAN_JOBS], [SITE_ROW, d.SITE_ROW], [BY_CODE, d.BY_CODE]].forEach(([o, n]) => { Object.keys(o).forEach(k => delete o[k]); Object.assign(o, n); });
  CURRENT = JSON.stringify(list);
}

// النسخة المحفوظة في المتصفح (localStorage ممكن يبقى مقفول أو فاضي — try/catch)
const KEY = "theama_sites_v6", MAX_AGE = 6 * 3600e3;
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
