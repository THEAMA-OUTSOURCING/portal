// page-hr.js — سكريبت صفحة hr.html (اتنقل من جوه الصفحة لملف لوحده عشان الـ CSP تمنع أي سكريبت مكتوب جوه الـ HTML)
import { dTxt, cnt, db, auth, actorEmail, SUP_SITES, isBasic, nameParts, enDigits, ask, typeOk, typeErr, jobsFor, wireStaffLogin, esc, collection, doc, getDoc, getDocs, query, where, onSnapshot, updateDoc, setDoc, runTransaction, serverTimestamp, writeBatch, onAuthStateChanged, canOpen } from './shared.js?v=20261126a';
import { secsForJob, secOptions } from './sheet.js?v=20261203a';
import { sitesOf, siteInfo } from './sites.js?v=20261209a';   // مواقع شيبسي وصفات المواقع (config/sites)
import { insStart } from './ins-review.js?v=20261231a';   // تاب «التأمينات» (استمارات س1 / س6 — 30-12)
import { absStart } from './absence.js?v=20261230a';   // تاب «الغياب» (تقرير الغياب — 6-12)
import * as FORCE from './force.js?v=20261231b';   // الفيش قبل الكود (31-12)
const $ = id => document.getElementById(id);
function show(el, t, x) { el.className = "msg show " + t; el.textContent = x; if (el.id === "msg") toast(el, t, x); }
// رسالة «اعتماد الحالات» مكانها فوق القايمة: لو الـ HR نازل تحت بتظهر كمان في آخر الشاشة
let TOAST_T = 0;
function toast(el, t, x) {
  let b = $("toast"); if (!b) { b = document.createElement("div"); b.id = "toast"; b.setAttribute("aria-hidden", "true"); b.onclick = () => { b.className = "hidden"; }; document.body.appendChild(b); }
  const r = el.getBoundingClientRect(), off = el.offsetHeight > 0 && (r.bottom < 0 || r.top > innerHeight);
  b.className = off ? "msg show " + t : "hidden"; b.textContent = x; clearTimeout(TOAST_T); if (off) TOAST_T = setTimeout(() => { b.className = "hidden"; }, t === "err" ? 9000 : 3500);
}
const TY = { sick: "مرضي", leave: "إجازة", resign: "استقالة" };
const ST = { pending: "مستني HR تيما", client_wait: "مستني رد العميل", approved: "معتمد", rejected: "مرفوض" };
// صور المحضر المختوم لإصابة العمل (لحد 3)
const MAHDAR = ["image2", "image3", "image4"];
// ===== الصور برّه الطلب =====
// السيرفر بينقل صور الطلب لـ hr_event_images/<رقم الطلب> (الطلب نفسه بيفضل فيه img_fields = أسماء الصور اللي اتنقلت)،
// عشان الصفحة ماتحمّلش كل الصور مرة واحدة (كانت 6.5 ميجا). هنا الصورة بتتحمّل لما الكارت بتاعها يقرب من الشاشة بس.
// لو الطلب لسه صورته جواه (اترفع من ثواني والسيرفر مانقلهاش لسه، أو الشرقية) بتظهر منه على طول زي الأول.
const IMGS = new Map();   // رقم الطلب ← Promise بالصور
const IMGS_OK = new Map();   // رقم الطلب ← الصور (اللي اتحمّلت خلاص) — عشان لما الكروت تترسم تاني الصورة تظهر على طول
const hasImg = (e, f) => !!e[f] || (e.img_fields || []).includes(f);
const imgSrc = (e, f) => e[f] || "";
function loadImgs(id) {
  if (!IMGS.has(id)) IMGS.set(id, getDoc(doc(db, "hr_event_images", id)).then(s => { const d = s.exists() ? s.data() : {}; IMGS_OK.set(id, d); return d; })
    .catch(err => { IMGS.delete(id); throw err; }));
  return IMGS.get(id);
}
async function fillImgs(id) {
  const els = () => document.querySelectorAll(`img[data-lazy="${CSS.escape(id)}"]`);
  try {
    const d = await loadImgs(id); markSeen(id);
    els().forEach(im => { const v = d[im.dataset.f]; if (v) { im.src = v; im.style.display = ""; im.closest(".ph")?.querySelector(".lz")?.remove(); } else { const t = im.closest(".ph")?.querySelector(".lz"); if (t) t.textContent = "الصورة مش موجودة"; } });
  } catch (err) {
    els().forEach(im => { const t = im.closest(".ph")?.querySelector(".lz"); if (t) t.textContent = "مش قادر أحمّل الصورة — دوس تاني"; });
  }
}
// بنراقب مربع الصورة (.ph) مش الصورة نفسها: الصورة مستخبية لحد ما تتحمّل فمالهاش مكان على الشاشة
const LAZY_OBS = "IntersectionObserver" in window ? new IntersectionObserver(ents => ents.forEach(en => {
  if (en.isIntersecting) { LAZY_OBS.unobserve(en.target); fillImgs(en.target.dataset.lazyBox); }
}), { rootMargin: "600px 0px" }) : null;
function hydrateImgs() {
  if (LAZY_OBS) LAZY_OBS.disconnect();   // الكروت القديمة اتشالت من الصفحة
  document.querySelectorAll("#list img[data-lazy]").forEach(im => {
    const box = im.closest(".ph") || im.parentElement;
    if (!LAZY_OBS || !box) return fillImgs(im.dataset.lazy);
    box.dataset.lazyBox = im.dataset.lazy; LAZY_OBS.observe(box);
  });
}
const lazyImg = (e, f, alt) => { const v = IMGS_OK.get(e.id)?.[f];
  return v ? `<img src="${esc(v)}" alt="${alt}">` : `<img data-lazy="${esc(e.id)}" data-f="${f}" alt="${alt}" style="display:none"><span class="muted lz">بتحمّل الصورة…</span>`; };
const SRC = { supervisor: "طلب مشرف", excel_hr: "إكسيل", sharqia_drive: "تطبيق الشرقية" };
// مرضي نوعين: مرضى عادى (بيتحسب من الـ 10 أيام في السنة) وإصابة عمل (ملهاش حد) — sick_kind = sick / injury
// المرضي اللي العميل اعتمد منه جزء أو رفضه بيتقفل «معتمد» بعدد أيام — فبنوضّح ده في الشارة
const stTxt = e => e.status === "approved" && e.type === "sick" && e.approved_days != null && +e.approved_days < +e.days
  ? (+e.approved_days === 0 ? "العميل رفض — خ" : `معتمد ${esc(e.approved_days)} من ${esc(e.days)}`) : esc(ST[e.status] || e.status);
const isDis = e => e.type === "resign" && e.leave_kind === "dismiss";   // فصل من شيت الشرقية: نفس مسار الاستقالة وبيتسجل بسبب «فصل» (22-12)
const tyTxt = e => e.type === "sick" && e.sick_kind === "injury" ? "إصابة عمل" : isDis(e) ? "فصل" : (TY[e.type] || "—");
// اسم الكلاس من قيمة جاية من Firestore: حروف إنجليزي وشرطة بس (عشان مايبقاش فيه HTML)
const cls = v => String(v ?? "").replace(/[^a-z_-]/gi, "");
// الرموز الموحدة: ج إجازة، خ إجازة بدون أجر، م مرضي (العارضة القديمة بتتعرض ج)
const KINDS = { annual: "ج إجازة", casual: "ج إجازة", unpaid: "خ بدون أجر" };
// ===== العميل: الشرقية وسويفل بيخلصوا من HR تيما، وبيبسي والإمداد وشيبسي بيستنوا رد العميل =====
// الموقع المعروف: من config/sites (sick_client — 4ب-3). من غير موقع معروف (شيت الشرقية، إكسيل بشركة/فرع بس): من اسم الشركة زي الأول.
const anorm = s => String(s ?? "").replace(/[أإآ]/g, "ا").replace(/\s+/g, " ").trim();
const GROUP_AR = { pepsi: "بيبسي والإمداد", chipsy: "شيبسي", sharqia: "الشرقية", swvl: "سويفل" };
const NO_CLIENT = new Set(["sharqia", "swvl"]);   // مجموعات من غير رد عميل (HR تيما بس)
function groupOf(e) {
  const t = anorm([e.company, e.loc, e.site].join(" "));
  if (e.source === "sharqia_drive") return "sharqia";
  const si = siteInfo(e.site);
  if (si) return si.sick_client || si.company;   // موقع معروف: ملف العميل، ولو مالوش عميل: شركته (الشرقية)
  if (/شرقي/.test(t)) return "sharqia";
  if (/سويفل|swvl|swivel/i.test(t)) return "swvl";   // محمود 3-12: مرضي سويفل من HR تيما بس (كان بيروح لبيبسي غلط)
  if (/شيبس|chipsy|cfi/i.test(t) || sitesOf("chipsy").some(s => t.includes(s))) return "chipsy";
  return "pepsi";
}
// رد العميل للمرضي بس (بيبسي والإمداد / شيبسي). الإجازة والاستقالة بيتم اعتمادهم من HR تيما على طول
// الموقع المعروف: sick_client فاضى = من غير عميل. غير كده: من المجموعة (الشرقية وسويفل من غير عميل)
const needsClient = e => {
  if (e.type !== "sick") return false;
  const si = e.source === "sharqia_drive" ? null : siteInfo(e.site);
  return si ? si.sick_client !== "" : !NO_CLIENT.has(groupOf(e));
};
// الشرقية (22-12): كل حالاتها عليها site = «الشرقية للدخان» عشان فلتر الفروع، بس المكان اللي بيتعرض هو القطاع زي الأول (توينز 3…)
const SHARQIA = "الشرقية للدخان", SWVL_SITE = "كابتن سائق سويفل";
const placeOf = e => (e.site !== SHARQIA && e.site) || [e.company, e.loc].filter(Boolean).join(" — ") || e.site || "";
let ALL = [], ALL_LOADED = false, EDIT = null, CEDIT = null, XROWS = [], CROWS = [];
// المستني واللي اتعدل بعد القرار واللي مستني العميل: بيتسمعلهم على طول (دول اللي الـ HR محتاجهم).
// المعتمد والمرفوض: بيتحمّلوا بس لما الفلتر يتغيّر لهم — بدل ما الصفحة تقرا كل الحالات من أول يوم بصورها.
const LIVE_P = new Map(), LIVE_C = new Map(), LIVE_W = new Map(), LIVE_E = new Map(), DECIDED = new Map();
// نتيجة السيرفر على الاستقالة / الفصل المعتمد (record — record_events.py): قبل 23-12 ماكانتش بتظهر في أي صفحة
const msOf = t => t?.toMillis ? t.toMillis() : 0;
// السيرفر رفض ينفّذ القرار ده (مش قرار أحدث منه): محتاجة الـ HR
const srvErr = e => e.type === "resign" && e.status === "approved" && e.record?.result === "error" && !e.returned_on && msOf(e.decided_at) <= msOf(e.record.at);
const isLeft = e => e.type === "resign" && e.record?.result === "مشى" && !e.returned_on;
const LEFT_NOTE = "العامل متسجل «مشى» في السجل بسبب الحالة دي، ورفضها أو إرجاعها مش هيرجّعه «شغال» لوحده. لو لسه شغال: اعمله طلب إضافة بنفس الرقم القومي (هيرجع بكوده). ولو التاريخ بس غلط: رجّعها، صلّح التاريخ، واعتمدها تاني.";
function recNote(e) {
  if (srvErr(e)) return `السيرفر مانفذهاش: ${e.record.error || "خطأ"}\nدوس «رجّعها مستنية»، صلّحها، واعتمدها تاني.`;
  if (isLeft(e) && (e.status === "rejected" || e.status === "pending")) return LEFT_NOTE;
  if (e.type !== "resign" || e.status !== "approved" || e.returned_on) return "";
  if (/^مش في السجل/.test(e.record?.result || "")) return "العامل مش في السجل، فماتسجلش «مشى». لو ليه طلب إضافة مستني: اعتمده، والخروج هيتنفذ لوحده بعده.";
  if (!e.record && String(e.entry_date || "") > ymd(new Date())) return `هيتسجل «مشى» يوم ${dTxt(e.entry_date)}.`;
  return "";
}
let LOADED_ST = "pending";
// ===== حد تاني غيّر الحالة وانت فاتحها (23-12) =====
// كل قرار بيتأكد إن الحالة على السيرفر لسه زي ما ظهرت في الكارت. قبل كده القرار كان بيتكتب فوق قرار الـ HR التاني (المرفوض يبقى معتمد).
const verOf = e => JSON.stringify([...["status", "type", "from", "to", "entry_date", "approved_days"].map(k => String(e[k] ?? "")), !!e.changed,
  Object.entries(e.changed_data || {}).sort(([a], [b]) => a < b ? -1 : 1), msOf(e.decided_at), msOf(e.hr_ok_at)]);
const sameCase = (a, b) => verOf(a) === verOf(b);
const goneTxt = (e, now) => !now ? `${e.name || "الحالة"}: مابقتش موجودة — القرار ماتحفظش.`
  : `${e.name || "الحالة"}: حد تاني غيّرها وانت فاتحها (دلوقتي «${ST[now.status] || now.status}»${now.status !== "pending" && (now.decided_email || now.hr_ok_email) ? " — " + (now.decided_email || now.hr_ok_email) : ""}). قرارك ماتحفظش — راجع الكارت بعد ما اتحدّث وقرر تاني.`;
// نسخة جديدة لحالة واحدة من المعتمد / المرفوض اللي متحمّل (بدل ما نقرا القايمة كلها تاني مع كل قرار)
async function refreshOne(id) {
  if (LOADED_ST === "pending" || LOADED_ST === "client_wait") return;
  const at = LOADED_ST;
  try {
    const sn = await getDoc(doc(db, "hr_events", id)); if (at !== LOADED_ST) return;
    if (sn.exists() && (!at || sn.data().status === at)) DECIDED.set(id, { id, ...sn.data() }); else DECIDED.delete(id);
  } catch (e) { if (at === LOADED_ST) DECIDED.delete(id); }
  rebuild();
}
function rebuild() {
  const m = new Map(DECIDED); LIVE_E.forEach((v, k) => m.set(k, v));
  LIVE_C.forEach((v, k) => m.set(k, v)); LIVE_W.forEach((v, k) => m.set(k, v)); LIVE_P.forEach((v, k) => m.set(k, v));
  ALL = [...m.values()];
  const oldLv = [...LIVE_W.values()].filter(e => e.type !== "sick");
  $("old-lv").classList.toggle("hidden", !oldLv.length);
  $("cl-count").textContent = oldLv.length ? `${oldLv.length} إجازة` : "";
  const nTy = ty => [...LIVE_P.values()].filter(e => e.type === ty).length || "";
  $("tn-sick").textContent = nTy("sick"); $("tn-leave").textContent = nTy("leave"); $("tn-resign").textContent = nTy("resign");
  $("tn-client").textContent = LIVE_W.size || "";
  render();
}
async function loadDecided() {
  const st = $("f-st").value;
  if (st === "pending" || st === "client_wait") { DECIDED.clear(); LOADED_ST = st; return rebuild(); }
  show($("msg"), "info", "بيحمّل...");
  try {
    const sn = await getDocs(st ? evQ(where("status", "==", st)) : evQ());
    DECIDED.clear(); sn.forEach(d => DECIDED.set(d.id, { id: d.id, ...d.data() }));
    LOADED_ST = st; $("msg").className = "msg"; rebuild();
  } catch (e) { show($("msg"), "err", "مش قادر أحمّل الحالات: " + e.message); }
}
// ===== رفع إكسيل =====
const HEAD = ["الشركة", "الموقع", "الرقم القومى", "الكود", "الاسم", "النوع (إجازة / بدون أجر / مرضى / إصابة عمل)", "من", "لحد", "ملاحظات", "سبب الحالة المرضية", "المستشفى"];
$("tpl").onclick = () => {
  const ws = XLSX.utils.aoa_to_sheet([HEAD, ["شيبسي", "قطامية", "29001010101010", "", "مثال — امسح السطر ده", "مرضى", "2026-10-20", "2026-10-22", "", "التهاب حاد بالحلق", "مستشفى الصفا"]]);
  ws["!cols"] = HEAD.map((h, i) => ({ wch: i === 4 ? 30 : i === 5 ? 40 : i === 9 ? 34 : 16 }));
  const wb = XLSX.utils.book_new(); wb.Workbook = { Views: [{ RTL: true }] }; XLSX.utils.book_append_sheet(wb, ws, "إجازات ومرضي");
  XLSX.writeFile(wb, "شكل رفع الإجازات والمرضي.xlsx");
};
const pad2 = n => String(n).padStart(2, "0");
// تاريخ اليوم بتوقيت الجهاز (القاهرة) — toISOString بيرجع تاريخ UTC فبعد 12 بالليل بيطلّع امبارح
const ymd = d => d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
function toISO(v) {
  if (v instanceof Date && !isNaN(v)) { const u = new Date(Math.round((v.getTime() - v.getTimezoneOffset() * 60000) / 864e5) * 864e5); return u.getUTCFullYear() + "-" + pad2(u.getUTCMonth() + 1) + "-" + pad2(u.getUTCDate()); }
  // ١٧/١٢/٢٠٢٦ بالأرقام العربي، وبمسافات أو نقط (15.12.2026)، ومن غير علامات الاتجاه المخفية. تاريخ مش موجود (12/15/2026 أو 31/09) = مش مفهوم
  const t = enDigits(v).replace(/[\u200e\u200f\u061c\u202a-\u202e\u2066-\u2069\s]/g, ""); let m;
  const real = (y, mo, d) => { const x = new Date(Date.UTC(+y, +mo - 1, +d)); return x.getUTCFullYear() === +y && x.getUTCMonth() === +mo - 1 && x.getUTCDate() === +d ? y + "-" + pad2(+mo) + "-" + pad2(+d) : ""; };
  if ((m = t.match(/^(\d{4})[\/.-](\d{1,2})[\/.-](\d{1,2})$/))) return real(m[1], m[2], m[3]);
  if ((m = t.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/))) return real(m[3], m[2], m[1]);   // يوم/شهر/سنة
  return "";
}
// اسم الموقع في الإكسيل ← فرع من البوابة (بعد توحيد الحروف والمسافات)
const siteKey = t => anorm(t).replace(/ى/g, "ي").replace(/ة/g, "ه");
const siteOfLoc = loc => SUP_SITES.find(s => siteKey(s) === siteKey(loc)) || "";
// النوع من الإكسيل: بدون أجر = خ، أي إجازة تانية (سنوي / عارضة / إجازة) = ج
// الإجازة والمرضي وإصابة العمل في بيبسي وشيبسي والإمداد (مواقع البوابة) للأساسي بس: العامل لازم يكون على كشف الموقع كأساسي (أو جديد على الكشف).
// الشرقية والإكسيل اللي مالوش موقع من البوابة مش بيتأثروا. لو الكشف ماتقراش (صلاحية/نت) مش بنمنع.
const ROSTERS = {};
async function rosterOf(site) {
  if (!(site in ROSTERS)) { try { const d = await getDoc(doc(db, "rosters", site)); ROSTERS[site] = d.exists() ? d.data().workers || [] : null; } catch (e) { ROSTERS[site] = null; } }
  return ROSTERS[site];
}
async function basicOk(site, nid, code) {
  if (!site || !SUP_SITES.includes(site)) return true;
  const ws = await rosterOf(site); if (!ws) return true;
  const w = ws.find(x => (nid && x.nid === String(nid)) || (code && x.code === String(code)));
  return !!w && isBasic(w.type);
}
// العامل من السجل الموحد (workers) بالرقم القومي، ولو مفيش بالكود — مش من عمود «الموقع» في الشيت.
// منه بييجي الكود والرقم القومي والاسم والموقع والوظيفة. السجل مقفول على محمود بس دلوقتي، فباقي الحسابات بتدوّر
// في كشوف المواقع (rosters) — ودي من السجل نفسه وفيها كل الأساسيين الشغالين (الإجازة والمرضي للأساسي بس أصلاً).
let REC_OK = true;
const RECS = {};
async function recOf(nid, code) {
  const k = (nid || "") + "|" + (code || "");
  if (k in RECS) return RECS[k];
  let w = null;
  if (REC_OK) {
    try {
      let ds = nid ? (await getDocs(query(collection(db, "workers"), where("nid", "==", nid)))).docs : [];
      if (!ds.length && code) { const d = await getDoc(doc(db, "workers", code)); if (d.exists()) ds = [d]; }
      const all = ds.map(d => ({ ...d.data(), code: d.data().code || d.id }));
      w = all.find(x => x.status === "شغال") || all[0] || null;
    } catch (e) { if (e.code === "permission-denied") REC_OK = false; }
  }
  if (!w && !REC_OK) {
    for (const site of SUP_SITES) {
      const x = ((await rosterOf(site)) || []).find(y => (nid && y.nid === nid) || (!nid && code && y.code === code));
      if (x) { w = { ...x, site }; break; }
    }
  }
  return (RECS[k] = w);
}
// رقم حالة الإكسيل: نفس العامل (زي ما هو في الشيت) + نفس «من» + نفس النوع = نفس الحالة
const idOf = r => `xl__${r._k || r.nid || r.code}__${r.from}__${r.type}${r.kind ? "_" + r.kind : ""}`;
// ===== حالتين لنفس العامل على نفس الأيام =====
// أي إجازة أو مرضي أو إصابة لنفس العامل ومش مرفوضة من HR تيما بتمنع حالة تانية تدخل في أيامها — من الإكسيل ومن الاعتماد.
// حتى لو العميل رفضها: أيامها اتحسبت خ، ولو هتتراجع يبقى بـ «رجّع لـ HR تيما» على نفس الحالة مش بحالة جديدة.
const CASES = {};
async function workerCases(nid, code) {
  const k = (nid || "") + "|" + (code || "");
  if (!(k in CASES)) {
    const out = new Map(), c = collection(db, "hr_events");
    // HR بفروع: الـ Rules بتطلب فلتر الفروع في القراية
    const scope = q => SCOPED ? query(q, where("site", "in", SCOPED.slice(0, 30))) : q;
    const qs = [];
    if (nid) qs.push(scope(query(c, where("nid", "==", String(nid)))));
    if (code) qs.push(scope(query(c, where("code", "==", String(code)))));
    for (const q of qs) (await getDocs(q)).forEach(d => out.set(d.id, { id: d.id, ...d.data() }));
    CASES[k] = out;
  }
  // آخر نسخة من اللي متحمّل في الصفحة (لو حالة اتغيّرت من ساعة القراية)
  const out = new Map(CASES[k]);
  ALL.forEach(x => { if ((nid && x.nid === String(nid)) || (code && String(x.code) === String(code))) out.set(x.id, x); });
  return [...out.values()];
}
const clashesOf = (list, selfId, from, to) => list.filter(x => x.id !== selfId && ["sick", "leave"].includes(x.type) && x.status !== "rejected"
  && x.from && x.to && from && to && x.from <= to && from <= x.to);
