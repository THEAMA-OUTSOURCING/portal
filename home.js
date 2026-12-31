// home.js — أول شاشة لحسابات الشغل (المشرف والإقليمي، والـ HR، والمحاسب اللي بيرفع المرتبات): «المستني منك دلوقتي» قبل أي حاجة.
// عرض ولينكات بس — مفيش هنا أي حفظ أو اعتماد: كل قرار في صفحته بنفس فحوصاته.
// بيتحمّل من page-index.js للحسابات دي بس (العامل مايحمّلوش). المحاسب من غير مرتبات بيتحوّل لصفحة الاعتماد على طول.
// كل رقم ليه قراية لوحدها: لو واحدة وقعت مكانها بيبقى «—» والباقي شغال.
import { dTxt, cnt, esc, db, ask, ATT_SITES, collection, doc, getDoc, getDocs, query, where, getCountFromServer } from './shared.js?v=20261126a';
import { openDays, winStart } from './att-days.js?v=20261231a';   // نفس حساب «أيام مستنياك» في صفحة الحضور

const pad = n => String(n).padStart(2, "0");
const ymd = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const ago = n => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate() - n); };
const isFri = iso => new Date(iso + "T00:00:00").getDay() === 5;
// نفس مهلة صفحة الحضور (deadlineOf): 9 الصبح بعد يومين من يوم الحضور
const dueOf = iso => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d + 2, 9); };
const dayName = iso => iso === ymd(ago(0)) ? "النهارده" : iso === ymd(ago(1)) ? "امبارح" : iso === ymd(ago(2)) ? "أول امبارح" : dTxt(iso, { day: true });
const dueTxt = iso => { const d = dueOf(iso), k = ymd(d), t = ymd(ago(0)), m = ymd(ago(-1)); return new Date() > d ? "المهلة خلصت" : `آخر ميعاد: ${k === t ? "النهارده" : k === m ? "بكرة" : dTxt(k)} 9:00 ص`; };
const nOf = async q => (await getCountFromServer(q)).data().count;
const col = c => collection(db, c);

function style() {
  if (document.getElementById("hm-style")) return;
  const s = document.createElement("style"); s.id = "hm-style";
  s.textContent = `
  #admin-screen.hm{margin-top:0;font-family:'IBM Plex Sans Arabic',Tahoma,sans-serif;}
  #admin-screen.hm>.logo-header{display:none;}
  .hm .adm-top{background:#a61b12;color:#fff;margin:-1rem -1rem 0;padding:16px 16px 74px;gap:8px;}
  .hm-who{flex:1;min-width:0;} .hm-who h1{font-size:20px;font-weight:700;line-height:1.4;overflow-wrap:anywhere;} .hm-who span{font-size:14px;color:#fbdedb;}
  .hm .adm-top .btn-logout{height:44px;border:0;background:#8c150d;color:#fff;font-size:14px;}
  .hm .adm-top #nb-btn.nb-inline{width:44px;height:44px;border:0;border-radius:12px;background:#8c150d;margin:0;} .hm .adm-top #nb-btn svg{stroke:#fff;}
  .hm .adm-top #nb-btn .nb-n{background:#fff;color:#a61b12;}
  @media(min-width:560px){.hm .adm-top{margin:0;border-radius:20px;}}
  #hm-box{margin-top:-60px;position:relative;}
  .hm .card,.hm-c{background:#fff;border:0;border-radius:20px;padding:16px;margin-bottom:12px;}
  @media(min-width:560px){#hm-box{margin-inline:14px;}}
  .hm-c h2{font-size:18px;font-weight:700;line-height:1.5;} .hm-c p{font-size:15px;margin-top:6px;line-height:1.7;} .hm-sub{font-size:14px;color:#5c6067;}
  .hm-h{display:flex;justify-content:space-between;align-items:baseline;gap:4px 10px;flex-wrap:wrap;} .hm-late{color:#a61b12;font-weight:600;}
  .hm-st{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin-top:12px;font-size:13px;color:#5c6067;}
  .hm-st span{border-top:6px solid #e0e2e6;padding-top:6px;} .hm-st .d{border-color:#16683a;color:#16683a;font-weight:600;} .hm-st .n{border-color:#a61b12;color:#a61b12;font-weight:600;}
  a.hm-go{display:flex;align-items:center;justify-content:center;min-height:52px;margin-top:14px;border-radius:14px;background:#a61b12;color:#fff;font-size:17px;font-weight:600;text-decoration:none;}
  a.hm-go:active{background:#8c150d;}
  a.hm-r{display:flex;align-items:center;gap:10px;min-height:56px;padding:6px 0;border-top:1px solid #e6e7ea;color:#1d2024;text-decoration:none;font-size:16px;}
  .hm-c>a.hm-r:first-child{border-top:0;} a.hm-r>span{flex:1;min-width:0;} a.hm-r small{display:block;font-size:13px;color:#5c6067;} a.hm-r b{font-size:20px;min-width:28px;text-align:center;}
  a.hm-r em{font-style:normal;font-size:13px;font-weight:600;background:#fdf3df;color:#6b4700;border-radius:10px;padding:3px 10px;white-space:nowrap;}
  .hm-l{margin-top:10px;} .hm-l+.hm-sub{border-top:1px solid #e6e7ea;padding-top:12px;}
  .hm-sk{height:18px;border-radius:9px;background:#e8eaed;margin-top:12px;animation:hmk 1.1s ease-in-out infinite;} .hm-sk:first-child{width:60%;margin-top:4px;height:22px;} @keyframes hmk{50%{opacity:.45}}
  .hm-in{animation:hmi .22s cubic-bezier(.2,.8,.2,1);} @keyframes hmi{from{opacity:0;transform:translateY(6px)}}
  .hm .pnav{display:grid;grid-template-columns:repeat(auto-fit,minmax(74px,1fr));gap:8px;overflow:visible;padding:0;-webkit-mask:none;mask:none;}
  .hm .pnav a{flex-direction:column;min-width:0;min-height:84px;padding:10px 4px;white-space:normal;gap:6px;} .hm .pnav a svg{width:24px;height:24px;} .hm .pnav a.on,.hm.hm-hr .pnav a[href="hr.html"]{display:none;}
  #sv-c label{font-size:15px;font-weight:600;display:block;margin-bottom:8px;} #sv-in{width:100%;height:48px;border:1px solid #c9ccd2;border-radius:12px;padding:0 14px;font:inherit;font-size:16px;background:#fff;}
  .sv-b{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:10px 0 4px;} .sv-b button{min-height:46px;border:0;border-radius:12px;background:#eceef1;color:#1d2024;font:inherit;font-size:14px;font-weight:600;cursor:pointer;} .sv-b button:disabled{opacity:.55;}
  #sv-c .success-box,#sv-c .error-box{margin-top:10px;margin-bottom:0;} #sv-hint{font-size:13px;color:#5c6067;}
  @media(prefers-reduced-motion:reduce){.hm-sk,.hm-in{animation:none;}}`;
  document.head.appendChild(s);
}

