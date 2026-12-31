// pay-check.js — مقارنة شيت المرتبات بالسجل قبل الرفع (الفتحة 9 — محمود 31-12): من غير Firebase، فبتتجرب لوحدها في node.
// السجل مقفول على المحاسب، فالمقارنة نفسها على السيرفر (pay_check.py). هنا: تجهيز اللي بيتبعت، وعرض اللي رجع للشركات المتعلّم عليها بس.
// كله تنبيه، مفيش حاجة بتمنع الرفع (قرار محمود 31-12).

// 14 رقم أو "" لو ناقص أو مش مقروء — نفس clean_nid في pay_check.py (لازم يفضلوا زي بعض).
// الإكسيل ممكن يبعته رقم أو أرقام عربي، أو مقرّب (2.99E+13 / 29901010100000): المقرّب أرقامه الأخيرة ضاعت، ومفيش رقم قومي آخره 5 أصفار
export function cleanNid(v) {
  const s = String(v ?? '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
    .replace(/[\s\u200e\u200f\u202a-\u202e'\-]/g, '').replace(/\.0+$/, '');
  return /^[23]\d{13}$/.test(s) && !s.endsWith('00000') ? s : '';
}

// اللي بيتبعت للسيرفر: أسامي التابات، و[رقم التابة، الكود، الرقم القومي] لكل كشف
export function payload(recs) {
  const tabs = [...new Set(recs.map(r => r.data._tab))], at = new Map(tabs.map((t, i) => [t, i]));
  return JSON.stringify({ tabs, rows: recs.map(r => [at.get(r.data._tab), r.code, String(r.nid ?? '')]) });
}

const KINDS = ['mismatch', 'unknown', 'missing', 'unread'];
// عدد التنبيهات في الشركات دي: { mismatch, unknown, missing, unread, all }
export function counts(res, picked) {
  const c = Object.fromEntries(KINDS.map(k => [k, picked.reduce((a, t) => a + (res?.tabs?.[t]?.['n_' + k] || 0), 0)]));
  c.all = KINDS.reduce((a, k) => a + c[k], 0); return c;
}
export function summary(c) {
  return [[c.mismatch, 'كشف رقمه القومي مختلف عن السجل'], [c.unknown, 'كود مش في السجل'], [c.missing, 'عامل شغال من غير كشف'], [c.unread, 'كشف رقمه القومي مااتقارنش']]
    .filter(x => x[0]).map(x => x[0].toLocaleString('en-US') + ' ' + x[1]).join('، ');
}

// sheetName(التابة، الكود) = الاسم المكتوب في الشيت. esc وdTxt من shared.js
export function html(res, picked, sheetName, esc, dTxt) {
  const n = v => Number(v).toLocaleString('en-US'), c = counts(res, picked), multi = picked.length > 1;
  const all = k => picked.flatMap(t => (res.tabs[t]?.[k] || []).map(x => ({ ...x, tab: t })));
  const nid = v => '<span dir="ltr">' + esc(v || '—') + '</span>';
  // كل حالة سطرين أو تلاتة ورا بعض (مش جدول): الكارت ضيق، والملاحظة المهمة كانت بتقع برّه الشاشة
  const item = (x, name, lines) => '<li style="padding:6px 0;border-top:1px solid rgba(0,0,0,.08);overflow-wrap:anywhere;"><b>' + esc(x.code) + '</b> — ' + (esc(name) || 'من غير اسم')
    + (multi ? ' <span style="font-size:12px;">(' + esc(x.tab) + ')</span>' : '') + lines.filter(Boolean).map(l => '<div style="font-size:12px;">' + l + '</div>').join('') + '</li>';
  const box = (k, cls, title, note, fn, open) => { const xs = all(k); return !c[k] ? '' : '<details class="' + cls + '" data-reg="' + k + '" style="display:block;margin:8px 0 0;"' + (open ? ' open' : '') + '>'
    + '<summary style="cursor:pointer;min-height:24px;"><b>' + n(c[k]) + ' ' + title + '</b></summary>' + (note ? '<div style="font-size:12px;margin:4px 0;">' + note + '</div>' : '')
    + '<ul style="list-style:none;margin:0;padding:0;">' + xs.map(fn).join('') + '</ul>' + (c[k] > xs.length ? '<div style="font-size:12px;">ظاهر أول ' + n(xs.length) + ' بس.</div>' : '') + '</details>'; };
  const own = x => x.own_code ? 'الرقم القومي ده في السجل بتاع <b>' + esc(x.own_code) + '</b> — ' + esc(x.own_name) : '';
  let h = box('mismatch', 'error-box', 'كشف رقمه القومي مختلف عن السجل', 'العامل بيشوف كشفه بالكود، فالكشف هيظهر لصاحب الكود في السجل.',
    x => item(x, sheetName(x.tab, x.code, x.nid), ['صاحب الكود في السجل: <b>' + esc(x.name) + '</b>', 'القومي في الشيت ' + nid(x.nid) + '، وفي السجل ' + nid(x.reg_nid), own(x)]), true);
  h += box('unknown', 'error-box', 'كود مش موجود في السجل', 'لو اترفع كده السيرفر هيعمل حساب للكود ده.',
    x => item(x, sheetName(x.tab, x.code, x.nid), ['القومي في الشيت ' + nid(x.nid),
      own(x) || (x.old_name !== undefined ? 'كود قديم خرج من السجل — ' + esc(x.old_name) + (x.old_same ? ' (نفس الرقم القومي)' : ' (الرقم القومي مختلف)') : '')]), true);
  h += box('missing', 'error-box', 'عامل شغال في السجل ومالوش كشف', '',
    x => item(x, x.name, [[x.job, x.site, x.type, x.hire && 'تعيين ' + dTxt(x.hire)].filter(Boolean).map(esc).join(' · '),
      x.as_code ? 'رقمه القومي مكتوب في الشيت قدام كود <b>' + esc(x.as_code) + '</b>' : '']), c.missing <= 15);
  h += box('unread', 'info-box', 'كشف رقمه القومي مااتقارنش', 'الرقم القومي ناقص أو مش مقروء، فقارن الاسمين بعينك.',
    x => item(x, sheetName(x.tab, x.code), ['صاحب الكود في السجل: <b>' + esc(x.name) + '</b>', 'الرقم القومي الناقص ' + (x.why === 'reg' ? 'في السجل' : 'في الشيت')]), c.unread <= 15);
  if (!c.all) h += '<div class="success-box" style="display:block;margin:8px 0 0;">كل الأكواد والأرقام القومية زي السجل، ومفيش عامل شغال من غير كشف.</div>';
  // اتقارن بإيه: عشان لو مجموعة مادخلتش المقارنة تبان
  const gs = picked.flatMap(t => (res.tabs[t]?.groups || []).map(g => ({ ...g, tab: t })));
  const none = picked.filter(t => !(res.tabs[t]?.groups || []).length);
  h += '<p style="font-size:12px;color:#6b6b6b;margin-top:8px;">' + (gs.length ? 'الشغالين اللي ليهم كشف: ' + gs.map(g => esc(g.name) + ' ' + n(g.has) + ' من ' + n(g.active)
    + (g.new ? ' (' + n(g.new) + ' اتعيّنوا بعد ' + esc(dTxt(g.end)) + ' ومش محسوبين)' : '')).join('، ') + '.' : '')
    + (none.length ? ' <b style="color:#a32d2d;">' + none.map(esc).join('، ') + ': ماعرفتش دي شركة مين في السجل، فالشغالين اللي من غير كشف مااتحسبوش.</b>' : '') + '</p>';
  if (res.absent?.length) h += '<p style="font-size:12px;color:#6b6b6b;margin-top:2px;">مالهمش تابة في الشيت ده: ' + res.absent.map(g => esc(g.name) + ' (' + n(g.active) + ')').join('، ') + '.</p>';
  return h;
}
