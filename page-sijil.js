// page-sijil.js — سكريبت صفحة sijil.html (اتنقل من جوه الصفحة لملف لوحده عشان الـ CSP تمنع أي سكريبت مكتوب جوه الـ HTML)
import { dTxt, db, auth, enDigits, actorEmail, wireStaffLogin, esc, collection, doc, getDoc, getDocs, query, where, Timestamp, writeBatch, updateDoc, serverTimestamp, onAuthStateChanged, canOpen, ask, SUP_SITES } from './shared.js?v=20261126a';
import * as FORCE from './force.js?v=20261231d';   // طلبات القوة (الخطوة 6)
const $ = id => document.getElementById(id);
function show(el, t, x) { el.className = "msg show " + t; el.textContent = x; }
const fmt = n => Number(n).toLocaleString("en-US");   // أرقام إنجليزي في كل البوابة
const arNorm = s => String(s ?? "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/\s+/g, " ").trim();
const SHARQIA = "الشرقية للدخان";

// ===== البيانات =====
// السجل كله بيتقري مرة، وبعدها التحديثات بس (updated_at) — محفوظ في المتصفح عشان القراية ماتتكررش كل مرة
const S = { all: new Map(), scoped: null, role: null };
// نسخة السجل في المتصفح (عشان مانقراش آلاف العمال من Firestore كل مرة): لكل حساب لوحده، وبتتمسح مع الخروج
// أو لما الصفحة تتفتح من غير دخول، أو لما التاب يتقفل (sessionStorage) — عشان الأرقام القومية والتليفونات ماتفضلش على جهاز حد خرج
const CACHE_PREFIX = "sijil_v1";
// أ13 و ب5: النسخة بتتحمّل كاملة من جديد كل يوم (التحديث الجزئى بيجيب اللى اتغيّر بس، فاللى اتمسح أو اتعدّل
// من غير updated_at كان بيفضل بالقديم)، وزرار «تحديث» = تحميل كامل. كانت 7 أيام والوقت بيتجدد مع كل فتح
const CACHE_MAX_MS = 864e5;
const cacheKey = () => CACHE_PREFIX + "_" + (auth.currentUser?.uid || "");
// 1-12-2026 (مراجعة الأمان): النسخة بقت في sessionStorage — بتفضل مع تحديث الصفحة (F5) في نفس التاب بس،
// وبتتمسح أول ما التاب أو المتصفح يتقفل، بدل ما السجل كله (أرقام قومية وتليفونات) يفضل على الجهاز لحد 24 ساعة.
// التمن: تاب جديد = تحميل كامل للسجل من Firestore.
const STORE = (() => { try { return window.sessionStorage; } catch (e) { return null; } })();
function purgeCache() {
  for (const st of [STORE, (() => { try { return localStorage; } catch (e) { return null; } })()]) {
    try { if (st) Object.keys(st).filter(k => k.startsWith(CACHE_PREFIX)).forEach(k => st.removeItem(k)); } catch (e) {}
  }
}
// النسخ القديمة اللى كانت في localStorage: تتمسح أول ما الصفحة تتفتح
try { Object.keys(localStorage).filter(k => k.startsWith(CACHE_PREFIX)).forEach(k => localStorage.removeItem(k)); } catch (e) {}
const FIELDS = ["code", "portal_code", "nid", "name", "phone", "birth", "company", "group", "site", "job", "type", "status",
  "hire_date", "left_date", "left_reason", "blacklist", "todo"];
function slim(d) {
  const x = d.data(), o = { id: d.id };
  for (const k of FIELDS) if (x[k] != null && x[k] !== "") o[k] = x[k];
  o.s = { state: x.social?.state || "", no: x.social?.no || "", since: x.social?.since || "", out: x.social?.out || "", job: x.social?.job || "" };
  o.h = { eligible: x.health?.eligible !== false, state: x.health?.state || "", crt: x.health?.crt || "", since: x.health?.since || "", deleted: x.health?.deleted || "" };
  o.u = x.updated_at?.toMillis?.() || 0;
  return o;
}
function loadCache() {
  try { const c = JSON.parse(STORE?.getItem(cacheKey()) || "null"); if (c && c.v === 2 && Date.now() - (c.full_at || 0) < CACHE_MAX_MS) return c; } catch (e) {}
  return null;
}
function saveCache(maxU, fullAt) {
  try { STORE?.setItem(cacheKey(), JSON.stringify({ v: 2, at: Date.now(), full_at: fullAt, maxU, rows: [...S.all.values()] })); } catch (e) {}   // لو المساحة مش كفاية: من غير حفظ
}
async function load(full) {
  show($("msg"), "info", "بيحمّل السجل…");
  const c = collection(db, "workers");
  try {
    if (S.scoped) {
      // HR / محاسب بفروع: فروعه بس (الـ Rules بتطلب الفلتر ده)، ومن غير حفظ في المتصفح
      const qs = [];
      for (let i = 0; i < S.scoped.length; i += 30) qs.push(query(c, where("site", "in", S.scoped.slice(i, i + 30))));
      if (S.scoped.includes(SHARQIA)) qs.push(query(c, where("company", "==", "الشرقية")));
      S.all.clear();
      for (const q of qs) (await getDocs(q)).forEach(d => S.all.set(d.id, slim(d)));
    } else {
      const cache = full ? null : loadCache();
      let maxU = 0;
      // تحميل كامل: من الصفر (اللى اتمسح من السجل مايفضلش ظاهر من التحميل اللى قبله)
      S.all = cache ? new Map(cache.rows.map(r => [r.id, r])) : new Map();
      if (cache) maxU = cache.maxU || 0;
      const snap = await getDocs(maxU ? query(c, where("updated_at", ">", Timestamp.fromMillis(maxU))) : c);
      snap.forEach(d => { const r = slim(d); S.all.set(d.id, r); if (r.u > maxU) maxU = r.u; });
      saveCache(maxU, cache ? cache.full_at : Date.now());
      $("sync").textContent = (cache ? `اتحدّث ${fmt(snap.size)} من آخر مرة` : `اتحمّل ${fmt(snap.size)}`) + " — " + dTxt(new Date(), { time: true });
    }
    $("msg").className = "msg";
  } catch (err) { show($("msg"), "err", "مش قادر أقرا السجل: " + (err.code === "permission-denied" ? "مش مسموح للحساب ده." : err.message)); }
  fillFilters(); render();
}

// ===== الحالات =====
const BASIC = r => !["يومية", "بديل راحات"].includes(r.type);
const socOk = r => r.s.state === "مؤمن";
const socNA = r => r.s.state === "مش مستحق" || !BASIC(r);
const hlOk = r => r.h.state === "مؤمن";
const hlNA = r => !r.h.eligible;
const socTxt = r => socOk(r) ? "مؤمن" : socNA(r) ? "مش مستحق" : (r.s.state === "خرج" ? "خرج" : "مش مؤمن");
const hlTxt = r => hlOk(r) ? (hlNA(r) ? "مؤمن (مش مستحق)" : "مؤمن") : hlNA(r) ? "مش مستحق" : (r.h.state === "تم الخروج" ? "اتحذف" : "مش مؤمن");
const cls = t => /^مؤمن$/.test(t) ? "st-ok" : /مش مستحق/.test(t) ? "st-na" : "st-no";
const active = r => r.status === "شغال";
const blank = v => !String(v ?? "").trim();
const noJob = r => active(r) && socOk(r) && blank(r.s.job);   // الوظيفة المكتوبة في س1 (ممكن تختلف عن الفعلية) لسه مش متسجلة

// التقارير السريعة: اسم + شرط + الفلاتر اللي بتتحط
const TILES = [
  { t: "شغالين", f: r => active(r), set: { st: "شغال", soc: "", hl: "" } },
  { t: "شغال ومؤمن اجتماعي وصحي", f: r => active(r) && socOk(r) && hlOk(r), set: { st: "شغال", soc: "مؤمن", hl: "مؤمن" } },
  { t: "شغال ومؤمن اجتماعي بس", f: r => active(r) && socOk(r) && !hlOk(r), set: { st: "شغال", soc: "مؤمن", hl: "nohl" } },
  { t: "شغال ومش مؤمن اجتماعي (ومستحق)", f: r => active(r) && !socOk(r) && !socNA(r), set: { st: "شغال", soc: "no", hl: "" } },
  { t: "شغال ومش مؤمن صحي (ومستحق)", f: r => active(r) && !hlOk(r) && !hlNA(r), set: { st: "شغال", soc: "", hl: "no" } },
  { t: "شغال ومش مؤمن خالص (ومستحق)", f: r => active(r) && !socOk(r) && !socNA(r) && !hlOk(r), set: { st: "شغال", soc: "no", hl: "nohl" } },
  { t: "مؤمن صحي ومش مستحق (محتاج حذف)", f: r => active(r) && hlOk(r) && hlNA(r), set: { st: "شغال", soc: "", hl: "oknna" } },
  { t: "مشى ولسه مؤمن (محتاج حذف)", f: r => !active(r) && (socOk(r) || hlOk(r)), set: { st: "مشى", soc: "", hl: "", any: true } },
  { t: "مشى ولسه مؤمن اجتماعي", f: r => !active(r) && socOk(r), set: { st: "مشى", soc: "مؤمن", hl: "" } },
  { t: "مشى ولسه مؤمن صحي", f: r => !active(r) && hlOk(r), set: { st: "مشى", soc: "", hl: "مؤمن" } },
  { t: "مؤمن صحي وشغال ومالوش كارنيه", key: "nocard", f: r => active(r) && hlOk(r) && NC.codes.has(r.id) && !NC.up.has(r.portal_code) && !NC.up.has(r.code), set: { st: "شغال", soc: "", hl: "مؤمن" } },
  // نفس شروط الكروت التلاتة في التقرير الأسبوعي (weekly_record_gaps)
  { t: "شغالين من غير تاريخ تعيين", key: "nohire", f: r => active(r) && blank(r.hire_date), set: { st: "شغال", soc: "", hl: "" } },
  { t: "شغالين من غير رقم تليفون", key: "nophone", f: r => active(r) && blank(r.phone), set: { st: "شغال", soc: "", hl: "" } },
  { t: "مؤمن اجتماعي من غير وظيفة تأمينية", key: "nojob", f: r => noJob(r), set: { st: "شغال", soc: "مؤمن", hl: "" } },
  { t: "مؤمن اجتماعي من غير رقم تأميني", key: "nosno", f: r => active(r) && socOk(r) && blank(r.s.no), set: { st: "شغال", soc: "مؤمن", hl: "" } },
];
// اللي مالهمش كارنيه: السيرفر بيحسبهم مع التقرير الأسبوعي (daily_report.py — الـ Rules قافلة قايمة الكارنيهات على كل الحسابات)،
// والصفحة بتشيل منهم اللي كارنيهه اترفع بعد الحساب (card_uploads). التقرير مابيظهرش غير لما القايمة تتقري
const NC = { codes: new Set(), up: new Set(), at: null, err: "" };
async function loadNoCard() {
  if (S.role !== "admin") return;
  Object.assign(NC, { at: null, err: "" });
  try {
    const d = await getDoc(doc(db, "admin_tasks_status", "nocard"));
    if (!d.exists()) { NC.err = "السيرفر لسه ماحسبش القايمة دي."; return; }
    const { codes, at } = d.data();
    const ups = await getDocs(query(collection(db, "card_uploads"), where("at", ">", at)));
    if (ups.metadata.fromCache) throw new Error("النت مقطوع");   // من غير نت بترجع فاضية من غير خطأ
    NC.up = new Set(ups.docs.flatMap(u => (u.data().items || []).map(i => String(i.code))));
    NC.codes = new Set(codes || []); NC.at = at.toDate();
  } catch (e) { NC.err = "مش قادر أقرا قايمة اللي مالهمش كارنيه: " + (e.code === "permission-denied" ? "مش مسموح للحساب ده." : e.message); }
}
// لينك من التقرير الأسبوعي (sijil.html?tab=nocard / nohire / nophone / nosno): بيفتح القايمة دي على طول
function openUrlTab() {
  const i = TILES.findIndex(x => x.key && x.key === new URLSearchParams(location.search).get("tab"));
  if (i < 0) return;
  if (TILES[i].key === "nocard" && !NC.at) return show($("msg"), "err", NC.err || "القايمة دي مش متاحة للحساب ده.");
  if (!S.all.size) return;   // السجل نفسه ماتقراش — رسالته ظاهرة
  if (TILE !== i) pickTile(i);
  $("count").scrollIntoView({ block: "start" });
}
let TILE = null;   // التقرير المختار (لو مختار) — بيتلغي لو حد غيّر فلتر بإيده
function renderTiles(base) {
  $("tiles").innerHTML = TILES.map((x, i) => x.key === "nocard" && !NC.at ? "" : `<div class="tile" data-t="${i}" ${TILE === i ? 'style="border-color:#a61b12"' : ""}><b>${fmt(base.filter(x.f).length)}</b><span>${esc(x.t)}</span></div>`).join("");
}
$("tiles").onclick = e => {
  const t = e.target.closest("[data-t]"); if (!t) return;
  pickTile(+t.dataset.t);
};
function pickTile(i) {
  const x = TILES[i];
  TILE = TILE === i ? null : i;
  $("f-st").value = x.set.st; $("f-soc").value = ["مؤمن", "no", "مش مستحق", ""].includes(x.set.soc) ? x.set.soc : "";
  $("f-hl").value = ["مؤمن", "no", "na", ""].includes(x.set.hl) ? x.set.hl : "";
  render();
}

function fillFilters() {
  const rows = [...S.all.values()];
  const opts = (id, vals) => { const el = $(id), v = el.value; el.innerHTML = `<option value="">الكل</option>` + [...new Set(vals.filter(Boolean))].sort((a, b) => a.localeCompare(b, "ar")).map(x => `<option>${esc(x)}</option>`).join(""); el.value = v; };
  opts("f-co", rows.map(r => r.company)); opts("f-site", rows.map(r => r.site)); opts("f-ty", rows.map(r => r.type));
}
// بدون التقرير: الفلاتر العادية
function baseRows() {
  const co = $("f-co").value, site = $("f-site").value, ty = $("f-ty").value, q = arNorm(enDigits($("q").value));
  return [...S.all.values()].filter(r => (!co || r.company === co) && (!site || r.site === site) && (!ty || r.type === ty)
    && (!q || [r.name, r.code, r.portal_code, r.nid, r.phone].some(v => arNorm(v).includes(q))));
}
function shown() {
  const base = baseRows();
  if (TILE != null) return { base, rows: base.filter(TILES[TILE].f) };
  const st = $("f-st").value, soc = $("f-soc").value, hl = $("f-hl").value;
  return { base, rows: base.filter(r => (!st || r.status === st)
    && (!soc || (soc === "مؤمن" ? socOk(r) : soc === "no" ? !socOk(r) && !socNA(r) : socNA(r) && !socOk(r)))
    && (!hl || (hl === "مؤمن" ? hlOk(r) : hl === "no" ? !hlOk(r) && !hlNA(r) : hlNA(r) && !hlOk(r)))) };
}
// و13: الجدول بيعرض 50 الأول وزرار «اعرض أكتر» بيزوّد 50 (كان 300 مرة واحدة = 16 شاشة على الموبايل). أى فلتر أو بحث بيرجّعه 50
const PAGE = 50;
let SHOW = PAGE;
function render(keep) {
  if (!keep) SHOW = PAGE;
  const { base, rows } = shown();
  renderTiles(base);
  rows.sort((a, b) => String(a.company).localeCompare(String(b.company), "ar") || String(a.site).localeCompare(String(b.site), "ar") || String(a.name).localeCompare(String(b.name), "ar"));
  const n = Math.min(SHOW, rows.length);
  $("count").textContent = `${fmt(rows.length)} عامل` + (TILE != null ? ` — ${TILES[TILE].t}` + (TILES[TILE].key === "nocard" && NC.at ? ` (حساب ${dTxt(NC.at)})` : "") : "") + (rows.length > n ? ` (ظاهر ${fmt(n)} — التصدير فيه الكل)` : "");
  $("more").classList.toggle("hidden", rows.length <= n);
  $("more").textContent = `اعرض أكتر (${fmt(Math.min(PAGE, rows.length - n))})`;
  $("list").innerHTML = rows.slice(0, n).map(r => {
    const so = socTxt(r), he = hlTxt(r);
    return `<tr data-id="${esc(r.id)}"><td><b>${esc(r.code)}</b>${r.portal_code ? `<div class="muted">${esc(r.portal_code)}</div>` : ""}</td><td>${esc(r.name)}${r.blacklist ? ' <span class="st-no">بلاك ليست</span>' : ""}</td>
      <td dir="ltr" style="text-align:right">${esc(r.nid)}</td><td>${esc(r.company)}${r.group ? `<div class="muted">${esc(r.group)}</div>` : ""}</td><td>${esc(r.site)}</td><td>${esc(r.job)}</td><td>${esc(r.type)}</td>
      <td>${esc(r.status)}${r.left_date ? `<div class="muted">${esc(dTxt(r.left_date))}</div>` : ""}</td><td class="${cls(so)}">${esc(so)}</td><td class="${cls(he)}">${esc(he)}</td><td style="white-space:normal;min-width:160px;">${esc(r.todo || "")}</td></tr>`;
  }).join("") || `<tr><td colspan="11" class="muted">مفيش.</td></tr>`;
}
// البحث بيدوّر في الكل (بيلغي التقرير المختار والحالة)، والشركة / الموقع / النوع بيضيّقوا التقرير
$("q").addEventListener("input", () => { if ($("q").value.trim()) { TILE = null; $("f-st").value = ""; $("f-soc").value = ""; $("f-hl").value = ""; } render(); });
["f-co", "f-site", "f-ty"].forEach(id => $(id).addEventListener("input", () => render()));
["f-st", "f-soc", "f-hl"].forEach(id => $(id).addEventListener("change", () => { TILE = null; render(); }));
$("more").onclick = () => { SHOW += PAGE; render(true); };
$("refresh").onclick = () => { Promise.all([load(true), loadNoCard()]).then(() => render()); loadMails(); loadErrs(); };   // ب5: «تحديث» = السجل كله من جديد

// ===== كارت العامل (بيقرا السجل كامل بتاريخه — قراية واحدة) =====
const HK = { hire: "تعيين", leave: "خروج", change: "تغيير", insurance: "تأمين" };
const val = v => esc((typeof v === "string" ? dTxt(v) : v) || "—");   // تاريخ جوه التغيير (تاريخ التعيين…) = 20-11-2026 زي باقي البوابة
// معنى تاريخ الحركة (h.on) — غير يوم تسجيلها: خروج بيتسجل النهارده بتاريخ آخر يوم شغل من شهرين كان بيبان كإنه قبل اللي تحته (محمود 23-12)
const HON = { hire: "أول يوم", leave: "آخر يوم شغل", change: "ساري من", insurance: "بتاريخ" };
// يوم التسجيل: من الطلب نفسه (worker_events.applied_at، أو hr_events لاستقالة / فصل من «اعتماد الحالات»).
// تحديثات السيرفر (سكريبت) مالهاش طلب، ورقمها آخره تاريخها: hr-file-hire-date-2026-12-09
const SCRIPT_DAY = /-(20\d{2}-\d{2}-\d{2})$/;
async function recordedOn(h) {
  const sd = SCRIPT_DAY.exec(h.event || ""); if (sd) return "من تحديث السيرفر " + dTxt(sd[1]);
  const ref = h.event ? doc(db, "worker_events", h.event) : h.hr_event ? doc(db, "hr_events", h.hr_event) : null;
  if (!ref) return "";
  try {
    const d = await getDoc(ref), e = d.exists() ? d.data() : {};
    const t = e.applied_at || e.record?.at || e.decided_at;
    return t ? "اتسجل " + dTxt(t) : "";
  } catch (err) { return "يوم التسجيل ماتقراش"; }
}
const INS_H = { social: { in: "اجتماعي دخول", out: "اجتماعي خروج" }, health: { in: "صحي إضافة", out: "صحي حذف" } };
const FL = { type: "النوع", job: "الوظيفة", site: "الموقع" };
$("list").onclick = async e => {
  const tr = e.target.closest("[data-id]"); if (!tr) return;
  const r = S.all.get(tr.dataset.id);
  $("wm-box").innerHTML = `<p class="muted">بيحمّل…</p>`; $("wm").classList.remove("hidden");
  let x = {};
  try { const d = await getDoc(doc(db, "workers", r.id)); x = d.data() || {}; } catch (err) { x = {}; }
  const kv = rows => `<dl class="kv">${rows.filter(([, v]) => v !== undefined && v !== null && v !== "").map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>`;
  const so = socTxt(r), he = hlTxt(r);
  const moves = (x.history || []).slice().reverse();   // السيرفر بيضيف في الآخر، فالمعكوس = الأحدث تسجيلاً فوق
  const hist = moves.map((h, i) => {
    const what = h.kind === "change" ? Object.entries(h.to || {}).map(([k, v]) => `${FL[k] || esc(k)}: ${val((h.from || {})[k])} ← ${val(v)}`).join("، ")
      : h.kind === "leave" ? esc(h.reason || "") : h.kind === "insurance" ? esc([INS_H[h.ins]?.[h.move], h.ins_job && "الوظيفة التأمينية " + h.ins_job].filter(Boolean).join(" — ")) : h.rehire ? "رجع بكوده" : "";
    return `<li><b>${HK[h.kind] || esc(h.kind)}</b>${what ? " — " + what : ""}${h.on ? ` — <span style="white-space:nowrap">${HON[h.kind] || "بتاريخ"} ${esc(dTxt(h.on))}</span>` : ""}
      <div class="muted"><span data-rec="${i}"></span>${h.by_email ? `<span>${esc(h.by_email)}</span>` : ""}</div></li>`;
  }).join("");
  $("wm-box").innerHTML = `<div class="row" style="justify-content:space-between;align-items:center;"><h2 style="margin:0;">${esc(r.name)} — ${esc(r.code)}</h2><button class="btn sec small" id="wm-x">قفل</button></div>
    ${kv([["كود البوابة", esc(r.portal_code)], ["الرقم القومي", `<span dir="ltr">${esc(r.nid)}</span>`], ["التليفون", `<span dir="ltr">${esc(r.phone || "—")}</span>`], ["الميلاد", esc(r.birth || x.birth)],
      ["الشركة", esc(r.company) + (r.group ? " — " + esc(r.group) : "")], ["الموقع", esc(r.site)], ["الوظيفة", esc(r.job)], ["النوع", esc(r.type)],
      ["الحالة", esc(r.status) + (r.left_date ? " من " + esc(dTxt(r.left_date)) : "") + (r.left_reason ? " — " + esc(r.left_reason) : "")], ["تاريخ التعيين", esc(dTxt(r.hire_date))],
      ["بلاك ليست", r.blacklist ? `<span class="st-no">${esc(x.blacklist_reason || "أيوه")}</span>` : ""]])}
    <div class="sec"><h3>التأمين الاجتماعي — <span class="${cls(so)}">${esc(so)}</span></h3>${kv([["الرقم التأميني", esc(r.s.no)], ["الوظيفة التأمينية", esc(r.s.job) || (noJob(r) ? `<span class="muted">لسه مش متسجلة</span>` : "")], ["من", esc(r.s.since)], ["خروج", esc(r.s.out)]])}</div>
    <div class="sec"><h3>التأمين الصحي — <span class="${cls(he)}">${esc(he)}</span></h3>${kv([["CRT", esc(r.h.crt)], ["من", esc(r.h.since)], ["اتحذف", esc(r.h.deleted)]])}</div>
    ${r.todo ? `<div class="sec"><h3>المطلوب</h3><p>${esc(r.todo)}</p></div>` : ""}
    ${(x.notes || []).length ? `<div class="sec"><h3>ملاحظات</h3><p class="muted">${esc(x.notes.join("، "))}</p></div>` : ""}
    <div class="sec"><h3>الحركات${moves.length > 1 ? ` <span class="muted">(الأحدث تسجيلاً فوق)</span>` : ""}</h3>${hist ? `<ul class="hist">${hist}</ul>` : `<p class="muted">مفيش تغييرات من ساعة السجل الموحد (${esc(dTxt("2026-11-05"))}).</p>`}</div>`;
  // يوم التسجيل بييجي بعد ما الكارت يظهر. الخانات متاخدة من الكارت ده، فلو اتفتح كارت تاني مايتكتبش فيه
  const recs = [...$("wm-box").querySelectorAll("[data-rec]")];
  moves.forEach(async (h, i) => { const t = await recordedOn(h); if (t && recs[i]) recs[i].textContent = t; });
};
$("wm").onclick = e => { if (e.target.id === "wm" || e.target.id === "wm-x") $("wm").classList.add("hidden"); };

// ===== التصدير =====
$("exp").onclick = () => {
  const { rows } = shown();
  if (!rows.length) return show($("msg"), "info", "مفيش حد في القايمة.");
  const head = ["الكود", "كود البوابة", "الرقم القومي", "الاسم", "التليفون", "الشركة", "المجموعة", "الموقع", "الوظيفة", "النوع", "الحالة",
    "تاريخ التعيين", "آخر يوم شغل", "سبب الخروج", "اجتماعي", "الرقم التأميني", "اجتماعي من", "اجتماعي خروج", "الوظيفة التأمينية", "صحي", "CRT", "صحي من", "صحي حذف", "المطلوب"];
  const data = [head, ...rows.map(r => [r.code, r.portal_code || "", r.nid, r.name, r.phone || "", r.company, r.group || "", r.site, r.job, r.type, r.status,
    r.hire_date || "", r.left_date || "", r.left_reason || "", socTxt(r), r.s.no, r.s.since, r.s.out, r.s.job, hlTxt(r), r.h.crt, r.h.since, r.h.deleted, r.todo || ""])];
  const ws = XLSX.utils.aoa_to_sheet(data);
  for (let i = 1; i < data.length; i++) for (const c of [2, 4, 15, 20]) { const a = XLSX.utils.encode_cell({ r: i, c }); if (ws[a]) { ws[a].t = "s"; ws[a].v = String(ws[a].v); ws[a].z = "@"; } }
  ws["!cols"] = [9, 9, 16, 30, 13, 10, 10, 16, 18, 10, 7, 11, 11, 18, 10, 11, 11, 11, 18, 12, 14, 11, 11, 34].map(w => ({ wch: w }));
  ws["!autofilter"] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: data.length - 1, c: head.length - 1 } }) };
  const wb = XLSX.utils.book_new(); wb.Workbook = { Views: [{ RTL: true }] };
  XLSX.utils.book_append_sheet(wb, ws, "السجل");
  const d = new Date(), day = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  XLSX.writeFile(wb, `السجل - ${TILE != null ? TILES[TILE].t : "القايمة"} - ${day}.xlsx`);
};