const row = (href, t, small, end) => `<a class="hm-r" href="${esc(href)}"><span>${t}${small ? `<small>${small}</small>` : ""}</span>${end}</a>`;
const attUrl = (site, date, at = "") => "attendance.html?site=" + encodeURIComponent(site) + (date ? "&date=" + date : "") + at;

// ===== المشرف والإقليمي =====
const STEP = { none: 0, pages: 1, back: 1 };
async function holidays() {
  const out = {}, a = new Date(winStart() + "T00:00:00"), n = new Date(), ms = [];
  for (let d = new Date(a.getFullYear(), a.getMonth(), 1); d <= n; d.setMonth(d.getMonth() + 1)) ms.push(ymd(d).slice(0, 7));
  await Promise.all(ms.map(async m => { try { const s = await getDoc(doc(db, "holidays", m)); if (s.exists()) Object.assign(out, s.data().days || {}); } catch (e) {} }));
  return out;
}
// الأيام المفتوحة في آخر 35 يوم: [{ site, date, state: none / wait / back, due }] — موقع جديد مالوش ولا يوم: امبارح بس
async function waiting(sites) {
  const hol = await holidays();
  return (await Promise.all(sites.map(async site => {
    const sn = await getDocs(query(col("att_days"), where("site", "==", site), where("date", ">=", winStart()), where("date", "<=", ymd(ago(0)))));
    if (!sn.docs.length) return isFri(ymd(ago(1))) ? [] : [{ site, date: ymd(ago(1)), state: "none", due: false }];
    return openDays(Object.fromEntries(sn.docs.map(d => [d.data().date, d.data()])), hol).map(x => ({ site, ...x }));
  }))).flat();
}
function dayCard(x, many) {
  const n = STEP[x.st], back = x.st === "back";
  return `<div class="hm-c hm-in"><div class="hm-h"><h2>حضور ${esc(dayName(x.date))}${many ? " — " + esc(x.site) : ""}</h2><span class="hm-sub${x.due && !back ? " hm-late" : ""}">${back ? "رجعلك تعدّله" : esc(dueTxt(x.date))}</span></div>
    <div class="hm-st">${["صوّر", "راجع", "أكّد"].map((t, i) => `<span class="${i < n ? "d" : i === n ? "n" : ""}">${i < n ? "الصور وصلت ✓" : t}</span>`).join("")}</div>
    <p>${back ? "اليوم ده رجعلك. عدّل الغلط وأكّد تاني." : x.st === "pages" ? "الصور وصلت. فاضل تراجع الأسامي وتأكّد." : "كشف اليوم ده لسه ما اتصورش."}</p>
    <a class="hm-go" href="${esc(attUrl(x.site, x.date))}">${back ? "عدّل وأكّد" : x.st === "pages" ? "كمّل المراجعة" : "صوّر الكشف"}</a></div>`;
}
async function supervisor(box, c) {
  const sites = c.sites || [], many = sites.length > 1, att = sites.filter(s => ATT_SITES.includes(s));
  if (!sites.length) { box.innerHTML = ""; return; }
  const safe = p => p.catch(e => { console.warn("home:", e.message); return null; });
  const [days, ret, fic] = await Promise.all([
    att.length ? safe(waiting(att)) : [],
    c.regional ? [] : safe(Promise.all(sites.map(async s => ({ s, n: (await getDocs(query(col("worker_events"), where("branch", "==", s), where("status", "==", "returned")))).docs.filter(d => d.data().kind === "hire").length })))),
    c.regional ? [] : safe(Promise.all(sites.map(async s => ({ s, n: (await getDocs(query(col("new_workers"), where("site", "==", s)))).docs.map(d => d.data()).filter(x => x.status !== "rejected" && x.status !== "returned" && (!x.fiche || x.no_card)).length })))),
  ]);
  const rows = [], on = s => many ? esc(s) : "";
  (ret || []).filter(x => x.n).forEach(x => rows.push(row(attUrl(x.s, "", "#ret-card"), "طلبات تم ردها", [on(x.s), "محتاجة تستكمل"].filter(Boolean).join(" · "), `<em>${x.n}</em>`)));
  (fic || []).filter(x => x.n).forEach(x => rows.push(row(attUrl(x.s, "", "#fiche-card"), "عمال جداد: الفيش والبطاقة", [on(x.s), "فيه ناقص"].filter(Boolean).join(" · "), `<em>${x.n}</em>`)));
  let h = "";
  if (days == null) h = `<div class="hm-c"><h2>مش قادر أقرا حضور الأيام اللي فاتت</h2><p>اتأكد من النت، أو افتح الحضور على طول.</p><a class="hm-go" href="attendance.html">افتح الحضور</a></div>`;
  else if (c.regional && att.length) {
    const w = days.filter(x => x.state === "wait").sort((a, b) => a.date.localeCompare(b.date)), non = days.filter(x => x.state === "none").length, one = w.length === 1;
    h = w.length
      ? `<div class="hm-c hm-in"><h2>${esc(cnt(w.length, "يوم"))} ${one ? "مستني" : w.length === 2 ? "مستنيين" : "مستنية"} مراجعتك</h2><div class="hm-l">${w.slice(0, 8).map(x => row(attUrl(x.site, x.date), esc(x.site), esc(dTxt(x.date, { day: true })), `<em>راجع</em>`)).join("")}</div>${w.length > 8 ? `<div class="hm-sub">و${esc(cnt(w.length - 8, "يوم"))} كمان في «أيام مستنياك» في صفحة الحضور.</div>` : ""}</div>`
      : `<div class="hm-c hm-in"><h2>مفيش أيام مستنية مراجعتك ✓</h2><a class="hm-go" href="attendance.html">افتح الحضور</a></div>`;
    if (non) rows.push(row("attendance.html", "أيام المشرف لسه مارفعهاش", "التفاصيل في «أيام مستنياك»", `<em>${non}</em>`));
  }
  else if (att.length && days.some(x => x.state !== "wait")) {
    // الكارت الكبير: اليوم اللي ميعاده لسه (شغل النهارده)، وبعده اللي رجعله، وبعده أحدث يوم متأخر. الباقي سطور
    const my = days.filter(x => x.state !== "wait").sort((a, b) => b.date.localeCompare(a.date)), back = my.filter(x => x.state === "back"), now = my.filter(x => x.state === "none" && !x.due);
    const top = now[now.length - 1] || back[0] || my[0], rest = [...back, ...my.filter(x => x.state !== "back")].filter(x => x !== top), show = rest.slice(0, 4);
    await Promise.all([top, ...show].map(async x => { x.st = x.state === "back" ? "back" : (await nOf(query(col("att_pages"), where("site", "==", x.site), where("date", "==", x.date))).catch(() => 0)) ? "pages" : "none"; }));
    h = dayCard(top, many);
    rows.unshift(...show.map(x => row(attUrl(x.site, x.date), `حضور ${esc(dayName(x.date))}`, [on(x.site), x.st === "back" ? "رجعلك تعدّله" : esc(dueTxt(x.date))].filter(Boolean).join(" · "), `<em>${x.st === "back" ? "عدّل وأكّد" : x.st === "pages" ? "راجع وأكّد" : "ما اتصورش"}</em>`)),
      ...(rest.length > 4 ? [row("attendance.html", `و${esc(cnt(rest.length - 4, "يوم"))} كمان`, "كلهم في «أيام مستنياك»", "")] : []));
  }
  else h = `<div class="hm-c hm-in"><h2>${att.length ? "الحضور كله متأكد ✓" : "الكشف والطلبات"}</h2><p>${att.length ? "مفيش يوم مستني منك دلوقتي." : "طباعة الكشف، وإضافة عامل، والإجازات والمرضي."}</p><a class="hm-go" href="attendance.html">${att.length ? "افتح الحضور" : "افتح الكشف"}</a></div>`;
  box.innerHTML = h + (rows.length ? `<div class="hm-c hm-in">${rows.join("")}</div>` : "");
}