const SRC_AR = { supervisor: "طلب مشرف", excel_hr: "إكسيل HR", sharqia_drive: "شيت الشرقية" };
const clashTxt = list => list.map(x => `${tyTxt(x)} من ${dTxt(x.from)} لحد ${dTxt(x.to)} — ${ST[x.status] || x.status}${SRC_AR[x.source] ? " (" + SRC_AR[x.source] + ")" : ""}`).join("\n");
async function clashMsg(ev, selfId, from, to) {
  const cl = clashesOf(await workerCases(ev.nid, ev.code), selfId, from, to);
  return cl.length ? `${ev.name || ev.nid || ev.code} عنده حالة تانية داخلة في نفس الأيام — عدّل التواريخ أو ارفض واحدة منهم الأول:\n` + clashTxt(cl) : "";
}
// اللي اتغيّر في الشيت بعد القرار (changed_data): خانات الشيت بس هي اللي بتتنسخ للحالة مع القرار — أي مفتاح تاني بيتساب
// 30-12: «من» وتاريخ الاستقالة والنوع والوظيفة كانوا بيظهروا للـ HR ومابيتنسخوش، فالاعتماد كان بيسيب القديم والعلامة بتتشال.
const CHG_KEYS = ["company", "loc", "name", "job", "type", "from", "to", "entry_date", "days", "reason", "sick_kind", "cause", "hospital"];
function chgOf(ev) {
  if (!ev.changed || !ev.changed_data) return {};
  const u = Object.fromEntries(Object.entries(ev.changed_data).filter(([k]) => CHG_KEYS.includes(k)));
  if ("type" in u && !TY[u.type]) delete u.type;   // نوع مش معروف: يفضل القديم
  const n = { ...ev, ...u }, newType = n.type !== ev.type;
  if (n.type === "sick") { if (newType || "sick_kind" in u) u.sick_kind = n.sick_kind === "injury" ? "injury" : "sick"; if (newType) u.kind = ""; }
  else if (newType || "sick_kind" in u) Object.assign(u, { sick_kind: null, cause: null, hospital: null });
  if (n.type === "resign") { if (newType) Object.assign(u, { from: "", to: "", days: "", kind: "" }); }
  else if (("from" in u || "to" in u) && !("days" in u) && n.from && n.to >= n.from) u.days = String(workDays(n.from, n.to));
  if (newType || "sick_kind" in u) u.type_ar = tyTxt({ type: n.type, sick_kind: u.sick_kind, leave_kind: ev.leave_kind });
  return u;
}
// الحالة زي ما هتبقى بعد القرار: خانات الكتابة وصندوق «تعديل» بيتملوا منها
const nowOf = ev => ({ ...ev, ...chgOf(ev) });
const kindOf = t => /اصاب|إصاب/.test(t) ? ["sick", "", "injury"] : /مرض/.test(t) ? ["sick", "", "sick"] : /بدون/.test(t) ? ["leave", "unpaid"] : /سنو|عارض|اجاز|إجاز/.test(t) ? ["leave", "annual"] : [null, null];
// من الضهر مش من نص الليل: ليلة التوقيت الصيفي (آخر جمعة في أبريل) مالهاش 12 بالليل، وكانت بتنقّص آخر يوم
function workDays(f, t) { let n = 0; for (let d = new Date(f + "T12:00"); d <= new Date(t + "T12:00"); d.setDate(d.getDate() + 1)) if (d.getDay() !== 5) n++; return n; }
$("xf").onchange = async () => {
  XROWS = []; $("xsave").disabled = true;
  const f = $("xf").files[0]; if (!f) return;
  try {
    const wb = XLSX.read(await f.arrayBuffer(), { cellDates: true });
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: "" }).slice(1);
    const bad = [], oneDay = [];
    rows.forEach((r, i) => {
      if (!r.some(v => String(v).trim())) return;
      // الأرقام العربي (٢٩٩… منسوخة من واتساب مثلاً) ← إنجليزي قبل ما نشيل أي حاجة مش رقم — \D بيمسحها (شكوى الـ HR 17-12)
      const nid = enDigits(r[2]).replace(/\D/g, ""), code = enDigits(r[3]).trim(), [type, kind, sk] = kindOf(String(r[5])), from = toISO(r[6]), toIn = String(r[7] ?? "").trim(), toD = toISO(r[7]), to = toIn ? toD : from;   // «لحد» فاضية = يوم واحد
      const cause = String(r[9] ?? "").trim(), hospital = String(r[10] ?? "").trim();
      const row = { source: "excel_hr", company: String(r[0]).trim(), loc: String(r[1]).trim(), nid, code, name: String(r[4]).trim(), type, kind, type_ar: sk === "injury" ? "إصابة عمل" : TY[type],
        from, to, days: String(workDays(from, to)), reason: String(r[8]).trim() };
      if (type === "sick") Object.assign(row, { sick_kind: sk, cause, hospital });
      // _k = الرقم القومي أو الكود زي ما هو في الشيت: رقم الحالة بيتبني منه، عشان رفع نفس الشيت تاني يلاقي حالته القديمة
      row._k = nid || code;
      const why = (!nid && !code) ? "مفيش رقم قومي ولا كود" : (nid && nid.length !== 14) ? "الرقم القومي مش 14 رقم" : !type ? "النوع مش مفهوم" : !from ? `تاريخ «من» مش مفهوم${String(r[6]).trim() ? ` (${String(r[6]).trim()})` : ""} — اكتبه زي 17/12/2026` : !to ? `تاريخ «لحد» مش مفهوم (${toIn}) — اكتبه زي 17/12/2026` : to < from ? "«لحد» قبل «من»" : "";
      if (why) return bad.push(`سطر ${i + 2}: ${why}`);
      row._line = i + 2; if (!toIn) oneDay.push(i + 2);
      XROWS.push(row);
    });
    const keep = [], fixed = [], notFound = [];
    show($("xmsg"), "info", "بيدوّر على العمال في السجل…");
    for (const row of XROWS) {
      // الموقع والوظيفة والاسم والكود من السجل. لو العامل مش في السجل: الموقع من عمود «الموقع» زي الأول
      const w = await recOf(row.nid, row.code);
      // الموقع من السجل لو هو فرع من البوابة بس — عمال الشرقية موقعهم في السجل خط/قطاع (توينز ...)، وحالاتهم بتاخد «الشرقية للدخان» تحت
      const recSite = w && SUP_SITES.includes(w.site) ? w.site : "";
      if (w) {
        if (recSite && row.loc && siteOfLoc(row.loc) !== recSite) fixed.push(`سطر ${row._line}: «${row.loc}» ← ${recSite}`);
        if (w.nid) row.nid = String(w.nid);
        if (w.code) row.code = String(w.code);
        if (w.name) row.name = w.name;
        if (w.job) row.job = w.job;
      } else notFound.push(row._line);
      // الشرقية وسويفل: من شركة العامل في السجل، ولو مش مقري من الشيت — من غير الفرع الـ HR اللي فرعه الشرقية مايشوفش الحالة
      const co = w?.company ? groupOf({ company: w.company }) : groupOf(row);
      const site = recSite || siteOfLoc(row.loc) || (co === "sharqia" ? SHARQIA : co === "swvl" ? SWVL_SITE : "");
      if (site) row.site = site;
      // المرضي اللي HR بيرفعه بيعدّي على العميل على طول — فلازم السبب والمستشفى عشان شيت العميل
      const toCl = row.type === "sick" && needsClient(row);
      const why = toCl && !row.cause ? "سبب الحالة فاضي" : toCl && !row.hospital ? "المستشفى فاضي"
        : SCOPED && !SCOPED.includes(row.site) ? `${row.name || row.nid || row.code} موقعه «${row.site || row.loc}» مش من فروعك` : "";
      if (why) { bad.push(`سطر ${row._line}: ${why}`); continue; }
      // الإجازات والمرضي لغير الأساسي في مواقع البوابة مش بتترفع
      if ((row.type === "leave" || row.type === "sick") && !(await basicOk(row.site, row.nid, row.code))) { bad.push(`سطر ${row._line}: ${row.name || row.nid} مش أساسي في ${row.site} — الإجازة والمرضي للأساسي بس`); continue; }
      // حالة تانية لنفس العامل على نفس الأيام: في البوابة (غير نفس السطر لو اترفع قبل كده) أو في سطر تاني في نفس الشيت
      const id = idOf(row);
      const cl = clashesOf(await workerCases(row.nid, row.code), id, row.from, row.to);
      const inFile = keep.find(x => ((row.nid && x.nid === row.nid) || (row.code && x.code === row.code)) && x.from <= row.to && row.from <= x.to);
      if (cl.length) { bad.push(`سطر ${row._line}: ${row.name || row.nid} عنده حالة تانية في نفس الأيام — ` + clashTxt(cl).split("\n").join(" / ")); continue; }
      if (inFile) { bad.push(`سطر ${row._line}: ${row.name || row.nid} — أيامه داخلة في سطر ${inFile._line} في نفس الشيت`); continue; }
      keep.push(row);
    }
    XROWS = keep;
    const info = (fixed.length ? `\n${fixed.length} سطر الموقع اتاخد من السجل بدل اللي في الشيت:\n` + fixed.slice(0, 20).join("\n") : "")
      + (notFound.length ? `\nسطور مش لاقيها في السجل (الموقع من الشيت): ${notFound.slice(0, 30).join("، ")}` : "")
      + (keep.some(r => oneDay.includes(r._line)) ? `\n«لحد» فاضية، فاتحسبت يوم واحد — سطر: ${keep.filter(r => oneDay.includes(r._line)).slice(0, 30).map(r => r._line).join("، ")}` : "");
    show($("xmsg"), bad.length ? "err" : "ok", `${XROWS.length} سطر سليم` + (bad.length ? ` — و${bad.length} فيهم مشكلة ومش هيترفعوا:\n` + bad.slice(0, 20).join("\n") : "") + info);
    $("xsave").disabled = !XROWS.length;
  } catch (e) { show($("xmsg"), "err", "الملف ماتقراش: " + e.message); }
};
// HR بفروع: القواعد بترفض السؤال عن حالة مش موجودة (زي ما بترفض حالة فرع تاني)، فالسطر الجديد كان بيوقف الملف كله. null = مش موجودة أو مش من فروعه
async function caseSnap(id) {
  try { return await getDoc(doc(db, "hr_events", id)); } catch (e) { if (SCOPED && e.code === "permission-denied") return null; throw e; }
}
$("xsave").onclick = async () => {
  if (!ALL_LOADED) return show($("xmsg"), "err", "لسه بيحمّل الحالات الموجودة — استنى ثانية وجرّب تاني.");
  const u = auth.currentUser, today = ymd(new Date()); let n = 0, same = 0, upd = 0, nDirect = 0;
  $("xsave").disabled = true;
  // السطر اللي اترفع قبل كده (نفس العامل + نفس «من» + نفس النوع) مش بيتكتب فوقه، عشان قرار الـ HR ميرجعش «مستني».
  // لو اتغيّر فيه حاجة (زي «لحد»): لو لسه مستني بيتحدّث، ولو اتاخد فيه قرار بيتعلّم «اتعدل بعد القرار — راجعه».
  // من القوايم الحية بس — نسخة «الكل / المعتمد» ممكن تكون قديمة
  const byId = new Map([...LIVE_C, ...LIVE_W, ...LIVE_P]);
  // السطور اللي مش في اللي محمّل دلوقتي (ممكن يكون تم اعتمادها قبل كده): نتأكد منها واحدة واحدة
  try {
    const miss = [...new Set(XROWS.map(idOf))].filter(id => !byId.has(id));
    (await Promise.all(miss.map(id => caseSnap(id)))).forEach(sn => { if (sn?.exists()) byId.set(sn.id, { id: sn.id, ...sn.data() }); });
  } catch (e) { $("xsave").disabled = false; return show($("xmsg"), "err", "مش قادر أتأكد من الحالات الموجودة: " + e.message); }
  // الاسم بييجي من السجل، فمش بيتقارن (عشان رفع شيت قديم تاني مايعلّمش حالات اتاخد فيها قرار «اتعدل»)
  const FIELDS = ["company", "loc", "to", "days", "reason", "sick_kind", "cause", "hospital"];
  const fail = [];   // سطر وقع: الباقي بيكمّل، والواقع بيفضل يتجرّب تاني
  for (const r of XROWS) {
    try {
      const id = idOf(r);
      const ex = byId.get(id);
      if (!ex) {
        // مرضي بيبسي والإمداد / شيبسي: معتمد من HR تيما على طول ← «مستني رد العميل». غير كده «مستني HR تيما» زي الأول
        const direct = r.type === "sick" && needsClient(r);
        const st = direct ? { status: "client_wait", hr_ok_by: u.uid, hr_ok_email: actorEmail(u), hr_ok_at: serverTimestamp(), client_group: groupOf(r) } : { status: "pending" };
        const { _k, _line, ...data } = r;
        await setDoc(doc(db, "hr_events", id), { ...data, entry_date: today, ...st, by_email: actorEmail(u), uploaded_by: u.uid, created_at: serverTimestamp() });
        byId.set(id, { id, ...data, status: st.status }); n++; if (direct) nDirect++;
        continue;
      }
      const diff = {}; FIELDS.forEach(k => { if (String(ex[k] ?? "") !== String(r[k] ?? "")) diff[k] = r[k]; });
      if (!Object.keys(diff).length) { same++; continue; }
      await updateDoc(doc(db, "hr_events", id), ex.status === "pending" ? diff : { changed: true, changed_data: diff });
      upd++;
    } catch (e) { fail.push({ r, why: e.code === "permission-denied" ? "مش مسموح للحساب ده (ممكن متسجلة على فرع تاني)" : e.message }); }
  }
  if (fail.length) {
    XROWS = fail.map(x => x.r); $("xsave").disabled = false;
    return show($("xmsg"), "err", `اترفع ${n} جديد و${upd} تعديل` + (same ? ` و${same} زي ما هو` : "") + `. و${fail.length} سطر ماترفعوش («احفظ» تاني بيجرّبهم هم بس):\n` + fail.slice(0, 20).map(x => `سطر ${x.r._line}: ${x.r.name || x.r.nid || x.r.code} — ${x.why}`).join("\n"));
  }
  show($("xmsg"), "ok", `اترفع ${n} سطر جديد` + (nDirect ? ` — منهم ${nDirect} مرضي راحوا «مستني رد العميل» على طول، والباقي تحت «مستني HR تيما».` : ` — هتلاقيهم تحت «مستني HR تيما».`)
      + (upd ? ` و${upd} سطر اتغيّر عن المترفع قبل كده (اللي اتاخد فيه قرار متعلّم «راجعه»).` : "")
    + (same ? ` و${same} سطر زي ما هو.` : "")); $("xf").value = ""; XROWS = [];
};

