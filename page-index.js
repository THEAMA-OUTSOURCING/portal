// page-index.js — سكريبت صفحة index.html (اتنقل من جوه الصفحة لملف لوحده عشان الـ CSP تمنع أي سكريبت مكتوب جوه الـ HTML)
import { dTxt, serverNow, serverClock, db, auth, actorEmail, ask, tell, askText, SUP_SITES, freshRead, esc, collection, getDocs, addDoc, doc, query, where, setDoc, getDoc, onSnapshot, serverTimestamp, writeBatch, Timestamp, signInWithEmailAndPassword, onAuthStateChanged, signOut, updatePassword, adminDevice } from './shared.js?v=20261126a';


let loggedUser = null;
let reqMandatory = false;
const EMP_EMAIL_DOMAIN = 'emp.theama-egy.com'; // حسابات الموظفين: <كود>@emp.theama-egy.com

// ===== قوائم المقاسات (فورم البيانات المطلوبة) =====
// أي تسجيل مش عليه form_v = REQ_FORM_VERSION بيتعامل كأنه مش موجود،
// فالموظف بيتجبر يدخّل بياناته من القوائم من جديد.
const REQ_FORM_VERSION = 2;
const TSHIRT_SIZES = ['M','L','XL','XXL','3XL','4XL','5XL'];
const SHOE_SIZES = ['40','41','42','43','44','45','46','47'];

function fillSelect(id, values){
  const sel = document.getElementById(id);
  sel.innerHTML = '';
  const ph = document.createElement('option');
  ph.value = ''; ph.textContent = 'اختار المقاس'; ph.disabled = true; ph.selected = true;
  sel.appendChild(ph);
  values.forEach(v=>{
    const o = document.createElement('option');
    o.value = v; o.textContent = v;
    sel.appendChild(o);
  });
}
fillSelect('req-tshirt', TSHIRT_SIZES);
fillSelect('req-shoe', SHOE_SIZES);

function isValidRequest(d){
  return !!d && d.form_v === REQ_FORM_VERSION
    && TSHIRT_SIZES.includes(d.tshirt)
    && SHOE_SIZES.includes(d.shoe)
    && /^0\d{10}$/.test(d.phone || '');
}
const eyeState = {};

// ===== مساعدات =====
function showScreen(id){
  ['login-screen','set-pass-screen','salary-screen','admin-screen','change-pass-screen','card-screen','request-screen'].forEach(s=>{
    document.getElementById(s).style.display = s===id ? 'block' : 'none';
  });
  if(id==='change-pass-screen'){
    document.getElementById('chgpass-success').style.display='none';
    document.getElementById('chgpass-error').style.display='none';
    document.getElementById('chg-pass1').value='';
    document.getElementById('chg-pass2').value='';
  }
}
window.showScreen = showScreen;

function toggleField(inputId, iconId){
  eyeState[iconId] = !eyeState[iconId];
  document.getElementById(inputId).type = eyeState[iconId] ? 'text' : 'password';
  document.getElementById(iconId).className = eyeState[iconId] ? 'ti ti-eye-off' : 'ti ti-eye';
}
window.toggleField = toggleField;

// ===== كلمة مرور ضعيفة =====
// بترجع سبب الرفض، أو '' لو كويسة: كلها نفس الرقم/الحرف، أرقام متتالية (123456 / 654321)، كلمات مشهورة، أو كود الموظف نفسه
function weakPass(p, code){
  const t = String(p||'').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).trim().toLowerCase();
  if(/^(.)\1+$/.test(t)) return 'كلمة المرور كلها نفس الرقم — اختار حاجة أصعب';
  const seq = '01234567890', rseq = '09876543210';
  if(/^\d+$/.test(t) && (seq.includes(t) || rseq.includes(t))) return 'أرقام ورا بعض سهل تتخمّن — اختار حاجة أصعب';
  if(['password','qwerty','qwertyuiop','asdfgh','theama','tiema','123123','112233','111222','121212','abc123','iloveyou'].some(w => t === w || t === w + '1' || t === w + '123')) return 'كلمة المرور دي مشهورة وسهل تتخمّن — اختار حاجة تانية';
  if(code && t === String(code).toLowerCase()) return 'متستخدمش كود الموظف ككلمة مرور';
  return '';
}

// ===== رسائل أخطاء كلمة المرور =====
function passErrorMsg(e){
  const c = (e && e.code) || '';
  if(c==='auth/requires-recent-login') return 'اخرج وادخل تاني، وبعدين غيّر كلمة المرور';
  if(c==='auth/weak-password') return 'كلمة المرور ضعيفة — لازم 6 أحرف على الأقل';
  if(c==='auth/network-request-failed') return 'خطأ في الاتصال، حاول تاني';
  if(c==='pw/tries') return 'كلمة المرور اتحفظت، بس محاولات فتح الحساب خلصت — كلّم المشرف يعمل لك ريسيت جديد';
  return 'خطأ في الحفظ، حاول تاني';
}

// ===== الأدمن (تسجيل دخول حقيقي على Firebase Auth) =====
async function checkAdminPass(){
  const email = document.getElementById('admin-email').value.trim();
  const p = document.getElementById('admin-pass').value;
  const errEl = document.getElementById('admin-error');
  errEl.style.display='none';
  if(!email || !p){document.getElementById('admin-error-msg').textContent='ادخل الإيميل والباسورد';errEl.style.display='block';return;}
  if(ADMIN_BUSY) return;   // Enter مرتين بسرعة مايبدأش دخولين
  ADMIN_BUSY = true;
  try{
    await signInWithEmailAndPassword(auth, email, p);
    adminDevice(true);   // الأدمن: الجهاز بيثبت نفسه للسيرفر (من غير انتظار)
    // إظهار لوحة الرفع بيتم تلقائياً من onAuthStateChanged
  }catch(e){
    // نفس رسايل الدخول في باقى الصفحات (LOGIN_ERR في shared.js) — كانت «غلط» لأى سبب حتى لو النت واقع (ب4)
    document.getElementById('admin-error-msg').textContent = ADMIN_LOGIN_ERR[e && e.code] || 'الإيميل أو الباسورد غلط';
    errEl.style.display='block';
  }finally{ ADMIN_BUSY = false; }
}
const ADMIN_LOGIN_ERR = {
  'auth/network-request-failed': 'مفيش اتصال بالنت — اتأكد من النت وجرّب تاني',
  'auth/too-many-requests': 'محاولات كتير غلط — استنى شوية وجرّب تاني',
  'auth/user-disabled': 'الحساب ده متوقف — كلّم الإدارة',
};
let ADMIN_BUSY = false;
window.checkAdminPass = checkAdminPass;

// خروج الإدارة
async function adminLogout(){
  try{ await signOut(auth); }catch(e){}
  location.reload();   // تحميل من جديد = مفيش مرتبات أو بيانات فاضلة في الصفحة بعد الخروج (لو الجهاز بيتشارك)
}
window.adminLogout = adminLogout;

// يتابع حالة تسجيل الدخول: الإدارة تفضل داخلة بعد تحديث الصفحة،
// أما الموظف فبيخرج مع أي تحديث ويدخل من الأول
let authInitDone = false;
onAuthStateChanged(auth, async (user)=>{
  const loginBox = document.getElementById('admin-login-box');
  const uploadBox = document.getElementById('admin-upload-box');
  if(!loginBox || !uploadBox) return;
  let role = null;
  let userSites = null, canPayroll = false, claims = {};
  if(user){
    try{
      const tok = await user.getIdTokenResult();
      role = tok.claims.role || null; claims = tok.claims;
      // رفع المرتبات: الأدمن، أو محاسب معاه صلاحية «رفع المرتبات»
      canPayroll = role === 'admin' || (role === 'accountant' && tok.claims.payroll === true);
      userSites = Array.isArray(tok.claims.sites) ? tok.claims.sites : null;
    }catch(e){ console.error('role read error:', e); }
  }
  const firstRun = !authInitDone;
  authInitDone = true;

  if(user && role === 'employee'){
    // حساب موظف متسجّل من زيارة قديمة (بعد refresh) — نخرّجه
    // لو الخروج فشل (زي DB_TIMEOUT من تخزين المتصفح) مانوقفش الصفحة — شاشة الدخول بتظهر عادي،
    // والعامل مش هيشوف حاجة غير لما يدخل بنفسه (loggedUser فاضي)
    if(firstRun && !loggedUser){ try{ await signOut(auth); }catch(e){ console.warn('auto sign-out failed:', e?.code || e); } }
    stopServerStatus();
    loginBox.style.display='block';
    uploadBox.style.display='none';
    return;
  }
  if(user && role === 'insurance'){ location.replace('insurance.html'); return; }   // موظف التأمينات: شاشته بس (29-12)
  // المحاسب اللي مابيرفعش مرتبات: مالوش حاجة هنا (كان بيفتح على شاشة فاضية) — شغله في «اعتماد الحضور» (31-12)
  if(user && role === 'accountant' && !canPayroll){ location.replace('report.html?tab=approve'); return; }
  if(user){
    // إدارة أو مشرف
    const isAdmin = (role === 'admin');
    const isStaffRole = (role === 'admin' || role === 'supervisor');
    const isOfficeRole = (role === 'admin' || role === 'hr' || role === 'accountant');
    // المشاهد (viewer): بيشوف بس — المرتبات والكارنيهات والتقارير والمخطط، ومن غير أي رفع أو تعديل
    const isViewer = (role === 'viewer');
    document.querySelectorAll('.admin-only').forEach(el=>{
      el.style.display = isAdmin ? '' : 'none';
    });
    document.querySelectorAll('.payroll-only').forEach(el=>{
      el.style.display = canPayroll ? '' : 'none';
    });
    if(canPayroll) showPayVis();
    document.querySelectorAll('.staff-only').forEach(el=>{
      el.style.display = isStaffRole ? '' : 'none';
    });
    document.querySelectorAll('.office-only').forEach(el=>{
      el.style.display = (isOfficeRole || isViewer) ? '' : 'none';
    });
    // الكارنيه: الأدمن والمشرفين والمشاهد والـ HR (قراية بس)
    document.querySelectorAll('.card-look').forEach(el=>{
      el.style.display = (isStaffRole || isViewer || role === 'hr') ? '' : 'none';
    });
    // المرتبات: الأدمن والمشاهد واللي بيرفع المرتبات (المحاسبين التانيين المرتبات مقفولة عليهم — زي الـ Rules)
    // والمشرف والإقليمي: عمال مواقعهم بس، عن طريق السيرفر وبحد يومي (5 عمال، مشرف الشرقية 20)
    document.querySelectorAll('.salary-look').forEach(el=>{
      el.style.display = (isViewer || canPayroll || role === 'supervisor') ? '' : 'none';
    });
    const salHint = document.getElementById('search-sal-hint');
    if(salHint){
      salHint.style.display = role === 'supervisor' ? '' : 'none';
      salHint.textContent = (userSites && userSites.length ? 'لعمال مواقعك بس — 5' : 'لعمال الشرقية بس — 20')
        + ' عمال مختلفين في اليوم بالكتير (نفس العامل تانى مش بيتحسب)';
    }
    const isAttRole = (role === 'admin' || (role === 'supervisor' && userSites && userSites.length));
    document.querySelectorAll('.rep-only').forEach(el=>{
      el.style.display = (isAttRole || isOfficeRole || isViewer) ? '' : 'none';
    });
    document.querySelectorAll('.att-only').forEach(el=>{
      el.style.display = isAttRole ? '' : 'none';
    });
    loginBox.style.display='none';
    uploadBox.style.display='block';
    // و3: أول فتح للصفحة والحساب الداخل مش عامل = لوحة الإدارة على طول (لو لسه على شاشة دخول العامل بس)
    if(firstRun && role && !loggedUser && getComputedStyle(document.getElementById('login-screen')).display !== 'none') showScreen('admin-screen');
    // أول شاشة: المستني من الحساب ده (home.js — المشرف والإقليمي والـ HR ومحاسب المرتبات). لو ماتحمّلش الصفحة القديمة شغالة زي ما هي
    import('./home.js?v=20261231a').then(m=>m.showHome(claims)).catch(e=>console.warn('home:', e?.message));
    fpAdmin = isAdmin;
    // حالة السيرفر وملفاته للأدمن بس (الـ Rules كمان بتقفلها على غيره)
    if(isAdmin) watchServerStatus(); else stopServerStatus();
    if(canPayroll || isAdmin) loadXlsx().catch(()=>{});   // تجهيز مكتبة الإكسيل في الخلفية (رفع المرتبات / تصدير البيانات)
  } else {
    stopServerStatus();
    loginBox.style.display='block';
    uploadBox.style.display='none';
    const ap = document.getElementById('admin-pass');
    if(ap) ap.value='';
    const ae = document.getElementById('admin-email');
    if(ae) ae.value='';
  }
});