// ===== الـ HR =====
async function hr(box, c) {
  const sc = Array.isArray(c.sites) && c.sites.length ? c.sites : null;
  const ev = (...w) => query(col("hr_events"), ...w, ...(sc ? [where("site", "in", sc)] : []));
  const by = (name, ...w) => query(col(name), ...w, ...(sc ? [where("branch", "in", sc)] : []));
  const pend = ty => nOf(ev(where("status", "==", "pending"), where("type", "==", ty)));
  // نفس عدّ أرقام التابات في hr.html: طلبات القوة (مستني + فيه خطأ، من غير حركات التأمين)، والغياب المفتوح، واستمارات التأمينات اللي السيرفر راجعها
  const T = [
    ["cases:sick", "مرضي وإصابة عمل", () => pend("sick")], ["cases:leave", "إجازات", () => pend("leave")], ["cases:resign", "استقالات وفصل", () => pend("resign")],
    ["force", "طلبات القوة", async () => { const g = await Promise.all(["pending", "error"].map(s => getDocs(by("worker_events", where("status", "==", s))))); return g.flatMap(s => s.docs).filter(d => d.data().kind !== "insurance").length; }],
    ["absence", "الغياب", async () => (await getDocs(by("absence_cases"))).docs.map(d => d.data()).filter(x => !x.gone && !x.dismissed && !x.left_event).length],
    ["ins", "استمارات التأمينات", async () => { const g = await Promise.all(["pending", "error"].map(s => getDocs(by("ins_forms", where("status", "==", s))))); return g.flatMap(s => s.docs).filter(d => d.data().checked === true).length; }],
  ];
  const n = await Promise.all(T.map(([, , f]) => f().catch(e => { console.warn("home:", e.message); return null; })));
  const has = T.map((t, i) => ({ k: t[0], t: t[1], n: n[i] })), open = has.filter(x => x.n), bad = has.filter(x => x.n == null), zero = has.filter(x => x.n === 0), sum = open.reduce((a, x) => a + x.n, 0);
  const url = k => "hr.html?tab=" + k;
  box.innerHTML = `<div class="hm-c hm-in"><h2>${sum ? esc(cnt(sum, "حالة")) + (sum === 1 ? " مستنية قرارك" : sum === 2 ? " مستنيين قرارك" : " مستنية قرارك") : bad.length ? "الحالات" : "مفيش حاجة مستنية قرارك ✓"}</h2>
    <a class="hm-go" href="${url(open[0]?.k || "cases:sick")}">${open.length ? "افتح " + esc(open[0].t) : "افتح الحالات"}</a>
    <div class="hm-l">${[...open, ...bad].map(x => row(url(x.k), esc(x.t), x.n == null ? "الرقم ماتقراش — افتحها" : "", `<b>${x.n ?? "—"}</b>`)).join("")}</div>
    ${zero.length && (open.length || bad.length) ? `<div class="hm-sub">مفيش مستني في: ${esc(zero.map(x => x.t).join("، "))}</div>` : ""}</div>`;
}