// ===== إجازات قديمة كانت «مستني رد العميل» قبل ما الإجازة تبطّل تستنى العميل: اعتماد مرة واحدة =====
$("old-lv-ok").onclick = async () => {
  const list = [...LIVE_W.values()].filter(e => e.type !== "sick");
  if (!list.length) return;
  if (!(await ask(`هتعتمد ${list.length} إجازة كانت مستنية العميل. متأكد؟`, { ok: "اعتمد" }))) return;
  if (list.some(e => !LIVE_W.has(e.id) || !sameCase(LIVE_W.get(e.id), e))) return show($("cl-msg"), "err", "في إجازة منهم اتغيّرت وانت بتأكد — دوس تاني.");
  const u = auth.currentUser; let n = 0; $("old-lv-ok").disabled = true;
  try {
    for (let i = 0; i < list.length; i += 400) {
      const b = writeBatch(db);
      list.slice(i, i + 400).forEach(e => b.update(doc(db, "hr_events", e.id), { status: "approved", decided_by: u.uid, decided_email: actorEmail(u), decided_at: serverTimestamp() }));
      await b.commit(); n += Math.min(400, list.length - i);
    }
    show($("msg"), "ok", `تم اعتماد ${n} إجازة.`);
  } catch (e) { show($("cl-msg"), "err", `تم اعتماد ${n} ووقف عند خطأ: ` + (e.code === "permission-denied" ? "مش مسموح للحساب ده — لو اتكررت كلّم الإدارة." : e.message)); }
  $("old-lv-ok").disabled = false;
};
function clientUpd(ev, dec, from, to, note) {
  const u = auth.currentUser, moved = dec === "approved" && (from !== ev.from || to !== ev.to);
  const upd = { status: dec, decided_by: u.uid, decided_email: actorEmail(u), decided_at: serverTimestamp(),
    client: { decision: moved ? "modified" : dec, from: dec === "approved" ? from : "", to: dec === "approved" ? to : "", note: note || "", by_email: actorEmail(u) } };
  if (moved) Object.assign(upd, { from, to, days: String(workDays(from, to)),
    original: ev.original || { type: ev.type, from: ev.from || "", to: ev.to || "", entry_date: ev.entry_date || "" } });
  return upd;
}

// ===== المرضي: شيت للعميل بنفس شكله، وشيت رد بالأيام المعتمدة =====
// القاعدة عند العميل: 10 أيام مرضى في السنة، وإصابة العمل ملهاش حد. العميل بيرد بالاستثناءات بس.
// المراحل: الشهر الميلادي على مرحلتين — 1 → 20 و 21 → آخر الشهر. الحالة بتتصدّر من «من» بتاعتها لحد آخر المرحلة بس،
// ورد العميل بيتطبق على الجزء ده بس: الحالة بتتقفل لحد آخر المرحلة، والباقي بيبقى حالة جديدة «في انتظار الموافقة» (امتداد لنفس الحالة).
const branchOf = e => (e.site !== SHARQIA && e.site) || e.loc || e.company || e.site || "";
const dmy = iso => iso ? iso.slice(8, 10) + "/" + iso.slice(5, 7) + "/" + iso.slice(0, 4) : "";
const skTxt = e => e.sick_kind === "injury" ? "اصابة عمل" : "مرضى";
const wKey = e => e.nid || "c:" + (e.code || e.id);
const monthEnd = ym => { const d = new Date(ym + "-01T00:00"); d.setMonth(d.getMonth() + 1); d.setDate(0); return ymd(d); };
const dayBefore = d => { const x = new Date(d + "T00:00"); x.setDate(x.getDate() - 1); return ymd(x); };
function setStage(n) {
  const ym = $("sk-month").value || ymd(new Date()).slice(0, 7);
  $("sk-month").value = ym;
  $("sk-from").value = ym + (n === 1 ? "-01" : "-21");
  $("sk-to").value = n === 1 ? ym + "-20" : monthEnd(ym);
  skPeriodCount();
}
$("sk-st1").onclick = () => setStage(1); $("sk-st2").onclick = () => setStage(2);
// الفترة اللي اتختارت فوق أزرار التصدير: الحالة بتدخل لو أي يوم من مدتها (من → لحد) جوه الفترة
const skPeriod = () => { let f = $("sk-from").value, t = $("sk-to").value; if (f && t && t < f) [f, t] = [t, f]; return { f, t }; };
const inSkPeriod = e => { const { f, t } = skPeriod(), a = e.from || e.entry_date || "", b = e.to || a;
  return (!t || !a || a <= t) && (!f || !b || b >= f); };
const skPeriodTxt = () => { const { f, t } = skPeriod(); return f && t ? ` (الفترة ${dmy(f)} → ${dmy(t)})` : ""; };
const skPeriodFile = () => { const { f, t } = skPeriod(); return f && t ? ` ${f} الى ${t}` : ""; };
// آخر يوم من الحالة في المرحلة دي: «لحد» بتاعتها أو آخر المرحلة (أيهما أقرب)
const skCut = e => { const { t } = skPeriod(), to = e.to || e.from; return t && to > t ? t : to; };
const skDays = e => workDays(e.from, skCut(e));
const needPeriod = () => { const { f, t } = skPeriod(); if (f && t) return false; show($("sk-msg"), "err", "اختار المرحلة الأول: الشهر، وبعدين «المرحلة الأولى» أو «المرحلة التانية»."); return true; };
const sickWaiting = g => [...LIVE_W.values()].filter(e => e.type === "sick" && e.from && groupOf(e) === g && inSkPeriod(e))
  .sort((a, b) => branchOf(a).localeCompare(branchOf(b)) || String(a.name).localeCompare(String(b.name)) || String(a.from).localeCompare(String(b.from)));
const cutNote = list => { const n = list.filter(e => skCut(e) < (e.to || e.from)).length;
  return n ? `\n${n} حالة مكملة بعد ${dmy(skPeriod().t)} — اتحسبت لحد آخر المرحلة بس، والباقي هيفضل «في انتظار الموافقة» للمرحلة الجاية لما ترفع رد العميل.` : ""; };
function sheetOut(aoa, cols, name, fname) {
  const ws = XLSX.utils.aoa_to_sheet(aoa); ws["!cols"] = cols.map(w => ({ wch: w }));
  const wb = XLSX.utils.book_new(); wb.Workbook = { Views: [{ RTL: true }] }; XLSX.utils.book_append_sheet(wb, ws, name);
  XLSX.writeFile(wb, fname);
}
const SK_HEAD = ["رقم الطلب", "المورد", "اسم المريض", "الفرع", "الوظيفة", "سبب الحالة المرضية", "تاريخ التعيين", "من", "الى", "عدد الايام", "المستشفى", "الرقم القومى", "نوع الحالة", "ملاحظات"];
async function exportSick(g) {
  if (needPeriod()) return;
  const list = sickWaiting(g);
  if (!list.length) return show($("sk-msg"), "info", `مفيش مرضي مستني رد ${GROUP_AR[g]}${skPeriodTxt()}.`);
  const miss = list.filter(e => !e.cause || !e.hospital);
  const total = list.reduce((t, e) => t + skDays(e), 0);
  const rows = list.map(e => [e.id, "تيما", e.name || "", branchOf(e), e.job || "", e.cause || "", dmy(e.hire_date || ""), dmy(e.from), dmy(skCut(e)),
    skDays(e), e.hospital || "", String(e.nid || ""), skTxt(e), e.sick_kind === "injury" ? "اصابة عمل بمحضر مختوم" : (e.reason || "")]);
  sheetOut([SK_HEAD, ...rows, ["", "", "", "", "", "", "", "", "الاجمالى", total]], [12, 7, 30, 14, 14, 34, 12, 11, 11, 9, 16, 17, 11, 22], "المرضى", `مرضى ${GROUP_AR[g]}${skPeriodFile()}.xlsx`);
  const notSent = list.filter(e => !e.sent_at);
  try {
    for (let i = 0; i < notSent.length; i += 400) {
      const b = writeBatch(db);
      notSent.slice(i, i + 400).forEach(e => b.update(doc(db, "hr_events", e.id), { sent_at: serverTimestamp(), sent_email: actorEmail(auth.currentUser) }));
      await b.commit();
    }
    show($("sk-msg"), miss.length ? "err" : "ok", `اتصدّر ${list.length} حالة مرضي لـ ${GROUP_AR[g]}${skPeriodTxt()} — ${cnt(total, "يوم")}.` + cutNote(list)
      + (miss.length ? `\nخلي بالك: ${miss.length} حالة ناقصها السبب أو المستشفى: ` + miss.slice(0, 10).map(e => e.name).join("، ") : ""));
  } catch (e) { show($("sk-msg"), "err", "الملف اتصدّر، بس ماتعلّمتش إنها اتبعتت: " + e.message); }
}
const SKR_HEAD = ["رقم الطلب", "اسم المريض", "الرقم القومى", "الفرع", "من", "الى", "نوع الحالة", "عدد الايام", "Limit", "الايام المعتمدة"];
function replySheet(g) {
  if (needPeriod()) return;
  const list = sickWaiting(g);
  if (!list.length) return show($("sk-msg"), "info", `مفيش مرضي مستني رد ${GROUP_AR[g]}${skPeriodTxt()}.`);
  const total = list.reduce((t, e) => t + skDays(e), 0);
  const rows = list.map(e => [e.id, e.name || "", String(e.nid || ""), branchOf(e), dmy(e.from), dmy(skCut(e)), skTxt(e), skDays(e), "", skDays(e)]);
  sheetOut([SKR_HEAD, ...rows, ["", "", "", "", "", "", "الاجمالى", total, "", total]], [12, 30, 17, 14, 11, 11, 11, 9, 8, 12], "رد العميل", `رد مرضى ${GROUP_AR[g]}${skPeriodFile()}.xlsx`);
  show($("sk-msg"), "info", `نزل شيت الرد (${list.length} حالة${skPeriodTxt()}). عدّل «الأيام المعتمدة» للحالات اللي في رد العميل بس، وارفعه. ماتغيّرش «من» و«الى».` + cutNote(list));
}
// كام حالة في الفترة دي لكل عميل (بيتحدث مع تغيير التاريخ)
function skPeriodCount() {
  const n = g => sickWaiting(g).length, { f, t } = skPeriod();
  $("sk-period").textContent = f && t
    ? `في الفترة دي: بيبسي والإمداد ${n("pepsi")} حالة — شيبسي ${n("chipsy")} حالة`
    : "اختار المرحلة الأول";
}
$("sk-from").onchange = skPeriodCount; $("sk-to").onchange = skPeriodCount;
$("sk-exp-pepsi").onclick = () => exportSick("pepsi");
$("sk-exp-chipsy").onclick = () => exportSick("chipsy");
$("sk-rep-pepsi").onclick = () => replySheet("pepsi");
$("sk-rep-chipsy").onclick = () => replySheet("chipsy");
// الأيام المعتمدة لكل عامل = مجموع اللي مكتوب في سطوره، وبتتوزّع على فتراته من الأقدم (كل فترة لحد أيامها في المرحلة)
function spread(items, total) {
  let left = total; const out = new Map();
  [...items].sort((a, b) => String(a.ev.from).localeCompare(String(b.ev.from))).forEach(x => { const a = Math.min(left, x.sd); out.set(x.ev.id, a); left -= a; });
  return out;
}
let SKROWS = [];
const numOf = v => { const t = String(v ?? "").trim().replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d)); return t === "" ? null : /^\d+$/.test(t) ? +t : NaN; };
function skCheck() {
  const t = numOf($("sk-total").value);
  const sum = SKROWS.reduce((s, x) => s + x.a, 0);
  $("sk-save").disabled = !SKROWS.length || t == null || isNaN(t) || t !== sum;
  return { t, sum };
}
$("sk-total").oninput = () => {
  if (!SKROWS.length) return;
  const { t, sum } = skCheck();
  if (t != null && !isNaN(t)) show($("sk-msg"), t === sum ? "ok" : "err", (t === sum ? "الإجمالي مطابق ✓ — دوس «احفظ رد العميل»." : `الإجمالي مش مطابق: الشيت ${sum} وإيميل العميل ${t} — الفرق ${sum - t}.`) + "\n" + SKSUM);
};
let SKSUM = "";
$("sk-file").onchange = async () => {
  SKROWS = []; SKSUM = ""; $("sk-save").disabled = true;
  const f = $("sk-file").files[0]; if (!f) return;
  try {
    const wb = XLSX.read(await f.arrayBuffer(), { cellDates: true });
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: "" });
    const H = (rows[0] || []).map(h => anorm(h));
    const col = re => H.findIndex(h => re.test(h));
    const iId = col(/رقم الطلب/), iA = col(/الايام المعتمد/), iL = col(/^limit$/i), iTo = col(/^الى$/);
    if (iId < 0 || iA < 0 || iTo < 0) return show($("sk-msg"), "err", "ده مش شيت الرد اللي نزل من هنا (مش لاقي «رقم الطلب» أو «الى» أو «الايام المعتمدة»).");
    const bad = [], seen = new Set(), groups = new Map();
    rows.slice(1).forEach((r, i) => {
      const id = String(r[iId] || "").trim(); if (!id) return;   // سطر الإجمالي
      const line = `سطر ${i + 2}`;
      if (seen.has(id)) return bad.push(`${line}: الحالة متكررة`); seen.add(id);
      const ev = LIVE_W.get(id);
      if (!ev) return bad.push(`${line}: الحالة دي مش مستنية رد العميل: تم تسجيل ردها قبل كده، أو تم ردها لـ HR تيما`);
      if (ev.type !== "sick") return bad.push(`${line}: دي مش حالة مرضي`);
      // «الى» في شيت الرد = آخر يوم في المرحلة اللي العميل رد عليها (الباقي بيفضل مستني)
      const cut = toISO(r[iTo]), evTo = ev.to || ev.from;
      if (!ev.from || !cut || cut < ev.from || cut > evTo) return bad.push(`${line}: «الى» لازم تاريخ بين ${dmy(ev.from)} و ${dmy(evTo)} — ماتغيّرهاش في شيت الرد`);
      const a = numOf(r[iA]), lim = iL >= 0 ? numOf(r[iL]) : null;
      if (Number.isNaN(a)) return bad.push(`${line}: «الأيام المعتمدة» لازم رقم صحيح`);
      if (Number.isNaN(lim)) return bad.push(`${line}: الـ Limit لازم رقم (أو فاضي)`);
      const k = wKey(ev); if (!groups.has(k)) groups.set(k, { items: [], vals: [], lim: null });
      const gr = groups.get(k); gr.items.push({ ev, cut, sd: workDays(ev.from, cut) }); gr.vals.push(a); if (lim != null) gr.lim = lim;
    });
    for (const gr of groups.values()) {
      const name = gr.items[0].ev.name, max = gr.items.reduce((t, x) => t + x.sd, 0);
      if (gr.vals.every(v => v == null)) { bad.push(`${name}: «الأيام المعتمدة» فاضية`); continue; }
      const T = gr.vals.reduce((t, v) => t + (v || 0), 0);
      if (T > max) { bad.push(`${name}: معتمد ${T} وهو طالب ${max} بس في المرحلة دي`); continue; }
      spread(gr.items, T).forEach((a, id) => { const x = gr.items.find(y => y.ev.id === id); SKROWS.push({ ...x, a, lim: gr.lim }); });
    }
    if (bad.length) { SKROWS = []; return show($("sk-msg"), "err", `الشيت فيه ${bad.length} مشكلة — صلّحها وارفعه تاني (مفيش حاجة اتحفظت):\n` + bad.slice(0, 25).join("\n")); }
    const full = SKROWS.filter(x => x.a === x.sd).length, zero = SKROWS.filter(x => x.a === 0).length, part = SKROWS.length - full - zero;
    const req = SKROWS.reduce((t, x) => t + x.sd, 0), sum = SKROWS.reduce((t, x) => t + x.a, 0);
    const nCut = SKROWS.filter(x => x.cut < (x.ev.to || x.ev.from)).length;
    SKSUM = `${SKROWS.length} حالة: ${full} معتمدة كاملة — ${part} جزئي — ${zero} مرفوضة. المطلوب ${cnt(req, "يوم")}، والمعتمد ${cnt(sum, "يوم")} (خ ${cnt(req - sum, "يوم")}).`
      + (nCut ? `\n${nCut} حالة مكملة بعد المرحلة — هتتقفل لحد آخر المرحلة، والباقي هيفضل «في انتظار الموافقة».` : "");
    const { t } = skCheck();
    show($("sk-msg"), t != null && t === sum ? "ok" : "info", SKSUM + (t == null ? "\nاكتب الإجمالي اللي في إيميل العميل عشان تقدر تحفظ." : t !== sum ? `\nالإجمالي مش مطابق: الشيت ${sum} وإيميل العميل ${t}.` : "\nالإجمالي مطابق ✓"));
  } catch (e) { show($("sk-msg"), "err", "الملف ماتقراش: " + e.message); }
};
// رد العميل على حالة مرضي (أو على جزء منها في المرحلة): بتتقفل «معتمد» بعدد الأيام المعتمدة (حتى لو 0) عشان باقي أيام المرحلة تتسجل خ في الحضور
function sickClientUpd(ev, a, lim, note, d = +ev.days || 0) {
  const u = auth.currentUser;
  const upd = { status: "approved", approved_days: a, decided_by: u.uid, decided_email: actorEmail(u), decided_at: serverTimestamp(),
    client: { decision: a >= d ? "approved" : a === 0 ? "rejected" : "partial", approved_days: a, note: note || "", by_email: actorEmail(u) } };
  if (lim != null) upd.client_limit = lim;
  return upd;
}
// الحالة الأصلية بتتقفل لحد آخر المرحلة، ومدتها الأصلية بتتحفظ في original
const origOf = ev => ev.original || { type: ev.type, from: ev.from || "", to: ev.to || ev.from || "", entry_date: ev.entry_date || "" };
// جزء من الحالة بعد آخر المرحلة: حالة جديدة «في انتظار الموافقة» — نفس العامل والنوع والسبب والمستشفى،
// وامتداد للجزء اللي قبله (extends) من غير صور ولا محضر جديد. رقمها = رقم الحالة الأصلية + «من» بتاعتها
const REST_KEYS = ["company", "loc", "site", "nid", "code", "name", "job", "type", "kind", "type_ar", "sick_kind", "cause", "hospital", "reason", "client_group"];
function restOf(ev, from, to, u, today) {
  const root = ev.split_from || ev.id;
  const data = Object.fromEntries(REST_KEYS.filter(k => ev[k] != null && ev[k] !== "").map(k => [k, ev[k]]));
  Object.assign(data, { source: "split", from, to, days: String(workDays(from, to)), extends: ev.id, split_from: root, entry_date: today,
    status: "client_wait", client_group: ev.client_group || groupOf(ev), hr_ok_by: u.uid, hr_ok_email: actorEmail(u), hr_ok_at: serverTimestamp(),
    by_email: actorEmail(u), uploaded_by: u.uid, created_at: serverTimestamp() });
  return { id: `${root}__${from}`, data };
}
// الكتابة على دفعات: لحد 400 كتابة في الدفعة، ولحد 15 تقسيم — الـ Rules بتقرا الحالة الأصلية مع كل تقسيم، وليها حد 20 قراية في الدفعة
async function commitChunks(items, isSplit, write, prog) {
  let b = writeBatch(db), w = 0, s = 0, inB = 0;
  for (const x of items) {
    const sp = isSplit(x);
    if (inB && (w + (sp ? 2 : 1) > 400 || (sp && s >= 15))) { await b.commit(); prog.n += inB; b = writeBatch(db); w = s = inB = 0; }
    write(b, x); w += sp ? 2 : 1; s += sp ? 1 : 0; inB++;
  }
  if (inB) { await b.commit(); prog.n += inB; }
}
$("sk-save").onclick = async () => {
  const { t, sum } = skCheck(); if (t !== sum) return;
  $("sk-save").disabled = true;
  // حالة اتغيّرت من ساعة ما الشيت اترفع (رجعت لتيما، أو رد اتسجل عليها من حساب تاني): مفيش حاجة بتتحفظ
  const moved = SKROWS.filter(x => !LIVE_W.has(x.ev.id) || !sameCase(LIVE_W.get(x.ev.id), x.ev));
  if (moved.length) { SKROWS = []; $("sk-file").value = ""; return show($("sk-msg"), "err", `${moved.length} حالة اتغيّرت من ساعة ما رفعت الشيت، فمفيش حاجة اتحفظت — نزّل شيت الرد تاني أو شيلهم منه وارفعه:\n` + moved.slice(0, 20).map(x => x.ev.name || x.ev.id).join("\n")); }
  const u = auth.currentUser, today = ymd(new Date()), prog = { n: 0 };
  const isSplit = x => x.cut < (x.ev.to || x.ev.from), nRest = SKROWS.filter(isSplit).length;
  try {
    await commitChunks(SKROWS, isSplit, (b, x) => {
      const upd = sickClientUpd(x.ev, x.a, x.lim, "", x.sd);
      if (isSplit(x)) {
        Object.assign(upd, { to: x.cut, days: String(x.sd), original: origOf(x.ev) });
        const r = restOf(x.ev, dayAfter(x.cut), x.ev.to || x.ev.from, u, today);
        b.set(doc(db, "hr_events", r.id), r.data);
      }
      b.update(doc(db, "hr_events", x.ev.id), upd);
    }, prog);
    show($("sk-msg"), "ok", `اتسجل رد العميل على ${prog.n} حالة مرضي — ${cnt(sum, "يوم")} معتمد.` + (nRest ? `\n${nRest} حالة مكملة بعد المرحلة: باقيها بقى «في انتظار الموافقة» للمرحلة الجاية.` : ""));
    SKROWS = []; $("sk-file").value = ""; $("sk-total").value = "";
  } catch (e) { show($("sk-msg"), "err", `اتسجل ${prog.n} ووقف عند خطأ: ` + (e.code === "permission-denied" ? "مش مسموح للحساب ده — لو اتكررت كلّم الإدارة." : e.message)); }
};

