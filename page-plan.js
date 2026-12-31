// page-plan.js — سكريبت صفحة plan.html (اتنقل من جوه الصفحة لملف لوحده عشان الـ CSP تمنع أي سكريبت مكتوب جوه الـ HTML)
import { dTxt, db, auth, actorEmail, ATT_SITES, SUP_SITES, isBasic, JC_DOC, fetchPlanBase, planBySite, enDigits, nameParts, ask, askText, tell, ensureFresh, typeOk, typeErr, typeSelect, jobOk, jobOptions, wireStaffLogin, esc, collection, getDocs, addDoc, doc, query, where, setDoc, getDoc, deleteDoc, updateDoc, writeBatch, serverTimestamp, onSnapshot, Timestamp, onAuthStateChanged, EmailAuthProvider, reauthenticateWithCredential, canOpen, adminDevice } from './shared.js?v=20261126a';
import { bellStaff, bellLabel, sendPersonal } from './notify.js?v=20261126a';
import { CHIPSY_SITE_PLAN } from './xl-attendance.js?v=20261209a';
import { planDetail, planLines, planSections } from './plan.js?v=20261213a';
import * as FORCE from './force.js?v=20261210a';   // طلبات القوة: بناء الطلب + الطلب المفتوح (الخطوة 6)
import { keyOf, splitJob, secsForJob, secOptions, sectionList, withPlanSecs } from './sheet.js?v=20261213a';


// ===== الإعدادات المبدئية (من مطابقة أكتوبر 2026) =====
const DEFAULT_SETTINGS = {
  locMap: {
    "Agamy DC Bev-EGY": "فرع العجمى", "Amreya DC Bev-EGY": "فرع العامرية", "Amreya Plant Bev-EGY": "مصنع العامرية",
    "Damanhor DC Bev-EGY": "دمنهور", "Kafr Eldawar DC Bev-EGY": "كفر الدوار", "Mansoura DC Bev-EGY": "المنصورة",
    "Tanta DC Bev-EGY": "فرع طنطا", "Tanta Plant Bev-EGY": "طنطا مصنع", "Nasr City Plant Bev-EGY": "مدينة نصر امداد",
    "October Plant Bev-EGY": "اكتوبر امداد"
  },
  posMap: {
    "helper": "مساعد بيع", "loading labor": "عامل تحميل ليلي", "loading driver": "سائق تحميل ليلي",
    "forklift driver": "سائق ونش", "labor": "عامل", "ld&t deployment helper": "مساعد امداد",
    "ld&t coordinator": "منسق ساحة امداد", "purchasing driver": "سائق مشتريات", "deployment driver": "سائق شحن امداد",
    "merchandiser": "مروج"
  },
  overrides: [
    { loc: "Amreya Plant Bev-EGY", pos: "ld&t deployment helper", site: "العامرية امداد" },
    { loc: "Amreya Plant Bev-EGY", pos: "ld&t coordinator", site: "العامرية امداد" },
    { loc: "Tanta Plant Bev-EGY", pos: "ld&t deployment helper", site: "طنطا امداد" },
    { loc: "Tanta Plant Bev-EGY", pos: "ld&t coordinator", site: "طنطا امداد" }
  ],
  splits: [
    { loc: "October Plant Bev-EGY", pos: "ld&t deployment helper", parts: [{ site: "اكتوبر امداد", count: 58 }, { site: "مدينة نصر امداد", count: 35 }] }
  ]
};
// "الموجود" = الأساسي بس من كشف البورتال الحالي (rosters/{موقع}) — الكشف ده أصلاً من غير اللي اتشالوا
// (استقالة / انقطاع / فصل / نقل) ومن غير اللي اتعلّم عليهم «مشي».
// الباقي (جداد بالبطاقة لسه مستنيين HR، يوميات وبدايل راحات) بيتعرض في عمود لوحده ومش بيتحسب.
const COUNTED_TYPES = ["اساسي", "أساسي"];
const EXCLUDED_JOB = /مشرف|اقليمي|إقليمي/;

// ===== مساعدات =====
const $ = id => document.getElementById(id);
const norm = s => String(s ?? "").replace(/\s+/g, " ").trim();
const nkey = s => norm(s).toLowerCase();
const short = loc => norm(loc).replace(/\s*Bev-EGY$/i, "");
const fmt = n => Number(n || 0).toLocaleString("en-US");   // أرقام إنجليزي في كل البوابة
const sign = n => (n > 0 ? "+" : n < 0 ? "−" : "") + fmt(Math.abs(n));
const cls = d => d < 0 ? "s" : d > 0 ? "o" : "k";
const ckey = (loc, pos) => norm(loc) + "|" + nkey(pos);
function show(el, type, text) { el.className = "msg show " + type; el.textContent = text; }
function hide(el) { el.className = "msg"; el.textContent = ""; }
// و6: اسم الشهر بالعربي والسنة بأرقام إنجليزي زي التواريخ (نوفمبر 2026)
function monthLabel(m) { const [y, mm] = m.split("-").map(Number); return new Date(y, mm - 1, 1).toLocaleDateString("ar-EG", { month: "long" }) + " " + y; }
function monthEnd(m) { const [y, mm] = m.split("-").map(Number); return m + "-" + String(new Date(y, mm, 0).getDate()).padStart(2, "0"); }
function thisMonth() { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0"); }
function today() { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }

// ===== الحالة =====
const S = { month: thisMonth(), plans: {}, settings: null, amends: [], prevAmends: [] };

// ===== الدخول =====
// الدخول والخروج: من shared.js (نفس الكود في كل صفحات الإدارة — ت4)
wireStaffLogin();

onAuthStateChanged(auth, async user => {
  ["login", "denied", "app"].forEach(id => $(id).classList.add("hidden"));
  if (!user) { $("login").classList.remove("hidden"); return; }
  let role = null, claims = {};
  try { claims = (await user.getIdTokenResult()).claims || {}; role = claims.role || null; } catch (e) {}
  if (!canOpen(claims, "plan.html")) { $("denied").classList.remove("hidden"); return; }   // الشرط في shared.js (NAV_PAGES)
  S.role = role;
  // HR أو محاسب ليه فروع: بيانات العمال لفروعه بس
  S.scoped = ["hr", "accountant"].includes(role) && Array.isArray(claims.sites) && claims.sites.length ? claims.sites : null;
  W_SITES = [...SUP_SITES, SHARQIA_SITE, SWVL_SITE].filter(s => !S.scoped || S.scoped.includes(s));   // من جديد مع كل دخول (لو حساب تاني دخل من نفس الصفحة)
  document.body.classList.toggle("view-only", role === "viewer");
  document.querySelectorAll(".admin-only").forEach(el => el.classList.toggle("hidden", role !== "admin"));
  // إضافة عامل جديد (سويفل / الشرقية): الأدمن و HR كل الفروع (عمال-الشرقية-الجداد 10-12)
  $("nw-card")?.classList.toggle("hidden", !(role === "admin" || (role === "hr" && !S.scoped)));
  if (role === "admin" || (role === "hr" && !S.scoped)) swMode();
  $("who").textContent = role === "admin" ? "ادمن" : (user.email || "") + " — " + ({ hr: "HR", accountant: "محاسب", viewer: "مشاهد (عرض بس)" }[role]);
  $("app").classList.remove("hidden");
  openUrlTab();
  await loadAll();
  if (role === "admin") { await loadAdminConfig(); initAccounts(); initDevices().catch(e => console.warn("devices:", e)); loadJobCodes(); }
  initWorkers();
  initCoded();
  initBlacklist();
  initCards();
});

// ===== التبويبات =====
// لينك من الإيميل اليومي (مثلاً ?tab=approve): يفتح التاب ده لو ظاهر للحساب، وإلا الصفحة بتفتح عادي
// show=fiche (كارت «صحيفة جنائية (فيش) انتهت مهلتها»): بيفتح «عمال جداد» على الفيش المتأخر بس
function openUrlTab() {
  const want = new URLSearchParams(location.search).get("tab"), show = new URLSearchParams(location.search).get("show");
  const t = want && [...document.querySelectorAll(".tab")].find(x => x.dataset.tab === want && !x.classList.contains("hidden"));
  if (!t) return;
  t.click();
  if (want === "workers" && show === "fiche" && $("w-new-fiche")) {
    $("w-new-fiche").checked = true;
    const f = document.querySelector('[data-fold="w-new"]'); f.open = true;
    setTimeout(() => f.scrollIntoView({ block: "start" }), 300);
  }
}
document.querySelectorAll(".tab").forEach(t => t.addEventListener("click", () => {
  document.querySelectorAll(".tab").forEach(x => x.setAttribute("aria-selected", x === t));
  document.querySelectorAll("[data-panel]").forEach(p => p.classList.toggle("hidden", p.dataset.panel !== t.dataset.tab));
}));

// ===== التحميل =====
async function loadAll() {
  const [plansSnap, setSnap] = await Promise.all([getDocs(collection(db, "plans")), getDoc(doc(db, "plan_settings", "mapping"))]);
  S.plans = {}; plansSnap.forEach(d => S.plans[d.id] = d.data());
  S.settings = setSnap.exists() ? setSnap.data() : null;
  const months = Object.keys(S.plans).sort().reverse();
  if (!months.includes(S.month) && months.length) S.month = months.find(m => m <= thisMonth()) || months[0];   // مش شهر جاي اترفع بدري
  const sel = $("month");
  const opts = [...new Set([S.month, thisMonth(), ...months])].sort().reverse();
  sel.innerHTML = opts.map(m => `<option value="${m}">${monthLabel(m)}${S.plans[m] ? "" : " (مفيش شيت)"}</option>`).join("");
  sel.value = S.month;
  renderSettings();
  await loadMonth();
}
$("month").addEventListener("change", async e => { S.month = e.target.value; await loadMonth(); });

function prevMonthKey(m) { return Object.keys(S.plans).filter(x => x < m).sort().pop() || null; }

async function loadAmends(m) {
  if (!m) return [];
  const snap = await getDocs(query(collection(db, "plan_amendments"), where("month", "==", m)));
  const list = []; snap.forEach(d => list.push({ id: d.id, ...d.data() }));
  return list.sort((a, b) => a.effective_date.localeCompare(b.effective_date) || ((a.created_at?.seconds || 0) - (b.created_at?.seconds || 0)));
}

async function loadMonth() {
  const m = S.month, pm = prevMonthKey(m);
  const [am, pam] = await Promise.all([loadAmends(m), loadAmends(pm), loadRosters()]);
  S.amends = am; S.prevAmends = pam;
  const asof = $("asof");
  asof.min = m + "-01"; asof.max = monthEnd(m);
  asof.value = (today() >= asof.min && today() <= asof.max) ? today() : asof.max;
  $("a-date").min = asof.min; $("a-date").max = asof.max; $("a-date").value = asof.value;
  renderDash(); renderAmends(); renderSecMap();
}

// ===== الحساب =====
// العدد الساري لكل سطر في شيت العميل (بعد التعديلات) في يوم معين
function clientPlan(m, amends, day) {
  const plan = S.plans[m]; if (!plan) return null;
  const map = new Map();
  plan.rows.forEach(r => {
    const k = ckey(r.loc, r.pos);
    const e = map.get(k) || { loc: norm(r.loc), pos: norm(r.pos), base: 0 };
    e.base += Number(r.hc) || 0; map.set(k, e);
  });
  map.forEach((e, k) => {
    const hits = amends.filter(a => ckey(a.loc, a.pos) === k && a.effective_date <= day);
    e.value = hits.length ? hits[hits.length - 1].to : e.base;
    e.amended = amends.some(a => ckey(a.loc, a.pos) === k);
  });
  return map;
}

// تحويل سطور العميل لمواقع ووظايف الرواتب: planDetail في shared.js (5أ — كان toInternal هنا، نسخة تانية من نفس الحساب)

// كشوف المواقع الحالية + البدلاء — بتتقري مرة مع فتح الشهر (قراءتين لكل موقع)
async function loadRosters() {
  if (S.rosters) return;
  const sites = [...new Set(SUP_SITES)];
  const read = async (col, s) => { try { const d = await getDoc(doc(db, col, s)); return d.exists() ? (d.data().workers || []) : null; } catch (e) { return null; } };
  const order = async s => { try { const d = await getDoc(doc(db, "sheet_order", s)); return d.exists() ? d.data() : null; } catch (e) { return null; } };
  const res = await Promise.all(sites.map(async s => [s, await read("rosters", s), await read("pools", s), await order(s)]));
  S.rosters = {}; S.rosterMissing = [];
  res.forEach(([s, w, p, o]) => { if (w === null) S.rosterMissing.push(s); S.rosters[norm(s)] = { workers: w || [], pool: p || [], order: o }; });
}

// أسماء الكشف ممكن تختلف في الإملاء عن الإعدادات (العجمى/العجمي، أ/ا، ة/ه) — بنوحّد للمطابقة
const akey = s => norm(s).replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه");
function actualMap(targets) {
  const act = new Map(), siteName = {}, jobName = {};
  (targets ? [...targets.values()] : []).forEach(t => { siteName[akey(t.site)] = t.site; jobName[akey(t.job)] = t.job; });
  const put = (rsite, w, counted, sm) => {
    const site = siteName[akey(rsite)] || rsite;
    const job = jobName[akey(w.job)] || norm(w.job); if (!job || EXCLUDED_JOB.test(job)) return;
    const k = site + "|" + job;
    const e = act.get(k) || { site, job, actual: 0, cover: 0, secs: {} };
    if (counted) {
      e.actual++;
      // القسم من «ترتيب الكشف» (sheet_order/{موقع}.sections) — الأساسي بس
      const sec = norm(sm[keyOf(w)] || (w.nid ? sm["N" + w.nid] : "") || "");
      e.secs[sec] = (e.secs[sec] || 0) + 1;
    } else e.cover++;
    act.set(k, e);
  };
  Object.entries(S.rosters || {}).forEach(([site, r]) => {
    const sm = r.order?.sections || {};
    r.workers.forEach(w => put(site, w, COUNTED_TYPES.includes(norm(w.type)), sm));
    r.pool.forEach(w => put(site, w, false, sm));
  });
  return act;
}

// ===== الداشبورد =====
let F = "all", chgOnly = true, DASH = [];
function renderDash() {
  const m = S.month, warn = $("dash-warn"); hide(warn);
  // أول أيام الشهر قبل رفع الشيت الجديد: أرقام آخر شيت قبله بعد كل تعديلاته — زي صفحة الحضور (محمود 3-12)
  const pmOwn = S.plans[m] ? m : prevMonthKey(m), carried = pmOwn !== m;
  if (!pmOwn) {
    $("dash-body").classList.add("hidden"); $("dash-empty").classList.remove("hidden");
    $("dash-empty").innerHTML = `<h2>مفيش شيت احتياج لشهر ${monthLabel(m)}</h2><p class="muted">ارفعه من تبويب "رفع شيت الاحتياج".</p>`;
    return;
  }
  $("dash-body").classList.remove("hidden"); $("dash-empty").classList.add("hidden");
  const day = $("asof").value;
  const amendsUsed = carried ? S.prevAmends : S.amends;   // S.prevAmends = تعديلات prevMonthKey(m) = شهر الشيت هنا
  const cmap = clientPlan(pmOwn, amendsUsed, carried ? monthEnd(pmOwn) : day);
  // الحساب نفسه من shared.js (planDetail) — نفس اللي الحضور والتقارير والعهد بيستخدموه
  const { targets, warnings, unmapped } = planDetail({ month: m, pm: pmOwn, plan: S.plans[pmOwn], amends: amendsUsed, set: S.settings }, day);
  // أرقام الأقسام من سطور الشيت وتعديلاتها (13-12) — نفس اللي الكشف المطبوع بياخده
  const PS = planSections({ month: m, pm: pmOwn, plan: S.plans[pmOwn], amends: amendsUsed, set: S.settings }, day);
  S.secPlan = PS.secs; warnings.push(...PS.warnings);
  // شيبسي مالهاش شيت احتياج: المخطط الثابت من config/sites — للموقع اللي مالوش أرقام في الشيت (نفس قاعدة withFixed)
  let chipsyTotal = 0;
  Object.entries(CHIPSY_SITE_PLAN).forEach(([site, jobs]) => {
    if ([...targets.values()].some(t => t.site === site)) return;
    Object.entries(jobs).forEach(([job, n]) => { targets.set(site + "|" + job, { site, job, plan: n, base: n, amended: false, fixed: true }); chipsyTotal += n; });
  });
  const act = actualMap(targets);
  const sites = new Set([...targets.values()].map(t => t.site));
  const keys = new Set([...targets.keys(), ...[...act.keys()].filter(k => sites.has(k.split("|")[0]))]);
  DASH = [...keys].map(k => {
    const t = targets.get(k), a = act.get(k);
    const site = (t || a).site, job = (t || a).job;
    return { site, job, plan: t?.plan || 0, base: t?.base || 0, amended: !!t?.amended, fixed: !!t?.fixed, actual: a?.actual || 0, cover: a?.cover || 0,
      secs: secRows(site, job, a?.secs || {}) };
  });
  const msgs = [];
  if (carried) msgs.push(`شيت احتياج ${monthLabel(m)} لسه ماترفعش — الأرقام من شيت ${monthLabel(pmOwn)} بعد كل تعديلاته (زي صفحة الحضور).`);
  if (!S.settings) msgs.push("الإعدادات (المطابقة) لسه متحفظتش. افتح تبويب الإعدادات ودوس \"تحميل الإعدادات المبدئية\" ثم \"حفظ\".");
  if (S.rosterMissing?.length) msgs.push("مقدرتش أقرا كشف: " + S.rosterMissing.join("، ") + " — الموجود فيها هيبان صفر.");
  if (unmapped.length) msgs.push("سطور في شيت العميل مش متطابقة مع الرواتب: " + unmapped.join("، ") + ". ضيفها في الإعدادات.");
  msgs.push(...warnings);
  if (msgs.length) show(warn, "warn", msgs.join("\n"));
  warn.style.whiteSpace = "pre-line";
  $("src-note").textContent = "الموجود: الأساسي اللي على كشف البورتال دلوقتي، من غير اللي استقالوا أو انقطعوا أو اتفصلوا أو اتنقلوا.";

  const planned = DASH.filter(r => r.plan > 0);
  const plan = planned.reduce((a, r) => a + r.plan, 0), acts = planned.reduce((a, r) => a + r.actual, 0);
  // الوظيفة المتقسمة: الناقص والزيادة بالقسم (عشان نقص قسم ميتغطاش بزيادة قسم تاني)
  const gaps = r => r.secs ? r.secs.map(x => x.actual - x.need) : [r.actual - r.plan];
  const sh = planned.reduce((a, r) => a + gaps(r).reduce((b, d) => b + Math.max(0, -d), 0), 0);
  const ov = planned.reduce((a, r) => a + gaps(r).reduce((b, d) => b + Math.max(0, d), 0), 0);
  const pm = prevMonthKey(m);
  const prevTotal = pm ? [...clientPlan(pm, S.prevAmends, monthEnd(pm)).values()].reduce((a, e) => a + e.value, 0) : null;
  const curTotal = [...cmap.values()].reduce((a, e) => a + e.value, 0) + chipsyTotal;
  $("kpis").innerHTML = `
    <div class="kpi"><div class="v">${fmt(curTotal)}</div><div class="l">المطلوب الساري (شيت العميل${chipsyTotal ? " + مخطط شيبسي" : ""})</div></div>
    <div class="kpi"><div class="v">${fmt(acts)}</div><div class="l">الموجود في الوظايف المطلوبة</div></div>
    <div class="kpi s"><div class="v">${fmt(sh)}</div><div class="l">أماكن ناقصة</div></div>
    <div class="kpi o"><div class="v">${fmt(ov)}</div><div class="l">زيادة عن المطلوب</div></div>
    <div class="kpi"><div class="v" style="direction:ltr;text-align:right">${prevTotal === null ? "—" : sign(curTotal - prevTotal)}</div><div class="l">التغيير عن ${pm ? monthLabel(pm) : "الشهر اللي فات"}</div></div>`;

  const by = {};
  planned.forEach(r => { by[r.site] = by[r.site] || { plan: 0, actual: 0 }; by[r.site].plan += r.plan; by[r.site].actual += r.actual; });
  const list = Object.entries(by).sort((a, b) => (a[1].actual - a[1].plan) - (b[1].actual - b[1].plan));
  const max = Math.max(1, ...list.map(([, v]) => Math.max(v.plan, v.actual)));
  $("sites").innerHTML = list.map(([s, v]) => {
    const d = v.actual - v.plan, pw = v.plan / max * 100, fw = Math.min(v.actual, v.plan) / max * 100, xw = d > 0 ? d / max * 100 : 0;
    return `<div class="site" tabindex="0" role="button" data-site="${esc(s)}"><div class="nm">${esc(s)}</div>
      <div class="bar"><div class="p" style="width:${pw}%"></div><div class="f" style="width:${fw}%"></div>${xw ? `<div class="x" style="right:${pw}%;width:${xw}%"></div>` : ""}</div>
      <div class="cnt">${fmt(v.actual)} من ${fmt(v.plan)}</div>
      <div class="gap c-${cls(d)}">${d === 0 ? "مطابق" : sign(d)}</div></div>`;
  }).join("");
  const sel = $("site-sel"), cur = sel.value;
  sel.innerHTML = `<option value="">كل المواقع</option>` + list.map(([s]) => `<option>${esc(s)}</option>`).join("");
  if ([...sel.options].some(o => o.value === cur)) sel.value = cur;
  renderDetail();

  const un = DASH.filter(r => r.plan === 0 && r.actual > 0);
  $("unplanned-card").classList.toggle("hidden", !un.length);
  $("unplanned").textContent = un.map(r => `${r.job} ${r.site} (${fmt(r.actual)})`).join("، ");

  // المقارنة بالشهر اللي فات
  $("prev-label").textContent = pm ? `(${monthLabel(pm)} ← ${monthLabel(m)})` : "(مفيش شهر سابق)";
  const pmap = pm ? clientPlan(pm, S.prevAmends, monthEnd(pm)) : new Map();
  const ks = new Set([...cmap.keys(), ...pmap.keys()]);
  const rows = [...ks].map(k => { const c = cmap.get(k), p = pmap.get(k); const e = c || p; return { loc: short(e.loc), pos: e.pos, prev: p?.value || 0, cur: c?.value || 0 }; })
    .filter(r => !chgOnly || r.prev !== r.cur).sort((a, b) => a.loc.localeCompare(b.loc, "ar"));
  $("months").innerHTML = rows.length ? rows.map(r => { const d = r.cur - r.prev;
    return `<tr><td>${esc(r.loc)}</td><td>${esc(r.pos)}</td><td class="n">${fmt(r.prev)}</td><td class="n">${fmt(r.cur)}</td><td class="n">${d ? `<span class="pill ${d < 0 ? "s" : "o"}">${sign(d)}</span>` : "—"}</td></tr>`; }).join("")
    : `<tr><td colspan="5" class="muted">${pm ? "مفيش تغيير." : "مفيش شهر سابق للمقارنة."}</td></tr>`;
}
// أقسام الوظيفة (لو الموقع متقسم في «ترتيب الكشف»): المطلوب من secNeed «القسم|الوظيفة»، والموجود بالقسم.
// الأساسي اللي ملوش قسم في وظيفة متقسمة بيظهر في سطر «بدون قسم» (مطلوبه صفر) عشان يتحدد قسمه.
function secRows(site, job, secs) {
  const o = withPlanSecs(S.rosters?.[norm(site)]?.order, S.secPlan?.[site] || S.secPlan?.[norm(site)]); if (!o?.secNeed) return null;
  const out = [];
  Object.entries(o.secNeed).forEach(([k, n]) => { const x = splitJob(k); if (akey(x.job) === akey(job)) out.push({ sec: norm(x.sec), need: Number(n) || 0, actual: 0 }); });
  if (!out.length) return null;
  Object.entries(secs).forEach(([sec, c]) => {
    const r = out.find(x => akey(x.sec) === akey(sec));
    if (r) r.actual += c; else { const u = out.find(x => x.sec === (sec || "بدون قسم")) || (out.push({ sec: sec || "بدون قسم", need: 0, actual: 0, none: !sec }), out[out.length - 1]); u.actual += c; }
  });
  const ord = o.secOrder || [];
  const at = s => { const i = ord.indexOf(s); return i < 0 ? 999 : i; };
  return out.sort((a, b) => (!!a.none - !!b.none) || (at(a.sec) - at(b.sec)) || a.sec.localeCompare(b.sec, "ar"));
}
function renderDetail() {
  const site = $("site-sel").value;
  $("detail").closest("table").classList.toggle("one-site", !!site);   // و4: موقع واحد = من غير عمود الموقع
  const rows = DASH.filter(r => r.plan > 0 && (!site || r.site === site) && (F === "all" || cls(r.actual - r.plan) === F))
    .sort((a, b) => (a.actual - a.plan) - (b.actual - b.plan));
  $("detail").innerHTML = rows.length ? rows.map(r => { const d = r.actual - r.plan;
    const need = r.secs ? r.secs.reduce((a, x) => a + x.need, 0) : null;
    const main = `<tr${r.secs ? ` class="has-sec"` : ""}><td class="site-col">${esc(r.site)}</td><td>${esc(r.job)}${r.amended ? ` <span class="amd">معدّل</span>` : ""}${r.fixed ? ` <span class="amd">مخطط ثابت</span>` : ""}${site ? "" : `<span class="site-m">${esc(r.site)}</span>`}</td>
      <td class="n">${fmt(r.plan)}${r.plan !== r.base ? `<span class="was">${fmt(r.base)}</span>` : ""}</td><td class="n">${fmt(r.actual)}${r.cover ? `<span class="cov-m">+${fmt(r.cover)} جداد وبدايل</span>` : ""}</td>
      <td class="n"><span class="pill ${cls(d)}">${d === 0 ? "مطابق" : sign(d)}</span></td><td class="n cov-col">${r.cover ? fmt(r.cover) : "—"}</td></tr>`;
    if (!r.secs) return main;
    const subs = r.secs.map(x => { const sd = x.actual - x.need;
      return `<tr class="sec-row"><td class="site-col"></td><td>▸ ${esc(x.sec)}</td><td class="n">${x.none ? "—" : fmt(x.need)}</td><td class="n">${fmt(x.actual)}</td>
        <td class="n"><span class="pill ${cls(sd)}">${sd === 0 ? "مطابق" : sign(sd)}</span></td><td class="cov-col"></td></tr>`; }).join("");
    const warn = need !== r.plan ? `<tr class="sec-row"><td class="site-col"></td><td colspan="5" class="sec-warn">مجموع الأقسام ${fmt(need)} والمطلوب ${fmt(r.plan)} — اربط سطور الشيت بالأقسام من الإعدادات ← «أقسام سطور الشيت».</td></tr>` : "";
    return main + subs + warn; }).join("")
    : `<tr><td colspan="6" class="muted">مفيش وظايف بالفلتر ده.</td></tr>`;
}
$("asof").addEventListener("change", renderDash);
$("site-sel").addEventListener("change", renderDetail);
document.querySelectorAll(".chip[data-f]").forEach(b => b.addEventListener("click", () => {
  F = b.dataset.f; document.querySelectorAll(".chip[data-f]").forEach(x => x.setAttribute("aria-pressed", x === b)); renderDetail();
}));
$("chg-only").addEventListener("click", e => { chgOnly = !chgOnly; e.currentTarget.setAttribute("aria-pressed", chgOnly); e.currentTarget.textContent = chgOnly ? "التغييرات بس" : "كل السطور"; renderDash(); });
$("sites").addEventListener("click", e => { const s = e.target.closest(".site"); if (!s) return; $("site-sel").value = s.dataset.site; renderDetail(); $("detail").scrollIntoView({ behavior: "smooth", block: "center" }); });
$("sites").addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && e.target.classList.contains("site")) { e.preventDefault(); e.target.click(); } });