// ===== المحاسب اللي بيرفع المرتبات: كارت الاعتماد فوق كارت رفع الشيت =====
function accountant(box) {
  box.innerHTML = `<div class="hm-c hm-in"><h2>اعتماد الحضور</h2><p>الأيام المستنية اعتمادك بتفتح جاهزة.</p><a class="hm-go" href="report.html?tab=approve">افتح الأيام المستنية</a></div>`;
}

// ===== خدمة لعامل (المشرف): خانة واحدة بدل 3 كروت. الدوال نفسها بتاعة page-index.js، والرسايل والنتيجة بتتنقل هنا =====
function services() {
  if (document.getElementById("sv-c")) return;
  const $ = id => document.getElementById(id), cards = ["search-sal-code", "search-card-code", "reset-code"].map(i => $(i).closest(".card"));
  const w = document.createElement("div"); w.className = "card"; w.id = "sv-c";
  w.innerHTML = `<label for="sv-in">خدمة لعامل</label><input id="sv-in" type="text" placeholder="كود العامل" autocapitalize="characters" autocomplete="off">
    <div class="sv-b"><button type="button" data-sv="0">المرتب</button><button type="button" data-sv="1">الكارنيه</button><button type="button" data-sv="2">باسورد جديد</button></div><p id="sv-hint"></p>`;
  cards[0].before(w);
  $("sv-hint").textContent = $("search-sal-hint").textContent.replace(/^ل/, "المرتب ل") + ". الكارنيه بالكود أو الرقم القومى.";
  ["search-sal-ok", "search-sal-error", "search-card-error", "search-card-loading", "search-card-result", "reset-success", "reset-error"].forEach(i => w.appendChild($(i)));
  cards.forEach(x => { x.hidden = true; x.style.display = "none"; });
  const F = [["search-sal-code", "lookupSalary"], ["search-card-code", "searchMedicalCard"], ["reset-code", "resetEmployeePass"]], B = [...w.querySelectorAll("[data-sv]")];
  B.forEach((b, i) => b.onclick = async () => {
    const v = $("sv-in").value.trim(), t = b.textContent;
    ["search-sal-ok", "search-sal-error", "search-card-error", "search-card-loading", "search-card-result", "reset-success", "reset-error"].forEach(x => { $(x).style.display = "none"; });
    // الزراير بقت جنب بعض: الباسورد بيسأل الأول عشان دوسة غلط ماتغيّرش باسورد عامل
    if (i === 2 && v && !(await ask(`إعادة تعيين باسورد العامل ${v}؟\nهيدخل بالرقم القومي وهيتطلب منه يعمل باسورد جديد.`, { ok: "إعادة تعيين" }))) return;
    $(F[i][0]).value = v; B.forEach(x => { x.disabled = true; }); b.textContent = "لحظة…";
    try { await window[F[i][1]](); } finally { b.textContent = t; B.forEach(x => { x.disabled = false; }); }
  });
}