// ===== تصليح المرضي اللي اتقفل كله على رد واحد (قبل تقسيم المراحل) — للادمن بس =====
// الاعتماد مع العميل بالشهر الميلادي: كل حالة معتمدة داخلة الشهر اللي مختار فوق ولسه فيها أيام مش معتمدة
// بتتقفل عند آخر يوم معتمد (أول N يوم شغل زي ما الحضور بيحسبها)، والباقي بيبقى حالة جديدة «في انتظار الموافقة» ويطلع في التصدير.
// الأيام اللي قبل الشهر ماتتغيرش (لو آخر يوم معتمد قبل الشهر، الحالة بتتقفل في آخر يوم في الشهر اللي قبله بنفس عدد المعتمد).
const nthDay = (f, N) => { if (N <= 0) return dayBefore(f); let n = 0; for (let d = new Date(f + "T00:00"); ; d.setDate(d.getDate() + 1)) if (d.getDay() !== 5 && ++n === N) return ymd(d); };
let FIX = [];
$("sk-fix-scan").onclick = async () => {
  FIX = []; $("sk-fix-go").disabled = true; $("sk-fix-out").innerHTML = "";
  const ym = $("sk-month").value;
  if (!ym) return show($("sk-fix-msg"), "err", "اختار الشهر الأول (فوق).");
  const mf = ym + "-01", mt = monthEnd(ym), prev = dayBefore(mf);
  show($("sk-fix-msg"), "info", "بيدوّر...");
  try {
    const sn = await getDocs(evQ(where("status", "==", "approved"), where("type", "==", "sick")));
    sn.forEach(d => {
      const e = { id: d.id, ...d.data() }, to = e.to || e.from;
      if (!needsClient(e) || !e.from || e.from > mt || to < mf) return;
      const N = e.approved_days != null && e.approved_days !== "" ? +e.approved_days : (+e.days || 0);
      let cut = nthDay(e.from, N);
      if (e.from < mf && cut < prev) cut = prev;                 // اللي قبل الشهر بيفضل زي ما هو
      if (cut < e.from || cut >= to || cut >= mt) return;        // اترفضت كلها في الشهر، أو معتمدة كلها
      const restFrom = dayAfter(cut), restDays = workDays(restFrom, to);
      if (!restDays) return;                                      // الباقي جمعة بس
      const days = workDays(e.from, cut);
      FIX.push({ e, N, cut, days, ok: Math.min(N, days), restFrom, restTo: to, restDays, inMonth: workDays(restFrom, to < mt ? to : mt) });
    });
    FIX.sort((a, b) => branchOf(a.e).localeCompare(branchOf(b.e)) || String(a.e.name).localeCompare(String(b.e.name)));
    if (!FIX.length) return show($("sk-fix-msg"), "info", `مفيش حالات معتمدة في ${ym} فيها أيام مش معتمدة.`);
    $("sk-fix-out").innerHTML = `<table class="tbl" style="font-size:12px;"><thead><tr><th>الاسم</th><th>الموقع</th><th>النوع</th><th>دلوقتي</th><th>بتتقفل لحد</th><th>الباقي (في انتظار الموافقة)</th></tr></thead><tbody>`
      + FIX.map(x => `<tr><td>${esc(x.e.name || "")}</td><td>${esc(branchOf(x.e))}</td><td>${esc(skTxt(x.e))}</td>
        <td>${esc(dTxt(x.e.from))} → ${esc(dTxt(x.restTo))}<br>معتمد ${x.N} من ${esc(x.e.days)}</td>
        <td>${esc(dTxt(x.cut))}<br>معتمد ${x.ok} من ${x.days}</td>
        <td>${esc(dTxt(x.restFrom))} → ${esc(dTxt(x.restTo))} — ${x.restDays} يوم${x.inMonth !== x.restDays ? ` (منهم ${x.inMonth} في الشهر ده)` : ""}</td></tr>`).join("") + `</tbody></table>`;
    show($("sk-fix-msg"), "info", `${FIX.length} حالة — ${cnt(FIX.reduce((t, x) => t + x.inMonth, 0), "يوم")} مش معتمدة في الشهر ده. راجع الجدول، وبعد «صلّح» الباقي بيطلع في تصدير المرحلة.`);
    $("sk-fix-go").disabled = false;
  } catch (e) { show($("sk-fix-msg"), "err", "مش قادر أقرا الحالات: " + e.message); }
};
$("sk-fix-go").onclick = async () => {
  if (!FIX.length) return;
  if (!(await ask(`تصلّح ${FIX.length} حالة مرضي؟ الأيام اللي مش معتمدة هترجع «في انتظار الموافقة».`, { ok: "صلّح" }))) return;
  $("sk-fix-go").disabled = true;
  const u = auth.currentUser, today = ymd(new Date()), prog = { n: 0 };
  try {
    const now = await Promise.all(FIX.map(x => getDoc(doc(db, "hr_events", x.e.id)))), moved = FIX.filter((x, i) => !now[i].exists() || !sameCase({ id: x.e.id, ...now[i].data() }, x.e));
    if (moved.length) return show($("sk-fix-msg"), "err", `${moved.length} حالة اتغيّرت من ساعة البحث — دوس «ابحث» تاني. مفيش حاجة اتصلّحت.`);
    await commitChunks(FIX, () => true, (b, x) => {
      const e = x.e;
      b.update(doc(db, "hr_events", e.id), { to: x.cut, days: String(x.days), approved_days: x.ok, original: origOf(e),
        decided_by: u.uid, decided_email: actorEmail(u), decided_at: serverTimestamp(),
        client: { ...(e.client || {}), decision: x.ok >= x.days ? "approved" : x.ok === 0 ? "rejected" : "partial", approved_days: x.ok } });
      const r = restOf(e, x.restFrom, x.restTo, u, today);
      b.set(doc(db, "hr_events", r.id), r.data);
    }, prog);
    show($("sk-fix-msg"), "ok", `اتصلّح ${prog.n} حالة — الأيام اللي مش معتمدة بقت «في انتظار الموافقة».`);
    FIX = []; $("sk-fix-out").innerHTML = ""; skPeriodCount();
  } catch (e) { show($("sk-fix-msg"), "err", `اتصلّح ${prog.n} ووقف عند خطأ: ` + (e.code === "permission-denied" ? "الـ Rules مش سامحة بالكتابة دي — اتأكد إن القواعد الجديدة اتنشرت." : e.message)); }
};

// ===== تصحيح نوع الإجازة: ج (ليه رصيد) / خ (ملوش رصيد) =====
// بيشمل الإجازات المعتمدة واللي مستنية رد العميل، اللي أيامها داخلة في الفترة
const LK_HEAD = ["رقم الطلب", "الاسم", "الرقم القومى", "الكود", "المكان", "من", "لحد", "عدد الايام", "الحالة", "نوع الإجازة (ج / خ)"];
const kindCode = k => k === "unpaid" ? "خ" : "ج";
let LKROWS = [];
async function leavesIn(f, t) {
  const out = [];
  for (const st of ["approved", "client_wait"]) {
    const sn = await getDocs(evQ(where("status", "==", st), where("type", "==", "leave")));
    sn.forEach(d => { const e = { id: d.id, ...d.data() }; if (e.from && e.from <= t && (e.to || e.from) >= f) out.push(e); });
  }
  return out.sort((a, b) => placeOf(a).localeCompare(placeOf(b)) || String(a.name).localeCompare(String(b.name)) || String(a.from).localeCompare(String(b.from)));
}
$("lk-exp").onclick = async () => {
  const f = $("lk-from").value, t = $("lk-to").value;
  if (!f || !t || t < f) return show($("lk-msg"), "err", "حدد الفترة (من ولحد).");
  show($("lk-msg"), "info", "بيحمّل...");
  try {
    const list = await leavesIn(f, t);
    if (!list.length) return show($("lk-msg"), "info", "مفيش إجازات في الفترة دي.");
    const rows = list.map(e => [e.id, e.name || "", String(e.nid || ""), String(e.code || ""), placeOf(e), dmy(e.from), dmy(e.to || e.from), +e.days || 0,
      e.status === "approved" ? "معتمد" : "مستني العميل", kindCode(e.kind)]);
    sheetOut([LK_HEAD, ...rows], [12, 30, 17, 10, 22, 11, 11, 9, 12, 16], "الإجازات", `نوع الإجازات ${f} الى ${t}.xlsx`);
    const nU = list.filter(e => e.kind === "unpaid").length;
    show($("lk-msg"), "ok", `نزل ${list.length} إجازة (ج ${list.length - nU} — خ ${nU}). غيّر عمود «نوع الإجازة» وارفعه.`);
  } catch (e) { show($("lk-msg"), "err", "مش قادر أحمّل الإجازات: " + e.message); }
};
$("lk-file").onchange = async () => {
  LKROWS = []; $("lk-save").disabled = true;
  const file = $("lk-file").files[0]; if (!file) return;
  try {
    const wb = XLSX.read(await file.arrayBuffer());
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: "" });
    const H = (rows[0] || []).map(h => anorm(h));
    const iId = H.findIndex(h => /رقم الطلب/.test(h)), iK = H.findIndex(h => /نوع الاجاز/.test(h));
    if (iId < 0 || iK < 0) return show($("lk-msg"), "err", "ده مش شيت الإجازات اللي نزل من هنا (مش لاقي «رقم الطلب» أو «نوع الإجازة»).");
    const bad = [], ids = [];
    rows.slice(1).forEach((r, i) => {
      const id = String(r[iId] || "").trim(); if (!id) return;
      const v = String(r[iK] || "").trim();
      const kind = /^خ|بدون/.test(v) ? "unpaid" : /^ج|اجاز|إجاز|رصيد/.test(v) ? "annual" : "";
      if (!kind) return bad.push(`سطر ${i + 2}: نوع الإجازة لازم ج أو خ`);
      ids.push({ id, kind, line: i + 2 });
    });
    const snaps = await Promise.all(ids.map(x => caseSnap(x.id)));
    snaps.forEach((sn, i) => {
      const x = ids[i], e = sn?.exists() ? sn.data() : null;
      if (!e || e.type !== "leave") return bad.push(`سطر ${x.line}: الإجازة دي مش موجودة${SCOPED ? " أو مش من فروعك" : ""}`);
      if ((e.kind === "unpaid" ? "unpaid" : "annual") !== x.kind) LKROWS.push({ id: x.id, kind: x.kind, name: e.name });
    });
    const toU = LKROWS.filter(x => x.kind === "unpaid").length;
    show($("lk-msg"), bad.length ? "err" : "ok", (LKROWS.length ? `${LKROWS.length} إجازة اتغيّر نوعها: ${toU} ← خ، و${LKROWS.length - toU} ← ج.` : "مفيش ولا إجازة اتغيّر نوعها.")
      + (bad.length ? `\n${bad.length} سطر مش هيتسجلوا:\n` + bad.slice(0, 20).join("\n") : ""));
    $("lk-save").disabled = !LKROWS.length;
  } catch (e) { show($("lk-msg"), "err", "الملف ماتقراش: " + e.message); }
};
$("lk-save").onclick = async () => {
  $("lk-save").disabled = true; let n = 0;
  try {
    for (let i = 0; i < LKROWS.length; i += 400) {
      const b = writeBatch(db);
      LKROWS.slice(i, i + 400).forEach(x => b.update(doc(db, "hr_events", x.id), { kind: x.kind, kind_by: actorEmail(auth.currentUser) }));
      await b.commit(); n += Math.min(400, LKROWS.length - i);
    }
    show($("lk-msg"), "ok", `اتعدّل نوع ${n} إجازة.`); LKROWS = []; $("lk-file").value = "";
  } catch (e) { show($("lk-msg"), "err", `اتعدّل ${n} ووقف عند خطأ: ` + (e.code === "permission-denied" ? "مش مسموح للحساب ده — لو اتكررت كلّم الإدارة." : e.message)); }
};

// ===== تصدير المرفوض: مرضي / إجازة / استقالة في شيت واحد بالسبب =====
const RJ_HEAD = ["الاسم", "الرقم القومى", "الكود", "العميل", "المكان", "الوظيفة", "النوع", "من", "لحد", "عدد الايام", "الايام المرفوضة", "الرفض من", "سبب الرفض", "تاريخ التسجيل"];
$("rj-exp").onclick = async () => {
  const f = $("rj-from").value, t = $("rj-to").value, ty = $("rj-ty").value;
  if (!f || !t || t < f) return show($("rj-msg"), "err", "حدد الفترة (من ولحد).");
  show($("rj-msg"), "info", "بيحمّل...");
  try {
    const [rj, sk] = await Promise.all([getDocs(evQ(where("status", "==", "rejected"))), getDocs(evQ(where("status", "==", "approved"), where("type", "==", "sick")))]);
    const list = [];
    rj.forEach(d => list.push({ id: d.id, ...d.data() }));
    // المرضي اللي العميل اعتمد منه أقل من أيامه (أو 0) — الباقي مرفوض
    sk.forEach(d => { const e = { id: d.id, ...d.data() }; if (e.approved_days != null && e.approved_days !== "" && +e.approved_days < +e.days) list.push(e); });
    const inP = e => e.type === "resign" ? (e.entry_date >= f && e.entry_date <= t) : (e.from && e.from <= t && (e.to || e.from) >= f);
    const rows = list.filter(e => (!ty || e.type === ty) && inP(e))
      .sort((a, b) => placeOf(a).localeCompare(placeOf(b)) || String(a.name).localeCompare(String(b.name)) || String(a.from || a.entry_date).localeCompare(String(b.from || b.entry_date)))
      .map(e => {
        const byClient = !!e.client, part = e.status === "approved";
        const rjDays = e.type === "resign" ? "" : part ? (+e.days || 0) - (+e.approved_days || 0) : (+e.days || 0);
        const why = (byClient ? e.client.note : e.note) || e.note || "";
        return [e.name || "", String(e.nid || ""), String(e.code || ""), GROUP_AR[groupOf(e)], placeOf(e), e.job || "",
          tyTxt(e) + (e.type === "leave" && e.kind ? " " + (KINDS[e.kind] || "") : ""),
          e.type === "resign" ? dmy(e.entry_date) : dmy(e.from), e.type === "resign" ? "" : dmy(e.to || e.from),
          e.type === "resign" ? "" : (+e.days || 0), rjDays,
          byClient ? (part ? "العميل (اعتمد " + e.approved_days + " من " + e.days + ")" : "العميل") : "HR تيما", why || "بدون سبب", dmy(e.entry_date)];
      });
    if (!rows.length) return show($("rj-msg"), "info", "مفيش حالات مرفوضة في الفترة دي.");
    sheetOut([RJ_HEAD, ...rows], [30, 17, 10, 14, 22, 16, 16, 11, 11, 9, 12, 22, 34, 12], "المرفوض", `المرفوض ${f} الى ${t}.xlsx`);
    const noWhy = rows.filter(r => r[12] === "بدون سبب").length;
    show($("rj-msg"), "ok", `نزل ${rows.length} حالة مرفوضة` + (noWhy ? ` — منهم ${noWhy} اترفضوا من غير سبب.` : "."));
  } catch (e) { show($("rj-msg"), "err", "مش قادر أحمّل المرفوض: " + (e.code === "permission-denied" ? "مش مسموح للحساب ده — لو اتكررت كلّم الإدارة." : e.message)); }
};