// ===== أعمدة شيت الرواتب (مشتركة بين شاشة العامل ومراجعة الرفع) =====
// المستحقات والخصومات بتتجمع من الخانات دي. أي عمود فيه أرقام ومش في القوايم دي
// مش بيظهر للعامل — والمراجعة قبل الرفع بتنبّه عليه.
const SAL_PLUS=['الراتب الاساسي','الراتب المتغير','قيمة الاضافي','قيمة ساعات جمع وعطلات','قيمة ساعات نهاري','قيمة ساعات ليلي','عمولة','بدل انتقال','بدل طبيعة عمل','مأموريات','بدل طريق','وجبات','عيدية','مستحقات اخري 1','مستحقات اخري 2','قيمة الحافز','قيمة التطبيق'];
const SAL_MINUS=['قيمة الغياب','قيمة جزاءات البصمه','قيمة جزاءات','التاخيرات','قيمة المرضي','خصومات اخري','كسب عمل','عمولة البريد','ضريبة'];
const SAL_DAYS=[['ايام الحضور','حضور'],['ايام حضور جمع','جُمَع'],['عطلة رسمية','عطلات'],['ايام الاضافي','إضافي'],['ساعات اضافي','إضافي س'],['ساعات نهاري','نهاري س'],['ساعات ليلي','ليلي س'],['اجمالي ايام الغياب','غياب'],['ايام الغياب غ','غياب غ'],['ايام الغياب خ','غياب خ'],['جزاءات البصمه','جزاء بصمة'],['جزاءات','جزاءات'],['الاجازه','إجازة'],['ايام التوقف','توقف'],['ايام المرضي','مرضي'],['عدد التطبيق','تطبيق']];
// أعمدة معروفة بس مش مستحق ولا خصم (بيانات، نسب، إجماليات، أعمدة مراجعة)
const SAL_INFO=['كود الموظف','الاسم','الرقم القومى','الرقم القومي','البطاقة','الوظيفة','نوع الوظيفة','الفرع \\ المصنع','فترة القبض','طريقة القبض','القطاع','موقف القبض','نوع القبض','نسبة الحافز','اجمالي الراتب','صحت المبلغ'];
const SAL_TOL = 1;   // أي فرق أقل من جنيه واحد مقبول
const salKey = k => String(k).replace(/\s+/g,' ').trim();
const salGet = (r,name) => { const n=salKey(name); const k=Object.keys(r).find(k=>salKey(k)===n); return k?r[k]:''; };
const salNum = v => { const n=parseFloat(String(v==null?'':v).replace(/,/g,'')); return isNaN(n)?0:n; };
const salNet = r => { const k=Object.keys(r).find(k=>salKey(k).startsWith('صافي')); return k?salNum(r[k]):0; };
function salTotals(r){
  const P=SAL_PLUS.reduce((a,c)=>a+salNum(salGet(r,c)),0);
  const M=SAL_MINUS.reduce((a,c)=>a+salNum(salGet(r,c)),0);
  return {P, M, net: salNet(r)};
}
// تجميع طرق القبض في المراجعة: ميزا = NBK (نفس البنك)، والبريد مع إيقاف الراتب
function salPayGroup(v){
  const t = String(v==null?'':v).replace(/\s+/g,' ').trim();
  const u = t.toUpperCase().replace(/[إأآ]/g,'ا');
  if(!t) return 'غير محدد';
  if(u.includes('NBK') || u.includes('MEZA') || u.includes('ميزا')) return 'NBK / ميزا';
  if(u.includes('بريد') || u.includes('ايقاف')) return 'بريد / ايقاف راتب';
  if(u.includes('DOPAY')) return 'DOPAY';
  return t;
}
const SAL_KNOWN = new Set([...SAL_PLUS, ...SAL_MINUS, ...SAL_DAYS.map(d=>d[0]), ...SAL_INFO].map(salKey));
const salIsKnown = k => { const n=salKey(k); return !n || n.startsWith('__EMPTY') || n==='_tab' || n.startsWith('صافي') || SAL_KNOWN.has(n); };

// نسخ رقم من المراجعة: الرقم الصافي (11922254.85) عشان يتلزق في الإكسيل كرقم
async function copyNumber(el){
  const v = el.dataset.v;
  let ok = false;
  try { await navigator.clipboard.writeText(v); ok = true; }
  catch(e){
    // متصفحات قديمة أو من غير صلاحية الحافظة
    const ta = document.createElement('textarea'); ta.value = v; ta.setAttribute('readonly','');
    ta.style.position='fixed'; ta.style.opacity='0'; document.body.appendChild(ta); ta.select();
    try { ok = document.execCommand('copy'); } catch(_){} ta.remove();
  }
  document.querySelectorAll('.pv-toast').forEach(t=>t.remove());
  document.querySelectorAll('.pv-hl').forEach(x=>x.classList.remove('pv-hl'));
  el.classList.add('pv-hl');
  const t = document.createElement('span'); t.className='pv-toast';
  t.textContent = ok ? 'اتنسخ ✓ ' + v : 'مقدرتش أنسخ — علّم الرقم وانسخه';
  el.insertAdjacentElement('afterend', t);
  setTimeout(()=>{ t.remove(); el.classList.remove('pv-hl'); }, 2500);
}

// ===== مكتبة الإكسيل =====
// 930 ك — بتتحمّل بس لما حساب إدارة يدخل (أو أول ما يحتاجها)، عشان العامل مايحمّلهاش على باقته من غير لازمة.
// نفس الملف ونفس البصمة (integrity): لو الملف اتغيّر المتصفح مايشغّلوش.
let xlsxReady = null;
function loadXlsx(){
  if(window.XLSX) return Promise.resolve(window.XLSX);
  if(!xlsxReady) xlsxReady = new Promise((ok,fail)=>{
    const sc = document.createElement('script');
    sc.src = 'vendor/xlsx-0.20.3.full.min.js';
    sc.integrity = 'sha384-EnyY0/GSHQGSxSgMwaIPzSESbqoOLSexfnSMN2AP+39Ckmn92stwABZynq1JyzdT';
    sc.onload = ()=> window.XLSX ? ok(window.XLSX) : fail(new Error('مكتبة الإكسيل مااشتغلتش'));
    sc.onerror = ()=>{ xlsxReady = null; fail(new Error('مكتبة الإكسيل مااتحمّلتش — اتأكد من النت وجرّب تاني')); };
    document.head.appendChild(sc);
  });
  return xlsxReady;
}

// ===== قراءة الشيت ومراجعته (كل تابة = شركة) =====
let payParsed = null;   // نتيجة المراجعة الأخيرة، الرفع بيستخدمها
let REG = null;         // pay-check.js: بيتحمّل مع أول مراجعة بس (موبايل العامل مايحمّلوش)
let payReg = null;      // مقارنتها بالسجل: { state: 'wait' | 'ok' | 'fail', res, msg }
function resetPayReview(clearFile){
  payParsed = null; payReg = null;
  document.getElementById('pay-review').style.display='none';
  document.getElementById('pay-review').innerHTML='';
  document.getElementById('upload-btn').style.display='none';
  document.getElementById('review-cancel').style.display='none';
  document.getElementById('review-btn').style.display='block';
  if(clearFile===true) document.getElementById('admin-excel').value='';
}
window.resetPayReview = resetPayReview;

async function parsePayroll(file){
  const XLSX = await loadXlsx();
  REG = REG || await import('./pay-check.js?v=20261231a');   // مقارنة الشيت بالسجل قبل الرفع (31-12)
  const wb = XLSX.read(new Uint8Array(await file.arrayBuffer()),{type:'array'});
  const tabs = [], skipped = [], recs = [], codeTabs = new Map();
  wb.SheetNames.forEach(name=>{
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[name],{defval:''});
    const hasCode = rows.length && Object.keys(rows[0]).some(k=>salKey(k)==='كود الموظف');
    if(!hasCode){ skipped.push(name); return; }
    const t = {name, count:0, P:0, M:0, net:0, methods:{}, diffs:[], unknown:new Map()};
    rows.forEach(r=>{
      const code = String(salGet(r,'كود الموظف')).trim();
      if(!code) return;
      const nid0 = String(salGet(r,'الرقم القومى')||salGet(r,'الرقم القومي')||salGet(r,'البطاقة')).trim();
      const nid = REG.cleanNid(nid0) || nid0;   // أرقام عربي أو رقم إكسيل ← 14 رقم؛ اللي مش مقروء بيفضل زي ما هو والمقارنة بتنبّه عليه
      const s = salTotals(r);
      t.count++; t.P+=s.P; t.M+=s.M; t.net+=s.net;
      const m = salPayGroup(salGet(r,'طريقة القبض'));
      t.methods[m] = (t.methods[m]||0) + s.net;
      const d = s.P - s.M - s.net;
      if(Math.abs(d) >= SAL_TOL) t.diffs.push({code, name:String(salGet(r,'الاسم')).trim(), calc:s.P-s.M, net:s.net, d});
      Object.keys(r).forEach(k=>{ if(!salIsKnown(k) && salNum(r[k])!==0) t.unknown.set(salKey(k),(t.unknown.get(salKey(k))||0)+1); });
      if(!codeTabs.has(code)) codeTabs.set(code,[]);
      codeTabs.get(code).push(name);
      recs.push({code, nid, data:{...r, _tab:name}});
    });
    if(t.count) tabs.push(t); else skipped.push(name);
  });
  const dups = [...codeTabs.entries()].filter(([,v])=>v.length>1).map(([code,v])=>({code, tabs:v}));
  return {tabs, skipped, recs, dups};
}

async function reviewSheet(){
  const file = document.getElementById('admin-excel').files[0];
  const errEl = document.getElementById('upload-error');
  document.getElementById('upload-success').style.display='none'; errEl.style.display='none';
  if(!file){document.getElementById('upload-error-msg').textContent='اختار ملف إكسيل الأول';errEl.style.display='block';return;}
  const btn = document.getElementById('review-btn');
  btn.innerHTML='<span class="spinner"></span> جاري المراجعة...'; btn.disabled=true;
  try{
    const p = await parsePayroll(file);
    if(!p.recs.length) throw new Error('مفيش ولا سطر فيه «كود الموظف» في أي تابة');
    payParsed = p;
    // الأرقام إنجليزي (عشان تتنسخ وتتطرح في الإكسيل)، ودوسة على أي مبلغ بتنسخه رقم صافي من غير فواصل
    const money=v=>'<span class="pv-n" dir="ltr" data-v="'+(Number(v)||0).toFixed(2)+'" title="دوس للنسخ">'
      +(Number(v)||0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})+'<i class="pv-cp">⧉</i></span>';
    const cnt=v=>Number(v).toLocaleString('en-US');
    const td='padding:6px 8px;border-bottom:1px solid #eee;text-align:right;', th=td+'background:#f5f5f0;font-weight:500;';
    let h='<style>.pv-n{cursor:pointer;border-radius:5px;padding:1px 3px;margin:0 -3px;font-variant-numeric:tabular-nums;white-space:nowrap;}'
      +'.pv-n:hover,.pv-n.pv-hl{background:#eef6f0;}.pv-cp{font-style:normal;font-size:12px;color:#767676;margin-inline-start:3px;}'
      +'.pv-toast{display:block;font-size:12px;color:#1e7a4a;font-weight:500;}</style>';
    h+='<div style="border:1px solid #e5e5e5;border-radius:10px;padding:12px;margin-bottom:12px;font-size:13px;">';
    h+='<div class="info-box" style="margin-bottom:8px;">علّم على الشركات اللي هترفعها دلوقتي. كشوف الشركات التانية ومدة ظهورها مش هيتغيّروا.</div>';
    h+='<p style="font-weight:500;margin-bottom:8px;">مراجعة الشيت — '+cnt(p.tabs.length)+' تابة، '+cnt(p.recs.length)+' كشف <span style="font-size:12px;color:#6b6b6b;font-weight:400;">· دوس على أي رقم ينسخه</span></p>';
    // كل تابة كارت لوحده: الاسم والعدد، وتحتهم المستحقات / الخصومات / الصافي
    const cell=(l,v,st)=>'<div style="flex:1;min-width:0;"><span style="display:block;font-size:12px;color:#6b6b6b;">'+l+'</span><b style="font-size:13px;'+(st||'')+'">'+v+'</b></div>';
    p.tabs.forEach(t=>{
      h+='<div style="border-top:1px solid #eee;padding:8px 0;">';
      h+='<div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:4px;"><label style="display:flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" class="pv-pick" value="'+esc(t.name)+'" style="width:18px;height:18px;accent-color:#c0392b;"><b style="font-size:14px;">'+esc(t.name)+(t.diffs.length?' <span style="color:#a32d2d;">⚠</span>':'')+'</b></label><span style="font-size:12px;color:#6b6b6b;">'+cnt(t.count)+' كشف</span></div>';
      h+='<div style="display:flex;gap:8px;">'+cell('المستحقات',money(t.P))+cell('الخصومات',money(t.M),'color:#a32d2d;')+cell('الصافي',money(t.net),'color:#1e7a4a;')+'</div>';
      const ms=Object.entries(t.methods);
      if(ms.length>1){
        h+='<div style="margin-top:6px;background:#fafaf7;border-radius:6px;padding:4px 8px;">';
        ms.sort((x,y)=>y[1]-x[1]).forEach(([m,v])=>{ h+='<div style="display:flex;justify-content:space-between;font-size:12px;color:#666;padding:2px 0;"><span dir="auto">'+esc(m)+'</span><b style="font-weight:500;">'+money(v)+'</b></div>'; });
        h+='</div>';
      }
      h+='</div>';
    });

    h+='<div id="pv-reg" aria-live="polite" style="border-top:1px solid #eee;padding-top:10px;"></div>';
    const diffs = p.tabs.flatMap(t=>t.diffs.map(d=>({...d, tab:t.name})));
    if(diffs.length){
      h+='<div class="error-box" style="display:block;margin-top:10px;"><b>'+cnt(diffs.length)+' كشف الجمع فيه مش مساوي الصافي</b> (المستحقات − الخصومات ≠ صافي المرتب):';
      h+='<div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;font-size:12px;margin-top:6px;"><tr>'+['التابة','الكود','الاسم','الجمع','الصافي','الفرق'].map(x=>'<th style="text-align:right;padding:3px 4px;">'+x+'</th>').join('')+'</tr>';
      diffs.forEach(d=>{ h+='<tr><td style="padding:3px 4px;">'+esc(d.tab)+'</td><td style="padding:3px 4px;">'+esc(d.code)+'</td><td style="padding:3px 4px;">'+esc(d.name)+'</td><td style="padding:3px 4px;">'+money(d.calc)+'</td><td style="padding:3px 4px;">'+money(d.net)+'</td><td style="padding:3px 4px;font-weight:600;">'+money(d.d)+'</td></tr>'; });
      h+='</table></div></div>';
    } else {
      h+='<div class="success-box" style="display:block;margin-top:10px;">كل الكشوف الجمع فيها مساوي الصافي (فرق أقل من جنيه).</div>';
    }

    const unk = new Map();
    p.tabs.forEach(t=>t.unknown.forEach((n,k)=>unk.set(k,(unk.get(k)||0)+n)));
    if(unk.size){
      h+='<div class="error-box" style="display:block;margin-top:10px;"><b>أعمدة جديدة مش هتظهر للعامل</b> ومش داخلة في الجمع: '
        +[...unk.entries()].map(([k,n])=>'«'+esc(k)+'» ('+cnt(n)+' صف)').join('، ')+'</div>';
    }
    if(p.dups.length){
      h+='<div class="info-box" style="margin-top:10px;margin-bottom:0;"><b>أكواد متكررة</b> — هتظهر للعامل كذا كشف: '
        +p.dups.map(d=>esc(d.code)+' ('+d.tabs.map(esc).join('، ')+')').join(' · ')+'</div>';
    }
    if(p.skipped.length){
      h+='<p style="font-size:12px;color:#6b6b6b;margin-top:8px;">تابات اتسابت (مفيهاش «كود الموظف»): '+p.skipped.map(esc).join('، ')+'</p>';
    }
    h+='</div>';
    const box = document.getElementById('pay-review');
    box.innerHTML = h; box.style.display='block';
    box.onclick = e => { const n = e.target.closest('.pv-n'); if(n) copyNumber(n); if(e.target.closest('#pv-again')) checkRegister(p, pickLbl); };
    btn.style.display='none';
    const up = document.getElementById('upload-btn');
    up.style.display='block';
    const pickLbl = () => {
      const k = [...box.querySelectorAll('.pv-pick:checked')].map(x=>x.value);
      const warnT = new Set([...diffs.map(d=>d.tab), ...p.tabs.filter(t=>t.unknown.size).map(t=>t.name)]);
      const wait = payReg?.state === 'wait', regWarn = payReg?.state === 'fail' || (payReg?.state === 'ok' && REG.counts(payReg.res, k).all > 0);
      up.disabled = !k.length || wait;
      up.textContent = !k.length ? 'علّم على شركة واحدة على الأقل' : wait ? 'مستني المقارنة بالسجل...' : (regWarn || k.some(x=>warnT.has(x)) ? 'رفع رغم التنبيهات — ' : 'رفع ')+k.join('، ');
      showRegister(k);
    };
    box.onchange = pickLbl; checkRegister(p, pickLbl);
    document.getElementById('review-cancel').style.display='block';
  }catch(e){
    document.getElementById('upload-error-msg').textContent='خطأ: '+e.message;
    errEl.style.display='block';
  }
  btn.innerHTML='مراجعة الشيت قبل الرفع'; btn.disabled=false;
}
window.reviewSheet = reviewSheet;

