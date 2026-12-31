// page-upload.js — سكريبت صفحة upload.html (اتنقل من جوه الصفحة لملف لوحده عشان الـ CSP تمنع أي سكريبت مكتوب جوه الـ HTML)
import { dTxt, cnt, db, auth, actorEmail, fetchPlanBase, planBySite, alignPlan, nearWorkers, sameName, ask, wireStaffLogin, esc, serverNow, serverClock, doc, getDoc, getDocs, addDoc, collection, query, where, writeBatch, serverTimestamp, updateDoc, onAuthStateChanged, canOpen } from './shared.js?v=20261126a';
import { detect, parseChipsy, parseEmdad, parseSharqia, emdadMonths, counts, COMPANY_LABEL, CHIPSY_PLAN, countsForPlan, chipsySections, trimOverPlan, SITES, jobOn, pjFromRecord, typeOn, sameJob } from './xl-attendance.js?v=20261231a';
import * as CHK from './xl-check.js?v=20261231a';   // الراجع من «مشى»، والمرضي / الإجازة من غير طلب، واللي هيتغير عن المحفوظ (31-12)
import * as FORCE from './force.js?v=20261231a';   // طلبات القوة (الخطوة 6)

const $ = id => document.getElementById(id);
function show(el, t, x) { el.className = "msg show " + t; el.textContent = x; }
function hide(el) { el.className = "msg"; }
const S = { wb: null, type: null, res: null, fileName: "", fixes: [], missing: [], banned: [], newbies: {}, bl: {}, grp: {}, shG: "", jobDiff: {},
  recs: null, ret: [], noReq: [], old: {}, pick: {}, chkErr: [] };

// الدخول والخروج: من shared.js (نفس الكود في كل صفحات الإدارة — ت4)
wireStaffLogin();
onAuthStateChanged(auth, async user => {
  ["login", "denied", "app"].forEach(i => $(i).classList.add("hidden"));
  if (!user) return $("login").classList.remove("hidden");
  let role = null, claims = {}; try { claims = (await user.getIdTokenResult()).claims || {}; role = claims.role || null; } catch (e) {}
  if (!canOpen(claims, "upload.html")) return $("denied").classList.remove("hidden");   // الشرط في shared.js (NAV_PAGES) — مؤقتاً للأدمن بس
  $("who").textContent = role === "admin" ? "ادمن" : user.email;
  $("app").classList.remove("hidden");
});

$("file").onchange = async () => {
  const f = $("file").files[0]; if (!f) return;
  ["preview", "emdad-opts"].forEach(i => $(i).classList.add("hidden")); hide($("s-msg"));
  show($("f-msg"), "info", "بيقرا الملف...");
  try {
    S.wb = XLSX.read(await f.arrayBuffer(), { cellDates: true }); S.fileName = f.name;
    S.type = detect(S.wb, XLSX);
    if (!S.type) return show($("f-msg"), "err", "مش عارف نوع الملف ده. المفروض يكون شيت حضور شيبسي أو ملف الإمداد أو شيت الشرقية.");
    if (S.type === "emdad") {
      const ms = emdadMonths(S.wb);
      // الشهر الافتراضي: آخر شهر فيه بيانات
      const filled = ms.filter(m => { const r = XLSX.utils.sheet_to_json(S.wb.Sheets[m], { header: 1, defval: null }); return r.slice(2).some(x => x && x[0] != null && x[4] != null); });
      $("e-month").innerHTML = ms.map(m => `<option ${m === filled[filled.length - 1] ? "selected" : ""}>${esc(m)}</option>`).join("");
      const yc = S.wb.Sheets[S.wb.SheetNames.find(n => n.replace(/[إأ]/g, "ا") === "اعدادات")]?.B1?.v;
      $("e-year").value = Number(yc) || new Date().getFullYear();
      $("emdad-opts").classList.remove("hidden");
      show($("f-msg"), "ok", "ملف الإمداد — اختار الشهر واضغط «اقرا الشهر ده».");
      return;
    }
    run();
  } catch (e) { show($("f-msg"), "err", "الملف ماتقراش: " + e.message); }
};
$("e-go").onclick = () => run();