let VIEW = false;   // المشاهد: عرض بس
// HR ليه فروع: حالات فروعه بس — كل قراية لازم تبقى بالفروع دي (الـ Rules بترفض غير كده).
// الشرقية وسويفل فروع زي الباقي من 22-12. الحالات اللي مالهاش فرع ومرحلة العميل لـ HR اللي ليه كل الفروع.
let SCOPED = null;
function evQ(...w) { return SCOPED ? query(collection(db, "hr_events"), ...w, where("site", "in", SCOPED)) : query(collection(db, "hr_events"), ...w); }
// الدخول والخروج: من shared.js (نفس الكود في كل صفحات الإدارة — ت4)
wireStaffLogin();
onAuthStateChanged(auth, async user => {
  ["login", "denied", "app"].forEach(i => $(i).classList.add("hidden"));
  if (!user) return $("login").classList.remove("hidden");
  let role = null, claims = {}; try { claims = (await user.getIdTokenResult()).claims || {}; role = claims.role || null; } catch (e) {}
  if (!canOpen(claims, "hr.html")) return $("denied").classList.remove("hidden");   // الشرط في shared.js (NAV_PAGES)
  SCOPED = role === "hr" && Array.isArray(claims.sites) && claims.sites.length ? claims.sites : null;
  $("client-card").classList.toggle("hidden", !!SCOPED);
  $("tab-client").classList.toggle("hidden", !!SCOPED);
  $("sk-fix").classList.toggle("hidden", role !== "admin");
  if (SCOPED) $("scope-note").textContent = "حسابك ليه الفروع دي بس: " + SCOPED.map(s => s === SWVL_SITE ? "سويفل" : s).join("، ") + ".";
  // المشاهد (viewer): يشوف الحالات وصورها بس — من غير رفع ولا اعتماد ولا تصدير للعميل
  VIEW = role === "viewer";
  if (VIEW) { document.querySelectorAll(".no-view").forEach(el => el.classList.add("hidden")); document.querySelector("#app h1").textContent = "الحالات"; }
  $("who").textContent = role === "admin" ? "ادمن" : user.email; $("app").classList.remove("hidden");
  wqStart(role, user.uid);
  absStart({ role, uid: user.uid, scoped: SCOPED, view: VIEW });
  insStart({ scoped: SCOPED, view: VIEW, toast });
  let last = "cases:sick"; try { last = localStorage.getItem(TAB_KEY) || "cases:sick"; } catch (e) {}
  // لينك من الإيميل اليومي (مثلاً hr.html?tab=absence): يفتح التاب ده بدل آخر تاب. showTab بترجع للمرضي لو التاب مخفي للحساب
  const want = new URLSearchParams(location.search).get("tab");
  if (want && [...document.querySelectorAll(".tab")].some(t => t.dataset.key === want)) last = want;
  showTab(last);
  const onErr = err => show($("msg"), "err", "مش قادر أقرا الحالات: " + (err.code === "permission-denied" ? "مش مسموح للحساب ده — لو اتكررت كلّم الإدارة." : err.message));
  // الحالة اللي خرجت من القايمة الحية (حد قرر فيها) ومتحمّلة في «الكل»: نسختها القديمة كانت بترجع تظهر «مستنية» بزرايرها
  const fill = (map, snap) => { const old = [...map.keys()]; map.clear(); snap.forEach(d => map.set(d.id, { id: d.id, ...d.data() })); old.forEach(k => { if (!map.has(k) && DECIDED.has(k)) { DECIDED.delete(k); refreshOne(k); } }); };
  onSnapshot(evQ(where("status", "==", "pending")), snap => { fill(LIVE_P, snap); ALL_LOADED = true; rebuild(); }, onErr);
  onSnapshot(evQ(where("changed", "==", true)), snap => { fill(LIVE_C, snap); rebuild(); }, onErr);
  // اللي السيرفر رفض ينفّذه بيظهر مع المستني. لو القراية دي فشلت باقي الصفحة شغالة عادي
  onSnapshot(evQ(where("type", "==", "resign"), where("status", "==", "approved"), where("record.result", "==", "error")),
    snap => { fill(LIVE_E, snap); LIVE_E.forEach((e, k) => { if (!srvErr(e)) LIVE_E.delete(k); }); rebuild(); }, err => console.warn("record errors:", err.message));
  onSnapshot(evQ(where("status", "==", "client_wait")), snap => { fill(LIVE_W, snap); rebuild(); }, onErr);
  try { const s = await getDoc(doc(db, "admin_tasks_status", "sharqia_sync")); const t = s.data()?.last_run?.toDate?.(); if (t) $("sync").textContent = "آخر تحديث للشرقية: " + dTxt(t, { time: true }); } catch (e) {}
});
$("f-st").onchange = loadDecided; $("f-ty").onchange = render; $("f-gr").onchange = render; $("f-q").oninput = render;

// إيه اللي اتغيّر في الشيت بعد القرار: القديم ← الجديد
const CH_LABEL = { from: "من", to: "لحد", days: "الأيام", reason: "السبب", name: "الاسم", loc: "المكان", company: "الشركة", job: "الوظيفة", type: "النوع", sick_kind: "نوع المرضي", cause: "سبب الحالة", hospital: "المستشفى", kind: "نوع الإجازة", entry_date: "تاريخ التسجيل" };
function changedHtml(e) {
  const d = e.changed_data || {};
  const show1 = (k, v) => k === "type" ? (TY[v] || v) : k === "kind" ? (KINDS[v] || v) : k === "sick_kind" ? (v === "injury" ? "إصابة عمل" : "مرضى") : ["from", "to", "entry_date"].includes(k) ? dTxt(v) : v;
  const rows = Object.keys(d).filter(k => CH_LABEL[k] && String(d[k] ?? "").length < 120 && !(k === "sick_kind" && nowOf(e).type !== "sick"))
    .map(k => `<li>${CH_LABEL[k]}: <s>${esc(show1(k, e[k]) || "—")}</s> ← <b>${esc(show1(k, d[k]) || "—")}</b></li>`);
  return rows.length ? `<ul style="margin:4px 18px 0 0;padding:0;">${rows.join("")}</ul>` : "";
}
const tsTxt = t => t?.toDate ? dTxt(t) : "";
const CDEC = { approved: "وافق", modified: "وافق وعدّل المدة", rejected: "رفض", partial: "اعتمد جزء" };
// المرضي: HR تيما بيكتب السبب والمستشفى وهو بيوافق (لازمين لشيت العميل)، ويقدر يغيّر مرضى ↔ إصابة عمل
const sickFields = e => e.type !== "sick" ? "" : `<div class="row" style="width:100%;gap:6px;">
  <select data-sk="${esc(e.id)}" aria-label="نوع الحالة" style="padding:4px 6px;font-size:12px;"><option value="sick" ${e.sick_kind !== "injury" ? "selected" : ""}>مرضى</option><option value="injury" ${e.sick_kind === "injury" ? "selected" : ""}>إصابة عمل</option></select>
  <input data-cause="${esc(e.id)}" aria-label="سبب الحالة المرضية" placeholder="سبب الحالة المرضية" value="${esc(e.cause || "")}" style="flex:2;min-width:150px;">
  <input data-hosp="${esc(e.id)}" aria-label="المستشفى" placeholder="المستشفى" value="${esc(e.hospital || "")}" style="flex:1;min-width:110px;"></div>`;
const kindSel = e => e.type !== "leave" ? "" : `<select data-kind="${esc(e.id)}" aria-label="نوع الإجازة" style="padding:4px 6px;font-size:12px;"><option value="annual" ${e.kind !== "unpaid" ? "selected" : ""}>ج — إجازة (ليه رصيد)</option><option value="unpaid" ${e.kind === "unpaid" ? "selected" : ""}>خ — بدون أجر (ملوش رصيد)</option></select>`;
// و11: مين سجّل الحالة: طلب مشرف = «مشرف <الموقع>» (الإيميل في التلميح)، الأدمن «ادمن»، والمكتب بإيميله زي ما هو
const byTxt = e => e.source === "supervisor" && /@/.test(String(e.by_email || "")) ? "مشرف " + (placeOf(e) || e.site || "") : (e.by_email || "");
const byTitle = e => byTxt(e) !== (e.by_email || "") ? ` title="${esc(e.by_email)}"` : "";
const phHtml = e => `<div class="ph" ${hasImg(e, "image") ? `data-zoom="${esc(e.id)}"` : ""}>${e.image ? `<img src="${esc(e.image)}" alt="">` : hasImg(e, "image") ? lazyImg(e, "image", "") : `<span class="muted">${e.image_path ? "الصورة اتنقلت لسيرفر الشركة" : e.type === "leave" ? "الإجازة مالهاش صورة" : e.image_missing ? "الصورة مش لاقيها على Drive" : "مفيش صورة"}</span>`}</div>`;
const dlHtml = e => `<dl>
          <dt>الكود</dt><dd>${esc(e.code)}${e.nid ? ` — <span dir="ltr">${esc(e.nid)}</span>` : ""}</dd>
          <dt>المكان</dt><dd>${esc([placeOf(e), e.job].filter(Boolean).join(" — "))}</dd>
          ${e.type === "resign" ? `<dt>السبب</dt><dd>${esc(e.reason || "—")}</dd><dt>من تاريخ</dt><dd>${esc(dTxt(e.entry_date))} (يوم التسجيل)${isDis(e) && e.status === "pending" ? ` — <b>لو آخر يوم اشتغله غير كده، عدّله من «تعديل» قبل الاعتماد</b>` : ""}</dd>`
            : `<dt>من</dt><dd>${esc(dTxt(e.from))} لحد ${esc(dTxt(e.to))} — ${esc(cnt(e.days, "يوم"))}${e.approved_days != null && +e.approved_days < +e.days ? ` — <b>العميل اعتمد ${esc(e.approved_days)}</b>` : ""}</dd>`}
          ${isInj(e) ? injuryHtml(e) : ""}
          ${e.type === "sick" && (e.cause || e.hospital) ? `<dt>السبب</dt><dd>${esc(e.cause || "—")}</dd><dt>المستشفى</dt><dd>${esc(e.hospital || "—")}</dd>` : ""}
          <dt>اتسجل</dt><dd${byTitle(e)}>${esc([dTxt(e.entry_date), byTxt(e), SRC[e.source]].filter(Boolean).join(" — "))}</dd>
          ${e.original && (e.edited || e.client) ? `<dt>الأصل</dt><dd>${esc(e.original.type ? tyTxt({ type: e.original.type, leave_kind: e.leave_kind }) : "")} ${esc(dTxt(e.original.from || e.original.entry_date))}${e.original.to ? " → " + esc(dTxt(e.original.to)) : ""}</dd>` : ""}
          ${e.hr_ok_email ? `<dt>HR تيما</dt><dd>وافق — ${esc(e.hr_ok_email)} ${esc(tsTxt(e.hr_ok_at))}</dd>` : ""}
          ${e.status === "client_wait" ? `<dt>العميل</dt><dd>${e.sent_at ? `اتبعتت ${esc(tsTxt(e.sent_at))} — مستني الرد` : "لسه مااتصدّرتش في ملف للعميل"}</dd>` : ""}
          ${e.client ? `<dt>العميل</dt><dd>${CDEC[e.client.decision] || ""}${e.client.decision === "modified" ? ` (${esc(dTxt(e.client.from))} → ${esc(dTxt(e.client.to))})` : ""}${e.client.note ? ` — ${esc(e.client.note)}` : ""}</dd>` : ""}
          ${e.decided_email && !e.client ? `<dt>القرار</dt><dd>${esc(e.decided_email)}${e.note ? ` — ${esc(e.note)}` : ""}</dd>` : e.note ? `<dt>ملاحظة</dt><dd>${esc(e.note)}</dd>` : ""}
        </dl>`;
const editHtml = e => { const toClient = needsClient(e); return `${EDIT === e.id ? `<div class="ft edit" style="flex-direction:column;align-items:stretch;background:#fffdf5">
        <label class="f">النوع<select data-et><option value="sick" ${e.type === "sick" ? "selected" : ""}>مرضي</option><option value="leave" ${e.type === "leave" ? "selected" : ""}>إجازة</option><option value="resign" ${e.type === "resign" ? "selected" : ""}>${e.leave_kind === "dismiss" ? "فصل" : "استقالة"}</option></select></label>
        <label class="f">نوع الإجازة (لو إجازة)<select data-ek><option value="annual" ${e.kind !== "unpaid" ? "selected" : ""}>ج — إجازة (ليه رصيد)</option><option value="unpaid" ${e.kind === "unpaid" ? "selected" : ""}>خ — بدون أجر (ملوش رصيد)</option></select></label>
        <div class="row"><label class="f">من (أو تاريخ ${e.leave_kind === "dismiss" ? "الفصل" : "الاستقالة"})<input type="date" data-ef value="${esc(e.type === "resign" ? e.entry_date : (e.from || (isInj(e) && prevInjury(e) ? dayAfter(prevInjury(e).to || prevInjury(e).from) : "")))}"></label>
        <label class="f">لحد<input type="date" data-eto value="${esc(e.to || "")}"></label></div>
        <div data-esick${e.type === "sick" ? "" : ' class="hidden"'}><span class="muted" style="font-size:12px;">لو مرضي:</span>${sickFields({ ...e, type: "sick" })}</div>
        <input aria-label="سبب التعديل" placeholder="سبب التعديل" data-note="${esc(e.id)}">
        <div class="row"><button class="btn ok small" data-esave="${esc(e.id)}">احفظ و${toClient ? "ابعت للعميل" : "اعتمد"}</button><button class="btn sec small" data-ecancel="1">إلغاء</button></div></div>` : ""}`; };
const cEditHtml = e => `${CEDIT === e.id ? `<div class="ft edit" style="flex-direction:column;align-items:stretch;background:#f4f8fd">
        <b style="font-size:13px;">العميل وافق بمدة تانية</b>
        <div class="row"><label class="f">من<input type="date" data-cf value="${esc(e.from)}"></label><label class="f">لحد<input type="date" data-cto value="${esc(e.to)}"></label></div>
        <input aria-label="ملاحظة العميل (اختياري)" placeholder="ملاحظة العميل (اختياري)" data-cnote="${esc(e.id)}">
        <div class="row"><button class="btn ok small" data-csave="${esc(e.id)}">سجّل</button><button class="btn sec small" data-ccancel="1">إلغاء</button></div></div>` : ""}`;
const mahHtml = e => `${hasImg(e, "image2") ? `<div style="display:flex;border-top:1px solid #e5e5e5;">${MAHDAR.filter(f => hasImg(e, f)).map((f, i) => `<div class="ph" style="height:120px;flex:1;${i ? "border-right:1px solid #e5e5e5;" : ""}" data-zoom2="${esc(e.id)}" data-f="${f}" title="المحضر المختوم ${i + 1}">${e[f] ? `<img src="${esc(e[f])}" alt="المحضر">` : lazyImg(e, f, "المحضر")}</div>`).join("")}</div>` : e.sick_kind === "injury" && e.source === "supervisor" ? `<div class="warn" style="margin:6px 12px 0;">مفيش صورة المحضر</div>` : ""}`;
// السطر اتمسح من الشيت بعد القرار، أو رجع بعد ما اترفض (محمود 31-12): المزامنة بترجّعه هنا والـ HR يقرر. لحد القرار الحالة زي ما هي
const askGone = e => !!e.changed && !!e.deleted_in_sheet && !Object.keys(e.changed_data || {}).length;
const askBack = e => !!e.changed && !!e.restored_in_sheet && !e.deleted_in_sheet && !Object.keys(e.changed_data || {}).length;
const GONE_NOTE = "السطر اتمسح من شيت الشرقية";
const goneHtml = e => askGone(e) ? `<div class="warn"><b>السطر ده اتمسح من الشيت بعد الاعتماد.</b> الحالة لسه محسوبة لحد ما تقرر: «إلغاء الحالة» لو كانت غلط، أو «سيبها زي ما هي».${isLeft(e) ? `<div style="margin-top:4px;">${esc(LEFT_NOTE)}</div>` : ""}</div>`
  : `<div class="warn"><b>السطر ده رجع للشيت بعد ما الحالة اترفضت.</b> «اعتماد» لو صح، أو «سيبها مرفوضة».</div>`;
const warnHtml = e => askGone(e) || askBack(e) ? goneHtml(e) : `${e.changed ? `<div class="warn">السطر اتعدل في الشيت بعد القرار — راجعه${changedHtml(e)}<div style="margin-top:4px;">«اعتماد» أو «رفض» بيتطبق على البيانات الجديدة دي.</div></div>` : ""}
${recNote(e) ? `<div class="warn" style="white-space:pre-line;">${esc(recNote(e))}</div>` : ""}
${e.deleted_in_sheet ? `<div class="warn">السطر اتمسح من الشيت</div>` : ""}${isDis(e) && e.status === "pending" ? `<div class="warn">لو آخر يوم اشتغله غير ${esc(dTxt(e.entry_date))}، عدّله من «تعديل» قبل الاعتماد.</div>` : ""}`;
// ===== كل حالة سطر واحد (محمود 24-12) =====
// كل حالة كانت كارت طوله نص شاشة، وأغلب القرارات دوسة واحدة. دلوقتي: الاسم والتاريخ والزراير والتنبيهات ظاهرين، والصورة
// والتفاصيل وخانات الكتابة مطويين وبيتفتحوا من «الصورة» (والصورة بتتحمّل ساعتها بس). لو فيه خانة لازمة ناقصة السطر بيتفتح عليها.
const OPEN_L = new Set();   // المفتوح — القايمة بتترسم تاني مع كل تغيير
// ===== المرضي مابيتعمدش غير بعد ما صورته تتفتح (محمود 24-12) =====
// SEEN: رقم الحالة ← وقت ما صورتها ظهرت قدام الـ HR (اتحمّلت والسطر مفتوح). الحالة اللي مالهاش صورة على البوابة مالهاش شرط.
const SEEN = new Map();
const picsOf = e => ["image", ...MAHDAR].filter(f => hasImg(e, f));
function markSeen(id) {
  if (SEEN.has(id) || !OPEN_L.has(id)) return;
  const e = ALL.find(x => x.id === id); if (!e) return;
  if (IMGS_OK.has(id) || picsOf(e).some(f => imgSrc(e, f))) SEEN.set(id, Date.now());
}
// null = تمام. غير كده السطر بيتفتح وبيرجّع الرسالة. نص ثانية عشان الدوسة المكررة ماتعمدش قبل ما حد يلحق يبص
function mustSee(e) {
  if (!picsOf(e).length || (SEEN.has(e.id) && Date.now() - SEEN.get(e.id) > 500)) return null;
  const first = !OPEN_L.has(e.id); openLine(e.id, true);
  return first ? `راجع صورة ${e.name} اللي اتفتحت، ودوس اعتماد تاني.` : `صورة ${e.name} لسه بتحمّل — استنى تظهر ودوس تاني. لو مش بتظهر، دوس على مكانها.`;
}
const canDecide = e => e.status === "pending" || !!e.changed;
const btn = (c, k, e, t) => `<button class="btn ${c} small" data-${k}="${esc(e.id)}">${t}</button>`;
function actHtml(e) {
  if (askGone(e)) return btn("sec", "kp", e, "سيبها زي ما هي") + btn("danger", "rj", e, "إلغاء الحالة");
  if (askBack(e)) return kindSel(e) + btn("ok", "ap", e, "اعتماد") + btn("sec", "kp", e, "سيبها مرفوضة");
  if (canDecide(e)) return kindSel(nowOf(e)) + btn("ok", "ap", e, needsClient(nowOf(e)) ? "موافقة ← للعميل" : "اعتماد") + btn("sec", "ed", e, "تعديل") + btn("danger", "rj", e, "رفض");
  if (e.status === "client_wait" && e.type === "sick") return `<label class="sa">الأيام المعتمدة<input type="number" min="0" max="${esc(e.days)}" value="${esc(e.days)}" data-sa="${esc(e.id)}"></label>` + btn("ok", "sok", e, "سجّل رد العميل") + btn("danger", "back", e, "رجّعها لتيما");
  if (e.status === "client_wait") return btn("ok", "cok", e, "العميل وافق") + btn("sec", "ced", e, "وافق بمدة تانية") + btn("danger", "crj", e, "العميل رفض") + btn("danger", "back", e, "رجّعها لتيما");
  return btn("danger", "back", e, "رجّعها مستنية");
}
const noteIn = (e, t) => `<input aria-label="${t}" placeholder="${t}" data-note="${esc(e.id)}">`;
const formHtml = e => askGone(e) ? noteIn(e, "ملاحظة (اختياري)") : canDecide(e) ? sickFields(nowOf(e)) + noteIn(e, "ملاحظة (إجبارية لو هترفض)")
  : e.status === "client_wait" ? noteIn(e, "ملاحظة العميل (إجبارية لو رفض)") : "";
