// page-insurance.js — شاشة موظف التأمينات: استمارات س1 (دخول) وس6 (خروج)   [محمود 29-12-2026]
// يدوّر على العامل ← يكمّل البيانات ويرفع الصورة ← السيرفر يراجع (ins_forms.py) ← HR الفرع يعتمد من «اعتماد الحالات» ← السجل.
// الموظف مابيقراش السجل: السيرفر بيرجّع بيانات عامل واحد في الطلب (admin_tasks — ins_lookup) وبحد يومي.
import { db, auth, dTxt, esc, enDigits, ask, wireStaffLogin, renderNav, canOpen, onAuthStateChanged, collection, doc, addDoc, getDoc, getDocs, updateDoc, writeBatch, query, where, orderBy, limit, onSnapshot, Timestamp, serverTimestamp } from './shared.js?v=20261126a';

const $ = id => document.getElementById(id);
const show = (el, t, x) => { el.className = "msg show " + t; el.textContent = x; };
const hide = el => { el.className = "msg"; };
const TY = { s1: "س1", s6: "س6" }, OPEN = ["pending", "returned", "approved", "error"];
const NO_INS = ["يومية", "بديل راحات"];
const fbErr = e => e?.code === "permission-denied" ? "البيانات اتغيرت أو مش مسموح — دوّر على العامل تاني." : e?.code === "unavailable" ? "مفيش اتصال بالنت." : (e?.message || String(e));
const iso = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
// F = الاستمارة المفتوحة: w = بيانات العامل، edit = الطلب المردود (لو بيتصلح)، img = صورة جديدة
const S = { user: null, w: null, type: "s1", edit: null, img: "", live: new Map(), end: null, tab: "", seq: 0, busy: false, unsub: null, view: false };

wireStaffLogin();
onAuthStateChanged(auth, async user => {
  ["login", "denied", "app"].forEach(id => $(id).classList.add("hidden"));
  S.unsub?.(); S.unsub = null; S.live.clear(); S.end = null; reset();
  if (!user) return $("login").classList.remove("hidden");
  let c = {}; try { c = (await user.getIdTokenResult()).claims || {}; } catch (e) {}
  if (!canOpen(c, "insurance.html")) return $("denied").classList.remove("hidden");
  S.user = user; setView(c.role !== "insurance"); $("who").textContent = user.email || ""; renderNav($("pnav"), c); $("app").classList.remove("hidden");
  S.tab = ""; tab("open", true);
  let first = true;
  S.unsub = onSnapshot(query(collection(db, "ins_forms"), where("status", "in", OPEN)), snap => {
    const had = new Set(S.live.keys()); S.live = new Map(snap.docs.map(d => [d.id, { id: d.id, ...d.data() }]));
    if ([...had].some(i => !S.live.has(i))) S.end = null;   // حاجة خلصت: «خلصت» تتقري من جديد
    if (first && [...S.live.values()].some(f => f.status === "returned")) S.tab = "returned";   // المردود قدامه أول ما يفتح
    first = false; tab(S.tab, true);
  }, e => show($("l-msg"), "err", "مش قادر أقرا الاستمارات: " + fbErr(e)));
});

// الأدمن بيتفرج بس (محمود 30-12): نفس الشاشة مقفولة، وكل الاستمارات من غير أزرار. القواعد أصلاً بتمنع غير موظف التأمينات يبحث أو يبعت
function setView(v) {
  S.view = v; $("v-note").classList.toggle("show", v); $("l-title").textContent = v ? "كل الاستمارات" : "استماراتي";
  ["s-key", "s-go", "f-no", "f-date", "f-wage", "f-job", "f-inno", "f-indate", "f-note", "f-file", "f-send", "f-clear"].forEach(i => { $(i).disabled = v; });
  $("f-file-l").style.opacity = v ? .5 : "";
  if (v) { $("f-worker").innerHTML = '<span class="muted">هنا بتظهر بيانات العامل بعد البحث بالكود.</span>'; $("f-box").classList.remove("hidden"); setType("s1"); }
}

