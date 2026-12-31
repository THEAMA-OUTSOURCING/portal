// ins-review.js — تاب «التأمينات» في «اعتماد الحالات»: مراجعة استمارات س1 / س6   [محمود 30-12-2026]
// موظف التأمينات بيبعت (page-insurance.js) ← السيرفر بيراجع ويكتب التنبيهات (ins_forms.py) ← HR الفرع يطابق على الصورة هنا:
//   اعتماد (السيرفر بيسجّل في السجل) / رد لموظف التأمينات بسبب / رفض بسبب. الـ HR مابيعدّلش بيانات الاستمارة.
// الاعتماد مابيتمش غير بعد ما صورة النسخة دي نفسها تظهر. المشاهد من غير زراير، والـ HR بفروع فروعه بس.
import { db, auth, actorEmail, esc, dTxt, ask, askText, collection, doc, query, where, onSnapshot, getDoc, getDocs, runTransaction, writeBatch, serverTimestamp } from './shared.js?v=20261126a';
import { loadXlsx } from './xlsx-lazy.js?v=20261201a';

const $ = id => document.getElementById(id);
const TY = { s1: "س1 دخول", s6: "س6 خروج" }, LIVE = ["pending", "error", "approved", "returned"];
const ST = { pending: ["s-pending", "في انتظار اعتماد HR"], error: ["s-error", "فيها خطأ"], approved: ["g", "بتتسجل…"], returned: ["s-returned", "مرتدة لموظف التأمينات"], done: ["s-done", "تم الاعتماد"], rejected: ["s-rejected", "مرفوضة"], cancelled: ["g", "ملغية"], closed: ["g", "اتقفلت"] };
const BR = { "كابتن سائق سويفل": "سويفل" };
const S = { scoped: null, view: false, live: Object.fromEntries(LIVE.map(s => [s, new Map()])), end: [], endOf: "", open: new Set(), img: new Map(), seen: new Map(), busy: "" };
const msg = (t, x) => { const el = $("ir-msg"); el.className = t ? "msg show " + t : "msg"; el.textContent = x || ""; if (t && t !== "info") S.toast?.(el, t, x); };
const err = e => e?.code === "permission-denied" ? "مش مسموح — يمكن الاستمارة اتغيرت. حدّث الصفحة وجرّب تاني." : e?.message || String(e);
const day = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
const ver = f => f.id + "@" + (f.sent_at?.seconds || 0) + "." + (f.sent_at?.nanoseconds || 0);   // النسخة: لو اتعدلت واتبعتت تاني، الصورة تتشاف من جديد
const at = f => (f.sent_at?.seconds || 0) + (f.sent_at?.nanoseconds || 0) / 1e9;
const q = (...w) => query(collection(db, "ins_forms"), ...w, ...(S.scoped ? [where("branch", "in", S.scoped)] : []));

export function insStart({ scoped, view, toast }) {
  S.scoped = scoped; S.view = view; S.toast = toast;
  const d = new Date(); $("ir-ym").value = day(d).slice(0, 7);
  $("ix-to").value = day(d); $("ix-from").value = day(new Date(d.getFullYear(), d.getMonth() - 2, 1)); $("ix-go").onclick = exportXl;
  LIVE.forEach(st => onSnapshot(q(where("status", "==", st)), sn => { S.live[st] = new Map(sn.docs.map(x => [x.id, { id: x.id, ...x.data() }])); render(); }, e => msg("err", "مش قادر أقرا استمارات التأمينات: " + err(e))));
  $("ir-st").onchange = $("ir-ym").onchange = () => { S.open.clear(); msg(); render(); loadEnd(); }; $("ir-ty").onchange = $("ir-q").oninput = render; $("ir-list").onclick = click;
}
async function loadEnd() {
  const st = $("ir-st").value, ym = $("ir-ym").value; if (st !== "end") return;
  if (!ym) return msg("err", "اختار الشهر.");
  S.end = []; S.endOf = ym; msg("info", "بيتحمل…");
  try { const sn = await getDocs(q(where("ym", "==", ym))); if (S.endOf !== ym) return; S.end = sn.docs.map(x => ({ id: x.id, ...x.data() })).filter(f => !LIVE.includes(f.status)); msg(); }
  catch (e) { msg("err", "مش قادر أقرا اللي خلص: " + err(e)); }
  render();
}
const ready = f => f.checked === true && ["pending", "error"].includes(f.status);
const find = id => LIVE.map(s => S.live[s].get(id)).find(Boolean) || S.end.find(f => f.id === id);