function lineHtml(e) {
  const open = OPEN_L.has(e.id), busy = VIEW || EDIT === e.id || CEDIT === e.id, pics = ["image", ...MAHDAR].filter(f => hasImg(e, f)).length;
  const when = e.type === "resign" ? dTxt(e.entry_date) : e.from ? dTxt(e.from) + (e.to && e.to !== e.from ? " ← " + dTxt(e.to) : "") : "";
  const sub = [e.type !== "resign" && e.days ? cnt(e.days, "يوم") : "", e.type === "resign" ? e.reason : e.type === "sick" ? e.cause : ""].filter(Boolean).join(" — ");
  return `
    <div class="ev lv">
      <div class="ln">
        <div><div class="nm">${esc(e.name)}</div><div class="muted">${esc([e.code, placeOf(e), e.job].filter(Boolean).join(" — "))}</div></div>
        <div class="dt"><b>${esc(when || "من غير تاريخ")}</b>${sub ? ` <span class="muted">${esc(sub)}</span>` : ""}
          <div class="pills"><span class="pill t-${cls(e.type)}">${tyTxt(e)}${e.kind ? " " + (KINDS[e.kind] || "") : ""}</span>${e.status === "pending" ? "" : `<span class="pill s-${cls(e.status)}">${stTxt(e)}</span>`}</div></div>
        <button class="btn sec small tg" data-tog="${esc(e.id)}" aria-expanded="${open}">${pics > 1 ? "الصور" : pics ? "الصورة" : "التفاصيل"}</button>
        ${busy ? "" : `<div class="ft">${actHtml(e)}</div>`}
      </div>
      ${warnHtml(e)}
      <div class="more${open ? "" : " hidden"}">
        ${busy ? "" : formHtml(e)}
        <div class="mb">${e.type !== "leave" || pics || e.image_path || e.image_missing ? `<div class="phs">${phHtml(e)}${mahHtml(e)}</div>` : ""}<div class="bd">${dlHtml(e)}</div></div>
      </div>
      ${editHtml(nowOf(e))}${cEditHtml(e)}
    </div>`;
}
// اللي الـ HR كتبه أو اختاره في القايمة ولسه ماحفظوش (ملاحظة، ج / خ، سبب المرضي…) كان بيتمسح لو زميله قرر في حالة تانية وقتها
const KEEP = ["note", "kind", "sk", "cause", "hosp", "sa"];
function keepTyped(box) {
  const out = [], act = document.activeElement;
  KEEP.forEach(k => box.querySelectorAll(`[data-${k}]`).forEach(el => {
    const was = el.tagName === "SELECT" ? [...el.options].find(o => o.defaultSelected)?.value : el.defaultValue;
    if (el.value !== was || el === act) out.push({ k, id: el.dataset[k], v: el.value, dirty: el.value !== was, at: el === act ? [el.selectionStart, el.selectionEnd] : null });
  }));
  return () => out.forEach(o => { const el = [...box.querySelectorAll(`[data-${o.k}]`)].find(x => x.dataset[o.k] === o.id); if (!el) return;
    if (o.dirty) el.value = o.v;
    if (o.at) { el.focus({ preventScroll: true }); if (o.at[0] != null) try { el.setSelectionRange(...o.at); } catch (e) {} } });
}
function render() {
  const st = $("f-st").value, ty = $("f-ty").value, gr = $("f-gr").value, q = $("f-q").value.trim();
  // اللي اتعدل في الشيت بعد القرار بيظهر مع «مستني HR تيما» وفوق خالص، عشان محدش يفوّته
  const needs = e => e.status === "pending" || !!e.changed || srvErr(e);
  const list = ALL.filter(e => (!st || e.status === st || (st === "pending" && (e.changed || srvErr(e)))) && (!ty || e.type === ty) && (!gr || groupOf(e) === gr)
      && (!q || [e.name, e.code, e.nid, placeOf(e)].some(x => String(x || "").includes(q))))
    .sort((a, b) => (b.changed || srvErr(b) ? 1 : 0) - (a.changed || srvErr(a) ? 1 : 0) || (needs(a) ? 0 : 1) - (needs(b) ? 0 : 1) || String(b.entry_date).localeCompare(String(a.entry_date)));
  const back = keepTyped($("list"));
  $("list").innerHTML = list.length ? list.map(lineHtml).join("") : `<div class="card muted">مفيش حالات.</div>`;
  back(); hydrateImgs();
}
// بيانات المرضي من الكارت: النوع والسبب والمستشفى — السبب والمستشفى لازمين لو الحالة رايحة للعميل
function readSick(id, ev, root = document) {
  const sk = root.querySelector(`[data-sk="${id}"]`)?.value || ev.sick_kind || "sick";
  const cause = (root.querySelector(`[data-cause="${id}"]`)?.value ?? ev.cause ?? "").trim();
  const hospital = (root.querySelector(`[data-hosp="${id}"]`)?.value ?? ev.hospital ?? "").trim();
  if (needsClient(ev) && (!cause || !hospital)) return { err: `اكتب سبب الحالة والمستشفى لـ ${ev.name} قبل الموافقة (لازمين لشيت العميل).` };
  return { v: { sick_kind: sk, type_ar: sk === "injury" ? "إصابة عمل" : TY.sick, cause, hospital } };
}
const errTxt = er => er.code === "permission-denied" ? "مش مسموح للحساب ده — لو اتكررت كلّم الإدارة." : er.message;
// ev = الحالة زي ما كانت في الكارت وقت الدوسة. لو على السيرفر بقت حاجة تانية: القرار مايتحفظش
const SAVING = new Set();
async function save(ev, upd, okMsg) {
  const id = ev.id; if (SAVING.has(id)) return;
  SAVING.add(id); show($("msg"), "info", "بيحفظ…");
  try {
    let gone = null;
    await runTransaction(db, async tx => {
      const ref = doc(db, "hr_events", id), sn = await tx.get(ref), now = sn.exists() ? { id, ...sn.data() } : null;
      gone = !now || !sameCase(now, ev) ? { now } : null;
      if (!gone) tx.update(ref, upd);
    });
    EDIT = null; CEDIT = null;
    if (gone) { if (!gone.now) DECIDED.delete(id); await refreshOne(id); rebuild(); return show($("msg"), "err", goneTxt(ev, gone.now)); }
    // الكارت القديم يختفي على طول (الـ listener بيجيب النسخة الجديدة لو لسه مستنية حاجة)
    [LIVE_P, LIVE_C, LIVE_W, LIVE_E].forEach(m => { if (m.has(id) && sameCase(m.get(id), ev)) m.delete(id); });
    await refreshOne(id); rebuild(); show($("msg"), "ok", okMsg || "اتحفظ.");
  } catch (er) { show($("msg"), "err", "ماتحفظش: " + (er.code === "unavailable" ? "النت مقطوع — جرّب تاني." : errTxt(er))); }
  finally { SAVING.delete(id); }
}
// موافقة HR تيما: الشرقية (والاستقالات) بيتم اعتمادها على طول، والباقي بيروح «مستني رد العميل»
// ===== إصابة العمل الممتدة =====
// الإصابة بتفضل مستمرة لحد ما العامل يرجع الشغل، والتجديد = امتداد لنفس الإصابة (من غير محضر جديد).
// الامتداد: extends = رقم الإصابة اللي قبله (طلب المشرف)، أو — لو مش متحدد (الشرقية/الإكسيل) — آخر إصابة لنفس العامل قبلها.
// بعد «لحد» من غير تجديد = غياب لحد ما ييجي طلب جديد (مفيش حاجة بتتحسب تلقائي هنا).
const isInj = e => e.type === "sick" && e.sick_kind === "injury";
const sameW = (a, b) => (a.nid && a.nid === b.nid) || (a.code && String(a.code) === String(b.code));
const dayAfter = d => { if (!d) return ""; const x = new Date(d + "T00:00"); x.setDate(x.getDate() + 1); return ymd(x); };
function prevInjury(e) {
  if (!isInj(e)) return null;
  if (e.extends) return ALL.find(x => x.id === e.extends) || null;
  const start = e.from || e.entry_date || "9999";
  return ALL.filter(x => x.id !== e.id && isInj(x) && x.status !== "rejected" && sameW(x, e) && (x.to || x.from) && (x.to || x.from) < start)
    .sort((a, b) => String(b.to || b.from).localeCompare(String(a.to || a.from)))[0] || null;
}
// السلسلة كلها من أول إصابة لحد دي: [الأولى ... e]
function injuryChain(e) {
  const out = [e], seen = new Set([e.id]); let p = prevInjury(e);
  while (p && !seen.has(p.id)) { out.unshift(p); seen.add(p.id); p = prevInjury(p); }
  return out;
}
function injuryHtml(e) {
  const ch = injuryChain(e); if (ch.length < 2) return "";
  const first = ch[0], prev = ch[ch.length - 2], tot = ch.reduce((a, x) => a + (+x.days || 0), 0);
  return `<dt>امتداد إصابة</dt><dd>تجديد رقم ${ch.length - 1} — آخر إصابة قبلها ${esc(dTxt(prev.from) || "؟")} لحد ${esc(dTxt(prev.to) || "؟")}، والإصابة بدأت ${esc(dTxt(first.from || first.entry_date) || "؟")} — مجموع ${cnt(tot, "يوم")}${e.from ? "" : ` <b style="color:#a32d2d">— التاريخ فاضي: «من» المقترح ${esc(dTxt(dayAfter(prev.to || prev.from)))}</b>`}</dd>`;
}
function hrOk(ev, extra) {
  const u = auth.currentUser, toClient = needsClient({ ...ev, ...extra });
  const upd = { ...extra, status: toClient ? "client_wait" : "approved", changed: false,
    hr_ok_by: u.uid, hr_ok_email: actorEmail(u), hr_ok_at: serverTimestamp(), client_group: groupOf(ev) };
  if (!toClient) Object.assign(upd, { decided_by: u.uid, decided_email: actorEmail(u), decided_at: serverTimestamp() });
  return [upd, toClient ? "اتوافق عليها واتنقلت لـ «مستني رد العميل»." : "تم الاعتماد."];
}
// صندوق التعديل: لما النوع يتغير لمرضي تظهر خانات السبب والمستشفى (ولو اتغير لحاجة تانية تستخبى)
$("list").onchange = e => {
  if (!e.target.matches("[data-et]")) return;
  e.target.closest(".ft")?.querySelector("[data-esick]")?.classList.toggle("hidden", e.target.value !== "sick");
};
// خانة لازمة ناقصة: السطر يتفتح والمؤشر يقف على أول واحدة فاضية
function askIn(id, ...keys) {
  openLine(id, true);
  const els = keys.map(k => [...document.querySelectorAll(`#list [data-${k}]`)].find(x => x.dataset[k] === id)).filter(Boolean);
  (els.find(x => !x.value.trim()) || els[0])?.focus();
}
// فتح / قفل السطر في مكانه (من غير رسم القايمة) — الصورة بتتحمّل أول ما تظهر (LAZY_OBS)
function openLine(id, on) {
  on ? OPEN_L.add(id) : OPEN_L.delete(id);
  const b = [...document.querySelectorAll("#list [data-tog]")].find(x => x.dataset.tog === id); if (!b) return;
  if (on) markSeen(id);
  b.setAttribute("aria-expanded", on); b.closest(".lv").querySelector(".more").classList.toggle("hidden", !on);
}
$("list").onclick = async e => {
  const z = e.target.closest("[data-zoom]");
  const zoomTo = async (id, f) => {
    const ev = ALL.find(x => x.id === id); if (!ev) return;
    let src = imgSrc(ev, f);
    if (!src && hasImg(ev, f)) { try { src = (await loadImgs(id))[f] || ""; fillImgs(id); } catch (err) { fillImgs(id); return; } }
    if (!src) return;
    $("zoom-img").src = src; $("zoom").classList.remove("hidden");
  };
  if (z) return zoomTo(z.dataset.zoom, "image");
  const z2 = e.target.closest("[data-zoom2]");
  if (z2) return zoomTo(z2.dataset.zoom2, z2.dataset.f || "image2");
  const ds = e.target.dataset;
  if (ds.tog) return openLine(ds.tog, !OPEN_L.has(ds.tog));
  if (VIEW) return;   // المشاهد: فتح التفاصيل وتكبير الصورة بس
  if (ds.ed) { EDIT = ds.ed; CEDIT = null; return render(); }
  if (ds.ced) { CEDIT = ds.ced; EDIT = null; return render(); }
  if (ds.ecancel || ds.ccancel) { EDIT = null; CEDIT = null; return render(); }
  if (ds.esave) {
    const id = ds.esave, box = e.target.closest(".ft"), ev = ALL.find(x => x.id === id);
    const type = box.querySelector("[data-et]").value, f = box.querySelector("[data-ef]").value, t = box.querySelector("[data-eto]").value;
    const note = box.querySelector("[data-note]").value.trim();
    if (!f || (type !== "resign" && (!t || t < f))) return show($("msg"), "err", "التواريخ مش مظبوطة.");
    if ((type === "leave" || type === "sick") && !(await basicOk(ev.site, ev.nid, ev.code)))
      return show($("msg"), "err", `الإجازة والمرضي للأساسي بس في بيبسي وشيبسي والإمداد — ${ev.name} مش أساسي في ${ev.site}.`);
    if (type !== "resign") { const cm = await clashMsg(ev, id, f, t); if (cm) return show($("msg"), "err", cm); }
    const extra = { type, type_ar: tyTxt({ type, leave_kind: ev.leave_kind }), edited: true, note: note || "اتعدل من الـ HR",
      original: ev.original || { type: ev.type, from: ev.from || "", to: ev.to || "", entry_date: ev.entry_date || "" } };
    if (type === "resign") Object.assign(extra, { entry_date: f, from: "", to: "", days: "", kind: "" });
    else Object.assign(extra, { from: f, to: t, days: String(workDays(f, t)), kind: type === "leave" ? box.querySelector("[data-ek]").value : "" });
    Object.entries(chgOf(ev)).forEach(([k, v]) => { if (!(k in extra)) extra[k] = v; });
    if (type === "sick") {   // حقول المرضي من صندوق التعديل (هو أول واحد في الصفحة)
      const sf = readSick(id, { ...ev, ...extra }, box); if (sf.err) return show($("msg"), "err", sf.err);
      const see = mustSee(ev); if (see) return show($("msg"), "err", see);
      Object.assign(extra, sf.v);
    } else Object.assign(extra, { sick_kind: null, cause: null, hospital: null });
    const [upd, msg] = hrOk(ev, extra);
    return save(ev, upd, "اتعدل — " + msg);
  }
  if (ds.csave) {
    const id = ds.csave, box = e.target.closest(".ft"), ev = ALL.find(x => x.id === id);
    const f = box.querySelector("[data-cf]").value, t = box.querySelector("[data-cto]").value, note = box.querySelector("[data-cnote]").value.trim();
    if (!f || !t || t < f) return show($("msg"), "err", "التواريخ مش مظبوطة.");
    return save(ev, clientUpd(ev, "approved", f, t, note), "اتسجل إن العميل وافق بالمدة الجديدة.");
  }
  if (ds.kp) { const k = ALL.find(x => x.id === ds.kp); return k && save(k, { changed: false }, k.status === "rejected" ? "فضلت مرفوضة." : "فضلت زي ما هي."); }
  const id = ds.ap || ds.rj || ds.back || ds.cok || ds.crj || ds.sok; if (!id) return;
  const u = auth.currentUser, note = document.querySelector(`[data-note="${id}"]`)?.value.trim() || "";
  const ev = ALL.find(x => x.id === id);
  if (ds.sok) {
    const a = numOf(document.querySelector(`[data-sa="${id}"]`)?.value);
    if (a == null || Number.isNaN(a) || a > +ev.days) return show($("msg"), "err", `الأيام المعتمدة لازم من 0 لحد ${ev.days}.`);
    if (a === 0 && !note) { askIn(id, "note"); return show($("msg"), "err", `0 يوم يعني العميل رفض مرضي ${ev.name} كله — اكتب سبب الرفض في الخانة اللي اتفتحت تحت اسمه، ودوس تاني.`); }
    if (a < +ev.days && !(await ask(`العميل اعتمد ${cnt(a, "يوم")} بس من ${ev.days} لـ ${ev.name}؟ ${a === 0 ? "كل الأيام" : "الباقي"} هتبقى خ.`, { ok: "سجّل", danger: true }))) return;
    return save(ev, sickClientUpd(ev, a, null, note), a >= +ev.days ? "اتسجل إن العميل اعتمدها كاملة." : a === 0 ? "اتسجل إن العميل رفضها — أيامها هتبقى خ." : `اتسجل إن العميل اعتمد ${a} من ${ev.days} — الباقي خ.`);
  }
  if (ds.back) {
    const st = ev.status === "client_wait" ? "مستنية رد العميل" : ev.status === "approved" ? "معتمدة" : ev.status === "rejected" ? "مرفوضة" : "متسجلة";
    if (!(await ask(`${ev.name} — ${tyTxt(ev)} ${ev.from ? `من ${dTxt(ev.from)} لحد ${dTxt(ev.to)}` : ""}\nالحالة دي ${st} دلوقتي.\n\nترجّعها «مستنية HR تيما»؟ ${ev.status === "approved" || ev.client ? "الاعتماد ورد العميل هيتشالوا، ولازم يتم اعتمادها من الأول." : ev.status === "client_wait" ? "موافقة HR تيما هتتشال، ولازم توافق عليها تاني." : ev.status === "rejected" ? "الرفض هيتشال." : "القرار اللي عليها هيتشال."}${isLeft(ev) ? "\n\n" + LEFT_NOTE : ""}`, { ok: "رجّعها", danger: true }))) return;
    return save(ev, { status: "pending", decided_by: null, decided_email: null, decided_at: null, hr_ok_by: null, hr_ok_email: null, hr_ok_at: null, client: null, approved_days: null, client_limit: null }, "رجعت «مستني HR تيما».");
  }
  if (ds.cok) return save(ev, clientUpd(ev, "approved", ev.from, ev.to, note), "اتسجل إن العميل وافق.");
  if (ds.crj) { if (!note) { askIn(id, "note"); return show($("msg"), "err", `اكتب سبب رفض العميل لـ ${ev.name} في الخانة اللي اتفتحت تحت اسمه، ودوس تاني.`); } if (!(await ask(`تسجل إن العميل رفض ${ev.name}؟`, { ok: "العميل رفض", danger: true }))) return; return save(ev, clientUpd(ev, "rejected", "", "", note), "اتسجل إن العميل رفض."); }
  if (ds.rj && askGone(ev)) {
    if (!(await ask(`تلغي ${tyTxt(ev)} ${ev.name}${ev.from ? ` من ${dTxt(ev.from)} لحد ${dTxt(ev.to)}` : ""}؟\nهتبقى «مرفوض» ومش هتتحسب.${isLeft(ev) ? "\n\n" + LEFT_NOTE : ""}`, { ok: "إلغاء الحالة", danger: true }))) return;
    return save(ev, { status: "rejected", note: note || GONE_NOTE, decided_by: u.uid, decided_email: actorEmail(u), decided_at: serverTimestamp(), changed: false }, "اتلغت.");
  }
  if (ds.rj) {
    if (!note) {
      askIn(id, "note"); return show($("msg"), "err", `اكتب سبب رفض ${ev.name} في الخانة اللي اتفتحت تحت اسمه، ودوس «رفض» تاني.`);
    }
    if (!(await ask(`ترفض ${ev.name} — ${tyTxt(ev)}؟\nالسبب: ${note}${isLeft(ev) ? "\n\n" + LEFT_NOTE : ""}`, { ok: "ارفض", danger: true }))) return;
    const upd = { status: "rejected", note, decided_by: u.uid, decided_email: actorEmail(u), decided_at: serverTimestamp(), changed: false };
    Object.assign(upd, chgOf(ev));   // القرار على آخر نسخة في الشيت
    return save(ev, upd, "اترفضت.");
  }
  // من غير تاريخ (مثلاً تجديد إصابة من الشرقية مكتوبش فيه «من» و«لحد») مينفعش يتعتمد — يتعدّل الأول
  const chg = chgOf(ev), nw = { ...ev, ...chg };
  if (["sick", "leave"].includes(nw.type) && (!nw.from || !nw.to))
    return show($("msg"), "err", `${ev.name}: «من» و«لحد» فاضيين — دوس «تعديل» واكتبهم الأول${isInj(ev) && prevInjury(ev) ? ` (المقترح للامتداد: من ${dTxt(dayAfter(prevInjury(ev).to || prevInjury(ev).from))})` : ""}.`);
  // موافقة HR تيما — الإجازة لازم يتحدد نوعها: ج (ليه رصيد) أو خ (ملوش رصيد)
  if (nw.type !== "resign" && nw.to < nw.from) return show($("msg"), "err", `${ev.name}: «لحد» (${dTxt(nw.to)}) قبل «من» (${dTxt(nw.from)}) — صلّح التاريخ من «تعديل».`);
  if (nw.type === "resign" && !nw.entry_date) return show($("msg"), "err", `${ev.name}: تاريخ الاستقالة فاضي — دوس «تعديل» واكتبه الأول.`);
  // كانت استقالة واتنفذت، والشيت غيّر نوعها: السجل مش هيرجع لوحده
  if (isLeft(ev) && nw.type !== "resign" && !(await ask(`الشيت غيّر حالة ${ev.name} من «${tyTxt(ev)}» لـ «${tyTxt(nw)}». تعتمدها؟\n\n${LEFT_NOTE}`, { ok: "اعتمد", danger: true }))) return;
  const extra = { note, ...chg };
  if (["leave", "sick"].includes(extra.type || ev.type) && !(await basicOk(ev.site, ev.nid, ev.code)))
    return show($("msg"), "err", `الإجازة والمرضي للأساسي بس في بيبسي وشيبسي والإمداد — ${ev.name} مش أساسي في ${ev.site}. ارفضها واكتب السبب.`);
  if (["leave", "sick"].includes(extra.type || ev.type)) { const cm = await clashMsg(ev, id, extra.from || ev.from, extra.to || ev.to); if (cm) return show($("msg"), "err", cm); }
  if ((extra.type || ev.type) === "sick") {
    const sf = readSick(id, { ...ev, ...extra }); if (sf.err) { askIn(id, "cause", "hosp"); return show($("msg"), "err", sf.err); }
    const see = mustSee(ev); if (see) return show($("msg"), "err", see);
    Object.assign(extra, sf.v);
  }
  if ((extra.type || ev.type) === "leave") {
    // لحد ما يبقى فيه رصيد إجازات: الافتراضي ج، والـ HR بيصحح اللي ملوش رصيد بعدين من «تصحيح نوع الإجازة»
    const k = document.querySelector(`[data-kind="${id}"]`)?.value || "annual";
    extra.kind = k;
  }
  const [upd, msg] = hrOk(ev, extra);
  return save(ev, upd, msg);
};
$("zoom").onclick = () => $("zoom").classList.add("hidden");

