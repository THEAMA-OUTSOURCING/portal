// att-days.js — أيام الحضور المفتوحة لموقع كشوف مصورة: لسه ماترفعتش، أو مستنية مراجعة الإقليمي، أو رجعت للمشرف يعدّلها.
// نفس الحساب في «تسجيل الحضور» (أيام مستنياك) و«اعتماد الحضور» (الأيام المتأخرة) والإيميل اليومي (daily_report.py — LATE_LOOKBACK).
// 31-12-2026: كان بيبص على آخر 9 أيام بس، فاليوم اللي ماترفعش كان بيختفي من كل العدادات بعدها.
export const WINDOW_DAYS = 35;   // WINDOW_DAYS في الإيميل
const pad = n => String(n).padStart(2, "0");
const ymd = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
export const winStart = (now = new Date()) => ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - WINDOW_DAYS));
const ms = t => t?.toMillis ? t.toMillis() : t?.seconds != null ? t.seconds * 1000 : null;
// رجع للمشرف («رجّعه للمشرف») ولسه ماأكدوش تاني
export function isBack(d) {
  if (d?.status !== "confirmed" || !d.reopened_at) return false;
  const back = ms(d.reopened_at), conf = ms(d.confirmed_at);
  return back == null || conf == null || conf <= back;
}
// days = { "2026-12-20": يوم الحضور }، hol = العطلات الرسمية، from = أول يوم في اللي اتقرا (لو أقصر من النافذة)
// بيرجّع [{ date, state: none (ماترفعش) / wait (مستني الإقليمي) / back (رجع للمشرف), due: عدّى ميعاده (9 الصبح بعد يومين) }]
// الجمعة مابتتحسبش للموقع اللي مابيشتغلش فيها، ولا العطلة الرسمية (لو محدش رفعها)، ولا الأيام اللي قبل أول يوم حضور للموقع في الفترة.
export function openDays(days, hol = {}, now = new Date(), from = winStart(now)) {
  const dates = Object.keys(days).filter(k => k >= from).sort(), out = [];
  if (!dates.some(k => days[k].source !== "excel")) return out;   // موقع مابيرفعش كشوف مصورة في الفترة
  const fri = dates.some(k => new Date(k + "T00:00:00").getDay() === 5);
  const [y, m, d0] = (dates[0] > from ? dates[0] : from).split("-").map(Number), today = ymd(now);
  for (let d = new Date(y, m - 1, d0); ymd(d) <= today; d.setDate(d.getDate() + 1)) {
    const date = ymd(d), x = days[date], st = x?.status;
    if (st === "reviewed" || st === "approved") continue;
    if (!x && (date === today || (d.getDay() === 5 && !fri) || hol[date])) continue;   // النهارده لسه ماخلصش
    const due = now > new Date(d.getFullYear(), d.getMonth(), d.getDate() + 2, 9);
    out.push({ date, state: isBack(x) ? "back" : st === "confirmed" ? "wait" : "none", due });
  }
  return out;
}