function render() {
  const L = S.live, st = $("ir-st").value, end = st === "end", all = { open: [...L.error.values(), ...L.pending.values(), ...L.approved.values()], returned: [...L.returned.values()], end: S.end }[st];
  $("tn-ins").textContent = [...L.error.values(), ...L.pending.values()].filter(ready).length || "";
  $("ir-ym-box").classList.toggle("hidden", !end);
  const ty = $("ir-ty").value, s = $("ir-q").value.trim();
  const rows = all.filter(f => (!ty || f.form === ty) && (!s || [f.name, f.code, f.nid, f.site, f.branch, f.no].some(v => String(v || "").includes(s))))
    .sort((a, b) => (at(a) - at(b)) * (end ? -1 : 1));   // في انتظار الاعتماد: الأقدم الأول
  const keep = new Map([...$("ir-list").querySelectorAll(".ir-ph[data-v]")].map(o => [o.dataset.v, { big: o.classList.contains("big"), t: o.scrollTop, l: o.scrollLeft }]));   // التكبير ومكان التمرير
  $("ir-list").innerHTML = rows.map(card).join("") || `<div class="card muted">${end ? "مفيش استمارات خلصت في الشهر ده." : st === "returned" ? "مفيش استمارات مرتدة." : "مفيش استمارات في انتظار اعتماد HR."}</div>`;
  rows.filter(f => S.open.has(f.id)).forEach(f => photo(f, keep));
}
// كارت مقفول: سطر واحد فيه الاسم والتاريخ والزراير، والصورة والبيانات بيتفتحوا من «الصورة» — نفس شكل المرضي والإجازات والاستقالات (page-hr.js — lineHtml)
function card(f) {
  const kv = [["الاسم", f.name], ["الرقم القومي", f.nid], ["الرقم التأميني", f.no], [f.form === "s1" ? "تاريخ الدخول" : "تاريخ الخروج", dTxt(f.date)], ...(f.form === "s1" ? [["الأجر التأميني", f.wage], ["الوظيفة التأمينية", f.ins_job || "مش مكتوبة"], ...(f.job ? [["الوظيفة الفعلية", f.job]] : [])] : []), ["رقم الوارد", f.in_no], ["تاريخ الوارد", dTxt(f.in_date)],
    ["الموقع", BR[f.site] || f.site || f.branch], ...(f.note ? [["ملاحظة", f.note]] : []), ["بعتها", [f.by_email, dTxt(f.sent_at, { time: true })].filter(Boolean).join(" ")], ...(f.decided_email && f.status !== "pending" ? [["القرار", f.decided_email + " " + dTxt(f.decided_at, { time: true })]] : [])];
  const open = S.open.has(f.id), dis = S.busy === f.id ? " disabled" : "", [c, t] = f.status === "pending" && !f.checked ? ["g", "السيرفر بيراجعها…"] : ST[f.status] || ["g", f.status];
  return `<div class="ev lv" data-id="${esc(f.id)}"><div class="ln">
      <div><div class="nm">${esc(f.name)}</div><div class="muted">${esc([f.code, BR[f.site] || f.site || f.branch].filter(Boolean).join(" — "))}</div></div>
      <div class="dt"><b>${esc(dTxt(f.date))}</b> <span class="muted">وارد ${esc(f.in_no)}</span><div class="pills"><span class="pill ${f.form === "s1" ? "t-hire" : "t-resign"}">${esc(TY[f.form] || f.form)}</span><span class="pill ${c}">${esc(t)}</span></div></div>
      <button type="button" class="btn sec small tg" data-tog aria-expanded="${open}">الصورة</button>
      ${S.view || !ready(f) ? "" : `<div class="ft"><button type="button" class="btn ok small" data-do="approved"${dis}>اعتماد</button><button type="button" class="btn sec small" data-do="returned"${dis}>رد لموظف التأمينات</button><button type="button" class="btn danger small" data-do="rejected"${dis}>رفض</button></div>`}
    </div>
    ${f.status === "error" ? `<div class="warn">السيرفر ماسجلهاش: ${esc(f.error || "")}</div>` : ""}${f.decision_note && f.status !== "error" ? `<div class="warn">${f.status === "pending" ? "كانت مرتدة: " : ""}${esc(f.decision_note)}</div>` : ""}${(ready(f) && f.warn || []).map(w => `<div class="warn">${esc(w)}</div>`).join("")}
    ${open ? `<div class="more"><div class="ir"><div class="ir-ph"><span class="muted">الصورة بتتحمّل…</span></div><dl>${kv.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl></div></div>` : ""}</div>`;
}
async function photo(f, keep) {
  const v = ver(f), box = () => [...$("ir-list").querySelectorAll(".lv")].find(x => x.dataset.id === f.id)?.querySelector(".ir-ph");
  if (!S.img.has(v)) {
    S.img.set(v, null);
    try { const d = await getDoc(doc(db, "ins_form_images", f.id)); S.img.set(v, d.data()?.image || ""); }
    catch (e) { S.img.delete(v); const b = box(); if (b) b.textContent = "مش قادر أفتح الصورة: " + err(e); return; }
  }
  const im = S.img.get(v), b = box(), cur = find(f.id); if (im === null || !b || !cur || ver(cur) !== v || b.dataset.v === v) return;
  if (!im) { b.textContent = "الصورة مش على البوابة — نسختها على سيرفر الشركة."; return; }
  const el = new Image(); el.alt = "صورة الاستمارة"; el.title = "دوس للتكبير";
  el.onload = () => { if (b.isConnected && !S.seen.has(v)) S.seen.set(v, Date.now()); };
  el.onerror = () => { b.textContent = "الصورة مابتفتحش — رد الاستمارة لموظف التأمينات."; };
  el.src = "data:image/jpeg;base64," + im; b.dataset.v = v; b.replaceChildren(el);
  const k = keep?.get(v); if (k) { b.classList.toggle("big", k.big); el.decode?.().then(() => { b.scrollTop = k.t; b.scrollLeft = k.l; }, () => {}); }
}

async function click(e) {
  const o = e.target.closest("[data-tog]"); if (o) { const id = o.closest("[data-id]").dataset.id; S.open.has(id) ? S.open.delete(id) : S.open.add(id); return render(); }
  if (e.target.matches(".ir-ph img")) return e.target.parentElement.classList.toggle("big");
  const b = e.target.closest("[data-do]"); if (!b || S.busy) return;
  const f = find(b.closest("[data-id]").dataset.id), act = b.dataset.do; if (!f || !ready(f)) return;
  const v = ver(f), who = `${TY[f.form]} — ${f.name}`; let note = "";
  if (act === "approved") {
    // زي المرضي: لازم صورة النسخة دي تظهر الأول. نص ثانية عشان الدوسة المكررة ماتعتمدش قبل ما حد يبص
    if (!(S.seen.has(v) && Date.now() - S.seen.get(v) > 500)) {
      const first = !S.open.has(f.id); S.open.add(f.id); if (first) render();
      return msg("err", first ? `راجع صورة ${f.name} اللي اتفتحت، ودوس اعتماد تاني.` : `صورة ${f.name} لسه بتحمّل — استنى تظهر ودوس تاني.`);
    }
    if (f.warn?.length && !await ask(`${who}\nفيها تنبيهات:\n${f.warn.map(w => "• " + w).join("\n")}\n\nتعتمدها كده؟`, { ok: "اعتماد", cancel: "رجوع" })) return;
  } else {
    note = await askText(act === "returned" ? `${who}\nإيه الغلط اللي موظف التأمينات يعدّله؟` : `${who}\nسبب الرفض (الرفض نهائي):`, { ok: act === "returned" ? "رد" : "رفض", required: true, danger: act === "rejected" });
    if (note === null) return; note = note.trim().slice(0, 300); if (note.length < 3) return msg("err", "اكتب السبب.");
  }
  S.busy = f.id; msg(); render();
  try {
    const u = auth.currentUser, ref = doc(db, "ins_forms", f.id);
    await runTransaction(db, async tx => {   // نفس النسخة اللي قدامه بالظبط
      const d = await tx.get(ref), c = { id: f.id, ...d.data() };
      if (!d.exists() || !ready(c) || ver(c) !== v) throw new Error("الاستمارة اتغيرت أو حد تاني أخد قرار فيها — راجعها من جديد.");
      tx.update(ref, { status: act, decided_by: u.uid, decided_email: actorEmail(u), decided_at: serverTimestamp(), decision_note: note });
    });
    msg("ok", `${who}: ${{ approved: "تم الاعتماد، والسيرفر بيسجّلها في السجل.", returned: "اتردت لموظف التأمينات.", rejected: "اترفضت." }[act]}`);
  } catch (x) { msg("err", "ماتحفظش: " + err(x)); }
  S.busy = ""; render();
}

// ===== تصدير الإكسيل (محمود 30-12: زي «أكواد جديدة») =====
// تم اعتماده بس، بشهر الاعتماد (ym_done — السيرفر بيكتبه) ثم اليوم. ملف واحد: صفحة س1 وصفحة س6
const serial = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ""); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / 864e5 + 25569 : null; };
const COLS = f => [["الكود", 10, "code"], ["الرقم القومى", 17, "nid", "t"], ["الاسم", 32, "name"], ["الموقع", 20, "site"], ["الرقم التأميني", 15, "no", "t"], [f === "s1" ? "تاريخ الدخول" : "تاريخ الخروج", 13, "date", "d"], ...(f === "s1" ? [["الأجر التأميني", 13, "wage"], ["الوظيفة التأمينية", 20, "ins_job"]] : []),
  ["رقم الوارد", 12, "in_no", "t"], ["تاريخ الوارد", 13, "in_date", "d"], ["تاريخ الاعتماد", 13, "ok", "d"], ["اعتمده", 26, "decided_email"], ["كتبها", 26, "by_email"], ["ملاحظة", 30, "note"]];
