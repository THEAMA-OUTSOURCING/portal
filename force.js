// force.js — طلبات القوة في مكان واحد (الخطوة 6، 6-12): بناء طلب الإضافة والخروج والتغيير وحركة التأمين،
// وفحص «فيه طلب مفتوح لنفس العامل؟»، والإلغاء. كل الصفحات (الحضور، الاحتياج، رفع الإكسيل، السجل) بتنادي من هنا.
// القواعد (firestore.rules — match /worker_events) هي الحارس، والسيرفر (record_events.py) بيقرا نفس شكل الطلب — ماتغيرش.
//
// من غير Firebase: الدوال اللي بتقرا أو بتكتب بتاخد F = { db, collection, query, where, getDocs, getDoc, doc, updateDoc, serverTimestamp }
// من الصفحة (نفس اللي shared.js بيصدّره)، فالملف كله يتجرب في node على المحاكى.
// a = اللي باعت الطلب: { uid, email, ts } — ts = serverTimestamp() (القواعد بتطلب created_at == وقت الطلب).

// حالات الطلب «المفتوح»: خروج / تغيير (مستني، فيه خطأ، اتعتمد ولسه بيتنفذ) — وإضافة (ومعاهم «اترد للمشرف»)
export const EV_OPEN = ["pending", "error", "approved"];
export const HIRE_OPEN = ["pending", "error", "approved", "returned"];
export const actorOf = (u, email, ts) => ({ uid: u.uid, email, ts });

const noteOf = n => n ? { note: String(n).slice(0, 300) } : {};
const head = (kind, branch, site, name) => ({ kind, status: "pending", source: "page", branch, site: site ?? branch, name: name || "" });
const stamp = a => ({ by: a.uid, by_email: a.email, created_at: a.ts });
// خانة اختيارية: بتتكتب بس لو ليها قيمة (زي ما كانت كل صفحة بتعمل)
const opt = (k, v) => v === undefined || v === null || v === "" ? {} : { [k]: v };

// ===== بناء الطلب =====
// خروج: لعامل ليه كود في السجل (T…). roster_code = الكود اللي على الكشف (الشيل من الكشف بيتربط بيه)
export function leaveEvent(a, { branch, site, code, roster_code, name, nid, job, type, left_date, reason, note }) {
  return { ...head("leave", branch, site, name), code, roster_code: String(roster_code ?? code), nid: String(nid || ""), job: job || "", type: type || "",
    left_date, reason: reason || "أخرى", ...noteOf(note), ...stamp(a) };
}
// تغيير (نوع / وظيفة / موقع): to = اللي هيتغير بس. nid / job / type (الحالي) اختياريين — صفحة الحضور بتبعتهم، والاحتياج لأ
export function changeEvent(a, { branch, site, code, roster_code, name, nid, job, type, to, effective, note }) {
  return { ...head("change", branch, site, name), code, ...opt("roster_code", roster_code), ...(nid !== undefined ? { nid: String(nid || "") } : {}),
    ...(job !== undefined ? { job: job || "" } : {}), ...(type !== undefined ? { type } : {}), to: { ...to }, effective, ...noteOf(note), ...stamp(a) };
}
// إضافة عامل جديد (من الصفحة): check_id / card_img من قراية البطاقة (المشرف)، والمكتب من غيرهم.
// portal_code = كود الشرقية (خانة الإضافة في الاحتياج — عمال-الشرقية-الجداد 10-12)
export function hireEvent(a, { branch, site, name, nid, phone, job, type, first_day, check_id, card_img, portal_code }) {
  return { ...head("hire", branch, site, name), nid, phone, job, type, first_day, ...opt("check_id", check_id), ...opt("card_img", card_img),
    ...opt("portal_code", portal_code), ...stamp(a) };
}
// إضافة عامل جديد من رفع إكسيل الحضور (الإمداد / شيبسي / الشرقية): من غير تليفون، والنوع أساسي.
// الشرقية: site = المكان (توينز 4، الجمارك…) والفرع «الشرقية للدخان»، وportal_code = كود الشرقية، والرقم القومي فاضي لو مش معروف
export function hireExcelEvent(a, { branch, site, file, company, name, nid, job, first_day, portal_code }) {
  return { kind: "hire", status: "pending", source: "excel", file, company, branch, site: site || branch, name, nid: nid || "", phone: "", job,
    type: "اساسي", first_day, ...opt("portal_code", portal_code), ...stamp(a) };
}