async function run() {
  try {
    S.res = S.type === "chipsy" ? parseChipsy(S.wb, XLSX)
      : S.type === "sharqia" ? parseSharqia(S.wb, XLSX)
      : parseEmdad(S.wb, XLSX, $("e-month").value, Number($("e-year").value));
    // أيام بعد النهارده مالهاش حضور لسه: بتتشال قبل أي حاجة (ملف شيبسي نوفمبر 2026 كان فيه 21–30 نوفمبر منسوخين من أكتوبر)
    await serverClock;
    const nowD = new Date(serverNow()), todayStr = nowD.getFullYear() + "-" + String(nowD.getMonth() + 1).padStart(2, "0") + "-" + String(nowD.getDate()).padStart(2, "0");
    const future = Object.keys(S.res.days).filter(k => S.res.days[k].date > todayStr);
    S.future = [...new Set(future.map(k => S.res.days[k].date))].sort();
    future.forEach(k => delete S.res.days[k]);
    show($("f-msg"), "info", "بيقارن الأرقام القومية بالسجل...");
    await fixNids();
    await fromRecord();
    await returners();   // اللي «مشى» في السجل وليه حضور بعد خروجه — قبل الزيادة عن المخطط (بتحوّل الحضور لـ «ز»)
    if (S.type === "sharqia") await sharqiaNew();   // عمال الشرقية الجداد ← طلبات القوة (عمال-الشرقية-الجداد 10-12)
    S.trim = [];
    if (S.type === "chipsy") {
      // قسم مدخلين بيانات أبو صير من «ترتيب الكشف»، وبعدين الزيادة عن المخطط بتتشال من العدد
      const sites = [...new Set(Object.values(S.res.days).map(d => d.site))], orders = {};
      await Promise.all(sites.map(async s => { try { const o = await getDoc(doc(db, "sheet_order", s)); if (o.exists()) orders[s] = o.data(); } catch (e) {} }));
      chipsySections(S.res, orders);
      S.trim = trimOverPlan(S.res, s => CHIPSY_PLAN[s]);
    }
    const dates = Object.values(S.res.days).map(d => d.date).sort();
    if (dates.length) { show($("f-msg"), "info", "بيراجع الطلبات والحضور المحفوظ..."); await loadSaved(); await loadRequests(); }
    const futTxt = S.future.length ? ` — اتشال ${cnt(S.future.length, "يوم")} بعد النهارده (${dTxt(S.future[0])}${S.future.length > 1 ? " لـ " + dTxt(S.future[S.future.length - 1]) : ""}) ومش هيترفعوا` : "";
    if (!dates.length) { $("preview").classList.add("hidden"); return show($("f-msg"), "warn", "مفيش أيام فيها حضور في الملف ده." + futTxt + (S.res.lost?.length ? " " + S.res.lost.slice(0, 5).join(" — ") : "")); }
    $("p-from").value = dates[0]; $("p-to").value = dates[dates.length - 1];
    show($("f-msg"), "ok", `${COMPANY_LABEL[S.type]} — ${cnt(S.res.workers, "عامل")}` + (S.res.ignored ? ` (اتساب ${cnt(S.res.ignored, "سطر")} مش تبعنا: شركات تانية أو فرع MN)` : "") + futTxt);
    renderPreview();
  } catch (e) { show($("f-msg"), "err", e.message); }
}
// الاسم والنوع من السجل (المصدر الوحيد) لأي عامل ليه كود — شيت العميل بيكتب الاسم ناقص أو بإملاء تاني
// والنوع بتسميته هو («يومية شيبسي»). اللي مالوش كود في السجل بيفضل باسم الشيت (عامل جديد / مش متطابق).
// الشرقية بكود البوابة (40..)، والباقي بكود T بعد fixNids. لازم قبل trimOverPlan (الزيادة عن المخطط بتشيل اليومية الأول).
async function fromRecord() {
  S.grp = {}; S.shG = ""; S.jobDiff = {}; S.recPc = null; S.recs = null;
  // كود الشرقية على سجلين (قديم «مشى» وجديد): الشغال هو اللي بيتاخد
  const recs = {}, put = x => { if (x.code) recs[x.code] = x; if (x.portal_code) { const p = "P" + x.portal_code; if (!(recs[p]?.status === "شغال" && x.status !== "شغال")) recs[p] = x; } };
  try {
    if (S.type === "sharqia") (await getDocs(query(collection(db, "workers"), where("company", "==", "الشرقية")))).forEach(d => put({ code: d.id, ...d.data() }));
    else {
      const sites = [...new Set(Object.values(S.res.days).map(d => d.site))];
      for (let i = 0; i < sites.length; i += 30)
        (await getDocs(query(collection(db, "workers"), where("site", "in", sites.slice(i, i + 30))))).forEach(d => put({ code: d.id, ...d.data() }));
    }
  } catch (er) { return; }   // مش قادر يقرا السجل: الاسم والنوع زي الشيت
  S.recs = recs;
  // الشرقية: أكواد الشرقية اللي في السجل (أي حالة) — اللي مش فيهم عامل جديد (sharqiaNew)
  if (S.type === "sharqia") S.recPc = new Set(Object.values(recs).map(r => String(r.portal_code || "").trim()).filter(Boolean));
  if (S.type === "sharqia") {
    Object.values(recs).forEach(r => { if (r.portal_code) S.grp[String(r.portal_code)] = r.group === "الشرقية 1" ? "1" : "2"; });
    S.shG = fileGroup(Object.values(S.res.days), S.grp);
  }
  const other = async c => {   // عامل اتنقل موقع تاني (كوده من fixNids)
    if (!(c in recs)) { recs[c] = null; try { const x = await getDoc(doc(db, "workers", c)); if (x.exists()) recs[c] = { code: c, ...x.data() }; } catch (er) {} }
    return recs[c];
  };
  for (const d of Object.values(S.res.days)) for (const [k, e] of Object.entries(d.entries)) {
    const c = String(e.code || k);
    const r = S.type === "sharqia" ? recs["P" + c] : (/^T\d+$/.test(c) ? recs[c] || await other(c) : null);
    if (!r) continue;
    if (r.name) e.name = r.name;
    // النوع في اليوم نفسه: اللي اتحوّل يومية ← أساسي في نص الشهر، أيامه اللي قبل التحويل بتفضل يومية (T3349 — 31-12)
    if (r.type && S.type !== "sharqia") e.type = typeOn(r, d.date);   // الشرقية كلها أساسي، والنوع مش في شيتها
    // الوظيفة من السجل على حسب اليوم (بيبسي وشيبسي والإمداد: التغيير من أول الشهر) — مخطط اليوم والبصمة والتقارير بيمشوا عليها.
    // لو شيت العميل كاتب وظيفة تانية بتتسجل بوظيفة السجل وبتظهر في المراجعة
    if (S.type !== "sharqia") {
      const rj = jobOn(r, d.date); if (!rj) continue;
      const npj = pjFromRecord(S.type, d.site, rj, e);
      if (!sameJob(e.pj || e.job, npj)) {
        const dk = d.site + "|" + c + "|" + (e.pj || e.job) + "|" + rj;
        const x = S.jobDiff[dk] = S.jobDiff[dk] || { site: d.site, name: e.name, code: c, sheet: e.job, rec: rj, first: d.date, last: d.date, n: 0 };
        x.n++; if (d.date < x.first) x.first = d.date; if (d.date > x.last) x.last = d.date;
      }
      if (e.job !== rj) e.job_sheet = e.job;
      e.job = rj; e.pj = npj;
    }
  }
}
const recFor = c => S.recs?.[S.type === "sharqia" ? "P" + c : c] || null;
// ===== عامل «مشى» وليه حضور في الشيت بعد آخر يوم شغل ليه (النشرة 2 — 31-12) =====
// الحضور بيترفع على كوده القديم زي الأول، بس بيظهر بالأحمر ومعاه طلب رجوع للـ HR (السيرفر بيرجّعه بنفس كوده).
// قبل كده كان بيعدّي ساكت: بيشتغل وهو برة الكشف، وتأمينه ماشي في الحذف، وحسابه بيتقفل.
async function returners() {
  S.ret = []; S.chkErr = [];
  if (!S.recs) return S.chkErr.push("السجل ماتقراش — مش هعرف مين «مشى» وليه حضور في الشيت.");
  for (const x of CHK.leaversBack(S.res.days, recFor)) {
    const r = x.rec, nid = /^[23]\d{13}$/.test(String(r.nid || "")) ? String(r.nid) : "";
    Object.assign(x, { nid, name: r.name || x.code, left: r.left_date || "", send: false, why: "" });
    if (nid) {
      let bl = S.oldBl?.has(nid) ? "بلاك ليست (قايمة الأكواد)" : null;
      try { const b = await getDoc(doc(db, "blacklist_info", nid)); if (b.exists()) bl = b.data().reason || "بلاك ليست";
        else if ((await getDoc(doc(db, "blacklist", nid))).exists()) bl = "بلاك ليست"; } catch (er) {}
      if (bl) {   // زي العامل اللي مش في السجل: الأيام اللي بعد خروجه مابتترفعش ومفيش طلب
        for (const d of Object.values(S.res.days)) if (!x.left || d.date > x.left) for (const [k, e] of Object.entries(d.entries)) if (recFor(CHK.codeOf(k, e))?.code === x.code) delete d.entries[k];
        S.banned.push({ site: x.site, name: x.name, nid, reason: bl, old: x.code, days: x.days.length, present: x.days.length });
        continue;
      }
    }
    try {
      const twin = nid && (await getDocs(query(collection(db, "workers"), where("nid", "==", nid)))).docs.map(d => ({ code: d.id, ...d.data() })).find(w => w.status === "شغال");
      if (twin) x.why = `شغال بكود تاني: ${twin.code} في ${twin.site || "موقع تاني"} — صلّح الرقم في الشيت`;
      else if (!nid) x.why = "رقمه القومي مش مظبوط في السجل — صلّحه الأول";
      else {
        const dec = FORCE.returnDecision(await FORCE.returnHires(FDB, nid, S.type === "sharqia" ? String(r.portal_code || "") : ""), x.days, x.left);
        x.send = dec.send;
        if (dec.open) x.why = openTxt(dec.open);
        else if (!dec.send) x.why = `طلبه اترفض ${dTxt(dec.after)} ومحضرش بعدها`;
        else if (dec.after) x.why = `طلبه اترفض ${dTxt(dec.after)} وحضر بعدها`;
      }
    } catch (er) { x.why = "مش قادر أقرا طلباته — مش هيتبعت طلب (عشان مايتكررش)"; }
    x.can = x.send; S.ret.push(x);
  }
}
const openTxt = e => "عليه طلب إضافة مفتوح: " + ({ error: "فيه خطأ في «طلبات القوة»", returned: "تم رده للمشرف", approved: "تم اعتماده وبيتنفذ" }[e.status] || "مستني الـ HR");
// أيام الرجوع اللي جوه الفترة المختارة
const retDays = x => { const a = $("p-from").value, b = $("p-to").value; return x.days.filter(d => d >= a && d <= b); };
// طلب الرجوع: لو تليفونه متسجل بيتبعت كامل ومعاه ملاحظة للـ HR، وإلا زي أي عامل جديد من الإكسيل (الـ HR بيكتب التليفون)
function returnEvent(a, x, days) {
  const r = x.rec, sh = S.type === "sharqia", branch = sh ? FORCE.SHARQIA_BRANCH : x.site, site = sh ? r.site || branch : branch;
  const phone = String(r.phone || ""), type = ["اساسي", "يومية", "بديل راحات"].includes(r.type) ? r.type : "اساسي", pc = sh ? String(r.portal_code || "") : "";
  const base = { branch, site, name: x.name, nid: x.nid, job: r.job || "", first_day: days[0], portal_code: FORCE.sharqiaPcOk(pc) ? pc : "" };
  if (/^01[0125]\d{8}$/.test(phone) && base.name.length >= 10 && base.job)
    return { ...FORCE.hireEvent(a, { ...base, phone, type }),
      note: `راجع بكوده ${x.code}: متسجل «مشى»${x.left ? " آخر يوم " + dmyTxt(x.left) : ""}${r.left_reason ? ` (${String(r.left_reason).slice(0, 80)})` : ""}، وظهر حاضر في إكسيل ${COMPANY_LABEL[S.type]} ${cnt(days.length, "يوم")} بعدها.` };
  return FORCE.hireExcelEvent(a, { ...base, file: S.fileName, company: S.type });
}
const dmyTxt = d => d.split("-").reverse().join("-");
// ===== الحضور المحفوظ لنفس الأيام، وطلبات المرضي والإجازات (النشرة 2 — 31-12) =====
async function loadSaved() {
  S.old = {}; S.pick = {};
  const by = {}; for (const [k, d] of Object.entries(S.res.days)) (by[d.site] = by[d.site] || []).push(d.date);
  try { await Promise.all(Object.entries(by).map(async ([s, ds]) => { ds.sort();
    for (const x of await siteDays(s, ds[0], ds[ds.length - 1])) if (S.res.days[x.id]) S.old[x.id] = x.data().entries || {}; }));
  } catch (er) { S.old = {}; S.chkErr.push("الحضور المحفوظ ماتقراش — مش هعرف إيه اللي هيتغير عنه."); }
}
const idsOf = (k, e) => { const r = recFor(CHK.codeOf(k, e)); return [...new Set([k, e.code, e.nid, r?.code, r?.nid, r?.portal_code].map(v => String(v ?? "").trim()).filter(Boolean))]; };
async function loadRequests() {
  S.reqs = null;
  const nids = new Set(), codes = new Set();
  for (const d of Object.values(S.res.days)) for (const [k, e] of Object.entries(d.entries)) if (CHK.needsReq(e)) idsOf(k, e).forEach(i => (/^\d{14}$/.test(i) ? nids : codes).add(i));
  const evs = new Map(), c = collection(db, "hr_events"), qs = [];
  for (const [f, set] of [["nid", nids], ["code", codes]]) { const l = [...set]; for (let i = 0; i < l.length; i += 30) qs.push(query(c, where(f, "in", l.slice(i, i + 30)))); }
  try { (await Promise.all(qs.map(q => getDocs(q)))).forEach(sn => sn.docs.forEach(d => evs.set(d.id, d.data()))); S.reqs = CHK.reqIndex([...evs.values()]); }
  catch (er) { S.chkErr.push("طلبات المرضي والإجازات ماتقرتش — مش هعرف أنهي خانة مالهاش طلب."); }
}
// اختيار الخانة: S.pick[سطر] = A غياب / K زي الشيت / O سيب المحفوظ. اللي متسجل غياب على البوابة بيفضل غياب لوحده.
const pickOf = x => S.pick[x.key] || (x.stored === "A" ? "A" : "");
// كل اللي المراجعة محتاجاه للأيام المختارة: الخانات اللي من غير طلب، والفروق، والسطور النهائية
function review() {
  const list = selected(), days = Object.fromEntries(list), fresh = {}, map = new Map();
  let kept = 0;
  for (const [id, d] of list) {
    if (S.type !== "sharqia") { fresh[id] = d.entries; continue; }
    const m = mergeSharqiaDay(S.old[id], d.entries, S.grp, S.shG); fresh[id] = m.entries; if (m.kept) kept++;
  }
  const noReq = S.reqs ? CHK.noRequest(days, S.reqs, idsOf, S.old) : [], skip = new Set();
  noReq.forEach(x => x.cells.forEach(c => { skip.add(c.id + "|" + x.k); map.set(c.id + "|" + x.k, pickOf(x)); }));
  const { rows: diff, added } = CHK.diffDays(days, fresh, S.old, skip);
  diff.forEach(x => { if (S.pick[x.key] === "O") x.cells.forEach(id => map.set(id + "|" + x.k, "O")); });
  const final = {}; for (const [id] of list) final[id] = CHK.applyPicks(id, fresh[id], S.old[id], (i, k) => map.get(i + "|" + k) || "");
  return { list, noReq, diff, added, final, kept, open: noReq.filter(x => !pickOf(x)) };
}
// ===== الشرقية: العمال الجداد (عمال-الشرقية-الجداد — قرارات محمود 10-12) =====
// كود شرقية مش في السجل وليه يوم حضور واحد على الأقل ← طلب إضافة لـ HR في «طلبات القوة» بكود الشرقية (س1).
// الرقم القومي والاسم والوظيفة والمكان من تابة Employees في شيت Drive (sharqia_map/codes) لو الكود فيها (س9)، وإلا من الشيت.
// أول يوم = «تاريخ التعين» في الشيت، ولو فاضي أول يوم حضور (س7). مفيش طلب تاني لنفس الكود لو عليه طلب مفتوح أو اتكوّد،
// ولو آخر طلب اترفض: بس لو ليه حضور بعد يوم الرفض (س8). صفر حضور = مفيش طلب.
// رقم قومي من Drive في البلاك ليست: الحضور مايترفعش ومايروحش لـ HR (زي شيبسي والإمداد).
const FDB = { db, collection, query, where, getDocs, getDoc, doc, updateDoc, serverTimestamp };
async function sharqiaNew() {
  S.shOld = []; S.shErr = "";
  if (!S.recPc) { S.shErr = "السجل ماتقراش — مش هعرف مين جديد، ومش هيتبعت طلبات إضافة."; return; }
  const nw = {};
  for (const d of Object.values(S.res.days)) for (const [k, e] of Object.entries(d.entries)) {
    const c = String(e.code || k).trim(); if (S.recPc.has(c)) continue;
    const x = nw[c] = nw[c] || { site: d.site, code: c, name: e.name || "", job: e.job || "", loc: e.loc || "", days: [], present: 0 };
    if (e.s === "P") { x.present++; x.days.push(d.date); }
  }
  const cand = Object.values(nw).filter(x => x.present && FORCE.sharqiaPcOk(x.code));
  if (!cand.length) return;
  let map = {}, hires = {};
  try { map = (await getDoc(doc(db, "sharqia_map", "codes"))).data()?.codes || {}; } catch (er) {}
  try { hires = await FORCE.sharqiaHires(FDB); }
  catch (er) { S.shErr = "مش قادر أقرا طلبات القوة بتاعة الشرقية — مش هيتبعت طلبات إضافة (عشان مايتكررش): " + er.message; return; }
  for (const x of cand) {
    x.days.sort();
    const dec = FORCE.sharqiaHireDecision(hires[x.code], x.days);
    if (!dec.send) { S.shOld.push({ ...x, open: dec.open }); continue; }
    const dm = map[x.code] || {}, nid = /^[23]\d{13}$/.test(String(dm.nid || "")) ? String(dm.nid) : "";
    if (nid) {
      let bl = null;
      try { const b = await getDoc(doc(db, "blacklist_info", nid)); if (b.exists()) bl = b.data().reason || "بلاك ليست";
        else if ((await getDoc(doc(db, "blacklist", nid))).exists()) bl = "بلاك ليست"; } catch (er) {}
      if (bl) {
        Object.values(S.res.days).forEach(d => { delete d.entries[x.code]; });
        S.banned.push({ site: x.site, name: dm.name || x.name, nid, reason: bl, old: "كود الشرقية " + x.code, days: x.days.length, present: x.present });
        continue;
      }
    }
    S.newbies["P" + x.code] = { sharqia: true, site: x.site, code: x.code, name: dm.name || x.name, nid, job: dm.job || x.job, loc: dm.loc || x.loc,
      days: x.days, first: x.days[0], day1: S.res.hire?.[x.code] || x.days[0], present: x.present, drive: !!dm.name };
  }
}
// المصدر الوحيد للرقم القومي والكود = السجل الموحد (workers)، مش شيت العميل.
// 1) رقم قومي موجود في السجل → ياخد الكود من السجل.
// 2) رقم قومي مختلف في رقم أو اتنين عن عامل بنفس الاسم في نفس الموقع → ياخد رقم السجل (حصل في الإمداد أكتوبر 2026).
// 3) الرقم في الشيت مش رقم قومي (مثلاً GPID بيبسي للمنسقين) → يدوّر بالاسم في نفس الموقع؛ واحد بس = ياخد رقمه، غير كده الصف مايتحفظش.
async function fixNids() {
  S.fixes = []; S.missing = []; S.banned = []; S.newbies = {}; S.bl = {}; S.shOld = []; S.shErr = ""; S.oldBl = new Set();
  if (S.type === "sharqia") return;   // الشرقية بالكود مش بالرقم القومي
  const sites = [...new Set(Object.values(S.res.days).map(d => d.site))], ws = {};
  sites.forEach(s => ws[s] = []);
  for (let i = 0; i < sites.length; i += 30) {
    const sn = await getDocs(query(collection(db, "workers"), where("site", "in", sites.slice(i, i + 30))));
    sn.forEach(d => { const x = d.data(); if (ws[x.site]) ws[x.site].push({ nid: String(x.nid || ""), name: x.name || "", code: x.code || d.id, status: x.status || "" }); });
  }
  // قايمة الأكواد (العمال القدام): الراجع بياخد كوده القديم، وعلامة البلاك ليست فيها بتتحسب كمان
  const old = {};
  try { const ci = await getDoc(doc(db, "codes_index", "all"));
    Object.entries(ci.data()?.codes || {}).forEach(([c, v]) => { if (v?.[0]) old[String(v[0])] = { code: c, name: v[1] || "", bl: !!v[2] }; }); } catch (er) {}
  S.oldBl = new Set(Object.entries(old).filter(([, v]) => v.bl).map(([n]) => n));
  // السجل كله بالرقم القومي (مش عمال الموقع بس) — نفس اللي السيرفر بيعمله عند الاعتماد:
  // عامل «مشى» وموقعه في السجل فاضي أو موقع تاني بيرجع بكوده، وعامل شغال في موقع تاني بيتكتب كده.
  const whole = {};
  const inRecord = async n => {
    if (!(n in whole)) {
      whole[n] = null;
      try {
        const sn = await getDocs(query(collection(db, "workers"), where("nid", "==", n)));
        const all = sn.docs.map(x => ({ code: x.data().code || x.id, site: x.data().site || "", status: x.data().status || "" }));
        whole[n] = all.find(w => w.status === "شغال") || all[0] || null;
      } catch (er) {}
    }
    return whole[n];
  };
  const pick = {}, miss = {};
  for (const d of Object.values(S.res.days)) {
    const list = ws[d.site] || [];
    const byNid = new Map(list.filter(w => w.nid).sort((a, b) => (a.status === "شغال") - (b.status === "شغال")).map(w => [w.nid, w]));   // رقم قومي على سجلين: الشغال بيكسب
    for (const [k, e] of Object.entries(d.entries)) {
      const n = String(e.nid || ""), raw = String(e.code || k);
      const rec = n && byNid.get(n);
      if (rec) { if (rec.code) e.code = rec.code; continue; }
      const key = d.site + "|" + (n || raw);
      if (!(key in pick)) {
        let near;
        if (n) near = nearWorkers(n, e.name, list);
        else {
          const same = list.filter(w => w.nid && sameName(e.name, w.name));
          const act = same.filter(w => w.status === "شغال");
          near = act.length ? act : same;
        }
        pick[key] = near.length === 1 ? near[0] : null;
        if (pick[key]) S.fixes.push({ site: d.site, name: e.name, from: n || raw, to: pick[key].nid, code: pick[key].code || "", pname: pick[key].name });
      }
      const w = pick[key];
      if (!w) {
        if (n) {   // رقم قومي سليم ومش في السجل: بلاك ليست = مايترفعش، غير كده عامل جديد يروح لـ HR
          if (!(n in S.bl)) {
            S.bl[n] = old[n]?.bl ? "بلاك ليست (قايمة الأكواد)" : null;
            try { const b = await getDoc(doc(db, "blacklist_info", n)); if (b.exists()) S.bl[n] = b.data().reason || "بلاك ليست";
              else if ((await getDoc(doc(db, "blacklist", n))).exists()) S.bl[n] = "بلاك ليست"; } catch (er) {}
          }
          if (S.bl[n] != null) {
            delete d.entries[k];
            if (!miss["bl|" + n]) S.banned.push(miss["bl|" + n] = { site: d.site, name: e.name, nid: n, reason: S.bl[n], old: old[n]?.code || "", days: 0, present: 0 });
            miss["bl|" + n].days++; if (e.s === "P") miss["bl|" + n].present++;
            continue;
          }
          if (!S.newbies[n]) {
            const rec = await inRecord(n);   // السجل الأول، وبعده قايمة الأكواد (زي السيرفر)
            const active = rec && rec.status === "شغال" ? rec : null;
            S.newbies[n] = { site: d.site, name: e.name, nid: n, job: e.pj || e.job, first: d.date, present: 0,
              old: rec && !active ? rec.code : (old[n]?.code || ""), active };
          }
          const nw = S.newbies[n];
          if (d.date < nw.first) nw.first = d.date;
          if (e.s === "P") nw.present++;
          continue;
        }
        delete d.entries[k];   // رقم مش رقم قومي ومش لاقيينه في السجل: مايترفعش
        if (!miss[key]) S.missing.push(miss[key] = { site: d.site, name: e.name, raw, days: 0 });
        miss[key].days++;
        continue;
      }
      delete d.entries[k];
      const twin = d.entries[w.nid]; if (twin && !(e.s === "P" && twin.s !== "P")) continue;   // نفس العامل متسجل بالرقم الصح في نفس اليوم (الحضور بيكسب)
      d.entries[w.nid] = { ...e, nid: w.nid, code: w.code || w.nid, nid_from: n || raw };
    }
  }
}
// ===== الشرقية: ملفين على نفس الأيام =====
// الشرقية 1 (16→15) والشرقية 2 (شهر ميلادي) موقع واحد على البوابة وكل مجموعة ليها ملف، فاليوم الواحد بييجي من ملفين.
// الملف بيبدّل حضور مجموعته بس في اليوم، وحضور المجموعة التانية بيفضل زي ما هو. قبل كده اليوم كله كان بيتكتب من جديد،
// فرفع ملف الشرقية 1 يوم 25/11/2026 مسح حضور الشرقية 2 من 16/10 لـ 15/11.
// grp = { كود البوابة: "1" | "2" } من السجل. مجموعة الملف = مجموعة أغلب عماله اللي في السجل ("" لو ولا واحد في السجل).
function fileGroup(days, grp) {
  const n = { 1: new Set(), 2: new Set() };
  for (const d of days) for (const [k, e] of Object.entries(d.entries)) { const g = grp[String(e.code || k)]; if (g) n[g].add(k); }
  return !n[1].size && !n[2].size ? "" : n[1].size > n[2].size ? "1" : "2";
}
// old = سطور اليوم المتسجل (أو undefined)، fresh = سطور الملف، G = مجموعة الملف. بيرجع { entries, kept }
// كل سطر بيتحفظ عليه g (مجموعته) عشان اللي مش في السجل يتعرف بعد كده جه مع أنهي ملف.
function mergeSharqiaDay(old, fresh, grp, G) {
  const out = {}; let kept = 0;
  const gOf = (k, e) => grp[String(e.code || k)] || e.g || "";
  if (old) {
    // سطر قديم مالوش مجموعة (مش في السجل ومن قبل العلامة g): ياخد مجموعة أغلب اليوم القديم
    const c = { 1: 0, 2: 0 }; for (const [k, e] of Object.entries(old)) { const g = gOf(k, e); if (g) c[g]++; }
    const oldMajor = !c[1] && !c[2] ? "" : c[1] > c[2] ? "1" : "2";
    for (const [k, e] of Object.entries(old)) {
      if (k in fresh) continue;                             // موجود في الملف: سطر الملف هو اللي يتحفظ
      const g = gOf(k, e) || oldMajor;
      if (G && g === G) continue;                           // من مجموعة الملف ومش فيه: اتشال من الملف
      out[k] = g && !e.g ? { ...e, g } : e; kept++;         // اللي فاضل بياخد علامته قبل ما اليوم يبقى فيه المجموعتين
    }
  }
  for (const [k, e] of Object.entries(fresh)) { const g = grp[String(e.code || k)] || G; out[k] = g ? { ...e, g } : e; }
  return { entries: out, kept };
}
function selected() {
  const a = $("p-from").value, b = $("p-to").value;
  return Object.entries(S.res.days).filter(([, d]) => d.date >= a && d.date <= b);
}
function renderPreview() {
  const by = {};
  for (const [, d] of selected()) {
    const c = counts(d.entries), x = by[d.site] = by[d.site] || { days: 0, from: d.date, to: d.date, workers: new Set(), p: 0, a: 0, l: 0 };
    x.days++; x.from = d.date < x.from ? d.date : x.from; x.to = d.date > x.to ? d.date : x.to;
    Object.keys(d.entries).forEach(k => x.workers.add(k)); x.p += c.present; x.a += c.absent; x.l += c.leave;
  }
  const rows = Object.entries(by);
  $("p-title").textContent = `2. راجع قبل الحفظ — ${COMPANY_LABEL[S.type]}${S.shG ? " " + S.shG : ""} (${S.fileName})`;
  $("p-sites").innerHTML = rows.length ? rows.map(([s, x]) => `<tr><td>${esc(s)}</td><td class="num">${x.workers.size}</td><td class="num">${x.days}</td><td>${esc(dTxt(x.from))}</td><td>${esc(dTxt(x.to))}</td>
    <td class="num">${Math.round(x.p / x.days)}</td><td class="num">${Math.round(x.a / x.days)}</td><td class="num">${x.l}</td></tr>`).join("")
    : `<tr><td colspan="8" class="muted">مفيش أيام في الفترة دي.</td></tr>`;
  const iss = S.res.issues, fx = S.fixes || [], ms = S.missing || [];
  const bn = S.banned || [], nwAll = Object.values(S.newbies || {}).filter(x => x.present);
  const nw = nwAll.filter(x => !x.sharqia), nsh = nwAll.filter(x => x.sharqia), sho = S.shOld || [];
  const a0 = $("p-from").value, b0 = $("p-to").value, jd = Object.values(S.jobDiff || {}).filter(f => f.last >= a0 && f.first <= b0).sort((x, y) => x.site.localeCompare(y.site) || x.name.localeCompare(y.name));
  const lost = S.res.lost || [];
  renderChecks();
  $("p-issues").innerHTML = (lost.length ? `<div class="msg show err" style="display:block;margin-top:8px;">حاجات في الشيت مش هتترفع (${lost.length}) — صلّحها وارفعه تاني قبل ما تحفظ:<ul style="margin:4px 18px 0 0;padding:0;">${lost.slice(0, 100).map(t => `<li>${esc(t)}</li>`).join("")}</ul></div>` : "")
    + (bn.length ? `<div class="msg show err" style="display:block;margin-top:8px;">${bn.length === 1 ? "عامل واحد في البلاك ليست — حضوره مش هيترفع ومش هيروح لـ HR. بلّغ العميل يوقفه." : `${cnt(bn.length, "عامل")} في البلاك ليست — حضورهم مش هيترفع ومش هيروحوا لـ HR. بلّغ العميل يوقفهم.`}</div>
       <table style="margin-top:6px"><thead><tr><th>الموقع</th><th>الاسم في الشيت</th><th>الرقم القومي</th><th>كوده</th><th>السبب</th><th>أيام حضور</th></tr></thead><tbody>${bn.map(f =>
         `<tr><td>${esc(f.site)}</td><td>${esc(f.name)}</td><td dir="ltr">${esc(f.nid)}</td><td>${esc(f.old)}</td><td>${esc(f.reason)}</td><td class="num">${f.present}</td></tr>`).join("")}</tbody></table>` : "")
    + (nw.length ? `<div class="msg show warn" style="display:block;margin-top:8px;">${cnt(nw.length, "عامل")} مش في السجل — مع الحفظ ${nw.length === 1 ? "هيروح" : "هيروحوا"} لـ HR في «اعتماد الحالات» يراجعوا الاسم والرقم القومي ويكمّلوا التليفون. اللي ليه كود قديم بيرجع بيه، والجديد بياخد كود جديد.</div>
       <table style="margin-top:6px"><thead><tr><th>الموقع</th><th>الاسم في الشيت</th><th>الرقم القومي</th><th>الكود</th><th>الوظيفة</th><th>أول يوم</th><th>أيام حضور</th></tr></thead><tbody>${nw.map(f =>
         `<tr><td>${esc(f.site)}</td><td>${esc(f.name)}</td><td dir="ltr">${esc(f.nid)}</td><td>${f.active ? `شغال في ${esc(f.active.site || "موقع تاني")} — ${esc(f.active.code)}` : f.old ? `راجع — ${esc(f.old)}` : "جديد"}</td><td>${esc(f.job)}</td><td>${esc(dTxt(f.first))}</td><td class="num">${f.present}</td></tr>`).join("")}</tbody></table>` : "")
    + (S.shErr ? `<div class="msg show err" style="display:block;margin-top:8px;">${esc(S.shErr)}</div>` : "")
    + (nsh.length ? `<div class="msg show warn" style="display:block;margin-top:8px;">${cnt(nsh.length, "عامل")} مش في السجل وليهم حضور — مع الحفظ ${nsh.length === 1 ? "هيروح طلب إضافة" : "هيروحوا طلبات إضافة"} لـ HR في «اعتماد الحالات ← طلبات القوة» بكود الشرقية. الـ HR يكمّل الرقم القومي والتليفون ويعتمد، أو يرفعهم في «إضافة عامل جديد» في الاحتياج فيتعتمدوا على طول.</div>
       <table style="margin-top:6px"><thead><tr><th>كود الشرقية</th><th>الاسم</th><th>الرقم القومي</th><th>الوظيفة</th><th>المكان</th><th>أول يوم</th><th>أيام حضور</th></tr></thead><tbody>${nsh.sort((p, q) => p.code.localeCompare(q.code)).map(f =>
         `<tr><td dir="ltr">${esc(f.code)}</td><td>${esc(f.name)}</td><td dir="ltr">${f.nid ? esc(f.nid) + " <span class='muted'>(Drive)</span>" : "—"}</td><td>${esc(f.job)}</td><td>${esc(f.loc)}</td><td>${esc(dTxt(f.day1))}${f.day1 !== f.first ? ` <span class="muted">(أول حضور ${esc(dTxt(f.first))})</span>` : ""}</td><td class="num">${f.present}</td></tr>`).join("")}</tbody></table>` : "")
    + (sho.length ? `<p class="muted" style="margin-top:6px;">و${cnt(sho.length, "عامل")} مش في السجل بس عليهم طلب إضافة قبل كده (مستني أو اتكوّد، أو اترفض ومالهمش حضور بعده) — مش هيتبعتلهم تاني: ${sho.map(x => esc(x.code)).join("، ")}.</p>` : "")
    + (ms.length ? `<div class="msg show err" style="display:block;margin-top:8px;">${cnt(ms.length, "عامل")} مش هيترفع ${ms.length === 1 ? "حضوره" : "حضورهم"}: الرقم في الشيت مش رقم قومي، ومالقيناش في السجل عامل واحد بنفس الاسم في نفس الموقع. ${ms.length === 1 ? "ضيفه أو صحّح اسمه" : "ضيفهم أو صحّح اسمهم"} في السجل وارفع الشيت تاني.</div>
       <table style="margin-top:6px"><thead><tr><th>الموقع</th><th>الاسم في الشيت</th><th>الرقم في الشيت</th><th>أيام</th></tr></thead><tbody>${ms.map(f =>
         `<tr><td>${esc(f.site)}</td><td>${esc(f.name)}</td><td dir="ltr">${esc(f.raw)}</td><td class="num">${f.days}</td></tr>`).join("")}</tbody></table>` : "")
    + (fx.length ? `<div class="msg show warn" style="display:block;margin-top:8px;">اتصلح الرقم القومي لـ ${cnt(fx.length, "عامل")} من السجل: الرقم في الشيت مش رقم قومي أو مختلف في رقم أو اتنين، فالحضور هيترفع برقم السجل. بلّغ العميل يصلّحه عنده.</div>
       <table style="margin-top:6px"><thead><tr><th>الموقع</th><th>الاسم في الشيت</th><th>الرقم في الشيت</th><th>الرقم في السجل</th><th>الكود</th></tr></thead><tbody>${fx.map(f =>
         `<tr><td>${esc(f.site)}</td><td>${esc(f.name)}</td><td dir="ltr">${esc(dTxt(f.from))}</td><td dir="ltr">${esc(dTxt(f.to))}</td><td>${esc(f.code)}</td></tr>`).join("")}</tbody></table>` : "")
    + (jd.length ? `<div class="msg show info" style="display:block;margin-top:8px;">${cnt(jd.length, "عامل")} وظيفته في شيت العميل غير السجل — ${jd.length === 1 ? "اتسجل" : "اتسجلوا"} بوظيفة السجل (المخطط والبصمة والتقارير بيمشوا عليها). لو السجل هو الغلطان، اعمل طلب تغيير وظيفة، وبعد اعتماده دوس «طابق» تحت.</div>
       <table style="margin-top:6px"><thead><tr><th>الموقع</th><th>الاسم</th><th>الكود</th><th>في الشيت</th><th>في السجل</th><th>الأيام</th></tr></thead><tbody>${jd.map(f =>
         `<tr><td>${esc(f.site)}</td><td>${esc(f.name)}</td><td>${esc(f.code)}</td><td>${esc(f.sheet)}</td><td>${esc(f.rec)}</td><td>${esc(dTxt(f.first))}${f.last !== f.first ? " → " + esc(dTxt(f.last)) : ""} (${f.n})</td></tr>`).join("")}</tbody></table>` : "")
    + (iss.length ? `<details open><summary>${iss.length} ملاحظة على الشيت — راجعها قبل الحفظ (الرمز اللي مش مفهوم خانته مش هتترفع)</summary><ul>${iss.slice(0, 300).map(t => `<li>${esc(t)}</li>`).join("")}</ul></details>` : "");
  $("save").disabled = !rows.length;
  $("preview").classList.remove("hidden");
  renderOver();
}
$("p-from").onchange = renderPreview; $("p-to").onchange = renderPreview;