// ===== إرسال تغييرات الاحتياج على الجرس =====
// كل حساب بيوصله إشعار بمواقعه هو بس (بأسماء المواقع والوظايف اللي على البوابة):
// المشرف موقعه، الإقليمي مواقعه، HR/المحاسب بفروع فروعهم، واللي من غير فروع (HR/محاسب/مشاهد/أدمن تاني) كل المواقع.
// الحساب المشترك (الشرقية) مالوش احتياج، فمش بيوصله. اللي مواقعه ما اتغيرتش مش بيوصله حاجة.
let CHG = null;
const BODY_MAX = 2900;   // الـ Rules: نص الإشعار لحد 3000 حرف
async function siteChanges(m) {
  const pm = prevMonthKey(m);
  if (!pm) throw new Error("مفيش شهر سابق للمقارنة.");
  const [cb, pb] = await Promise.all([fetchPlanBase(m, true), fetchPlanBase(pm, true)]);
  if (!cb || !pb) throw new Error("مش قادر أحمّل شيت الاحتياج أو إعدادات الربط.");
  const cur = planBySite(cb, m + "-01"), prev = planBySite(pb, monthEnd(pm));
  const out = {};
  new Set([...Object.keys(cur), ...Object.keys(prev)]).forEach(site => {
    const c = cur[site] || {}, p = prev[site] || {};
    const rows = [...new Set([...Object.keys(c), ...Object.keys(p)])].map(job => ({ job, prev: p[job] || 0, cur: c[job] || 0 }))
      .filter(r => r.prev !== r.cur).sort((a, b) => a.job.localeCompare(b.job, "ar"));
    if (rows.length) out[site] = rows;
  });
  return { pm, out };
}
function siteText(site, rows) {
  return site + "\n" + rows.map(r => { const d = r.cur - r.prev;
    return `• ${r.job}: كان ${r.prev}، بقى ${r.cur} (${d > 0 ? "+" + d : d})`; }).join("\n");
}
// نص الإشعار، ولو طويل يتقسم على كذا إشعار (بالموقع)
function chunkMsgs(title, head, texts) {
  const parts = []; let cur = [];
  texts.forEach(t => {
    if (cur.length && (head + "\n\n" + [...cur, t].join("\n\n")).length > BODY_MAX) { parts.push(cur); cur = []; }
    cur.push(t);
  });
  if (cur.length) parts.push(cur);
  return parts.map((p, i) => ({ title: title + (parts.length > 1 ? ` (${i + 1}/${parts.length})` : ""),
    body: (head + "\n\n" + p.join("\n\n")).slice(0, BODY_MAX) }));
}
function chgMessages(m, sites, out) {
  const head = `الأعداد المطلوبة من 1 ${monthLabel(m)} — الوظايف اللي اتغيرت عن ${monthLabel(prevMonthKey(m))}:`;
  return chunkMsgs(`تغيير الأعداد المطلوبة — ${monthLabel(m)}`, head, sites.map(site => siteText(site, out[site])));
}
// مين يوصله إيه: المشرف مواقعه، الإقليمي مواقعه، HR/المحاسب بفروع فروعهم، واللي من غير فروع كل المواقع
async function bellTargets(changed) {
  const me = auth.currentUser.uid, list = [];
  (await bellStaff()).forEach(a => {
    if (a.uid === me) return;
    const own = a.sites || [];
    let mine;
    if (a.role === "supervisor") { if (!own.length) return; mine = changed.filter(s => own.includes(s)); }
    else mine = own.length ? changed.filter(s => own.includes(s)) : changed;
    if (!mine.length) return;
    mine.sort((x, y) => x.localeCompare(y, "ar"));
    list.push({ a, mine });
  });
  return list;
}
function previewHtml(list) {
  return list.map(x => `<details style="margin:4px 0;"><summary>${esc(x.label)} — ${x.sites.length} موقع</summary>
      ${x.msgs.map(t => `<div style="white-space:pre-wrap;background:#f7f7f7;border-radius:8px;padding:8px;margin-top:6px;"><b>${esc(t.title)}</b>\n${esc(t.body)}</div>`).join("")}</details>`).join("");
}
$("chg-send").addEventListener("click", async () => {
  const box = $("chg-box"), msg = $("chg-msg"), m = S.month;
  box.classList.remove("hidden"); $("chg-preview").innerHTML = ""; $("chg-acts").classList.add("hidden"); CHG = null;
  show(msg, "info", "بجهّز التغييرات...");
  try {
    const { out } = await siteChanges(m);
    const changed = Object.keys(out);
    if (!changed.length) return show(msg, "info", "مفيش تغيير في أي موقع على البوابة.");
    const items = [], list = [];
    (await bellTargets(changed)).forEach(({ a, mine }) => {
      const msgs = chgMessages(m, mine, out);
      msgs.forEach(x => items.push({ uid: a.uid, ...x }));
      list.push({ label: bellLabel(a), sites: mine, msgs });
    });
    if (!items.length) return show(msg, "info", "التغييرات في مواقع مالهاش حسابات على البوابة.");
    list.sort((a, b) => a.label.localeCompare(b.label, "ar"));
    CHG = { m, items };
    show(msg, "info", `هيتبعت لـ ${list.length} حساب (${items.length} إشعار). دوس على أي حساب تشوف هيوصله إيه:`);
    $("chg-preview").innerHTML = previewHtml(list);
    $("chg-acts").classList.remove("hidden");
  } catch (e) { show(msg, "err", e.message || String(e)); }
});
$("chg-cancel").addEventListener("click", () => { CHG = null; $("chg-box").classList.add("hidden"); });
$("chg-go").addEventListener("click", async () => {
  if (!CHG) return;
  if (CHG.m !== S.month) return show($("chg-msg"), "err", "الشهر اتغير — دوس «ابعت التغييرات» تاني.");
  $("chg-go").disabled = true;
  try {
    const n = await sendPersonal(CHG.items);
    show($("chg-msg"), "ok", `اتبعت ${n} إشعار على الجرس. تقدر تتابع مين قرا من الجرس ← «اللي بعته».`);
    $("chg-preview").innerHTML = ""; $("chg-acts").classList.add("hidden"); CHG = null;
  } catch (e) { show($("chg-msg"), "err", e.message || String(e)); }
  $("chg-go").disabled = false;
});

// ===== التعديلات =====
const A_PICK = new Set();   // التعديلات المختارة للإرسال (الأدمن)
function renderAmends() {
  const m = S.month, plan = S.plans[m];
  const cmap = plan ? clientPlan(m, S.amends, $("asof").value || monthEnd(m)) : new Map();
  $("a-key").innerHTML = [...cmap.entries()].sort((a, b) => short(a[1].loc).localeCompare(short(b[1].loc))).map(([k, e]) =>
    `<option value="${esc(k)}">${esc(short(e.loc))} — ${esc(e.pos)} (الساري: ${e.value})</option>`).join("");
  $("a-save").disabled = !plan;
  aParts();
  const full = plan ? clientPlan(m, [], monthEnd(m)) : new Map();
  const adm = S.role === "admin";
  [...A_PICK].forEach(id => { if (!S.amends.some(a => a.id === id)) A_PICK.delete(id); });
  $("a-list").innerHTML = S.amends.length ? S.amends.map(a => {
    const b = full.get(ckey(a.loc, a.pos));
    return `<tr>${adm ? `<td><input type="checkbox" class="a-pick" data-id="${esc(a.id)}" aria-label="اختار التعديل ده للإرسال"${A_PICK.has(a.id) ? " checked" : ""}>${a.notified_at ? `<div class="muted" style="font-size:11px;white-space:nowrap">اتبعت ${esc(dTxt(a.notified_at))}</div>` : ""}</td>` : ""}<td>${esc(short(a.loc))}</td><td>${esc(a.pos)}</td><td class="n">${b ? fmt(b.base) : "—"}</td><td class="n"><b>${fmt(a.to)}</b>${a.parts ? `<div class="muted" style="font-size:11px;white-space:nowrap">${Object.entries(a.parts).map(([x, n]) => `${esc(x)} ${fmt(n)}`).join("، ")}</div>` : ""}</td>
      <td style="direction:ltr;text-align:right">${esc(dTxt(a.effective_date))}</td><td>${esc(a.reason)}</td><td class="muted">${esc(a.created_email || "")}</td></tr>`; }).join("")
    : `<tr><td colspan="${adm ? 8 : 7}" class="muted">مفيش تعديلات الشهر ده.</td></tr>`;
  aSendLabel();
}
// السطر المتقسم على أقسام (plan.js — planLines): خانة لكل قسم بالرقم الساري بدل «العدد الجديد» (13-12)
function aParts() {
  const k = $("a-key").value, plan = S.plans[S.month], box = $("a-parts");
  const lines = plan && k ? planLines(plan, S.settings).filter(r => ckey(r.loc, r.pos) === k) : [];
  const secs = [...new Set(lines.filter(r => r.sec).map(r => r.sec))];
  const on = secs.length > 0 && !!lines[0]?.site && !!lines[0]?.job && !lines[0]?.split;
  box.classList.toggle("hidden", !on); $("a-to-wrap").classList.toggle("hidden", on);
  // نفس السطر (تغيير التاريخ مثلاً): الأرقام اللي اتكتبت بتفضل. سطر تاني: الساري
  const keep = on && box.dataset.k === k ? Object.fromEntries([...box.querySelectorAll("[data-part]")].map(el => [el.dataset.part, el.value])) : {};
  box.dataset.k = on ? k : "";
  if (!on) { box.innerHTML = ""; return; }
  const day = $("a-date").value || $("asof").value || monthEnd(S.month);
  const cur = planSections({ month: S.month, pm: S.month, plan, amends: S.amends, set: S.settings }, day).secs[lines[0].site] || {};
  box.innerHTML = `<div class="muted" style="font-size:12px;margin-bottom:4px;">السطر ده متقسم على أقسام في الشيت — اكتب العدد لكل قسم (العدد الجديد = مجموعهم). الخانات فيها الساري دلوقتي:</div>
    <div class="grid-form">${secs.map(x => `<label>${esc(x)}<input type="number" min="0" step="1" data-part="${esc(x)}" value="${esc(keep[x] ?? cur[x + "|" + lines[0].job] ?? "")}"></label>`).join("")}</div>`;
}
$("a-key").addEventListener("change", aParts);
$("a-date").addEventListener("change", aParts);
$("a-save").addEventListener("click", async () => {
  const msg = $("a-msg"); hide(msg);
  const k = $("a-key").value, date = $("a-date").value, reason = $("a-reason").value.trim();
  if (!k) return show(msg, "err", "اختار الموقع والوظيفة.");
  // السطر المتقسم على أقسام: رقم لكل قسم، والعدد = مجموعهم (13-12)
  let to, parts = null;
  const partEls = $("a-parts").classList.contains("hidden") ? [] : [...$("a-parts").querySelectorAll("[data-part]")];
  if (partEls.length) {
    parts = {};
    for (const el of partEls) {
      const n = parseInt(el.value, 10);
      if (!Number.isInteger(n) || n < 0) return show(msg, "err", `اكتب عدد قسم «${el.dataset.part}».`);
      parts[el.dataset.part] = n;
    }
    to = Object.values(parts).reduce((a, b) => a + b, 0);
  } else to = parseInt($("a-to").value, 10);
  if (!Number.isInteger(to) || to < 0) return show(msg, "err", "اكتب العدد الجديد.");
  if (!date || !date.startsWith(S.month)) return show(msg, "err", "التاريخ لازم يكون جوه الشهر المختار.");
  if (!reason) return show(msg, "err", "اكتب السبب أو المرجع، عشان يبان في السجل بعدين.");
  const e = clientPlan(S.month, S.amends, monthEnd(S.month)).get(k);
  const partTxt = parts ? "\n" + Object.entries(parts).map(([x, n]) => `${x}: ${n}`).join("، ") : "";
  if (!await ask(`${short(e.loc)} — ${e.pos}\nمن ${e.value} إلى ${to}، ساري من ${dTxt(date)}.${partTxt}\nالتعديل مش هيتمسح بعد الحفظ. متأكد؟`)) return;
  $("a-save").disabled = true;
  try {
    await addDoc(collection(db, "plan_amendments"), {
      month: S.month, loc: e.loc, pos: e.pos, to, ...(parts ? { parts } : {}), effective_date: date, reason,
      created_by: auth.currentUser.uid, created_email: actorEmail(auth.currentUser), created_at: serverTimestamp()
    });
    $("a-to").value = ""; $("a-reason").value = ""; $("a-parts").dataset.k = "";
    S.amends = await loadAmends(S.month);
    renderAmends(); renderDash();
    show(msg, "ok", "اتحفظ التعديل.");
  } catch (err) { show(msg, "err", "ماتحفظش: " + err.message); }
  $("a-save").disabled = false;
});