// ===== البحث عن عامل (السيرفر) =====
function waitTask(ref, ms) {
  return new Promise(res => {
    let un = null, end = false;
    const fin = r => { if (end) return; end = true; clearTimeout(t); un?.(); res(r); };
    const t = setTimeout(() => fin({ status: "timeout" }), ms);
    un = onSnapshot(ref, s => { const d = s.data(); if (d && ["done", "error"].includes(d.status)) fin(d); }, e => fin({ status: "error", message: fbErr(e) }));
    if (end) un();
  });
}
async function lookup(code) {
  const u = S.user, r = await waitTask(await addDoc(collection(db, "admin_tasks"), { type: "ins_lookup", code, requested_by: u.uid, requested_email: u.email, status: "pending", created_at: serverTimestamp() }), 45000);
  if (r.status === "timeout") throw new Error("السيرفر مردّش — جرّب تاني كمان شوية، ولو اتكررت كلّم الإدارة.");
  if (r.status !== "done" || !r.secret) throw new Error(r.message || "البحث مانفعش — جرّب تاني.");
  return { w: JSON.parse(r.secret), msg: r.message || "" };
}
$("s-form").addEventListener("submit", async e => {
  e.preventDefault();
  if (S.busy || S.view) return;
  const key = enDigits($("s-key").value).replace(/\s/g, "").toUpperCase();
  if (!/^(T\d{1,6}|\d{5}|\d{14})$/.test(key)) return show($("s-msg"), "err", "اكتب كود العامل (T وبعدها الرقم) أو الرقم القومى 14 رقم.");
  if (dirty() && !await ask("فيه استمارة مكتوبة ولسه ماتبعتتش. تسيبها وتدوّر على عامل تاني؟", { ok: "أيوه، سيبها" })) return;
  reset(true); const seq = ++S.seq;
  S.busy = true; $("s-go").disabled = true; hide($("f-msg")); show($("s-msg"), "info", "بيدوّر…");
  try {
    const { w, msg } = await lookup(key);
    if (seq !== S.seq) return;
    show($("s-msg"), "info", msg); S.w = w; setType(w.need || (w.social.state === "مؤمن" ? "s6" : "s1")); $("f-no").value = w.social.no || ""; openForm();
  } catch (err) { if (seq === S.seq) show($("s-msg"), "err", fbErr(err)); }
  finally { S.busy = false; $("s-go").disabled = false; }
});