const cells = n => n === 1 ? "خانة واحدة" : n === 2 ? "خانتين" : n <= 10 ? n + " خانات" : n + " خانة";
// ===== جداول النشرة 2: الراجعين، والخانات اللي من غير طلب، واللي هيتغير عن المحفوظ =====
const rngTxt = dates => CHK.ranges(dates).map(([a, b]) => a === b ? dTxt(a) : `${dTxt(a)} → ${dTxt(b)}`).join("، ");
const MAX_ROWS = 300;
function renderChecks() {
  const R = review(), box = (cls, t) => `<div class="msg show ${cls}" style="display:block;margin-top:8px;">${t}</div>`;
  const bySite = (a, b) => a.site.localeCompare(b.site) || a.name.localeCompare(b.name);
  let h = (S.chkErr || []).map(t => box("err", esc(t))).join("");
  const ret = (S.ret || []).filter(x => retDays(x).length).sort(bySite);
  if (ret.length) h += box("err", `${cnt(ret.length, "عامل")} متسجل «مشى» في السجل وليه حضور في الشيت بعد خروجه. حضوره هيترفع على كوده القديم، ومعاه طلب رجوع للـ HR في «طلبات القوة». لو ماكانش مشي فعلاً أو تاريخ خروجه غلط: برضه ابعت الطلب والـ HR يراجعه، أو شيل العلامة لو الحضور هو اللي غلط.`)
    + `<table style="margin-top:6px" id="t-ret"><thead><tr><th>طلب رجوع</th><th>الموقع</th><th>الاسم</th><th>الكود</th><th>آخر يوم شغل</th><th>السبب</th><th>حضر بعدها</th><th>أيام</th></tr></thead><tbody>${ret.map(x => { const ds = retDays(x);
      return `<tr><td>${x.can ? `<input type="checkbox" data-ret="${esc(x.code)}" ${x.send ? "checked" : ""} aria-label="طلب رجوع ${esc(x.name)}">` : ""}${x.why ? `<span class="muted">${esc(x.why)}</span>` : ""}</td><td>${esc(x.site)}</td><td>${esc(x.name)}</td><td>${esc(x.code)}</td><td style="white-space:nowrap">${x.left ? esc(dTxt(x.left)) : "مش متسجل"}</td><td>${esc(x.rec.left_reason || "")}</td><td style="white-space:nowrap">${CHK.ranges(ds).map(([a, b]) => esc(a === b ? dTxt(a) : `${dTxt(a)} → ${dTxt(b)}`)).join("<br>")}</td><td class="num">${ds.length}</td></tr>`; }).join("")}</tbody></table>`;
  if (R.noReq.length) {
    const n = R.noReq.reduce((t, x) => t + x.cells.length, 0);
    h += box(R.open.length ? "err" : "warn", `${cells(n)} مرضي أو إجازة في الشيت مالهاش طلب على البوابة (${cnt(new Set(R.noReq.map(x => x.site + x.k)).size, "عامل")}). اختار لكل سطر قبل الحفظ. لو اخترت «غياب» والطلب اتسجل بعد كده، التقارير هتعرضه مرضي أو إجازة لوحدها.`)
      + `<div class="row" style="margin-top:6px;"><button type="button" class="btn sec small" data-all="A">الباقي غياب</button><button type="button" class="btn sec small" data-all="K">الباقي زي الشيت</button><span class="muted">${R.open.length ? `فاضل ${cnt(R.open.length, "سطر")} من غير اختيار` : "✓ كل السطور متحددة"}</span></div>`
      + `<table style="margin-top:6px" id="t-req"><thead><tr><th>هيتسجل</th><th>الموقع</th><th>الاسم</th><th>الكود</th><th>في الشيت</th><th>المحفوظ دلوقتي</th><th>الأيام</th></tr></thead><tbody>${R.noReq.sort(bySite).map(x => { const p = pickOf(x), o = (v, t) => `<option value="${v}" ${p === v ? "selected" : ""}>${t}</option>`;
        return `<tr><td><select data-req="${esc(x.key)}" aria-label="${esc(x.name)}">${o("", "— اختار —")}${o("A", "غياب")}${o("K", "زي الشيت")}${x.cells.some(c => c.old) ? o("O", "سيب المحفوظ") : ""}</select></td><td>${esc(x.site)}</td><td>${esc(x.name)}</td><td>${esc(x.code)}</td><td>${x.mark === "م" ? "مرضي" : "إجازة"}${x.rejected ? ` <b style="color:#a32d2d">(طلبه مرفوض)</b>` : ""}</td><td>${esc([...x.was].join("، ") || "—")}</td><td>${esc(rngTxt(x.cells.map(c => c.date)))} (${x.cells.length})</td></tr>`; }).join("")}</tbody></table>`;
  }
  if (R.diff.length) h += box("warn", `${cells(R.diff.reduce((t, x) => t + x.cells.length, 0))} هتتغير عن الحضور المحفوظ (${cnt(new Set(R.diff.map(x => x.site + x.k)).size, "عامل")}). علّم على اللي عاوزه يفضل زي المحفوظ.`)
    + `<table style="margin-top:6px" id="t-diff"><thead><tr><th>سيب المحفوظ</th><th>الموقع</th><th>الاسم</th><th>الكود</th><th>المحفوظ</th><th>هيبقى</th><th>الأيام</th></tr></thead><tbody>${R.diff.sort(bySite).slice(0, MAX_ROWS).map(x => `<tr><td><input type="checkbox" data-keep="${esc(x.key)}" ${S.pick[x.key] === "O" ? "checked" : ""} aria-label="سيب المحفوظ ${esc(x.name)}"></td><td>${esc(x.site)}</td><td>${esc(x.name)}</td><td>${esc(x.code)}</td><td>${esc(x.was)}</td><td>${esc(x.now)}</td><td>${esc(rngTxt(x.dates))} (${x.cells.length})</td></tr>`).join("")}</tbody></table>${R.diff.length > MAX_ROWS ? `<p class="muted">و${cnt(R.diff.length - MAX_ROWS, "سطر")} كمان — ضيّق الفترة عشان تشوفهم.</p>` : ""}`;
  if (R.added) h += `<p class="muted" style="margin-top:6px;">و${cells(R.added)} جديدة في أيام متسجلة قبل كده (العامل ماكانش في اليوم).</p>`;
  $("p-check").innerHTML = h;
}
$("p-check").addEventListener("change", ev => {
  const t = ev.target;
  if (t.dataset.ret) { const x = S.ret.find(r => r.code === t.dataset.ret); if (x) x.send = t.checked; return; }
  if (t.dataset.req) { S.pick[t.dataset.req] = t.value; return renderChecks(); }
  if (t.dataset.keep) S.pick[t.dataset.keep] = t.checked ? "O" : "";
});
$("p-check").addEventListener("click", ev => {
  const v = ev.target.dataset?.all; if (!v) return;
  review().open.forEach(x => S.pick[x.key] = v); renderChecks();
});