// ===== مقارنة الشيت بالسجل (الفتحة 9 — محمود 31-12) =====
// السيرفر بيقارن (السجل مقفول على المحاسب) وبيرجّع الاختلافات. تنبيه بس: لو السيرفر مردّش الرفع بيفضل متاح بعد تأكيد.
const REG_WAIT_MS = 60000;
async function checkRegister(p, done){
  const me = payReg = { state: 'wait' };
  done();
  try{
    const u = auth.currentUser;
    if(!u) throw new Error('انتهت الجلسة — ادخل تاني');
    const ref = await freshRead('payroll', ()=>addDoc(collection(db,'admin_tasks'), { type: 'pay_check', code: '', rows: REG.payload(p.recs),
      requested_by: u.uid, requested_email: actorEmail(u), status: 'pending', created_at: serverTimestamp() }));
    const r = await waitTask(ref, null, REG_WAIT_MS);
    if(r.status === 'timeout') throw new Error('السيرفر مردّش');
    if(r.status !== 'done' || !r.secret) throw new Error(r.message || 'حصل خطأ في السيرفر');
    Object.assign(me, { state: 'ok', res: JSON.parse(r.secret) });
  }catch(e){ Object.assign(me, { state: 'fail', msg: e?.code === 'permission-denied' ? 'مش مسموح للحساب ده' : (e?.message || String(e)) }); }
  if(payReg === me && payParsed === p) done();   // لو اتلغت أو اتراجع ملف تاني في النص: النتيجة القديمة ماتظهرش
}
function showRegister(picked){
  const el = document.getElementById('pv-reg'); if(!el || !payReg) return;
  const open = new Map([...el.querySelectorAll('details[data-reg]')].map(d=>[d.dataset.reg, d.open]));   // اللي فتحه أو قفله بيفضل
  let h = '<p style="font-weight:500;">المقارنة بالسجل</p>';
  if(payReg.state === 'wait') h += '<div class="info-box" style="margin:8px 0 0;"><span class="spinner" style="border-color:rgba(0,0,0,.15);border-top-color:#185fa5;"></span> السيرفر بيقارن الأكواد والأرقام القومية...</div>';
  else if(payReg.state === 'fail') h += '<div class="error-box" style="display:block;margin:8px 0 0;"><b>المقارنة بالسجل ماتمتش:</b> '+esc(payReg.msg)
    +'<button type="button" class="btn-secondary" id="pv-again" style="margin-top:8px;">قارن تاني</button></div>';
  else if(!picked.length) h += '<p style="font-size:12px;color:#6b6b6b;margin-top:4px;">علّم على الشركة وهتظهر مقارنتها هنا.</p>';
  else {
    const names = new Map(); payParsed.recs.forEach(r=>{ const n = String(salGet(r.data,'الاسم')).trim(), k = r.data._tab+'|'+r.code; names.set(k+'|'+REG.cleanNid(r.nid), n); if(!names.has(k)) names.set(k, n); });
    h += REG.html(payReg.res, picked, (t, c, nid)=>names.get(t+'|'+c+'|'+(nid||'')) ?? names.get(t+'|'+c) ?? '', esc, dTxt);
  }
  el.innerHTML = h;
  el.querySelectorAll('details[data-reg]').forEach(d=>{ if(open.has(d.dataset.reg)) d.open = open.get(d.dataset.reg); });
}

// ===== مدة ظهور المرتب للعمال =====
// payroll_meta/current = { upload_id, days, visible_until }. بعد الميعاد العامل بيدخل عادي (البطاقة الطبية وبياناته وكلمة المرور)
// بس مكان المرتب بتظهر رسالة يكلم المشرف أو الـ HR. الأدمن والمحاسب والمشاهد بيشوفوا المرتب عادي في «عرض مرتب موظف».
const VIS_DOC = ()=>doc(db,'payroll_meta','current');
function payDays(){ const n = parseInt(document.getElementById('pay-days').value,10); return n>=1 && n<=60 ? n : 5; }
async function loadPayVis(){ try{ const s = await getDoc(VIS_DOC()); return s.exists() ? s.data() : null; }catch(e){ return null; } }
// مفيش ميعاد متسجّل (رفعة قبل الميزة دي) → المرتب ظاهر
function payHidden(meta){ const t = meta?.visible_until?.toDate?.(); return !!t && serverNow() > t.getTime(); }   // بساعة السيرفر (ب7)
// مدة الظهور لكل شركة (تابة): meta.tabs[اسم التابة] = { upload_id, days, visible_until }. التابة اللي مالهاش ميعاد بتاخد الميعاد العام القديم
const tabKey = n => String(n||'').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/\s+/g,' ').trim();
function tabVis(meta, tab){ return meta?.tabs?.[tabKey(tab)] || meta; }
function tabHidden(meta, tab){ return payHidden(tabVis(meta, tab)); }
// كشوف العامل: أحدث رفعة لكل شركة (تابة) — لأن كل شركة بتترفع في ميعادها
function latestPerTab(docs){
  const tabbed = docs.filter(d=>d.data().data?._tab);
  const use = tabbed.length ? tabbed : docs;   // كشوف قديمة من غير اسم تابة: بتتعرض بس لو مفيش غيرها
  const best = {};
  use.forEach(d=>{ const k = tabKey(d.data().data?._tab), u = d.data().upload_id || ''; if(!(k in best) || u > best[k]) best[k] = u; });
  return use.filter(d=>(d.data().upload_id || '') === best[tabKey(d.data().data?._tab)]).sort((a,b)=>a.id.localeCompare(b.id));
}
const visFmt = d => dTxt(d, {day: true, time: true});
async function showPayVis(){
  const box = document.getElementById('pay-vis'); if(!box) return;
  const [meta] = await Promise.all([loadPayVis(), serverClock]);
  const tabs = Object.entries(meta?.tabs || {}).filter(([,v])=>v?.visible_until?.toDate);
  if(!tabs.length && meta?.visible_until?.toDate) tabs.push(['', meta]);   // رفعة قديمة بميعاد واحد للكل
  if(!tabs.length){ box.style.display='none'; return; }
  box.innerHTML = '<b style="display:block;margin-bottom:4px;">مدة ظهور المرتب للعمال</b>' + tabs.sort((x,y)=>x[0].localeCompare(y[0])).map(([k,v])=>{
    const t = v.visible_until.toDate();
    const txt = (v.name || k || 'كل الشركات')+': '+(payHidden(v) ? 'مستخبي من '+visFmt(t) : 'ظاهر لحد '+visFmt(t));
    // و15: «تمديد» فاضل جنب الوقت (من غير ما ينزل سطر لوحده)، والكلام هو اللى بيلف
    return '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:nowrap;padding:3px 0;border-top:1px solid #e6edf3;"><span style="flex:1 1 auto;min-width:0;">'+esc(txt)+'</span>'
      +'<button class="btn-secondary" style="width:auto;flex:0 0 auto;min-height:34px;margin:0;padding:4px 12px;white-space:nowrap;" data-ext="'+esc(k)+'">تمديد</button></div>';
  }).join('');
  box.onclick = e => { const b = e.target.closest('[data-ext]'); if(b) extendPayVis(b.dataset.ext); };
  box.style.display='block';
}
async function extendPayVis(key){
  const meta = await loadPayVis();
  const cur0 = key ? meta?.tabs?.[key] : meta;
  const v = await askText('تمديد ظهور مرتب «'+(cur0?.name || key || 'كل الشركات')+'» للعمال كام يوم؟\n(من آخر الميعاد لو لسه ماخلصش، أو من دلوقتي لو خلص)', { value: '2', input: 'number', ok: 'مدّد' });
  if(v===null) return;
  const n = parseInt(v,10);
  if(!(n>=1 && n<=60)){ tell('اكتب عدد أيام من 1 لـ 60'); return; }
  const cur = cur0?.visible_until?.toDate?.()?.getTime() || 0;
  await serverClock;
  const until = Timestamp.fromDate(new Date(Math.max(serverNow(), cur) + n*864e5));
  try{
    await setDoc(VIS_DOC(), key ? { tabs: { [key]: { visible_until: until, extended_at: serverTimestamp() } } } : { visible_until: until, extended_at: serverTimestamp() }, { merge: true });
  }catch(e){
    tell('التمديد ماتسجلش: '+(e.code==='permission-denied'?'مش مسموح للحساب ده — لو اتكررت كلّم الإدارة.':e.message)); return;
  }
  showPayVis();
}
window.extendPayVis = extendPayVis;