// ===== الاستمارة =====
const val = id => enDigits($(id).value).trim();
// الوظيفة التأمينية: نفس إملاء السيرفر (record_events.py — ins_job)
const jobVal = () => $("f-job").value.replace(/\u0640/g, "").replace(/[أإآ]/g, "ا").replace(/\s+/g, " ").trim();
const dirty = () => !!S.w && !!(S.img || val("f-date") || val("f-wage") || val("f-job") || val("f-inno") || val("f-indate"));
function reset(keepKey) {
  S.seq++; S.w = null; S.edit = null; S.img = ""; if (!keepKey) $("s-key").value = "";
  ["f-no", "f-date", "f-wage", "f-job", "f-inno", "f-indate", "f-note", "f-file"].forEach(i => { $(i).value = ""; $(i).classList.remove("bad"); });
  $("f-img").classList.add("hidden"); $("f-img").removeAttribute("src"); $("f-box").classList.add("hidden"); $("s-form").classList.remove("hidden");
  $("f-title").textContent = "استمارة جديدة"; $("f-file-t").textContent = "صورة الاستمارة أو PDF"; $("f-send").textContent = "إرسال لـ HR"; hide($("f-warn")); hide($("s-msg"));
}
function setType(t) {
  S.type = t;
  $("f-type").querySelectorAll("button").forEach(b => { const on = b.dataset.ty === t; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); b.disabled = !!S.edit; });
  $("f-date-l").textContent = t === "s1" ? "تاريخ الدخول" : "تاريخ الخروج"; ["f-wage-box", "f-job-box"].forEach(i => $(i).classList.toggle("hidden", t !== "s1")); warn();
}
$("f-type").addEventListener("click", e => { const t = e.target.closest("[data-ty]")?.dataset.ty; if (t && !S.edit) setType(t); });
function openForm() {
  const w = S.w, s = w.social || {};
  const so = s.state === "مؤمن" ? `مؤمن من ${dTxt(s.since) || "؟"}` : s.state === "خرج" ? `خرج ${dTxt(s.out)}` : s.state || "—";
  const kv = [["الموقع", w.site || "—"], ["الوظيفة الفعلية", [w.job, w.type].filter(Boolean).join(" — ") || "—"], ["الحالة", w.status + (w.status === "مشى" && w.left_date ? " من " + dTxt(w.left_date) : "")],
    ["التعيين", dTxt(w.hire_date) || "—"], ["الاجتماعي", so], ...(s.job ? [["الوظيفة التأمينية", s.job]] : []), ["المطلوب", { s1: "دخول (س1)", s6: "خروج (س6)" }[w.need] || "مفيش"]];
  $("f-worker").innerHTML = `<b>${esc(w.name)}</b> <span class="muted">${esc(w.code)}${w.portal_code ? " / " + esc(w.portal_code) : ""}</span><div class="muted" dir="ltr" style="text-align:right">${esc(w.nid)}</div><dl>${kv.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join("")}</dl>`;
  $("f-box").classList.remove("hidden"); warn();
}
const openSame = () => (S.w?.open || []).find(o => o.form === S.type && o.id !== S.edit?.id) || [...S.live.values()].find(f => f.code === S.w?.code && f.form === S.type && f.id !== S.edit?.id);
// تنبيهات سريعة قبل الإرسال. السيرفر بيراجع من جديد (ins_forms.py — warnings) وهو اللي بيظهر للـ HR
function warns() {
  const w = S.w, out = []; if (!w) return out;
  const s = w.social || {}, d = $("f-date").value, i = $("f-indate").value, no = val("f-no"), open = s.state === "مؤمن", today = iso(new Date());
  if (d > today || i > today) out.push("فيه تاريخ لسه ماجاش");
  if (d && i && i < d) out.push("تاريخ الوارد قبل تاريخ " + (S.type === "s1" ? "الدخول" : "الخروج"));
  if (s.no && no && no !== s.no) out.push("الرقم التأميني في السجل " + s.no);
  if (S.type === "s1") {
    if (open) out.push("تأمينه لسه مفتوح" + (s.since ? " من " + dTxt(s.since) : ""));
    if (NO_INS.includes(w.type)) out.push(`نوعه ${w.type} (مش مستحق اجتماعي)`);
    if (w.status !== "شغال") out.push("مسجل «مشى» في السجل");
    if (d && w.hire_date && d !== w.hire_date) out.push("تاريخ الدخول مختلف عن تاريخ التعيين " + dTxt(w.hire_date));
    if (d && i) { const x = new Date(i + "T00:00"), day = x.getDate(); x.setDate(1); x.setMonth(x.getMonth() - 3); x.setDate(Math.min(day, new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate())); if (d < iso(x)) out.push("تاريخ الدخول أقدم من 3 شهور من تاريخ الوارد"); }
  } else {
    if (!open) out.push("مالوش تأمين مفتوح في السجل"); else if (d && s.since && d < s.since) out.push("تاريخ الخروج قبل بداية التأمين " + dTxt(s.since));
    if (w.status === "شغال") { if (!NO_INS.includes(w.type)) out.push("لسه شغال في السجل"); } else if (d && w.left_date && d !== w.left_date) out.push("تاريخ الخروج مختلف عن آخر يوم شغل " + dTxt(w.left_date));
  }
  return out;
}
function warn() { const l = warns(); if (l.length) show($("f-warn"), "warn", l.map(x => "• " + x).join("\n")); else hide($("f-warn")); }
["f-no", "f-date", "f-indate", "f-wage", "f-job", "f-inno"].forEach(i => $(i).addEventListener("input", () => { $(i).classList.remove("bad"); warn(); }));

