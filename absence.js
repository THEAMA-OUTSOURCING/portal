// absence.js — تاب «الغياب» في صفحة «اعتماد الحالات» (تقرير الغياب — الخطوة 3، قرارات محمود 6-12-2026)
// السيرفر (absence_report.py) بيحسب كل يوم الساعة 9 نوبات الغياب في absence_cases: عامل أساسي غاب 5 أيام ورا بعض = إنذار أول،
// 10 = إنذار تاني ومقترح فصل. الصفحة بتعرض وبتسجّل قرار الـ HR بس (القواعد: match /absence_cases):
//   «اطبع الإنذار» ← warn1_at / warn2_at (مرة واحدة، بوقت السيرفر) وبعدين ورقة الإنذار للطباعة.
//   «سجّل مشي»     ← طلب خروج (worker_events، السبب «انقطاع»، آخر يوم شغل = آخر حضور) + left_event في نفس الدفعة.
//                    طلب الـ HR بيتم اعتماده على طول (زي صفحة الاحتياج)، وطلب الأدمن بيستنى الـ HR.
//   «مش غياب»     ← dismissed { reason, by, at } — السبب إجباري.
// المشاهد بيشوف من غير زراير. الـ HR بفروع بيقرا فروعه بس (branch in).
import { db, auth, actorEmail, esc, dTxt, collection, doc, query, where, onSnapshot, writeBatch, updateDoc, getDoc, getDocs,
  serverTimestamp, ask, askText, tell } from './shared.js?v=20261126a';
import * as FORCE from './force.js?v=20261206a';

const COLL = "absence_cases";
const SHARQIA_BRANCH = "الشرقية للدخان";
const COMPANY_TXT = "شركة تيما للتسويق والموارد البشرية";   // الاسم الرسمي (محمود 6-12)
const S = { role: null, uid: "", scoped: null, view: false, all: new Map(), busy: false };
const $ = id => document.getElementById(id);
const F = { db, collection, query, where, getDocs, getDoc, doc, updateDoc, serverTimestamp };
const plain = v => dTxt(v).replace(/[\u2066\u2069]/g, "");   // تاريخ من غير علامات الاتجاه (للنص اللي بيتخزن)
function msg(t, x) { const el = $("abs-msg"); el.className = "msg show " + t; el.textContent = x; }

// ===== الحالة =====
const isOpen = c => !c.gone && !c.dismissed && !c.left_event;
const nextWarn = c => !c.warn1_at ? 1 : c.level === 2 && !c.warn2_at ? 2 : 0;
// فرع طلب الخروج: موقع العامل في السجل (الشرقية: «الشرقية للدخان» — نفس شرط القواعد onWorkerOk)
const evBranch = c => c.company === "الشرقية" ? SHARQIA_BRANCH : c.site;

export function absStart({ role, uid, scoped, view }) {
  Object.assign(S, { role, uid, scoped, view });
  printSetup();
  const c = collection(db, COLL);
  const parts = scoped ? [] : [c];
  if (scoped) for (let i = 0; i < scoped.length; i += 30) parts.push(query(c, where("branch", "in", scoped.slice(i, i + 30))));
  const maps = parts.map(() => new Map());
  parts.forEach((q, i) => onSnapshot(q, snap => {
    maps[i].clear(); snap.forEach(d => maps[i].set(d.id, { id: d.id, ...d.data() }));
    S.all = new Map(maps.flatMap(m => [...m]));
    render();
  }, err => msg("err", "مش قادر أقرا تقرير الغياب: " + (err.code === "permission-denied" ? "مش مسموح للحساب ده — لو اتكررت كلّم الإدارة." : err.message))));
  $("abs-f").onchange = render; $("abs-q").oninput = render;
  $("abs-list").onclick = onClick;
}