// ===================== تحديث التأمين =====================
const INS = { kind: null, rows: [] };
const INS_TXT = { social: { in: "دخول", out: "خروج", num: "الرقم التأميني" }, health: { in: "إضافة", out: "حذف", num: "CRT" } };
const branchOf = r => r.company === "الشرقية" ? SHARQIA : r.site;
// الفروع اللي حركة التأمين تتسجل عليها (نفس supSites() + sharedSites() + insOnlyBranches() في الـ Rules).
// سويفل والإدارة مالهمش فرع: فرعهم في حركة التأمين بس = اسم الشركة (محمود 22-12) — باقى البوابة ماتغيرش
const INS_ONLY = ["سويفل", "الادارة"];
const insBranch = r => INS_ONLY.includes(r.company) ? r.company : branchOf(r);
const insBranchOk = r => SUP_SITES.includes(insBranch(r)) || insBranch(r) === SHARQIA || INS_ONLY.includes(insBranch(r));
const canDecide = r => S.role === "admin" || (S.role === "hr" && (!S.scoped || S.scoped.includes(branchOf(r))));
const todayISO = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
// تاريخ من الإكسيل: Date، أو رقم (سيريال)، أو نص يوم/شهر/سنة أو سنة-شهر-يوم ← YYYY-MM-DD
function isoOf(v) {
  if (v instanceof Date && !isNaN(v)) return v.getFullYear() + "-" + String(v.getMonth() + 1).padStart(2, "0") + "-" + String(v.getDate()).padStart(2, "0");
  if (typeof v === "number" && v > 20000 && v < 80000) { const d = new Date(Math.round((v - 25569) * 864e5)); return isoOf(new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); }
  const t = enDigits(String(v || "")).trim();
  let m = t.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/); if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/); if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return "";
}
const validDay = d => /^20\d{2}-\d{2}-\d{2}$/.test(d) && !isNaN(new Date(d + "T00:00")) && d <= todayISO().replace(/^(\d{4})/, y => String(+y + 1));
// كشف المطلوب: نفس أعمدة التيمبلت، متملي باللي «محتاج إضافة / حذف»
document.querySelectorAll("[data-need]").forEach(b => b.onclick = () => {
  const k = b.dataset.need, T = INS_TXT[k], key = k === "social" ? "اجتماعى" : "صحى";
  const rows = [...S.all.values()].filter(r => canDecide(r)).map(r => {
    const t = String(r.todo || "");
    const mv = t.includes("إضافة " + key) ? T.in : t.includes("حذف " + key) ? T.out : "";
    return mv ? [r.nid, r.portal_code || r.code, r.name, mv, "", ...(k === "social" ? ["", "", "", r.site] : ["", r.site])] : null;
  }).filter(Boolean).sort((a, b) => a[3].localeCompare(b[3], "ar") || String(a[a.length - 1]).localeCompare(String(b[b.length - 1]), "ar"));
  if (!rows.length) return show($("ins-msg"), "info", "مفيش حد محتاج " + T.in + " أو " + T.out + ".");
  needSheet(k, rows, "كشف المطلوب - " + (k === "social" ? "تأمين اجتماعي" : "تأمين صحي"));
  show($("ins-msg"), "ok", `نزل ${fmt(rows.length)} عامل (العمود الأخير الموقع للمعلومة). كمّل التاريخ و${T.num}${k === "social" ? " والوظيفة التأمينية" : ""} وارفعه.`);
});
// المؤمن عليهم من غير وظيفة تأمينية: نفس شيت الاجتماعي بحركتهم المتسجلة، والناقص عمود الوظيفة بس (الرفع مابيغيّرش الرقم ولا التاريخ)
$("need-job").onclick = () => {
  const rows = [...S.all.values()].filter(r => noJob(r) && canDecide(r) && r.s.since).sort((a, b) => String(a.site).localeCompare(String(b.site), "ar") || String(a.name).localeCompare(String(b.name), "ar"))
    .map(r => [r.nid, r.portal_code || r.code, r.name, "دخول", r.s.since, r.s.no, "", "", [r.site, r.job].filter(Boolean).join(" — ")]);
  if (!rows.length) return show($("ins-msg"), "info", "مفيش حد ناقصه الوظيفة التأمينية.");
  needSheet("social", rows, "ناقص الوظيفة التأمينية");
  show($("ins-msg"), "ok", `نزل ${fmt(rows.length)} عامل (العمود الأخير الموقع والوظيفة الفعلية للمعلومة). املا «الوظيفة التأمينية» بس وارفعه — اللي تسيبه فاضي مابيتغيرش.`);
};
function needSheet(k, rows, name) {
  const head = k === "social" ? ["الرقم القومي", "الكود", "الاسم", "الحركة", "التاريخ", "الرقم التأميني", "الأجر التأميني", "الوظيفة التأمينية", "ملاحظات"]
    : ["الرقم القومي", "الكود", "الاسم", "الحركة", "التاريخ", "CRT", "ملاحظات"];
  const guide = k === "social" ? ["إجباري", "اختياري", "اختياري", "إجباري", "إجباري", "إجباري للدخول", "اختياري", "اختياري", "اختياري"]
    : ["إجباري", "اختياري", "اختياري", "إجباري", "إجباري", "إجباري للإضافة", "اختياري"];
  const data = [head, guide, ...rows];
  const ws = XLSX.utils.aoa_to_sheet(data);
  for (let i = 2; i < data.length; i++) { const a = XLSX.utils.encode_cell({ r: i, c: 0 }); ws[a].t = "s"; ws[a].z = "@"; }
  ws["!cols"] = (k === "social" ? [17, 10, 30, 11, 13, 15, 13, 20, 30] : [17, 10, 30, 11, 13, 16, 30]).map(w => ({ wch: w }));
  const wb = XLSX.utils.book_new(); wb.Workbook = { Views: [{ RTL: true }] };
  XLSX.utils.book_append_sheet(wb, ws, "البيانات");
  XLSX.writeFile(wb, `${name} - ${todayISO()}.xlsx`);
}
// رفع الشيت ← مقارنة بالسجل
document.querySelectorAll("[data-up]").forEach(inp => inp.onchange = async () => {
  const f = inp.files[0], k = inp.dataset.up, T = INS_TXT[k]; inp.value = ""; if (!f) return;
  $("ins-prev").classList.add("hidden"); INS.rows = []; INS.kind = k; INS.mail = null;
  try {
    const wb = XLSX.read(new Uint8Array(await f.arrayBuffer()), { type: "array", cellDates: true });
    const aoa = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: "", raw: true });
    const hi = aoa.slice(0, 10).findIndex(r => r.some(v => String(v).trim() === "الرقم القومي") && r.some(v => String(v).trim() === "الحركة"));
    if (hi < 0) return show($("ins-msg"), "err", "مش لاقي عمود «الرقم القومي» و«الحركة» — استخدم شيت البوابة.");
    const H = aoa[hi].map(v => String(v).trim()), at = n => H.indexOf(n);
    const iN = at("الرقم القومي"), iM = at("الحركة"), iD = at("التاريخ"), iNo = at(k === "social" ? "الرقم التأميني" : "CRT"), iW = at("الأجر التأميني"), iJ = k === "social" ? at("الوظيفة التأمينية") : -1, iNote = at("ملاحظات"), iC = at("الكود");
    if (iD < 0 || iNo < 0) return show($("ins-msg"), "err", `الشيت ده مش شيت ${k === "social" ? "الاجتماعي" : "الصحي"} — ناقص عمود «التاريخ» أو «${T.num}».`);
    const items = [];
    aoa.slice(hi + 1).forEach((row, j) => {
      const line = hi + j + 2, nid = enDigits(String(row[iN] ?? "")).replace(/\D/g, "");
      if (!nid && !String(row[iM] || "").trim()) return;
      if (String(row[iN]).trim() === "إجباري") return;   // سطر الإرشاد
      const mvTxt = String(row[iM] || "").trim(), move = mvTxt === T.in ? "in" : mvTxt === T.out ? "out" : "";
      const date = isoOf(row[iD]), num = enDigits(String(row[iNo] ?? "")).trim().replace(/\.0$/, "");
      items.push({ line, nid, move, mvTxt, date, num, wage: iW >= 0 ? +enDigits(String(row[iW] || "")).replace(/[^\d.]/g, "") || null : null,
        job: iJ >= 0 && move === "in" ? jobNorm(row[iJ]) : "",
        note: iNote >= 0 ? String(row[iNote] || "").trim().slice(0, 300) : "", code: iC >= 0 ? String(row[iC] || "").trim() : "" });
    });
    insPreview(k, items);
  } catch (err) { show($("ins-msg"), "err", "مش قادر أقرا الملف: " + err.message); }
});
const jobNorm = v => String(v ?? "").replace(/\u0640/g, "").replace(/[أإآ]/g, "ا").replace(/\s+/g, " ").trim();   // نفس إملاء السيرفر (record_events.py — ins_job)
// المقارنة بالسجل: من الشيت أو من طلب ميتلايف اللي السيرفر قراه من الإيميل (mail)
function insPreview(k, items, mail = null) {
  const T = INS_TXT[k];
  INS.kind = k; INS.mail = mail;
  {
    const byNid = new Map();
    for (const r of S.all.values()) { const n = String(r.nid || ""); if (!n) continue; const o = byNid.get(n); if (!o || (o.status !== "شغال" && r.status === "شغال")) byNid.set(n, r); }
    const out = [], seen = new Map();
    items.forEach(it => {
      const { nid, move, date, num } = it, w = byNid.get(nid);
      const x = { wage: null, job: "", note: "", code: "", info: "", ...it, w, err: "", warn: "", same: false };
      if (nid.length !== 14) x.err = "الرقم القومي مش 14 رقم";
      else if (!w) x.err = "مش في السجل (يمكن مشي من زمان — قايمة الأكواد)";
      else if (!move) x.err = `الحركة لازم «${T.in}» أو «${T.out}»`;
      else if (!validDay(date)) x.err = "التاريخ ناقص أو غلط";
      else if (move === "in" && !num && !(k === "social" ? w.s.no : w.h.crt)) x.err = T.num + " ناقص";
      else if (!canDecide(w)) x.err = "مش من فروعك";
      else if (!insBranchOk(w)) x.err = w.site ? `موقعه «${w.site}» مالوش حركات تأمين على البوابة لسه` : "مالوش موقع في السجل — مش هيتحفظ لحد ما موقعه يتسجل";
      else if (x.job && (x.job.length < 2 || x.job.length > 60)) x.err = "الوظيفة التأمينية مش مظبوطة";
      if (!x.err && it.hold) x.err = it.hold;
      // حذف قديم لعامل اتضاف تاني بعده: مايتسجلش فوق الإضافة الجديدة
      if (!x.err && mail && move === "out" && w.h.state === "مؤمن" && w.h.since > date) x.err = "اتضاف تاني من " + dTxt(w.h.since) + " بعد الحذف ده";
      if (w && !x.err) {
        if (it.cert && w.h.crt && it.cert !== w.h.crt) x.warn = `الشهادة في الطلب ${it.cert} وفي السجل ${w.h.crt}`;
        const add = t => { x.warn = (x.warn ? x.warn + "، " : "") + t; };
        const st = k === "social" ? w.s : w.h;
        if (move === "in" && st.state === "مؤمن" && (!num || num === (k === "social" ? st.no : st.crt)) && st.since === date) { if (x.job && x.job !== w.s.job) x.onlyJob = true; else x.same = true; }
        if (x.job && w.s.job && x.job !== w.s.job) x.info = `الوظيفة التأمينية في السجل: ${w.s.job}`;
        if (move === "out" && ["خرج", "تم الخروج"].includes(st.state) && (k === "social" ? st.out : st.deleted) === date) x.same = true;
        if (k === "health" && move === "in" && !w.h.eligible) add("مش مستحق صحي (" + (w.type || "") + (w.group ? " — " + w.group : "") + ")");
        if (k === "social" && move === "in" && !BASIC(w)) add("نوعه " + w.type + " (مش مستحق اجتماعي)");
        if (move === "in" && w.status !== "شغال") add("مسجل «مشى» في السجل");
        if (move === "out" && w.status === "شغال") add("لسه شغال في السجل");
        if (x.code && ![w.code, w.portal_code].includes(x.code)) add(`الكود في الشيت ${x.code} وفي السجل ${w.code}`);
        // نفس العامل أكتر من سطر: الأحدث بس
        const prev = seen.get(w.id);
        if (prev && prev.date > date) { x.err = "فيه سطر أحدث لنفس العامل"; }
        else if (prev) { prev.err = "فيه سطر أحدث لنفس العامل"; seen.set(w.id, x); }
        else seen.set(w.id, x);
      }
      out.push(x);
    });
    INS.rows = out;
    const ok = out.filter(x => !x.err && !x.same), bad = out.filter(x => x.err), same = out.filter(x => x.same), warn = ok.filter(x => x.warn);
    const nIn = ok.filter(x => x.move === "in").length, nOut = ok.length - nIn;
    $("ins-list").innerHTML = out.sort((a, b) => (a.err ? 0 : a.warn ? 1 : a.same ? 3 : 2) - (b.err ? 0 : b.warn ? 1 : b.same ? 3 : 2)).map(x => {
      const st = x.w ? (k === "social" ? socTxt(x.w) : hlTxt(x.w)) : "";
      const res = x.err ? `<span class="st-no">${esc(x.err)}</span>` : x.same ? `<span class="st-na">مفيش تغيير</span>`
        : `<span class="st-ok">${x.onlyJob ? "هتتسجل الوظيفة التأمينية: " + esc(x.job) : x.move === "in" ? "هيتسجل مؤمن" + (x.job ? " — " + esc(x.job) : "") : k === "social" ? "هيتسجل خرج" : "هيتسجل اتحذف"}</span>${x.warn ? `<div class="warn">${esc(x.warn)}</div>` : ""}`;
      const info = x.info ? `<div class="muted">${esc(x.info)}</div>` : "";
      return `<tr><td>${esc(x.w?.code || x.code || "")}</td><td>${esc(x.w?.name || "")}</td><td dir="ltr" style="text-align:right">${esc(x.nid)}</td><td>${esc(x.w?.site || "")}</td>
        <td>${esc(x.mvTxt)}</td><td dir="ltr" style="text-align:right">${esc(dTxt(x.date))}</td><td dir="ltr" style="text-align:right">${esc(x.num)}</td><td>${esc(st)}</td><td style="white-space:normal;min-width:170px;">${res}${info}</td></tr>`;
    }).join("");
    const view = mail && !["ready", "unclear"].includes(mail.status);   // لسه مستني رد ميتلايف: عرض بس
    $("ins-prev").classList.remove("hidden"); $("ins-save").classList.toggle("hidden", !!view);
    $("ins-save").textContent = mail && !ok.length ? "قفل الطلب" : "احفظ في السجل"; $("ins-save").disabled = !ok.length && !mail;
    show($("ins-msg"), bad.length ? "err" : warn.length ? "info" : "ok",
      (mail ? mailName(mail) + (view ? " — لسه مستني رد ميتلايف، فده عرض بس.\n" : "\n") : "") + `${fmt(out.length)} سطر: ${view ? "سليم" : "هيتحفظ"} ${fmt(ok.length)} (${T.in} ${fmt(nIn)}، ${T.out} ${fmt(nOut)})` + (same.length ? ` — ${fmt(same.length)} مفيش تغيير` : "")
      + (warn.length ? `\nفيه ${fmt(warn.length)} عليهم تنبيه (اتأكد منهم — هيتحفظوا).` : "") + (bad.length ? `\n${fmt(bad.length)} سطر فيهم مشكلة ومش هيتحفظوا (فوق بالأحمر).` : ""));
  }
}
$("ins-cancel").onclick = () => { INS.rows = []; INS.mail = null; $("ins-prev").classList.add("hidden"); $("ins-msg").className = "msg"; };
$("ins-save").onclick = async () => {
  const k = INS.kind, mail = INS.mail, ok = INS.rows.filter(x => !x.err && !x.same), bad = INS.rows.filter(x => x.err).length;
  if (!ok.length && !mail) return;
  $("ins-save").disabled = true;
  const u = auth.currentUser; let n = 0;
  try {
    for (let i = 0; i < Math.max(ok.length, 1); i += 400) {
      const b = writeBatch(db);
      ok.slice(i, i + 400).forEach(x => {
        const w = x.w;
        b.set(doc(collection(db, "worker_events")), FORCE.insuranceEvent(FORCE.actorOf(u, actorEmail(u), serverTimestamp()), { branch: insBranch(w), site: w.site,
          code: w.id, name: w.name, nid: x.nid, ins: k, move: x.move, date: x.date, num: x.num, wage: x.wage, job: x.job, note: x.note }));
      });
      // الطلب بيتقفل مع آخر دفعة: يا الاتنين يتحفظوا يا ولا واحد
      if (mail && i + 400 >= ok.length) b.update(doc(db, "ins_mail", mail.id), mailClose("done", ok.length));
      await b.commit(); n += Math.min(400, ok.length - i);
    }
    show($("ins-msg"), "ok", (n || !mail ? `اتبعت ${fmt(n)} حركة — السجل هيتحدّث خلال ثواني، ودوس «تحديث» تحت عشان تشوفها.` : "مفيش جديد يتسجل، والطلب اتقفل.")
      + (mail && bad ? `\n${fmt(bad)} ماتسجلوش من الطلب ده (كانوا بالأحمر).` : ""));
    INS.rows = []; INS.mail = null; $("ins-prev").classList.add("hidden");
    if (mail) loadMails();
    if (n) setTimeout(loadErrs, 20000);   // لو السيرفر رفض حركة منهم تظهر لوحدها
  } catch (err) { show($("ins-msg"), "err", `اتحفظ ${fmt(n)} ووقف: ` + (err.code === "permission-denied" ? "مش مسموح (يمكن فيه عامل مش من فروعك)." : err.message)); }
  $("ins-save").disabled = false;
};