// الصورة: أقل من حد القواعد (820 ألف حرف) وبدقة تتقري
const isPdf = f => f.type === "application/pdf" || /\.pdf$/i.test(f.name || "");
async function compress(file) {
  let bmp;
  if (isPdf(file)) bmp = await pdfPages(file);
  else try { bmp = await createImageBitmap(file, { imageOrientation: "from-image" }); } catch (e) { throw new Error("الملف ده مش صورة ولا PDF — صوّر الاستمارة أو ارفع السكان."); }
  for (const side of [1800, 1440, 1150]) {
    // PDF بأكتر من صفحة: الحد على الصفحة الواحدة مش على الطول كله
    const k = Math.min(1, side / Math.max(bmp.width, bmp.height / (bmp.pages || 1))), c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0, c.width, c.height);
    for (const q of [.85, .75, .65, .55, .45]) { const d = c.toDataURL("image/jpeg", q).split(",")[1]; if (d.length < 800000) return d; }
  }
  throw new Error("الصورة كبيرة جداً — صوّرها تاني.");
}
// PDF (سكان): صفحاته بتترسم تحت بعض في صورة واحدة بـ pdf.js من البوابة — فالسيرفر والـ HR بيتعاملوا مع صورة زي أي استمارة.
// نفس النسختين والبصمة اللي في page-index.js (عرض الكارنيه)
const PDFJS = [["vendor/pdfjs-3.11.174/", "sha384-OemFRmhjDZwhIKuUld0HJozkF2YErsgDaCL41trxGQZt4/WgnopJQqQl2DvDZ07Z"], ["vendor/pdfjs-2.16.105-legacy/", "sha384-4yF691FhcjEHOIvMawLtG8eeSDQblQ75ikYitzluB+3JNiohBa6FWD27H1s/iBoP"]];
const PDF_MAX = 3;
let pdfLib = null;
const loadPdf = ([base, sri]) => new Promise((res, rej) => {
  const s = document.createElement("script"), bad = () => rej(new Error("مش قادر أفتح الـ PDF دلوقتي — جرّب تاني أو ارفعها صورة."));
  s.src = base + "pdf.min.js"; s.integrity = sri; s.crossOrigin = "anonymous"; s.onerror = bad;
  s.onload = () => { if (!window.pdfjsLib) return bad(); window.pdfjsLib.GlobalWorkerOptions.workerSrc = base + "pdf.worker.min.js"; res(window.pdfjsLib); };
  document.head.appendChild(s);
});
async function pdfPages(file) {
  if (!pdfLib) pdfLib = (typeof Object.hasOwn === "function" && typeof structuredClone === "function" ? loadPdf(PDFJS[0]).catch(() => loadPdf(PDFJS[1])) : loadPdf(PDFJS[1])).catch(e => { pdfLib = null; throw e; });
  const lib = await pdfLib; let pdf;
  // isEvalSupported: false = ملف ملغّم مايقدرش يشغّل كود (CVE-2024-4367)
  try { pdf = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise; }
  catch (e) { throw new Error(e?.name === "PasswordException" ? "الـ PDF عليه باسورد — ارفعه من غير باسورد." : "الـ PDF ده مابيفتحش — ارفعه تاني أو صوّر الاستمارة."); }
  try {
    if (pdf.numPages > PDF_MAX) throw new Error(`الـ PDF فيه ${pdf.numPages} صفحات — ارفع صفحات الاستمارة بس (لحد ${PDF_MAX}).`);
    const cs = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const pg = await pdf.getPage(n), v0 = pg.getViewport({ scale: 1 }), v = pg.getViewport({ scale: 1800 / Math.max(v0.width, v0.height) }), c = document.createElement("canvas");
      c.width = Math.floor(v.width); c.height = Math.floor(v.height); const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);
      await pg.render({ canvasContext: x, viewport: v }).promise; cs.push(c);
    }
    const all = document.createElement("canvas"); all.width = Math.max(...cs.map(c => c.width)); all.height = cs.reduce((a, c) => a + c.height, 0); all.pages = cs.length;
    const x = all.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, all.width, all.height); let y = 0; cs.forEach(c => { x.drawImage(c, 0, y); y += c.height; });
    return all;
  } finally { pdf.destroy?.(); }
}
const setImg = b64 => { $("f-img").src = "data:image/jpeg;base64," + b64; $("f-img").classList.remove("hidden"); $("f-file-t").textContent = "غيّر الملف"; };
$("f-file").addEventListener("change", async () => {
  const f = $("f-file").files[0], seq = S.seq; $("f-file").value = ""; if (!f) return;
  if (isPdf(f)) show($("f-msg"), "info", "بيجهّز الـ PDF…");
  try { const d = await compress(f); if (seq !== S.seq) return; S.img = d; setImg(d); hide($("f-msg")); } catch (e) { show($("f-msg"), "err", e.message); }
});
$("f-clear").addEventListener("click", async () => { if ((dirty() || S.edit) && !await ask("تسيب الاستمارة من غير إرسال؟", { ok: "أيوه، سيبها" })) return; reset(); hide($("f-msg")); });