// ===== رفع الشيت (بعد المراجعة) =====
async function uploadSheet(){
  const successEl = document.getElementById('upload-success');
  const errEl = document.getElementById('upload-error');
  const btn = document.getElementById('upload-btn');
  successEl.style.display='none'; errEl.style.display='none';
  if(!payParsed){ resetPayReview(); return; }
  const picked = [...document.querySelectorAll('#pay-review .pv-pick:checked')].map(x=>x.value);
  if(!picked.length){ tell('علّم على الشركات اللي هترفعها الأول'); return; }
  const pickedK = new Set(picked.map(tabKey)), allPicked = picked.length === payParsed.tabs.length;
  const pTabs = payParsed.tabs.filter(t=>pickedK.has(tabKey(t.name)));
  if(payReg?.state === 'wait') return;   // الزرار مقفول لحد ما المقارنة ترد
  const warn = pTabs.some(t=>t.diffs.length||t.unknown.size), reg = payReg?.state === 'ok' ? REG.counts(payReg.res, pTabs.map(t=>t.name)) : null;
  const regMsg = !reg ? 'المقارنة بالسجل ماتمتش، فمحدش راجع الأكواد والأرقام القومية.' : reg.all ? 'المقارنة بالسجل: '+REG.summary(reg)+'.' : '';
  if((warn || regMsg) && !await ask((regMsg ? regMsg+'\n' : '')+(warn ? 'فيه تنبيهات تانية في المراجعة.\n' : '')+'متأكد إنك عايز ترفع الشيت كده؟', { ok: "ارفع برضه" })) return;
  const btnLabel = btn.textContent;
  btn.innerHTML='<span class="spinner"></span> جاري الرفع...'; btn.disabled=true;
  document.getElementById('review-cancel').style.display='none';
  let ok = false;
  try{
    // الترتيب الآمن: الجديد يترفع كله الأول، وبعدين بس القديم يتمسح.
    // لو النت فصل في النص، الكشوف القديمة بتفضل زي ما هي والموظف ميلاقيش «مفيش كشف».
    // كل رفعة ليها upload_id، وصفحة الموظف بتعرض أحدث رفعة بس لو لقت القديم والجديد مع بعض.
    // رقم الرفعة بساعة السيرفر، ودايماً أكبر من أى رفعة قبلها (حتى لو اترفعت من جهاز ساعته كانت مقدّمة):
    // صفحة العامل بتعرض أحدث رقم، فلو الرقم الجديد طلع أصغر كان العامل ممكن يشوف الكشف القديم (ب7)
    await serverClock;
    const old = await freshRead('payroll', ()=>getDocs(collection(db,'payroll')));   // الـ IDs القديمة عشان نمسحها في الآخر
    const idOf = ms => new Date(ms).toISOString().replace(/\D/g,'').slice(0,14);
    const prevMax = old.docs.reduce((m,d)=>{ const u = String(d.data().upload_id || ''); return /^\d{14}$/.test(u) && u > m ? u : m; }, '');
    let uploadId = idOf(serverNow());
    if(prevMax && uploadId <= prevMax){
      const t = Date.UTC(+prevMax.slice(0,4), +prevMax.slice(4,6)-1, +prevMax.slice(6,8), +prevMax.slice(8,10), +prevMax.slice(10,12), +prevMax.slice(12,14));
      uploadId = idOf(t + 1000);
    }
    const recs = payParsed.recs.filter(x=>pickedK.has(tabKey(x.data._tab))).map((x,i)=>({ id: x.code+'_'+uploadId+'_'+String(i+1).padStart(5,'0'),
      data: { employee_code: x.code, national_id: x.nid, upload_id: uploadId, data: x.data } }));

    const BATCH = 400;                                      // حد Firestore للدفعة 500 عملية
    const written = [];
    try{
      for(let i=0; i<recs.length; i+=BATCH){
        const b = writeBatch(db);
        const part = recs.slice(i,i+BATCH);
        part.forEach(x=>b.set(doc(db,'payroll',x.id), x.data));
        await b.commit();
        written.push(...part.map(x=>x.id));
        btn.innerHTML='<span class="spinner"></span> جاري الرفع... '+written.length+'/'+recs.length;
      }
    }catch(e){
      // الرفع وقف في النص: نشيل اللي اترفع من الجديد، والقديم لسه سليم
      for(let i=0; i<written.length; i+=BATCH){
        const b = writeBatch(db); written.slice(i,i+BATCH).forEach(id=>b.delete(doc(db,'payroll',id)));
        try{ await b.commit(); }catch(_){}
      }
      throw new Error('الرفع ماكملش، والكشوف القديمة زي ما هي — جرّب تاني ('+e.message+')');
    }

    // الجديد اترفع كامل → نمسح القديم
    const newIds = new Set(recs.map(x=>x.id));
    // القديم اللي بيتمسح: كشوف الشركات المتعلّم عليها بس. الكشوف القديمة اللي مالهاش اسم تابة بتتمسح لو رفعت كل الشركات
    const oldIds = old.docs.filter(d=>{ const t = d.data().data?._tab; return t ? pickedK.has(tabKey(t)) : allPicked; }).map(d=>d.id).filter(id=>!newIds.has(id));
    let leftover = 0;
    for(let i=0; i<oldIds.length; i+=BATCH){
      const b = writeBatch(db); oldIds.slice(i,i+BATCH).forEach(id=>b.delete(doc(db,'payroll',id)));
      try{ await b.commit(); }catch(_){ leftover += Math.min(BATCH, oldIds.length-i); }
      btn.innerHTML='<span class="spinner"></span> بيمسح القديم... '+Math.min(i+BATCH,oldIds.length)+'/'+oldIds.length;
    }
    const count = recs.length;
    // مدة ظهور المرتب للعمال: من وقت الرفع، بالعدد اللي اتختار
    const days = payDays();
    let visMsg = ' ('+picked.join('، ')+') — ظاهر للعمال '+days+' يوم';
    try{
      const until = Timestamp.fromDate(new Date(serverNow()+days*864e5)), tabs = {};
      pTabs.forEach(t=>tabs[tabKey(t.name)] = { name: t.name, upload_id: uploadId, days, visible_until: until, set_at: serverTimestamp() });
      await setDoc(VIS_DOC(), { upload_id: uploadId, tabs }, { merge: true });
    }catch(e){
      visMsg = ' — بس مدة الظهور ماتسجلتش ('+(e.code==='permission-denied'?'مش مسموح للحساب ده — لو اتكررت كلّم الإدارة.':e.message)+')، فالمرتب هيفضل ظاهر لحد ما تمدّد';
    }
    // تقسيم الشرقية 1 / 2 للتقارير (sharqia_map/groups) بقى السيرفر بيكتبه من السجل الموحد (3-12) — رفع المرتبات مابيلمسوش
    showPayVis();
    document.getElementById('upload-success-msg').textContent='تم رفع '+count+' موظف بنجاح ✓' + visMsg
      + (leftover ? ' — بس '+leftover+' كشف قديم مااتمسحش (مش هيظهروا للموظفين). ارفع الشيت تاني وقت ما النت يبقى أحسن عشان يتمسحوا.' : '');
    successEl.style.display='block';
    ok = true;
    runSync(); // إنشاء حسابات الموظفين الجداد تلقائياً
  }catch(e){
    document.getElementById('upload-error-msg').textContent='خطأ: '+e.message;
    errEl.style.display='block';
  }
  btn.disabled=false;
  if(ok){ resetPayReview(true); }
  else { btn.textContent = btnLabel; document.getElementById('review-cancel').style.display='block'; }
}
window.uploadSheet = uploadSheet;

// ===== مسح البيانات =====
async function confirmClear(){
  // مسح كل الكشوف مالوش رجوع، والعمال كلهم مش هيشوفوا مرتب — لازم تكتب الكلمة بنفسك (مش دوسة بالغلط)
  const typed = await askText('هتمسح كشوف المرتبات كلها لكل الشركات، ومالهاش رجوع.\nللتأكيد اكتب: امسح الكل', { ok: "امسح الكل", danger: true, required: true });
  if(typed === null) return;
  if(typed.replace(/\s+/g,' ').trim() !== 'امسح الكل'){ tell('مااتمسحش حاجة — الكلمة مش مطابقة.'); return; }
  try{
    const snap = await freshRead('payroll', ()=>getDocs(collection(db,'payroll')));
    for(let i=0; i<snap.docs.length; i+=400){
      const b = writeBatch(db); snap.docs.slice(i,i+400).forEach(d=>b.delete(d.ref)); await b.commit();
    }
  }catch(e){
    if(e.code==='reauth-cancelled'){ tell('مااتمسحش حاجة — الباسورد مااتأكدش.'); return; }
    tell('المسح ماكملش: '+(e.code==='permission-denied'?'مش مسموح لحسابك':e.message)+'\nممكن يكون اتمسح جزء — دوس مسح تاني.'); return; }
  showPayVis().catch(()=>{});   // مدة ظهور المرتب تتحدث بعد المسح
  tell('تم مسح كل البيانات');
}
window.confirmClear = confirmClear;


// ===== طلبات برنامج السيرفر (worker.py) =====
// لوحة الإدارة بتسجّل الطلب في admin_tasks، والبرنامج على سيرفر الشركة بينفّذه
async function createTask(type, code){
  const u = auth.currentUser;
  if(!u) throw new Error('انتهت الجلسة — ادخل تاني');
  return await addDoc(collection(db,'admin_tasks'), {
    type, code: code || '',
    requested_by: u.uid, requested_email: actorEmail(u),
    status: 'pending', created_at: serverTimestamp()
  });
}

// طلب «غيّرت الباسورد المؤقت»: برقم ثابت (pw_<الحساب>_<علامة الريسيت>_<1..5>) بدل رقم عشوائى — الـ Rules بتقبل
// 5 محاولات بس لكل ريسيت، فحساب عامل مايقدرش يملا طابور السيرفر بآلاف الطلبات (أ9). ريسيت جديد = 5 محاولات جديدة
async function createPwChangedTask(code){
  const u = auth.currentUser;
  if(!u) throw new Error('انتهت الجلسة — ادخل تاني');
  const pt = (await u.getIdTokenResult()).claims.pw_temp;
  let denied = null;
  for(let i = 1; i <= 5; i++){
    const ref = doc(db, 'admin_tasks', `pw_${u.uid}_${pt}_${i}`);
    try{
      await setDoc(ref, { type: 'pw_changed', code: code || '', requested_by: u.uid, requested_email: actorEmail(u),
        status: 'pending', created_at: serverTimestamp() });
      return ref;
    }catch(e){ if(e && e.code==='permission-denied'){ denied = e; continue; } throw e; }   // المحاولة دى اتعملت قبل كده
  }
  const e = new Error('pw tries'); e.code = 'pw/tries'; console.warn('pw_changed slots used', denied); throw e;
}

function waitTask(ref, onWorking, timeoutMs){
  return new Promise(resolve=>{
    let finished = false, unsub = null;
    const finish = (r)=>{ if(finished) return; finished = true; clearTimeout(timer); if(unsub) unsub(); resolve(r); };
    const timer = setTimeout(()=>finish({status:'timeout'}), timeoutMs);
    unsub = onSnapshot(ref, snap=>{
      const d = snap.data();
      if(!d) return;
      if(d.status==='working' && onWorking) onWorking(d);
      if(d.status==='done' || d.status==='error') finish(d);
    }, err=>finish({status:'error', message:'مش قادر أتابع الطلب: '+err.message}));
  });
}

// كود الموظف زي ما المشرف بيكتبه: أرقام عربي ← إنجليزي، من غير مسافات، حروف كبيرة
function staffCode(v){
  return String(v||'').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/\s+/g,'').toUpperCase();
}
// الأكواد اللي نجربها بالترتيب: الكود زي ما اتكتب الأول (عمال الشرقية أكوادهم أرقام بس)،
// ولو أرقام بس ومنفعش، نجرب بـ T قدامه (باقي العمال T + مسلسل والمشرف ممكن ينسى الـ T)
function staffCodes(v){
  const c = staffCode(v);
  return /^\d{1,8}$/.test(c) ? [c, 'T' + c] : (c ? [c] : []);
}

// ===== إعادة تعيين باسورد موظف =====
async function resetEmployeePass(){
  const codes = staffCodes(document.getElementById('reset-code').value), code = codes[0];
  const successEl = document.getElementById('reset-success');
  const errEl = document.getElementById('reset-error');
  const btn = document.getElementById('reset-btn');
  const fail = (m)=>{ document.getElementById('reset-error-msg').textContent = m; errEl.style.display='block'; };
  successEl.style.display='none'; errEl.style.display='none';
  if(!code){ fail('من فضلك ادخل كود الموظف'); return; }
  btn.innerHTML='<span class="spinner" style="border-color:rgba(186,117,23,0.3);border-top-color:#ba7517;"></span> جاري...'; btn.disabled=true;
  try{
    // الـ Rules بترفض الطلب لو الكود مش تبع المشرف — نجرب الكود التاني (بـ T) قبل ما نقول مرفوض
    // والأدمن (مسموحله بأى كود): لو السيرفر مالقاش الكود في الرواتب وفيه كود تانى (1234 ← T1234) بيجربه (ب3)
    let r = null, denied = null;
    for(let i = 0; i < codes.length; i++){
      let ref;
      try{ ref = await createTask('reset', codes[i]); }
      catch(e){ if(e && e.code==='permission-denied'){ denied = e; continue; } throw e; }
      r = await waitTask(ref, null, 30000);
      if(r.status==='error' && i < codes.length-1 && /مش موجود في شيت الرواتب/.test(r.message || '')) continue;
      break;
    }
    if(!r) throw denied;
    if(r.status==='done'){
      document.getElementById('reset-success-msg').textContent = r.message;
      successEl.style.display='block';
      document.getElementById('reset-code').value='';
    } else if(r.status==='timeout'){
      fail('الطلب اتسجّل بس السيرفر مردّش لسه — هيتنفذ أول ما السيرفر يشتغل');
    } else {
      fail(r.message || 'حصل خطأ، حاول تاني');
    }
  }catch(e){ fail(e && e.code==='permission-denied' ? 'الموظف ده مش ضمن العمال المسموحلك بيهم' : 'خطأ: '+e.message); }
  btn.innerHTML='<i class="ti ti-refresh" style="font-size:15px;vertical-align:-2px;margin-left:4px;"></i>إعادة تعيين الباسورد'; btn.disabled=false;
}
window.resetEmployeePass = resetEmployeePass;

// ===== إنشاء حسابات الموظفين الجداد =====
async function runSync(){
  const el = document.getElementById('sync-status');
  const btn = document.getElementById('sync-btn');
  const show = (cls, m)=>{ el.className = cls; el.textContent = m; el.style.display='block'; };
  btn.disabled = true;
  show('info-box', 'جاري تسجيل طلب إنشاء الحسابات...');
  try{
    const ref = await createTask('sync');
    show('info-box', 'مستني السيرفر...');
    const r = await waitTask(ref, ()=>show('info-box','السيرفر بيعمل حسابات الموظفين الجداد...'), 180000);
    if(r.status==='done') show('success-box', r.message);
    else if(r.status==='timeout') show('error-box', 'الطلب اتسجّل بس السيرفر مردّش — الحسابات هتتعمل أول ما يشتغل');
    else show('error-box', r.message || 'حصل خطأ، حاول تاني');
  }catch(e){ show('error-box', 'خطأ: '+e.message); }
  btn.disabled = false;
}
window.runSync = runSync;