// ===== إرسال تعديلات الشهر على الجرس (الأدمن بس) =====
// تختار تعديل أو أكتر من السجل وتبعتهم مرة واحدة، وبعد الإرسال التعديل بيتعلّم عليه «اتبعت» (notified_at). الإشعار فيه الموقع والوظيفة والرقم والتاريخ بس (من غير السبب)،
// بأسماء المواقع والوظايف اللي على البوابة، وكل حساب بيوصله اللي يخص مواقعه بس (زي «ابعت التغييرات» في الداشبورد).
let A_SEND = null;
function aSendLabel() {
  const b = $("a-send"); if (!b) return;
  b.disabled = !A_PICK.size;
  b.innerHTML = `<i class="ti ti-bell"></i> ابعت المختار${A_PICK.size ? ` (${A_PICK.size})` : ""}`;
}
$("a-list").addEventListener("change", e => {
  const c = e.target.closest(".a-pick"); if (!c) return;
  c.checked ? A_PICK.add(c.dataset.id) : A_PICK.delete(c.dataset.id);
  aSendLabel();
  A_SEND = null; $("a-send-box").classList.add("hidden");
});
// كل تعديل: الفرق في المطلوب على البوابة (موقع/وظيفة) قبله وبعده في يوم سريانه — بيمشي مع التقسيم والربط زي الداشبورد بالظبط
function amendLines(base, all, picked) {
  const lines = [], none = [];
  all.forEach((a, i) => {
    if (!picked.has(a.id)) return;
    const before = planBySite({ ...base, amends: all.slice(0, i) }, a.effective_date);
    const after = planBySite({ ...base, amends: all.slice(0, i + 1) }, a.effective_date);
    let hit = false;
    new Set([...Object.keys(before), ...Object.keys(after)]).forEach(site => {
      const p = before[site] || {}, c = after[site] || {};
      new Set([...Object.keys(p), ...Object.keys(c)]).forEach(job => {
        const prev = p[job] || 0, cur = c[job] || 0;
        if (prev !== cur) { lines.push({ site, job, prev, cur, date: a.effective_date }); hit = true; }
      });
    });
    if (!hit) none.push(`${short(a.loc)} — ${a.pos}`);
  });
  return { lines, none };
}
function amendText(site, rows) {
  return site + "\n" + rows.map(r => { const d = r.cur - r.prev;
    return `• ${r.job}: كان ${r.prev}، بقى ${r.cur} (${d > 0 ? "+" + d : d}) — ساري من ${r.date.split("-").reverse().join("-")}`; }).join("\n");
}
$("a-send").addEventListener("click", async () => {
  const box = $("a-send-box"), msg = $("a-send-msg"), m = S.month;
  box.classList.remove("hidden"); $("a-send-preview").innerHTML = ""; $("a-send-acts").classList.add("hidden"); A_SEND = null;
  show(msg, "info", "بجهّز الإشعار...");
  try {
    const [base, all] = await Promise.all([fetchPlanBase(m, true), loadAmends(m)]);
    if (!base) throw new Error("مش قادر أحمّل شيت الاحتياج أو إعدادات الربط.");
    if (base.pm !== m) throw new Error("شيت الاحتياج بتاع الشهر ده مش مرفوع.");
    const picked = new Set([...A_PICK].filter(id => all.some(a => a.id === id)));
    if (!picked.size) throw new Error("اختار تعديل واحد على الأقل.");
    const { lines, none } = amendLines(base, all, picked);
    const skip = none.length ? `\n\nمش هيتبعت (مالوش أثر على أعداد البوابة — وظيفة مش مربوطة أو نفس الرقم):\n${none.join("\n")}` : "";
    const again = all.filter(a => picked.has(a.id) && a.notified_at).map(a => `${short(a.loc)} — ${a.pos} (اتبعت ${dTxt(a.notified_at)})`);
    const warnAgain = again.length ? `\n\nاتبعت قبل كده وهيتبعت تاني:\n${again.join("\n")}` : "";
    if (!lines.length) return show(msg, "warn", "التعديلات المختارة مش بتغيّر أي عدد على البوابة." + skip);
    const bySite = {};
    lines.forEach(r => (bySite[r.site] = bySite[r.site] || []).push(r));
    Object.values(bySite).forEach(rows => rows.sort((x, y) => x.job.localeCompare(y.job, "ar") || x.date.localeCompare(y.date)));
    const items = [], list = [];
    (await bellTargets(Object.keys(bySite))).forEach(({ a, mine }) => {
      const msgs = chunkMsgs(`تعديل الأعداد المطلوبة — ${monthLabel(m)}`, "تعديل في الأعداد المطلوبة:", mine.map(site => amendText(site, bySite[site])));
      msgs.forEach(x => items.push({ uid: a.uid, ...x }));
      list.push({ label: bellLabel(a), sites: mine, msgs });
    });
    if (!items.length) return show(msg, "info", "التعديلات دي في مواقع مالهاش حسابات على البوابة." + skip);
    list.sort((a, b) => a.label.localeCompare(b.label, "ar"));
    A_SEND = { m, items, ids: [...picked] };
    show(msg, skip || warnAgain ? "warn" : "info", `هيتبعت لـ ${list.length} حساب (${items.length} إشعار). دوس على أي حساب تشوف هيوصله إيه:` + skip + warnAgain);
    $("a-send-preview").innerHTML = previewHtml(list);
    $("a-send-acts").classList.remove("hidden");
  } catch (e) { show(msg, "err", e.message || String(e)); }
});
$("a-send-cancel").addEventListener("click", () => { A_SEND = null; $("a-send-box").classList.add("hidden"); });
$("a-send-go").addEventListener("click", async () => {
  if (!A_SEND) return;
  if (A_SEND.m !== S.month) return show($("a-send-msg"), "err", "الشهر اتغير — اختار التعديلات تاني.");
  $("a-send-go").disabled = true;
  try {
    const n = await sendPersonal(A_SEND.items);
    // علامة «اتبعت» على التعديلات (الـ Rules بتسمح للأدمن يكتب notified_at بس)
    let mark = "";
    try {
      const b = writeBatch(db);
      A_SEND.ids.forEach(id => b.update(doc(db, "plan_amendments", id), { notified_at: serverTimestamp() }));
      await b.commit();
    } catch (e) { mark = "\nبس علامة «اتبعت» ماتسجلتش على التعديلات" + (e.code === "permission-denied" ? " (الـ Rules الجديدة لسه مانزلتش)." : ": " + e.message); }
    show($("a-send-msg"), mark ? "warn" : "ok", `اتبعت ${n} إشعار على الجرس. تقدر تتابع مين قرا من الجرس ← «اللي بعته».` + mark);
    $("a-send-preview").innerHTML = ""; $("a-send-acts").classList.add("hidden"); A_SEND = null;
    A_PICK.clear();
    S.amends = await loadAmends(S.month); renderAmends();
  } catch (e) { show($("a-send-msg"), "err", e.message || String(e)); }
  $("a-send-go").disabled = false;
});

// ===== رفع الشيت =====
let WB = null, PENDING = null;
$("u-file").addEventListener("change", async e => {
  hide($("u-msg")); $("u-preview").classList.add("hidden"); PENDING = null;
  const f = e.target.files[0]; if (!f) return;
  try {
    WB = XLSX.read(new Uint8Array(await f.arrayBuffer()), { type: "array", cellDates: true });
    $("u-sheet").innerHTML = WB.SheetNames.map(n => `<option>${esc(n)}</option>`).join("");
    $("u-opts").classList.remove("hidden");
    guessMonth();
  } catch (err) { show($("u-msg"), "err", "مش قادر أقرا الملف: " + err.message); }
});
$("u-sheet").addEventListener("change", guessMonth);
function sheetRows(name) {
  const aoa = XLSX.utils.sheet_to_json(WB.Sheets[name], { header: 1, defval: "", raw: true });
  const hi = aoa.findIndex(r => r.some(c => nkey(c) === "work location") && r.some(c => nkey(c) === "position"));
  if (hi < 0) throw new Error("مش لاقي عناوين الأعمدة (Work Location و Position و Planned HC).");
  const H = aoa[hi].map(nkey), col = n => H.findIndex(h => h === n);
  const iL = col("work location"), iP = col("position"), iH = H.findIndex(h => h.startsWith("planned hc")), iM = col("month"),
        iB = col("business category"), iPL = col("production line"), iC = col("cost category");
  if (iH < 0) throw new Error("مش لاقي عمود Planned HC.");
  const rows = []; let month = null;
  for (let i = hi + 1; i < aoa.length; i++) {
    const r = aoa[i], loc = norm(r[iL]), pos = norm(r[iP]), hc = Number(r[iH]);
    if (!loc || !pos || !Number.isFinite(hc) || nkey(loc) === "work location") continue;
    rows.push({ bc: norm(r[iB]), pl: norm(r[iPL]), loc, cc: norm(r[iC]), pos, hc });
    const mv = r[iM];
    if (!month && mv instanceof Date) month = mv.getFullYear() + "-" + String(mv.getMonth() + 1).padStart(2, "0");
  }
  return { rows, month };
}
function guessMonth() {
  try { const { month } = sheetRows($("u-sheet").value); if (month) $("u-month").value = month; } catch (e) {}
}
$("u-read").addEventListener("click", () => {
  hide($("u-msg")); hide($("u-warn"));
  try {
    const { rows } = sheetRows($("u-sheet").value);
    const m = $("u-month").value;
    if (!m) return show($("u-msg"), "err", "اختار الشهر.");
    if (!rows.length) return show($("u-msg"), "err", "الشيت مفيهوش سطور أعداد.");
    PENDING = { month: m, rows, file_name: $("u-file").files[0].name, sheet_name: $("u-sheet").value };
    renderPreview();
  } catch (err) { show($("u-msg"), "err", err.message); }
});
async function renderPreview() {
  const m = PENDING.month, pm = Object.keys(S.plans).filter(x => x < m).sort().pop() || null;
  const pam = pm ? await loadAmends(pm) : [];
  const prev = pm ? clientPlan(pm, pam, monthEnd(pm)) : new Map();
  const cur = new Map();
  PENDING.rows.forEach(r => { const k = ckey(r.loc, r.pos); const e = cur.get(k) || { loc: r.loc, pos: r.pos, value: 0 }; e.value += r.hc; cur.set(k, e); });
  const total = [...cur.values()].reduce((a, e) => a + e.value, 0);
  const ptotal = [...prev.values()].reduce((a, e) => a + e.value, 0);
  $("u-summary").innerHTML = `<b>${monthLabel(m)}</b>: ${fmt(PENDING.rows.length)} سطر، الإجمالي <b>${fmt(total)}</b>` +
    (pm ? ` — آخر رقم ساري في ${monthLabel(pm)}: ${fmt(ptotal)} (<span class="c-${cls(total - ptotal)}">${sign(total - ptotal)}</span>)` : " — مفيش شهر سابق للمقارنة") +
    (S.plans[m] ? `<br><span class="c-s">فيه شيت محفوظ لنفس الشهر، والحفظ هيستبدله. تعديلات الشهر هتفضل سارية.</span>` : "");
  const warns = [];
  pam.forEach(a => { const k = ckey(a.loc, a.pos), c = cur.get(k), lastForKey = pam.filter(x => ckey(x.loc, x.pos) === k).pop();
    if (a === lastForKey && c && c.value !== a.to) warns.push(`${short(a.loc)} ${a.pos}: اتعدّل لـ ${a.to} في ${monthLabel(pm)}، والشيت الجديد فيه ${c.value}. اتأكد أنهي الصح، ولو التعديل لسه ساري اعمله تاني في الشهر الجديد.`); });
  const st = S.settings;
  if (st) cur.forEach(e => { if (!st.posMap[nkey(e.pos)] || (!st.locMap[norm(e.loc)] && !(st.overrides || []).some(o => ckey(o.loc, o.pos) === ckey(e.loc, e.pos)) && !(st.splits || []).some(s => ckey(s.loc, s.pos) === ckey(e.loc, e.pos))))
    warns.push(`${short(e.loc)} — ${e.pos}: مش متطابق مع الرواتب، ضيفه في الإعدادات.`); });
  if (warns.length) { show($("u-warn"), "warn", warns.join("\n")); $("u-warn").style.whiteSpace = "pre-line"; }
  const ks = new Set([...cur.keys(), ...prev.keys()]);
  const rows = [...ks].map(k => { const c = cur.get(k), p = prev.get(k), e = c || p; return { loc: short(e.loc), pos: e.pos, prev: p?.value ?? 0, cur: c?.value ?? 0 }; })
    .sort((a, b) => Math.abs(b.cur - b.prev) - Math.abs(a.cur - a.prev) || a.loc.localeCompare(b.loc, "ar"));
  $("u-table").innerHTML = rows.map(r => { const d = r.cur - r.prev;
    return `<tr><td>${esc(r.loc)}</td><td>${esc(r.pos)}</td><td class="n">${pm ? fmt(r.prev) : "—"}</td><td class="n">${fmt(r.cur)}</td><td class="n">${pm && d ? `<span class="pill ${d < 0 ? "s" : "o"}">${sign(d)}</span>` : "—"}</td></tr>`; }).join("");
  $("u-save").textContent = "حفظ الشيت لشهر " + monthLabel(m);
  $("u-preview").classList.remove("hidden");
}
$("u-cancel").addEventListener("click", () => { PENDING = null; $("u-preview").classList.add("hidden"); });
$("u-save").addEventListener("click", async () => {
  if (!PENDING) return;
  if (S.plans[PENDING.month] && !await ask("فيه شيت محفوظ لنفس الشهر. تستبدله؟", { ok: "استبدله", danger: true })) return;
  $("u-save").disabled = true;
  try {
    await setDoc(doc(db, "plans", PENDING.month), {
      month: PENDING.month, rows: PENDING.rows, file_name: PENDING.file_name, sheet_name: PENDING.sheet_name,
      uploaded_by: auth.currentUser.uid, uploaded_email: actorEmail(auth.currentUser), uploaded_at: serverTimestamp()
    });
    show($("u-msg"), "ok", `اتحفظ شيت ${monthLabel(PENDING.month)}.`);
    S.month = PENDING.month; PENDING = null; $("u-preview").classList.add("hidden"); $("u-file").value = ""; $("u-opts").classList.add("hidden");
    await loadAll();
  } catch (err) { show($("u-msg"), "err", "ماتحفظش: " + err.message); }
  $("u-save").disabled = false;
});

// «الأعداد من الرواتب» اتشال 1-12-2026: كان بيقرا جدول الرواتب كله (بالأرقام القومية) في المتصفح عشان سطر حالة بس،
// وعكس قرار إن السجل الموحد هو المصدر الوحيد. headcount_summary مابقاش حد بيقراه ولا بيكتبه.

// ===== الإعدادات =====
const ED = { loc: [], pos: [], ovr: [], split: [], sec: new Map() };
const secKey = e => [norm(e.loc), nkey(e.pos), nkey(e.bc), nkey(e.pl), nkey(e.cc), Number(e.rank) || 1].join("|");
function fromSettings(st) {
  ED.loc = Object.entries(st?.locMap || {}).map(([a, b]) => [a, b]);
  ED.pos = Object.entries(st?.posMap || {}).map(([a, b]) => [a, b]);
  ED.ovr = (st?.overrides || []).map(o => [o.loc, o.pos, o.site]);
  ED.split = (st?.splits || []).map(s => [s.loc, s.pos, s.parts.map(p => `${p.site}:${p.count}`).join("، ")]);
  ED.sec = new Map((st?.secMap || []).map(e => [secKey(e), { loc: norm(e.loc), pos: nkey(e.pos), bc: nkey(e.bc), pl: nkey(e.pl), cc: nkey(e.cc), rank: Number(e.rank) || 1, sec: norm(e.sec) }]));
}
function renderSettings() {
  if (!ED._init) { fromSettings(S.settings); ED._init = true; }
  if (S.settings) hide($("s-empty")); else show($("s-empty"), "warn", "الإعدادات لسه متحفظتش. دوس \"تحميل الإعدادات المبدئية\"، راجعها، وبعدين \"حفظ الإعدادات\".");
  const cell = (t, i, j) => `<td><input type="text" data-t="${t}" data-i="${i}" data-j="${j}" value="${esc(ED[t][i][j])}"></td>`;
  const del = (t, i) => `<td><button class="btn sec small" data-del="${t}" data-i="${i}">حذف</button></td>`;
  $("s-loc").innerHTML = ED.loc.map((r, i) => `<tr>${cell("loc", i, 0)}${cell("loc", i, 1)}${del("loc", i)}</tr>`).join("");
  $("s-pos").innerHTML = ED.pos.map((r, i) => `<tr>${cell("pos", i, 0)}${cell("pos", i, 1)}${del("pos", i)}</tr>`).join("");
  $("s-ovr").innerHTML = ED.ovr.map((r, i) => `<tr>${cell("ovr", i, 0)}${cell("ovr", i, 1)}${cell("ovr", i, 2)}${del("ovr", i)}</tr>`).join("");
  $("s-split").innerHTML = ED.split.map((r, i) => `<tr>${cell("split", i, 0)}${cell("split", i, 1)}${cell("split", i, 2)}${del("split", i)}</tr>`).join("");
  renderSecMap();
}
// ===== أقسام سطور الشيت (محمود 13-12) =====
// سطور آخر شيت للمواقع اللي ليها أقسام في «ترتيب الكشف»، وقسم كل سطر (plan_settings/mapping.secMap). الحساب في plan.js (planSections).
function renderSecMap() {
  const box = $("s-sec"); if (!box) return;
  const pmOwn = S.plans[S.month] ? S.month : prevMonthKey(S.month), plan = pmOwn ? S.plans[pmOwn] : null;
  if (!plan || !S.rosters) { box.innerHTML = `<tr><td colspan="7" class="muted">${plan ? "بيحمّل..." : "مفيش شيت احتياج."}</td></tr>`; return; }
  const secsOf = site => sectionList(S.rosters[norm(site)]?.order);
  const lines = planLines(plan, S.settings).filter(r => r.site && secsOf(r.site).length)
    .sort((a, b) => a.site.localeCompare(b.site, "ar") || a.pos.localeCompare(b.pos) || a.i - b.i);
  S.secLines = new Map(lines.map(r => [secKey(r), r]));
  const ord = ["الأكبر", "التاني", "التالت", "الرابع"];
  box.innerHTML = lines.length ? lines.map(r => {
    const k = secKey(r), cur = ED.sec.get(k)?.sec || "", secs = secsOf(r.site), names = cur && !secs.includes(cur) ? [cur, ...secs] : secs;
    return `<tr><td>${esc(r.site)}</td><td>${esc(r.pos)}</td><td>${esc(r.bc)}</td><td>${esc(r.pl)}</td><td>${esc(r.cc)}</td>
      <td class="n">${fmt(r.hc)}${r.dup > 1 ? ` <span class="muted">(${ord[r.rank - 1] || r.rank})</span>` : ""}</td>
      <td><select data-sk="${esc(k)}" aria-label="قسم السطر"><option value="">—</option>${names.map(x => `<option ${x === cur ? "selected" : ""}>${esc(x)}</option>`).join("")}</select></td></tr>`;
  }).join("") : `<tr><td colspan="7" class="muted">مفيش مواقع ليها أقسام في «ترتيب الكشف».</td></tr>`;
}
document.querySelector('[data-panel="settings"]').addEventListener("change", e => {
  const k = e.target.dataset.sk; if (k == null) return;
  const r = S.secLines?.get(k); if (!r) return;
  if (!e.target.value) ED.sec.delete(k);
  else ED.sec.set(k, { loc: r.loc, pos: nkey(r.pos), bc: nkey(r.bc), pl: nkey(r.pl), cc: nkey(r.cc), rank: r.rank, sec: e.target.value });
});
document.querySelector('[data-panel="settings"]').addEventListener("input", e => {
  const t = e.target.dataset.t; if (!t) return; ED[t][+e.target.dataset.i][+e.target.dataset.j] = e.target.value;
});
document.querySelector('[data-panel="settings"]').addEventListener("click", e => {
  const add = e.target.dataset.add, delT = e.target.dataset.del;
  if (add) { ED[add].push(add === "ovr" || add === "split" ? ["", "", ""] : ["", ""]); renderSettings(); }
  if (delT) { ED[delT].splice(+e.target.dataset.i, 1); renderSettings(); }
});
$("s-default").addEventListener("click", () => { const keep = ED.sec; fromSettings(DEFAULT_SETTINGS); ED.sec = keep; renderSettings(); show($("s-msg"), "info", "اتحملت الإعدادات المبدئية في الجداول. راجعها ودوس حفظ."); });
$("s-save").addEventListener("click", async () => {
  const msg = $("s-msg"); hide(msg);
  try {
    const locMap = {}, posMap = {};
    ED.loc.forEach(([a, b]) => { if (norm(a) && norm(b)) locMap[norm(a)] = norm(b); });
    ED.pos.forEach(([a, b]) => { if (norm(a) && norm(b)) posMap[nkey(a)] = norm(b); });
    const overrides = ED.ovr.filter(r => norm(r[0]) && norm(r[1]) && norm(r[2])).map(([loc, pos, site]) => ({ loc: norm(loc), pos: nkey(pos), site: norm(site) }));
    const splits = ED.split.filter(r => norm(r[0]) && norm(r[1]) && norm(r[2])).map(([loc, pos, txt]) => {
      const parts = txt.split(/[،,]/).map(s => s.trim()).filter(Boolean).map(s => {
        const i = s.lastIndexOf(":"); if (i < 0) throw new Error(`التوزيع "${s}" لازم يبقى بالشكل موقع:عدد`);
        const count = parseInt(s.slice(i + 1), 10); if (!Number.isInteger(count)) throw new Error(`العدد في "${s}" مش رقم`);
        return { site: norm(s.slice(0, i)), count };
      });
      return { loc: norm(loc), pos: nkey(pos), parts };
    });
    const secMap = [...ED.sec.values()].filter(e => e.sec).map(({ loc, pos, bc, pl, cc, rank, sec }) => ({ loc, pos, bc, pl, cc, rank, sec }));
    await setDoc(doc(db, "plan_settings", "mapping"), { locMap, posMap, overrides, splits, secMap, updated_by: auth.currentUser.uid, updated_at: serverTimestamp() });
    S.settings = { locMap, posMap, overrides, splits, secMap };
    show(msg, "ok", "اتحفظت الإعدادات.");
    renderSettings(); renderDash();
  } catch (err) { show(msg, "err", "ماتحفظتش: " + err.message); }
});
// ===== الحسابات (أدمن بس — التنفيذ على السيرفر worker.py) =====
// ===== إعدادات الإدارة: من Firestore (config/admin) — الأدمن بس يقدر يقراها =====
// قايمة الحسابات المخططة وإيميل استثناء الفيش والحساب المشترك مش مكتوبة في الكود (الريبو Public).
let PLANNED = [], FICHE_EXCEPTION_EMAIL = "", SHARED_EMAIL = "";
async function loadAdminConfig() {
  try {
    const snap = await getDoc(doc(db, "config", "admin"));
    const c = snap.exists() ? snap.data() : {};
    PLANNED = c.planned || []; FICHE_EXCEPTION_EMAIL = (c.fiche_exception_email || "").toLowerCase(); SHARED_EMAIL = (c.shared_email || "").toLowerCase();
  } catch (e) { console.warn("config/admin:", e.message); }
}
const ROLE_AR = { admin: "أدمن", supervisor: "مشرف", hr: "HR", accountant: "محاسب", viewer: "مشاهد", insurance: "موظف التأمينات" };
let STAFF = [];

async function createTask(type, extra) {
  const u = auth.currentUser;
  if (!u) throw new Error("انتهت الجلسة — ادخل تاني");
  return await addDoc(collection(db, "admin_tasks"), {
    type, requested_by: u.uid, requested_email: actorEmail(u), status: "pending", created_at: serverTimestamp(), ...extra
  });
}
function waitTask(ref, timeoutMs) {
  return new Promise(resolve => {
    let done = false, unsub = null;
    const finish = r => { if (done) return; done = true; clearTimeout(timer); if (unsub) unsub(); resolve(r); };
    const timer = setTimeout(() => finish({ status: "timeout" }), timeoutMs);
    unsub = onSnapshot(ref, snap => { const d = snap.data(); if (d && (d.status === "done" || d.status === "error")) finish(d); },
      err => finish({ status: "error", message: "مش قادر أتابع الطلب: " + err.message }));
  });
}