$("f-send").addEventListener("click", async () => {
  if (S.busy || !S.w) return;
  const w = S.w, s1 = S.type === "s1", no = val("f-no").replace(/\s/g, ""), inno = val("f-inno").replace(/\s/g, ""), wage = Number(val("f-wage").replace(/[,٬]/g, "").replace("٫", ".")), job = jobVal(), bad = [];
  const need = (id, ok, t) => { $(id).classList.toggle("bad", !ok); if (!ok) bad.push(t); };
  need("f-no", /^\d{5,12}$/.test(no), "الرقم التأميني (أرقام بس)"); need("f-date", !!$("f-date").value, s1 ? "تاريخ الدخول" : "تاريخ الخروج");
  if (s1) { need("f-wage", wage > 0 && wage < 1e6, "الأجر التأميني"); need("f-job", job.length >= 2, "الوظيفة التأمينية"); }
  need("f-inno", /^[0-9A-Za-z/-]{1,20}$/.test(inno), "رقم الوارد (أرقام)"); need("f-indate", !!$("f-indate").value, "تاريخ الوارد");
  if (!S.img && !S.edit?.hasImg) bad.push("صورة الاستمارة");
  if (bad.length) return show($("f-msg"), "err", "ناقص أو غلط: " + bad.join("، ") + ".");
  if (openSame()) return show($("f-msg"), "err", `فيه ${TY[S.type]} مفتوحة للعامل ده — كمّلها أو الغيها من «استماراتي».`);
  const l = warns(); if (l.length && !await ask("راجع التنبيهات قبل الإرسال:\n" + l.map(x => "• " + x).join("\n") + "\n\nتبعت الاستمارة؟", { ok: "ابعت", cancel: "ارجع أراجع" })) return;
  if (S.busy || S.w !== w) return;
  S.busy = true; $("f-send").disabled = true; show($("f-msg"), "info", "بيتبعت…");
  try {
    const b = writeBatch(db), u = S.user, now = serverTimestamp(), ref = S.edit ? doc(db, "ins_forms", S.edit.id) : doc(collection(db, "ins_forms"));
    const d = { date: $("f-date").value, no, ...(s1 ? { wage, ins_job: job } : {}), in_no: inno, in_date: $("f-indate").value, note: $("f-note").value.trim().slice(0, 300), status: "pending", checked: false, by: u.uid, by_email: u.email, sent_at: now };
    if (S.edit) b.update(ref, d); else b.set(ref, { form: S.type, code: w.code, nid: w.nid, name: w.name, site: w.site, branch: w.branch, created_at: now, ...d });
    if (S.img) b.set(doc(db, "ins_form_images", ref.id), { image: S.img, at: now });
    await b.commit();
    const t = `${TY[S.type]} ${w.name} اتبعتت للـ HR.`; reset(); show($("f-msg"), "ok", t); tab("open");
  } catch (e) { show($("f-msg"), "err", "ماتبعتتش: " + fbErr(e)); }
  finally { S.busy = false; $("f-send").disabled = false; }
});

// ===== تعديل المرتدة =====
async function fix(id) {
  const f = S.live.get(id); if (!f || f.status !== "returned" || S.busy) return;
  if (dirty() && !await ask("فيه استمارة مكتوبة ولسه ماتبعتتش. تسيبها؟", { ok: "أيوه، سيبها" })) return;
  reset(); const seq = S.seq; S.edit = { id, hasImg: false };
  S.w = { code: f.code, name: f.name, nid: f.nid, site: f.site, branch: f.branch, status: "", social: {}, open: [] };
  $("s-form").classList.add("hidden"); $("f-title").textContent = `تعديل ${TY[f.form]}`; $("f-send").textContent = "إرسال تاني لـ HR"; setType(f.form);
  $("f-no").value = f.no; $("f-date").value = f.date; $("f-wage").value = f.wage ?? ""; $("f-job").value = f.ins_job || ""; $("f-inno").value = f.in_no; $("f-indate").value = f.in_date; $("f-note").value = f.note || "";
  $("f-worker").innerHTML = `<b>${esc(f.name)}</b> <span class="muted">${esc(f.code)}</span>`; $("f-box").classList.remove("hidden"); hide($("f-warn"));
  show($("f-msg"), "err", "سبب الرد: " + (f.decision_note || "—")); $("form-card").scrollIntoView({ block: "start" });
  getDoc(doc(db, "ins_form_images", id)).then(d => { const im = d.data()?.image; if (seq !== S.seq || !im) return; S.edit.hasImg = true; if (!S.img) setImg(im); }, e => { if (seq === S.seq) show($("s-msg"), "err", "مش قادر أفتح الصورة القديمة: " + fbErr(e)); });
  // بيانات السجل للتنبيهات: لو السيرفر مردّش التصليح بيكمّل من غيرها
  lookup(f.code).then(({ w }) => { if (seq === S.seq) { S.w = { ...w, name: f.name, nid: f.nid, site: f.site, branch: f.branch }; openForm(); } }, () => {});
}