async function exportXl() {
  const say = (t, x) => { const el = $("ix-msg"); el.className = "msg show " + t; el.textContent = x; };
  const from = $("ix-from").value, to = $("ix-to").value, ty = $("ix-ty").value, fresh = $("ix-new").checked;
  if (!from || !to || from > to) return say("err", "اختار الفترة: من تاريخ لحد تاريخ.");
  const yms = []; for (let d = new Date(from.slice(0, 7) + "-01T00:00"); day(d).slice(0, 7) <= to.slice(0, 7); d.setMonth(d.getMonth() + 1)) yms.push(day(d).slice(0, 7));
  if (yms.length > 13) return say("err", "الفترة أكتر من سنة — قسّمها.");
  $("ix-go").disabled = true; say("info", "بيجهّز…");
  let done = 0, rows = [], todo = [];
  try {
    const [XLSX, sn] = await Promise.all([loadXlsx(), Promise.all(yms.map(m => getDocs(q(where("ym_done", "==", m)))))]);
    rows = sn.flatMap(s => s.docs.map(d => ({ id: d.id, ...d.data() }))).filter(f => f.status === "done").map(f => ({ ...f, site: BR[f.site] || f.site || f.branch, ok: f.applied_at?.toDate ? day(f.applied_at.toDate()) : "" }))
      .filter(f => f.ok >= from && f.ok <= to && (!ty || f.form === ty) && (!fresh || !f.exported)).sort((a, b) => a.ok.localeCompare(b.ok) || String(a.name).localeCompare(String(b.name), "ar"));
    if (!rows.length) return say("info", fresh ? "مفيش استمارات جديدة ما اتصدرتش في الفترة دي." : "مفيش استمارات تم اعتمادها في الفترة دي.");
    const wb = XLSX.utils.book_new(); wb.Workbook = { Views: [{ RTL: true }] };
    for (const k of ["s1", "s6"]) {
      const l = rows.filter(f => f.form === k), C = COLS(k); if (!l.length) continue;
      const ws = XLSX.utils.aoa_to_sheet([C.map(c => c[0]), ...l.map(f => C.map(([, , key, t]) => t === "d" ? serial(f[key]) : f[key] ?? ""))]);
      for (let r = 1; r <= l.length; r++) C.forEach(([, , , t], c) => { const a = ws[XLSX.utils.encode_cell({ r, c })]; if (!a) return; if (t === "d" && a.t === "n") a.z = "dd-mm-yyyy"; if (t === "t") { a.t = "s"; a.v = String(a.v); a.z = "@"; } });
      ws["!cols"] = C.map(c => ({ wch: c[1] })); ws["!views"] = [{ RTL: true }]; XLSX.utils.book_append_sheet(wb, ws, TY[k]);
    }
    XLSX.writeFile(wb, `استمارات التأمينات ${ty ? TY[ty].slice(0, 2) + " " : ""}${from} - ${to}.xlsx`);
    const u = auth.currentUser; todo = rows.filter(f => !f.exported);
    for (let i = 0; i < todo.length; i += 200) {
      const b = writeBatch(db); todo.slice(i, i + 200).forEach(f => b.update(doc(db, "ins_forms", f.id), { exported: true, exported_by: u.uid, exported_email: actorEmail(u), exported_at: serverTimestamp() }));
      await b.commit(); done += Math.min(200, todo.length - i);
    }
    const n = k => rows.filter(f => f.form === k).length;
    say("ok", `نزل ${rows.length} استمارة (س1: ${n("s1")}، س6: ${n("s6")})${done ? `، و${done} اتعلّموا «اتصدّر»` : ""}.`);
  } catch (e) { say("err", todo.length ? `نزل الملف، بس علامة «اتصدّر» وقفت بعد ${done}: ${err(e)}` : "ماتصدّرش: " + err(e)); }
  finally { $("ix-go").disabled = false; }
}