// ===================== التابات =====================
const TAB_KEY = "hr_tab";
// الحالات متقسمة 3 تابات بالنوع (مرضي وإصابة عمل / إجازات / استقالات) — نفس القايمة بفلتر النوع
function showTab(key) {
  let t = document.querySelector(`.tab[data-key="${key}"]`);
  if (!t || t.classList.contains("hidden")) t = document.querySelector('.tab[data-key="cases:sick"]');
  document.querySelectorAll(".tab").forEach(x => x.setAttribute("aria-selected", x === t));
  document.querySelectorAll("[data-panel]").forEach(p => p.classList.toggle("hidden", p.dataset.panel !== t.dataset.tab));
  if (t.dataset.ty) { $("f-ty").value = t.dataset.ty; render(); }
  try { localStorage.setItem(TAB_KEY, t.dataset.key); } catch (e) {}
}
document.querySelectorAll(".tab").forEach(t => { t.dataset.key = t.dataset.tab + (t.dataset.ty ? ":" + t.dataset.ty : ""); t.addEventListener("click", () => showTab(t.dataset.key)); });

// ===================== طلبات القوة (worker_events) =====================
// الـ HR بيعتمد أو يرفض — السيرفر (record_events.py) هو اللي بيكتب في السجل ويطلّع الكود.
const WQ = { open: new Map(), hist: [], view: "open", role: null, uid: "", sel: null };
const WQ_KIND = { hire: "إضافة", leave: "خروج", change: "تغيير" };
const WQ_ST = { pending: "مستني HR", error: "فيه خطأ", approved: "بيتنفذ…", done: "اتنفذ", rejected: "مرفوض", returned: "مرتجع للمشرف" };
// «رجّع للمشرف يستكمل» (إضافة بس): العامل مايدخلش الكشف ولا يتسجله حضور لحد ما المشرف يستكمل والـ HR يعتمد
const WQ_RET = { fiche: "الفيش ناقص", card: "صورة البطاقة مش واضحة أو ناقصة", phone: "التليفون غلط", nid: "الاسم أو الرقم القومي غلط", other: "أخرى" };
// الرفض نهائي: للحالات اللي مش هتتقبل خالص
const WQ_REJ = ["موجود فعلاً / مكرر", "بلاك ليست", "مش مطابق للشروط", "العميل رفض", "البيانات غلط", "أخرى"];
const WQ_TYPES = ["اساسي", "يومية", "بديل راحات"];
// «بديل راحات» في مصنع العامرية وفرع العجمى وطنطا مصنع بس، و«يومية» مقفولة فيهم (shared.js — typeOk)
const wqSite = e => e.branch || e.site;
const wqTypes = e => WQ_TYPES.filter(t => typeOk(wqSite(e), t));
// الوظيفة اختيار من القايمة الثابتة بس (shared.js — JOBS) — مفيش كتابة حرة
const wqJobs = e => jobsFor(wqSite(e), e.company);
// الفيش قبل الكود (محمود 31-12): كل طلب إضافة مستني بيتقرا معاه new_workers/{الرقم القومي} — live، فأول ما المشرف يرفع الفيش الكارت بيتفتح
const WQ_NW = new Map();   // الرقم القومي ← المستند / null (مش موجود) / undefined (لسه بيتقرا)
function wqNwWatch() {
  for (const e of WQ.open.values()) {
    if (e.kind !== "hire" || e.status === "approved" || !/^\d{14}$/.test(e.nid || "") || WQ_NW.has(e.nid)) continue;
    WQ_NW.set(e.nid, undefined);
    onSnapshot(doc(db, "new_workers", e.nid), d => { WQ_NW.set(e.nid, d.exists() ? d.data() : null); wqRender(); },
      () => { WQ_NW.set(e.nid, null); wqRender(); });   // في فرع تاني أو مش مسموح: السيرفر بيتأكد وقت الاعتماد
  }
}
const wqFiche = e => FORCE.ficheOf(e, WQ_NW.get(e.nid));
const wqOpenHire = e => e.kind === "hire" && ["pending", "error"].includes(e.status);
const wqFicheTxt = e => ({ ok: ["ok", "الفيش اترفع ✓"], exception: ["warn", "الفيش: استثناء من الأدمن"], missing: ["err", "الفيش لسه ماترفعش — الاعتماد مقفول لحد ما المشرف يرفعه من صفحة الحضور."] })[wqFiche(e)]
  || (WQ_NW.get(e.nid) === undefined && /^\d{14}$/.test(e.nid || "") ? null : ["warn", "الفيش مش متابَع في الطلب ده — اتأكد إنه عندك قبل الاعتماد."]);
const WQ_FIELD = { type: "النوع", job: "الوظيفة", site: "الموقع" };
// القسم (المواقع المتقسمة): اختيار من أقسام الوظيفة في «ترتيب الكشف» (sheet_order/{الموقع}) — مفتاح العامل الجديد «N+الرقم القومي»
const WQ_ORD = {};
function wqOrd(site) {
  if (!site || site in WQ_ORD) return;
  WQ_ORD[site] = undefined;
  getDoc(doc(db, "sheet_order", site)).then(d => { WQ_ORD[site] = d.exists() ? d.data() : null; }, () => { WQ_ORD[site] = null; }).then(wqRender);
}
const wqSecNow = e => WQ_ORD[wqSite(e)]?.sections?.["N" + e.nid] || "";
const wqSecs = (e, job) => secsForJob(WQ_ORD[wqSite(e)], job ?? e.job);
// الوظيفة اتغيرت في الكارت: أقسام الوظيفة الجديدة
function wqSecRefresh(card) {
  const sel = card?.querySelector("[data-wsec]"), e = WQ.open.get(card?.dataset.wq || ""); if (!sel || !e) return;
  const job = card.querySelector('[data-wf="job"]')?.value ?? e.job, secs = wqSecs(e, job);
  sel.innerHTML = secOptions(secs, secs.includes(sel.value) ? sel.value : wqSecNow(e));
  sel.closest(".wq-secf")?.classList.toggle("hidden", !secs.length);
}
const WQ_REASONS = ["استقالة", "انقطاع", "نقل لموقع تاني", "فصل", "أخرى"];   // «بلاك ليست»: من السيرفر بس (record_events.py)
function wqQ(...w) {
  const c = collection(db, "worker_events");
  return SCOPED ? query(c, ...w, where("branch", "in", SCOPED)) : query(c, ...w);
}
function wqStart(role, uid) {
  WQ.role = role; WQ.uid = uid;
  const onErr = err => show($("wq-msg"), "err", "مش قادر أقرا طلبات القوة: " + (err.code === "permission-denied" ? "مش مسموح للحساب ده — لو اتكررت كلّم الإدارة." : err.message));
  for (const st of ["pending", "error", "approved", "returned"]) {
    onSnapshot(wqQ(where("status", "==", st)), snap => {
      for (const [id, e] of WQ.open) if (e.status === st) WQ.open.delete(id);
      snap.forEach(d => { const e = d.data(); if (e.kind !== "insurance") WQ.open.set(d.id, { id: d.id, ...e }); });   // حركات التأمين: من صفحة السجل
      wqRender();
    }, onErr);
  }
}
async function wqLoadHist() {
  if (WQ.view === "open" || WQ.view === "returned") return wqRender();   // المرتجع جاي مع المستني (live)
  show($("wq-msg"), "info", "بيحمّل…");
  try {
    const snap = await getDocs(wqQ(where("status", "==", WQ.view)));
    WQ.hist = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(e => e.kind !== "insurance")
      .sort((a, b) => (b.applied_at?.seconds || b.decided_at?.seconds || 0) - (a.applied_at?.seconds || a.decided_at?.seconds || 0)).slice(0, 200);
    $("wq-msg").className = "msg";
  } catch (err) { show($("wq-msg"), "err", err.message); }
  wqRender();
}
// معتمد ومستني تاريخه (خروج أو تغيير بتاريخ جاي — السيرفر بيكتب wait_until)
const wqWait = e => e.status === "approved" && !e.applied_at && !!e.wait_until;
const wqStTxt = e => wqWait(e) ? "هيتنفذ يوم " + dTxt(e.wait_until) : WQ_ST[e.status] || e.status;
const wqDate = t => t?.toDate ? dTxt(t) : "";
const wqInp = (k, v, attrs = "") => `<input data-wf="${esc(k)}" value="${esc(v ?? "")}" ${attrs}>`;
// لو القيمة فاضية (عامل جديد اتضاف من غير نوع) أول اختيار «— اختار —» عشان الـ HR يختار بنفسه
const wqSel = (k, v, opts) => `<select data-wf="${esc(k)}">${opts.includes(v) ? "" : `<option value="" selected>— اختار —</option>`}${opts.map(o => `<option ${o === v ? "selected" : ""}>${esc(o)}</option>`).join("")}</select>`;
function wqFields(e, edit) {
  // الاسم (l) بيتنضف هو كمان: أسامي خانات «تغيير» (to) جاية من الطلب نفسه (مراجعة أمنية 30-11، رقم 5)
  const ro = (l, v) => `<span class="muted">${esc(l)}</span><span>${esc(v || "—")}</span>`;
  const ed = (l, html) => `<span class="muted">${esc(l)}</span>${html.replace(/^<(input|select)/, `<$1 aria-label="${esc(l)}"`)}`;
  const out = [];
  if (e.kind === "hire") {
    out.push(edit ? ed("الاسم", wqInp("name", e.name)) : ro("الاسم", e.name));
    out.push(edit ? ed("الرقم القومي", wqInp("nid", e.nid, 'dir="ltr" maxlength="14" inputmode="numeric"')) : ro("الرقم القومي", e.nid));
    out.push(edit ? ed("التليفون", wqInp("phone", e.phone, 'dir="ltr" maxlength="11" inputmode="numeric"')) : ro("التليفون", e.phone));
    out.push(edit ? ed("الوظيفة", wqSel("job", e.job, wqJobs(e))) : ro("الوظيفة", e.job));
    out.push(edit ? ed("النوع", wqSel("type", e.type, wqTypes(e))) : ro("النوع", e.type));
    wqOrd(wqSite(e));
    const secs = wqSecs(e), secNow = wqSecNow(e);
    if (edit) out.push(`<span class="muted wq-secf${secs.length ? "" : " hidden"}">القسم</span><span class="wq-secf${secs.length ? "" : " hidden"}"><select data-wsec aria-label="القسم">${secOptions(secs, secNow)}</select></span>`);
    else if (secNow) out.push(ro("القسم", secNow));
    out.push(edit ? ed("أول يوم", wqInp("first_day", e.first_day, 'type="date"')) : ro("أول يوم", dTxt(e.first_day)));
    if (e.branch === "الشرقية للدخان") out.push(edit ? ed("القطاع / المكان", wqInp("site", e.site)) : ro("القطاع / المكان", e.site));
    if (e.portal_code) out.push(ro("كود البوابة", e.portal_code));
    if (e.status === "done") out.push(ro("الكود", e.code + (e.rehire ? " (رجع بكوده)" : "")));
  } else if (e.kind === "leave") {
    out.push(ro("الكود", e.code), ro("الرقم القومي", e.nid), ro("الوظيفة", e.job));
    out.push(edit ? ed("السبب", wqSel("reason", e.reason, WQ_REASONS.includes(e.reason) ? WQ_REASONS : [e.reason, ...WQ_REASONS])) : ro("السبب", e.reason));
    out.push(edit ? ed("آخر يوم", wqInp("left_date", e.left_date, 'type="date"')) : ro("آخر يوم", e.left_date));
  } else {
    out.push(ro("الكود", e.code));
    for (const [k, v] of Object.entries(e.to || {})) {
      const was = (e.from || {})[k] ?? "";
      out.push(edit && k !== "site" ? ed(WQ_FIELD[k] || k, k === "type" ? wqSel("to." + k, v, wqTypes(e)) : k === "job" ? wqSel("to." + k, v, wqJobs(e)) : wqInp("to." + k, v))
        : ro(WQ_FIELD[k] || k, (was ? was + " ← " : "") + v));
    }
    out.push(edit ? ed("من تاريخ", wqInp("effective", e.effective, 'type="date"')) : ro("من تاريخ", e.effective));
  }
  return `<div class="wq-f">${out.join("")}</div>`;
}
// طلب تاني مفتوح لنفس العامل (خروج / تغيير): نفس كود السجل، ومش مرتجع للمشرف
const wqTwins = e => (e.kind === "leave" || e.kind === "change") && e.code && ["pending", "error", "approved"].includes(e.status)
  ? [...WQ.open.values()].filter(x => x.id !== e.id && x.code === e.code && (x.kind === "leave" || x.kind === "change") && x.status !== "returned") : [];