// ===== المخطط: شيبسي ثابت، الإمداد من مخطط بيبسي (نفس حساب صفحة الاحتياج)، الشرقية مالهاش مخطط =====
// الحساب نفسه في shared.js. بيانات الشهر بتتحمّل مرة واحدة، والنتيجة متخزنة لكل يوم.
const PLAN = { cache: {}, base: undefined, month: null };
async function pepsiPlan(date) {          // {site: {job: n}} ليوم معين
  if (PLAN.cache[date]) return PLAN.cache[date];
  const month = date.slice(0, 7);
  try {
    if (PLAN.month !== month) { PLAN.base = await fetchPlanBase(month); PLAN.month = month; }
    return (PLAN.cache[date] = planBySite(PLAN.base, date));
  } catch (e) { return (PLAN.cache[date] = {}); }
}
async function overPlan(list) {
  if (S.type === "sharqia") return { rows: [], note: "الشرقية مالهاش مخطط — الأعداد زي ما هي في الشيت." };
  const rows = [];
  for (const [, d] of list) {
    const plan0 = S.type === "chipsy" ? CHIPSY_PLAN[d.site] || {} : (await pepsiPlan(d.date))[d.site] || {};
    const n = {};
    Object.values(d.entries).forEach(e => { if (countsForPlan(e, S.type)) n[e.pj] = (n[e.pj] || 0) + 1; });
    const plan = alignPlan(plan0, Object.keys(n));   // توحيد إملاء الوظيفة
    Object.entries(n).forEach(([job, c]) => { if (plan[job] != null && c > plan[job]) rows.push({ date: d.date, site: d.site, job, c, plan: plan[job] }); });
  }
  return { rows: rows.sort((a, b) => a.date.localeCompare(b.date) || a.site.localeCompare(b.site)),
    note: S.type === "chipsy" ? "مخطط شيبسي الثابت (HC CFI)." : "مخطط بيبسي الحالي على البوابة (الإمداد)." };
}
async function renderOver() {
  const el = $("p-over"); el.innerHTML = `<p class="muted" style="margin-top:8px;">بيقارن بالمخطط...</p>`;
  const { rows, note } = await overPlan(selected());
  const a = $("p-from").value, b = $("p-to").value, tr = (S.trim || []).filter(t => t.date >= a && t.date <= b);
  const trimHtml = tr.length ? `<div class="msg show info" style="display:block;margin-top:8px;">في ${tr.length} حضور زيادة عن المخطط — البوابة شالتهم من العدد (اليومية الأول، وبعدين البديل، وبعدين آخر حد اتعيّن). هيتسجلوا «ز» = زيادة مش محسوبة.</div>
       <table style="margin-top:6px"><thead><tr><th>اليوم</th><th>الموقع</th><th>سطر المخطط</th><th>الاسم</th><th>النوع</th><th>الحاضرين / المخطط</th></tr></thead><tbody>${tr.map(t => `<tr><td>${esc(dTxt(t.date))}</td><td>${esc(t.site)}</td><td>${esc(t.job)}</td><td>${esc(t.name)}</td><td>${esc(t.type)}</td><td class="num">${t.n} / ${t.plan}</td></tr>`).join("")}</tbody></table>` : "";
  el.innerHTML = trimHtml + (rows.length
    ? `<div class="msg show warn" style="display:block">في ${rows.length} يوم/وظيفة الحاضرين فيهم أكتر من المخطط (${note}) — تنبيه بس، الحفظ مسموح.</div>
       <table style="margin-top:6px"><thead><tr><th>اليوم</th><th>الموقع</th><th>الوظيفة</th><th>الحاضرين</th><th>المخطط</th><th>الزيادة</th></tr></thead><tbody>${rows.map(r => `<tr><td>${esc(dTxt(r.date))}</td><td>${esc(r.site)}</td><td>${esc(r.job)}</td><td class="num">${r.c}</td><td class="num">${r.plan}</td><td class="num" style="color:#a32d2d">+${r.c - r.plan}</td></tr>`).join("")}</tbody></table>`
    : `<p class="muted" style="margin-top:8px;">✓ مفيش يوم الحاضرين فيه زادوا عن المخطط. ${note}</p>`);
}