// ===== الشرقية: طلبات الإضافة بكود الشرقية (عمال-الشرقية-الجداد 10-12) =====
export const SHARQIA_BRANCH = "الشرقية للدخان";
export const sharqiaPcOk = v => /^4\d{4}$/.test(String(v ?? "").trim());
const dayOf = t => t?.toDate ? t.toDate() : t?.seconds ? new Date(t.seconds * 1000) : null;
const ymdOf = d => d ? d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0") : "";
// كل طلبات الإضافة بتاعة الشرقية: { كود الشرقية: [طلبات] } (طلب واحد بيرجع لكل كود فيه أكتر من طلب)
export async function sharqiaHires(F) {
  const sn = await F.getDocs(F.query(F.collection(F.db, "worker_events"), F.where("branch", "==", SHARQIA_BRANCH), F.where("kind", "==", "hire")));
  const out = {};
  sn.docs.forEach(d => { const e = { id: d.id, ...d.data() }; const pc = String(e.portal_code || "").trim(); if (pc) (out[pc] = out[pc] || []).push(e); });
  return out;
}
// العامل ده يتبعتله طلب من الحضور؟ list = طلباته (sharqiaHires)، days = أيام حضوره (YYYY-MM-DD).
// بيرجّع { send, open } — open = الطلب اللي مستني (لو فيه). مفيش طلب ← يتبعت. طلب مفتوح أو اتكوّد ← لأ.
// آخر طلب اترفض / اتقفل / اتلغى ← يتبعت بس لو فيه حضور بعد يوم القرار (س8).
export function sharqiaHireDecision(list, days) {
  const evs = list || [];
  const open = evs.find(e => HIRE_OPEN.includes(e.status) || e.status === "done");
  if (open) return { send: false, open };
  if (!evs.length) return { send: true, open: null };
  const last = evs.map(e => ymdOf(dayOf(e.decided_at) || dayOf(e.applied_at) || dayOf(e.cancelled_at) || dayOf(e.created_at))).sort().pop() || "";
  return { send: (days || []).some(d => d > last), open: null, after: last };
}
// ===== رجوع عامل «مشى» ظهر في إكسيل الحضور (النشرة 2 — 31-12) =====
// كل طلبات الإضافة لنفس الرقم القومي (وللشرقية: بكود الشرقية كمان) بأي حالة
export async function returnHires(F, nid, portal_code = "") {
  const c = F.collection(F.db, "worker_events"), out = new Map();
  const qs = [nid && F.query(c, F.where("nid", "==", nid), F.where("kind", "==", "hire")),
    portal_code && F.query(c, F.where("branch", "==", SHARQIA_BRANCH), F.where("portal_code", "==", portal_code), F.where("kind", "==", "hire"))].filter(Boolean);
  for (const q of qs) (await F.getDocs(q)).docs.forEach(d => out.set(d.id, { id: d.id, ...d.data() }));
  return [...out.values()];
}
// يتبعت طلب رجوع؟ days = أيام حضوره بعد الخروج، left = آخر يوم شغل. طلب مفتوح ← لأ. طلب اترفض بعد خروجه ← بس لو حضر بعد يوم الرفض.
// الطلبات اللي خلصت (done) قبل خروجه مالهاش دعوة: دي تعيينه القديم (عكس sharqiaHireDecision)
export function returnDecision(list, days, left = "") {
  const open = (list || []).find(e => HIRE_OPEN.includes(e.status));
  if (open) return { send: false, open };
  const no = (list || []).filter(e => ["rejected", "closed", "cancelled"].includes(e.status))
    .map(e => ymdOf(dayOf(e.decided_at) || dayOf(e.cancelled_at) || dayOf(e.applied_at) || dayOf(e.created_at))).filter(d => d && d > left).sort().pop() || "";
  return { send: !no || (days || []).some(d => d > no), open: null, after: no };
}
// ===== الفيش قبل الكود (قرار محمود 31-12) =====
// nw = مستند new_workers بتاع الرقم القومي (null = مش موجود). بيرجّع:
// "" = مالوش متابعة (إكسيل / شرقية / سويفل، أو العامل ده تبع طلب تاني) — تنبيه بس، ok = اترفع، exception = استثناء الأدمن، missing = مايتعتمدش.
// نفس ربط السيرفر (record_events.py — _nw_link وfiche_problem): رقم الطلب، ولو قديم من غيره: نفس الموقع
export function ficheOf(e, nw) {
  if (!e || e.kind !== "hire" || !nw) return "";
  if (nw.event_id ? nw.event_id !== e.id : ![e.site, e.branch].filter(Boolean).includes(nw.site)) return "";
  return nw.fiche ? "ok" : nw.fiche_exception ? "exception" : "missing";
}
// حركة تأمين من شيت الـ HR (صفحة السجل): بتدخل معتمدة على طول
export function insuranceEvent(a, { branch, site, code, name, nid, ins, move, date, num, wage, job, note }) {
  return { kind: "insurance", status: "approved", source: "page", branch, site: site || "", code, name: name || "", nid, ins, move, date,
    ...(num ? (ins === "social" ? { no: num } : { crt: num }) : {}), ...(wage ? { wage } : {}), ...(job && ins === "social" && move === "in" ? { ins_job: job } : {}), ...(note ? { note } : {}),
    ...stamp(a), decided_by: a.uid, decided_email: a.email, decided_at: a.ts };
}
// وصف الطلب في الرسايل: «خروج» أو «النوع ← يومية، الموقع ← دمنهور»
export const evDesc = e => e.kind === "leave" ? "خروج" : Object.entries(e.to || {}).map(([k, v]) => ({ type: "النوع", job: "الوظيفة", site: "الموقع" }[k] || k) + " ← " + v).join("، ");