// ===================== طلبات ميتلايف من الإيميل (24-12) =====================
// السيرفر (insurance_mail.py) بيقرا إيميلات ميتلايف ويكتب كل طلب في ins_mail. هنا المراجعة، والحفظ من نفس طريق الشيت
const IM = { rows: [] };
const mailName = m => (m.kind === "in" ? "إضافة " : m.kind === "out" ? "حذف " : "") + (m.ref || (m.kind ? "" : m.subject) || "").trim();
const mailClose = (status, saved) => ({ status, saved, closed_by: auth.currentUser.uid, closed_email: actorEmail(auth.currentUser), closed_at: serverTimestamp() });
const IM_ST = { ready: ["im-ready", "جاهز للمراجعة"], sent: ["im-wait", "مستني رد ميتلايف"], unclear: ["im-bad", "رد ميتلايف مش واضح"], orphan: ["im-bad", "محتاج يتعمل بالإيد"], error: ["im-bad", "ماتقراش"] };
const dOf = t => dTxt(t?.toDate?.() || t);
async function loadMails() {
  if (S.role !== "admin") return;
  try {
    const [q, s] = await Promise.all([getDocs(query(collection(db, "ins_mail"), where("status", "in", Object.keys(IM_ST)))), getDoc(doc(db, "admin_tasks_status", "ins_mail"))]);
    IM.rows = q.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (a.status === "ready" ? 0 : 1) - (b.status === "ready" ? 0 : 1) || (b.sent_at?.toMillis?.() || 0) - (a.sent_at?.toMillis?.() || 0));
    const st = s.exists() ? s.data() : null;
    if (!st && !IM.rows.length) return $("im-box").classList.add("hidden");   // السيرفر لسه ماشتغلش بالنسخة دي
    $("im-at").innerHTML = st?.error ? `<span class="st-no">${esc(st.error)}</span>` : st?.ok_at ? "آخر فحص للإيميل " + esc(dTxt(st.ok_at.toDate(), { time: true })) : "";
  } catch (e) { $("im-at").innerHTML = `<span class="st-no">مش قادر أقرا الطلبات: ${esc(e.code === "permission-denied" ? "مش مسموح للحساب ده" : e.message)}</span>`; }
  $("im-box").classList.remove("hidden");
  const need = IM.rows.filter(m => m.status !== "sent").length;
  $("im-n").classList.toggle("hidden", !need); $("im-n").textContent = `${fmt(need)} من ميتلايف`;
  $("im-list").innerHTML = IM.rows.map(m => {
    const [c, t] = IM_ST[m.status], bits = [];
    if (m.kind) bits.push(`${fmt(m.n)} اسم`, "اتبعت " + dOf(m.sent_at));
    if (m.status === "ready") bits.push(m.kind === "in" ? `وصل ${fmt(m.cards || 0)} كارنيه (اترفع ${fmt(m.cards_up || 0)})` : "ميتلايف نفذته " + dOf(m.reply?.at) + (m.moved ? ` (${fmt(m.moved)} بتاريخ مختلف)` : ""));
    const warn = [m.note, m.bad_rows ? `${fmt(m.bad_rows)} سطر في الشيت رقمهم القومي مش مظبوط` : "", m.extra?.length ? `شهادات في الرد ومش في الطلب: ${m.extra.slice(0, 20).join("، ")}` : ""].filter(Boolean);
    return `<div class="im" data-im="${esc(m.id)}"><div class="t"><b>${esc(mailName(m))}</b> <span class="pill ${c}">${t}</span><div class="muted">${esc(bits.join(" — "))}</div>${warn.map(x => `<div class="warn">${esc(x)}</div>`).join("")}</div>
      <div class="b">${m.kind ? `<button class="btn small ${m.status === "sent" ? "sec" : "ok"}" data-im-go>${m.status === "sent" ? "شوف الأسماء" : "راجع واحفظ"}</button>` : ""}${m.status !== "ready" ? `<button class="btn small sec" data-im-close>قفل</button>` : ""}</div></div>`;
  }).join("") || `<p class="muted">مفيش طلبات مستنية.</p>`;
}
$("im-list").onclick = async e => {
  const m = IM.rows.find(x => x.id === e.target.closest("[data-im]")?.dataset.im); if (!m) return;
  if (e.target.closest("[data-im-go]")) {
    const T = INS_TXT.health;
    await load(false);   // اللي اتغيّر في السجل من ساعة ما الصفحة اتفتحت
    if (!S.all.size) return show($("ins-msg"), "err", "السجل ماتحمّلش — دوس «تحديث» الأول.");
    insPreview("health", (m.rows || []).map((r, i) => ({ line: i + 1, nid: r.nid, move: m.kind, mvTxt: T[m.kind], date: r.date, num: m.kind === "in" ? r.cert : "", cert: r.cert,
      note: `ميتلايف ${m.ref || ""}`.trim(), hold: m.kind === "in" && m.status === "ready" && !r.card ? "كارنيهه لسه ماجاش" : "",
      info: r.asked ? `طلبنا ${dTxt(r.asked)}، وميتلايف حذفته من آخر استخدام للكارنيه` : r.card_note ? "الكارنيه: " + r.card_note : "" })), m);
    $("ins-msg").scrollIntoView({ block: "start", behavior: "smooth" });
  } else if (e.target.closest("[data-im-close]")) {
    if (!await ask(`قفل «${mailName(m)}» من غير ما يتسجل حاجة في السجل؟`, { ok: "اقفله", danger: true })) return;
    try { const b = writeBatch(db); b.update(doc(db, "ins_mail", m.id), mailClose("closed", 0)); await b.commit(); loadMails(); }
    catch (err) { show($("ins-msg"), "err", "ماتقفلش: " + (err.code === "permission-denied" ? "مش مسموح، أو الطلب حالته اتغيرت — دوس «تحديث»." : err.message)); }
  }
};