// أيام موقع في فترة بس (بدل كل أيام الموقع من البداية) — محتاج index على att_days: site + date.
// لو الـ index لسه مااتعملش، بيرجع للطريقة القديمة عشان الصفحة متقفش.
async function siteDays(site, from, to) {
  try {
    const sn = await getDocs(query(collection(db, "att_days"), where("site", "==", site), where("date", ">=", from), where("date", "<=", to)));
    return sn.docs;
  } catch (e) {
    if (e.code !== "failed-precondition") throw e;
    console.warn("att_days محتاج index (site + date):", e.message);
    const sn = await getDocs(query(collection(db, "att_days"), where("site", "==", site)));
    return sn.docs.filter(d => { const x = d.data().date || ""; return x >= from && x <= to; });
  }
}
$("save").onclick = async () => {
  const list = selected(); if (!list.length) return;
  const R = review();
  if (R.open.length) { $("t-req")?.scrollIntoView({ block: "center" }); return show($("s-msg"), "err", `في ${cnt(R.open.length, "سطر")} مرضي أو إجازة من غير طلب، ولسه ماخترتش هيتسجلوا إيه. اختار من الجدول الأول.`); }
  const sites = [...new Set(list.map(([, d]) => d.site))];
  const sh = S.type === "sharqia", G = sh ? S.shG : "";
  const keepTxt = !sh ? "الأيام اللي اترفعت قبل كده هتتحدث بالملف ده."
    : G ? `ده ملف الشرقية ${G}: حضور الشرقية ${G} في الأيام دي هيتحدث بالملف، وحضور الشرقية ${G === "1" ? "2" : "1"} المتسجل فيها هيفضل زي ما هو.`
    : "مفيش عامل من الملف في السجل، فمجموعته مش معروفة: سطور الملف هتتحدث، وأي حضور تاني متسجل في نفس الأيام هيفضل زي ما هو.";
  const nCells = l => l.reduce((t, x) => t + x.cells.length, 0), backs = (S.ret || []).filter(x => x.send && retDays(x).length);
  const absN = nCells(R.noReq.filter(x => pickOf(x) === "A")), asIs = nCells(R.noReq.filter(x => pickOf(x) === "K")), keepN = nCells(R.diff.filter(x => S.pick[x.key] === "O")), chgN = nCells(R.diff) - keepN;
  const chkTxt = [...(S.chkErr || []).map(t => "⚠️ " + t), backs.length && `${cnt(backs.length, "طلب")} رجوع هيتبعت للـ HR.`, absN && `${cells(absN)} من غير طلب هتتسجل غياب.`, asIs && `${cells(asIs)} من غير طلب هتتسجل زي الشيت.`,
    chgN && `${cells(chgN)} هتتغير عن المحفوظ.`, keepN && `${cells(keepN)} هتفضل زي المحفوظ.`].filter(Boolean).map(t => "\n" + t).join("");
  if (!await ask(`حفظ ${cnt(list.length, "يوم")} حضور (${sites.join("، ")}) كمعتمد؟\n${keepTxt}${chkTxt}`, { ok: "احفظ" })) return;
  $("save").disabled = true; show($("s-msg"), "info", "بيحفظ...");
  try {
    let moved = false;   // الحضور المحفوظ اتعدّل من ساعة ما الملف اتفتح (حد صلّح خانة أو رفع ملف تاني)
    // أمان: منكتبش فوق يوم متسجل من الكشوف المصورة
    for (const s of sites) {
      const ds = list.filter(([, d]) => d.site === s).map(([, d]) => d.date).sort();
      const found = await siteDays(s, ds[0], ds[ds.length - 1]);
      const photo = found.filter(d => d.data().source !== "excel" && list.some(([k]) => k === d.id));
      if (photo.length) throw new Error(`فيه ${cnt(photo.length, "يوم")} في ${s} ${photo.length === 1 ? "متسجل" : "متسجلين"} من الكشوف المصورة — مش هكتب فوقه.`);
      const now = Object.fromEntries(found.map(d => [d.id, d.data().entries || {}]));
      for (const [k, d] of list) if (d.site === s && CHK.stable(now[k]) !== CHK.stable(S.old[k])) { moved = true; if (now[k]) S.old[k] = now[k]; else delete S.old[k]; }
    }
    if (moved) { S.chkErr = S.chkErr.filter(t => !t.startsWith("الحضور المحفوظ")); renderPreview(); throw new Error("الحضور المحفوظ اتغيّر من ساعة ما فتحت الملف. الجداول اتحدّثت: راجعها ودوس «احفظ» تاني."); }
    const u = auth.currentUser;
    for (let i = 0; i < list.length; i += 20) {   // يوم الشرقية كبير، فالدفعات صغيرة
      const b = writeBatch(db);
      list.slice(i, i + 20).forEach(([k, d]) => {
        const entries = R.final[k], c = counts(entries);
        b.set(doc(db, "att_days", k), { site: d.site, date: d.date, entries,
          counts: { present: c.present, absent: c.absent, leave: c.leave, total: c.total },
          source: "excel", company: S.type, file: S.fileName, status: "approved",
          uploaded_by: u.uid, uploaded_email: actorEmail(u), uploaded_at: serverTimestamp(),
          approved_by: u.uid, approved_email: actorEmail(u), approved_at: serverTimestamp() });
      });
      await b.commit();
      list.slice(i, i + 20).forEach(([k]) => S.old[k] = JSON.parse(JSON.stringify(R.final[k])));   // المحفوظ بقى ده
      show($("s-msg"), "info", `اتحفظ ${Math.min(i + 20, list.length)} من ${list.length}...`);
    }
    // العمال الجداد (مش في السجل ومش بلاك ليست) → طلب إضافة لـ HR، مرة واحدة بس لكل رقم قومي:
    // لو عليه طلب إضافة مفتوح في أي موقع (مستني / فيه خطأ / اتعتمد / اترد) مابيتبعتش تاني (force.js — محمود 6-12)
    let sent = 0, back = 0, hrErr = "";
    const F = { db, collection, query, where, getDocs, getDoc, doc, updateDoc, serverTimestamp };
    const a = $("p-from").value, z = $("p-to").value;
    let shNow = null;   // الشرقية: طلبات القوة من جديد وقت الحفظ (عشان رفع نفس الشيت مرتين مايكررش الطلب)
    try { for (const w of Object.values(S.newbies || {})) {
      if (!w.present || w.first > z) continue;
      if (w.sharqia) {
        shNow = shNow || await FORCE.sharqiaHires(FDB);
        if (!FORCE.sharqiaHireDecision(shNow[w.code], w.days).send) continue;
        if (w.nid && await FORCE.openHire(F, w.nid, S.scoped)) continue;
        await addDoc(collection(db, "worker_events"), FORCE.hireExcelEvent(FORCE.actorOf(u, actorEmail(u), serverTimestamp()),
          { branch: FORCE.SHARQIA_BRANCH, site: w.loc || FORCE.SHARQIA_BRANCH, file: S.fileName, company: "sharqia", name: w.name, nid: w.nid,
            job: w.job || "", first_day: w.day1, portal_code: w.code }));
        (shNow[w.code] = shNow[w.code] || []).push({ status: "pending" });
        sent++;
        continue;
      }
      if (await FORCE.openHire(F, w.nid, S.scoped)) continue;
      await addDoc(collection(db, "worker_events"), FORCE.hireExcelEvent(FORCE.actorOf(u, actorEmail(u), serverTimestamp()),
        { branch: w.site, file: S.fileName, company: S.type, name: w.name, nid: w.nid, job: w.job, first_day: w.first < a ? a : w.first }));
      sent++;
    }
    // الراجعين من «مشى»: الطلبات بتتقري من جديد وقت الحفظ (رفع نفس الشيت مرتين مايكررش الطلب)
    for (const x of backs) {
      const ds = retDays(x), dec = FORCE.returnDecision(await FORCE.returnHires(FDB, x.nid, sh ? String(x.rec.portal_code || "") : ""), ds, x.left);
      if (dec.send) { await addDoc(collection(db, "worker_events"), returnEvent(FORCE.actorOf(u, actorEmail(u), serverTimestamp()), x, ds)); back++; }
      Object.assign(x, { send: false, can: false, why: dec.send ? "اتبعت للـ HR" : dec.open ? openTxt(dec.open) : "ماتبعتش: طلبه اترفض ومحضرش بعدها" });
    } } catch (er) { hrErr = er.code === "permission-denied" ? "مش مسموح للحساب ده — لو اتكررت كلّم الإدارة." : er.message; }
    show($("s-msg"), hrErr ? "warn" : "ok", `اتحفظ ${cnt(list.length, "يوم")} ✓ — تقدر تشوفهم في تقارير الحضور.` + (R.kept ? ` الحضور التاني المتسجل في ${cnt(R.kept, "يوم")} منهم فضل زي ما هو.` : "") + (sent ? ` واتبعت ${cnt(sent, "عامل")} ${sent === 1 ? "جديد" : "جداد"} لـ HR.` : "") + (back ? ` و${cnt(back, "طلب")} رجوع لـ HR.` : "")
      + (hrErr ? ` بس طلبات العمال (الجداد أو الراجعين) لـ HR ماتبعتتش كلها: ${hrErr}. دوس «احفظ» تاني: اللي اتبعت مش هيتكرر.` : ""));
    renderPreview();
  } catch (e) {
    show($("s-msg"), "err", "ماتحفظش: " + (e.code === "permission-denied" ? "مش مسموح للحساب ده — لو اتكررت كلّم الإدارة." : e.message));
  }
  $("save").disabled = false;
};