function initAccounts() {
  $("ac-sites").innerHTML = [...SUP_SITES, ...OFFICE_ONLY].map(s => `<label class="row${OFFICE_ONLY.includes(s) ? " ac-office" : ""}" style="flex-direction:row;gap:4px;font-size:13px;color:#222;"><input type="checkbox" value="${esc(s)}"> ${esc(siteAr(s))}</label>`).join("");
  $("ac-role").addEventListener("change", () => {
    const r = $("ac-role").value;
    $("ac-sites").style.opacity = ["supervisor", "hr", "accountant"].includes(r) ? 1 : .4;
    $("ac-sites").querySelectorAll(".ac-office").forEach(l => l.classList.toggle("hidden", !OFFICE_ROLES.includes(r)));
    $("ac-payroll-box").classList.toggle("hidden", r !== "accountant");
    $("ac-regional-box").classList.toggle("hidden", r !== "supervisor");
  });
  onSnapshot(doc(db, "staff_accounts", "all"), snap => {
    const d = snap.exists() ? snap.data() : null;
    STAFF = d?.accounts || [];
    $("ac-updated").textContent = d?.updated_at?.toDate ? "آخر تحديث للقايمة: " + dTxt(d.updated_at, { time: true }) : "القايمة لسه ماتعملتش — هتظهر أول ما السيرفر يشتغل بالنسخة الجديدة.";
    renderAccounts();
  }, err => show($("ac-server"), "warn", "مش قادر أقرا قايمة الحسابات: " + err.message));
  onSnapshot(doc(db, "admin_tasks_status", "server"), snap => {
    const t = snap.exists() && snap.data().last_seen?.toDate ? snap.data().last_seen.toDate() : null;
    const ok = t && (Date.now() - t.getTime()) / 60000 <= 11;
    if (ok) hide($("ac-server")); else show($("ac-server"), "warn", "السيرفر واقف — الطلبات هتستنى لحد ما يشتغل.");
  });
}
// ===== أجهزة الأدمن (محمود 27-12) — المرحلة 1: تسجيل واعتماد، من غير منع =====
const DEV = { rows: [], me: null, last: null };
const DEV_ST = { active: ["c-k", "معتمد"], pending: ["c-s", "مستني الاعتماد"], revoked: ["muted", "ملغي"] };
async function initDevices() {
  DEV.me = await (await import('./device.js?v=20261227a')).thisDevice();
  onSnapshot(collection(db, "admin_devices"), snap => {
    const o = { pending: 0, active: 1, revoked: 2 };
    DEV.rows = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => o[a.status] - o[b.status] || (b.created_at?.seconds || 0) - (a.created_at?.seconds || 0));
    renderDevices();
  }, err => show($("dv-msg"), "warn", "مش قادر أقرا قايمة الأجهزة: " + (err.code === "permission-denied" ? "القواعد الجديدة لسه ماتنشرتش." : err.message)));
}
function renderDevices() {
  const mine = DEV.rows.find(r => r.id === DEV.me?.id), at = t => t?.toDate ? dTxt(t, { time: true }) : "—";
  $("dv-me").textContent = !mine ? "الجهاز ده لسه مش متسجل." : mine.status === "active" ? `الجهاز ده معتمد (${mine.code}).` : mine.status === "revoked" ? `الجهاز ده ملغي (${mine.code}).` : `الجهاز ده مستني الاعتماد — رقمه ${mine.code}.`;
  $("dv-reg").classList.toggle("hidden", !!mine);
  $("dv-list").innerHTML = DEV.rows.length ? DEV.rows.map(r => {
    const [c, t] = DEV_ST[r.status] || ["muted", r.status];
    return `<tr><td dir="ltr" style="text-align:right"><b>${esc(r.code)}</b></td><td>${esc(r.label)}${r.id === DEV.me?.id ? ' <span class="muted">(الجهاز ده)</span>' : ""}</td><td><span class="${c}">${esc(t)}</span></td><td>${esc(at(r.created_at))}</td><td>${esc(at(r.last_login))}</td>
      <td class="row" style="gap:4px;">${r.status !== "active" ? `<button class="btn small" data-dv-ok="${esc(r.id)}">اعتماد</button>` : ""}${r.status !== "revoked" ? `<button class="btn sec small" data-dv-no="${esc(r.id)}">إلغاء</button>` : ""}</td></tr>`;
  }).join("") : `<tr><td colspan="6" class="muted">مفيش أجهزة متسجلة لسه.</td></tr>`;
}
async function deviceTask(type, id) {
  const r = DEV.rows.find(x => x.id === id), name = r ? `${r.label} (${r.code})` : "", msg = $("dv-msg");
  if (!r || !await ask(type === "device_approve" ? `اعتماد ${name} لحساب الأدمن؟\nاتأكد إن الرقم ${r.code} هو نفسه اللي ظاهر على الجهاز.` : `إلغاء ${name}؟${id === DEV.me?.id ? "\nده الجهاز اللي انت عليه دلوقتي." : ""}`, { ok: type === "device_approve" ? "اعتماد" : "إلغاء الجهاز", cancel: "رجوع", danger: type !== "device_approve" })) return;
  if (!await confirmMe(msg)) return;
  if (DEV.last?.state !== "active") return show(msg, "err", DEV.last?.state === "fail" ? "السيرفر مردّش — جرّب تاني كمان شوية." : "الاعتماد والإلغاء من جهاز معتمد بس. أول جهاز بيتعتمد من السيرفر.");
  show(msg, "info", "جاري إرسال الطلب للسيرفر...");
  try {
    const x = await waitTask(await createTask(type, { code: id }), 60000);
    show(msg, x.status === "done" ? "ok" : x.status === "timeout" ? "warn" : "err", x.status === "timeout" ? "السيرفر مردّش لسه — القايمة هتتحدّث أول ما ينفّذ." : x.message);
  } catch (e) { show(msg, "err", "الطلب مااتبعتش: " + (e.code === "permission-denied" ? "مش مسموح من الجهاز ده." : e.message)); }
}
$("dv-reg").addEventListener("click", async () => {
  if (!await confirmMe($("dv-msg"))) return;
  DEV.me = await (await import('./device.js?v=20261227a')).thisDevice();
  const s = DEV.last?.state; renderDevices();
  if (s === "fail" || s === "none") show($("dv-msg"), "err", "الجهاز ماتسجلش: " + (DEV.last.message || "جرّب تاني")); else hide($("dv-msg"));
});
$("dv-list").addEventListener("click", e => { const t = e.target; if (t.dataset.dvOk) deviceTask("device_approve", t.dataset.dvOk); else if (t.dataset.dvNo) deviceTask("device_revoke", t.dataset.dvNo); });