function wqTwinNote(e) {
  const t = wqTwins(e); if (!t.length) return "";
  const kinds = new Set([e.kind, ...t.map(x => x.kind)]);
  const list = t.map(x => `${WQ_KIND[x.kind]} (${wqStTxt(x)}، ${wqDate(x.created_at)})`).join("، ");
  return `نفس العامل عليه طلب تاني مفتوح: ${list}.\n` + (kinds.has("leave") && kinds.has("change")
    ? "لو لسه شغال: اعتمد التغيير وارفض الخروج. لو مشي فعلاً: اعتمد الخروج وارفض التغيير."
    : "اعتمد واحد بس منهم وارفض التاني.");
}
// طلب الأدمن بيستنى الـ HR: الأدمن مايعتمدش طلب هو اللى باعته (الـ Rules بترفضه) — زرار «اعتماد» بيتشال من طلباته
const wqOwn = e => WQ.role === "admin" && !!e.by && e.by === WQ.uid;
function wqCard(e) {
  const edit = !VIEW && (e.status === "pending" || e.status === "error");
  const retEdit = !VIEW && e.status === "returned";   // المشرف ماستكملش: الـ HR يقدر يرفضه نهائي
  const img = e.kind === "hire" ? `<div class="ph" style="height:170px;" ${e.card_img ? `data-wqzoom="${esc(e.id)}"` : ""}>${e.card_img
    ? `<img src="${esc(e.card_img)}" alt="البطاقة">` : `<span class="muted">${e.check_id ? "صورة البطاقة اتحفظت على سيرفر الشركة" : "من غير بطاقة"}</span>`}</div>` : "";
  const notes = [edit && wqTwinNote(e), e.note && `ملاحظة: ${e.note}`, e.status === "error" && e.error && `السيرفر: ${e.error}`,
    e.status === "rejected" && e.decision_note && `سبب الرفض: ${e.decision_note}`,
    e.status === "returned" && `تم رده للمشرف: ${e.decision_note || WQ_RET[e.return_reason] || ""}`,
    e.completed_at && e.status !== "returned" && `المشرف استكمل (${wqDate(e.completed_at)}) — كان ناقص: ${WQ_RET[e.return_reason] || e.return_reason || ""}${e.completion_note ? "\nرد المشرف: " + e.completion_note : ""}`].filter(Boolean);
  const src = e.source === "page" ? "" : /^sharqia_attendance_\d{4}_\d{2}$/.test(e.source || "") ? ` — من حضور الشرقية 2 ${["يناير", "فبراير", "مارس", "ابريل", "مايو", "يونيو", "يوليو", "اغسطس", "سبتمبر", "اكتوبر", "نوفمبر", "ديسمبر"][+e.source.slice(-2) - 1] || ""}` : e.source === "excel" && e.company === "sharqia" ? ` — من حضور الشرقية (كود الشرقية ${e.portal_code || "—"}: كمّل ${e.nid ? "" : "الرقم القومي و"}التليفون)` : e.source === "excel" ? ` — من إكسيل ${e.company === "chipsy" ? "شيبسي" : "الإمداد"} (اكتب التليفون)` : e.source === "blacklist" ? " — من البلاك ليست" : " — من التعديلات القديمة";
  const fi = wqOpenHire(e) ? wqFicheTxt(e) : null, noFi = wqOpenHire(e) && wqFiche(e) === "missing";
  return `<div class="ev" data-wq="${esc(e.id)}">${img}
    <div class="bd">
      <div class="row" style="justify-content:space-between;align-items:center;"><span class="nm">${esc(e.name || e.code || "")}</span>
        <span><span class="pill t-${cls(e.kind)}">${WQ_KIND[e.kind] || esc(e.kind)}</span> <span class="pill s-${cls(e.status)}">${esc(wqStTxt(e))}</span></span></div>
      <div class="muted" style="font-size:12px;">${esc(e.site || e.branch || "")}${e.branch && e.branch !== e.site ? " — " + esc(e.branch) : ""} — ${esc(e.by_email || "")} ${wqDate(e.created_at)}${src}</div>
      ${wqFields(e, edit)}
      ${fi ? `<div data-wqfi class="${fi[0] === "ok" ? "muted" : "warn"}"${fi[0] === "err" ? ' style="color:#a32d2d;font-weight:600;"' : ""}>${esc(fi[1])}${noFi && WQ.role === "admin" ? ` <button class="btn sec small" data-wqfex="${esc(e.nid)}">استثناء</button>` : ""}</div>` : ""}
      ${notes.map(n => `<div class="warn" style="white-space:pre-line;">${esc(n)}</div>`).join("")}
    </div>
    ${edit ? `<div class="ft" style="flex-wrap:wrap;">
      ${wqOwn(e) ? `<span class="muted" style="font-size:12px;flex-basis:100%;">الطلب ده انت اللى باعته — مستنى اعتماد الـ HR. تقدر تعدّله أو ترفضه.</span>`
        : `<button class="btn ok small" data-wqok="${esc(e.id)}" ${noFi ? 'disabled title="الفيش لسه ماترفعش"' : ""}>اعتماد</button>`}
      <button class="btn sec small" data-wqsave="${esc(e.id)}">حفظ التعديل</button>
      <select data-wqr aria-label="سبب الرد للمشرف" style="padding:4px 6px;font-size:12px;border:1px solid #ddd;border-radius:8px;">
        <option value="">— السبب (إجباري للرفض أو الإرجاع) —</option>
        ${e.kind === "hire" ? `<optgroup label="رجّع للمشرف يستكمل">${Object.entries(WQ_RET).map(([k, t]) => `<option value="ret:${k}">${esc(t)}</option>`).join("")}</optgroup>` : ""}
        <optgroup label="رفض نهائي">${WQ_REJ.map(t => `<option value="rej:${esc(t)}">${esc(t)}</option>`).join("")}</optgroup>
      </select>
      <input data-wqwhy aria-label="ملاحظة للمشرف (إجباري لو «أخرى»)" placeholder="ملاحظة للمشرف (إجباري لو «أخرى»)" style="flex:1;min-width:140px;padding:4px 6px;font-size:12px;">
      ${e.kind === "hire" ? `<button class="btn sec small" data-wqret="${esc(e.id)}">رجّع للمشرف يستكمل</button>` : ""}
      <button class="btn small" data-wqno="${esc(e.id)}">رفض</button></div>` : retEdit ? `<div class="ft" style="flex-wrap:wrap;">
      <span class="muted" style="font-size:12px;">مستني المشرف يستكمل. لو مش هيستكمل:</span>
      <select data-wqr aria-label="سبب الرفض" style="padding:4px 6px;font-size:12px;border:1px solid #ddd;border-radius:8px;"><option value="">— سبب الرفض —</option>
        ${WQ_REJ.map(t => `<option value="rej:${esc(t)}">${esc(t)}</option>`).join("")}</select>
      <input data-wqwhy aria-label="ملاحظة للمشرف" placeholder="ملاحظة للمشرف" style="flex:1;min-width:140px;padding:4px 6px;font-size:12px;">
      <button class="btn small" data-wqno="${esc(e.id)}">رفض نهائي</button></div>` : !VIEW && wqWait(e) ? `<div class="ft" style="flex-wrap:wrap;">
      <span class="muted" style="font-size:12px;">تم اعتماده ومستني تاريخه. لو التاريخ غلط أو العامل رجع في كلامه:</span>
      <button class="btn sec small" data-wqunw="${esc(e.id)}">رجّعه مستني</button></div>` : ""}
  </div>`;
}
function wqRow(e) {
  const src = e.source === "page" ? "" : /^sharqia_attendance_\d{4}_\d{2}$/.test(e.source || "") ? ` — من حضور الشرقية 2 ${["يناير", "فبراير", "مارس", "ابريل", "مايو", "يونيو", "يوليو", "اغسطس", "سبتمبر", "اكتوبر", "نوفمبر", "ديسمبر"][+e.source.slice(-2) - 1] || ""}` : e.source === "excel" && e.company === "sharqia" ? ` — من حضور الشرقية (كود الشرقية ${e.portal_code || "—"}: كمّل ${e.nid ? "" : "الرقم القومي و"}التليفون)` : e.source === "excel" ? ` — من إكسيل ${e.company === "chipsy" ? "شيبسي" : "الإمداد"} (اكتب التليفون)` : e.source === "blacklist" ? " — من البلاك ليست" : " — من التعديلات القديمة";
  return `<button type="button" class="wq-row ${WQ.sel === e.id ? "on" : ""}" data-wqopen="${esc(e.id)}">
    <div class="row" style="justify-content:space-between;align-items:center;gap:6px;"><span class="nm">${esc(e.name || e.code || "")}</span>
      <span>${wqTwins(e).length ? `<span class="pill s-error" title="نفس العامل عليه طلب تاني مفتوح">طلبين</span> ` : ""}${wqOpenHire(e) && wqFiche(e) === "missing" ? `<span class="pill s-returned">مستني الفيش</span> ` : ""}<span class="pill t-${cls(e.kind)}">${WQ_KIND[e.kind] || esc(e.kind)}</span> <span class="pill s-${cls(e.status)}">${esc(wqStTxt(e))}</span></span></div>
    <div class="muted">${esc(e.site || e.branch || "")}${e.branch && e.branch !== e.site ? " — " + esc(e.branch) : ""} — ${wqDate(e.created_at)}${src}</div></button>`;
}
function wqRender() {
  const all = [...WQ.open.values()];
  wqNwWatch();
  const list = WQ.view === "open" ? all.filter(e => e.status !== "returned") : WQ.view === "returned" ? all.filter(e => e.status === "returned") : WQ.hist;
  const k = $("wq-kind").value, q = $("wq-q").value.trim();
  const rows = list.filter(e => (!k || e.kind === k)
    && (!q || [e.name, e.code, e.nid, e.site, e.branch, e.portal_code].some(v => String(v || "").includes(q))))
    .sort((a, b) => (a.status === "error" ? 0 : 1) - (b.status === "error" ? 0 : 1) || (a.created_at?.seconds || 0) - (b.created_at?.seconds || 0));
  const nOpen = all.filter(e => e.status !== "approved" && e.status !== "returned").length;
  const nFi = all.filter(e => wqOpenHire(e) && wqFiche(e) === "missing").length;
  $("wq-count").textContent = nOpen ? nOpen + " مستني" + (nFi ? ` (${nFi} منهم مستني الفيش)` : "") : "";
  $("tn-force").textContent = nOpen || "";
  // قايمة أسامى تحت بعض — دوس على الاسم يفتح الكارت تحته.
  // اللي اتكتب في الكارت المفتوح بيفضل لو القايمة اتحدّثت (طلب تاني اتغير) — لنفس الطلب بس.
  // لو اتفتح كارت طلب تاني، خاناته بتتملى من بياناته هو: قبل كده قيم الكارت القديم (الاسم، الرقم القومي، التليفون، أول يوم...)
  // كانت بتتنقل لخانات الكارت الجديد وتتحفظ مع الاعتماد كأنها تعديل من الـ HR (T6808 — 22 نوفمبر 2026).
  const keep = {};
  const kk = el => el.dataset.wf || ("wsec" in el.dataset ? "_sec" : "wqr" in el.dataset ? "_r" : "_why");
  const wasOpen = document.querySelector("#wq-list .wq-open [data-wq]");
  if (wasOpen && wasOpen.dataset.wq === WQ.sel)
    document.querySelectorAll("#wq-list .wq-open [data-wf], #wq-list .wq-open [data-wqwhy], #wq-list .wq-open [data-wqr], #wq-list .wq-open [data-wsec]").forEach(el => keep[kk(el)] = el.value);
  $("wq-list").innerHTML = rows.length ? rows.slice(0, 300).map(e => wqRow(e) + (WQ.sel === e.id ? `<div class="wq-open">${wqCard(e)}</div>` : "")).join("")
    : `<p class="muted">${WQ.view === "open" ? "مفيش طلبات مستنية." : WQ.view === "returned" ? "مفيش طلبات مرتجعة للمشرفين." : "مفيش."}</p>`;
  document.querySelectorAll("#wq-list .wq-open [data-wf], #wq-list .wq-open [data-wqwhy], #wq-list .wq-open [data-wqr]").forEach(el => { const k = kk(el); if (k in keep) el.value = keep[k]; });
  const oc = document.querySelector("#wq-list .wq-open [data-wq]");
  if (oc) { wqSecRefresh(oc); const ss = oc.querySelector("[data-wsec]"); if (ss && "_sec" in keep && [...ss.options].some(o => o.value === keep._sec)) ss.value = keep._sec; }
}
// البيانات اللي الـ HR عدّلها في الكارت (اللي اتغير بس)
function wqEdits(card, e) {
  const upd = {};
  card.querySelectorAll("[data-wf]").forEach(el => {
    const k = el.dataset.wf, v = el.value.replace(/\s+/g, " ").trim();
    if (k.startsWith("to.")) { const f = k.slice(3); if (v && v !== (e.to || {})[f]) upd.to = { ...(upd.to || e.to || {}), [f]: v }; }
    else if (v !== String(e[k] ?? "")) upd[k] = v;
  });
  return upd;
}
// save = «حفظ التعديل» (22-12): بيتراجع اللي اتغيّر بس، والناقص (زي التليفون في طلبات رفع الحضور) بيتطلب وقت الاعتماد
function wqCheck(e, upd, save = false) {
  const x = { ...e, ...upd };
  if (save && x.kind === "hire") {
    if ("name" in upd && nameParts(x.name) < 4) return "الاسم لازم يكون رباعي على الأقل.";
    if ("nid" in upd && !/^[23][0-9]{13}$/.test(x.nid || "")) return "الرقم القومي لازم 14 رقم.";
    if ("phone" in upd && !/^01[0125][0-9]{8}$/.test(x.phone || "")) return "التليفون لازم 11 رقم ويبدأ بـ 01.";
    if ("first_day" in upd && !/^\d{4}-\d{2}-\d{2}$/.test(x.first_day || "")) return "اختار أول يوم.";
    if ("job" in upd && !wqJobs(x).includes(x.job)) return "اختار الوظيفة من القايمة.";
    if ("type" in upd && !wqTypes(x).includes(x.type)) return x.type ? typeErr(wqSite(x)) : "اختار النوع.";
    return "";
  }
  if (x.kind === "hire") {
    if (nameParts(x.name) < 4) return "الاسم لازم يكون رباعي على الأقل.";
    if (!/^[23][0-9]{13}$/.test(x.nid || "")) return "الرقم القومي لازم 14 رقم.";
    if (!/^01[0125][0-9]{8}$/.test(x.phone || "")) return "التليفون لازم 11 رقم ويبدأ بـ 01.";
    if (!wqJobs(x).includes(x.job)) return "اختار الوظيفة من القايمة.";
    if (!wqTypes(x).includes(x.type)) return x.type ? typeErr(wqSite(x)) : "اختار النوع.";
  }
  if (x.kind === "change") {
    if (x.to?.job !== undefined && !wqJobs(x).includes(x.to.job)) return "اختار الوظيفة الجديدة من القايمة.";
    if (x.to?.type && x.to.type !== "مشي" && !typeOk(wqSite(x), x.to.type)) return typeErr(wqSite(x));
  }
  return "";
}
$("wq-st").onchange = () => { WQ.view = $("wq-st").value; wqLoadHist(); };
$("wq-kind").onchange = wqRender; $("wq-q").oninput = wqRender;
$("wq-list").addEventListener("change", ev => { if (ev.target.matches('[data-wf="job"]')) wqSecRefresh(ev.target.closest("[data-wq]")); });
$("wq-list").onclick = async ev => {
  const o = ev.target.closest("[data-wqopen]");
  if (o) { WQ.sel = WQ.sel === o.dataset.wqopen ? null : o.dataset.wqopen; return wqRender(); }
  const z = ev.target.closest("[data-wqzoom]");
  if (z) { $("zoom-img").src = (WQ.open.get(z.dataset.wqzoom) || WQ.hist.find(x => x.id === z.dataset.wqzoom))?.card_img || ""; return $("zoom").classList.remove("hidden"); }
  if (VIEW) return;
  if (ev.target.dataset.wqunw) {
    const w = WQ.open.get(ev.target.dataset.wqunw); if (!w) return;
    if (!await ask(`ترجّع طلب ${WQ_KIND[w.kind]} — ${w.name || w.code} «مستني HR»؟\nمش هيتنفذ غير لما تعتمده تاني.`, { ok: "رجّعه" })) return;
    try { await updateDoc(doc(db, "worker_events", w.id), { status: "pending" }); show($("wq-msg"), "ok", "رجع «مستني HR» — عدّل التاريخ واعتمده، أو ارفضه."); }
    catch (err) { show($("wq-msg"), "err", "مارجعش: " + (err.code === "permission-denied" ? "يمكن اتنفذ خلاص، أو مش من فروعك." : err.message)); }
    return;
  }
  if (ev.target.dataset.wqfex) {   // استثناء الفيش: الأدمن (القواعد: محمود بس) — نفس زرار «عمال جداد» في بيانات العمال
    if (!await ask("تسمح للعامل ده ياخد كود ويتسجل حضوره من غير فيش؟", { ok: "استثناء" })) return;
    try { await updateDoc(doc(db, "new_workers", ev.target.dataset.wqfex), { fiche_exception: true, fiche_exception_at: serverTimestamp() }); show($("wq-msg"), "ok", "اتسجل الاستثناء — الطلب يقدر يتعتمد."); }
    catch (err) { show($("wq-msg"), "err", "ماتحفظش: " + (err.code === "permission-denied" ? "الاستثناء للأدمن بس." : err.message)); }
    return;
  }
  const ds = ev.target.dataset, id = ds.wqok || ds.wqsave || ds.wqno || ds.wqret; if (!id) return;
  const e = WQ.open.get(id); if (!e) return;
  if (ds.wqok && wqFiche(e) === "missing") return show($("wq-msg"), "err", "الفيش لسه ماترفعش — الطلب مايتعتمدش قبله.");
  if (ds.wqok && wqOwn(e)) return show($("wq-msg"), "err", "الطلب ده انت اللى باعته — لازم الـ HR يعتمده.");
  const card = ev.target.closest("[data-wq]"), upd = wqEdits(card, e), u = auth.currentUser;
  const meta = { decided_by: u.uid, decided_email: actorEmail(u), decided_at: serverTimestamp() };
  if (Object.keys(upd).length) upd.hr_edited = true;
  let data, secPick = "";
  if (ds.wqno || ds.wqret) {
    const r = card.querySelector("[data-wqr]").value, note = card.querySelector("[data-wqwhy]").value.trim();
    const isRet = !!ds.wqret;
    if (!r || r.startsWith(isRet ? "rej:" : "ret:")) return show($("wq-msg"), "err", isRet
      ? "اختار الناقص من «رجّع للمشرف يستكمل» في قايمة السبب." : "اختار سبب الرفض من «رفض نهائي» في قايمة السبب.");
    const key = r.slice(4), label = isRet ? WQ_RET[key] : key;
    if ((key === "other" || key === "أخرى") && !note) return show($("wq-msg"), "err", "اكتب الملاحظة — بتوصل للمشرف.");
    const why = (label + (note ? " — " + note : "")).slice(0, 300);
    if (isRet) {
      if (!await ask(`ترجّع طلب إضافة ${e.name} للمشرف يستكمل؟\nالناقص: ${why}\n\nالعامل مش هيدخل الكشف ولا هيتسجله حضور لحد ما المشرف يستكمل وتعتمده.`, { ok: "رجّع للمشرف" })) return;
      data = { ...upd, status: "returned", return_reason: key, decision_note: why, ...meta };
    } else {
      if (!await ask(`ترفض طلب ${WQ_KIND[e.kind]} — ${e.name || e.code}؟\nالسبب: ${why}\n\nالرفض نهائي.`, { ok: "ارفض", danger: true })) return;
      data = { ...upd, status: "rejected", decision_note: why, ...meta };
    }
  } else {
    const bad = wqCheck(e, upd, !!ds.wqsave); if (bad) return show($("wq-msg"), "err", bad);
    if (e.kind === "hire") {   // القسم: لازم يتختار لو الوظيفة ليها أقسام في الموقع
      const secs = wqSecs(e, upd.job ?? e.job), v = card.querySelector("[data-wsec]")?.value || "";
      if (!ds.wqsave && secs.length && !secs.includes(v)) return show($("wq-msg"), "err", "اختار القسم.");
      secPick = secs.includes(v) && v !== wqSecNow(e) ? v : "";
    }
    if (ds.wqsave) { if (!Object.keys(upd).length && !secPick) return show($("wq-msg"), "info", "مفيش تعديل."); data = Object.keys(upd).length ? { ...upd, status: "pending" } : null; }
    else data = { ...upd, status: "approved", ...meta };
  }
  ev.target.disabled = true;
  try {
    if (data) await updateDoc(doc(db, "worker_events", id), data);
    let secErr = "";
    if (secPick) {
      try {
        await updateDoc(doc(db, "sheet_order", wqSite(e)), { ["sections.N" + e.nid]: secPick, updated_by: u.uid, updated_email: actorEmail(u), updated_at: serverTimestamp() });
        WQ_ORD[wqSite(e)] = { ...(WQ_ORD[wqSite(e)] || {}), sections: { ...(WQ_ORD[wqSite(e)]?.sections || {}), ["N" + e.nid]: secPick } };
      } catch (er) { secErr = ` — بس القسم (${secPick}) ماتحفظش: حدده من «ترتيب الكشف».`; }
    }
    if (!ds.wqsave) { WQ.sel = null; wqRender(); }
    show($("wq-msg"), "ok", ds.wqno ? "اترفض — المشرف هيشوف السبب." : ds.wqret ? "تم رده للمشرف — هيوصله إشعار بالناقص، والطلب هيرجعلك «مستني» أول ما يستكمل."
      : ds.wqsave ? "اتحفظ التعديل." + (e.kind === "hire" && !(upd.phone ?? e.phone) ? " التليفون لسه ناقص — هيتطلب وقت الاعتماد." : "")
      : e.kind === "hire" ? "تم الاعتماد — الكود هيطلع خلال ثواني (هيظهر في «اتنفذ» وفي «بيانات العمال ← أكواد جديدة»)." : (() => { const d = { ...e, ...upd }, day = d.kind === "leave" ? d.left_date : d.effective; return String(day || "") > ymd(new Date()); })()
        ? "تم الاعتماد — تاريخه لسه ماجاش، فهيتنفذ لوحده في ميعاده." : "تم الاعتماد — هيتسجل في السجل خلال ثواني.");
    if (secErr) show($("wq-msg"), "warn", $("wq-msg").textContent + secErr);
  } catch (err) { ev.target.disabled = false; show($("wq-msg"), "err", "ماتحفظش: " + (err.code === "permission-denied" ? "مش مسموح (يمكن الطلب مش من فروعك، أو اتعدل من حد تاني)." : err.message)); }
};
