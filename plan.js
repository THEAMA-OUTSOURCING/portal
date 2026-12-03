// plan.js — حساب «المطلوب لوظيفة في موقع في يوم» في مكان واحد (الخطوة 5أ، 3-12). من غير Firebase (يتجرب في node).
// الحضور والتقارير والعهد والرفع وداشبورد الاحتياج كلهم بيحسبوا من هنا (shared.js بيعيد تصدير planBySite).
// ونسخة الإيميل اليومي (daily_report.py _plan_loader) ليها اختبار مشترك بيتأكد إنها بتطلّع نفس الأرقام.
import { FIXED_PLAN_JOBS } from './sites.js?v=20261203d';

const pnorm = s => String(s ?? "").replace(/\s+/g, " ").trim();
const pkey = s => pnorm(s).toLowerCase();
const ckey = (loc, pos) => pnorm(loc) + "|" + pkey(pos);

// base = { month, pm, plan, amends, set } (fetchPlanBase أو الداشبورد). pm = شهر الشيت: لو أقدم من month (أول أيام الشهر قبل رفع
// الشيت الجديد) بناخد آخر أرقامه بعد كل تعديلاته.
// بيرجّع targets: Map «موقع|وظيفة» ← { site, job, plan (الساري يوم date), base (شيت العميل من غير تعديلات), amended }
// و warnings (توزيع داخلي مجموعه مش زي العدد) و unmapped (سطور مالهاش موقع أو وظيفة في الإعدادات).
export function planDetail(base, date) {
  const targets = new Map(), warnings = [], unmapped = [];
  if (!base?.plan) return { targets, warnings, unmapped };
  const { month, pm, plan, amends = [], set } = base;
  const st = set || {};
  const day = pm === month ? date : pm + "-31";
  const short = s => pnorm(s).replace(/\s*Bev-EGY$/i, "");   // نفس اختصار اسم الفرع في صفحة الاحتياج
  const cmap = new Map();
  (plan.rows || []).forEach(r => {
    const k = ckey(r.loc, r.pos);
    const e = cmap.get(k) || { loc: pnorm(r.loc), pos: pnorm(r.pos), base: 0 };
    e.base += Number(r.hc) || 0; cmap.set(k, e);
  });
  cmap.forEach((e, k) => {
    const hits = amends.filter(a => ckey(a.loc, a.pos) === k && a.effective_date <= day);
    e.value = hits.length ? hits[hits.length - 1].to : e.base;
    e.amended = amends.some(a => ckey(a.loc, a.pos) === k);
  });
  const add = (site, job, n, b, amended) => {
    if (!site) return;
    const k = site + "|" + job;
    const t = targets.get(k) || { site, job, plan: 0, base: 0, amended: false };
    t.plan += n; t.base += b; t.amended = t.amended || amended; targets.set(k, t);
  };
  cmap.forEach(e => {
    const job = st.posMap?.[pkey(e.pos)];
    if (!job) { unmapped.push(`${short(e.loc)} — ${e.pos}`); return; }
    const split = (st.splits || []).find(x => ckey(x.loc, x.pos) === ckey(e.loc, e.pos));
    if (split?.parts?.length) {
      const sum = split.parts.reduce((a, p) => a + Number(p.count || 0), 0);
      if (sum !== e.value) warnings.push(`${short(e.loc)} ${e.pos}: العدد الساري ${e.value} والتوزيع الداخلي مجموعه ${sum}. الفرق اتحسب على "${split.parts[0].site}"، حدّث التوزيع من الإعدادات.`);
      split.parts.forEach((p, i) => add(pnorm(p.site), job, Number(p.count || 0) + (i === 0 ? e.value - sum : 0),
        Number(p.count || 0) + (i === 0 ? e.base - sum : 0), e.amended));
      return;
    }
    const ov = (st.overrides || []).find(o => ckey(o.loc, o.pos) === ckey(e.loc, e.pos));
    const site = ov ? pnorm(ov.site) : st.locMap?.[pnorm(e.loc)];
    if (!site) { unmapped.push(`${short(e.loc)} — ${e.pos}`); return; }
    add(site, job, e.value, e.base, e.amended);
  });
  return { targets, warnings, unmapped };
}

// العدد المطلوب ليوم معين من شيت الاحتياج: { موقع: { وظيفة: عدد } }
export function planBySite(base, date) {
  const out = {};
  planDetail(base, date).targets.forEach(t => { (out[t.site] = out[t.site] || {})[t.job] = (out[t.site][t.job] || 0) + t.plan; });
  return out;
}
// المطلوب لموقع: من شيت الاحتياج، ولو الموقع مالوش أرقام فيه (شيبسي): المخطط الثابت من config/sites (fixed_plan).
// القاعدة دي هنا بس — الصفحات ماتعملهاش بنفسها.
export const withFixed = (plan, site) => Object.keys(plan || {}).length ? { ...plan } : { ...(FIXED_PLAN_JOBS[site] || {}) };
export const sitePlan = (base, date, site) => withFixed(planBySite(base, date)[site], site);