// ===================== حركات التأمين اللي السيرفر رفضها (31-12) =====================
// الحركة بتتبعت معتمدة (من الشيت أو من طلب ميتلايف) والسيرفر بيسجّلها. لو رفضها كانت بتفضل «خطأ» من غير ما تظهر في أي شاشة.
// «قفل» = الأدمن شافها (الطلب بيبقى «مرفوض»). الإعادة برفع السطر من جديد: القواعد بتمنع الأدمن يعتمد طلب هو اللي باعته
let IE = [];
async function loadErrs() {
  if (S.role !== "admin") return;
  const box = $("ie-list");
  try { const q = await getDocs(query(collection(db, "worker_events"), where("kind", "==", "insurance"), where("status", "==", "error")));
    IE = q.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.error_at?.toMillis?.() || 0) - (a.error_at?.toMillis?.() || 0)); }
  catch (e) { IE = []; $("ie-box").classList.remove("hidden"); box.innerHTML = `<span class="st-no">مش قادر أقرا الحركات المرفوضة: ${esc(e.code === "permission-denied" ? "مش مسموح للحساب ده" : e.message)}</span>`; return; }
  $("ie-box").classList.toggle("hidden", !IE.length); $("ie-n").classList.toggle("hidden", !IE.length); $("ie-n").textContent = IE.length === 1 ? "حركة مرفوضة" : IE.length === 2 ? "حركتين مرفوضين" : `${fmt(IE.length)} ${IE.length <= 10 ? "حركات" : "حركة"} مرفوضة`;
  box.innerHTML = IE.map(e => `<div class="im" data-ie="${esc(e.id)}"><div class="t"><b>${esc(e.name || e.code)}</b> <span class="muted">${esc(e.code)}</span> <span class="pill im-bad">${esc(INS_H[e.ins]?.[e.move] || "حركة تأمين")}</span>
      <div class="muted">${esc(["بتاريخ " + dTxt(e.date), e.site, e.note, "اتبعتت " + dOf(e.created_at)].filter(Boolean).join(" — "))}</div><div class="warn">السيرفر: ${esc(e.error || "خطأ")}</div></div>
      <div class="b"><button class="btn small sec" data-ie-close>قفل</button></div></div>`).join("");
}
$("ie-list").onclick = async ev => {
  const e = ev.target.closest("[data-ie-close]") && IE.find(x => x.id === ev.target.closest("[data-ie]")?.dataset.ie); if (!e) return;
  if (!await ask(`قفل حركة ${e.name || e.code}؟\nالحركة دي مش هتتسجل في السجل. لو لسه مارفعتهاش من جديد، ارفعها الأول.`, { ok: "اقفلها", danger: true })) return;
  const u = auth.currentUser;
  try { await updateDoc(doc(db, "worker_events", e.id), { status: "rejected", decided_by: u.uid, decided_email: actorEmail(u), decided_at: serverTimestamp(), decision_note: "اتقفلت من صفحة السجل" }); loadErrs(); }
  catch (err) { show($("ins-msg"), "err", "ماتقفلتش: " + (err.code === "permission-denied" ? "مش مسموح، أو الحركة حالتها اتغيرت — دوس «تحديث»." : err.message)); }
};
// لينك من الإيميل اليومي: sijil.html?tab=metlife (طلبات ميتلايف) أو inserr (الحركات المرفوضة)
function openInsTab() {
  const el = { metlife: "im-box", inserr: "ie-box" }[new URLSearchParams(location.search).get("tab")]; if (!el) return;
  const d = document.querySelector("#ins-card details.fold"); if (d) d.open = true;
  ($(el).classList.contains("hidden") ? $("ins-card") : $(el)).scrollIntoView({ block: "start" });
}