// الشرقية وسويفل: فروع للـ HR والمحاسب بس (محمود 22-12). مشرف الشرقية = الحساب المشترك من غير مواقع، وسويفل مالهاش مشرف
const OFFICE_ONLY = ["الشرقية للدخان", "كابتن سائق سويفل"], OFFICE_ROLES = ["hr", "accountant"];
const siteAr = s => s === "كابتن سائق سويفل" ? "سويفل" : s;
// HR والمحاسب: من غير مواقع = كل الفروع (ومعاها الشرقية وسويفل)
function sitesText(a) {
  const pay = a.role === "accountant" && a.payroll ? " + رفع المرتبات" : "";
  if (a.role === "supervisor") return ((a.sites || []).join("، ") || "مشرف الشرقية للدخان") + (a.regional ? " — إقليمي" : "");
  if (OFFICE_ROLES.includes(a.role)) return ((a.sites || []).map(siteAr).join("، ") || "كل الفروع") + pay;
  if (a.role === "insurance") return "س1 وس6 لكل الفروع";
  return "—";
}
function renderAccounts() {
  const by = Object.fromEntries(STAFF.map(a => [String(a.email).toLowerCase(), a]));
  $("ac-plan").innerHTML = PLANNED.map(p => {
    const a = by[p.email];
    const same = a && a.role === p.role && JSON.stringify([...(a.sites || [])].sort()) === JSON.stringify([...p.sites].sort());
    const st = !a ? `<span class="c-s">لسه مااتعملش</span>` : !same ? `<span class="c-s">الصلاحيات مختلفة</span>` : a.disabled ? `<span class="muted">متوقف</span>` : `<span class="c-k">جاهز</span>`;
    const btn = !a ? `<button class="btn small" data-plan="${esc(p.email)}">إنشاء</button>` : !same ? `<button class="btn sec small" data-plan="${esc(p.email)}">تظبيط الصلاحيات</button>` : "";
    return `<tr><td dir="ltr" style="text-align:right">${esc(p.email)}</td><td>${esc(p.label)}</td><td>${ROLE_AR[p.role]}</td><td>${esc(sitesText(p))}</td><td>${st}</td><td>${btn}</td></tr>`;
  }).join("");
  $("ac-list").innerHTML = STAFF.length ? STAFF.map(a => `<tr><td dir="ltr" style="text-align:right">${esc(a.email)}</td><td>${esc(a.name || "—")}</td><td>${ROLE_AR[a.role] || esc(a.role || "—")}</td><td>${esc(sitesText(a))}</td><td>${a.disabled ? "متوقف" : "شغال"}</td>
    <td class="row" style="gap:4px;">${a.role === "admin" ? "" : `<button class="btn sec small" data-edit="${esc(a.email)}">تعديل</button><button class="btn sec small" data-pass="${esc(a.email)}">باسورد جديد</button>`}</td></tr>`).join("")
    : `<tr><td colspan="6" class="muted">مفيش حسابات ظاهرة لسه.</td></tr>`;
}
function fillForm(a) {
  $("ac-email").value = a.email; $("ac-name").value = a.name || ""; $("ac-role").value = a.role in ROLE_AR && a.role !== "admin" ? a.role : "supervisor";
  $("ac-sites").querySelectorAll("input").forEach(i => i.checked = (a.sites || []).includes(i.value));
  $("ac-disabled").checked = !!a.disabled;
  $("ac-payroll").checked = !!a.payroll;
  $("ac-regional").checked = !!a.regional;
  $("ac-role").dispatchEvent(new Event("change"));
  $("ac-email").scrollIntoView({ behavior: "smooth", block: "center" });
}
document.querySelector('[data-panel="accounts"]').addEventListener("click", async e => {
  const t = e.target;
  // «إقليمي» مش في قايمة الحسابات المخططة: بياخده من الحساب نفسه لو موجود (عشان «تظبيط الصلاحيات» مايشيلوش)
  if (t.dataset.plan) { const p = PLANNED.find(x => x.email === t.dataset.plan); const cur = STAFF.find(x => String(x.email).toLowerCase() === p.email); fillForm({ ...p, regional: !!cur?.regional, disabled: false }); return saveAccount(); }
  if (t.dataset.edit) { const a = STAFF.find(x => x.email === t.dataset.edit); if (a) fillForm(a); return; }
  if (t.dataset.pass) {
    if (!await ask(`باسورد مؤقت جديد لـ ${t.dataset.pass}؟ الباسورد القديم هيبطل، وأي حد داخل بيه هيخرج.`, { ok: "باسورد جديد", danger: true })) return;
    return runAccountTask("account_password", { email: t.dataset.pass });
  }
});
$("ac-save").addEventListener("click", () => saveAccount());
$("ac-copy").addEventListener("click", () => navigator.clipboard?.writeText($("ac-secret-val").textContent));
async function saveAccount() {
  const email = $("ac-email").value.trim().toLowerCase(), role = $("ac-role").value;
  const sites = ["supervisor", "hr", "accountant"].includes(role) ? [...$("ac-sites").querySelectorAll("input:checked")].map(i => i.value).filter(s => role !== "supervisor" || !OFFICE_ONLY.includes(s)) : [];
  const payroll = role === "accountant" && $("ac-payroll").checked;
  const regional = role === "supervisor" && $("ac-regional").checked;
  if (!email || !email.includes("@")) return show($("ac-msg"), "err", "اكتب الإيميل.");
  if (role === "supervisor" && !sites.length && email !== SHARED_EMAIL
      && !await ask("مشرف من غير مواقع = نفس صلاحيات مشرف الشرقية للدخان. متأكد؟", { ok: "أيوه، احفظ" })) return;
  if (OFFICE_ROLES.includes(role) && !sites.length
      && !await ask(`${ROLE_AR[role]} من غير فروع = هيشوف بيانات كل الفروع، ومعاها الشرقية وسويفل. متأكد؟`, { ok: "أيوه، كل الفروع" })) return;
  const name = $("ac-name").value.trim().slice(0, 40);
  // الاسم بيتبعت بس لو مكتوب — لحد ما الـ Rules والسيرفر يتحدّثوا، الحفظ من غير اسم يفضل شغال
  return runAccountTask("account_save", { email, ...(name ? { name } : {}), role, sites, payroll, regional, disabled: $("ac-disabled").checked });
}
// إنشاء حساب أو تغيير دوره أو باسورده: باسورد الأدمن بيتكتب تانى قبل كل طلب (جلسة مفتوحة أو مسروقة لوحدها ماتكفيش).
// والـ Rules بتتأكد إن الباسورد اتكتب من دقايق (auth_time) — فالطلب مايتبعتش من غير الخطوة دى.
async function confirmMe(box = $("ac-msg")) {
  const u = auth.currentUser;
  if (!u) { show(box, "err", "انتهت الجلسة — ادخل تانى."); return false; }
  const pw = await askText(box.id === "dv-msg" ? "اكتب باسورد حسابك للتأكيد:" : "اكتب باسورد حسابك للتأكيد قبل تعديل الحسابات:", { input: "password", ok: "تأكيد" });
  if (!pw) return false;
  show(box, "info", "بتأكد من الباسورد والجهاز…");
  try {
    await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, pw));
    await u.getIdToken(true);   // توكن جديد بوقت الدخول الجديد قبل ما الطلب يتبعت
    // الجهاز بيثبت نفسه من جديد. بنستناه بس لو معتمد أو لو الطلب نفسه عن الأجهزة — غيره حفظ الحسابات مايستناش
    const dev = adminDevice();
    if (box.id === "dv-msg" || DEV.rows.some(r => r.id === DEV.me?.id && r.status === "active")) DEV.last = await dev;
    return true;
  } catch (err) {
    const c = err.code || "";
    show(box, "err", /wrong-password|invalid-credential|invalid-login/.test(c) ? "الباسورد غلط — الطلب مااتبعتش."
      : c === "auth/too-many-requests" ? "محاولات كتير — استنى شوية وجرّب تانى." : "ماقدرتش أتأكد من الباسورد: " + err.message);
    return false;
  }
}
async function runAccountTask(type, extra) {
  const msg = $("ac-msg"); $("ac-secret").classList.add("hidden");
  if (!await confirmMe()) return;
  show(msg, "info", "جاري إرسال الطلب للسيرفر...");
  document.querySelectorAll('[data-panel="accounts"] button').forEach(b => b.disabled = true);
  try {
    const ref = await createTask(type, extra);
    const r = await waitTask(ref, 60000);
    if (r.status === "done") {
      show(msg, "ok", r.message);
      if (r.secret) { $("ac-secret-val").textContent = r.secret; $("ac-secret").classList.remove("hidden"); }
    } else if (r.status === "timeout") show(msg, "warn", "الطلب اتسجّل بس السيرفر مردّش لسه — هيتنفذ أول ما يشتغل، وارجع للصفحة دي تشوف النتيجة.");
    else show(msg, "err", r.message || "حصل خطأ، حاول تاني");
  } catch (err) { show(msg, "err", err.code === "permission-denied" ? "مش مسموح لحسابك — كلّم الادمن." : "خطأ: " + err.message); }
  document.querySelectorAll('[data-panel="accounts"] button').forEach(b => b.disabled = false);
}
// القوايم المقفولة: العدد جنب العنوان (صفوف فيها بيانات بس، مش «مفيش»)
document.querySelectorAll("[data-n]").forEach(n => {
  const tb = document.getElementById(n.dataset.n); if (!tb) return;
  const upd = () => { const k = [...tb.rows].filter(r => !(r.cells.length === 1 && r.cells[0].colSpan > 1)).length; n.textContent = `(${k.toLocaleString("en-US")})`; };
  new MutationObserver(upd).observe(tb, { childList: true }); upd();
});
["w-q", "w-site"].forEach(id => document.getElementById(id)?.addEventListener("input", () => { document.querySelector('[data-fold="w-list"]').open = true; }));
// ===== أكواد جديدة (worker_events: إضافة اتنفذت) — الأدمن، والـ HR والمحاسب لفروعهم =====
const CD = { rows: [], unsub: null };
const cdDay = t => { const d = t?.toDate?.(); return d ? d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0") : ""; };
// ت5: آخر 3 شهور بس (كان بيحمّل كل الأكواد من أول يوم في كل الفروع)، و«عرض الأقدم» بيجيب الكل مرة واحدة.
// لو الـ Index بتاع التاريخ لسه مااتعملش بيرجع للتحميل القديم (الكل) لحد ما يتعمل
const CD_KEEP_DAYS = 92;
function initCoded(all = false) {
  const c = collection(db, "worker_events");
  const base = S.scoped ? [where("status", "==", "done"), where("branch", "in", S.scoped)] : [where("status", "==", "done")];
  const full = query(c, ...base);
  const q = all ? full : query(c, ...base, where("applied_at", ">=", Timestamp.fromMillis(Date.now() - CD_KEEP_DAYS * 864e5)));
  CD.all = all;
  CD.unsub?.();
  const take = snap => {
    CD.rows = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(e => e.kind === "hire")
      .sort((a, b) => (b.applied_at?.seconds || 0) - (a.applied_at?.seconds || 0));
    renderCoded();
  };
  const fail = err => show($("cd-msg"), "err", "مش قادر أقرا «أكواد جديدة»: " + (err.code === "permission-denied" ? "مش مسموح للحساب ده — لو اتكررت كلّم الإدارة." : err.message));
  CD.unsub = onSnapshot(q, take, err => {
    if (err.code !== "failed-precondition" || all) return fail(err);
    console.warn("Index ناقص — «أكواد جديدة» شغّالة بالتحميل الكامل لحد ما يتعمل:", err.message);
    CD.all = true; CD.unsub = onSnapshot(full, take, fail);
  });
}
$("cd-old")?.addEventListener("click", () => { $("cd-old").classList.add("hidden"); initCoded(true); });
function codedShown() {
  const f = $("cd-from").value, t = $("cd-to").value, onlyNew = $("cd-new").checked;
  return CD.rows.filter(e => { const d = cdDay(e.applied_at); return (!f || d >= f) && (!t || d <= t) && (!onlyNew || !e.exported); });
}
function renderCoded() {
  const rows = codedShown(), nNew = CD.rows.filter(e => !e.exported).length;
  $("cd-n").textContent = nNew ? nNew + " ما اتصدروش" : "";
  $("cd-old")?.classList.toggle("hidden", !!CD.all);
  $("cd-list").innerHTML = rows.length ? rows.slice(0, 300).map(e => `<tr><td><b>${esc(e.code)}</b>${e.rehire ? `<div class="c-s" style="font-size:12px;">رجع بكوده</div>` : ""}</td>
    <td>${esc(e.name)}</td><td style="direction:ltr;text-align:right">${esc(e.nid)}</td><td style="direction:ltr;text-align:right">${esc(e.phone || "")}</td>
    <td>${esc(e.site)}</td><td>${esc(e.job)}</td><td>${esc(typeLabel(e.type))}</td><td style="direction:ltr;text-align:right">${esc(e.first_day || "")}</td>
    <td style="direction:ltr;text-align:right">${cdDay(e.applied_at)}</td><td>${e.exported ? "✓ " + cdDay(e.exported_at) : "—"}</td></tr>`).join("")
    : `<tr><td colspan="10" class="muted">مفيش.</td></tr>`;
}
["cd-from", "cd-to", "cd-new"].forEach(id => $(id).addEventListener("change", renderCoded));
$("cd-exp").addEventListener("click", async () => {
  const rows = codedShown();
  if (!rows.length) return show($("cd-msg"), "info", "مفيش حد في القايمة يتصدّر.");
  const head = ["الكود", "الرقم القومي", "الاسم", "التليفون", "الشركة", "الموقع", "الوظيفة", "النوع", "أول يوم شغل", "كود البوابة",
    "تاريخ الاعتماد", "اعتمده", "رجع بكوده", "المؤهل", "الأجر الأساسي", "الأجر التأميني"];
  const data = [head, ...rows.map(e => [e.code, e.nid, e.name, e.phone || "", e.company || "", e.site, e.job, typeLabel(e.type), e.first_day || "",
    e.portal_code || "", cdDay(e.applied_at), e.decided_email || "", e.rehire ? "أيوه" : "", "", "", ""])];
  const ws = XLSX.utils.aoa_to_sheet(data);
  ws["!cols"] = [10, 16, 30, 13, 10, 18, 18, 11, 12, 11, 12, 24, 9, 12, 12, 12].map(w => ({ wch: w }));
  ws["!views"] = [{ RTL: true }];
  // الأرقام القومية والتليفونات نص (عشان الإكسيل مايبوظهاش)
  for (let r = 1; r < data.length; r++) for (const c of [1, 3]) { const a = XLSX.utils.encode_cell({ r, c }); if (ws[a]) { ws[a].t = "s"; ws[a].z = "@"; } }
  const wb = XLSX.utils.book_new(); wb.Workbook = { Views: [{ RTL: true }] };
  XLSX.utils.book_append_sheet(wb, ws, "أكواد جديدة");
  XLSX.writeFile(wb, `أكواد جديدة ${today()}.xlsx`);
  // علامة «اتصدّر» (الـ Rules: للعامل اللي اتكوّد بس، وباسم اللي صدّر)
  const u = auth.currentUser, todo = rows.filter(e => !e.exported);
  let n = 0;
  try {
    for (let i = 0; i < todo.length; i += 400) {
      const b = writeBatch(db);
      todo.slice(i, i + 400).forEach(e => b.update(doc(db, "worker_events", e.id), { exported: true, exported_by: u.uid, exported_email: actorEmail(u), exported_at: serverTimestamp() }));
      await b.commit(); n += Math.min(400, todo.length - i);
    }
    show($("cd-msg"), "ok", `نزل ${rows.length} عامل` + (todo.length ? `، و${n} اتعلّموا «اتصدّر».` : "."));
  } catch (err) { show($("cd-msg"), "err", `نزل الملف، بس علامة «اتصدّر» وقفت بعد ${n}: ` + (err.code === "permission-denied" ? "مش مسموح لحسابك." : err.message)); }
});

// ===== طلبات القوة من «بيانات العمال» =====
// كل تعديل بيروح worker_events (مستني). الأدمن و HR الفرع بيعتمدوه في نفس الخطوة (نفس الـ Rules بتاعة «اعتماد الحالات»).
const canDecideSite = site => S.role === "admin" || (S.role === "hr" && (!S.scoped || S.scoped.includes(site)));
const recCode = w => w.tcode || (/^T\d+$/.test(String(w.code)) ? String(w.code) : "");
// طلبات القوة (force.js): FDB = اللي الملف محتاجه من Firestore، وactor = الحساب اللي باعت الطلب دلوقتي
const FDB = { db, collection, query, where, getDocs, getDoc, doc, updateDoc, serverTimestamp };   // (F اسمه مستخدم للفلتر فوق)
const actor = () => { const u = auth.currentUser; return FORCE.actorOf(u, actorEmail(u), serverTimestamp()); };
// evs = [[ref, data, شيل؟]] — بيتكتبوا مع بعض، وبعدين الاعتماد لو اللى بعت HR (طلب الـ HR بيعتمده هو) — بيرجّع عدد اللي اتعتمد.
// طلب الأدمن بيستنى الـ HR: مابيتمش اعتماده هنا، والـ Rules بترفض إن الأدمن يعتمد طلب هو اللى باعته.
// الشيل من الكشف المطبوع (لو فيه) بيتكتب في نفس الدفعة مع طلبه — الـ Rules بتتأكد إن الطلب معاه
// كل 10 طلبات في دفعة: القواعد بتقرا سجل العامل مع كل طلب وليها حد 20 قراية، فأكتر من 20 تعديل في ملف كانوا بيترفضوا كلهم.
// دفعة اترفضت بتتجرّب واحد واحد، واللي يترفض مابيوقفش الباقي. بيرجّع { ok: اللي اتعتمد، fail: [{ i, err }] اللي ماتبعتش }
const FORCE_BATCH = 10;
async function sendForce(evs, onStep) {
  const u = auth.currentUser, fail = []; let ok = 0;
  const put = async list => {
    const b = writeBatch(db); list.forEach(({ x: [r, d, rm] }) => { b.set(r, d); if (rm) b.set(rm[0], rm[1]); }); await b.commit();
  };
  const approve = async list => {
    const b = writeBatch(db); list.forEach(({ x: [r] }) => b.update(r, { status: "approved", decided_by: u.uid, decided_email: actorEmail(u), decided_at: serverTimestamp() })); await b.commit(); ok += list.length;
  };
  const all = evs.map((x, i) => ({ x, i }));
  for (let k = 0; k < all.length; k += FORCE_BATCH) {
    const part = all.slice(k, k + FORCE_BATCH); let sent = [];
    try { await put(part); sent = part; }
    catch (e) {
      if (part.length === 1) fail.push({ i: part[0].i, err: e });
      else for (const one of part) { try { await put([one]); sent.push(one); } catch (err) { fail.push({ i: one.i, err }); } }
    }
    // الاعتماد لو ماتمش: الطلب اتبعت خلاص ومستني في «طلبات القوة»، فمايتحسبش واقع
    const mine = S.role === "hr" ? sent.filter(({ x: [, d] }) => canDecideSite(d.branch)) : [];
    if (mine.length) { try { await approve(mine); } catch (e) { for (const one of mine) { try { await approve([one]); } catch (err) { console.warn("approve:", err.message); } } } }
    onStep?.(Math.min(k + FORCE_BATCH, all.length));
  }
  return { ok, fail };
}
// طلب واحد: بيرجّع 1 لو اتعتمد على طول، وبيقع بالخطأ لو ماتبعتش
async function sendOne(item) { const r = await sendForce([item]); if (r.fail.length) throw r.fail[0].err; return r.ok; }
function changeEv(w, type, job, site, from, note, reason) {
  const code = recCode(w);
  if (!code) throw new Error(`${w.name}: لسه مالوش كود في السجل (عامل جديد مستني الـ HR).`);
  if (type === "مشي") return FORCE.leaveEvent(actor(), { branch: w.site, code, roster_code: w.code, name: w.name, nid: w.nid, job: w.job, type: w.type,
    left_date: from || today(), reason, note });
  const to = {};
  if (type && type !== w.type) to.type = type;
  if (job && job !== w.job) to.job = job;
  if (site && site !== w.site) to.site = site;
  return FORCE.changeEvent(actor(), { branch: w.site, code, name: w.name, to, effective: from || today(), note });
}
// [ref, data] للطلب، ومعاه الشيل من الكشف المطبوع لو التغيير بيطلّع العامل من كشف موقعه:
// أساسي ← يومية / بديل راحات، أو نقل لموقع تاني. الاسم بيتشال على طول لحد قرار الـ HR (زي «شيل اسم» في صفحة الحضور)،
// ولو الطلب اترفض أو اتلغى السيرفر بيرجّعه (record_events.py — الشيل مربوط بالطلب بـ event_id).
// طلب الـ HR بيتم اعتماده على طول (sendForce)، فمالوش شيل. ولو الاسم متشال أصلاً مابيتشالش تاني.
function forceItem(w, type, job, site, from, note, reason) {
  const ref = doc(collection(db, "worker_events")), d = changeEv(w, type, job, site, from, note, reason);
  if (d.kind !== "change" || !isBasic(w.type) || (S.role === "hr" && canDecideSite(d.branch))) return [ref, d];
  const toType = d.to.type && !isBasic(d.to.type), toSite = !!d.to.site;
  if (!toType && !toSite || (WS.rem || []).some(r => r.site === w.site && r.code === String(w.code))) return [ref, d];
  d.roster_code = String(w.code);
  const u = auth.currentUser;
  return [ref, d, [doc(db, "sheet_removals", w.site + "__" + w.code), { site: w.site, code: String(w.code), name: w.name || "",
    reason: toType ? "تغيير نوع" : "نقل لموقع تاني",
    note: (toType ? `${typeLabel(w.type)} ← ${typeLabel(d.to.type)}` : `طلب نقل ← ${d.to.site}`) + " — مستني الـ HR",
    event_id: ref.id, by: u.uid, by_email: actorEmail(u), at: serverTimestamp() }]];
}
// طلبات الخروج والتغيير المفتوحة (مستني / فيه خطأ / بيتنفذ) — عشان مايتبعتش طلبين متعارضين لنفس العامل (force.js)
const evDesc = e => e.kind === "leave" ? "خروج" : "تغيير " + FORCE.evDesc(e);
const openEvsOf = w => FORCE.openEvents(FDB, w.site, recCode(w));
// كل الطلبات المفتوحة مرة واحدة (رفع الإكسيل) — {كود السجل: [طلبات]}
const openEvsAll = () => FORCE.openEventsAll(FDB, S.scoped ? W_SITES : null);
// رفض عامل جديد لسه بكود مؤقت: بيترفض طلب إضافته (الـ HR بس) — السيرفر بيشيله من الكشف ويبلّغ المشرف
async function rejectNew(nw, why) {
  if (!canDecideSite(nw.site)) throw new Error("الرفض للـ HR بس — من «اعتماد الحالات ← طلبات القوة».");
  const ev = await FORCE.pendingHireAt(FDB, nw.site, nw.nid || nw.id);
  const u = auth.currentUser;
  if (!ev) throw new Error("مالقيتش طلب إضافة مستني للعامل ده.");
  await updateDoc(ev.ref, { status: "rejected", decision_note: why.slice(0, 300), decided_by: u.uid, decided_email: actorEmail(u), decided_at: serverTimestamp() });
}

// ===== بيانات العمال (الأدمن وHR والمحاسب) =====
// الشرقية للدخان: للمكتب اللي على كل الفروع بس. المصدر هو السجل الموحد (مش شيت الرواتب): مسموح «مشي» وتغيير الوظيفة،
// والنوع والموقع لأ (الشرقية كلها أساسي، وموقعها «الشرقية للدخان» — والرولز مابتسمحش بنقل منها أو ليها)
const SHARQIA_SITE = "الشرقية للدخان";
const leaveOnly = site => site === SHARQIA_SITE || site === SWVL_SITE;
// الشرقية: مسموح «مشي» أو وظيفة جديدة بس (نفس النوع ونفس الموقع)
// سويفل (محمود 31-12): «مشي» بس، ومن الأدمن أو الـ HR
const sharqiaBad = (w, type, site) => type === "مشي" ? (w.site === SWVL_SITE && S.role === "accountant" ? "خروج كابتن سويفل من الـ HR بس." : "")
  : w.site === SWVL_SITE || site === SWVL_SITE ? "سويفل: تقدر تسجّل «مشي» بس — النوع والوظيفة والموقع مايتغيروش."
  : (leaveOnly(w.site) || leaveOnly(site)) && (type !== w.type || site !== w.site) ? "الشرقية للدخان: تقدر تغيّر الوظيفة أو تسجّل «مشي» بس — النوع والموقع مايتغيروش." : "";
let W_SITES = [...SUP_SITES, SHARQIA_SITE];
// قوايم العمال (تعديلات / جداد / اتشالوا من الكشف): اللي ليه فروع بيقرا فروعه بس (الـ Rules بتطلب كده)
const bySites = name => S.scoped ? query(collection(db, name), where("site", "in", W_SITES)) : collection(db, name);
const WS = { base: [], edit: null, pending: [] };
const arNorm = s => String(s ?? "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/\s+/g, " ").trim();
const typeLabel = t => ({ "اساسي": "أساسي" }[t] || t || "—");
async function initWorkers() {
  $("w-site").innerHTML = `<option value="">كل المواقع</option>` + W_SITES.map(s => `<option value="${esc(s)}">${esc(siteAr(s))}</option>`).join("");
  $("w-site2").innerHTML = W_SITES.map(s => `<option value="${esc(s)}">${esc(siteAr(s))}</option>`).join("");
  $("w-from").value = today();
  const snaps = await Promise.all(W_SITES.map(s => getDoc(doc(db, "rosters_base", s)).catch(() => null)));
  WS.base = [];
  snaps.forEach((sn, i) => { if (sn?.exists()) (sn.data().workers || []).forEach(w => WS.base.push({ ...w, site: W_SITES[i] })); });
  renderWorkers();
  Promise.all(W_SITES.map(wOrd)).then(() => { fillSecFilter(); renderWorkers(); });   // القسم من «ترتيب الكشف»
  onSnapshot(bySites("new_workers"), snap => {
    WS.newAll = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    renderNew();
    renderRem();
  }, () => {});
  onSnapshot(bySites("sheet_removals"), snap => {
    WS.rem = snap.docs.map(d => ({ id: d.id, ...d.data() })); renderRem();
  }, () => {});
}
// الفيش المتأخر زي الإيميل اليومي (daily_report.py — fiche_state): أي عامل جديد مش مرفوض، مارفعش الفيش ومالوش استثناء،
// والمهلة (5 أيام شغل من أول يوم حضور) خلصت أو بتخلص النهارده أو بكرة
function ficheLate(x) {
  if (x.status === "rejected" || x.fiche || x.fiche_exception) return null;
  const due = ficheDue(x.first_day); if (!due) return null;
  const t = new Date(), today = new Date(t.getFullYear(), t.getMonth(), t.getDate());
  const left = Math.round((due - today) / 86400000);
  return left <= 1 ? { due, left } : null;
}
$("w-new-fiche")?.addEventListener("change", () => renderNew());
function renderNew() {
  if (!WS.newAll) return;
  const fOnly = $("w-new-fiche")?.checked;
  let rows;
  if (fOnly) {
    rows = WS.newAll.filter(x => ficheLate(x)).sort((a, b) => ficheLate(a).due - ficheLate(b).due);
    const over = rows.filter(x => ficheLate(x).left < 0).length;
    $("w-new-fiche-n").textContent = `${over} فيش مهلته خلصت (اللي لسه من غير كود حضوره موقوف وكوده مايطلعش قبل الفيش)، و${rows.length - over} مهلته بتخلص النهارده أو بكرة.`;
  } else {
    // اللي اتكوّد قبل السجل الموحد (رقمه القومي بقى في السجل بكود T) مش بيظهر هنا
    const inRecord = new Set(WS.base.filter(w => /^T\d+$/.test(String(w.tcode || w.code))).map(w => String(w.nid)));
    rows = WS.newAll.filter(x => !["rejected", "cancelled"].includes(x.status) && !(x.status !== "coded" && inRecord.has(String(x.nid || x.id)))
      && !(x.status === "coded" && (x.decided_at?.seconds || 0) < Date.now() / 1000 - 30 * 86400))
      .sort((a, b) => (b.at?.seconds || 0) - (a.at?.seconds || 0));
  }
  $("w-new-fiche-n").classList.toggle("hidden", !fOnly);
  $("w-new").innerHTML = rows.length ? rows.map(x => `<tr><td>${esc(x.name)}</td><td style="direction:ltr;text-align:right">${esc(x.nid)}</td><td>${esc(x.site)}</td><td>${esc(x.job)}</td>
    <td>${x.role === "roster" ? "عامل في الكشف" : "بديل"}${x.no_card ? `<div class="c-s" style="font-size:12px;">من غير بطاقة</div>` : ""}</td><td style="direction:ltr;text-align:right">${esc(x.first_day || "")}</td><td>${ficheCell(x)}</td>
    <td>${x.status === "coded" ? `<b>${esc(x.code || "")}</b>` : esc(typeLabel(x.type))}<div class="c-s" style="font-size:12px;">${x.status === "coded" ? "اتكوّد" : "مستني الـ HR"}</div></td>
    <td class="row" style="gap:4px;">${x.status !== "coded" && canDecideSite(x.site) ? `<button class="btn danger small" data-nrej="${esc(x.id)}">رفض</button>` : ""}</td></tr>`).join("")
    : `<tr><td colspan="9" class="muted">${fOnly ? "مفيش فيش متأخر." : "مفيش."}</td></tr>`;
}
// ===== جدول الأكواد الإنجليزي (الأدمن بس) =====
const JC = { rows: [] };
async function loadJobCodes() {
  try { const d = await getDoc(doc(db, ...JC_DOC)); JC.rows = d.exists() ? d.data().rows || [] : []; } catch (e) { show($("jc-msg"), "err", "مش قادر أقرا الجدول: " + e.message); }
  renderJC();
}
function renderJC() {
  $("jc-list").innerHTML = JC.rows.length ? JC.rows.map((r, i) => `<tr><td><input data-jc="${i}" data-f="ar" value="${esc(r.ar)}" style="width:100%;"></td>
    <td><input data-jc="${i}" data-f="hc" value="${esc(r.hc)}" dir="ltr" style="width:100%;"></td><td><button class="btn sec small" data-jcdel="${i}">شيل</button></td></tr>`).join("")
    : `<tr><td colspan="3" class="muted">الجدول فاضي — ارفع تابة CODE من «قوة كاملة».</td></tr>`;
}
$("jc-list")?.addEventListener("input", e => { const i = e.target.dataset.jc; if (i != null) JC.rows[+i][e.target.dataset.f] = e.target.value; });
$("jc-list")?.addEventListener("click", e => { const i = e.target.dataset.jcdel; if (i != null) { JC.rows.splice(+i, 1); renderJC(); } });
$("jc-add")?.addEventListener("click", () => { JC.rows.push({ ar: "", hc: "" }); renderJC(); });
$("jc-file")?.addEventListener("change", async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const wb = XLSX.read(new Uint8Array(await f.arrayBuffer()), { type: "array" });
    const found = new Map();
    wb.SheetNames.forEach(n => {
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: "" });
      const hi = rows.slice(0, 6).findIndex(r => r.some(v => String(v).trim() === "الكود العربي") && r.some(v => /code\s*-?\s*hc/i.test(String(v))));
      if (hi < 0) return;
      const ia = rows[hi].findIndex(v => String(v).trim() === "الكود العربي"), ih = rows[hi].findIndex(v => /code\s*-?\s*hc/i.test(String(v)));
      rows.slice(hi + 1).forEach(r => { const ar = String(r[ia] || "").trim(), hc = String(r[ih] || "").trim(); if (ar && hc && !found.has(ar)) found.set(ar, hc); });
    });
    if (!found.size) return show($("jc-msg"), "err", "مالقيتش عمودين «الكود العربي» و«CODE - HC» في الملف.");
    let added = 0, changed = 0;
    found.forEach((hc, ar) => { const r = JC.rows.find(x => x.ar.trim() === ar); if (!r) { JC.rows.push({ ar, hc }); added++; } else if (r.hc !== hc) { r.hc = hc; changed++; } });
    renderJC();
    show($("jc-msg"), "info", `${added} سطر جديد و${changed} اتحدّث من الملف. راجع ودوس «حفظ الجدول».`);
  } catch (er) { show($("jc-msg"), "err", "مش قادر أقرا الملف: " + er.message); }
  e.target.value = "";
});
$("jc-save")?.addEventListener("click", async () => {
  const rows = JC.rows.map(r => ({ ar: String(r.ar || "").trim(), hc: String(r.hc || "").trim() })).filter(r => r.ar || r.hc);
  const bad = rows.filter(r => !r.ar || !r.hc || r.ar.split("/").length < 2);
  if (bad.length) return show($("jc-msg"), "err", `فيه ${bad.length} سطر ناقص (لازم الكود العربي فيه الموقع/الوظيفة، والكود الإنجليزي).`);
  try { await setDoc(doc(db, ...JC_DOC), { rows, updated_at: serverTimestamp() }); JC.rows = rows; renderJC(); show($("jc-msg"), "ok", `اتحفظ ${rows.length} كود.`); }
  catch (er) { show($("jc-msg"), "err", "ماتحفظش: " + (er.code === "permission-denied" ? "مش مسموح للحساب ده — لو اتكررت كلّم الإدارة." : er.message)); }
});