function pill(cls, t) { return `<span class="pill ${cls}">${esc(t)}</span>`; }
function card(c) {
  const pills = [
    c.level === 2 ? pill("t-resign", "مقترح فصل — 10 أيام أو أكتر") : pill("s-pending", "إنذار أول — 5 أيام أو أكتر"),
    c.ongoing ? pill("g", "لسه غايب") : pill("s-approved", "رجع الشغل"),
    c.missing ? pill("t-resign", c.missing >= c.days ? "مش موجود في الكشف" : `مش موجود في الكشف ${c.missing} من ${c.days} يوم`) : "",   // 22-12: كشف الموقع تم اعتماده والعامل مش فيه
    c.warn1_at ? pill("s-client_wait", "الإنذار الأول اتطبع " + dTxt(c.warn1_at)) : "",
    c.warn2_at ? pill("s-client_wait", "الإنذار التاني اتطبع " + dTxt(c.warn2_at)) : "",
    c.left_event ? pill("s-done", "اتسجل مشي") : "",
    c.left_refused && !c.left_event ? pill("s-rejected", (c.left_refused.status === "rejected" ? "طلب الخروج اترفض" : "طلب الخروج اتلغى") + (c.left_refused.why ? ": " + c.left_refused.why : "")) : "",   // 30-12: السيرفر رجّع الحالة
    c.dismissed ? pill("s-rejected", "مش غياب: " + (c.dismissed.reason || "")) : "",
    c.gone ? pill("s-rejected", "الغياب اتصلّح في الحضور") : "",
  ].join("");
  const nw = nextWarn(c), open = isOpen(c);
  const btns = S.view || !open ? "" : `<div class="ft">
      ${nw ? `<button class="btn small" data-awarn="${esc(c.id)}">اطبع الإنذار ${nw === 1 ? "الأول" : "التاني"}</button>` : ""}
      ${c.warn1_at ? `<button class="btn sec small" data-areprint="${esc(c.id)}">اطبع آخر إنذار مرة تانية</button>` : ""}
      <button class="btn sec small" data-aleave="${esc(c.id)}">سجّل مشي</button>
      <button class="btn sec small" data-adis="${esc(c.id)}">مش غياب</button></div>`;
  return `<div class="ev"><div class="bd">
      <div class="nm">${esc(c.name)}</div>
      <div class="pills">${pills}</div>
      <dl><dt>الكود</dt><dd>${esc(c.code)}</dd>
        <dt>الموقع</dt><dd>${esc(c.site)}${c.branch && c.branch !== c.site ? ` <span class="muted">(${esc(c.branch)})</span>` : ""}</dd>
        <dt>الوظيفة</dt><dd>${esc(c.job || "—")}</dd>
        <dt>أيام الغياب</dt><dd><b>${esc(String(c.days))}</b> — من ${esc(dTxt(c.start))} لحد ${esc(dTxt(c.end))}</dd>
        <dt>آخر يوم حضور</dt><dd>${c.last_present ? esc(dTxt(c.last_present)) : "مفيش في آخر 3 شهور"}</dd></dl>
    </div>${btns}</div>`;
}

function render() {
  const f = $("abs-f").value, q = ($("abs-q").value || "").trim();
  const all = [...S.all.values()];
  $("tn-abs").textContent = all.filter(isOpen).length || "";
  const rows = all.filter(c => f === "all" ? true : f === "closed" ? !isOpen(c) : f === "warned" ? isOpen(c) && c.warn1_at : isOpen(c))
    .filter(c => !q || [c.name, c.code, c.site, c.branch, c.job].some(v => String(v || "").includes(q)))
    .sort((a, b) => (b.level - a.level) || (b.days - a.days) || String(a.site).localeCompare(String(b.site), "ar"));
  $("abs-count").textContent = rows.length ? `${rows.length} حالة` : "";
  $("abs-list").innerHTML = rows.length ? rows.map(card).join("")
    : `<p class="muted">${f === "open" ? "مفيش حد غايب 5 أيام ورا بعض دلوقتي." : "مفيش حالات هنا."}</p>`;
}