// ===== حالة السيرفر =====
let serverStatusUnsub = null, serverStatusTimer = null, lastServerData = null, fpAdmin = false, fpLocal = null;
function renderServerStatus(){
  const el = document.getElementById('server-status');
  const t = lastServerData && lastServerData.last_seen && lastServerData.last_seen.toDate ? lastServerData.last_seen.toDate() : null;
  const ageMin = t ? (Date.now() - t.getTime())/60000 : Infinity;
  if(ageMin <= 11){
    el.className = 'success-box'; el.style.display = 'block';
    el.textContent = 'السيرفر شغال ✓' + (fpAdmin && lastServerData.disk_changed && lastServerData.disk_changed.length ? ' — بس فيه ملفات اتنسخت ومحتاجة restart (شوف «ملفات السيرفر» تحت)' : '');
  } else {
    el.className = 'error-box'; el.style.display = 'block';
    el.textContent = 'السيرفر واقف' + (t ? ' — آخر ظهور: ' + dTxt(t, {time: true}) : '') + ' — طلبات الريسيت والحسابات هتستنى لحد ما يشتغل';
  }
}
function watchServerStatus(){
  if(serverStatusUnsub) return;
  serverStatusUnsub = onSnapshot(doc(db,'admin_tasks_status','server'), snap=>{
    lastServerData = snap.exists() ? snap.data() : null;
    renderServerStatus();
    if(fpAdmin) renderCodeFp();
  }, err=>{
    const el = document.getElementById('server-status');
    el.className = 'info-box'; el.textContent = 'مش قادر أقرا حالة السيرفر';
    console.error('server status error:', err);
  });
  serverStatusTimer = setInterval(renderServerStatus, 60000);
}
// ===== بصمة ملفات السيرفر (ت3، للأدمن) =====
// worker.py بيكتب مع النبضة بصمة (SHA-256) كل ملف .py شغال في البرنامج. هنا بنعرضها، ولو الأدمن اختار فولدر server
// اللي في «الشغال دلوقتي» بنحسب بصمة ملفاته في المتصفح (crypto.subtle — مفيش أي ملف بيترفع) ونقارن.
const fpEl = (tag, text, style) => { const e = document.createElement(tag); if(text != null) e.textContent = text; if(style) e.style.cssText = style; return e; };
const fpSize = n => n >= 1024 ? (n/1024).toFixed(1) + ' KB' : n + ' بايت';
const fpStale = () => { const t = lastServerData && lastServerData.last_seen && lastServerData.last_seen.toDate ? lastServerData.last_seen.toDate() : null; return !t || (Date.now() - t.getTime())/60000 > 11; };
function renderCodeFp(){
  const info = document.getElementById('fp-info'), badge = document.getElementById('fp-badge');
  if(!info) return;
  info.replaceChildren(); badge.textContent = '';
  const d = lastServerData, files = d && Array.isArray(d.files) ? d.files : null;
  if(!files || !files.length){
    info.textContent = d && d.fp_error ? 'السيرفر شغال بس حصل خطأ وهو بيحسب بصمة ملفاته — شوف الـ log على السيرفر.'
      : 'السيرفر لسه ماكتبش بصمة ملفاته — محتاج worker.py الجديد و restart للبرنامج.';
    renderFpCompare(); return;
  }
  const st = d.started_at && d.started_at.toDate ? d.started_at.toDate() : null;
  if(fpStale()) info.append(fpEl('p', '⚠ السيرفر واقف — دي آخر بصمة كتبها قبل ما يقف.', 'background:#fbeaea;color:#c0392b;border-radius:8px;padding:8px 10px;margin-bottom:6px;'));
  info.append(fpEl('p', 'البرنامج اشتغل: ' + (st ? dTxt(st, {time: true}) : '—') + ' — ' + files.length + ' ملف شغال (البصمة بتتحدث كل 5 دقايق)', 'margin-bottom:6px;'));
  const changed = Array.isArray(d.disk_changed) ? d.disk_changed : [];
  if(changed.length){
    info.append(fpEl('p', '⚠ الملفات دي اتغيّرت على السيرفر بعد ما البرنامج اشتغل، والبرنامج لسه شغال بالقديم: ' + changed.join('، ') + ' — اعمل restart للـ Task «theama worker».',
      'background:#fdf3e1;color:#8a5a00;border-radius:8px;padding:8px 10px;margin-bottom:6px;'));
    badge.textContent = '— محتاج restart'; badge.style.color = '#8a5a00';
  }
  const ul = fpEl('ul', null, 'list-style:none;padding:0;margin:0;direction:ltr;text-align:left;font-family:monospace;font-size:12px;color:#444;');
  files.forEach(f => ul.append(fpEl('li', String(f.name) + '  ' + String(f.sha || '').slice(0, 12) + '  ' + fpSize(+f.size || 0))));
  info.append(ul);
  renderFpCompare();
}
async function compareServerFiles(){
  const inp = document.getElementById('fp-folder'), out = document.getElementById('fp-result');
  const picked = [...(inp.files || [])].filter(f => /\.py$/i.test(f.name) && f.size <= 5 * 1024 * 1024).slice(0, 300);
  if(!picked.length){ fpLocal = null; out.textContent = 'مفيش ملفات .py في الفولدر ده — اختار فولدر server اللي جوه «الشغال دلوقتي».'; out.style.color = '#c0392b'; return; }
  out.textContent = 'بحسب البصمة...'; out.style.color = '#555';
  const byName = Object.create(null);
  try{
    for(const f of picked){
      const buf = await crypto.subtle.digest('SHA-256', await f.arrayBuffer());
      const sha = [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
      const key = f.name.toLowerCase();
      (byName[key] = byName[key] || []).push({ sha, size: f.size, path: f.webkitRelativePath || f.name });
    }
  }catch(e){ fpLocal = null; out.textContent = 'مش قادر أقرا الملفات: ' + e.message; out.style.color = '#c0392b'; return; }
  fpLocal = byName;
  inp.value = '';   // عشان لو اختار نفس الفولدر تاني بعد ما يعدّل فيه، المقارنة تتعمل من جديد
  renderFpCompare();
}
window.compareServerFiles = compareServerFiles;
function renderFpCompare(){
  const out = document.getElementById('fp-result');
  if(!out || !fpLocal) return;
  out.replaceChildren(); out.style.color = '';
  const files = lastServerData && Array.isArray(lastServerData.files) ? lastServerData.files : [];
  if(!files.length){ out.textContent = 'مفيش بصمة من السيرفر لسه عشان أقارن بيها.'; return; }
  const ul = fpEl('ul', null, 'list-style:none;padding:0;margin:0;');
  let bad = 0;
  for(const f of files){
    const mine = fpLocal[String(f.name).toLowerCase()] || [];
    let txt, color;
    if(!mine.length){ txt = '⚠ ' + f.name + ' — مش موجود في الفولدر اللي اخترته'; color = '#8a5a00'; bad++; }
    else if(mine.length > 1){ txt = '⚠ ' + f.name + ' — متكرر في الفولدر (' + mine.map(m => m.path).join('، ') + ') — اختار فولدر server نفسه'; color = '#8a5a00'; bad++; }
    else if(mine[0].sha === f.sha){ txt = '✓ ' + f.name + ' — نفس الملف'; color = '#3b6d11'; }
    else { txt = '✗ ' + f.name + ' — مختلف (عندك ' + fpSize(mine[0].size) + '، وعلى السيرفر ' + fpSize(+f.size || 0) + ')'; color = '#c0392b'; bad++; }
    ul.append(fpEl('li', txt, 'color:' + color + ';margin-bottom:3px;'));
  }
  const running = new Set(files.map(f => String(f.name).toLowerCase()));
  const extra = Object.keys(fpLocal).filter(n => !running.has(n)).map(n => fpLocal[n][0].path.split('/').pop()).sort();
  const changed = Array.isArray(lastServerData.disk_changed) ? lastServerData.disk_changed : [];
  const warn = !bad && (changed.length || fpStale());
  out.append(fpEl('p', bad ? ('فيه ' + bad + ' من ' + files.length + ' ملف مش زي «الشغال دلوقتي»')
      : 'ملفات البرنامج (.py) اللي شغالة زي «الشغال دلوقتي» ✓' + (changed.length ? ' — بس فيه ملفات اتغيّرت على السيرفر ومستنية restart (فوق)' : '') + (fpStale() ? ' — بس السيرفر واقف دلوقتي' : ''),
    'font-weight:500;margin-bottom:6px;color:' + (bad ? '#c0392b' : warn ? '#8a5a00' : '#3b6d11') + ';'), ul);
  if(extra.length) out.append(fpEl('p', 'في الفولدر ومش شغالين في البرنامج (سكريبتات بتتشغل بإيدك): ' + extra.join('، '), 'color:#767676;font-size:12px;margin-top:6px;'));
}
function stopServerStatus(){
  if(serverStatusUnsub){ serverStatusUnsub(); serverStatusUnsub = null; }
  if(serverStatusTimer){ clearInterval(serverStatusTimer); serverStatusTimer = null; }
}

// ===== دخول الموظف (Firebase Auth) =====
// كشف راتب العامل: أحدث رفعة لكل شركة، وبترتيبها في الشيت. الشركة اللي مدة ظهورها خلصت كشفها مش بيظهر.
// بيرجّع null لو مفيش كشف.
async function loadMyPayroll(myCode){
  const snap = await getDocs(query(collection(db,'payroll'), where('employee_code','==',myCode)));
  if(snap.empty) return null;
  const docs = latestPerTab(snap.docs);
  const [meta] = await Promise.all([loadPayVis(), serverClock]);
  const shown = docs.filter(d=>!tabHidden(meta, d.data().data?._tab));
  return { rows: (shown.length ? shown : docs).map(d=>d.data().data), nationalId: docs[0].data().national_id, payHidden: !shown.length };
}

async function doLogin(){
  // الكود بأرقام عربي أو حروف small بيتحول (نفس اللي بيحصل في بحث المشرف)
  const code = staffCode(document.getElementById('emp-code').value);
  const pass = document.getElementById('emp-pass').value.trim();
  const errEl = document.getElementById('login-error');
  const msgEl = document.getElementById('login-error-msg');
  const btn = document.getElementById('login-btn');
  if(btn.disabled) return;   // Enter مرتين بسرعة مايبدأش دخولين في نفس الوقت
  const fail = (m)=>{ msgEl.textContent = m; errEl.style.display='block'; };
  const resetBtn = ()=>{ btn.innerHTML='دخول <i class="ti ti-arrow-left" style="font-size:16px;vertical-align:-2px;margin-right:4px;"></i>'; btn.disabled=false; };
  errEl.style.display='none';
  if(!code||!pass){ fail('من فضلك ادخل الكود وكلمة المرور'); return; }
  btn.innerHTML='<span class="spinner"></span> جاري التحقق...'; btn.disabled=true;
  try{
    // 1) التحقق من الكود والباسورد على Firebase نفسه
    // لو كلمة المرور فيها أرقام عربي (الرقم القومي من كيبورد عربي) ومنفعتش زي ما هي، نجرّبها بأرقام إنجليزي
    const passEn = pass.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
    let usedPass = pass;
    try{
      try{ await signInWithEmailAndPassword(auth, code+'@'+EMP_EMAIL_DOMAIN, pass); }
      catch(e1){
        const c1 = e1.code || '';
        if(passEn === pass || c1==='auth/too-many-requests' || c1==='auth/network-request-failed') throw e1;
        await signInWithEmailAndPassword(auth, code+'@'+EMP_EMAIL_DOMAIN, passEn); usedPass = passEn;
      }
    }catch(e){
      const c = e.code || '';
      if(c==='auth/too-many-requests') fail('محاولات غلط كتير — استنى شوية وجرّب تاني');
      else if(c==='auth/network-request-failed') fail('خطأ في الاتصال، حاول تاني');
      // اللى مشى (30-11): السيرفر بيقفل حسابه أول ما يتسجل «مشى» في السجل
      else if(c==='auth/user-disabled') fail('الحساب ده اتقفل لأنك مسجل إنك سبت الشغل — لو ده غلط كلّم المشرف بتاعك');
      else fail('كود الموظف أو كلمة المرور غلط');
      resetBtn(); return;
    }
    // الكود الحقيقي = uid الحساب (مش اللي اتكتب)، عشان لو اتكتب بحروف small الدخول بينجح والـ Rules بتقارن بالـ uid
    const myCode = auth.currentUser.uid;
    // 2) باسورد مؤقت (بعد ريسيت أو حساب جديد): السيرفر حاطط على الحساب علامة pw_temp، والـ Rules قافلة المرتب
    //    والكارنيه لحد ما يغيّره — فبيروح على شاشة تغيير الباسورد على طول من غير ما يقرا حاجة
    let claims = {};
    try{ claims = (await auth.currentUser.getIdTokenResult()).claims || {}; }catch(e){}
    if(claims.pw_temp != null){
      loggedUser = {code: myCode, rows: [], nationalId: null, pwTemp: true, loginPass: usedPass};
      showScreen('set-pass-screen');
      resetBtn(); return;
    }
    // 3) كشف الراتب بتاعه بس
    const mine = await loadMyPayroll(myCode);
    if(!mine){
      await signOut(auth);
      fail('مفيش كشف راتب متسجّل على الكود ده حالياً');
      resetBtn(); return;
    }
    loggedUser = {code: myCode, ...mine};
    const nationalId = mine.nationalId;

    // 4) لو داخل بالرقم القومي (حساب قديم من غير العلامة) — لازم يغيّره
    if(usedPass === nationalId){
      showScreen('set-pass-screen');
    } else {
      await proceedAfterAuth();
    }
  }catch(e){
    console.error('login error:', e);
    fail('خطأ في الاتصال، حاول تاني');
  }
  resetBtn();
}
window.doLogin = doLogin;

// ===== إنشاء باسورد جديد (بعد الدخول بالرقم القومي) =====
async function doSetPass(){
  const p1 = document.getElementById('new-pass1').value.trim();
  const p2 = document.getElementById('new-pass2').value.trim();
  const errEl = document.getElementById('setpass-error');
  const msgEl = document.getElementById('setpass-error-msg');
  const fail = (m)=>{ msgEl.textContent = m; errEl.style.display='block'; };
  errEl.style.display='none';
  if(!p1||!p2){ fail('من فضلك ادخل كلمة المرور وكررها'); return; }
  if(p1.length<6){ fail('كلمة المرور لازم تكون 6 أحرف على الأقل'); return; }
  if(p1!==p2){ fail('كلمة المرور مش متطابقة'); return; }
  if(loggedUser && (p1===loggedUser.nationalId || p1===loggedUser.loginPass)){ fail('متستخدمش الرقم القومي — اختار كلمة مرور تانية'); return; }
  { const w = weakPass(p1, loggedUser?.code); if(w){ fail(w); return; } }
  if(!auth.currentUser){ fail('انتهت الجلسة — اخرج وادخل تاني'); return; }
  const btn = document.getElementById('setpass-btn');
  if(btn.disabled) return;
  const back = document.getElementById('setpass-back');
  const resetSetBtn = ()=>{ btn.innerHTML='حفظ كلمة المرور <i class="ti ti-check" style="font-size:16px;vertical-align:-2px;margin-right:4px;"></i>'; btn.disabled=false; if(back) back.disabled=false; };
  btn.innerHTML='<span class="spinner"></span> جاري الحفظ...'; btn.disabled=true; if(back) back.disabled=true;
  try{
    await updatePassword(auth.currentUser, p1);
    document.getElementById('new-pass1').value='';
    document.getElementById('new-pass2').value='';
    if(loggedUser?.pwTemp){
      // السيرفر بيتأكد إن الرقم القومي بطّل يفتح الحساب ويشيل العلامة، وبعدها المرتب يتفتح
      btn.innerHTML='<span class="spinner"></span> بنفتح حسابك...';
      const r = await waitTask(await createPwChangedTask(loggedUser.code), null, 90000);
      if(r.status!=='done'){
        await signOut(auth); loggedUser = null; showScreen('login-screen');
        const le = document.getElementById('login-error');
        document.getElementById('login-error-msg').textContent = r.status==='error' && r.message
          ? r.message : 'كلمة المرور الجديدة اتحفظت ✓ — الحساب بيتفتح، ادخل تاني بعد دقايق بكلمة المرور الجديدة.';
        le.style.display='block';
        resetSetBtn(); return;
      }
      await auth.currentUser.getIdToken(true);   // التوكن الجديد من غير العلامة
      const mine = await loadMyPayroll(loggedUser.code);
      if(!mine){
        // ب9: كلمة المرور اتغيّرت والحساب اتفتح، بس مفيش كشف مرتب للعامل لسه — كان بيرجع لشاشة الدخول من غير ولا كلمة
        await signOut(auth); loggedUser = null; showScreen('login-screen');
        document.getElementById('login-error-msg').textContent = 'كلمة المرور الجديدة اتحفظت ✓ — بس مفيش كشف مرتب متسجّل ليك لسه. ادخل تاني بكلمة المرور الجديدة لما يترفع.';
        document.getElementById('login-error').style.display = 'block';
        resetSetBtn(); return;
      }
      loggedUser = {code: loggedUser.code, ...mine};
    }
    await proceedAfterAuth();
  }catch(e){
    console.error('set password error:', e);
    fail(passErrorMsg(e));
  }
  resetSetBtn();
}
window.doSetPass = doSetPass;

// ===== تغيير الباسورد =====
async function doChangePass(){
  const p1 = document.getElementById('chg-pass1').value.trim();
  const p2 = document.getElementById('chg-pass2').value.trim();
  const errEl = document.getElementById('chgpass-error');
  const msgEl = document.getElementById('chgpass-error-msg');
  const fail = (m)=>{ msgEl.textContent = m; errEl.style.display='block'; };
  errEl.style.display='none';
  document.getElementById('chgpass-success').style.display='none';
  if(!p1||!p2){ fail('من فضلك ادخل كلمة المرور وكررها'); return; }
  if(p1.length<6){ fail('كلمة المرور لازم تكون 6 أحرف على الأقل'); return; }
  if(p1!==p2){ fail('كلمة المرور مش متطابقة'); return; }
  if(loggedUser && p1===loggedUser.nationalId){ fail('متستخدمش الرقم القومي — اختار كلمة مرور تانية'); return; }
  { const w = weakPass(p1, loggedUser?.code); if(w){ fail(w); return; } }
  if(!auth.currentUser){ fail('انتهت الجلسة — اخرج وادخل تاني'); return; }
  const btn = document.getElementById('chgpass-btn');
  btn.innerHTML='<span class="spinner"></span> جاري الحفظ...'; btn.disabled=true;
  try{
    await updatePassword(auth.currentUser, p1);
    document.getElementById('chgpass-success').style.display='block';
    document.getElementById('chg-pass1').value='';
    document.getElementById('chg-pass2').value='';
  }catch(e){
    console.error('change password error:', e);
    fail(passErrorMsg(e));
  }
  btn.innerHTML='حفظ'; btn.disabled=false;
}
window.doChangePass = doChangePass;

// ===== عرض الراتب (ديناميكي) =====
function renderSalary(src, viewOnly){
  src = src || loggedUser;
  // الملاحظة اللي تحت ممكن تكون اتخبت لعامل قبله على نفس الموبايل (مرتبه خلص وقت عرضه) — ترجع تظهر
  if(!viewOnly) document.getElementById('sv-note').style.display = '';
  // أعمدة الشيت مشتركة مع مراجعة الرفع (SAL_PLUS / SAL_MINUS / SAL_DAYS)
  const PLUS=SAL_PLUS, MINUS=SAL_MINUS, DAYS=SAL_DAYS;
  const BAD=['غياب','جزاء','توقف'];
  const get=salGet;
  const num=salNum;
  // نسبة الحافز في الشيت كسر (0.6) → ٦٠٪ ؛ لو مكتوبة رقم أكبر من 1 (60) بتتعرض زي ما هي
  const pct=v=>{const n=num(v); if(!n) return ''; const p=n<=1?n*100:n; return (Number.isInteger(p)?p:+p.toFixed(2)).toLocaleString('en-US')+'%';};
  const clean=v=>{const t=String(v==null?'':v).trim();return (t&&t!=='nan'&&t!=='NaN'&&t!=='undefined')?t:'';};
  const money=v=>num(v).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});   // أرقام إنجليزي في كل البوابة
  const count=v=>{const n=num(v);return (Number.isInteger(n)?n:+n.toFixed(2)).toLocaleString('en-US');};
  // فترة الكشف (جاية من الشيت): أرقام إنجليزي، وكل تاريخ معزول عشان مايتقلبش بعد «الى»
  const ar=s=>String(s).replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/\d+(?:[-\/]\d+)+/g,m=>'\u2066'+m+'\u2069');

  const rows = src.rows;
  const r0 = rows[0];
  document.getElementById('emp-name-display').textContent = clean(get(r0,'الاسم'))||'الموظف';
  const info=[src.code];
  ['الوظيفة','نوع الوظيفة','الفرع \\ المصنع','طريقة القبض'].forEach(c=>{const v=clean(get(r0,c));if(v&&!info.includes(v))info.push(v);});
  document.getElementById('emp-meta-display').textContent = info.join('  |  ');

  const container = document.getElementById('months-container');
  container.innerHTML='';

  // مدة ظهور المرتب خلصت: العامل بيشوف اسمه وأزراره بس، ومكان المرتب رسالة
  if(!viewOnly && src.payHidden){
    document.getElementById('sv-note').style.display='none';
    container.innerHTML='<div class="sv-sum sv-first sv-closed"><div class="sv-ic"><i class="ti ti-calendar-check"></i></div><h3>شكراً على تعبك الشهر ده</h3>'
      +'<p>كشف المرتب خلص وقت عرضه.<br>نشوفك على خير مع مرتب الشهر الجاي.</p><small>مرتب الشهر الجاي هيظهر هنا أول ما يتنزل</small></div>'
      +'<div class="sv-acts"><button data-call="openMedicalCard"><i class="ti ti-id"></i>الكارنيه الطبي</button><button data-call="openRequestForm"><i class="ti ti-user"></i>بياناتي</button><button data-call="showScreen" data-args="change-pass-screen"><i class="ti ti-lock"></i>كلمة المرور</button></div>';
    return;
  }

  rows.forEach((row,idx)=>{
    // أي بند مش صفر بيظهر (حتى لو بالسالب — تسوية مثلاً)، والمجاميع من نفس دالة مراجعة الرفع عشان تطابق الصافي
    const plus=PLUS.map(c=>[c,num(get(row,c))]).filter(x=>x[1]!==0);
    const minus=MINUS.map(c=>[c,num(get(row,c))]).filter(x=>x[1]!==0);
    const days=DAYS.map(([c,l])=>[l,num(get(row,c))]).filter(x=>x[1]>0);
    const {P, M}=salTotals(row);
    const net=salNet(row);
    const period=clean(get(row,'فترة القبض'));
    const job=clean(get(row,'الوظيفة'));

    let h='';
    if(idx>0) h+='<p class="sv-sep">كشف '+(idx+1)+'</p>';
    h+='<div class="sv-sum'+(idx===0?' sv-first':'')+'">';
    if(period) h+='<p class="sv-per">'+esc(ar(period))+'</p>';
    if(rows.length>1&&job) h+='<p class="sv-job">'+esc(job)+'</p>';
    h+='<p class="sv-netl">صافي المرتب</p><p class="sv-net">'+money(net)+'<small>جنيه</small></p>';
    h+='<div class="sv-split"><div><span>المستحقات</span><b>'+money(P)+'</b></div><div class="sv-m"><span>الخصومات</span><b>'+money(M)+'</b></div></div>';
    h+='</div>';
    if(idx===0 && !viewOnly){
      h+='<div class="sv-acts"><button data-call="openMedicalCard"><i class="ti ti-id"></i>الكارنيه الطبي</button><button data-call="openRequestForm"><i class="ti ti-user"></i>بياناتي</button><button data-call="showScreen" data-args="change-pass-screen"><i class="ti ti-lock"></i>كلمة المرور</button></div>';
    }
    if(days.length){
      h+='<div class="sv-sec"><h2>أيام الشهر</h2><div class="sv-chips">';
      days.forEach(([l,v])=>{const bad=BAD.some(b=>l.includes(b));h+='<div class="sv-chip'+(bad?' sv-bad':'')+'"><b>'+count(v)+'</b><span>'+esc(l)+'</span></div>';});
      h+='</div></div>';
    }
    if(plus.length){
      h+='<div class="sv-sec"><h2>المستحقات <span>'+money(P)+'</span></h2>';
      const ip=pct(get(row,'نسبة الحافز'));
      plus.forEach(([l,v])=>{const lbl=(l==='قيمة الحافز'&&ip)?l+' ('+ip+')':l;h+='<div class="sv-li"><span>'+esc(lbl)+'</span><b>'+money(v)+'</b></div>';});
      h+='</div>';
    }
    if(minus.length){
      h+='<div class="sv-sec sv-minus"><h2>الخصومات <span>'+money(M)+'</span></h2>';
      minus.forEach(([l,v])=>{h+='<div class="sv-li"><span>'+esc(l)+'</span><b>'+money(v)+'</b></div>';});
      h+='</div>';
    }
    const wrap=document.createElement('div');
    wrap.innerHTML=h;
    container.appendChild(wrap);
  });
}