// ===== الدخول =====
// الدخول والخروج: من shared.js (نفس الكود في كل صفحات الإدارة — ت4)
wireStaffLogin();
onAuthStateChanged(auth, async user => {
  ["login", "denied", "app"].forEach(i => $(i).classList.add("hidden"));
  if (!user) { purgeCache(); return $("login").classList.remove("hidden"); }
  let claims = {}; try { claims = (await user.getIdTokenResult()).claims || {}; } catch (e) {}
  S.role = claims.role || null;
  // الشرط في shared.js (NAV_PAGES): مؤقتاً للأدمن اللي عليه علامة sijil بس (لحد ما يتراجع ويتفتح للإدارة والـ HR والمحاسبين)
  if (!canOpen(claims, "sijil.html")) { purgeCache(); return $("denied").classList.remove("hidden"); }
  S.scoped = ["hr", "accountant"].includes(S.role) && Array.isArray(claims.sites) && claims.sites.length ? claims.sites : null;
  if (S.scoped) $("scope-note").textContent = "حسابك ليه الفروع دي بس: " + S.scoped.join("، ") + ".";
  $("who").textContent = S.role === "admin" ? "ادمن" : user.email; $("app").classList.remove("hidden");
  $("ins-card").classList.toggle("hidden", !["admin", "hr"].includes(S.role));
  const ins = Promise.all([loadMails(), loadErrs()]);
  await Promise.all([load(false), loadNoCard()]);
  render(); openUrlTab();
  await ins; openInsTab();
});