// ===== الطلب المفتوح لنفس العامل =====
const isOpenLC = e => ["leave", "change"].includes(e.kind) && EV_OPEN.includes(e.status);
// طلبات الخروج والتغيير المفتوحة لعامل (بكود السجل) في موقع — عشان مايتبعتش طلبين متعارضين
export async function openEvents(F, branch, code) {
  if (!code) return [];
  const sn = await F.getDocs(F.query(F.collection(F.db, "worker_events"), F.where("branch", "==", branch), F.where("code", "==", code)));
  return sn.docs.map(d => ({ id: d.id, ...d.data() })).filter(isOpenLC);
}
// كل طلبات الخروج والتغيير المفتوحة مرة واحدة: { كود السجل: [طلبات] }. sites = مواقع الحساب (null = كل المواقع)
export async function openEventsAll(F, sites = null) {
  const c = F.collection(F.db, "worker_events"), out = {};
  const qs = EV_OPEN.map(st => sites ? F.query(c, F.where("status", "==", st), F.where("branch", "in", sites)) : F.query(c, F.where("status", "==", st)));
  (await Promise.all(qs.map(q => F.getDocs(q)))).forEach(sn => sn.forEach(d => {
    const e = d.data(); if (e.code && ["leave", "change"].includes(e.kind)) (out[e.code] = out[e.code] || []).push(e);
  }));
  return out;
}
// طلب إضافة مفتوح لنفس الرقم القومي في أي موقع (محمود 6-12) — sites = مواقع الحساب لو متحدد بفروع (القواعد مابتسمحش يدوّر في غيرها)
export async function openHire(F, nid, sites = null) {
  const c = F.collection(F.db, "worker_events"), parts = sites ? [] : [null];
  if (sites) for (let i = 0; i < sites.length; i += 30) parts.push(sites.slice(i, i + 30));
  for (const p of parts) {
    const q = p ? F.query(c, F.where("nid", "==", nid), F.where("kind", "==", "hire"), F.where("branch", "in", p))
      : F.query(c, F.where("nid", "==", nid), F.where("kind", "==", "hire"));
    const hit = (await F.getDocs(q)).docs.map(d => ({ id: d.id, ...d.data() })).find(e => HIRE_OPEN.includes(e.status));
    if (hit) return hit;
  }
  return null;
}
// طلب إضافة مستني (أو فيه خطأ) لعامل جديد في موقعه — للرفض من صفحة الاحتياج
export async function pendingHireAt(F, branch, nid) {
  const sn = await F.getDocs(F.query(F.collection(F.db, "worker_events"), F.where("branch", "==", branch), F.where("nid", "==", nid)));
  return sn.docs.find(d => d.data().kind === "hire" && ["pending", "error"].includes(d.data().status)) || null;
}

// ===== الإلغاء (اللي بعت الطلب بس، وهو لسه مستني) =====
const mine = (e, uid) => e && e.status === "pending" && e.source === "page" && e.by === uid;
// كل طلبات النوع ده المستنية اللي بعتها الحساب ده في الموقع (field = "nid" للإضافة، "code" للخروج) — بيرجّع عدد اللي اتلغى
export async function cancelMine(F, uid, branch, kind, field, value) {
  const sn = await F.getDocs(F.query(F.collection(F.db, "worker_events"), F.where("branch", "==", branch), F.where(field, "==", value)));
  let n = 0;
  for (const d of sn.docs) {
    const e = d.data();
    if (e.kind !== kind || !mine(e, uid)) continue;
    try { await F.updateDoc(d.ref, { status: "cancelled", cancelled_at: F.serverTimestamp() }); n++; } catch (er) {}
  }
  return n;
}
// طلب واحد بعينه — بيرجّع 1 أو 0
export async function cancelEvent(F, uid, id) {
  try {
    const d = await F.getDoc(F.doc(F.db, "worker_events", id)), e = d.exists() ? d.data() : null;
    if (!mine(e, uid)) return 0;
    await F.updateDoc(d.ref, { status: "cancelled", cancelled_at: F.serverTimestamp() });
    return 1;
  } catch (er) { return 0; }
}