// ===== عرض مرتب موظف (الأدمن والمشاهد والمحاسب، والمشرف والإقليمي عن طريق السيرفر) — نفس شاشة الموظف بالظبط، من غير أزرار الموظف =====
let staffView = false;
async function lookupSalary(){
  const code = staffCode(document.getElementById('search-sal-code').value);
  const errEl = document.getElementById('search-sal-error');
  const msgEl = document.getElementById('search-sal-error-msg');
  const btn = document.getElementById('search-sal-btn');
  const okEl = document.getElementById('search-sal-ok');
  if(btn.disabled) return;   // Enter مرتين بسرعة مايبدأش بحثين
  const fail = m=>{ msgEl.textContent = m; errEl.style.display = 'block'; };
  errEl.style.display = 'none'; okEl.style.display = 'none';
  if(!code){ fail('ادخل كود الموظف'); return; }
  btn.disabled = true;
  let sup = false, shownCode = code;
  try{
    sup = ((await auth.currentUser.getIdTokenResult()).claims || {}).role === 'supervisor';
    let rows;
    if(sup){
      // المشرف والإقليمي: طلب للسيرفر (بيتأكد إن العامل من مواقعه وبيعدّ الحد اليومي) والمرتب بيرجع في الطلب نفسه
      const r = await salaryByServer(code);
      if(r.status === 'timeout'){ fail('الطلب اتسجّل بس السيرفر مردّش لسه — جرّب تانى بعد شوية'); return; }
      if(r.status !== 'done'){ fail(r.message || 'حصل خطأ، حاول تاني'); return; }
      try{ rows = JSON.parse(r.secret || '[]'); }catch(e){ rows = []; }
      if(!rows.length){ fail('مفيش كشف راتب متسجّل على الكود ده حالياً'); return; }
      shownCode = r.code || code;
      document.getElementById('search-sal-ok-msg').textContent = r.message || '';
      okEl.style.display = r.message ? 'block' : 'none';
    } else {
      // أرقام بس (2001): الكود زى ما هو الأول (الشرقية أكوادها أرقام)، ولو مفيش نجرب T2001 (ب3)
      let snap = null;
      for(const c of staffCodes(code)){
        snap = await freshRead('payroll', ()=>getDocs(query(collection(db,'payroll'), where('employee_code','==',c))));
        if(!snap.empty){ shownCode = c; break; }
      }
      if(!snap || snap.empty){ fail('مفيش كشف راتب متسجّل على الكود ده حالياً'); return; }
      // زي شاشة الموظف: أحدث رفعة لكل شركة، وبترتيبها في الشيت
      rows = latestPerTab(snap.docs).map(d=>d.data().data);
    }
    staffView = true;
    renderSalary({code: shownCode, rows}, true);
    document.getElementById('sv-out').textContent = 'رجوع';
    document.getElementById('sv-note').style.display = 'none';
    showScreen('salary-screen');
  }catch(e){
    console.error('salary lookup error:', e);
    fail(e && e.code==='reauth-cancelled' ? e.message : e && e.code==='permission-denied' ? (sup ? 'الموظف ده مش ضمن العمال المسموحلك بيهم' : 'الحساب ده مالوش صلاحية يشوف المرتبات') : 'خطأ في الاتصال، حاول تاني');
  }finally{ btn.disabled = false; }
}
window.lookupSalary = lookupSalary;

