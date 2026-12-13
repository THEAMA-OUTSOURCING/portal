// plan.js — حساب «المطلوب لوظيفة في موقع في يوم» في مكان واحد (الخطوة 5أ، 3-12). من غير Firebase (يتجرب في node).
// الحضور والتقارير والعهد والرفع وداشبورد الاحتياج كلهم بيحسبوا من هنا (shared.js بيعيد تصدير planBySite).
// ونسخة الإيميل اليومي (daily_report.py _plan_loader) ليها اختبار مشترك بيتأكد إنها بتطلّع نفس الأرقام.
import { FIXED_PLAN_JOBS } from './sites.js?v=20261209a';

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

// ---------------------------------------------------------------- الأقسام من سطور الشيت (محمود 13-12)
// في المواقع المتقسمة (طنطا مصنع، مصنع العامرية، كفر الدوار) شيت العميل فيه كل قسم على سطر لوحده: نفس Work Location و Position،
// والفرق في Business Category / Production Line / Cost Category. ولو سطرين متطابقين في دول كمان (كفر الدوار Helper)
// بيتفرقوا بالحجم: الأكبر rank 1 (مباشر) والأصغر rank 2 (اسواق خاصة).
// الربط في plan_settings/mapping.secMap = [{ loc, pos, bc, pl, cc, rank, sec }] — من تاب الإعدادات في صفحة الاحتياج.
// قبل كده «المطلوب» لكل قسم كان رقم مكتوب بالإيد في «ترتيب الكشف» (secNeed) ومابيتحدّثش مع الشيت ولا التعديلات.
const lineId = r => [pnorm(r.loc), pkey(r.pos), pkey(r.bc), pkey(r.pl), pkey(r.cc)].join("|");
// سطور الشيت بموقعها ووظيفتها على البوابة وقسمها: [{ i, loc, pos, bc, pl, cc, hc, rank, dup, site, job, split, sec }]
export function planLines(plan, set) {
  const st = set || {}, map = st.secMap || [];
  const rows = (plan?.rows || []).map((r, i) => ({ i, loc: pnorm(r.loc), pos: pnorm(r.pos), bc: pnorm(r.bc), pl: pnorm(r.pl), cc: pnorm(r.cc), hc: Number(r.hc) || 0 }));
  const same = new Map();
  rows.forEach(r => { const k = lineId(r); if (!same.has(k)) same.set(k, []); same.get(k).push(r); });
  same.forEach(list => { list.slice().sort((a, b) => b.hc - a.hc || a.i - b.i).forEach((r, j) => { r.rank = j + 1; r.dup = list.length; }); });
  rows.forEach(r => {
    r.job = st.posMap?.[pkey(r.pos)] || "";
    const ov = (st.overrides || []).find(o => ckey(o.loc, o.pos) === ckey(r.loc, r.pos));
    r.site = ov ? pnorm(ov.site) : (st.locMap?.[r.loc] || "");
    r.split = (st.splits || []).some(x => ckey(x.loc, x.pos) === ckey(r.loc, r.pos));
    const m = map.find(x => lineId(x) === lineId(r) && (Number(x.rank) || 1) === r.rank);
    r.sec = m ? pnorm(m.sec) : "";
  });
  return rows;
}
// المطلوب لكل قسم في يوم: { secs: { موقع: { "القسم|الوظيفة": عدد } }, warnings }
// التعديل في نص الشهر: لو عليه parts ({ القسم: عدد }) كل قسم بياخد رقمه. التعديل القديم من غير parts: الفرق بيتحسب على أكبر قسم + تنبيه.
export function planSections(base, date) {
  const secs = {}, warnings = [];
  if (!base?.plan || !(base.set?.secMap || []).length) return { secs, warnings };
  const { month, pm, plan, amends = [], set } = base;
  const day = pm === month ? date : pm + "-31";
  const groups = new Map();
  planLines(plan, set).forEach(r => { const k = ckey(r.loc, r.pos); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); });
  groups.forEach((lines, k) => {
    if (!lines.some(r => r.sec)) return;
    const { loc, pos, site, job, split } = lines[0];
    const name = `${loc.replace(/\s*Bev-EGY$/i, "")} — ${pos}`;
    if (!site || !job) return;   // سطر مش مربوط بموقع أو وظيفة: planDetail بينبّه عليه
    if (split) { warnings.push(`${name}: عليه توزيع داخلي على أكتر من موقع، فالأقسام مش بتتحسب منه.`); return; }
    const val = {};
    lines.forEach(r => {
      if (!r.sec) { warnings.push(`${name} (${r.hc}): السطر ده مش مربوط بقسم. اربطه من الإعدادات ← «أقسام سطور الشيت».`); return; }
      val[r.sec] = (val[r.sec] || 0) + r.hc;
    });
    const hits = amends.filter(a => ckey(a.loc, a.pos) === k && a.effective_date <= day);
    const a = hits[hits.length - 1];
    if (a) {
      const parts = a.parts && typeof a.parts === "object" ? a.parts : null;
      if (parts) Object.keys(val).forEach(s => { if (parts[s] != null) val[s] = Number(parts[s]) || 0; });
      else {
        const sum = Object.values(val).reduce((x, y) => x + y, 0), d = (Number(a.to) || 0) - sum;
        const big = Object.keys(val).sort((x, y) => val[y] - val[x])[0];
        if (d && big) {
          val[big] += d;
          warnings.push(`${name}: تعديل ${a.effective_date} (${a.to}) مش متقسم على الأقسام، فالفرق (${d > 0 ? "+" : ""}${d}) اتحسب على «${big}». لو غلط اعمل تعديل جديد بأرقام الأقسام.`);
        }
      }
    }
    const out = secs[site] = secs[site] || {};
    Object.entries(val).forEach(([s, n]) => { const kk = s + "|" + job; out[kk] = (out[kk] || 0) + Math.max(0, n); });
  });
  return { secs, warnings };
}
// المطلوب لأقسام موقع واحد: { "القسم|الوظيفة": عدد } ({} لو الموقع مالوش أقسام مربوطة بالشيت)
export const siteSections = (base, date, site) => planSections(base, date).secs[site] || {};