async function onClick(e) {
  const b = e.target.closest("button"); if (!b || S.busy) return;
  const id = b.dataset.awarn || b.dataset.areprint || b.dataset.aleave || b.dataset.adis; const c = S.all.get(id);
  if (!c) return;
  S.busy = true; b.disabled = true;
  try {
    if (b.dataset.awarn) await warn(c);
    else if (b.dataset.areprint) printLetter(c, c.warn2_at ? 2 : 1);
    else if (b.dataset.aleave) await leave(c);
    else if (b.dataset.adis) await dismiss(c);
  } catch (err) { msg("err", "ماتحفظش: " + (err.code === "permission-denied" ? "مش مسموح — يمكن الحالة اتغيرت. حدّث الصفحة وجرّب تاني." : err.message)); }
  S.busy = false; b.disabled = false;
}

// ===== الإنذار =====
async function warn(c) {
  const n = nextWarn(c); if (!n) return;
  const miss = c.missing ? `خد بالك: ${c.name} مش موجود في كشف الحضور ${c.missing} يوم من ${c.days}. اتأكد الأول إنه غايب فعلاً، مش منقول أو اسمه ساقط من الشيت.\n\n` : "";
  if (!(await ask(miss + `تطبع الإنذار ${n === 1 ? "الأول" : "التاني"} لـ ${c.name}؟\nالبوابة هتسجّل إنه اتطبع النهارده، ومش هيطلع تاني لنفس الغياب.`, { ok: "اطبع" }))) return;
  const u = auth.currentUser;
  await updateDoc(doc(db, COLL, c.id), { [`warn${n}_at`]: serverTimestamp(), [`warn${n}_by`]: actorEmail(u) });
  msg("ok", `اتسجل الإنذار ${n === 1 ? "الأول" : "التاني"} لـ ${c.name}.`);
  printLetter(c, n);
}

function printSetup() {
  if ($("abs-print")) return;
  const st = document.createElement("style");
  st.textContent = `#abs-print{display:none;}
@media print{body.abs-printing>*:not(#abs-print){display:none !important;} body.abs-printing #abs-print{display:block !important;}}
#abs-print{direction:rtl;font-family:Arial,"Segoe UI",sans-serif;color:#000;font-size:15pt;line-height:1.9;padding:12mm 16mm;font-weight:600;}
#abs-print .hd{display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:12mm;font-size:13pt;line-height:1.7;}
#abs-print h2{text-align:center;font-size:20pt;margin:0 0 12mm;text-decoration:underline;}
#abs-print p{margin:0 0 5mm;text-align:justify;} #abs-print .c{text-align:center;}
#abs-print .sig{text-align:left;margin-top:16mm;padding-left:20mm;}`;
  document.head.appendChild(st);
  const pa = document.createElement("div"); pa.id = "abs-print"; document.body.appendChild(pa);
  window.addEventListener("afterprint", () => document.body.classList.remove("abs-printing"));
}
// ورقة الإنذار: نفس شكل وكلام إنذارات الـ HR (أنذار_1 / أنذار_2 — محمود 6-12) بعد تصحيح الإملا والتواريخ.
// الأول: فترة الخمس أيام (start → day5). التاني: فترة العشر أيام (start → day10) وبيشاور على الأول (start → day5).
function printLetter(c, n) {
  const d = v => dTxt(v);
  const day5 = c.day5 || c.end, day10 = c.day10 || c.end;
  const body = n === 1
    ? `نظراً لتغيبكم عن العمل لمدة خمسة أيام متصلة في الفترة من ${d(c.start)} إلى ${d(day5)} بدون إذن أو عذر مقبول، فإن الشركة تطالبكم بسرعة العودة إلى العمل، حتى لا تُطبَّق عليكم نصوص قانون العمل المنظِّمة لقواعد العمل في هذا الشأن.`
    : `نظراً لتغيبكم عن العمل لمدة عشرة أيام متصلة في الفترة من ${d(c.start)} إلى ${d(day10)} بدون إذن أو عذر مقبول، وقد سبق إنذاركم كتابياً بموجب خطاب مسجل بعلم الوصول لغيابكم خمسة أيام متصلة في الفترة من ${d(c.start)} إلى ${d(day5)}، إلا أنكم لم تبادروا بالعودة إلى العمل، وقد بلغت جملة أيام الغياب المتصل الحد الذي يجعل الشركة بصدد اتخاذ الإجراءات القانونية لفصلكم من العمل وفقاً للطريق الذي حدده القانون.`;
  $("abs-print").innerHTML = `<div class="hd"><div>${esc(COMPANY_TXT)}<br>إدارة الموارد البشرية<br>شئون العاملين</div><div>التاريخ: ${esc(d(new Date()))}</div></div>
    <h2>${n === 1 ? "إنذار أول" : "إنذار ثانٍ"}</h2>
    <p>السيد / ${esc(c.name)}</p>
    <p>${c.nid ? `الرقم القومي / ${esc(c.nid)}` : `الكود / ${esc(c.code)}`}</p>
    <p class="c">تحية طيبة وبعد،،،</p>
    <p>${esc(body)}</p>
    <p class="c">واقبلوا التحية،،،</p>
    <div class="sig">إدارة الموارد البشرية</div>`;
  document.body.classList.add("abs-printing");
  window.print();
}