// طلب عرض مرتب من السيرفر (المشرف والإقليمي) — الـ Rules بتشترط الباسورد مكتوب من أقل من 12 ساعة
// والعامل من مواقعه؛ زي الريسيت: لو الكود بالشكل ده اترفض نجرب التاني (بـ T)
async function salaryByServer(code){
  const codes = staffCodes(code);
  let used = code;
  const ref = await freshRead('cards', async ()=>{
    let denied = null;
    for(const c of codes){
      try{ const r = await createTask('salary', c); used = c; return r; }
      catch(e){ if(e && e.code==='permission-denied'){ denied = e; continue; } throw e; }
    }
    throw denied;
  });
  return { ...(await waitTask(ref, null, 30000)), code: used };
}

// زرار الشاشة: للموظف = خروج، ولما الإدارة بتتفرج = رجوع للوحة
function svOut(){
  if(!staffView){ doLogout(); return; }
  staffView = false;
  document.getElementById('months-container').innerHTML = '';
  document.getElementById('sv-out').textContent = 'خروج';
  document.getElementById('sv-note').style.display = '';
  showScreen('admin-screen');
}
window.svOut = svOut;

async function doLogout(){
  loggedUser=null;
  reqMandatory=false;
  try{ await signOut(auth); }catch(e){ console.error('logout error:', e); }
  // تنضيف أي بيانات متعرضة (مهم لو الموبايل بيتشارك)
  document.getElementById('months-container').innerHTML='';
  document.getElementById('card-preview').innerHTML='';
  if(currentCardUrl){ URL.revokeObjectURL(currentCardUrl); currentCardUrl=null; }
  showScreen('login-screen');
  ['emp-code','emp-pass','new-pass1','new-pass2'].forEach(id=>document.getElementById(id).value='');
  document.getElementById('login-error').style.display='none';
  document.getElementById('setpass-error').style.display='none';
}
window.doLogout = doLogout;

// ===== عرض الكارنيه الطبي (PDF) على كل الأجهزة =====
// نوع الملف من أول بايتات الملف نفسه (مش من النوع المكتوب في المستند): PDF أو صورة بس.
// أي حاجة تانية (زي صفحة HTML) لو اتفتحت في تاب جديد كانت هتشتغل كأنها جزء من البوابة، فبتتعامل كملف للتحميل بس.
function cardType(stored, b){
  const at = (i, ...v) => v.every((x, k) => b[i + k] === x);
  if(b && b.length > 12){
    if(at(0, 0x25, 0x50, 0x44, 0x46)) return 'application/pdf';                       // %PDF
    if(at(0, 0xFF, 0xD8, 0xFF)) return 'image/jpeg';
    if(at(0, 0x89, 0x50, 0x4E, 0x47)) return 'image/png';
    if(at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return 'image/webp'; // RIFF....WEBP
    if(at(0, 0x47, 0x49, 0x46, 0x38)) return 'image/gif';
  }
  return 'application/octet-stream';
}
// متصفحات الموبايل مش بتعرض PDF جوه iframe (بتطلع زرار تحميل/فتح بس)،
// فبنرسم صفحات الـ PDF صور بـ pdf.js — تظهر على الموبايل والكمبيوتر، والعامل يقدر يضغط عليها مطوّلاً ويحفظها.
// pdf.js من البوابة نفسها (مش من CDN) — ومعاه pdf.worker.
// 3.11 محتاج متصفح من 2022 وطالع (كروم 98 / آيفون iOS 15.4). الأقدم منه (كروم 80–97 / iOS 13.4–15.3 — أقل من كده البوابة
// نفسها مابتشتغلش) بياخد 2.16 legacy، وكمان لو 3.11 مااشتغلش لأي سبب. الاتنين بنفس الحماية: isEvalSupported: false (تحت).
const PDFJS = [
  { base: 'vendor/pdfjs-3.11.174/', sri: 'sha384-OemFRmhjDZwhIKuUld0HJozkF2YErsgDaCL41trxGQZt4/WgnopJQqQl2DvDZ07Z' },
  { base: 'vendor/pdfjs-2.16.105-legacy/', sri: 'sha384-4yF691FhcjEHOIvMawLtG8eeSDQblQ75ikYitzluB+3JNiohBa6FWD27H1s/iBoP' },
];
// متصفح حديث كفاية لـ 3.11؟ (الحاجات دي نزلت مع نفس الجيل: كروم 98 / سفاري 15.4)
const modernJs = () => typeof Array.prototype.at === 'function' && typeof Object.hasOwn === 'function' && typeof window.structuredClone === 'function';
let pdfjsReady = null;
function loadPdfJsFrom(v){
  return new Promise((ok,fail)=>{
    const sc = document.createElement('script');
    sc.src = v.base+'pdf.min.js';
    sc.integrity = v.sri; sc.crossOrigin = 'anonymous';   // لو الملف اتغيّر مايشتغلش
    // ملف ماتقرّاش (متصفح قديم) بيخلّص تحميل من غير pdfjsLib
    sc.onload = ()=>{ if(!window.pdfjsLib){ fail(new Error('pdf.js')); return; }
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = v.base+'pdf.worker.min.js'; ok(window.pdfjsLib); };
    sc.onerror = ()=>fail(new Error('pdf.js مااتحمّلش'));
    document.head.appendChild(sc);
  });
}
function loadPdfJs(){
  if(window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
  if(!pdfjsReady) pdfjsReady = (modernJs() ? loadPdfJsFrom(PDFJS[0]).catch(()=>loadPdfJsFrom(PDFJS[1])) : loadPdfJsFrom(PDFJS[1]))
    .catch(e=>{ pdfjsReady = null; throw e; });
  return pdfjsReady;
}
async function renderCardPreview(preview, bytes, type, url){
  if(type.indexOf('pdf') === -1){
    preview.innerHTML = '<img src="'+url+'" style="width:100%;display:block;" alt="البطاقة الطبية"/>';
    return;
  }
  preview.innerHTML = '<p style="text-align:center;color:#6b6b6b;font-size:13px;padding:24px 0;"><span class="spinner" style="border-color:#ccc;border-top-color:#c0392b;"></span> جاري عرض البطاقة...</p>';
  try{
    const lib = await loadPdfJs();
    const pdf = await lib.getDocument({data: bytes.slice(), isEvalSupported: false}).promise;   // isEvalSupported: false = ملف PDF ملغّم مايقدرش يشغّل كود (ثغرة CVE-2024-4367 في pdf.js 3.x)
    const w = Math.max(preview.clientWidth || 360, 300);
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const imgs = [];
    for(let n=1; n<=Math.min(pdf.numPages, 10); n++){
      const page = await pdf.getPage(n);
      const vp0 = page.getViewport({scale:1});
      const vp = page.getViewport({scale: (w*dpr)/vp0.width});
      const cv = document.createElement('canvas');
      cv.width = Math.floor(vp.width); cv.height = Math.floor(vp.height);
      const ctx = cv.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0,0,cv.width,cv.height);
      await page.render({canvasContext: ctx, viewport: vp}).promise;
      imgs.push(cv.toDataURL('image/jpeg', 0.92));
      cv.width = cv.height = 0;
    }
    preview.innerHTML = imgs.map(src=>'<img src="'+src+'" style="width:100%;display:block;background:#fff;" alt="البطاقة الطبية"/>').join('<div style="height:6px;"></div>');
  }catch(e){
    console.error('card render error:', e);
    // لو pdf.js مااشتغلش (نت ضعيف مثلاً) نرجع للطريقة القديمة على الكمبيوتر، ورسالة واضحة على الموبايل
    preview.innerHTML = '<iframe src="'+url+'" style="width:100%;height:420px;border:none;"></iframe>'
      + '<p style="font-size:12px;color:#6b6b6b;padding:8px 10px;">لو البطاقة مش ظاهرة، دوس «تحميل البطاقة» تحت.</p>';
  }
}

// ===== البطاقة الطبية =====
let currentCardUrl = null;
let currentCardType = null;

async function openMedicalCard(){
  showScreen('card-screen');
  // لو البطاقة اتحمّلت قبل كده في نفس الجلسة، نعرضها من غير ما نقراها تاني
  if(currentCardUrl && document.getElementById('card-preview').innerHTML){
    document.getElementById('card-loading').style.display = 'none';
    document.getElementById('card-notfound').style.display = 'none';
    document.getElementById('card-content').style.display = 'block';
    return;
  }
  document.getElementById('card-loading').style.display = 'block';
  document.getElementById('card-notfound').style.display = 'none';
  document.getElementById('card-content').style.display = 'none';
  document.getElementById('card-preview').innerHTML = '';
  currentCardUrl = null;

  const r = loggedUser.rows[0];
  document.getElementById('card-emp-name').textContent = String(salGet(r,'الاسم')||'').trim() + ' — كود ' + loggedUser.code;

  try{
    const snap = await getDoc(doc(db,'medical_cards',loggedUser.code));
    document.getElementById('card-loading').style.display = 'none';

    if(!snap.exists()){
      // نرجّع النص الأصلي (لو اتغير قبل كده لرسالة الخطأ بسبب النت)
      document.querySelector('#card-notfound p').textContent = 'مفيش بطاقة طبية متسجّلة على الكود ده';
      document.getElementById('card-notfound').style.display = 'block';
      return;
    }

    const d = snap.data();
    const b64 = d.data;
    // نحوّل base64 لـ Blob ونعمل رابط مؤقت
    const byteChars = atob(b64);
    const bytes = new Uint8Array(byteChars.length);
    for(let i=0;i<byteChars.length;i++) bytes[i] = byteChars.charCodeAt(i);
    const type = cardType(d.contentType, bytes);
    currentCardType = type;
    const blob = new Blob([bytes], {type});
    currentCardUrl = URL.createObjectURL(blob);

    // معاينة
    const preview = document.getElementById('card-preview');
    document.getElementById('card-content').style.display = 'block';   // نظهر الكارت الأول عشان عرضه يتحسب صح
    await renderCardPreview(preview, bytes, type, currentCardUrl);
  }catch(e){
    document.getElementById('card-loading').style.display = 'none';
    document.getElementById('card-notfound').style.display = 'block';
    // اللى مشى (30-11): الـ Rules قافلة الكارنيه من يوم ما اتسجل «مشى» (المرتب لسه ظاهر لحد ما الحساب يتقفل)
    document.querySelector('#card-notfound p').textContent = (e && e.code === 'permission-denied')
      ? 'البطاقة الطبية اتقفلت لأنك مسجل إنك سبت الشغل — لو ده غلط كلّم المشرف بتاعك'
      : 'حصل خطأ أثناء تحميل البطاقة، حاول تاني';
    console.error('medical card error:', e);
  }
}
window.openMedicalCard = openMedicalCard;

function downloadMedicalCard(){
  if(!currentCardUrl) return;
  const ext = (currentCardType && currentCardType.indexOf('pdf')!==-1) ? 'pdf' : 'jpg';
  const a = document.createElement('a');
  a.href = currentCardUrl;
  a.download = 'البطاقة_الطبية_' + loggedUser.code + '.' + ext;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}
window.downloadMedicalCard = downloadMedicalCard;

function openCardNewTab(){
  if(currentCardUrl) window.open(currentCardUrl, '_blank');
}
window.openCardNewTab = openCardNewTab;

// ===== بعد تسجيل الدخول: نتأكد إن البيانات المطلوبة متملّية قبل عرض الشيت =====
async function proceedAfterAuth(){
  try{
    const snap = await getDoc(doc(db,'employee_requests',loggedUser.code));
    const d = snap.exists() ? snap.data() : null;
    loggedUser.request = d; // نحتفظ بيها عشان منقراهاش تاني
    if(!isValidRequest(d)){
      reqMandatory = true;
      await openRequestForm();
      return;
    }
  }catch(e){
    // لو حصل خطأ في القراءة، منقفلش عليه الشيت — نكمّل عادي
    console.error('check request error:', e);
  }
  reqMandatory = false;
  renderSalary();
  showScreen('salary-screen');
}

// ===== البيانات المطلوبة (شيت منفصل) =====
async function openRequestForm(){
  showScreen('request-screen');
  document.getElementById('req-error').style.display = 'none';
  document.getElementById('req-success').style.display = 'none';
  const r = loggedUser.rows[0];
  document.getElementById('req-emp-name').textContent = String(salGet(r,'الاسم')||'').trim() + ' — كود ' + loggedUser.code;

  // وضع إجباري (أول دخول قبل الشيت) مقابل وضع عادي (من داخل الشيت)
  const backBtn = document.getElementById('req-back-btn');
  const infoEl = document.getElementById('req-info-text');
  if(reqMandatory){
    backBtn.textContent = 'خروج';
    backBtn.setAttribute('data-call', 'doLogout'); backBtn.removeAttribute('data-args');
    if(infoEl) infoEl.textContent = 'من فضلك املأ البيانات دي الأول عشان تقدر تشوف شيت راتبك.';
  } else {
    backBtn.innerHTML = '<i class="ti ti-arrow-right" style="font-size:14px;"></i> رجوع للراتب';
    backBtn.setAttribute('data-call', 'showScreen'); backBtn.setAttribute('data-args', 'salary-screen');
    if(infoEl) infoEl.textContent = 'من فضلك اكتب البيانات دي بدقة، هنحتاجها في تجهيز مستلزماتك.';
  }

  // لو الموظف سجّل قبل كده، نجيب بياناته ونعرضها
  try{
    let d;
    if(loggedUser.request !== undefined){
      d = loggedUser.request; // متقرية قبل كده في نفس الجلسة
    } else {
      const snap = await getDoc(doc(db,'employee_requests',loggedUser.code));
      d = snap.exists() ? snap.data() : null;
      loggedUser.request = d;
    }
    if(isValidRequest(d)){
      document.getElementById('req-tshirt').value = d.tshirt;
      document.getElementById('req-shoe').value = d.shoe;
      document.getElementById('req-phone').value = d.phone;
    } else {
      // تسجيل قديم أو مفيش — الخانات تبدأ فاضية
      document.getElementById('req-tshirt').selectedIndex = 0;
      document.getElementById('req-shoe').selectedIndex = 0;
      document.getElementById('req-phone').value = '';
    }
  }catch(e){ console.error('load request error:', e); }
}
window.openRequestForm = openRequestForm;

async function saveRequest(){
  const tshirt = document.getElementById('req-tshirt').value.trim();
  const shoe = document.getElementById('req-shoe').value.trim();
  const phone = document.getElementById('req-phone').value.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/\s+/g,'');
  const errEl = document.getElementById('req-error');
  const okEl = document.getElementById('req-success');
  const btn = document.getElementById('req-save-btn');
  errEl.style.display = 'none';
  okEl.style.display = 'none';

  if(!tshirt || !shoe || !phone){
    document.getElementById('req-error-msg').textContent = 'من فضلك املأ كل الخانات';
    errEl.style.display = 'block';
    return;
  }
  if(!TSHIRT_SIZES.includes(tshirt) || !SHOE_SIZES.includes(shoe)){
    document.getElementById('req-error-msg').textContent = 'من فضلك اختار المقاس من القائمة';
    errEl.style.display = 'block';
    return;
  }
  if(!/^01\d{9}$/.test(phone)){
    document.getElementById('req-error-msg').textContent = 'رقم الموبايل غلط — لازم 11 رقم يبدأ بـ 01';
    errEl.style.display = 'block';
    return;
  }

  btn.disabled = true;
  const oldTxt = btn.innerHTML;   // innerHTML عشان الأيقونة ماتضيعش بعد أول مرة
  btn.textContent = 'جاري الحفظ...';
  try{
    const r = loggedUser.rows[0];
    const reqData = {
      code: loggedUser.code,
      name: String(salGet(r,'الاسم')||'').trim(),
      tshirt, shoe, phone,
      form_v: REQ_FORM_VERSION,
      updated_at: new Date().toISOString()
    };
    await setDoc(doc(db,'employee_requests',loggedUser.code), reqData);
    loggedUser.request = reqData;
    okEl.style.display = 'block';
    if(reqMandatory){
      reqMandatory = false;
      renderSalary();
      showScreen('salary-screen');
    }
  }catch(e){
    document.getElementById('req-error-msg').textContent = 'حصل خطأ أثناء الحفظ، حاول تاني';
    errEl.style.display = 'block';
    console.error('save request error:', e);
  }finally{
    btn.disabled = false;
    btn.innerHTML = oldTxt;
  }
}
window.saveRequest = saveRequest;

