// device.js — أجهزة الأدمن المعتمدة (محمود 27-12). بيتحمّل لما حساب إدارة يكتب الباسورد بس (import وقت الحاجة)، مش مع صفحة العامل.
// كل متصفح ليه مفتاحين في IndexedDB مابيتصدّروش (extractable: false): توقيع + فك تشفير. الشرح في admin_devices.py على السيرفر.
// المرحلة 1: مفيش منع — أي حاجة تقع هنا (السيرفر واقف، النت، متصفح قديم) الدخول بيكمّل زي ما هو.
import { auth, db, collection, doc, setDoc, onSnapshot, serverTimestamp, signInWithCustomToken } from './shared.js?v=20261126a';

const TAG = "theama-device-v1", EC = { name: "ECDSA", namedCurve: "P-256" }, DH = { name: "ECDH", namedCurve: "P-256" };
const te = new TextEncoder();
const b64e = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const b64d = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));

// ===== المفاتيح =====
function idb(mode, fn) {
  return new Promise((ok, no) => {
    const o = indexedDB.open("theama-device", 1);
    o.onupgradeneeded = () => o.result.createObjectStore("k");
    o.onerror = () => no(o.error);
    o.onsuccess = () => {
      const t = o.result.transaction("k", mode), r = fn(t.objectStore("k"));
      t.oncomplete = () => { o.result.close(); ok(r.result); };
      t.onerror = t.onabort = () => { o.result.close(); no(t.error); };
    };
  });
}
async function keys(uid, make) {
  let k = await idb("readonly", s => s.get(uid));
  if (!k && make) {
    const s = await crypto.subtle.generateKey(EC, false, ["sign", "verify"]), e = await crypto.subtle.generateKey(DH, false, ["deriveBits"]);
    const fresh = { s: s.privateKey, e: e.privateKey, sp: await crypto.subtle.exportKey("raw", s.publicKey), ep: await crypto.subtle.exportKey("raw", e.publicKey) };
    // تابين مع بعض: add بتفشل لو التاني سبق، فبناخد اللي اتحفظ
    try { await idb("readwrite", st => st.add(fresh, uid)); } catch (err) {}
    k = await idb("readonly", s2 => s2.get(uid));
    try { await navigator.storage?.persist?.(); } catch (err) {}   // المتصفح مايمسحش المفتاح لما المساحة تقل
  }
  if (!k) return null;
  const both = new Uint8Array(130); both.set(new Uint8Array(k.sp), 0); both.set(new Uint8Array(k.ep), 65);
  const id = [...new Uint8Array(await crypto.subtle.digest("SHA-256", both))].map(x => x.toString(16).padStart(2, "0")).join("").slice(0, 40);
  return { ...k, id, code: shortCode(id) };
}
// الرقم القصير (6 أرقام) — نفس الحساب في admin_devices.py
export const shortCode = id => String(parseInt(id.slice(0, 12), 16) % 1000000).padStart(6, "0");
export async function thisDevice() { const u = auth.currentUser; try { return u ? await keys(u.uid, false) : null; } catch (e) { return null; } }

async function unseal(k, taskId, text) {
  const m = JSON.parse(text);
  const pub = await crypto.subtle.importKey("raw", b64d(m.p), DH, false, []);
  const bits = await crypto.subtle.deriveBits({ name: "ECDH", public: pub }, k.e, 256);
  const h = await crypto.subtle.importKey("raw", bits, "HKDF", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: te.encode(`${TAG}|${taskId}`) }, h, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64d(m.iv) }, key, b64d(m.c)));
}
function waitFor(ref, ms) {
  return new Promise(ok => {
    let un = null, over = false;
    const end = r => { if (over) return; over = true; clearTimeout(t); un?.(); ok(r); };
    const t = setTimeout(() => end({ status: "timeout" }), ms);
    un = onSnapshot(ref, s => { const d = s.data(); if (d && (d.status === "done" || d.status === "error")) end(d); }, e => end({ status: "error", message: e.message }));
    if (over) un();
  });
}

// بعد كتابة الباسورد على طول. بيرجّع { state, code }: active (الجلسة بقت من جهاز معتمد) · pending · revoked · none (مش أدمن) · fail
let RUN = null;
export function deviceLogin(ms = 15000) {
  if (!RUN) RUN = login(ms).catch(e => ({ state: "fail", message: e?.message || String(e) })).finally(() => { RUN = null; });
  return RUN;
}
async function login(ms) {
  const u = auth.currentUser, c = u ? (await u.getIdTokenResult()).claims || {} : {};
  if (c.role !== "admin") return { state: "none" };
  const k = await keys(u.uid, true), ref = doc(collection(db, "admin_tasks"));
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, k.s, te.encode(`${TAG}|${u.uid}|${ref.id}|${k.id}`));
  await Promise.race([
    setDoc(ref, { type: "device_login", code: k.id, requested_by: u.uid, status: "pending", created_at: serverTimestamp(),
      device: { sign: b64e(k.sp), enc: b64e(k.ep), sig: b64e(sig), ua: navigator.userAgent.slice(0, 300) } }),
    new Promise((_, no) => setTimeout(() => no(new Error("النت مقطوع")), ms))]);
  const r = await waitFor(ref, ms);
  if (r.status !== "done") return { state: "fail", code: k.code, message: r.status === "timeout" ? "السيرفر مردّش" : r.message };
  if (r.message !== "active") return { state: r.message, code: k.code };
  const token = await unseal(k, ref.id, r.secret);
  if (auth.currentUser?.uid !== u.uid) return { state: "fail", code: k.code, message: "الحساب خرج" };   // خرج أو غيّر الحساب وهو مستني
  await signInWithCustomToken(auth, token);
  return { state: "active", code: k.code };
}