const TITLE = c => c.role === "hr" ? "الـ HR" : c.role === "accountant" ? "الحسابات" : c.regional ? "الإقليمي" : c.sites?.length === 1 ? "مشرف " + c.sites[0] : "المشرف";
export async function showHome(claims) {
  if (!["supervisor", "hr", "accountant"].includes(claims?.role)) return;
  style();
  const scr = document.getElementById("admin-screen"), top = scr.querySelector(".adm-top");
  scr.classList.add("hm"); scr.classList.toggle("hm-hr", claims.role === "hr");   // «اعتماد الحالات» هو الكارت اللي فوق
  let who = top.querySelector(".hm-who"); if (!who) { who = document.createElement("div"); who.className = "hm-who"; top.prepend(who); }
  who.innerHTML = `<h1>${esc(TITLE(claims))}</h1><span>${esc(dTxt(ymd(new Date()), { day: true }))}</span>`;
  let box = document.getElementById("hm-box"); if (!box) { box = document.createElement("div"); box.id = "hm-box"; box.setAttribute("aria-live", "polite"); top.after(box); }
  box.innerHTML = `<div class="hm-c" aria-label="جاري التحميل"><div class="hm-sk"></div><div class="hm-sk"></div><div class="hm-sk"></div><div class="hm-sk" style="height:52px"></div></div>`;
  document.getElementById("admin-upload-box").appendChild(document.getElementById("pnav"));   // مربعات الصفحات تحت الشغل المستني
  if (claims.role === "supervisor") services();
  try { await ({ supervisor, hr, accountant })[claims.role](box, claims); }
  catch (e) { console.warn("home:", e.message); box.innerHTML = `<div class="hm-c"><h2>مش قادر أقرا المستني دلوقتي</h2><p>اتأكد من النت وحدّث الصفحة. الصفحات تحت شغالة عادي.</p></div>`; }
}