// ===== استماراتي =====
const state = f => f.status === "pending" ? (f.checked ? ["amber", "في انتظار اعتماد HR"] : ["gray", "السيرفر بيراجعها…"]) : { returned: ["red", "مرتدة"], approved: ["gray", "بتتسجل…"], error: ["amber", "عند الـ HR"], done: ["green", "تم الاعتماد"], rejected: ["red", "مرفوضة"], cancelled: ["gray", "ملغية"], closed: ["red", "اتقفلت"] }[f.status] || ["gray", f.status];
function row(f) {
  const [c, t] = state(f), why = ["returned", "rejected", "closed"].includes(f.status) && f.decision_note;
  return `<div class="fr" data-id="${esc(f.id)}"><div class="n"><b>${esc(f.name)}</b> <span class="muted">${esc(f.code)}</span>
    <div class="muted">${TY[f.form] || ""} ${esc(dTxt(f.date))} — ${esc(f.site || "")} — وارد ${esc(f.in_no)}</div>${why ? `<div class="why">${esc(f.decision_note)}</div>` : ""}${f.status === "pending" && f.warn?.length ? `<div class="wr">${f.warn.map(esc).join("، ")}</div>` : ""}</div>
    <span class="chip ${c}">${esc(t)}</span>${f.status === "returned" && !S.view ? `<button type="button" class="btn small" data-fix>عدّل</button>` : ""}${["pending", "returned"].includes(f.status) && !S.view ? `<button type="button" class="btn sec small" data-cancel>إلغاء</button>` : ""}</div>`;
}
const at = f => f.sent_at?.seconds ?? Infinity;
function tab(k, quiet) {
  S.tab = k; if (!quiet) hide($("l-msg"));
  $("l-tabs").querySelectorAll("button").forEach(b => { const on = b.dataset.tab === k; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); });
  const live = [...S.live.values()].sort((a, b) => at(b) - at(a)), ret = live.filter(f => f.status === "returned"), op = live.filter(f => f.status !== "returned");
  $("n-returned").textContent = ret.length ? `(${ret.length})` : ""; $("n-open").textContent = op.length ? `\u200f(${op.length})` : "";
  if (k === "end" && !S.end) return loadEnd();
  const l = k === "returned" ? ret : k === "open" ? op : S.end;
  $("l-list").innerHTML = l.map(row).join("") || `<p class="muted" style="padding:10px 0;">${k === "returned" ? "مفيش استمارات مرتدة." : k === "open" ? "مفيش استمارات عند الـ HR." : "مفيش استمارات خلصت في آخر 60 يوم."}</p>`;
}
async function loadEnd() {
  $("l-list").innerHTML = `<p class="muted" style="padding:10px 0;">بيتحمل…</p>`;
  try {
    const sn = await getDocs(query(collection(db, "ins_forms"), where("sent_at", ">=", Timestamp.fromMillis(Date.now() - 60 * 864e5)), orderBy("sent_at", "desc"), limit(300)));
    S.end = sn.docs.map(d => ({ id: d.id, ...d.data() })).filter(f => !OPEN.includes(f.status)); if (S.tab === "end") tab("end", true);
  } catch (e) { $("l-list").innerHTML = ""; show($("l-msg"), "err", "مش قادر أقرا اللي خلص: " + fbErr(e)); }
}
$("l-tabs").addEventListener("click", e => { const k = e.target.closest("[data-tab]")?.dataset.tab; if (k) { if (k === "end") S.end = null; tab(k); } });
$("l-list").addEventListener("click", async e => {
  const id = e.target.closest("[data-id]")?.dataset.id, f = S.live.get(id); if (!f || S.view) return;
  if (e.target.closest("[data-fix]")) return fix(id);
  if (!e.target.closest("[data-cancel]") || !await ask(`تلغي ${TY[f.form]} ${f.name}؟`, { ok: "إلغاء الاستمارة", cancel: "رجوع", danger: true })) return;
  try { await updateDoc(doc(db, "ins_forms", id), { status: "cancelled" }); if (S.edit?.id === id) { reset(); hide($("f-msg")); } show($("l-msg"), "ok", "الاستمارة اتلغت."); }
  catch (err) { show($("l-msg"), "err", "ماتلغتش: " + (err.code === "permission-denied" ? "الـ HR أخد قرار فيها خلاص." : fbErr(err))); }
});