// ===== تصدير بيانات الموظفين المطلوبة (للأدمن) =====
async function exportRequests(){
  const errEl = document.getElementById('req-export-error');
  const countEl = document.getElementById('req-export-count');
  const btn = document.getElementById('req-export-btn');
  errEl.style.display = 'none';
  btn.disabled = true;
  const oldTxt = btn.innerHTML;   // innerHTML عشان الأيقونة ماتضيعش بعد أول مرة
  btn.textContent = 'جاري التحميل...';
  try{
    const snap = await getDocs(collection(db,'employee_requests'));
    const rows = [];
    let oldCount = 0;
    snap.forEach(docSnap=>{
      const d = docSnap.data();
      if(!isValidRequest(d)){ oldCount++; return; }
      rows.push({
        'كود الموظف': d.code || docSnap.id,
        'الاسم': d.name || '',
        'مقاس التيشرت': d.tshirt || '',
        'مقاس الحذاء': d.shoe || '',
        'رقم التليفون': d.phone || '',
        'آخر تحديث': d.updated_at ? dTxt(new Date(d.updated_at), {time: true}) : ''
      });
    });

    if(rows.length === 0){
      document.getElementById('req-export-error-msg').textContent = 'مفيش أي بيانات متسجّلة بالفورم الجديد لسه';
      errEl.style.display = 'block';
      return;
    }

    const XLSX = await loadXlsx();
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'بيانات الموظفين');
    const d0 = new Date(), today = d0.getFullYear()+'-'+String(d0.getMonth()+1).padStart(2,'0')+'-'+String(d0.getDate()).padStart(2,'0');   // تاريخ مصر (مش UTC)
    XLSX.writeFile(wb, 'بيانات_الموظفين_المطلوبة_' + today + '.xlsx');
    countEl.textContent = 'تم تحميل ' + rows.length + ' موظف.' + (oldCount ? ' (' + oldCount + ' تسجيل قديم مش متحسب)' : '');
  }catch(e){
    document.getElementById('req-export-error-msg').textContent = 'حصل خطأ أثناء التحميل، حاول تاني';
    errEl.style.display = 'block';
    console.error('export requests error:', e);
  }finally{
    btn.disabled = false;
    btn.innerHTML = oldTxt;
  }
}
window.exportRequests = exportRequests;

// ===== بحث عن كارنيه طبي (أدمن + مشرف) =====
let adminCardUrl = null;
let adminCardType = null;
let adminCardCode = '';
// الرقم القومى ← الكود: الأدمن من فهرس الأرقام القومية (employee_index/nids)،
// والباقيين من كشوف المواقع اللي حسابهم يقدر يقراها (نفس الـ Rules — من غير أي تعديل فيها)
const SHARQIA_ROSTER = 'الشرقية للدخان';
let cardRosters = null;   // {رقم قومى: كود} — بيتحمّل مرة واحدة لكل دخول
async function codeFromNid(nid){
  const claims = (await auth.currentUser.getIdTokenResult()).claims || {};
  const role = claims.role, sites = Array.isArray(claims.sites) && claims.sites.length ? claims.sites : null;
  if(role === 'admin'){
    try{ const s = await getDoc(doc(db,'employee_index','nids')); const c = s.exists() ? (s.data().map||{})[nid] : ''; if(c) return String(c); }
    catch(e){ console.warn('nids index:', e); }
  }
  if(!cardRosters || cardRosters.uid !== auth.currentUser.uid){
    let list;
    if(role === 'supervisor') list = sites || [SHARQIA_ROSTER];          // مشرف بمواقع، أو حساب الشرقية المشترك
    else list = sites || [...SUP_SITES, SHARQIA_ROSTER];                 // أدمن / HR / مشاهد
    const map = {};
    await Promise.all(list.map(async site=>{
      try{ const r = await getDoc(doc(db,'rosters',site)); (r.exists() ? r.data().workers||[] : []).forEach(w=>{ if(w.nid && w.code) map[String(w.nid)] = String(w.code); }); }
      catch(e){}   // موقع مش مسموح للحساب ده — نعدّيه
    }));
    cardRosters = { uid: auth.currentUser.uid, map };
  }
  return cardRosters.map[nid] || '';
}
async function searchMedicalCard(){
  const raw = staffCode(document.getElementById('search-card-code').value);
  const isNid = /^[23]\d{13}$/.test(raw);
  let codes = isNid ? [] : staffCodes(raw), code = codes[0];
  const errEl = document.getElementById('search-card-error');
  const loading = document.getElementById('search-card-loading');
  const result = document.getElementById('search-card-result');
  errEl.style.display = 'none';
  result.style.display = 'none';
  if(!isNid && !code){
    document.getElementById('search-card-error-msg').textContent = 'ادخل كود الموظف أو الرقم القومى';
    errEl.style.display = 'block';
    return;
  }
  loading.style.display = 'block';
  if(isNid){
    try{ code = await codeFromNid(raw); }catch(e){ code = ''; console.error('nid lookup:', e); }
    if(!code){
      loading.style.display = 'none';
      document.getElementById('search-card-error-msg').textContent = 'الرقم القومى ده مش موجود في كشوف العمال المسموحلك بيهم — جرّب بالكود';
      errEl.style.display = 'block';
      return;
    }
    codes = [code];
  }
  if(adminCardUrl){ URL.revokeObjectURL(adminCardUrl); adminCardUrl = null; }
  adminCardCode = '';
  try{
    // نجرب الكود زي ما اتكتب الأول، ولو مرفوض أو مش موجود نجرب بـ T (ب3: الأدمن والـ HR كانوا بيقفوا عند الأول)
    // الأدمن والمشاهد والـ HR والمشرف: الباسورد لازم يكون مكتوب من أقل من 12 ساعة (freshRead بتطلبه وتكمل)
    const snap = await freshRead('cards', async ()=>{
      let found = null, denied = null, allowed = false;
      for(const c of codes){
        try{ const s = await getDoc(doc(db,'medical_cards',c)); allowed = true; if(s.exists()){ found = s; adminCardCode = c; break; } }
        catch(e){ if(e && e.code==='permission-denied'){ denied = e; continue; } throw e; }
      }
      if(!found && !allowed && denied) throw denied;
      return found;
    });
    loading.style.display = 'none';
    if(!snap){
      document.getElementById('search-card-error-msg').textContent = 'مفيش كارنيه مسجّل للكود ده';
      errEl.style.display = 'block';
      return;
    }
    const d = snap.data();
    const byteChars = atob(d.data);
    const bytes = new Uint8Array(byteChars.length);
    for(let i=0;i<byteChars.length;i++) bytes[i] = byteChars.charCodeAt(i);
    const type = cardType(d.contentType, bytes);
    adminCardType = type;
    const blob = new Blob([bytes], {type});
    adminCardUrl = URL.createObjectURL(blob);
    const preview = document.getElementById('search-card-preview');
    result.style.display = 'block';
    await renderCardPreview(preview, bytes, type, adminCardUrl);
  }catch(e){
    loading.style.display = 'none';
    document.getElementById('search-card-error-msg').textContent = (e && e.code==='reauth-cancelled') ? e.message : (e && e.code==='permission-denied') ? 'الكارنيه ده لعامل مش ضمن العمال المسموحلك بيهم' : 'حصل خطأ أثناء التحميل، حاول تاني';
    errEl.style.display = 'block';
    console.error('search card error:', e);
  }
}
window.searchMedicalCard = searchMedicalCard;

function openAdminCardNewTab(){
  if(adminCardUrl) window.open(adminCardUrl, '_blank');
}
window.openAdminCardNewTab = openAdminCardNewTab;

function downloadAdminCard(){
  if(!adminCardUrl) return;
  const ext = (adminCardType && adminCardType.indexOf('pdf') !== -1) ? 'pdf' : 'jpg';
  const code = adminCardCode || 'card';
  const a = document.createElement('a');
  a.href = adminCardUrl;
  a.download = 'card_' + code + '.' + ext;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}
window.downloadAdminCard = downloadAdminCard;


// Enter keys
// Enter في كلمة المرور = «دخول» (الفورم بيدوس الزرار لوحده)
document.getElementById('emp-code').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();document.getElementById('emp-pass').focus();}});
document.getElementById('new-pass2').addEventListener('keydown',e=>{if(e.key==='Enter')doSetPass();});
document.getElementById('search-sal-code').addEventListener('keydown',e=>{if(e.key==='Enter')lookupSalary();});
// الصفحة خلصت تحميل: نشيل رسالة «لحظة» لو لسه ظاهرة
document.getElementById('boot-toast')?.remove();