// ===== سجّل مشي =====
async function leave(c) {
  const branch = evBranch(c);
  let left = c.last_present || "";
  if (!left) {
    left = await askText(`${c.name} مالوش حضور في آخر 3 شهور على البوابة.\nاكتب آخر يوم شغل:`, { input: "date", required: true, ok: "كمّل" });
    if (!left) return;
  }
  const open = await FORCE.openEvents(F, branch, c.code);
  if (open.length) return tell(`${c.name} عليه طلب ${FORCE.evDesc(open[0])} لسه مفتوح — اعتمده أو ارفضه من «طلبات القوة» الأول.`);
  const hr = S.role === "hr";
  if (!(await ask(`تسجّل ${c.name} «مشي»؟\nالسبب: انقطاع — آخر يوم شغل: ${dTxt(left)}\n` +
    (hr ? "الطلب هيتم اعتماده على طول، والعامل هيبقى «مشى» في السجل." : "طلب الأدمن بيستنى الـ HR يعتمده من «طلبات القوة»."), { ok: "سجّل مشي", danger: true }))) return;
  const u = auth.currentUser;
  const evRef = doc(collection(db, "worker_events"));
  const ev = FORCE.leaveEvent(FORCE.actorOf(u, actorEmail(u), serverTimestamp()), {
    branch, code: c.code, name: c.name, job: c.job || "", type: "اساسي", left_date: left, reason: "انقطاع",
    note: `تقرير الغياب: ${c.days} يوم من ${plain(c.start)} لحد ${plain(c.end)}` });
  const b = writeBatch(db);
  b.set(evRef, ev);
  b.update(doc(db, COLL, c.id), { left_event: evRef.id });
  await b.commit();
  if (hr) await updateDoc(evRef, { status: "approved", decided_by: u.uid, decided_email: actorEmail(u), decided_at: serverTimestamp() });
  msg("ok", hr ? `${c.name} اتسجل «مشي» من ${dTxt(left)} — السيرفر هيحدّث السجل.` : `اتبعت طلب خروج ${c.name} — مستني الـ HR في «طلبات القوة».`);
}

// ===== مش غياب =====
async function dismiss(c) {
  const why = await askText(`ليه ده مش غياب لـ ${c.name}؟ (إجباري)\nمثلاً: إجازة لسه ماتسجلتش، مرضي، غلط في كشف الحضور.`, { required: true, ok: "احفظ" });
  if (!why) return;
  const u = auth.currentUser;
  await updateDoc(doc(db, COLL, c.id), { dismissed: { reason: why.trim().slice(0, 200), by: actorEmail(u), at: serverTimestamp() } });
  msg("ok", `اتشال ${c.name} من التقرير. لو غاب 5 أيام كمان بعد ${dTxt(c.end)} هيظهر من جديد.`);
}