// ===== مطابقة وظايف الحضور اللي اترفع قبل كده بالسجل (الإمداد وشيبسي) =====
// بعد اعتماد تغيير وظيفة متأخر (مثلاً اتعتمد يوم 16 والتغيير من أول الشهر)، أو للأيام اللي اترفعت قبل ما الرفع ياخد الوظيفة من السجل.
// بيعدّل وظيفة العامل في الأيام بس (job / pj) — الحالة والعدد ماتتغيرش.
let JSYNC = [];
const lastDay = ym => { const d = new Date(ym + "-01T00:00"); d.setMonth(d.getMonth() + 1); d.setDate(0); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
$("j-scan").onclick = async () => {
  JSYNC = []; $("j-go").disabled = true; $("j-out").innerHTML = "";
  const ym = $("j-month").value; if (!ym) return show($("j-msg"), "err", "اختار الشهر الأول.");
  const from = ym + "-01", to = lastDay(ym), sites = [...SITES.emdad, ...SITES.chipsy];
  show($("j-msg"), "info", "بيقرا الحضور والسجل...");
  try {
    const recs = {};
    for (let i = 0; i < sites.length; i += 30)
      (await getDocs(query(collection(db, "workers"), where("site", "in", sites.slice(i, i + 30))))).forEach(d => recs[d.id] = { code: d.id, ...d.data() });
    const recOf = async c => { if (!(c in recs)) { recs[c] = null; try { const x = await getDoc(doc(db, "workers", c)); if (x.exists()) recs[c] = { code: c, ...x.data() }; } catch (er) {} } return recs[c]; };
    const real = {}; let shown = 0;
    for (const s of sites) for (const ds of await siteDays(s, from, to)) {
      const x = ds.data(); if (x.source !== "excel") continue;
      const company = SITES.chipsy.includes(s) ? "chipsy" : "emdad", changes = [];
      for (const [k, e] of Object.entries(x.entries || {})) {
        const c = String(e.code || k); if (!/^T\d+$/.test(c)) continue;
        const r = await recOf(c); const rj = jobOn(r, x.date); if (!rj) continue;
        const npj = pjFromRecord(company, s, rj, e);
        if (e.job === rj && (e.pj || "") === (npj || "")) continue;
        let rk = null;
        if (!sameJob(e.pj || e.job, npj)) {
          rk = s + "|" + c + "|" + (e.pj || e.job) + "|" + rj;
          const f = real[rk] = real[rk] || { rk, site: s, name: e.name || r.name || "", code: c, was: e.pj || e.job, now: rj, first: x.date, last: x.date, n: 0 };
          f.n++; if (x.date < f.first) f.first = x.date; if (x.date > f.last) f.last = x.date;
        } else shown++;
        changes.push({ k, rk, e: { ...e, job: rj, pj: npj, ...(e.job_sheet || e.job === rj ? {} : { job_sheet: e.job }) } });
      }
      if (changes.length) JSYNC.push({ id: ds.id, entries: x.entries || {}, changes });
    }
    const rl = Object.values(real).sort((a, b) => a.site.localeCompare(b.site) || a.name.localeCompare(b.name));
    if (!JSYNC.length) return show($("j-msg"), "ok", `✓ وظايف حضور ${ym} مطابقة للسجل.`);
    // الوظيفة اللي هتتغير فعلاً: علامة لكل عامل — شيلها لو السجل هو الغلطان (اعمل طلب تغيير وظيفة الأول وطابق بعد اعتماده)
    $("j-out").innerHTML = rl.length ? `<table style="margin-top:6px"><thead><tr><th>طابق</th><th>الموقع</th><th>الاسم</th><th>الكود</th><th>متسجل</th><th>هيبقى (السجل)</th><th>الأيام</th></tr></thead><tbody>${rl.map((f, i) =>
      `<tr><td><input type="checkbox" data-jrk="${i}" checked aria-label="طابق ${esc(f.name)}"></td><td>${esc(f.site)}</td><td>${esc(f.name)}</td><td>${esc(f.code)}</td><td>${esc(f.was)}</td><td>${esc(f.now)}</td><td>${esc(dTxt(f.first))}${f.last !== f.first ? " → " + esc(dTxt(f.last)) : ""} (${f.n})</td></tr>`).join("")}</tbody></table>` : "";
    JSYNC.rl = rl;
    show($("j-msg"), "info", `${cnt(JSYNC.length, "يوم")} هيتعدّل: ${rl.length ? cnt(rl.length, "عامل") + " وظيفته هتتغير (الجدول — شيل العلامة لو السجل هو الغلطان)" : "مفيش وظيفة هتتغير"}${shown ? ` — و${cells(shown)} الوظيفة نفسها بس اسمها هيتكتب زي السجل (بدل الإنجليزي)` : ""}. راجع ودوس «طابق».`);
    $("j-go").disabled = false;
  } catch (e) { show($("j-msg"), "err", "مش قادر أقرا: " + e.message); }
};
$("j-go").onclick = async () => {
  const off = new Set([...document.querySelectorAll("[data-jrk]")].filter(c => !c.checked).map(c => JSYNC.rl[+c.dataset.jrk].rk));
  const todo = JSYNC.map(x => {
    const ch = x.changes.filter(c => !c.rk || !off.has(c.rk)); if (!ch.length) return null;
    const entries = { ...x.entries }; ch.forEach(c => entries[c.k] = c.e); return { id: x.id, entries };
  }).filter(Boolean);
  if (!todo.length) return show($("j-msg"), "info", "مفيش حاجة هتتعدّل.");
  if (!await ask(`تعدّل وظايف ${cnt(todo.length, "يوم")} حضور على السجل؟` + (off.size ? `\n(${cnt(off.size, "عامل")} مش هيتعدّل)` : ""), { ok: "طابق" })) return;
  $("j-go").disabled = true; let n = 0;
  try {
    for (let i = 0; i < todo.length; i += 20) {
      const b = writeBatch(db);
      todo.slice(i, i + 20).forEach(x => b.update(doc(db, "att_days", x.id), { entries: x.entries }));
      await b.commit(); n += Math.min(20, todo.length - i);
    }
    show($("j-msg"), "ok", `اتعدّل ${cnt(n, "يوم")} ✓`); JSYNC = []; $("j-out").innerHTML = "";
  } catch (e) { show($("j-msg"), "err", `اتعدّل ${n} ووقف: ` + (e.code === "permission-denied" ? "مش مسموح للحساب ده." : e.message)); }
};