// ===== البلاك ليست =====
// ===== رفع الكارنيهات الطبية (الأدمن + HR كل الفروع) =====
// الكارنيه = medical_cards/{كود العامل} بنفس شكل الرفع القديم (+ الرقم القومي). كل رفعة بتتسجل في card_uploads،
// والسيرفر (auto_notify.py) بيبعت منها إشعار لمشرف كل عامل ويعلّم عليها notified.
const MC_POLICY = "5122500013", MC_MAX = 760000;   // حد الـ base64 (المستند لازم أقل من 1MB)
const MC = { map: null, files: [], rows: [] };
const mcNorm = s => String(s ?? "").replace(/\s+/g, " ").trim();
function initCards() {
  const can = S.role === "admin" || (S.role === "hr" && !S.scoped);
  $("mc-card").classList.toggle("hidden", !can);
  if (!can || $("mc-card").dataset.on) return;
  $("mc-card").dataset.on = "1";
  $("mc-map").addEventListener("change", mcReadMap);
  $("mc-pdf").addEventListener("change", e => { MC.files = [...e.target.files]; mcPreview(); });
  $("mc-over").addEventListener("change", mcDraw);
  $("mc-cancel").addEventListener("click", mcReset);
  $("mc-go").addEventListener("click", mcUpload);
}
function mcReset() {
  Object.assign(MC, { map: null, files: [], rows: [] }); $("mc-map").value = ""; $("mc-pdf").value = "";
  $("mc-prev").classList.add("hidden"); hide($("mc-msg"));
}
// ملف الربط: أول صف فيه عمود كود + عمود رقم الشهادة (mapping.xlsx أو addition request)
async function mcReadMap(e) {
  const f = e.target.files[0]; MC.map = null; if (!f) return;
  try {
    const wb = XLSX.read(new Uint8Array(await f.arrayBuffer()), { type: "array" });
    const map = new Map();
    wb.SheetNames.forEach(n => {
      const rows = XLSX.utils.sheet_to_json(plainCells(wb.Sheets[n]), { header: 1, defval: "", raw: false });   // الرقم القومي ورقم الشهادة كاملين
      const hi = rows.slice(0, 8).findIndex(r => r.some(v => /كود/.test(v)) && r.some(v => /الشهادة|الرقم الوظيفي|cert/i.test(v)));
      if (hi < 0) return;
      const H = rows[hi].map(mcNorm), at = re => H.findIndex(h => re.test(h));
      // في شيت الإضافة الرقم القومي عنوانه في الصف اللي فوق
      const up = (rows[hi - 1] || []).map(mcNorm);
      const iCert = at(/الشهادة|الرقم الوظيفي|cert/i), iCode = at(/كود/), iName = at(/الاسم/);
      let iNid = at(/national id|الرقم القوم|البطاقة/i); if (iNid < 0) iNid = up.findIndex(h => /national id|الرقم القوم/i.test(h));
      rows.slice(hi + 1).forEach(r => {
        const cert = enDigits(mcNorm(r[iCert])).replace(/\.0$/, ""), code = enDigits(mcNorm(r[iCode])).toUpperCase().replace(/\.0$/, "");
        if (!/^\d+$/.test(cert) || !/^(T\d+|\d+)$/.test(code)) return;
        const nid = iNid >= 0 ? enDigits(mcNorm(r[iNid])).replace(/\D/g, "") : "";
        map.set(cert, { code, name: iName >= 0 ? mcNorm(r[iName]) : "", nid: nid.length === 14 ? nid : "" });
      });
    });
    if (!map.size) return show($("mc-msg"), "err", "مش لاقي في الملف ده أعمدة الكود ورقم الشهادة.");
    MC.map = map; mcPreview();
  } catch (err) { show($("mc-msg"), "err", "مش قادر أقرا الملف: " + err.message); }
}
async function mcPreview() {
  if (!MC.map) return show($("mc-msg"), "info", MC.files.length ? "اختار ملف الربط كمان." : "اختار ملف الربط والكارنيهات.");
  if (!MC.files.length) return show($("mc-msg"), "info", `ملف الربط فيه ${MC.map.size} عامل. اختار الكارنيهات (PDF).`);
  // فتح كارنيهات العمال محتاج باسورد مكتوب من أقل من 12 ساعة — مرة واحدة قبل ما نسأل عن كل الملفات
  if (!await ensureFresh("cards")) return show($("mc-msg"), "info", "لازم تأكد الباسورد الأول عشان أشوف مين ليه كارنيه قبل كده.");
  show($("mc-msg"), "info", "بشوف مين ليه كارنيه قبل كده...");
  const seen = new Set();
  MC.rows = await Promise.all(MC.files.map(async f => {
    const m = f.name.match(/_(\d+)_\d+\.pdf$/i) || f.name.match(/(\d+)/);
    const cert = m ? m[1] : "", w = MC.map.get(cert);
    const r = { f, cert, code: w?.code || "", name: w?.name || "", nid: w?.nid || "", st: "ok" };
    if (!w) r.st = "nomap";
    else if (seen.has(w.code)) r.st = "dup";
    else {
      seen.add(w.code);
      try { const d = await getDoc(doc(db, "medical_cards", w.code)); if (d.exists()) { r.st = "old"; r.oldCert = d.data().certificate || ""; } }
      catch (e) { r.st = "err"; r.err = e.code === "permission-denied" ? "مش مسموح لحسابك" : e.message; }
    }
    return r;
  }));
  MC.rows.sort((a, b) => ["nomap", "dup", "err", "old", "ok"].indexOf(a.st) - ["nomap", "dup", "err", "old", "ok"].indexOf(b.st));
  mcDraw();
}
function mcDraw() {
  const over = $("mc-over").checked;
  const txt = r => r.st === "nomap" ? `<span class="mc-err">رقم الشهادة مش في ملف الربط</span>`
    : r.st === "dup" ? `<span class="mc-err">نفس العامل في ملف تاني</span>`
    : r.st === "err" ? `<span class="mc-err">${esc(r.err)}</span>`
    : r.st === "old" ? `<span class="mc-warn">عنده كارنيه قبل كده${r.oldCert ? ` (شهادة ${esc(r.oldCert)})` : ""} — ${over ? "هيتستبدل" : "هيتساب"}</span>`
    : `<span class="mc-ok">جديد</span>`;
  $("mc-list").innerHTML = MC.rows.map(r => `<tr><td dir="ltr" style="text-align:right">${esc(r.f.name)}</td><td>${esc(r.cert)}</td><td>${esc(r.code)}</td><td>${esc(r.name)}</td><td>${txt(r)}</td></tr>`).join("");
  const go = MC.rows.filter(r => r.st === "ok" || (r.st === "old" && over)).length;
  const bad = MC.rows.filter(r => ["nomap", "dup", "err"].includes(r.st)).length;
  show($("mc-msg"), bad ? "warn" : "info", `${MC.rows.length} ملف: هيترفع ${go}` + (bad ? ` — ${bad} مش هيترفعوا (الأحمر)` : ""));
  $("mc-go").disabled = !go; $("mc-prev").classList.remove("hidden");
}
async function mcUpload() {
  const over = $("mc-over").checked, list = MC.rows.filter(r => r.st === "ok" || (r.st === "old" && over));
  if (!list.length) return;
  $("mc-go").disabled = true;
  const u = auth.currentUser, done = [], fail = [];
  for (const r of list) {
    show($("mc-msg"), "info", `بيترفع ${done.length + fail.length + 1} من ${list.length}...`);
    try {
      const buf = new Uint8Array(await r.f.arrayBuffer());
      let bin = ""; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
      if (!bin.startsWith("%PDF")) throw new Error("الملف مش PDF");
      const data = btoa(bin); if (data.length > MC_MAX) throw new Error(`الملف كبير (${Math.round(buf.length / 1024)} KB)`);
      await setDoc(doc(db, "medical_cards", r.code), { certificate: r.cert, contentType: "application/pdf", data, employeeCode: r.code,
        fileName: r.code + ".pdf", name: r.name, nationalId: r.nid, policy: MC_POLICY, sizeKB: Math.round(buf.length / 1024),
        sourceFile: r.f.name, uploaded_by: u.uid, updatedAt: serverTimestamp() });
      done.push({ code: r.code, name: r.name });
    } catch (e) { fail.push(`${r.f.name}: ${e.code === "permission-denied" ? "مش مسموح لحسابك" : e.message}`); if (e.code === "permission-denied") break; }
  }
  // سجل الرفعة — السيرفر بيبعت منه إشعارات المشرفين
  if (done.length) {
    try { await addDoc(collection(db, "card_uploads"), { items: done, by_uid: u.uid, by_label: S.role === "admin" ? "ادمن" : "HR", at: serverTimestamp(), notified: false }); }
    catch (e) { fail.push("الكارنيهات اترفعت بس إشعار المشرفين ماتسجلش: " + (e.code === "permission-denied" ? "مش مسموح للحساب ده — لو اتكررت كلّم الإدارة." : e.message)); }
  }
  show($("mc-msg"), fail.length ? "warn" : "ok", `اترفع ${done.length} من ${list.length}.` + (done.length ? " إشعارات المشرفين هتتبعت من السيرفر خلال دقايق." : "") + (fail.length ? "\n" + fail.join("\n") : ""));
  $("mc-prev").classList.add("hidden"); $("mc-pdf").value = ""; MC.files = []; $("mc-go").disabled = false;
}
function initBlacklist() {
  // الإضافة والشيل للأدمن وHR اللي ليه كل الفروع بس (زي الـ Rules)، والباقي بيشوف القايمة بس
  const canBL = S.role === "admin" || (S.role === "hr" && !S.scoped);
  $("bl-form").classList.toggle("hidden", !canBL);
  // القايمة كلها لحسابات كل الفروع والمشاهد بس (الـ Rules 1-12-2026) — الـ HR والمحاسب بفروع مابيقروهاش
  if (S.scoped) {
    $("bl-list").innerHTML = `<tr><td colspan="5" class="muted">القايمة السودا الكاملة لحسابات كل الفروع بس. اللي عليه بلاك ليست بيترفض لوحده لما يتطلب تعيينه.</td></tr>`;
    return;
  }
  onSnapshot(collection(db, "blacklist_info"), snap => {
    const rows = snap.docs.map(d => d.data()).sort((a, b) => (b.at?.seconds || 0) - (a.at?.seconds || 0));
    $("bl-list").innerHTML = rows.length ? rows.map(x => `<tr><td>${esc(x.name)}</td><td style="direction:ltr;text-align:right">${esc(x.nid)}</td><td>${esc(x.reason)}${x.note ? `<div class="muted">${esc(x.note)}</div>` : ""}</td><td class="muted">${esc(x.by_email || "")}</td><td>${canBL ? `<button class="btn danger small" data-blrm="${esc(x.nid)}">شيل</button>` : ""}</td></tr>`).join("")
      : `<tr><td colspan="5" class="muted">مفيش.</td></tr>`;
  }, () => {});
  // اللي اتشالوا من القايمة (24-12): مين شالهم وإمتى وليه — الأحدث فوق
  onSnapshot(collection(db, "blacklist_log"), snap => {
    const rows = snap.docs.flatMap(d => { const x = d.data(); return [x, ...(x.old || []).map(o => ({ ...o, nid: x.nid }))]; }).sort((a, b) => (b.at?.seconds || 0) - (a.at?.seconds || 0));
    $("bl-gone").classList.toggle("hidden", !rows.length);
    $("bl-gone").querySelector("summary").textContent = `اللي اتشالوا من القايمة (${rows.length})`;
    $("bl-gone").querySelector("tbody").innerHTML = rows.map(x => `<tr><td>${esc(x.name)}</td><td style="direction:ltr;text-align:right">${esc(x.nid)}</td><td>${esc(x.reason)}${x.note ? `<div class="muted">${esc(x.note)}</div>` : ""}</td><td>${esc(x.why)}</td><td class="muted">${esc(x.by_email)}${x.at?.toDate ? `<div>${dTxt(x.at.toDate(), { time: true })}</div>` : ""}</td></tr>`).join("");
  }, () => {});
  $("bl-add").onclick = async () => {
    const nid = enDigits($("bl-nid").value).replace(/\D/g, ""), name = $("bl-name").value.trim(), u = auth.currentUser;
    if (nid.length !== 14) return show($("bl-msg"), "err", "الرقم القومي لازم 14 رقم.");
    // موجود أصلاً: مانكتبش فوق السبب ومين ضافه
    try { if ((await getDoc(doc(db, "blacklist", nid))).exists()) return show($("bl-msg"), "err", "الرقم ده في البلاك ليست أصلاً."); } catch (e) {}
    if (!await ask(`إضافة ${name || nid} للبلاك ليست؟`, { ok: "ضيفه", danger: true })) return;
    try {
      // الاتنين مع بعض: يا يتحفظوا الاتنين يا ولا واحد (عشان ميبقاش فيه عامل ممنوع ومش ظاهر في القايمة)
      const b = writeBatch(db);
      b.set(doc(db, "blacklist", nid), { on: true });
      b.set(doc(db, "blacklist_info", nid), { nid, name, reason: $("bl-reason").value, note: $("bl-note").value.trim(), by: u.uid, by_email: actorEmail(u), at: serverTimestamp() });
      await b.commit();
      ["bl-nid", "bl-name", "bl-note"].forEach(i => $(i).value = ""); show($("bl-msg"), "ok", "اتضاف. لو شغال دلوقتي، طلب خروج هيظهر للـ HR في «طلبات القوة» خلال دقيقتين.");
    } catch (e) { show($("bl-msg"), "err", "ماتضافش: " + (e.code === "permission-denied" ? "مش مسموح للحساب ده — لو اتكررت كلّم الإدارة." : e.message)); }
  };
  $("bl-list").onclick = async e => {
    const nid = e.target.dataset.blrm; if (!nid) return;
    const u = auth.currentUser;
    try {
      const [info, log] = await Promise.all([getDoc(doc(db, "blacklist_info", nid)), getDoc(doc(db, "blacklist_log", nid))]);
      if (!info.exists()) return show($("bl-msg"), "info", "اتشال من القايمة قبل كده.");
      const x = info.data(), why = (await askText(`هتشيل ${x.name || nid} من البلاك ليست (${x.reason}). اتشال ليه؟`, { ok: "شيله", danger: true, required: true }) || "").trim();
      if (!why) return;
      if (why.length < 3) return show($("bl-msg"), "err", "ماتشالش: اكتب السبب.");
      // الشيل وسطر السجل مع بعض: القواعد بترفض الشيل من غيره
      let old = [];
      if (log.exists()) { const { old: before = [], nid: _n, ...last } = log.data(); old = [...before, last]; }
      const b = writeBatch(db);
      b.set(doc(db, "blacklist_log", nid), { nid, name: x.name ?? "", reason: x.reason ?? "", note: x.note ?? "", added_email: x.by_email ?? "", added_at: x.at ?? null,
        why: why.slice(0, 300), by: u.uid, by_email: actorEmail(u), at: serverTimestamp(), old });
      b.delete(doc(db, "blacklist", nid)); b.delete(doc(db, "blacklist_info", nid));
      await b.commit(); show($("bl-msg"), "ok", `${x.name || nid} اتشال من البلاك ليست.`);
    } catch (er) { show($("bl-msg"), "err", "ماتشالش: " + (er.code === "permission-denied" ? "مش مسموح للحساب ده — لو اتكررت كلّم الإدارة." : er.message)); }
  };
}
function renderRem() {
    const rows = WS.rem || [];
    $("w-rem").innerHTML = rows.length ? rows.map(x => `<tr><td>${esc(x.name)}</td><td>${esc(x.code)}</td><td>${esc(x.site)}</td><td>${esc(x.reason)}${x.note ? `<div class="muted">${esc(x.note)}</div>` : ""}</td>
      <td class="muted">${esc(x.by_email || "")}</td><td>${chgRemoval(x) ? `<span class="muted">مستني الـ HR (${x.reason === "تغيير نوع" ? "تغيير نوع" : "نقل"})</span>`
        : newOf(x)?.status === "rejected" ? `<span class="c-k">اترفض واتشال</span>`
        : `<button class="btn sec small" data-left="${esc(x.code)}" data-rsite="${esc(x.site)}" data-rname="${esc(x.name)}">${!WS.base.some(w => w.code === x.code) && newOf(x) ? "ارفضه (اتضاف بالغلط)" : "سجّل إنه مشي"}</button>`}</td></tr>`).join("")
      : `<tr><td colspan="6" class="muted">مفيش.</td></tr>`;
}
// شيل مربوط بطلب تغيير (مش خروج): تغيير نوع، أو نقل لموقع تاني
const chgRemoval = r => r.reason === "تغيير نوع" || String(r.note || "").startsWith("طلب نقل");
function ficheDue(first) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(first || "")) return null;
  const d = new Date(first + "T00:00:00"); let n = 5;
  while (n > 0) { d.setDate(d.getDate() + 1); if (d.getDay() !== 5) n--; }
  return d;
}
function ficheCell(x) {
  if (x.fiche) return `<span class="c-k">اترفع</span>`;
  const due = ficheDue(x.first_day), late = due && ymdOf(new Date()) > ymdOf(due);   // يوم المهلة نفسه لسه مسموح (زي صفحة الحضور)
  const can = (auth.currentUser?.email || "").toLowerCase() === FICHE_EXCEPTION_EMAIL;
  let h = due ? `<span class="${late ? "c-s" : "muted"}">${late ? "المهلة خلصت" : "لحد"} ${dTxt(due)}</span>` : "";
  if (x.fiche_exception) h += ` <span class="amd">استثناء</span>`;
  if (can) h += ` <button class="btn sec small" data-fex="${esc(x.id)}" data-on="${x.fiche_exception ? 0 : 1}">${x.fiche_exception ? "إلغاء الاستثناء" : "استثناء"}</button>`;
  return h;
}
// تصدير العمال الجداد اللي اتضافوا من المواقع (نفس اللي في الجدول: من غير المرفوضين)
$("w-new-xl")?.addEventListener("click", () => {
  const rows = (WS.newAll || []).filter(x => x.status !== "rejected").sort((a, b) => (b.at?.seconds || 0) - (a.at?.seconds || 0));
  if (!rows.length) return ($("w-new-xl-msg").textContent = "مفيش عمال جداد.");
  const d2 = t => t?.toDate ? ymdOf(t.toDate()) : "";
  const fiche = x => {
    if (x.fiche) return "اترفع";
    const due = ficheDue(x.first_day);
    return (due ? (ymdOf(new Date()) > ymdOf(due) ? "المهلة خلصت " : "لحد ") + ymdOf(due) : "") + (x.fiche_exception ? " (استثناء)" : "");
  };
  const aoa = [["الاسم", "الرقم القومى", "الموقع", "الوظيفة", "النوع", "اتضاف كـ", "البطاقة", "أول يوم", "اتضاف يوم", "الفيش"],
    ...rows.map(x => [x.name || "", String(x.nid || ""), x.site || "", x.job || "", x.type ? typeLabel(x.type) : (x.role === "roster" ? "جديد (مستني)" : "بديل جديد"),
      x.role === "roster" ? "عامل في الكشف" : "بديل", x.no_card ? "من غير بطاقة" : "بالبطاقة", x.first_day || "", d2(x.at), fiche(x)])];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws["!cols"] = [28, 16, 16, 18, 14, 14, 13, 12, 12, 22].map(w => ({ wch: w }));
  ws["!views"] = [{ RTL: true }];
  const wb = XLSX.utils.book_new(); wb.Workbook = { Views: [{ RTL: true }] };
  XLSX.utils.book_append_sheet(wb, ws, "عمال جداد");
  XLSX.writeFile(wb, `عمال جداد ${ymdOf(new Date())}.xlsx`);
  $("w-new-xl-msg").textContent = `${rows.length} عامل.`;
});
const ymdOf = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
$("w-new")?.addEventListener("click", async e => {
  if (e.target.dataset.fex) {
    const on = e.target.dataset.on === "1";
    if (on && !await ask("تسمح للعامل ده ياخد كود ويتسجل حضوره من غير فيش؟")) return;
    try { await updateDoc(doc(db, "new_workers", e.target.dataset.fex), { fiche_exception: on, fiche_exception_at: serverTimestamp() }); }
    catch (err) { tell("ماتحفظش: " + err.message); }
    return;
  }
  const id = e.target.dataset.nrej; if (!id) return;
  try {
    // السبب إجباري — السيرفر بيبعته للمشرف في إشعار الرفض
    const why = (await askText("ترفض العامل ده؟ هيتشال من الكشف وقايمة البدلاء.\nاكتب السبب (بيوصل للمشرف):", { ok: "ارفضه", danger: true, required: true }) || "").trim();
    if (!why) return;
    await rejectNew(WS.newAll.find(x => x.id === id), why);
    tell("اترفض — هيتشال من الكشف خلال ثواني، والمشرف هيوصله السبب.");
  } catch (err) { tell("ماتحفظش: " + err.message); }
});
// عامل اتضاف من المشرف (new_workers) ومش في الرواتب: نلاقيه بالكود/الرقم القومي أو بالاسم والموقع
function newOf(r) {
  const all = WS.newAll || [], c = String(r.code || "");
  return all.find(n => n.id === c || n.nid === c || (n.nid && c.endsWith(n.nid)))
    || all.find(n => n.site === r.site && arNorm(n.name) === arNorm(r.name));
}
$("w-rem")?.addEventListener("click", async e => {
  const code = e.target.dataset.left; if (!code) return;
  const w = WS.base.find(x => x.code === code);
  if (!w) {
    const nw = newOf({ code, site: e.target.dataset.rsite, name: e.target.dataset.rname });
    if (!nw) return tell("العامل ده مش في بيانات الرواتب ولا في العمال الجداد.");
    const why = (await askText(`${nw.name} عامل جديد لسه مستني الـ HR.\nترفضه؟ هيتشال من الكشف وقايمة البدلاء. اكتب السبب:`, { ok: "ارفضه", danger: true, required: true }) || "").trim();
    if (!why) return;
    try { await rejectNew(nw, why); tell("اترفض."); } catch (err) { tell("ماتسجلش: " + err.message); }
    return;
  }
  try {
    const open = await openEvsOf(w);
    if (open.some(e => e.kind === "leave")) return tell(`${w.name} عليه طلب خروج لسه مستني الـ HR — في «اعتماد الحالات ← طلبات القوة».`);
    const ch = open.find(e => e.kind === "change");
    if (!await ask((ch ? `${w.name} عليه طلب ${evDesc(ch)} لسه مستني الـ HR — لو مشي فعلاً، الـ HR يرفض طلب التغيير.\n\n` : "")
      + `تسجل ${w.name} إنه مشي؟ (طلب خروج — السبب: اتشال من الكشف)`, { ok: "مشي", danger: true })) return;
    const n = await sendOne([doc(collection(db, "worker_events")), changeEv(w, "مشي", w.job, w.site, today(), "اتشال من الكشف", "أخرى")]);
    tell(n ? "اتسجل — السجل هيتحدّث خلال ثواني." : "طلب الخروج راح للـ HR يعتمده.");
  } catch (err) { tell("ماتسجلش: " + err.message); }
});
// العامل زى ما هو في السجل (roster_overrides اتشال — الخطوة ٣، 3-12)
function current(w) { return w; }
// القسم بيتقرا من «ترتيب الكشف» (sheet_order) — للمواقع المتقسمة بس. «ناقص» = وظيفته متقسمة في موقعه ولسه مالوش قسم
const NO_SEC = "__none__";
const wSecCell = w => { const o = W_ORD[w.site]; return { sec: wSecOf(o, w), need: secsForJob(o, w.job).length > 0 }; };
function fillSecFilter() {
  const el = $("w-secf"); if (!el) return;
  const site = $("w-site").value, keep = el.value, secs = [];
  (site ? [site] : W_SITES).forEach(s => secsAll(W_ORD[s]).forEach(x => { if (!secs.includes(x)) secs.push(x); }));
  el.innerHTML = `<option value="">كل الأقسام</option><option value="${NO_SEC}">من غير قسم</option>` + secs.map(x => `<option>${esc(x)}</option>`).join("");
  el.value = [...el.options].some(o => o.value === keep) ? keep : "";
  el.classList.toggle("hidden", !secs.length);
}
const secsAll = o => { const out = (o?.secOrder || []).filter(Boolean).slice(); Object.keys(o?.secNeed || {}).forEach(k => { const x = splitJob(k).sec; if (x && !out.includes(x)) out.push(x); }); return out; };
function workersList() {
  const q = arNorm($("w-q").value), site = $("w-site").value, sf = $("w-secf")?.value || "";
  let list = WS.base.map(current);
  if (site) list = list.filter(w => w.site === site);
  if (q) list = list.filter(w => arNorm(w.name).includes(q) || String(w.code).toLowerCase().includes(q.toLowerCase()) || String(w.nid).includes(q));
  if (sf) list = list.filter(w => { const c = wSecCell(w); return sf === NO_SEC ? (c.need && !c.sec) : c.sec === sf; });
  return list;
}
function renderWorkers() {
  const list = workersList();
  $("w-count").textContent = `${fmt(list.length)} عامل` + (list.length > 100 ? " — بيظهر أول 100، ضيّق البحث" : "");
  $("w-list").innerHTML = list.slice(0, 100).map(w => { const c = wSecCell(w); return `<tr><td>${esc(w.name)}</td><td>${esc(w.code)}</td><td>${esc(siteAr(w.site))}</td>
    <td>${esc(typeLabel(w.type))}${w.edited ? ` <span class="amd">معدّل</span>` : ""}</td><td>${esc(w.job)}</td>
    <td>${c.sec ? esc(c.sec) : c.need ? `<span class="amd" style="color:#a32d2d;margin:0;">من غير قسم</span>` : ""}</td>
    <td><button class="btn sec small" data-w="${esc(w.code)}">تعديل</button></td></tr>`; }).join("") || `<tr><td colspan="7" class="muted">مفيش نتايج.</td></tr>`;
}
// تصدير القايمة اللي ظاهرة (بالبحث والموقع والقسم المختارين) — كل العمال مش أول 100 بس
$("w-export")?.addEventListener("click", () => {
  const site = $("w-site").value;
  const list = workersList().sort((a, b) => a.site.localeCompare(b.site, "ar") || String(a.job).localeCompare(String(b.job), "ar") || String(a.name).localeCompare(String(b.name), "ar"));
  if (!list.length) return tell("مفيش عمال في القايمة دي.");
  const head = ["الاسم", "الكود", "الرقم القومي", "الموقع", "الوظيفة", "القسم", "النوع", "معدّل يدوي"];
  // كل الخانات نص — عشان الرقم القومي مايتحولش لرقم علمي في الإكسيل
  const aoa = [head, ...list.map(w => [String(w.name || ""), String(w.code || ""), String(w.nid || ""), String(w.site || ""), String(w.job || ""), wSecCell(w).sec, typeLabel(w.type), w.edited ? "أيوه" : ""])];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws["!cols"] = [{ wch: 34 }, { wch: 10 }, { wch: 16 }, { wch: 16 }, { wch: 18 }, { wch: 10 }, { wch: 10 }];
  const wb = XLSX.utils.book_new();
  wb.Workbook = { Views: [{ RTL: true }] };
  XLSX.utils.book_append_sheet(wb, ws, "العمال");
  XLSX.writeFile(wb, `بيانات العمال ${site || "كل المواقع"} ${today()}.xlsx`);
});
$("w-q")?.addEventListener("input", renderWorkers);
$("w-site")?.addEventListener("change", () => { fillSecFilter(); renderWorkers(); });
$("w-secf")?.addEventListener("change", () => { document.querySelector('[data-fold="w-list"]').open = true; renderWorkers(); });
$("w-list")?.addEventListener("click", e => {
  const code = e.target.dataset.w; if (!code) return;
  const w = current(WS.base.find(x => x.code === code));
  WS.edit = WS.base.find(x => x.code === code);
  $("w-title").textContent = `${w.name} — ${w.code}`;
  $("w-site2").value = w.site; wFormSite(w.type, w.job || "");
  $("w-note").value = "";
  $("w-from").value = today();
  $("w-reason-wrap").classList.toggle("hidden", $("w-type").value !== "مشي");
  hide($("w-msg")); $("w-form").classList.remove("hidden"); $("w-form").scrollIntoView({ behavior: "smooth", block: "center" });
});
// النوع والوظيفة حسب الموقع: النوع المقفول بيتشال (shared.js — typeSelect)، والوظيفة اختيار من القايمة الثابتة بس
function wFormSite(type, job) {
  const site = $("w-site2").value;
  typeSelect($("w-type"), site);
  $("w-type").value = [...$("w-type").options].some(o => o.value === type) ? type : "";
  $("w-job").innerHTML = jobOptions(site, job);
  $("w-reason-wrap").classList.toggle("hidden", $("w-type").value !== "مشي");
  wFillSec();
}
// القسم (المواقع المتقسمة): اختيار من أقسام الوظيفة في «ترتيب الكشف» (sheet_order/{الموقع}.sections بكود العامل).
// تغيير القسم بيمشي على طول (الكشف المطبوع بس، مش محتاج HR). غير الأدمن: من يوم 1 ليوم 5 في الشهر، أو لو العامل لسه مالوش قسم
const W_ORD = {};
const wOrd = async site => { if (!(site in W_ORD)) { try { const d = await getDoc(doc(db, "sheet_order", site)); W_ORD[site] = d.exists() ? d.data() : null; } catch (e) { W_ORD[site] = null; } } return W_ORD[site]; };
const wSecOf = (o, w) => w ? (o?.sections?.[keyOf(w)] || (w.nid ? o?.sections?.["N" + w.nid] : "") || "") : "";
async function wFillSec() {
  const site = $("w-site2").value, o = await wOrd(site), w = WS.edit;
  const secs = $("w-type").value === "مشي" ? [] : secsForJob(o, $("w-job").value), cur = wSecOf(o, w);
  const keep = $("w-sec").value;
  $("w-sec").innerHTML = secOptions(secs, secs.includes(keep) ? keep : cur);
  $("w-sec").disabled = !!cur && S.role !== "admin" && new Date().getDate() > 5;
  $("w-sec").title = $("w-sec").disabled ? "القسم بيتغير من يوم 1 ليوم 5 في الشهر بس — بعد كده الأدمن بس" : "";
  $("w-sec-wrap").classList.toggle("hidden", !secs.length);
}
$("w-site2")?.addEventListener("change", () => wFormSite($("w-type").value, $("w-job").value));
$("w-job")?.addEventListener("change", wFillSec);
$("w-cancel")?.addEventListener("click", () => $("w-form").classList.add("hidden"));
$("w-type")?.addEventListener("change", () => { $("w-reason-wrap").classList.toggle("hidden", $("w-type").value !== "مشي"); wFillSec(); });
$("w-save")?.addEventListener("click", async () => {
  const w = WS.edit; if (!w) return;
  const type = $("w-type").value, job = $("w-job").value.trim(), site = $("w-site2").value;
  if (!type) return show($("w-msg"), "err", "اختار النوع.");
  if (type !== "مشي" && !typeOk(site, type)) return show($("w-msg"), "err", typeErr(site));
  if (type !== "مشي" && !jobOk(site, job)) return show($("w-msg"), "err", "اختار الوظيفة من القايمة.");
  const o = await wOrd(site), secs = type === "مشي" ? [] : secsForJob(o, job), sec = $("w-sec").value, secNow = wSecOf(o, w);
  if (secs.length && !secs.includes(sec)) return show($("w-msg"), "err", "اختار القسم.");
  const secNew = secs.length && sec !== secNow ? sec : "";
  const badBr = sharqiaBad(w, type, site); if (badBr) return show($("w-msg"), "err", badBr);
  if (type === w.type && job === w.job && site === w.site && !secNew) return show($("w-msg"), "info", "مفيش تغيير.");
  if (!$("w-from").value) return show($("w-msg"), "err", "اختار التاريخ.");
  $("w-save").disabled = true;
  try {
    const force = !(type === w.type && job === w.job && site === w.site);
    // طلب مفتوح لنفس العامل: خروج مستني ← مفيش تغيير ولا خروج تاني، وتغيير مستني ← مفيش تغيير تاني، والخروج بتنبيه
    const open = force ? await openEvsOf(w) : [];
    const lv = open.find(e => e.kind === "leave"), ch = open.find(e => e.kind === "change");
    if (lv || (ch && type !== "مشي")) { $("w-save").disabled = false;
      return show($("w-msg"), "err", `${w.name} عليه طلب ${evDesc(lv || ch)} لسه مستني الـ HR — استنى قراره، أو عدّله أو ارفضه من «اعتماد الحالات ← طلبات القوة».`); }
    if (ch && !await ask(`${w.name} عليه طلب ${evDesc(ch)} لسه مستني الـ HR.\nلو مشي فعلاً كمّل، والـ HR يرفض طلب التغيير.`, { ok: "ابعت الخروج", danger: true })) { $("w-save").disabled = false; return; }
    const item = force ? forceItem(w, type, job, site, $("w-from").value, $("w-note").value.trim(), $("w-reason").value) : null;
    const n = force ? await sendOne(item) : 0;
    let secMsg = "";
    if (secNew) {   // القسم: على طول في «ترتيب الكشف» (مش طلب قوة)
      const u = auth.currentUser;
      try {
        await updateDoc(doc(db, "sheet_order", site), { ["sections." + keyOf(w)]: secNew, updated_by: u.uid, updated_email: actorEmail(u), updated_at: serverTimestamp() });
        delete W_ORD[site]; secMsg = ` القسم بقى «${secNew}».`;
        wOrd(site).then(() => { fillSecFilter(); renderWorkers(); });
      } catch (er) { secMsg = ` بس القسم ماتحفظش (${er.code === "permission-denied" ? "مش مسموح للحساب ده" : er.message}) — حدده من «ترتيب الكشف».`; }
    }
    show($("w-msg"), secMsg.includes("ماتحفظش") ? "warn" : "ok", (!force ? "تم." : n ? "تم الاعتماد — السجل والكشف هيتحدّثوا خلال ثواني."
      : "اتبعت للـ HR يعتمده (في «اعتماد الحالات ← طلبات القوة»)." + (item?.[2] ? " واسمه اتشال من الكشف المطبوع لحد قرار الـ HR — لو اترفض هيرجع." : "")) + secMsg);
    setTimeout(() => $("w-form").classList.add("hidden"), 1500);
  } catch (err) { show($("w-msg"), "err", "ماتحفظش: " + (err.code === "permission-denied" ? "مش مسموح للحساب ده." : err.message)); }
  $("w-save").disabled = false;
});
// ===== إضافة عامل جديد — سويفل / الشرقية (الأدمن و HR كل الفروع) =====
// سويفل مالهاش مشرف يضيف من الكشف: الطلب من هنا، والسيرفر (record_events.py) بيطلّع الكود والشركة من الموقع (سويفل).
// الشرقية (عمال-الشرقية-الجداد — قرارات محمود 10-12): كود الشرقية + الاسم + الرقم القومي + التليفون + أول يوم + الوظيفة
// (من قايمة الشرقية) + المكان. لو الكود عليه طلب مستني جاي من رفع الحضور ← الطلب نفسه بيتملي، وإلا طلب جديد (س1، س10).
// طلب الـ HR بيتعتمد على طول (س3)، وطلب الأدمن بيستنى الـ HR (س2 — والـ Rules بترفض إن الأدمن يعتمد طلب هو باعته).
// السطر الغلط مايتبعتش وسببه جنبه (س4)، والكود المتاخد على عامل تاني بيترفض (س11 — والسيرفر بيتأكد تاني).
const SWVL_SITE = "كابتن سائق سويفل";
const SH = FORCE.SHARQIA_BRANCH;
if ($("sw-day")) $("sw-day").value = today();
const swCo = () => $("sw-co")?.value === "sharqia" ? "sharqia" : "swvl";
const swHR = () => S.role === "hr";
function swMode() {
  const sh = swCo() === "sharqia", hr = swHR();
  document.querySelectorAll("#nw-card .sh-only").forEach(el => el.classList.toggle("hidden", !sh));
  $("sw-help").textContent = (sh
    ? "لعامل الشرقية الجديد (الشرقية 2): كود الشرقية والوظيفة والمكان إجباري. لو الكود عليه طلب من رفع الحضور، الطلب ده نفسه بيتملي من هنا."
    : "لسواق سويفل الجديد بس: الموقع والوظيفة «كابتن سائق سويفل» والنوع أساسي.")
    + (hr ? " من حسابك الطلب بيتعتمد على طول، والكود بيطلع في «أكواد جديدة» (ولو كان شغال قبل كده بيرجع بكوده القديم)."
      : " الطلب بيروح للـ HR في «اعتماد الحالات ← طلبات القوة»، والكود بيطلع بعد ما الـ HR يعتمده (ولو كان شغال قبل كده بيرجع بكوده القديم).")
    + " الفيش مش متابَع من هنا — اتأكد إنه عندك." + (sh ? "" : " خروج الكابتن: من «بيانات العمال» ← سويفل ← تعديل ← مشي.");
  $("sw-fhelp").innerHTML = sh
    ? "أو ارفع شيت فيه كذا عامل: أعمدة <b>كود الشرقية</b> و<b>الاسم</b> و<b>الرقم القومي</b> و<b>التليفون</b> و<b>أول يوم شغل</b> و<b>الوظيفة</b> و<b>المكان</b>. هتشوفهم قبل الإرسال."
    : "أو ارفع شيت فيه كذا كابتن: أعمدة <b>الاسم</b> و<b>رقم البطاقة</b> (أو الرقم القومي) و<b>رقم الهاتف</b> و<b>بداية عمل</b>. هتشوفهم قبل الإرسال، وكل واحد بيروح طلب لوحده.";
  $("sw-add").textContent = hr ? "اعتمد" : "ابعت للـ HR";
  $("sw-send").textContent = hr ? "اعتمد السليم" : "ابعت السليم للـ HR";
  if (sh) { if (!$("sw-job").options.length) $("sw-job").innerHTML = jobOptions(SH, ""); swLocs(); }
  SWX.rows = []; $("sw-prev").classList.add("hidden"); $("sw-file").value = ""; hide($("sw-msg"));
}
// قايمة الأماكن للاختيار: من تابة Employees في شيت Drive (sharqia_map/codes) — مرة واحدة
let SW_LOCS = null;
async function swLocs() {
  if (SW_LOCS) return;
  SW_LOCS = [];
  try {
    const m = (await getDoc(doc(db, "sharqia_map", "codes"))).data()?.codes || {};
    SW_LOCS = [...new Set(Object.values(m).map(x => norm(x?.loc)).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ar"));
  } catch (er) {}
  $("sw-locs").innerHTML = SW_LOCS.map(l => `<option value="${esc(l)}">`).join("");
}
// الأكواد اللي في كشف الشرقية (الشرقية 2 الشغالين): كود الشرقية ← { tcode, nid } — عشان الكود المتاخد يبان قبل الإرسال
async function swRoster() {
  try { const r = await getDoc(doc(db, "rosters", SH)); const out = {};
    (r.exists() ? r.data().workers || [] : []).forEach(w => { if (FORCE.sharqiaPcOk(w.code)) out[String(w.code)] = { tcode: w.tcode || "", nid: String(w.nid || "") }; });
    return out; } catch (er) { return {}; }
}
// فحص سطر واحد (الفورمة والشيت): بيرجّع {name, nid, phone, day, pc, job, loc, bad}
function swRow(name, nidIn, phoneIn, day, pcIn, jobIn, locIn) {
  name = norm(name); const nid = enDigits(nidIn).replace(/\D/g, "");
  let phone = enDigits(phoneIn).replace(/\D/g, ""); if (phone.length === 10 && phone[0] === "1") phone = "0" + phone;
  const sh = swCo() === "sharqia", pc = sh ? enDigits(norm(pcIn)).replace(/\D/g, "") : "", job = sh ? norm(jobIn) : SWVL_SITE, loc = sh ? norm(locIn) : SWVL_SITE;
  const bad = (sh && !FORCE.sharqiaPcOk(pc) ? "كود الشرقية لازم 5 أرقام ويبدأ بـ 4" : "")
    || (nameParts(name) < 4 ? "الاسم لازم رباعي على الأقل" : nidCheck(nid) || (!/^01[0125][0-9]{8}$/.test(phone) ? "التليفون لازم 11 رقم ويبدأ بـ 010 / 011 / 012 / 015" : "")
    || (!/^20\d{2}-\d{2}-\d{2}$/.test(day) ? "أول يوم شغل فاضي أو غلط" : ""))
    || (sh && !jobOk(SH, job) ? `الوظيفة «${job || "فاضية"}» مش من قايمة وظايف الشرقية` : "")
    || (sh && !loc ? "المكان فاضي" : "") || (sh && loc.length > 60 ? "المكان أطول من 60 حرف" : "");
  return { name, nid, phone, day, pc, job, loc, bad };
}
const swErr = err => err.code === "permission-denied" ? "مش مسموح (يمكن الرقم القومي في البلاك ليست، أو القواعد الجديدة لسه ماتنشرتش)." : err.message;
// الطلب اللي هيتملي أو المشكلة: بالرقم القومي (أي موقع) وبكود الشرقية. hires = FORCE.sharqiaHires، roster = swRoster
async function swCheck(r, hires, roster) {
  if (r.bad) return;
  const open = await FORCE.openHire(FDB, r.nid, S.scoped);
  if (r.pc) {
    const inRec = roster[r.pc];
    if (inRec && inRec.nid !== r.nid) { r.bad = `كود الشرقية ده على ${inRec.tcode || "عامل تاني"} في السجل`; return; }
    if (inRec) { r.bad = `شغال فعلاً بكود ${inRec.tcode || r.pc}`; return; }
    const list = hires[r.pc] || [];
    const done = list.find(e => e.status === "done" || e.status === "approved");
    if (done) { r.bad = done.status === "done" ? `اتكوّد خلاص (${done.code || ""})` : "اتعتمد ولسه بيتنفذ"; return; }
    const tgt = list.find(e => e.status === "pending" || e.status === "error");
    if (tgt && (!open || open.id === tgt.id)) {
      r.target = tgt;
      if (tgt.first_day && tgt.first_day < r.day) r.warn = `فيه حضور من ${dTxt(tgt.first_day)} (قبل أول يوم ده)`;
      return;
    }
    if (tgt) { r.bad = `كود الشرقية عليه طلب مستني لعامل برقم قومي تاني (${tgt.nid || "من غير رقم"}) — صلّحه من «طلبات القوة»`; return; }
  }
  if (open) r.bad = `الرقم القومي ده عليه طلب إضافة لسه مفتوح (${open.site || open.branch})`;
}
// إرسال سطر: يملا طلب الحضور (لو فيه) أو طلب جديد. الـ HR: بيتعتمد على طول. بيرجّع true لو اتعتمد
async function swSend(r) {
  const u = auth.currentUser, hr = swHR();
  const dec = hr ? { status: "approved", decided_by: u.uid, decided_email: actorEmail(u), decided_at: serverTimestamp() } : { status: "pending" };
  if (r.target) {
    await updateDoc(doc(db, "worker_events", r.target.id), { name: r.name, nid: r.nid, phone: r.phone, job: r.job, first_day: r.day, site: r.loc, type: "اساسي", ...dec });
    return hr;
  }
  const sh = swCo() === "sharqia";
  const ref = await addDoc(collection(db, "worker_events"), FORCE.hireEvent(actor(), sh
    ? { branch: SH, site: r.loc, name: r.name, nid: r.nid, phone: r.phone, job: r.job, type: "اساسي", first_day: r.day, portal_code: r.pc }
    : { branch: SWVL_SITE, name: r.name, nid: r.nid, phone: r.phone, job: SWVL_SITE, type: "اساسي", first_day: r.day }));
  if (hr) await updateDoc(ref, dec);
  return hr;
}
const swDone = (n, filled, hr) => hr ? `تم الاعتماد${n > 1 ? ` (${fmt(n)})` : ""} — الكود هيطلع خلال ثواني في «أكواد جديدة».` + (filled ? ` (${fmt(filled)} منهم كان عليهم طلب من رفع الحضور واتملى.)` : "")
  : `اتبعت للـ HR${n > 1 ? ` (${fmt(n)})` : ""} — هيظهر في «اعتماد الحالات ← طلبات القوة».` + (filled ? ` (${fmt(filled)} منهم اتملى طلبهم اللي من رفع الحضور.)` : "");
$("sw-co")?.addEventListener("change", swMode);
$("sw-add")?.addEventListener("click", async () => {
  const sh = swCo() === "sharqia";
  const r = swRow($("sw-name").value, $("sw-nid").value, $("sw-phone").value, $("sw-day").value, $("sw-pc").value, $("sw-job").value, $("sw-loc").value);
  if (r.bad) return show($("sw-msg"), "err", r.bad + ".");
  $("sw-add").disabled = true;
  try {
    await swCheck(r, sh ? await FORCE.sharqiaHires(FDB) : {}, sh ? await swRoster() : {});
    if (r.bad) return show($("sw-msg"), "err", r.bad + ".");
    const what = sh ? `عامل الشرقية ${r.pc}` : "كابتن سويفل";
    if (!await ask(`${swHR() ? "تعتمد" : "تبعت للـ HR"} ${what}؟\n${r.name}\n${r.nid} — ${r.phone}\nأول يوم: ${r.day}` + (sh ? `\n${r.job} — ${r.loc}` : "")
      + (r.target ? "\n(عليه طلب من رفع الحضور — الطلب ده هيتملي)" : "") + (r.warn ? "\n⚠ " + r.warn : ""), { ok: swHR() ? "اعتمد" : "ابعت" })) return;
    const hr = await swSend(r);
    ["sw-name", "sw-nid", "sw-phone", "sw-pc", "sw-loc"].forEach(id => $(id).value = "");
    show($("sw-msg"), "ok", swDone(1, r.target ? 1 : 0, hr));
  } catch (err) { show($("sw-msg"), "err", "ماتبعتش: " + swErr(err)); }
  finally { $("sw-add").disabled = false; }
});
// شيت: نفس فحص الفورمة لكل سطر، والسليم بس بيتبعت (كل واحد طلب لوحده)
const SWX = { rows: [] };
const swDay = v => {
  // التاريخ رقم إكسيل (مش Date — الـ Date بتاع المكتبة بيرجع يوم لورا بفرق التوقيت)
  if (typeof v === "number" && v > 30000 && v < 80000) { const c = XLSX.SSF.parse_date_code(v); return `${c.y}-${String(c.m).padStart(2, "0")}-${String(c.d).padStart(2, "0")}`; }
  const t = enDigits(norm(v));
  let m = t.match(/^(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})$/); if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2})$/); if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;   // يوم-شهر-سنة
  return "";
};
function swRender() {
  const sh = SWX.co === "sharqia";
  $("sw-head").innerHTML = `<tr><th>سطر</th>${sh ? "<th>كود الشرقية</th>" : ""}<th>الاسم</th><th>الرقم القومي</th><th>التليفون</th><th>أول يوم</th>${sh ? "<th>الوظيفة</th><th>المكان</th>" : ""}<th>الحالة</th></tr>`;
  $("sw-list").innerHTML = SWX.rows.map(r => `<tr><td>${r.line}</td>${sh ? `<td dir="ltr">${esc(r.pc)}</td>` : ""}<td>${esc(r.name)}</td><td style="direction:ltr;text-align:right">${esc(r.nid)}</td>
    <td style="direction:ltr;text-align:right">${esc(r.phone)}</td><td style="direction:ltr;text-align:right">${esc(r.day)}</td>${sh ? `<td>${esc(r.job)}</td><td>${esc(r.loc)}</td>` : ""}
    <td>${r.sent ? `<b>${r.sent}</b>` : r.bad ? `<span class="c-s">${esc(r.bad)}</span>` : (r.target ? "جاهز — هيملا طلب رفع الحضور" : "جاهز") + (r.warn ? ` <span class="c-s">⚠ ${esc(r.warn)}</span>` : "")}</td></tr>`).join("");
}
$("sw-file")?.addEventListener("change", async e => {
  hide($("sw-msg")); $("sw-prev").classList.add("hidden"); SWX.rows = []; SWX.co = swCo();
  const f = e.target.files[0]; if (!f) return;
  const sh = SWX.co === "sharqia";
  try {
    const wb = XLSX.read(new Uint8Array(await f.arrayBuffer()), { type: "array" });
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: "", raw: true });
    const key = k => norm(k).replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه");
    const col = (r, ...names) => { const ns = names.map(key); const k = Object.keys(r).find(k => ns.includes(key(k))); return k === undefined ? "" : r[k]; };
    const seen = new Set(), seenPc = new Set();
    rows.forEach((r, i) => {
      const x = swRow(col(r, "الاسم"), String(col(r, "رقم البطاقة", "الرقم القومي", "البطاقة")),
        String(col(r, "رقم الهاتف", "التليفون", "الموبايل", "رقم التليفون")),
        swDay(col(r, "بداية عمل", "أول يوم شغل", "اول يوم", "تاريخ التعيين", "تاريخ التعين")),
        String(col(r, "كود الشرقية", "الكود", "كود", "رقم الموظف", "الرقم")), col(r, "الوظيفة"), col(r, "المكان", "الموقع", "القطاع / المكان"));
      if (!x.name && !x.nid) return;
      if (!x.bad && seen.has(x.nid)) x.bad = "الرقم القومي مكرر في الشيت";
      if (!x.bad && sh && seenPc.has(x.pc)) x.bad = "كود الشرقية مكرر في الشيت";
      seen.add(x.nid); if (x.pc) seenPc.add(x.pc);
      SWX.rows.push({ ...x, line: i + 2 });
    });
    if (!SWX.rows.length) return show($("sw-msg"), "err", sh ? "الشيت فاضي أو الأعمدة مش موجودة (كود الشرقية، الاسم، الرقم القومي، التليفون، أول يوم شغل، الوظيفة، المكان)."
      : "الشيت فاضي أو الأعمدة مش موجودة (الاسم، رقم البطاقة، رقم الهاتف، بداية عمل).");
    show($("sw-msg"), "info", "بيتأكد من الطلبات المفتوحة والسجل…");
    const hires = sh ? await FORCE.sharqiaHires(FDB) : {}, roster = sh ? await swRoster() : {};
    for (const r of SWX.rows) await swCheck(r, hires, roster);
    const okN = SWX.rows.filter(r => !r.bad).length, badN = SWX.rows.length - okN, fill = SWX.rows.filter(r => !r.bad && r.target).length;
    swRender(); $("sw-prev").classList.remove("hidden");
    show($("sw-msg"), badN ? "warn" : "info", `${fmt(okN)} جاهز` + (fill ? ` (منهم ${fmt(fill)} هيملوا طلبات رفع الحضور)` : "") + (badN ? ` و${fmt(badN)} فيهم مشكلة ومش هيتبعتوا (السبب في الجدول).` : "."));
  } catch (err) { show($("sw-msg"), "err", "مش قادر أقرا الملف: " + swErr(err)); }
});
$("sw-cancel")?.addEventListener("click", () => { SWX.rows = []; $("sw-prev").classList.add("hidden"); $("sw-file").value = ""; hide($("sw-msg")); });
$("sw-send")?.addEventListener("click", async () => {
  if (SWX.co !== swCo()) return show($("sw-msg"), "err", "غيّرت الشركة بعد ما قريت الشيت — ارفعه تاني.");
  const list = SWX.rows.filter(r => !r.bad && !r.sent); if (!list.length) return show($("sw-msg"), "info", "مفيش حد جاهز للإرسال.");
  const hr = swHR();
  if (!await ask(`${hr ? "تعتمد" : "تبعت للـ HR"} ${fmt(list.length)} ${SWX.co === "sharqia" ? "عامل شرقية" : "كابتن سويفل"}؟`, { ok: hr ? "اعتمد" : "ابعت" })) return;
  $("sw-send").disabled = true; const fail = []; let filled = 0;
  for (const r of list) {
    try { await swSend(r); r.sent = hr ? "تم الاعتماد" : "اتبعت"; if (r.target) filled++; }
    catch (err) { r.bad = "ماتبعتش: " + swErr(err); fail.push(r); }
  }
  swRender(); $("sw-send").disabled = false;
  const sent = list.length - fail.length;
  show($("sw-msg"), fail.length ? "warn" : "ok", (sent ? swDone(sent, filled, hr) : "") + (fail.length ? ` و${fmt(fail.length)} ماتبعتوش (السبب في الجدول).` : ""));
});
// رفع من إكسيل
// الإكسيل بيعرض الرقم الطويل في الخانة العادية (General) بالشكل العلمي: الرقم القومي 29901011234567 بيظهر 2.9901E+13،
// والتاريخ بشكل الجهاز (12/17/26). القراية بالنص اللي ظاهر (raw: false) كانت بتاخد ده زي ما هو، فالرقم القومي يبقى 7 أرقام
// ويترفض («لازم 14 رقم»)، والعامل مايتلاقاش بالرقم القومي فيتعامل كجديد («الاسم لازم رباعي») — شكوى الـ HR 17-12.
// قبل القراية: الرقم الصحيح الطويل أو المعروض علمي ← الرقم كامل، والتاريخ ← 2026-12-17. باقي الخانات زي ما هي.
function plainCells(ws) {
  const iso = (y, m, d) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  for (const k of Object.keys(ws)) {
    if (k[0] === "!") continue;
    const c = ws[k];
    if (c.t === "n" && Number.isInteger(c.v) && (Math.abs(c.v) >= 1e11 || /e/i.test(String(c.w ?? "")))) c.w = String(c.v);
    else if (c.t === "d" && c.v instanceof Date && !isNaN(c.v)) {
      // التاريخ بيرجع من المكتبة بفرق التوقيت — بنقرّبه لأقرب يوم (زي xl-attendance.js)
      const u = new Date(Math.round((c.v.getTime() - c.v.getTimezoneOffset() * 60000) / 864e5) * 864e5);
      c.w = iso(u.getUTCFullYear(), u.getUTCMonth() + 1, u.getUTCDate());
    }
  }
  return ws;
}
function nidCheck(nid) {
  if (!/^[23]\d{13}$/.test(nid)) return "الرقم القومي لازم 14 رقم ويبدأ بـ 2 أو 3";
  const y = (nid[0] === "2" ? 1900 : 2000) + +nid.slice(1, 3), m = +nid.slice(3, 5), d = +nid.slice(5, 7);
  const b = new Date(y, m - 1, d);
  if (b.getFullYear() !== y || b.getMonth() !== m - 1 || b.getDate() !== d) return "تاريخ الميلاد في الرقم القومي غلط";
  const t = new Date(); let age = t.getFullYear() - y - ((t.getMonth() + 1 < m || (t.getMonth() + 1 === m && t.getDate() < d)) ? 1 : 0);
  if (age < 18) return `تحت السن القانوني (${age} سنة)`;
  return "";
}
const TYPE_IN = { "اساسي": "اساسي", "أساسي": "اساسي", "سنوي": "اساسي", "موسمي": "يومية", "يوميه": "يومية", "يومية": "يومية", "بديل راحات": "بديل راحات", "بديل راحه": "بديل راحات", "مشي": "مشي", "حذف": "مشي" };
function wPrev() {
  $("w-prev-list").innerHTML = WS.pendingNew.map(n => `<tr><td>جديد</td><td>${esc(n.name)}<div class="muted" style="direction:ltr;text-align:right">${esc(n.nid)}</div></td>
    <td>—</td><td><b>${esc(typeLabel(n.type))}</b> · ${esc(n.job)} · ${esc(n.site)}</td><td>من غير بطاقة</td></tr>`).join("") + WS.pending.map(p => `<tr><td>${esc(p.w.code)}</td><td>${esc(p.w.name)}</td>
    <td>${esc(typeLabel(p.cur.type))} · ${esc(p.cur.job)} · ${esc(p.cur.site)}</td><td><b>${esc(typeLabel(p.type))}</b>${p.type !== "مشي" ? ` · ${esc(p.job)} · ${esc(p.site)}` : ""}</td><td>${esc(p.note)}</td></tr>`).join("");
}
$("w-file")?.addEventListener("change", async e => {
  hide($("w-up-msg")); $("w-preview").classList.add("hidden"); WS.pending = []; WS.pendingNew = [];
  const f = e.target.files[0]; if (!f) return;
  try {
    const wb = XLSX.read(new Uint8Array(await f.arrayBuffer()), { type: "array", cellDates: true });
    const rows = XLSX.utils.sheet_to_json(plainCells(wb.Sheets[wb.SheetNames[0]]), { defval: "", raw: false });   // الرقم القومي كامل والتاريخ 2026-12-17
    const col = (r, ...names) => { for (const n of names) { const k = Object.keys(r).find(k => norm(k) === n); if (k !== undefined && norm(r[k])) return norm(r[k]); } return ""; };
    const byCode = Object.fromEntries(WS.base.map(w => [String(w.code).toUpperCase(), w]));
    const openAll = await openEvsAll();   // العامل اللي عليه طلب خروج أو تغيير مستني: سطره مابيتبعتش
    const problems = []; let same = 0;
    const lineOf = {};   // العامل اللي ليه سطرين في الشيت: الأول بس بيتاخد (الرقم القومي للجديد، والكود للموجود)
    const twice = (k, i, who) => { if (lineOf[k]) { problems.push(`سطر ${i + 2}: ${who} — مكرر في الشيت (سطر ${lineOf[k]})`); return true; } lineOf[k] = i + 2; return false; };
    rows.forEach((r, i) => {
      let code = col(r, "الكود", "كود الموظف", "code").toUpperCase();
      // من غير كود: لو الرقم القومي موجود في الرواتب نجيب كوده ونعامله كتعديل
      const nidIn = code ? "" : enDigits(col(r, "الرقم القومي", "الرقم القومى")).replace(/\D/g, "");
      const known = nidIn ? WS.base.find(w => String(w.nid) === nidIn) : null;
      if (known) code = String(known.code).toUpperCase();
      if (!code) {
        const nid = nidIn, name = col(r, "الاسم").replace(/\s+/g, " ");
        if (!nid && !name) return;
        const bad = nidCheck(nid); if (bad) { problems.push(`سطر ${i + 2}: ${name || nid} — ${bad}`); return; }
        if (nameParts(name) < 4) { problems.push(`سطر ${i + 2}: الاسم لازم رباعي`); return; }
        let phone = enDigits(col(r, "التليفون", "الموبايل", "رقم التليفون")).replace(/\D/g, ""); if (phone.length === 10 && phone[0] === "1") phone = "0" + phone;
        if (!/^01[0125][0-9]{8}$/.test(phone)) { problems.push(`سطر ${i + 2}: ${name} — التليفون ناقص أو غلط`); return; }
        const tIn = col(r, "النوع", "نوع الوظيفة"), nt = TYPE_IN[arNorm(tIn)] || TYPE_IN[tIn], site = col(r, "الموقع"), job = col(r, "الوظيفة");
        if (!["اساسي", "يومية"].includes(nt)) { problems.push(`سطر ${i + 2}: النوع لازم أساسي أو يومية`); return; }
        if (!W_SITES.includes(site) || leaveOnly(site)) { problems.push(`سطر ${i + 2}: الموقع "${site}" مش من مواقع الحضور`); return; }
        if (!typeOk(site, nt)) { problems.push(`سطر ${i + 2}: ${typeErr(site)}`); return; }
        if (!jobOk(site, job)) { problems.push(`سطر ${i + 2}: الوظيفة "${job}" مش من قايمة الوظايف`); return; }
        if (twice("n" + nid, i, name)) return;
        WS.pendingNew.push({ nid, name, site, job, type: nt, phone, line: i + 2 });
        return;
      }
      const w = byCode[code]; if (!w) { problems.push(`سطر ${i + 2}: الكود ${code} مش في مواقع الحضور`); return; }
      const cur = current(w);
      const tRaw = col(r, "النوع", "نوع الوظيفة"); const type = tRaw ? TYPE_IN[arNorm(tRaw).replace("ا", "ا")] || TYPE_IN[tRaw] : cur.type;
      if (tRaw && !type) { problems.push(`سطر ${i + 2}: النوع "${tRaw}" مش معروف`); return; }
      const job = col(r, "الوظيفة") || cur.job, site = col(r, "الموقع") || cur.site;
      if (type !== "مشي" && !W_SITES.includes(site)) { problems.push(`سطر ${i + 2}: الموقع "${site}" مش من مواقع الحضور`); return; }
      const badBr = sharqiaBad(cur, type, site) || (cur.site === SWVL_SITE && type !== "مشي" && job !== cur.job ? "سويفل: مسموح «مشي» بس" : ""); if (badBr) { problems.push(`سطر ${i + 2}: ${badBr}`); return; }
      if (type !== "مشي" && type !== cur.type && !typeOk(site, type)) { problems.push(`سطر ${i + 2}: ${typeErr(site)}`); return; }
      if (type !== "مشي" && (job !== cur.job || site !== cur.site) && !jobOk(site, job)) { problems.push(`سطر ${i + 2}: الوظيفة "${job}" مش من قايمة الوظايف`); return; }
      if (type === cur.type && job === cur.job && site === cur.site) { same++; return; }
      const op = (openAll[recCode(w)] || [])[0];
      if (op) { problems.push(`سطر ${i + 2}: ${w.code} ${w.name} — عليه طلب ${evDesc(op)} لسه مستني الـ HR`); return; }
      // «ساري من»: تاريخ الإكسيل أو مكتوب 17-12-2026 / 2026-12-17 — غير كده السطر بيترفض هنا (قبل كده كان بيترفض وقت الحفظ)
      const fromIn = col(r, "ساري من"), from = fromIn ? swDay(fromIn) : today();
      if (!from) { problems.push(`سطر ${i + 2}: ${w.code} ${w.name} — «ساري من» مش تاريخ مفهوم (${fromIn}) — اكتبه زي 17-12-2026`); return; }
      if (twice("c" + code, i, `${w.code} ${w.name}`)) return;
      WS.pending.push({ w, cur, type, job, site, from, note: col(r, "ملاحظة"), line: i + 2 });
    });
    // الجداد: البلاك ليست والطلب المفتوح بيبانوا هنا، مش وقت الحفظ
    const good = [];
    for (const n of WS.pendingNew) {
      let why = "";
      try {
        if ((await getDoc(doc(db, "blacklist", n.nid))).exists()) why = "في البلاك ليست";
        else if (await FORCE.openHire(FDB, n.nid, S.scoped ? W_SITES : null)) why = "عليه طلب إضافة مفتوح في «طلبات القوة»";
      } catch (err) {}   // ماتقراش: القواعد بتتأكد تاني وقت الحفظ
      if (why) problems.push(`سطر ${n.line}: ${n.name} — ${why}`); else good.push(n);
    }
    WS.pendingNew = good;
    // عمال على نفس المواقع في البوابة ومش في الشيت (مش بيتغيروا، للمعلومة بس)
    const seen = new Set(rows.map(r => col(r, "الكود", "كود الموظف", "code").toUpperCase()).filter(Boolean));
    rows.forEach(r => { const n = enDigits(col(r, "الرقم القومي", "الرقم القومى")).replace(/\D/g, ""); const k = n && WS.base.find(w => String(w.nid) === n); if (k) seen.add(String(k.code).toUpperCase()); });
    const fileSites = new Set(rows.map(r => col(r, "الموقع")).filter(s => W_SITES.includes(s)));
    const missing = WS.base.filter(w => { const c = current(w); return fileSites.has(c.site) && c.type !== "مشي" && !seen.has(String(w.code).toUpperCase()); });
    const missNote = !missing.length ? "" : `\nتنبيه: ${fmt(missing.length)} عامل على ${[...fileSites].join(" / ")} في البوابة مش موجودين في الشيت ومش هيتغيروا — لو مشيوا اكتبهم بالنوع "مشي": ` + missing.slice(0, 10).map(w => `${w.code} ${w.name}`).join("، ") + (missing.length > 10 ? " …" : "");
    wPrev();
    show($("w-up-msg"), problems.length ? "warn" : "info", `${fmt(WS.pending.length)} تعديل و${fmt(WS.pendingNew.length)} عامل جديد جاهزين للحفظ.` + (same ? `\n${fmt(same)} عامل بياناتهم مطابقة للبوابة ومش محتاجين تعديل.` : "") + missNote + (problems.length ? `\n${problems.length} سطر فيهم مشكلة ومش هيتحفظوا:\n` + problems.slice(0, 15).join("\n") : ""));
    $("w-up-msg").style.whiteSpace = "pre-line";
    if (WS.pending.length || WS.pendingNew.length) $("w-preview").classList.remove("hidden");
  } catch (err) { show($("w-up-msg"), "err", "مش قادر أقرا الملف: " + err.message); }
});
$("w-discard")?.addEventListener("click", () => { WS.pending = []; WS.pendingNew = []; $("w-preview").classList.add("hidden"); $("w-file").value = ""; hide($("w-up-msg")); });
$("w-apply")?.addEventListener("click", async () => {
  if (!WS.pending.length && !WS.pendingNew.length) return;
  $("w-apply").disabled = true; $("w-discard").disabled = true;
  const say = t => show($("w-up-msg"), "info", t), u = auth.currentUser, fail = [];
  const why = err => err.code === "permission-denied" ? "القواعد رفضته (بلاك ليست، أو عليه طلب قبل كده، أو مش من فروعك)" : err.message;
  try {
    const nNew = WS.pendingNew.length, nChg = WS.pending.length;
    // الجداد: عامل مؤقت (new_workers من غير بطاقة) + طلب إضافة للـ HR. كل واحد لوحده: اللي يترفض مابيوقفش اللي بعده
    const leftNew = [], leftChg = []; let k = 0;
    for (const n of WS.pendingNew) {
      say(`بيحفظ الجداد… ${fmt(++k)} من ${fmt(nNew)}`);
      try {
        const b = writeBatch(db), evRef = doc(collection(db, "worker_events"));
        b.set(doc(db, "new_workers", n.nid), { nid: n.nid, name: n.name, site: n.site, job: n.job, type: n.type, role: n.type === "اساسي" ? "roster" : "replacement",
          no_card: true, first_day: today(), event_id: evRef.id, added_by: u.uid, added_email: actorEmail(u), at: serverTimestamp() });
        b.set(evRef, FORCE.hireEvent(actor(), { branch: n.site, name: n.name, nid: n.nid, phone: n.phone, job: n.job, type: n.type, first_day: today() }));
        await b.commit();
      } catch (err) { leftNew.push(n); fail.push(`سطر ${n.line}: ${n.name} — ${why(err)}`); }
    }
    const items = [];
    for (const x of WS.pending) { try { items.push([x, forceItem(x.cur, x.type, x.job, x.site, x.from, x.note, "أخرى")]); } catch (err) { leftChg.push(x); fail.push(`سطر ${x.line}: ${err.message}`); } }
    const evs = items.map(x => x[1]);
    if (evs.length) say(`بيحفظ التعديلات… 0 من ${fmt(evs.length)}`);
    const res = await sendForce(evs, d => say(`بيحفظ التعديلات… ${fmt(d)} من ${fmt(evs.length)}`)), bad = new Set(res.fail.map(x => x.i));
    res.fail.forEach(x => { const it = items[x.i][0]; leftChg.push(it); fail.push(`سطر ${it.line}: ${it.w.code} ${it.w.name} — ${why(x.err)}`); });
    const nOff = evs.filter((x, i) => x[2] && !bad.has(i)).length, nOk = res.ok, sNew = nNew - leftNew.length, sChg = nChg - leftChg.length;
    // اللي اتبعت بيتشال من المراجعة، واللي وقع بيفضل ظاهر عشان «احفظ» تاني يجرّبه هو بس
    WS.pending = leftChg; WS.pendingNew = leftNew; wPrev();
    if (!fail.length) { $("w-preview").classList.add("hidden"); $("w-file").value = ""; }
    show($("w-up-msg"), fail.length ? "warn" : "ok", `اتبعت ${fmt(sChg)} تعديل و${fmt(sNew)} عامل جديد للـ HR` + (nOk ? ` — منهم ${fmt(nOk)} تعديل تم اعتماده على طول.` : ".")
      + (nOff ? ` و${fmt(nOff)} اسم اتشال من الكشف المطبوع لحد قرار الـ HR (أساسي اتحوّل يومية/بديل أو اتنقل).` : "")
      + (sNew ? " الجداد بيظهروا في «اعتماد الحالات ← طلبات القوة»." : "")
      + (fail.length ? `\n${fmt(fail.length)} ماتبعتوش وفاضلين في الجدول («احفظ» تاني بيجرّبهم هم بس):\n` + fail.slice(0, 20).join("\n") : ""));
  } catch (err) { show($("w-up-msg"), "err", "ماتحفظش: " + err.message); }
  $("w-discard").disabled = false;
  $("w-apply").disabled = false;
});
