/**
 * CITS Attendance - Cloudflare Worker + D1 (normalized schema)
 * Tables: trainees, attendance, registrations, holidays, users, otp, links
 */

import { ADMIN_HTML, ADMIN_CSS, ADMIN_JS } from "./admin-ui.js";

const IST = "Asia/Kolkata";

const DEFAULT_HOLIDAYS = [
  { date: "2026-08-26", name: "Id-e-Milad" },
  { date: "2026-09-04", name: "Janmashtami" },
  { date: "2026-09-14", name: "Ganesh Chaturthi" },
  { date: "2026-10-02", name: "Mahatma Gandhi Jayanti" },
  { date: "2026-10-20", name: "Dussehra (Vijayadashami)" },
  { date: "2026-11-08", name: "Diwali (Deepavali)" },
  { date: "2026-11-24", name: "Guru Nanak Jayanti" },
  { date: "2026-12-25", name: "Christmas Day" },
  { date: "2027-01-26", name: "Republic Day" },
  { date: "2027-03-10", name: "Id-ul-Fitr (Ramzan Id)" },
  { date: "2027-03-23", name: "Holi" },
  { date: "2027-03-26", name: "Good Friday" },
  { date: "2027-04-15", name: "Ram Navami" },
  { date: "2027-04-19", name: "Mahavir Jayanti" },
  { date: "2027-05-17", name: "Id-ul-Zuha (Bakri Id)" },
  { date: "2027-05-20", name: "Buddha Purnima" },
  { date: "2027-06-16", name: "Muharram" }
];

function todayIso() {
  return new Date().toLocaleDateString("en-CA", { timeZone: IST });
}

const DEFAULT_SITE_ORIGIN = "https://ritesh04-ai.github.io";

/* Origin allowlist per request - koi mutable global state nahi (race-free) */
function allowedOrigins(env) {
  const set = new Set([DEFAULT_SITE_ORIGIN]);
  if (env.SITE_URL) {
    try { set.add(new URL(String(env.SITE_URL)).origin); }
    catch (e) {
      const t = String(env.SITE_URL).replace(/\/+$/, "");
      if (t) set.add(t);
    }
  }
  /* localhost sirf explicit opt-in par (production me band) */
  if (String(env.ALLOW_LOCALHOST || "") === "true") {
    set.add("http://localhost:8000");
    set.add("http://127.0.0.1:8000");
  }
  return set;
}

function requestOrigin(request, env) {
  const o = request.headers.get("Origin");
  if (!o) return null;
  return allowedOrigins(env).has(o) ? o : null;
}

function corsHeaders(origin) {
  const h = {
    "Vary": "Origin",
    "Access-Control-Allow-Headers": "Content-Type, X-Auth-Token, Authorization",
    "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS"
  };
  if (origin) h["Access-Control-Allow-Origin"] = origin;
  return h;
}

function withCors(res, origin) {
  const headers = new Headers(res.headers);
  headers.set("Vary", "Origin");
  if (origin) headers.set("Access-Control-Allow-Origin", origin);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: headers });
}

function secHeaders() {
  return {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "geolocation=(), microphone=(), camera=()",
    "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
    "Cache-Control": "no-store"
  };
}

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: Object.assign({ "Content-Type": "application/json" }, secHeaders())
  });
}

function html(body, csp, extra) {
  const headers = Object.assign({ "Content-Type": "text/html; charset=utf-8" }, secHeaders(), extra || {});
  if (csp) headers["Content-Security-Policy"] = csp;
  return new Response(body, { headers: headers });
}

/* ---------- admin UI: Worker-served, secret path only (not on public GitHub Pages) ---------- */
const ADMIN_UI_CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";

function adminUiHeaders(contentType) {
  return Object.assign({ "Content-Type": contentType, "X-Robots-Tag": "noindex, nofollow, noarchive" }, secHeaders());
}

/* Admin panel sirf /admin/<ADMIN_PATH>/ par milta hai (ADMIN_PATH Worker secret hai).
   ADMIN_PATH set na ho ya path galat ho to 404 - page ka existence bhi reveal nahi hota. */
function adminUiRoute(request, env, url) {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const secret = String(env.ADMIN_PATH || "").trim();
  if (!secret) return null;
  const base = "/admin/" + secret;
  const path = url.pathname;
  if (safeEqual(path, base)) {
    return new Response(null, { status: 302, headers: { "Location": base + "/", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
  }
  if (safeEqual(path, base + "/")) {
    return html(ADMIN_HTML, ADMIN_UI_CSP, { "X-Robots-Tag": "noindex, nofollow, noarchive" });
  }
  if (safeEqual(path, base + "/admin.css")) {
    return new Response(ADMIN_CSS, { headers: adminUiHeaders("text/css; charset=utf-8") });
  }
  if (safeEqual(path, base + "/admin.js")) {
    return new Response(ADMIN_JS, { headers: adminUiHeaders("application/javascript; charset=utf-8") });
  }
  if (safeEqual(path, base + "/favicon.ico")) {
    return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  }
  return null;
}

/* /admin, /admin.html, /admin/... (galat ya secret ke bina) -> seedha 404, admin auth counter/audit ko touch nahi karta */
function isAdminUiPath(pathname) {
  const p = pathname.replace(/\/+$/, "") || "/";
  return p === "/admin" || p === "/admin.html" || p === "/admin.css" ||
    p === "/admin.js" || p === "/admin-manifest.json" || pathname.startsWith("/admin/");
}

function plainNotFound() {
  return new Response("Not found", { status: 404, headers: Object.assign({ "Content-Type": "text/plain; charset=utf-8" }, secHeaders()) });
}

function tokenOk(given, expected) {
  const a = String(given || "");
  const b = String(expected || "");
  if (!b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/* timing-safe string compare - hash aur token dono ke liye */
function safeEqual(a, b) {
  const x = String(a || "");
  const y = String(b || "");
  if (x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return diff === 0;
}

/* SESSION_SECRET mandatory + APP_TOKEN se alag - fail closed */
function sessionSecret(env) {
  const s = String(env.SESSION_SECRET || "");
  if (s.length < 32) throw new Error("Server SESSION_SECRET is not configured (minimum 32 characters)");
  if (String(env.APP_TOKEN || "") && s === String(env.APP_TOKEN)) {
    throw new Error("Server SESSION_SECRET must be different from APP_TOKEN");
  }
  return s;
}

function otpPepper(env) {
  const p = String(env.OTP_PEPPER || "");
  if (p.length >= 16) return p;
  /* dedicated OTP_PEPPER na ho to SESSION_SECRET (domain separated HMAC) */
  return sessionSecret(env);
}

function configProblem(env) {
  try { sessionSecret(env); } catch (e) { return e.message; }
  if (!String(env.APP_TOKEN || "")) return "Server APP_TOKEN is not configured";
  return null;
}

/* ---------- brute force protection (per account, D1 backed) ---------- */
const BF_MAX = 5;                 /* 5 galat password */
const BF_WINDOW_MS = 15 * 60 * 1000;  /* 15 minute lock */

async function bfState(env, ident) {
  try {
    const r = await env.DB.prepare("SELECT value FROM kv WHERE key = ?").bind("bf:" + ident).first();
    if (!r || !r.value) return { n: 0, until: 0 };
    const d = JSON.parse(r.value);
    return { n: Number(d.n) || 0, until: Number(d.until) || 0 };
  } catch (e) { return { n: 0, until: 0 }; }
}

async function bfFail(env, ident) {
  const st = await bfState(env, ident);
  const n = st.n + 1;
  const locked = n >= BF_MAX;
  const val = JSON.stringify({ n: locked ? 0 : n, until: locked ? Date.now() + BF_WINDOW_MS : 0 });
  try {
    await env.DB.prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
      .bind("bf:" + ident, val).run();
  } catch (e) {}
  return { locked };
}

async function bfClear(env, ident) {
  try { await env.DB.prepare("DELETE FROM kv WHERE key = ?").bind("bf:" + ident).run(); } catch (e) {}
}

function adminEmails(env) {
  return String(env.ADMIN_EMAILS || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

function maskMobile(v) {
  const s = String(v || "");
  if (!s) return "";
  if (s.length <= 4) return "****";
  return "X".repeat(s.length - 4) + s.slice(-4);
}

function isWorkingDay(dateIso, holidaySet) {
  const d = new Date(dateIso + "T00:00:00+05:30");
  const dow = d.getDay();
  if (dow === 0 || dow === 6) return false;
  return !holidaySet.has(dateIso);
}

function countWorkingDays(fromIso, toIso, holidaySet) {
  let n = 0;
  let cur = new Date(fromIso + "T00:00:00+05:30");
  const end = new Date(toIso + "T00:00:00+05:30");
  let guard = 0;
  while (cur <= end && guard++ < 400) {
    const iso = cur.toLocaleDateString("en-CA", { timeZone: IST });
    if (isWorkingDay(iso, holidaySet)) n++;
    cur = new Date(cur.getTime() + 86400000);
  }
  return n;
}

/* ------------------------------------------------------------ db helpers */

async function allHolidays(env) {
  const r = await env.DB.prepare("SELECT date, name FROM holidays ORDER BY date").all();
  return r.results || [];
}

async function ensureHolidays(env) {
  const row = await env.DB.prepare("SELECT COUNT(*) AS c FROM holidays").first();
  if (row && row.c > 0) return;
  const stmts = DEFAULT_HOLIDAYS.map((h) =>
    env.DB.prepare("INSERT OR IGNORE INTO holidays (date, name) VALUES (?, ?)").bind(h.date, h.name)
  );
  if (stmts.length) await env.DB.batch(stmts);
}

async function getRegistration(env, email, mobile) {
  const byEmail = await env.DB.prepare("SELECT * FROM registrations WHERE email = ?").bind(email).first();
  if (byEmail) return byEmail;
  if (mobile && mobile.length === 10) {
    return await env.DB.prepare("SELECT * FROM registrations WHERE mobile = ?").bind(mobile).first();
  }
  return null;
}

/* ------------------------------------------------------------ email */

async function sendMail(env, to, subject, text, htmlBody) {
  const key = env.BREVO_API_KEY;
  if (!key) throw new Error("Email is not configured (BREVO_API_KEY)");
  const body = {
    sender: { name: env.MAIL_NAME || "CITS Attendance", email: env.MAIL_FROM || "no-reply@cits.local" },
    to: [{ email: to }],
    subject: subject,
    textContent: text
  };
  if (htmlBody) body.htmlContent = htmlBody;
  const r = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": key, "Content-Type": "application/json", accept: "application/json" },
    body: JSON.stringify(body)
  });
  if (!r.ok) {
    let d = {};
    try { d = await r.json(); } catch (e) {}
    throw new Error("Email failed: " + (d.message || ("HTTP " + r.status)));
  }
}

/* ------------------------------------------------------------ token verification */


async function sha256Hex(str) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(str));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function randomHex(n) {
  const a = new Uint8Array(n);
  crypto.getRandomValues(a);
  return [...a].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function validPassword(pw) {
  const p = String(pw || "");
  return p.length >= 8 && p.length <= 200 && /[A-Z]/.test(p) && /[a-z]/.test(p) && /[0-9]/.test(p) && /[^A-Za-z0-9]/.test(p);
}
function tooLong(v, max) { return String(v == null ? "" : v).length > max; }


function hexToBytes(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
}

const PBKDF2_ITER = 100000;   /* Cloudflare Workers WebCrypto max 100000 iterations */
const PBKDF2_ITER_OLD = 10000; /* purane hashes ke liye */

/* cryptographically secure 6-digit OTP */
function makeOtp() {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return String(100000 + (buf[0] % 900000));
}

/* OTP database me hash ke roop me - plaintext kabhi nahi */
async function otpHash(env, context, otp) {
  const pepper = otpPepper(env);
  return hmacHex(pepper, "otp|" + String(context).toLowerCase() + "|" + String(otp));
}

async function otpMatches(env, context, stored, given) {
  const want = await otpHash(env, context, given);
  return safeEqual(String(stored), want);
}

async function pbkdf2Hex(password, saltHex, iterations) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(String(password)), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: hexToBytes(saltHex), iterations: iterations, hash: "SHA-256" },
    key, 256
  );
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function makePasswordHash(password, saltHex) {
  const h = await pbkdf2Hex(password, saltHex, PBKDF2_ITER);
  return "pbkdf2$" + PBKDF2_ITER + "$" + h;
}

/* purane sha256 hash bhi chalte hain, login par apne aap upgrade ho jate hain */
async function checkPassword(password, saltHex, stored) {
  if (!stored) return false;
  const st = String(stored);
  if (st.startsWith("pbkdf2$")) {
    const parts = st.split("$");
    const iter = Number(parts[1]) || PBKDF2_ITER;
    return safeEqual(await pbkdf2Hex(password, saltHex, iter), parts[2]);
  }
  return safeEqual(await sha256Hex(saltHex + ":" + password), st);
}

/* D1-backed sliding-window rate limit; DB fail ho to block nahi */
const RL = new Map();
async function rateHit(env, key, max, windowMs) {
  const now = Date.now();
  try {
    const row = await env.DB.prepare("SELECT value FROM kv WHERE key = ?").bind("rl:" + key).first();
    let arr = [];
    try { arr = row && row.value ? JSON.parse(row.value) : []; } catch (e) { arr = []; }
    if (!Array.isArray(arr)) arr = [];
    arr = arr.filter((t) => now - t < windowMs);
    arr.push(now);
    const keep = arr.slice(-(max + 5));
    await env.DB.prepare(
      "INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
    ).bind("rl:" + key, JSON.stringify(keep)).run();
    return { limited: arr.length > max, count: arr.length };
  } catch (e) {
    /* DB fail ho to block na karo */
    return { limited: false, count: 0 };
  }
}
async function tooMany(env, key, max, windowMs) {
  return (await rateHit(env, key, max, windowMs)).limited;
}

/* Cloudflare Turnstile (CAPTCHA) verify — 6.3 fix.
   Config-gated: TURNSTILE_SECRET set na ho to SKIP (production tab tak safe,
   kuch break nahi hota). Secret set hote hi enforcement ON.
   - missing/invalid/expired token  -> reject
   - siteverify network/5xx error   -> fail-OPEN (Cloudflare outage me legitimate
     users lock na ho; rate-limit + lockout already protected hain), log ke saath
   - success                        -> pass */
async function verifyTurnstile(env, token, ip) {
  const secret = env.TURNSTILE_SECRET;
  if (!secret) return { ok: true, skipped: true };
  const response = String(token || "").trim();
  if (!response) return { ok: false, reason: "missing-input-response" };
  try {
    const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ secret: String(secret), response: response, remoteip: String(ip || "") })
    });
    const d = await r.json().catch(() => ({}));
    if (d && d.success === true) return { ok: true };
    return { ok: false, reason: ((d && d["error-codes"]) || ["failed"]).join(",") };
  } catch (e) {
    console.error("Turnstile siteverify error", e && e.message ? e.message : e);
    return { ok: true, skipped: true, error: true };
  }
}

function b64urlToBytes(str) {
  const b64 = String(str || "").replace(/-/g, "+").replace(/_/g, "/");
  const pad = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
  const bin = atob(pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function b64urlToStr(str) {
  return new TextDecoder().decode(b64urlToBytes(str));
}

let JWKS_CACHE = { keys: null, at: 0 };

async function googleKeys() {
  const now = Date.now();
  if (JWKS_CACHE.keys && now - JWKS_CACHE.at < 3600 * 1000) return JWKS_CACHE.keys;
  const r = await fetch("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com");
  if (!r.ok) throw new Error("Could not load Google signing keys");
  const d = await r.json();
  JWKS_CACHE = { keys: d.keys || [], at: now };
  return JWKS_CACHE.keys;
}

/* Firebase ID token ko Google ke public keys se verify karta hai - API key ki zaroorat nahi */
async function firebaseLookup(env, idToken) {
  const projectId = env.FIREBASE_PROJECT_ID || "cits-attendance";
  const token = String(idToken || "");
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("Invalid sign-in token");

  const header = JSON.parse(b64urlToStr(parts[0]));
  const payload = JSON.parse(b64urlToStr(parts[1]));

  if (payload.aud !== projectId) throw new Error("Token does not belong to this project");
  if (payload.iss !== "https://securetoken.google.com/" + projectId) throw new Error("Invalid token issuer");
  const now = Math.floor(Date.now() / 1000);
  if (!payload.exp || payload.exp < now) throw new Error("Sign-in token expired. Please try again.");
  /* standard claim checks */
  const skew = 300; /* 5 min clock skew */
  if (payload.iat && Number(payload.iat) > now + skew) throw new Error("Token issued in the future");
  if (payload.nbf && Number(payload.nbf) > now + skew) throw new Error("Token is not valid yet");
  if (payload.auth_time && Number(payload.auth_time) > now + skew) throw new Error("Invalid auth_time in token");
  if (payload.exp && Number(payload.exp) - now > 3600 + skew) throw new Error("Token lifetime is too long");
  if (!payload.sub && !payload.user_id) throw new Error("Invalid token subject");

  const keys = await googleKeys();
  const jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) throw new Error("Signing key not found for this token");

  const key = await crypto.subtle.importKey(
    "jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]
  );
  const data = new TextEncoder().encode(parts[0] + "." + parts[1]);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64urlToBytes(parts[2]), data);
  if (!ok) throw new Error("Token signature is not valid");

  return {
    phoneNumber: payload.phone_number || "",
    email: payload.email || "",
    emailVerified: payload.email_verified === true,
    name: payload.name || "",
    picture: payload.picture || "",
    localId: payload.user_id || payload.sub || "",
    authTime: Number(payload.auth_time || 0)
  };
}

async function verifyMobileToken(env, idToken, mobile) {
  const u = await firebaseLookup(env, idToken);
  if (!u.phoneNumber) throw new Error("Mobile verification failed: no phone number");
  const verified = String(u.phoneNumber).replace(/[^0-9]/g, "").slice(-10);
  if (verified !== mobile) throw new Error("This mobile number was not verified");
  return verified;
}

/* Logout/account delete ke baad purane Firebase ID tokens (jinka auth_time logout se
   pehle ka hai) reject hote hain - server-side token revocation. */
async function authWasRevoked(env, email, authTime) {
  try {
    const row = await env.DB.prepare("SELECT value FROM kv WHERE key = ?")
      .bind("authrevoked:" + String(email).toLowerCase()).first();
    if (!row || !row.value) return false;
    const at = Number(row.value) || 0;
    const t = Number(authTime || 0);
    if (!t) return true;
    return t * 1000 <= at;
  } catch (e) { return false; }
}

async function verifyGoogleToken(env, idToken) {
  const u = await firebaseLookup(env, idToken);
  if (!u.email) throw new Error("Google account has no email");
  if (u.emailVerified === false) throw new Error("Google email is not verified");
  const email = String(u.email).toLowerCase();
  if (await authWasRevoked(env, email, u.authTime)) {
    throw new Error("Session was signed out. Please sign in again.");
  }
  return {
    email: email, name: u.name || "",
    picture: u.picture || "", authTime: Number(u.authTime || 0)
  };
}



/* ------------------------------------------------ session token (HMAC) */
async function hmacHex(secret, msg) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(String(secret)),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(String(msg)));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/* reject/delete kiya user andar na rahe - fail closed */
async function assertApproved(env, email) {
  try {
    const r = await env.DB.prepare("SELECT status FROM registrations WHERE email = ?").bind(String(email).toLowerCase()).first();
    if (!r) return "Registration record not found. Contact the admin.";
    const st = String(r.status || "").toLowerCase();
    if (st === "approved") return null;
    if (st === "deleted") return "This account was deactivated by the admin. Contact the institute to restore it.";
    return "Your registration is " + (st || "not approved") + ". Contact the admin.";
  } catch (e) {
    return "Could not verify your registration status. Please try again.";
  }
}

/* admin setting: holiday ko absent ginna hai ya nahi */
async function getImageOcrMode(env) {
  try {
    const r = await env.DB.prepare("SELECT value FROM kv WHERE key = ?").bind("setting:image_ocr").first();
    if (!r) return true;                 /* default ON */
    return String(r.value) === "1";
  } catch (e) { return true; }
}

async function setImageOcrMode(env, on) {
  try {
    await env.DB.prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
      .bind("setting:image_ocr", on ? "1" : "0").run();
    return true;
  } catch (e) { return false; }
}

async function getMobileOtpMode(env) {
  try {
    const r = await env.DB.prepare("SELECT value FROM kv WHERE key = ?").bind("setting:mobile_otp").first();
    return r && String(r.value) === "1";
  } catch (e) { return false; }
}

async function setMobileOtpMode(env, on) {
  try {
    await env.DB.prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
      .bind("setting:mobile_otp", on ? "1" : "0").run();
    return true;
  } catch (e) { return false; }
}

async function getHolidayMode(env) {
  try {
    const r = await env.DB.prepare("SELECT value FROM kv WHERE key = ?").bind("setting:holiday_absent").first();
    return r && String(r.value) === "1";
  } catch (e) { return false; }
}

async function setHolidayMode(env, on) {
  try {
    await env.DB.prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
      .bind("setting:holiday_absent", on ? "1" : "0").run();
    return true;
  } catch (e) { return false; }
}

async function sessionVersion(env, email) {
  try {
    const r = await env.DB.prepare("SELECT value FROM kv WHERE key = ?").bind("sv:" + String(email).toLowerCase()).first();
    return r && r.value ? String(r.value) : "0";
  } catch (e) { return "0"; }
}

async function bumpSessionVersion(env, email) {
  try {
    const cur = Number(await sessionVersion(env, email)) || 0;
    await env.DB.prepare(
      "INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
    ).bind("sv:" + String(email).toLowerCase(), String(cur + 1)).run();
  } catch (e) {}
}

/* Per-session revocation: har session ka jti server-side row me hota hai.
   Logout par wahi row revoke hota hai, isliye chori hua token bhi turant band. */
const SESSION_TTL_MS = 24 * 3600 * 1000;          /* 24 ghante */
const ADMIN_SESSION_TTL_MS = 12 * 3600 * 1000;    /* browser admin session 12 ghante max */

async function makeSession(env, email) {
  await ensureSessionTables(env);
  const mail = String(email).toLowerCase();
  const now = Date.now();
  const exp = now + SESSION_TTL_MS;
  const sv = await sessionVersion(env, mail);
  const jti = randomHex(16);
  await env.DB.prepare(
    "INSERT INTO user_sessions (jti, email, created_at, expires_at) VALUES (?,?,?,?)"
  ).bind(jti, mail, new Date(now).toISOString(), exp).run();
  try {
    await env.DB.prepare("DELETE FROM user_sessions WHERE expires_at < ?").bind(now - 24 * 3600 * 1000).run();
  } catch (e) {}
  const body = mail + "|" + exp + "|" + sv + "|" + jti;
  const secret = sessionSecret(env);
  const sig = (await hmacHex(secret, body)).slice(0, 32);
  return btoa(body).replace(/=+$/, "") + "." + sig;
}

async function readSession(env, token) {
  try {
    const parts = String(token || "").split(".");
    if (parts.length !== 2) return null;
    const body = atob(parts[0]);
    const segs = body.split("|");
    if (segs.length !== 4) return null;
    const email = segs[0];
    const exp = Number(segs[1]);
    const sv = segs[2];
    const jti = segs[3];
    if (!email || !exp || exp < Date.now() || !jti) return null;
    const secret = sessionSecret(env);
    const want = (await hmacHex(secret, body)).slice(0, 32);
    if (!safeEqual(want, parts[1])) return null;
    const curSv = await sessionVersion(env, email);
    if (sv !== curSv) return null;   /* password badla - purana session band */
    await ensureSessionTables(env);
    const row = await env.DB.prepare(
      "SELECT email, expires_at, revoked_at FROM user_sessions WHERE jti = ?"
    ).bind(jti).first();
    if (!row || row.revoked_at || Number(row.expires_at) < Date.now()) return null;
    if (String(row.email || "").toLowerCase() !== email) return null;
    return { email: email, jti: jti };
  } catch (e) { return null; }
}

async function revokeSessionByJti(env, jti) {
  try {
    await ensureSessionTables(env);
    await env.DB.prepare(
      "UPDATE user_sessions SET revoked_at = ? WHERE jti = ? AND revoked_at IS NULL"
    ).bind(new Date().toISOString(), String(jti || "")).run();
    return true;
  } catch (e) { return false; }
}

/* Admin browser session: APP_TOKEN ko browser me store karne ke bajaye short-lived,
   server-revocable session token (logout/lock par turant band). Raw APP_TOKEN API
   clients ke liye alag se valid rehta hai. */
async function makeAdminSession(env) {
  await ensureSessionTables(env);
  const now = Date.now();
  const exp = now + ADMIN_SESSION_TTL_MS;
  const jti = randomHex(16);
  await env.DB.prepare(
    "INSERT INTO admin_sessions (jti, created_at, expires_at) VALUES (?,?,?)"
  ).bind(jti, new Date(now).toISOString(), exp).run();
  try {
    await env.DB.prepare("DELETE FROM admin_sessions WHERE expires_at < ?").bind(now - 24 * 3600 * 1000).run();
  } catch (e) {}
  const body = "admin|" + exp + "|" + jti;
  const sig = (await hmacHex(sessionSecret(env), "adm:" + body)).slice(0, 32);
  return "sa." + btoa(body).replace(/=+$/, "") + "." + sig;
}

async function readAdminSession(env, token) {
  try {
    const parts = String(token || "").split(".");
    if (parts.length !== 3 || parts[0] !== "sa") return null;
    const body = atob(parts[1]);
    const segs = body.split("|");
    if (segs.length !== 3 || segs[0] !== "admin") return null;
    const exp = Number(segs[1]);
    const jti = segs[2];
    if (!exp || exp < Date.now() || !jti) return null;
    const want = (await hmacHex(sessionSecret(env), "adm:" + body)).slice(0, 32);
    if (!safeEqual(want, parts[2])) return null;
    await ensureSessionTables(env);
    const row = await env.DB.prepare(
      "SELECT expires_at, revoked_at FROM admin_sessions WHERE jti = ?"
    ).bind(jti).first();
    if (!row || row.revoked_at || Number(row.expires_at) < Date.now()) return null;
    return { jti: jti, exp: exp };
  } catch (e) { return null; }
}

async function revokeAdminSession(env, token) {
  const as = await readAdminSession(env, token);
  if (!as) return false;
  try {
    await env.DB.prepare(
      "UPDATE admin_sessions SET revoked_at = ? WHERE jti = ? AND revoked_at IS NULL"
    ).bind(new Date().toISOString(), as.jti).run();
    return true;
  } catch (e) { return false; }
}

/* Firebase token ya session token - dono chalte hain */
async function whoami(env, b) {
  if (b && b.session) {
    const s = await readSession(env, b.session);
    if (s) return { email: s.email, name: "", picture: "" };
  }
  return await verifyGoogleToken(env, String((b && b.idToken) || ""));
}


/* ---------------------------------------------- session lifecycle */
const SESSION_DEFAULT = {
  code: "2026-27",
  start_date: "2026-08-17",
  end_date: "2027-05-31",
  archive_after: "2027-07-31"
};

let SESSION_TABLES_READY = false;
async function ensureSessionTables(env) {
  if (SESSION_TABLES_READY) return;
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS sessions (
      code TEXT PRIMARY KEY, start_date TEXT NOT NULL, end_date TEXT NOT NULL,
      archive_after TEXT, active INTEGER DEFAULT 1, archived_at TEXT, created_at TEXT)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS archive_attendance (
      session TEXT, trainee_id TEXT, email TEXT, name TEXT, date TEXT,
      in_time TEXT, out_time TEXT, status TEXT, source TEXT, archived_at TEXT)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS deleted_registrations (
      email TEXT PRIMARY KEY, name TEXT, cits_no TEXT, mobile TEXT, trade TEXT, gender TEXT,
      institute TEXT, institute_city TEXT, address TEXT, status TEXT,
      deleted_at TEXT, deleted_by TEXT, payload TEXT)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS archive_registrations (
      session TEXT, email TEXT, name TEXT, cits_no TEXT, mobile TEXT, trade TEXT,
      institute TEXT, status TEXT, created_at TEXT, archived_at TEXT)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS archive_backups (
      id TEXT PRIMARY KEY, session TEXT, created_at TEXT,
      attendance_count INTEGER, registrations_count INTEGER, payload TEXT)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS admin_audit (
      id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, actor TEXT,
      action TEXT NOT NULL, target TEXT, detail TEXT, ip TEXT)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS user_sessions (
      jti TEXT PRIMARY KEY, email TEXT NOT NULL, created_at TEXT NOT NULL,
      expires_at INTEGER NOT NULL, revoked_at TEXT)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS admin_sessions (
      jti TEXT PRIMARY KEY, created_at TEXT NOT NULL,
      expires_at INTEGER NOT NULL, revoked_at TEXT)`),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_user_sessions_email ON user_sessions(email)")
  ]);
  SESSION_TABLES_READY = true;
}

/* Audit trail: security + admin events. Fail ho to main action block na ho, lekin
   failure state admin stats me dikhti hai. Retention: 90 din ya last 5000 rows. */
const AUDIT_RETENTION_DAYS = 90;
const AUDIT_RETENTION_ROWS = 5000;
let AUDIT_STATE = { ok: true, lastFailureAt: null, failures: 0 };
async function audit(env, action, target, detail, actor, ip) {
  try {
    await ensureSessionTables(env);
    await env.DB.prepare(
      "INSERT INTO admin_audit (at, actor, action, target, detail, ip) VALUES (?,?,?,?,?,?)"
    ).bind(
      new Date().toISOString(),
      String(actor || "admin-token").slice(0, 120),
      String(action || "").slice(0, 60),
      String(target || "").slice(0, 200),
      detail ? JSON.stringify(detail).slice(0, 1000) : "",
      String(ip || "").slice(0, 64)
    ).run();
    const cutoff = new Date(Date.now() - AUDIT_RETENTION_DAYS * 24 * 3600 * 1000).toISOString();
    await env.DB.prepare("DELETE FROM admin_audit WHERE at < ?").bind(cutoff).run();
    await env.DB.prepare(
      "DELETE FROM admin_audit WHERE id NOT IN (SELECT id FROM admin_audit ORDER BY id DESC LIMIT ?)"
    ).bind(AUDIT_RETENTION_ROWS).run();
    AUDIT_STATE = { ok: true, lastFailureAt: AUDIT_STATE.lastFailureAt, failures: AUDIT_STATE.failures };
  } catch (e) {
    AUDIT_STATE = { ok: false, lastFailureAt: new Date().toISOString(), failures: AUDIT_STATE.failures + 1 };
    console.error("Audit log failed", e && e.message ? e.message : e);
  }
}

async function getActiveSession(env) {
  try {
    await ensureSessionTables(env);
    let row = await env.DB.prepare(
      "SELECT * FROM sessions WHERE active = 1 ORDER BY start_date DESC LIMIT 1"
    ).first();
    if (!row) {
      /* agar koi session pehle se archived hai to fallback default dobara active na kare */
      const any = await env.DB.prepare("SELECT COUNT(*) AS n FROM sessions").first();
      if (any && Number(any.n) > 0) return null;
      const now = new Date().toISOString();
      await env.DB.prepare(
        "INSERT INTO sessions (code, start_date, end_date, archive_after, active, created_at) VALUES (?,?,?,?,1,?) ON CONFLICT(code) DO NOTHING"
      ).bind(SESSION_DEFAULT.code, SESSION_DEFAULT.start_date, SESSION_DEFAULT.end_date,
             SESSION_DEFAULT.archive_after, now).run();
      row = await env.DB.prepare(
        "SELECT * FROM sessions WHERE active = 1 ORDER BY start_date DESC LIMIT 1"
      ).first();
    }
    return row || null;
  } catch (e) {
    return null;
  }
}

/* session ke dinon ka hisaab - holidays ke saath */
function sessionStats(startIso, endIso, holSet) {
  let weekdays = 0, hol = 0;
  let cur = startIso, guard = 0;
  while (cur <= endIso && guard < 800) {
    guard++;
    const wd = isoWeekday(cur);
    if (wd !== 0 && wd !== 6) {
      weekdays++;
      if (holSet.has(cur)) hol++;
    }
    cur = addDayIso(cur);
  }
  const working = Math.max(0, weekdays - hol);
  return {
    workingDays: working,
    requiredPresent: Math.ceil(working * 0.8),
    allowedLeave: Math.floor(working * 0.2)
  };
}

async function archiveSession(env, sess, opts) {
  opts = opts || {};
  const dryRun = !!opts.dryRun;
  const code = sess.code || "unknown";
  const now = new Date().toISOString();
  const marker = now + "#" + randomHex(6);   /* is run ka unique archive stamp */
  const s = sess.start_date, e = sess.end_date;
  if (!s || !e) return { archived: code, error: "session dates missing" };

  /* 1) kitna data hai - pehle gino */
  const attCount = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM attendance WHERE date BETWEEN ? AND ?"
  ).bind(s, e).first();
  const regCount = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM registrations WHERE substr(created_at,1,10) BETWEEN ? AND ?"
  ).bind(s, e).first();
  const traCount = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM trainees WHERE active = 1"
  ).first();

  const counts = {
    attendance: Number(attCount && attCount.n) || 0,
    registrations: Number(regCount && regCount.n) || 0,
    trainees: Number(traCount && traCount.n) || 0
  };

  if (dryRun) {
    return { dryRun: true, session: code, from: s, to: e, willArchive: counts };
  }

  if (!counts.attendance && !counts.registrations) {
    return { archived: code, from: s, to: e, skipped: "no data", counts: counts };
  }

  /* 2) backup - archive se pehle DB me persist; fail ho to kuch delete na ho */
  await ensureSessionTables(env);
  let backup;
  try {
    const a = await env.DB.prepare(
      "SELECT a.date, a.in_time, a.out_time, a.status, a.source, t.email, t.name FROM attendance a " +
      "LEFT JOIN trainees t ON t.id = a.trainee_id WHERE a.date BETWEEN ? AND ? ORDER BY a.date LIMIT 20000"
    ).bind(s, e).all();
    const r = await env.DB.prepare(
      "SELECT email, name, cits_no, mobile, trade, institute, status, created_at FROM registrations " +
      "WHERE substr(created_at,1,10) BETWEEN ? AND ? ORDER BY created_at LIMIT 20000"
    ).bind(s, e).all();
    backup = {
      id: marker, session: code, createdAt: now, from: s, to: e, counts: counts,
      attendance: a.results || [],
      registrations: r.results || []
    };
    await env.DB.prepare(
      `INSERT INTO archive_backups (id, session, created_at, attendance_count, registrations_count, payload)
       VALUES (?,?,?,?,?,?)`
    ).bind(marker, code, now, backup.attendance.length, backup.registrations.length, JSON.stringify(backup)).run();
  } catch (err) {
    console.error("Archive backup failed", err && err.message ? err.message : err);
    return { archived: code, from: s, to: e, error: "backup failed, nothing archived" };
  }

  /* 3) copy + conditional delete + session close - sab ek D1 transaction (batch) me */
  let results;
  try {
    results = await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO archive_attendance (session, trainee_id, email, name, date, in_time, out_time, status, source, archived_at)
         SELECT ?, a.trainee_id, t.email, t.name, a.date, a.in_time, a.out_time, a.status, a.source, ?
         FROM attendance a LEFT JOIN trainees t ON t.id = a.trainee_id
         WHERE a.date BETWEEN ? AND ?`
      ).bind(code, marker, s, e),
      env.DB.prepare(
        `INSERT INTO archive_registrations (session, email, name, cits_no, mobile, trade, institute, status, created_at, archived_at)
         SELECT ?, email, name, cits_no, mobile, trade, institute, status, created_at, ?
         FROM registrations
         WHERE substr(created_at,1,10) BETWEEN ? AND ?`
      ).bind(code, marker, s, e),
      env.DB.prepare(
        `DELETE FROM attendance
         WHERE date BETWEEN ? AND ?
           AND (SELECT COUNT(*) FROM archive_attendance WHERE session = ? AND archived_at = ?) >=
               (SELECT COUNT(*) FROM attendance WHERE date BETWEEN ? AND ?)`
      ).bind(s, e, code, marker, s, e),
      env.DB.prepare(
        "UPDATE trainees SET active = 0 WHERE NOT EXISTS (SELECT 1 FROM attendance WHERE date BETWEEN ? AND ?)"
      ).bind(s, e),
      env.DB.prepare(
        `UPDATE sessions SET active = 0, archived_at = ?
         WHERE code = ? AND NOT EXISTS (SELECT 1 FROM attendance WHERE date BETWEEN ? AND ?)`
      ).bind(now, code, s, e)
    ]);
  } catch (err) {
    console.error("Archive batch failed", err && err.message ? err.message : err);
    return { archived: code, from: s, to: e, error: "archive transaction failed, nothing deleted", backupId: marker };
  }

  /* 4) verify - is run ke marker se count (purane archive rows se confuse na ho) */
  const copiedRow = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM archive_attendance WHERE session = ? AND archived_at = ?"
  ).bind(code, marker).first();
  const copied = Number(copiedRow && copiedRow.n) || 0;
  const deleted = Number(results && results[2] && results[2].meta && results[2].meta.changes) || 0;
  if (deleted !== copied) {
    return {
      archived: code, from: s, to: e, error: "copy incomplete, nothing deleted",
      expected: counts.attendance, copied: copied, backupId: marker
    };
  }

  /* 5) email alert */
  let mailed = false;
  try {
    const to = adminEmails(env)[0];
    if (to && env.BREVO_API_KEY) {
      await sendMail(env, to, "CITS session archived: " + code,
        "Session " + code + " archived.\n" +
        "Attendance rows: " + counts.attendance + "\n" +
        "Registrations: " + counts.registrations + "\n" +
        "Trainees deactivated: " + counts.trainees + "\n" +
        "Period: " + s + " to " + e + "\n" +
        "Backup ID: " + marker);
      mailed = true;
    }
  } catch (err) { /* mail fail ho to archive rukna nahi chahiye */ }

  return {
    archived: code, from: s, to: e,
    counts: counts, copied: copied, backupId: marker, mailed: mailed,
    backup: { attendanceRows: backup.attendance.length, registrationRows: backup.registrations.length }
  };
}

/* ---------------------------------------------------- trainee dashboard */
const SESSION_START = "2026-08-17";
const SESSION_END = "2027-05-31";          /* tentative, schedule ke hisaab se */
const SESSION_WORKING_DAYS = 191;          /* Mon-Fri minus 15 holidays */
const SESSION_REQUIRED_PRESENT = 153;      /* 80% of 191 */
const SESSION_ALLOWED_LEAVE = 38;          /* 20% of 191 */

function isoWeekday(iso) {
  const d = new Date(iso + "T00:00:00Z");
  return d.getUTCDay(); /* 0 = Sunday */
}
function addDayIso(iso) {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/* agar dashboard compute fail ho jaye to bhi khali dashboard dikhe */
function minimalDash(row) {
  return {
    trainee: {
      name: row.name || "", roll: row.cits_no || "", batch: row.trade || "",
      email: row.email || "", mobile: row.mobile || ""
    },
    stats: {
      present: 0, absent: 0, leaveUsed: 0, leaveLeft: SESSION_ALLOWED_LEAVE,
      totalLeave: SESSION_ALLOWED_LEAVE, hours: 0, workingDays: 0, percent: 0,
      required: 80, ok: false, safeLeaves: 0, safeByPct: 0
    },
    month: todayIso().slice(0, 7),
    months: monthList(SESSION_START, todayIso()),
    session: {
      start: SESSION_START, end: SESSION_END,
      workingDays: SESSION_WORKING_DAYS,
      requiredPresent: SESSION_REQUIRED_PRESENT,
      allowedLeave: SESSION_ALLOWED_LEAVE
    },
    days: [], holidays: []
  };
}


function timeToMin(v) {
  const m = String(v || "").match(/(\d{1,2})[:.](\d{2})/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}
function hoursBetween(a, b) {
  const x = timeToMin(a), y = timeToMin(b);
  if (x === null || y === null) return 0;
  let d = y - x;
  if (d < 0) d += 24 * 60;
  return Math.round((d / 60) * 100) / 100;
}
function monthList(fromIso, toIso) {
  const out = [];
  let y = Number(fromIso.slice(0, 4)), m = Number(fromIso.slice(5, 7));
  const ty = Number(toIso.slice(0, 4)), tm = Number(toIso.slice(5, 7));
  let guard = 0;
  while ((y < ty || (y === ty && m <= tm)) && guard < 24) {
    guard++;
    out.push(y + "-" + String(m).padStart(2, "0"));
    m++;
    if (m > 12) { m = 1; y++; }
  }
  return out;
}

async function traineeDashboard(env, t, month) {
  const holidays = await allHolidays(env);
  const holSet = new Set(holidays.map((h) => h.date));

  /* active session DB se - naya session aate hi apne aap badal jayega */
  const sess = (await getActiveSession(env)) || SESSION_DEFAULT;
  const S_START = sess.start_date || SESSION_START;
  const S_END = sess.end_date || SESSION_END;
  const sStat = sessionStats(S_START, S_END, holSet);
  const res = await env.DB.prepare(
    "SELECT date, status, in_time, out_time, source FROM attendance WHERE trainee_id = ? ORDER BY date"
  ).bind(t.id).all();
  const byDate = {};
  const pendingRows = [];
  for (const r of (res.results || [])) {
    if (r.source === 'trainee_pending') {
      pendingRows.push(r);
    } else {
      byDate[r.date] = r;
    }
  }

  const today = todayIso();
  const start = S_START > today ? today : S_START;

  let present = 0, absent = 0, leave = 0, hours = 0;
  let cur = start, guard = 0;
  while (cur <= today && guard < 500) {
    guard++;
    const wd = isoWeekday(cur);
    const isWeekend = (wd === 0 || wd === 6);
    const isHoliday = holSet.has(cur);
    const rec = byDate[cur];
    let status;
    if (isHoliday) status = "HOLIDAY";
    else if (isWeekend) status = "WEEKEND";
    else if (rec) status = String(rec.status || "PRESENT").toUpperCase().replace("HALF_DAY", "HALF");
    else status = "ABSENT";

    if (!isHoliday && !isWeekend) {
      if (status === "PRESENT") present += 1;
      else if (status === "HALF" || status === "HALF_DAY") present += 0.5;
      else if (status === "LEAVE") leave += 1;
      else absent += 1;
    }
    if (rec) hours += hoursBetween(rec.in_time || "", rec.out_time || "");

    cur = addDayIso(cur);
  }

  /* ---- selected month ka poora din-wise sheet (weekend/holiday bhi) ---- */
  const today2 = todayIso();
  const selMonth = /^\d{4}-\d{2}$/.test(String(month || "")) ? String(month) : today2.slice(0, 7);
  const y = Number(selMonth.slice(0, 4)), mo = Number(selMonth.slice(5, 7));
  const lastDay = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const days = [];
  for (let d = 1; d <= lastDay; d++) {
    const iso = selMonth + "-" + String(d).padStart(2, "0");
    const wd = isoWeekday(iso);
    const isWeekend = (wd === 0 || wd === 6);
    const isHoliday = holSet.has(iso);
    const rec = byDate[iso];
    let status;
    if (iso > today2) status = "UPCOMING";
    else if (isHoliday) status = "HOLIDAY";
    else if (isWeekend) status = "WEEKEND";
    else if (rec) status = String(rec.status || "PRESENT").toUpperCase().replace("HALF_DAY", "HALF");
    else status = "ABSENT";

    const inT = rec ? (rec.in_time || "") : "";
    const outT = rec ? (rec.out_time || "") : "";
    const hrs = hoursBetween(inT, outT);

    const holName = isHoliday ? ((holidays.find(function (h) { return h.date === iso; }) || {}).name || "") : "";

    days.push({
      date: iso, weekday: wd, status: status,
      in: inT, out: outT, hours: hrs,
      holiday: holName,
      locationIn: rec ? "NSTI" : "",
      locationOut: rec ? "NSTI" : ""
    });
  }

  const counted = present + absent + leave;
  const percent = counted > 0 ? Math.round((present / counted) * 1000) / 10 : 0;

  /* DGT style: guzre hue holiday bhi absent me gino */
  let holidayAbsent = 0;
  let hcur = start, hguard = 0;
  while (hcur <= today && hguard < 500) {
    hguard++;
    const wd = isoWeekday(hcur);
    if (wd !== 0 && wd !== 6 && holSet.has(hcur)) holidayAbsent++;
    hcur = addDayIso(hcur);
  }
  const dgtCounted = counted + holidayAbsent;
  const dgtPercent = dgtCounted > 0 ? Math.round((present / dgtCounted) * 1000) / 10 : 0;
  const totalLeave = Number(t.total_leave || sStat.allowedLeave);
  const r1 = (n) => Math.round(n * 10) / 10;

  /* 80% banaye rakhte hue kitni aur chutti le sakte hain */
  const leaveLeftRaw = Math.max(0, totalLeave - leave);
  let safeByPct = 0;
  if (present > 0) safeByPct = Math.floor((present / 0.8) - counted);
  if (safeByPct < 0) safeByPct = 0;
  const safeLeaves = Math.min(Math.floor(leaveLeftRaw), safeByPct);

  return {
    trainee: {
      name: t.name || "", roll: t.roll || "", batch: t.batch || "",
      email: t.email || "", mobile: t.mobile || ""
    },
    stats: {
      present: r1(present), absent: r1(absent), leaveUsed: r1(leave),
      leaveLeft: Math.max(0, r1(totalLeave - leave)), totalLeave: totalLeave,
      hours: r1(hours), workingDays: r1(counted), percent: percent,
      required: 80, ok: percent >= 80,
      holidayAbsent: holidayAbsent, dgtPercent: dgtPercent, dgtCounted: dgtCounted,
      holidayMode: await getHolidayMode(env),
      safeLeaves: safeLeaves, safeByPct: safeByPct
    },
    month: selMonth,
    months: monthList(S_START, todayIso()),
    session: {
      code: sess.code || "",
      start: S_START, end: S_END,
      workingDays: sStat.workingDays,
      requiredPresent: sStat.requiredPresent,
      allowedLeave: sStat.allowedLeave
    },
    days: days,
    holidays: holidays
  };
}

/* ------------------------------------------------------------ summary */

async function buildSummary(env, month) {
  const holidays = await allHolidays(env);
  const holidaySet = new Set(holidays.map((h) => h.date));
  const daysInMonth = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
  const lastIso = month + "-" + String(daysInMonth).padStart(2, "0");
  const today = todayIso();
  const endIso = lastIso > today ? today : lastIso;
  const totalWorking = month + "-01" > today ? 0 : countWorkingDays(month + "-01", endIso, holidaySet);

  const tr = await env.DB.prepare("SELECT * FROM trainees WHERE active = 1 ORDER BY name").all();
  const at = await env.DB.prepare(
    "SELECT trainee_id, date, in_time, out_time, status, leave_days FROM attendance WHERE date BETWEEN ? AND ?"
  ).bind(month + "-01", month + "-31").all();

  const byTrainee = {};
  for (const r of at.results || []) {
    (byTrainee[r.trainee_id] = byTrainee[r.trainee_id] || []).push(r);
  }

  const rows = (tr.results || []).map((t) => {
    const recs = byTrainee[t.id] || [];
    let present = 0, half = 0, late = 0, leaveUsed = 0;
    let inSum = 0, inCount = 0, outSum = 0, outCount = 0, hours = 0;
    for (const r of recs) {
      if (r.status === "PRESENT") present++;
      else if (r.status === "HALF_DAY" || r.status === "HALF") { half++; present += 0.5; }
      else if (r.status === "LEAVE") leaveUsed += Number(r.leave_days || 1);
      if (r.in_time) {
        const m1 = Number(r.in_time.slice(0, 2)) * 60 + Number(r.in_time.slice(3, 5));
        if (r.in_time > "09:15") late++;
        inSum += m1; inCount++;
        if (r.out_time) {
          const m2 = Number(r.out_time.slice(0, 2)) * 60 + Number(r.out_time.slice(3, 5));
          outSum += m2; outCount++;
          hours += Math.max(0, (m2 - m1) / 60);
        }
      }
    }
    const absent = Math.max(0, totalWorking - present - Math.floor(leaveUsed));
    const total = Number(t.total_leave || 12);
    return {
      id: t.id, name: t.name, roll: t.roll || "", email: t.email || "", mobile: t.mobile || "",
      present, absent, half, late,
      leaveUsed: Math.round(leaveUsed * 10) / 10,
      leaveLeft: Math.round((total - leaveUsed) * 10) / 10,
      avgIn: inCount ? Math.round(inSum / inCount) : null,
      avgOut: outCount ? Math.round(outSum / outCount) : null,
      hours: Math.round(hours * 10) / 10
    };
  });

  return { month, workingDays: totalWorking, rows };
}

/* Non-admin response me internal trainee id / email / mobile nahi bhejte */
function publicRow(r) {
  if (!r) return r;
  const out = Object.assign({}, r);
  delete out.id;
  delete out.email;
  delete out.mobile;
  return out;
}

/* limit/offset pagination - max page size cap ke saath */
function pageParams(url, defLimit, maxLimit) {
  const rawLimit = Number(url.searchParams.get("limit"));
  const rawOffset = Number(url.searchParams.get("offset"));
  const limit = Math.min(maxLimit, Math.max(1, Number.isFinite(rawLimit) && rawLimit > 0 ? Math.floor(rawLimit) : defLimit));
  const offset = Number.isFinite(rawOffset) && rawOffset > 0 ? Math.floor(rawOffset) : 0;
  return { limit, offset };
}

function escHtml(v) {
  return String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/* admin token / session failures: shared 10-per-15min lockout per IP + audit.
   Lockout audit sirf threshold cross hote waqt (har 429 par nahi - log flood se bachao). */
async function adminAuthFail(env, ip, target) {
  const hit = await rateHit(env, "admin:" + ip, 10, 15 * 60 * 1000);
  if (hit.limited) {
    if (hit.count === 11) await audit(env, "admin.auth.locked", target || "", null, "anonymous", ip);
    return json({ error: "Too many admin attempts. Try again in 15 minutes." }, 429);
  }
  await audit(env, "admin.auth.fail", target || "", null, "anonymous", ip);
  return json({ error: "unauthorized" }, 401);
}

/* ------------------------------------------------------------ routes */

async function handle(request, env) {
  const url = new URL(request.url);
  const p = url.pathname.replace(/\/+$/, "") || "/";
  const method = request.method;

  if (method === "GET" && p === "/api/public-stats") {
    try {
      const t = await env.DB.prepare("SELECT COUNT(*) AS n FROM trainees").first();
      const r = await env.DB.prepare("SELECT COUNT(*) AS n FROM attendance").first();
      const sess = await getActiveSession(env);
      return json({
        trainees: (t && t.n) || 0,
        records: (r && r.n) || 0,
        session: (sess && sess.code) || "",
        start: (sess && sess.start_date) || "",
        end: (sess && sess.end_date) || ""
      });
    } catch (e) {
      return json({ trainees: 0, records: 0, session: "", start: "", end: "" });
    }
  }

  if (method === "GET" && p === "/api/config") {
    const sess = await getActiveSession(env);
    return json({
      mobileOtpRequired: await getMobileOtpMode(env),
      imageOcrEnabled: await getImageOcrMode(env),
      session: (sess && sess.code) || ""
    });
  }

  if (p === "/api/diag") {
    /* public: sirf version - config details nahi */
    return json({ version: "2026-12-31-round5", ok: true });
  }

  const body = async () => {
    const len = Number(request.headers.get("content-length") || 0);
    if (len > 262144) return {};
    try {
      const txt = await request.text();
      if (!txt || txt.length > 262144) return {};
      return JSON.parse(txt);
    } catch (e) { return {}; }
  };

  /* ---------------- public ---------------- */

  if (method === "GET" && p === "/api/holidays") {
    await ensureHolidays(env);
    return json({ holidays: await allHolidays(env) });
  }

  const ip = request.headers.get("cf-connecting-ip") || "unknown";

  if (method === "POST" && p === "/api/register") {
    if (await tooMany(env, "reg:" + ip, 8, 10 * 60 * 1000)) return json({ error: "Too many attempts. Please try again in a few minutes." }, 429);
    const b = await body();
    const ts = await verifyTurnstile(env, b.turnstileToken, ip);
    if (!ts.ok) return json({ error: "Human verification failed or expired. Please complete the check and try again." }, 400);
    if (b.consent !== true) return json({ error: "Please accept the Privacy Policy and Terms to register" }, 400);
    const name = String(b.name || "").trim();
    const address = String(b.address || "").trim();
    const citsNo = String(b.citsRegNo || "").trim();
    const mobile = String(b.mobile || "").replace(/[^0-9]/g, "").slice(-10);
    const email = String(b.email || "").trim().toLowerCase();
    const trade = String(b.trade || "").trim();
    const gender = String(b.gender || "").trim();
    const institute = String(b.institute || "").trim();
    const instituteCity = String(b.instituteAddress || "").trim();

    if (name.length < 3) return json({ error: "Enter the full name" }, 400);
    if (address.length < 5) return json({ error: "Enter the address" }, 400);
    if (!/^[A-Za-z0-9][A-Za-z0-9\/\-]{3,29}$/.test(citsNo)) return json({ error: "CITS registration number is not valid" }, 400);
    if (mobile.length !== 10) return json({ error: "Enter a 10 digit mobile number" }, 400);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: "Email is not valid" }, 400);
    if (!trade) return json({ error: "Select a trade" }, 400);
    if (!gender) return json({ error: "Select gender" }, 400);
    if (!institute) return json({ error: "Select your NSTI / institute" }, 400);
    if (tooLong(name, 120) || tooLong(address, 500) || tooLong(trade, 100) ||
        tooLong(gender, 20) || tooLong(institute, 160) || tooLong(instituteCity, 120) ||
        tooLong(email, 254)) {
      return json({ error: "One or more fields are too long" }, 400);
    }

    const password = String(b.password || "");
    if (!validPassword(password)) {
      return json({ error: "Password needs 8+ characters with a capital, a small letter, a number and a symbol" }, 400);
    }

    /* mobile OTP optional - email OTP se registration chalta rahe (free) */

    const dupEmail = await env.DB.prepare("SELECT email FROM registrations WHERE email = ?").bind(email).first();
    if (dupEmail) return json({ error: "This email is already registered" }, 409);
    const dupMobile = await env.DB.prepare("SELECT email FROM registrations WHERE mobile = ?").bind(mobile).first();
    if (dupMobile) return json({ error: "This mobile number is already registered" }, 409);
    /* per-email OTP cooldown - ek email ko spam na kiya ja sake */
    if (await tooMany(env, "reg-email:" + email, 3, 10 * 60 * 1000)) {
      return json({ error: "Too many OTP requests for this email. Try again later." }, 429);
    }

    const otp = makeOtp();
    /* password plain me nahi - hash karke rakho */
    const pSalt = randomHex(16);
    const pHash = await makePasswordHash(password, pSalt);
    /* Track mobile verification if Firebase token was provided and verified */
    let mobileVerified = 0;
    const idTok2 = String(b.idToken || "");
    if (idTok2) {
      try {
        await verifyMobileToken(env, idTok2, mobile);
        mobileVerified = 1;
      } catch (e) {
        return json({ error: e.message }, 400);
      }
    }
    const payload = JSON.stringify({ name, address, citsNo, mobile, email, trade, gender, institute, instituteCity, passHash: pHash, passSalt: pSalt, mobileVerified });
    await env.DB.prepare(
      "INSERT OR REPLACE INTO otp (email, otp, expires_at, payload) VALUES (?, ?, ?, ?)"
    ).bind(email, await otpHash(env, email, otp), Date.now() + 10 * 60 * 1000, payload).run();

    try {
      await sendMail(env, email, "CITS Attendance - email verification OTP",
        "Your verification OTP: " + otp + "\n\nIt is valid for 10 minutes.");
    } catch (e) {
      console.error("Registration OTP mail failed", e && e.message ? e.message : e);
      try { await env.DB.prepare("DELETE FROM otp WHERE email = ?").bind(email).run(); } catch (e2) {}
      return json({ error: "Could not send verification email. Please try again later." }, 502);
    }
    await audit(env, "registration.start", email, { via: "web" }, "anonymous", ip);
    return json({ ok: true, message: "OTP sent to " + email });
  }

  if (method === "POST" && p === "/api/register/verify-email") {
    if (await tooMany(env, "verify-email:" + ip, 20, 15 * 60 * 1000)) {
      return json({ error: "Too many verification attempts. Try again later." }, 429);
    }
    const b = await body();
    const email = String(b.email || "").trim().toLowerCase();
    const otp = String(b.otp || "").trim();
    const row = await env.DB.prepare("SELECT * FROM otp WHERE email = ?").bind(email).first();
    if (!row) return json({ error: "Send the OTP first" }, 400);
    if (Date.now() > Number(row.expires_at)) {
      await env.DB.prepare("DELETE FROM otp WHERE email = ?").bind(email).run();
      return json({ error: "OTP expired. Send it again." }, 400);
    }
    if (!(await otpMatches(env, email, row.otp, otp))) {
      const key = "otptry:" + email;
      const st = await env.DB.prepare("SELECT value FROM kv WHERE key = ?").bind(key).first();
      let tries = 0;
      try { tries = st ? Number(JSON.parse(st.value).n) || 0 : 0; } catch (e) {}
      tries += 1;
      if (tries >= 5) {
        await env.DB.prepare("DELETE FROM otp WHERE email = ?").bind(email).run();
        await env.DB.prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
          .bind(key, JSON.stringify({ n: 0 })).run();
        return json({ error: "Too many wrong OTPs. Send a new OTP." }, 429);
      }
      await env.DB.prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
        .bind(key, JSON.stringify({ n: tries })).run();
      return json({ error: "Incorrect OTP (" + (5 - tries) + " tries left)" }, 400);
    }

    let pl = {};
    try { pl = JSON.parse(row.payload || "{}"); } catch (e) {}
    const now = new Date().toISOString();

    /* email verify karne wala hi password set kare - dusre ka password na chale */
    const given = String(b.password || "");
    if (given) {
      if (!validPassword(given)) {
        return json({ error: "Password needs 8+ characters with a capital, a small letter, a number and a symbol" }, 400);
      }
      const s2 = randomHex(16);
      pl.passHash = await makePasswordHash(given, s2);
      pl.passSalt = s2;
    }
    if (!pl.passHash || !pl.passSalt) return json({ error: "Please submit the registration form again" }, 400);
    await env.DB.prepare(
      `INSERT INTO registrations
       (email, name, address, cits_no, mobile, trade, gender, institute, institute_city,
         status, email_verified, mobile_verified, via, created_at, pass_hash, pass_salt)
       VALUES (?,?,?,?,?,?,?,?,?,'pending',1,?,'web',?,?,?)
       ON CONFLICT(email) DO UPDATE SET
         name=excluded.name, address=excluded.address, cits_no=excluded.cits_no, mobile=excluded.mobile,
         trade=excluded.trade, gender=excluded.gender, institute=excluded.institute,
         institute_city=excluded.institute_city,
         status=CASE WHEN registrations.status='approved' THEN 'approved' ELSE 'pending' END,
         email_verified=1,
         mobile_verified=MAX(COALESCE(registrations.mobile_verified,0), excluded.mobile_verified),
         created_at=excluded.created_at,
         pass_hash=excluded.pass_hash, pass_salt=excluded.pass_salt`
    ).bind(pl.email || email, pl.name || "", pl.address || "", pl.citsNo || "", pl.mobile || "",
           pl.trade || "", pl.gender || "", pl.institute || "", pl.instituteCity || "",
           pl.mobileVerified ? 1 : 0, now, pl.passHash, pl.passSalt).run();

    await env.DB.prepare("DELETE FROM otp WHERE email = ?").bind(email).run();
    await env.DB.prepare("DELETE FROM kv WHERE key = ?").bind("otptry:" + email).run();
    const regMail = String(pl.email || email).toLowerCase();
    await audit(env, "registration.verify", regMail, { via: "email-otp" }, regMail, ip);
    return json({ ok: true, status: "pending", message: "Email verified. Registration is pending admin approval." });
  }

  if (method === "POST" && p === "/api/register/send-link") {
    if (await tooMany(env, "link:" + ip, 5, 15 * 60 * 1000)) {
      return json({ error: "Too many link requests. Try again in 15 minutes." }, 429);
    }
    const b = await body();
    const ts = await verifyTurnstile(env, b.turnstileToken, ip);
    if (!ts.ok) return json({ error: "Human verification failed or expired. Please complete the check and try again." }, 400);
    const email = String(b.email || "").trim().toLowerCase();
    if (await tooMany(env, "link-email:" + email, 3, 15 * 60 * 1000)) {
      return json({ error: "Too many link requests for this email. Try again later." }, 429);
    }
    const row = await env.DB.prepare("SELECT email FROM otp WHERE email = ?").bind(email).first();
    if (!row) return json({ error: "Submit the registration form first" }, 400);

    const token = crypto.randomUUID().replace(/-/g, "");
    await env.DB.prepare("INSERT INTO links (token, email, expires_at) VALUES (?, ?, ?)")
      .bind(token, email, Date.now() + 30 * 60 * 1000).run();

    const site = String(env.SITE_URL || "https://ritesh04-ai.github.io/Cits-Attendance").replace(/\/$/, "");
    const link = site + "/?verify=" + token;
    try {
      await sendMail(env, email, "CITS Attendance - email verification link",
        "Open this link to verify your registration:\n\n" + link + "\n\nValid for 30 minutes.",
        "<p>Click the button below to verify your registration:</p><p><a href=\"" + link +
        "\" style=\"background:#0F4C81;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none\">Verify email</a></p><p>This link is valid for 30 minutes.</p>");
    } catch (e) {
      console.error("Verification link mail failed", e && e.message ? e.message : e);
      return json({ error: "Could not send verification email. Please try again later." }, 502);
    }
    await audit(env, "registration.link", email, null, "anonymous", ip);
    return json({ ok: true, message: "Verification link sent to " + email });
  }

  if (method === "POST" && p === "/api/register/verify-link") {
    if (await tooMany(env, "verify-link:" + ip, 20, 15 * 60 * 1000)) {
      return json({ error: "Too many verification attempts. Try again later." }, 429);
    }
    const b = await body();
    const token = String(b.token || "").trim();
    const link = await env.DB.prepare("SELECT * FROM links WHERE token = ?").bind(token).first();
    if (!link) return json({ error: "This link is invalid or already used" }, 400);
    if (Date.now() > Number(link.expires_at)) {
      await env.DB.prepare("DELETE FROM links WHERE token = ?").bind(token).run();
      return json({ error: "This link has expired" }, 400);
    }
    const row = await env.DB.prepare("SELECT * FROM otp WHERE email = ?").bind(link.email).first();
    if (!row) return json({ error: "Registration data not found. Fill the form again." }, 400);

    let pl = {};
    try { pl = JSON.parse(row.payload || "{}"); } catch (e) {}
    const now = new Date().toISOString();

    const given2 = String(b.password || "");
    if (given2) {
      if (!validPassword(given2)) {
        return json({ error: "Password needs 8+ characters with a capital, a small letter, a number and a symbol" }, 400);
      }
      const s3 = randomHex(16);
      pl.passHash = await makePasswordHash(given2, s3);
      pl.passSalt = s3;
    }
    await env.DB.prepare(
      `INSERT INTO registrations
       (email, name, address, cits_no, mobile, trade, gender, institute, institute_city,
         status, email_verified, mobile_verified, via, created_at, pass_hash, pass_salt)
       VALUES (?,?,?,?,?,?,?,?,?,'pending',1,?,'link',?,?,?)
       ON CONFLICT(email) DO UPDATE SET
         status=CASE WHEN registrations.status='approved' THEN 'approved' ELSE 'pending' END,
         email_verified=1,
         mobile_verified=MAX(COALESCE(registrations.mobile_verified,0), excluded.mobile_verified),
         created_at=excluded.created_at,
         pass_hash=COALESCE(excluded.pass_hash, registrations.pass_hash),
         pass_salt=COALESCE(excluded.pass_salt, registrations.pass_salt)`
    ).bind(pl.email || link.email, pl.name || "", pl.address || "", pl.citsNo || "", pl.mobile || "",
           pl.trade || "", pl.gender || "", pl.institute || "", pl.instituteCity || "",
           pl.mobileVerified ? 1 : 0, now, pl.passHash || null, pl.passSalt || null).run();

    await env.DB.prepare("DELETE FROM links WHERE token = ?").bind(token).run();
    await env.DB.prepare("DELETE FROM otp WHERE email = ?").bind(link.email).run();
    const linkMail = String(pl.email || link.email).toLowerCase();
    await audit(env, "registration.verify", linkMail, { via: "email-link" }, linkMail, ip);
    return json({ ok: true, status: "pending", message: "Email verified. Registration is pending admin approval." });
  }

  /* Logout: password session ka jti row revoke + Firebase ID token ke liye
     server-side auth_time marker (purane tokens turant band). */
  if (method === "POST" && p === "/api/logout") {
    if (await tooMany(env, "logout:" + ip, 60, 10 * 60 * 1000)) return json({ ok: true });
    const b = await body();
    let actor = "anonymous";
    if (b.session) {
      const s = await readSession(env, String(b.session));
      if (s) { await revokeSessionByJti(env, s.jti); actor = s.email; }
    }
    if (b.idToken) {
      try {
        const g = await verifyGoogleToken(env, String(b.idToken));
        await env.DB.prepare(
          "INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
        ).bind("authrevoked:" + g.email, String(Date.now())).run();
        actor = g.email;
      } catch (e) {}
    }
    if (actor !== "anonymous") await audit(env, "auth.logout", actor, null, actor, ip);
    return json({ ok: true });
  }

  /* Self-service account + data deletion (re-auth required) */
  if (method === "POST" && p === "/api/account/delete") {
    if (await tooMany(env, "acctdel:" + ip, 5, 15 * 60 * 1000)) {
      return json({ error: "Too many attempts. Try again in 15 minutes." }, 429);
    }
    const b = await body();
    if (String(b.confirm || "") !== "DELETE") {
      return json({ error: "Type DELETE to confirm account deletion" }, 400);
    }
    let email = null, via = null;
    if (b.session) {
      const s = await readSession(env, String(b.session));
      if (!s) return json({ error: "Session expired. Please sign in again." }, 401);
      const row = await env.DB.prepare("SELECT email, pass_hash, pass_salt FROM registrations WHERE email = ?")
        .bind(s.email).first();
      if (!row || !row.pass_hash) {
        return json({ error: "Password confirmation is not available for this account. Sign in with Google to confirm." }, 400);
      }
      const pw = String(b.password || "");
      if (!pw) return json({ error: "Enter your password to confirm deletion" }, 400);
      const okPass = await checkPassword(pw, String(row.pass_salt || ""), row.pass_hash);
      if (!okPass) {
        const r2 = await bfFail(env, "acct:" + s.email);
        await audit(env, "account.delete.fail", s.email, { reason: "bad_password" }, s.email, ip);
        return json({ error: r2.locked ? "Too many wrong passwords. Try again in 15 minutes." : "Incorrect password." }, r2.locked ? 429 : 401);
      }
      await bfClear(env, "acct:" + s.email);
      email = s.email; via = "password";
    } else {
      const idTok = String(b.idToken || "");
      if (!idTok) return json({ error: "Sign in again to confirm deletion." }, 401);
      let g;
      try { g = await verifyGoogleToken(env, idTok); }
      catch (e) { return json({ error: e.message }, 401); }
      const fresh = g.authTime && (Date.now() - g.authTime * 1000) <= 10 * 60 * 1000;
      if (!fresh) {
        return json({ error: "Please re-authenticate with Google to confirm deletion.", reauth: true }, 401);
      }
      email = g.email; via = "google";
    }

    await ensureSessionTables(env);
    const mail = String(email).toLowerCase();

    /* archived backups ke JSON payload me se bhi is user ki rows nikaalo (best effort) */
    try {
      const ab = await env.DB.prepare("SELECT id, payload FROM archive_backups").all();
      for (const row of (ab.results || [])) {
        let pl; try { pl = JSON.parse(row.payload); } catch (e) { continue; }
        if (!pl || typeof pl !== "object") continue;
        let changed = false;
        for (const k of ["attendance", "registrations"]) {
          if (!Array.isArray(pl[k])) continue;
          const kept = pl[k].filter((x) => String((x && x.email) || "").toLowerCase() !== mail);
          if (kept.length !== pl[k].length) { pl[k] = kept; changed = true; }
        }
        if (changed) {
          await env.DB.prepare(
            "UPDATE archive_backups SET payload = ?, attendance_count = ?, registrations_count = ? WHERE id = ?"
          ).bind(JSON.stringify(pl), Array.isArray(pl.attendance) ? pl.attendance.length : 0,
                 Array.isArray(pl.registrations) ? pl.registrations.length : 0, row.id).run();
        }
      }
    } catch (e) { console.error("Archive backup scrub failed", e && e.message ? e.message : e); }

    await env.DB.batch([
      env.DB.prepare("DELETE FROM attendance WHERE trainee_id IN (SELECT id FROM trainees WHERE lower(email) = ?)").bind(mail),
      env.DB.prepare("DELETE FROM trainees WHERE lower(email) = ?").bind(mail),
      env.DB.prepare("DELETE FROM registrations WHERE lower(email) = ?").bind(mail),
      env.DB.prepare("DELETE FROM deleted_registrations WHERE lower(email) = ?").bind(mail),
      env.DB.prepare("DELETE FROM archive_attendance WHERE lower(email) = ?").bind(mail),
      env.DB.prepare("DELETE FROM archive_registrations WHERE lower(email) = ?").bind(mail),
      env.DB.prepare("DELETE FROM otp WHERE lower(email) = ? OR lower(email) = ?").bind(mail, "reset:" + mail),
      env.DB.prepare("DELETE FROM links WHERE lower(email) = ?").bind(mail),
      env.DB.prepare("DELETE FROM users WHERE lower(email) = ?").bind(mail),
      env.DB.prepare("DELETE FROM user_sessions WHERE lower(email) = ?").bind(mail),
      env.DB.prepare(
        "DELETE FROM kv WHERE key IN (?,?,?,?,?,?,?,?)"
      ).bind("sv:" + mail, "bf:acct:" + mail, "rsttry:" + mail, "otptry:" + mail,
             "rl:reg-email:" + mail, "rl:rste-email:" + mail, "rl:link-email:" + mail, "rl:reset:" + mail),
      /* purane audit rows me email/name na rahe - action/actor/time rehne dete hain */
      env.DB.prepare("UPDATE admin_audit SET target = 'deleted-account', detail = '' WHERE lower(target) = ?").bind(mail),
      /* purane Firebase ID tokens bhi band */
      env.DB.prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
        .bind("authrevoked:" + mail, String(Date.now()))
    ]);

    await audit(env, "account.delete", "deleted-account", { via: via }, "self", ip);

    /* admin ko best-effort notify karo */
    try {
      const to = adminEmails(env)[0];
      if (to && env.BREVO_API_KEY) {
        await sendMail(env, to, "CITS Attendance - account deleted",
          "A user deleted their account and data via self-service.\nEmail: " + mail + "\nMethod: " + via);
      }
    } catch (e) { /* mail fail ho to deletion undo nahi */ }

    return json({ ok: true, message: "Your account and attendance data have been deleted." });
  }

  if (method === "POST" && p === "/api/password-login") {
    if (await tooMany(env, "login:" + ip, 12, 10 * 60 * 1000)) return json({ error: "Too many sign-in attempts. Try again later." }, 429);
    const b = await body();
    const ts = await verifyTurnstile(env, b.turnstileToken, ip);
    if (!ts.ok) return json({ error: "Human verification failed or expired. Please complete the check and try again." }, 400);
    const ident = String(b.id || "").trim().toLowerCase();
    const password = String(b.password || "");
    if (!ident || !password) return json({ error: "Enter your email / mobile and password" }, 400);

    /* mobile lookup sirf tab jab ident mobile number jaisa ho (email ke digits se galat match na ho) */
    const digits = ident.replace(/[^0-9]/g, "");
    const looksLikeMobile = /^\+?[0-9\s-]{10,15}$/.test(ident) && digits.length >= 10;
    const phone = looksLikeMobile ? digits.slice(-10) : "";

    const row = await env.DB.prepare(
      "SELECT * FROM registrations WHERE lower(email) = ? OR (? <> '' AND mobile = ?)"
    ).bind(ident, phone, phone).first();

    /* canonical lock key - mobile/email dono se ek hi account key */
    const acctKey = row && row.email ? "acct:" + String(row.email).toLowerCase() : "ident:" + ident;

    /* brute force: account lock check */
    const bf = await bfState(env, acctKey);
    if (bf.until && bf.until > Date.now()) {
      const mins = Math.max(1, Math.ceil((bf.until - Date.now()) / 60000));
      return json({ error: "Too many wrong passwords. Try again in " + mins + " minute(s)." }, 429);
    }

    let okPass = false;
    if (row && row.pass_hash) {
      okPass = await checkPassword(password, String(row.pass_salt || ""), row.pass_hash);
    } else {
      /* account missing ho to bhi same PBKDF2 cost - timing/enumeration leak na ho */
      await checkPassword(password, "00000000000000000000000000000000", "pbkdf2$100000$" + "0".repeat(64));
    }
    if (!okPass) {
      const r2 = await bfFail(env, acctKey);
      await audit(env, r2.locked ? "auth.login.locked" : "auth.login.fail",
        row && row.email ? String(row.email).toLowerCase() : ident,
        { locked: r2.locked }, "anonymous", ip);
      if (r2.locked) return json({ error: "Too many wrong passwords. Try again in 15 minutes." }, 429);
      /* missing account aur galat password - same status + same message */
      return json({ error: "Incorrect email/mobile or password." }, 401);
    }
    await bfClear(env, acctKey);
    if (row.pass_hash && !String(row.pass_hash).startsWith("pbkdf2$")) {
      try {
        const up = await makePasswordHash(password, String(row.pass_salt || ""));
        await env.DB.prepare("UPDATE registrations SET pass_hash = ? WHERE email = ?").bind(up, row.email).run();
      } catch (e) {}
    }
    if (row.status !== "approved") {
      return json({
        error: row.status === "rejected"
          ? "Your registration was rejected. Please contact the admin."
          : "Your registration is waiting for admin approval."
      }, 403);
    }

    await env.DB.prepare(
      `INSERT INTO users (email, name, is_admin, last_seen) VALUES (?,?,?,?)
       ON CONFLICT(email) DO UPDATE SET last_seen = excluded.last_seen`
    ).bind(row.email, row.name || "", 0, new Date().toISOString()).run();

    const month = todayIso().slice(0, 7);
    const summary = await buildSummary(env, month);
    const mine = summary.rows.find((r) => (r.email || "").toLowerCase() === String(row.email).toLowerCase()) || null;
    let dash = null, dashErr = null;
    try {
      const mail = String(row.email).toLowerCase();
      let t = await env.DB.prepare("SELECT * FROM trainees WHERE lower(email) = ?").bind(mail).first();
      if (!t) {
        /* purane registration ke liye trainee record khud banao - naya ID random UUID */
        await env.DB.prepare(
          `INSERT INTO trainees (id, name, roll, batch, email, mobile, total_leave, active, updated_at)
           VALUES (?,?,?,?,?,?,?,?,?)
           ON CONFLICT(id) DO NOTHING`
        ).bind(crypto.randomUUID(), row.name || "", row.cits_no || "", row.trade || "", mail,
               row.mobile || "", SESSION_ALLOWED_LEAVE, 1, new Date().toISOString()).run();
        t = await env.DB.prepare("SELECT * FROM trainees WHERE lower(email) = ?").bind(mail).first();
      }
      if (t) dash = await traineeDashboard(env, t, String(b.month || ""));
    } catch (e) {
      console.error("Dashboard load failed", e && e.message ? e.message : e);
      dashErr = "Could not load dashboard data.";
    }
    if (!dash) dash = minimalDash(row);
    const loginMail = String(row.email).toLowerCase();
    const sessionToken = await makeSession(env, row.email);
    await audit(env, "auth.login", loginMail, { method: "password" }, loginMail, ip);
    const pubMine = mine ? publicRow(mine) : null;
    return json({
      ok: true,
      user: { email: row.email, name: row.name, isAdmin: false },
      session: sessionToken,
      summary: { ...summary, rows: pubMine ? [pubMine] : [] }, mine: pubMine, dash, dashErr,
      holidays: await allHolidays(env)
    });
  }

  if (method === "POST" && p === "/api/password-reset") {
    if (await tooMany(env, "reset:" + ip, 8, 15 * 60 * 1000)) return json({ error: "Too many reset attempts. Try again later." }, 429);
    const b = await body();
    const mobile = String(b.mobile || "").replace(/[^0-9]/g, "").slice(-10);
    const password = String(b.password || "");
    if (mobile.length !== 10) return json({ error: "Enter a 10 digit mobile number" }, 400);
    if (!validPassword(password)) {
      return json({ error: "Password needs 8+ characters with a capital, a small letter, a number and a symbol" }, 400);
    }
    try {
      await verifyMobileToken(env, String(b.idToken || ""), mobile);
    } catch (e) {
      return json({ error: e.message }, 401);
    }
    const row = await env.DB.prepare("SELECT email FROM registrations WHERE mobile = ?").bind(mobile).first();
    if (!row) return json({ error: "No account found for this mobile number" }, 404);

    const salt = randomHex(16);
    const passHash = await makePasswordHash(password, salt);
    await env.DB.prepare("UPDATE registrations SET pass_hash = ?, pass_salt = ? WHERE mobile = ?")
      .bind(passHash, salt, mobile).run();
    const acctMail = String(row.email).toLowerCase();
    await bumpSessionVersion(env, acctMail);
    await bfClear(env, "acct:" + acctMail);
    await audit(env, "auth.password_reset", acctMail, { via: "mobile" }, acctMail, ip);
    return json({ ok: true, message: "Password updated. You can sign in now." });
  }

  /* ---------- forgot password via EMAIL (secure) ---------- */
  if (method === "POST" && p === "/api/password-reset/email-otp") {
    if (await tooMany(env, "rste:" + ip, 5, 15 * 60 * 1000)) {
      return json({ error: "Too many attempts. Try again in 15 minutes." }, 429);
    }
    const b = await body();
    const ts = await verifyTurnstile(env, b.turnstileToken, ip);
    if (!ts.ok) return json({ error: "Human verification failed or expired. Please complete the check and try again." }, 400);
    const email = String(b.email || "").trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      return json({ error: "Enter a valid email address" }, 400);
    }
    if (await tooMany(env, "rste-email:" + email, 3, 15 * 60 * 1000)) {
      return json({ error: "Too many reset requests for this email. Try again later." }, 429);
    }
    const row = await env.DB.prepare("SELECT email, name FROM registrations WHERE email = ?").bind(email).first();
    /* user enumeration na ho - hamesha same jawab */
    if (!row) {
      return json({ ok: true, message: "If this email is registered, an OTP has been sent." });
    }
    const otp = makeOtp();
    const otpKey = "reset:" + email;
    await env.DB.prepare(
      "INSERT OR REPLACE INTO otp (email, otp, expires_at, payload) VALUES (?, ?, ?, ?)"
    ).bind(otpKey, await otpHash(env, otpKey, otp), Date.now() + 10 * 60 * 1000, "{}").run();
    await env.DB.prepare("DELETE FROM kv WHERE key = ?").bind("rsttry:" + email).run();
    try {
      await sendMail(env, email, "CITS Attendance - password reset OTP",
        "Your password reset OTP: " + otp + "\n\nIt is valid for 10 minutes.\nIf you did not ask for this, ignore this email.");
    } catch (e) {
      console.error("Password reset OTP mail failed", e && e.message ? e.message : e);
      await env.DB.prepare("DELETE FROM otp WHERE email = ?").bind(otpKey).run();
      return json({ error: "Could not send the email. Try again later." }, 502);
    }
    await audit(env, "auth.password_reset.request", email, { via: "email" }, "anonymous", ip);
    return json({ ok: true, message: "If this email is registered, an OTP has been sent." });
  }

  if (method === "POST" && p === "/api/password-reset/email-verify") {
    if (await tooMany(env, "rstv:" + ip, 10, 15 * 60 * 1000)) {
      return json({ error: "Too many attempts. Try again in 15 minutes." }, 429);
    }
    const b = await body();
    const email = String(b.email || "").trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      return json({ error: "Enter a valid email address" }, 400);
    }
    const otp = String(b.otp || "").trim();
    const password = String(b.password || "");
    if (!validPassword(password)) {
      return json({ error: "Password needs 8+ characters with a capital, a small letter, a number and a symbol" }, 400);
    }
    const key = "reset:" + email;
    const row = await env.DB.prepare("SELECT * FROM otp WHERE email = ?").bind(key).first();
    if (!row) return json({ error: "Request a new OTP." }, 400);
    if (Date.now() > Number(row.expires_at)) {
      await env.DB.prepare("DELETE FROM otp WHERE email = ?").bind(key).run();
      return json({ error: "OTP expired. Request a new one." }, 400);
    }
    if (!(await otpMatches(env, key, row.otp, otp))) {
      const tkey = "rsttry:" + email;
      const st = await env.DB.prepare("SELECT value FROM kv WHERE key = ?").bind(tkey).first();
      let tries = 0;
      try { tries = st ? Number(JSON.parse(st.value).n) || 0 : 0; } catch (e) {}
      tries += 1;
      if (tries >= 5) {
        await env.DB.prepare("DELETE FROM otp WHERE email = ?").bind(key).run();
        await env.DB.prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
          .bind(tkey, JSON.stringify({ n: 0 })).run();
        return json({ error: "Too many wrong OTPs. Request a new one." }, 429);
      }
      await env.DB.prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
        .bind(tkey, JSON.stringify({ n: tries })).run();
      return json({ error: "Incorrect OTP (" + (5 - tries) + " tries left)" }, 400);
    }

    const acct = await env.DB.prepare("SELECT email FROM registrations WHERE email = ?").bind(email).first();
    if (!acct) return json({ error: "No account found for this email" }, 404);

    const salt = randomHex(16);
    const passHash = await makePasswordHash(password, salt);
    await env.DB.prepare("UPDATE registrations SET pass_hash = ?, pass_salt = ? WHERE email = ?")
      .bind(passHash, salt, email).run();
    await bumpSessionVersion(env, email);

    await env.DB.prepare("DELETE FROM otp WHERE email = ?").bind(key).run();
    await env.DB.prepare("DELETE FROM kv WHERE key = ?").bind("bf:acct:" + email).run();
    await env.DB.prepare("DELETE FROM kv WHERE key = ?").bind("rsttry:" + email).run();
    await audit(env, "auth.password_reset", email, { via: "email" }, email, ip);
    return json({ ok: true, message: "Password updated. You can sign in now." });
  }

  if (method === "POST" && p === "/api/web-login") {
    if (await tooMany(env, "weblogin:" + ip, 20, 10 * 60 * 1000)) {
      return json({ error: "Too many sign-in attempts. Try again later." }, 429);
    }
    const b = await body();
    let guser;
    try {
      guser = await verifyGoogleToken(env, String(b.idToken || ""));
    } catch (e) {
      await audit(env, "auth.login.fail", "google", { method: "google", reason: "invalid_token" }, "anonymous", ip);
      return json({ error: e.message }, 401);
    }
    const admins = adminEmails(env);
    const isAdmin = admins.includes(guser.email);

    if (!isAdmin) {
      const ident = guser.email.toLowerCase();
      const reg = await getRegistration(env, ident, "");
      if (!reg) {
        await audit(env, "auth.login.fail", ident, { method: "google", reason: "not_registered" }, "anonymous", ip);
        return json({ error: "Please register first on the website." }, 403);
      }
      if (reg.status !== "approved") {
        await audit(env, "auth.login.fail", ident, { method: "google", reason: reg.status || "not_approved" }, "anonymous", ip);
        return json({
          error: reg.status === "rejected"
            ? "Your registration was rejected. Please contact the admin."
            : "Your registration is waiting for admin approval."
        }, 403);
      }
    }

    await env.DB.prepare(
      `INSERT INTO users (email, name, photo_url, is_admin, last_seen) VALUES (?,?,?,?,?)
       ON CONFLICT(email) DO UPDATE SET name=excluded.name, photo_url=excluded.photo_url,
         is_admin=excluded.is_admin, last_seen=excluded.last_seen`
    ).bind(guser.email, guser.name, guser.picture, isAdmin ? 1 : 0, new Date().toISOString()).run();

    const month = todayIso().slice(0, 7);
    const summary = await buildSummary(env, month);
    const mine = isAdmin ? null : summary.rows.find((r) => (r.email || "").toLowerCase() === guser.email) || null;
    const pubMine = mine ? publicRow(mine) : null;
    await audit(env, "auth.login", guser.email, { method: "google" }, guser.email, ip);
    return json({
      ok: true,
      user: { email: guser.email, name: guser.name, isAdmin },
      summary: isAdmin ? summary : { ...summary, rows: pubMine ? [pubMine] : [] }, mine: pubMine,
      holidays: await allHolidays(env)
    });
  }

  if (method === "POST" && p === "/api/me") {
    if (await tooMany(env, "me:" + ip, 120, 60 * 1000)) return json({ error: "Too many requests. Slow down." }, 429);
    const b = await body();
    let guser;
    try { guser = await whoami(env, b); }
    catch (e) { return json({ error: e.message }, 401); }
    const blockMsg = await assertApproved(env, guser.email);
    if (blockMsg) return json({ error: blockMsg }, 403);
    const t = await env.DB.prepare("SELECT * FROM trainees WHERE lower(email) = ?").bind(guser.email).first();
    if (!t) return json({ error: "No trainee record is linked to your account yet. Ask the admin." }, 404);
    let d, err = null;
    try { d = await traineeDashboard(env, t, String(b.month || "")); }
    catch (e) {
      console.error("Dashboard load failed", e && e.message ? e.message : e);
      err = "Could not load dashboard data.";
      d = minimalDash(t);
    }
    return json(Object.assign({ ok: true, dashErr: err }, d));
  }

  if (method === "POST" && p === "/api/my-history") {
    if (await tooMany(env, "myhist:" + ip, 60, 60 * 1000)) return json({ error: "Too many requests. Slow down." }, 429);
    const b = await body();
    let guser;
    try { guser = await whoami(env, b); } catch (e) { return json({ error: e.message }, 401); }
    const histBlock = await assertApproved(env, guser.email);
    if (histBlock) return json({ error: histBlock }, 403);
    await ensureSessionTables(env);
    const { limit, offset } = pageParams(url, 1000, 2000);
    const histMail = String(guser.email).toLowerCase();
    const totalRow = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM archive_attendance WHERE lower(email) = ?"
    ).bind(histMail).first();
    const r = await env.DB.prepare(
      "SELECT session, date, in_time, out_time, status FROM archive_attendance WHERE lower(email) = ? ORDER BY date DESC LIMIT ? OFFSET ?"
    ).bind(histMail, limit, offset).all();
    const rows = r.results || [];
    const bySession = {};
    rows.forEach(function (x) {
      const k = x.session || "previous";
      if (!bySession[k]) bySession[k] = { session: k, present: 0, absent: 0, leave: 0, days: [] };
      const st = String(x.status || "").toUpperCase();
      if (st === "PRESENT") bySession[k].present++;
      else if (st === "ABSENT") bySession[k].absent++;
      else if (st === "LEAVE") bySession[k].leave++;
      bySession[k].days.push({ date: x.date, in: x.in_time || "", out: x.out_time || "", status: st });
    });
    const histTotal = Number(totalRow && totalRow.n) || 0;
    return json({
      ok: true,
      history: Object.keys(bySession).sort().reverse().map(function (k) { return bySession[k]; }),
      total: histTotal, limit, offset, hasMore: offset + rows.length < histTotal
    });
  }

  if (method === "POST" && p === "/api/my-attendance/save") {
    if (await tooMany(env, "mysave:" + ip, 30, 10 * 60 * 1000)) return json({ error: "Too many attendance uploads. Try again later." }, 429);
    const b = await body();
    let guser;
    try { guser = await whoami(env, b); } catch (e) { return json({ error: e.message }, 401); }
    const blockMsg = await assertApproved(env, guser.email);
    if (blockMsg) return json({ error: blockMsg }, 403);
    const t = await env.DB.prepare("SELECT * FROM trainees WHERE lower(email) = ?").bind(guser.email).first();
    if (!t) return json({ error: "No trainee record is linked to your account yet." }, 404);

    const rows = Array.isArray(b.rows) ? b.rows.slice(0, 400) : [];
    if (!rows.length) return json({ error: "No rows to save" }, 400);

    const now = new Date().toISOString();
    const stmts = [];
    for (const r of rows) {
      const date = String(r.date || "").slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
      if (date > todayIso()) continue;   /* future date allowed nahi */
      const inT = String(r.in || "").slice(0, 8);
      const outT = String(r.out || "").slice(0, 8);
      const timeOk = (v) => v === "" || /^([01]?\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(v);
      if (!timeOk(inT) || !timeOk(outT)) continue;
      const st = String(r.status || "PRESENT").toUpperCase();
      const status = ["PRESENT","ABSENT","LEAVE","HALF","HALF_DAY"].includes(st) ? (st === "HALF" ? "HALF_DAY" : st) : "PRESENT";
      stmts.push(env.DB.prepare(
        `INSERT INTO attendance (id, trainee_id, date, in_time, out_time, status, source, updated_at)
         VALUES (?,?,?,?,?,?,'trainee_pending',?)
         ON CONFLICT(id) DO UPDATE SET status=excluded.status, in_time=excluded.in_time,
           out_time=excluded.out_time, source='trainee_pending', updated_at=excluded.updated_at
         WHERE attendance.source IS NULL OR attendance.source NOT IN ('admin-import', 'admin-approved')`
      ).bind(t.id + "|" + date, t.id, date, inT, outT, status, now));
    }
    if (stmts.length) await env.DB.batch(stmts);
    const d = await traineeDashboard(env, t, String(b.month || ""));
    return json(Object.assign({ ok: true, saved: stmts.length, message: "Attendance submitted for admin verification" }, d));
  }

  if (method === "POST" && p === "/api/my-attendance/delete") {
    if (await tooMany(env, "mydel:" + ip, 10, 10 * 60 * 1000)) return json({ error: "Too many delete requests. Try again later." }, 429);
    const b = await body();
    let guser;
    try { guser = await whoami(env, b); } catch (e) { return json({ error: e.message }, 401); }
    const blockMsg = await assertApproved(env, guser.email);
    if (blockMsg) return json({ error: blockMsg }, 403);
    const t = await env.DB.prepare("SELECT * FROM trainees WHERE lower(email) = ?").bind(guser.email).first();
    if (!t) return json({ error: "No trainee record is linked to your account yet." }, 404);

    const month = String(b.month || "");
    if (!/^\d{4}-\d{2}$/.test(month)) return json({ error: "Valid month required (YYYY-MM)" }, 400);

    const r = await env.DB.prepare(
      "DELETE FROM attendance WHERE trainee_id = ? AND substr(date,1,7) = ? AND source = 'trainee_pending'"
    ).bind(t.id, month).run();

    const d = await traineeDashboard(env, t, month);
    return json(Object.assign({ ok: true, deleted: (r.meta && r.meta.changes) || 0 }, d));
  }

  if (method === "POST" && p === "/api/admin/import-attendance") {
    if (await tooMany(env, "import:" + ip, 10, 10 * 60 * 1000)) return json({ error: "Too many import requests. Try again later." }, 429);
    const b = await body();
    let guser;
    try { guser = await verifyGoogleToken(env, String(b.idToken || "")); }
    catch (e) { return json({ error: e.message }, 401); }
    if (!adminEmails(env).includes(guser.email)) return json({ error: "Admin access required" }, 403);
    const records = Array.isArray(b.records) ? b.records.slice(0, 500) : [];
    if (!records.length) return json({ error: "No attendance rows supplied" }, 400);
    const trainees = await env.DB.prepare("SELECT id, name, roll FROM trainees WHERE active = 1").all();
    const norm = v => String(v || "").trim().toLowerCase().replace(/\s+/g, " ");
    const byName = new Map();
    for (const t of (trainees.results || [])) { byName.set(norm(t.name), t); if (t.roll) byName.set(norm(t.roll), t); }
    const now = new Date().toISOString(), stmts = [];
    let skipped = 0;
    for (const rec of records) {
      const t = byName.get(norm(rec.name));
      const date = String(rec.date || b.date || todayIso()).slice(0, 10);
      if (!t || !/^\d{4}-\d{2}-\d{2}$/.test(date)) { skipped++; continue; }
      const raw = String(rec.status || "PRESENT").toUpperCase();
      const status = ["PRESENT","ABSENT","LEAVE","HALF","HALF_DAY"].includes(raw) ? (raw === "HALF" ? "HALF_DAY" : raw) : "PRESENT";
      const inTime = String(rec.in || "").slice(0, 8), outTime = String(rec.out || "").slice(0, 8);
      stmts.push(env.DB.prepare(
        "INSERT INTO attendance (id, trainee_id, date, in_time, out_time, status, source, updated_at) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET in_time=excluded.in_time, out_time=excluded.out_time, status=excluded.status, source='admin-import', updated_at=excluded.updated_at"
      ).bind(t.id + "|" + date, t.id, date, inTime, outTime, status, "admin-import", now));
    }
    if (stmts.length) await env.DB.batch(stmts);
    await audit(env, "attendance.import", "", { saved: stmts.length, skipped }, guser.email, ip);
    return json({ ok: true, saved: stmts.length, skipped });
  }

  if (method === "POST" && p === "/api/web-attendance") {
    if (await tooMany(env, "webatt:" + ip, 60, 60 * 1000)) return json({ error: "Too many requests. Slow down." }, 429);
    const b = await body();
    let guser;
    try {
      guser = await verifyGoogleToken(env, String(b.idToken || ""));
    } catch (e) {
      return json({ error: e.message }, 401);
    }
    const isAdmin = adminEmails(env).includes(guser.email);
    const month = String(b.month || todayIso().slice(0, 7));
    const summary = await buildSummary(env, month);

    if (isAdmin) return json({ ok: true, summary, holidays: await allHolidays(env) });
    const t = await env.DB.prepare("SELECT id FROM trainees WHERE lower(email) = ?").bind(guser.email).first();
    if (!t) return json({ error: "No trainee record linked to this email" }, 404);
    return json({
      ok: true,
      summary: Object.assign({}, summary, { rows: summary.rows.filter((r) => r.id === t.id).map(publicRow) }),
      holidays: await allHolidays(env)
    });
  }

  /* ---------------- admin ---------------- */

  /* Admin browser login: raw APP_TOKEN ko short-lived server session (sa.) se exchange karo */
  if (method === "POST" && p === "/api/admin/login") {
    const b = await body();
    const given = String(b.token || "") || String(request.headers.get("x-auth-token") || "");
    if (!tokenOk(given, env.APP_TOKEN)) {
      return await adminAuthFail(env, ip, "admin-login");
    }
    try { await env.DB.prepare("DELETE FROM kv WHERE key = ?").bind("rl:admin:" + ip).run(); } catch (e) {}
    const sess = await makeAdminSession(env);
    await audit(env, "admin.login", "browser-session", null, "admin-token", ip);
    return json({ ok: true, token: sess, expiresIn: ADMIN_SESSION_TTL_MS });
  }

  /* Admin browser logout: sa. session ko server-side revoke karo */
  if (method === "POST" && p === "/api/admin/logout") {
    const t = String(request.headers.get("x-auth-token") || "");
    let revoked = false;
    if (t && !tokenOk(t, env.APP_TOKEN)) {
      const as = await readAdminSession(env, t);
      if (as) revoked = await revokeAdminSession(env, t);
    }
    if (revoked) await audit(env, "admin.logout", "browser-session", null, "admin-session", ip);
    return json({ ok: true });
  }

  /* admin gate: raw APP_TOKEN (API clients) ya sa. browser session; failed attempts locked */
  const token = request.headers.get("x-auth-token");
  const rawTokenOk = tokenOk(token, env.APP_TOKEN);
  let adminSession = null;
  if (!rawTokenOk) adminSession = await readAdminSession(env, token);
  if (!rawTokenOk && !adminSession) {
    return await adminAuthFail(env, ip, p);
  }
  const adminActor = rawTokenOk ? "admin-token" : "admin-session";
  // Valid token - clear any failed attempt count for this IP
  try { await env.DB.prepare("DELETE FROM kv WHERE key = ?").bind("rl:admin:" + ip).run(); } catch (e) {}

  if (method === "GET" && p === "/api/registrations") {
    const { limit, offset } = pageParams(url, 200, 500);
    const totalRow = await env.DB.prepare("SELECT COUNT(*) AS n FROM registrations").first();
    const r = await env.DB.prepare(
      "SELECT email, name, cits_no, mobile, trade, gender, institute, institute_city, status, via, created_at FROM registrations ORDER BY CASE status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END, created_at DESC LIMIT ? OFFSET ?"
    ).bind(limit, offset).all();
    const registrations = (r.results || []).map((x) => ({
      email: x.email, name: x.name, citsRegNo: x.cits_no, mobile: x.mobile, trade: x.trade,
      gender: x.gender, institute: x.institute, instituteAddress: x.institute_city,
      status: x.status, via: x.via, createdAt: x.created_at
    }));
    const total = Number(totalRow && totalRow.n) || 0;
    await audit(env, "admin.registrations.list", "", { limit, offset }, adminActor, ip);
    return json({ registrations, total, limit, offset, hasMore: offset + registrations.length < total });
  }

  if (method === "GET" && p === "/api/admin/backup") {
    /* credentials (pass_hash/pass_salt) kabhi export nahi + mobile masked, address excluded */
    const out = { exportedAt: new Date().toISOString(), redacted: true, tables: {} };
    try {
      const regs = await env.DB.prepare(
        "SELECT email, name, cits_no, mobile, trade, gender, institute, institute_city, status, via, created_at, reviewed_at FROM registrations LIMIT 5000"
      ).all();
      out.tables.registrations = (regs.results || []).map((r) => Object.assign({}, r, { mobile: maskMobile(r.mobile) }));
    } catch (e) { out.tables.registrations = []; }
    try {
      const tr = await env.DB.prepare(
        "SELECT id, name, roll, batch, email, mobile, total_leave, active, updated_at FROM trainees LIMIT 5000"
      ).all();
      out.tables.trainees = (tr.results || []).map((r) => Object.assign({}, r, { mobile: maskMobile(r.mobile) }));
    } catch (e) { out.tables.trainees = []; }
    for (const tb of ["attendance", "holidays", "users"]) {
      try {
        const r = await env.DB.prepare("SELECT * FROM " + tb + " LIMIT 5000").all();
        if (tb === "users") {
          out.tables[tb] = (r.results || []).map((u) => ({
            email: u.email, name: u.name || "", is_admin: u.is_admin ? 1 : 0, last_seen: u.last_seen || ""
          }));
        } else {
          out.tables[tb] = r.results || [];
        }
      } catch (e) {
        out.tables[tb] = [];
      }
    }
    await audit(env, "admin.backup.export", "", {
      registrations: out.tables.registrations.length,
      trainees: out.tables.trainees.length,
      attendance: out.tables.attendance.length
    }, adminActor, ip);
    return json(out);
  }

  if (method === "GET" && p === "/api/admin/diag") {
    const cfg = configProblem(env);
    return json({
      version: "2026-12-31-round5",
      origin: requestOrigin(request, env),
      siteUrl: env.SITE_URL || null,
      hasDb: !!env.DB,
      hasToken: !!env.APP_TOKEN,
      hasSessionSecret: !!env.SESSION_SECRET,
      hasOtpPepper: !!env.OTP_PEPPER,
      configOk: !cfg,
      hasBrevo: !!env.BREVO_API_KEY,
      hasMailFrom: !!env.MAIL_FROM,
      project: env.FIREBASE_PROJECT_ID || null,
      time: new Date().toISOString()
    });
  }

  if (method === "GET" && p === "/api/admin/dgt-check") {
    const out = await checkDgtSchedule(env);
    return json(Object.assign({ ok: true }, out));
  }

  if (method === "GET" && p === "/api/admin/sessions") {
    await ensureSessionTables(env);
    const r = await env.DB.prepare("SELECT * FROM sessions ORDER BY start_date DESC").all();
    return json({ sessions: r.results || [] });
  }

  if (method === "POST" && p === "/api/admin/session") {
    const b = await body();
    const code = String(b.code || "").trim();
    const start = String(b.start || "").trim();
    const end = String(b.end || "").trim();
    const after = String(b.archiveAfter || "").trim();
    if (!code || !/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end)) {
      return json({ error: "code, start (YYYY-MM-DD) and end (YYYY-MM-DD) required" }, 400);
    }
    await ensureSessionTables(env);
    const now = new Date().toISOString();
    await env.DB.prepare("UPDATE sessions SET active = 0").run();
    await env.DB.prepare(
      "INSERT INTO sessions (code, start_date, end_date, archive_after, active, created_at) VALUES (?,?,?,?,1,?) " +
      "ON CONFLICT(code) DO UPDATE SET start_date=excluded.start_date, end_date=excluded.end_date, archive_after=excluded.archive_after, active=1"
    ).bind(code, start, end, after || end, now).run();
    await audit(env, "session.set", code, { start, end, archiveAfter: after || end }, adminActor, ip);
    return json({ ok: true, session: { code, start, end, archiveAfter: after || end } });
  }

  if (method === "POST" && p === "/api/admin/archive") {
    const b = await body();
    const code = String(b.code || "").trim();
    await ensureSessionTables(env);
    let sess;
    if (code) sess = await env.DB.prepare("SELECT * FROM sessions WHERE code = ?").bind(code).first();
    if (!sess) sess = await getActiveSession(env);
    if (!sess) return json({ error: "No session found" }, 404);
    const out = await archiveSession(env, sess, { dryRun: !!b.dryRun });
    if (out && out.error) return json(Object.assign({ ok: false }, out), 500);
    if (!b.dryRun) await audit(env, "session.archive", sess.code, { counts: out && out.counts }, adminActor, ip);
    return json(Object.assign({ ok: true }, out));
  }

  if (method === "GET" && p === "/api/admin/setting") {
    return json({
      holidayAbsent: await getHolidayMode(env),
      mobileOtpRequired: await getMobileOtpMode(env),
      imageOcrEnabled: await getImageOcrMode(env)
    });
  }

  if (method === "POST" && p === "/api/admin/setting") {
    const b = await body();
    if (b.holidayAbsent !== undefined) {
      const on = b.holidayAbsent === true || b.holidayAbsent === "true" || b.holidayAbsent === 1;
      await setHolidayMode(env, on);
    }
    if (b.mobileOtpRequired !== undefined) {
      const mo = b.mobileOtpRequired === true || b.mobileOtpRequired === "true" || b.mobileOtpRequired === 1;
      await setMobileOtpMode(env, mo);
    }
    if (b.imageOcrEnabled !== undefined) {
      const io = b.imageOcrEnabled === true || b.imageOcrEnabled === "true" || b.imageOcrEnabled === 1;
      await setImageOcrMode(env, io);
    }
    const holidayAbsent = await getHolidayMode(env);
    const mobileOtpRequired = await getMobileOtpMode(env);
    const imageOcrEnabled = await getImageOcrMode(env);
    await audit(env, "settings.update", "", { holidayAbsent, mobileOtpRequired, imageOcrEnabled }, adminActor, ip);
    return json({ ok: true, holidayAbsent, mobileOtpRequired, imageOcrEnabled });
  }

  if (method === "GET" && p === "/api/admin/stats") {
    if (await tooMany(env, "admin-stats:" + ip, 60, 60 * 1000)) {
      return json({ error: "Too many requests. Slow down." }, 429);
    }
    const total = await env.DB.prepare("SELECT COUNT(*) AS n FROM registrations").first();
    const pending = await env.DB.prepare("SELECT COUNT(*) AS n FROM registrations WHERE status = 'pending'").first();
    const approved = await env.DB.prepare("SELECT COUNT(*) AS n FROM registrations WHERE status = 'approved'").first();
    const trainees = await env.DB.prepare("SELECT COUNT(*) AS n FROM trainees WHERE active = 1").first();
    const users = await env.DB.prepare("SELECT COUNT(*) AS n FROM users").first();
    const attendance = await env.DB.prepare("SELECT COUNT(*) AS n FROM attendance").first();

    const recentUsers = await env.DB.prepare(
      "SELECT email, name, last_seen FROM users ORDER BY last_seen DESC LIMIT 20"
    ).all();

    const recentRegs = await env.DB.prepare(
      "SELECT email, name, cits_no, mobile, trade, institute, status, created_at FROM registrations ORDER BY created_at DESC LIMIT 20"
    ).all();

    const perInstitute = await env.DB.prepare(
      "SELECT institute, COUNT(*) AS n FROM registrations GROUP BY institute ORDER BY n DESC LIMIT 15"
    ).all();

    return json({
      ok: true,
      counts: {
        registrations: (total && total.n) || 0,
        pending: (pending && pending.n) || 0,
        approved: (approved && approved.n) || 0,
        trainees: (trainees && trainees.n) || 0,
        loggedInUsers: (users && users.n) || 0,
        attendanceRows: (attendance && attendance.n) || 0
      },
      recentUsers: (recentUsers.results || []).map((u) => ({
        email: u.email, name: u.name || "", lastSeen: u.last_seen || ""
      })),
      recentRegistrations: (recentRegs.results || []).map((r) => ({
        email: r.email, name: r.name || "", citsNo: r.cits_no || "", mobile: r.mobile || "",
        trade: r.trade || "", institute: r.institute || "", status: r.status || "", createdAt: r.created_at || ""
      })),
      perInstitute: (perInstitute.results || []).map((x) => ({ institute: x.institute || "—", count: x.n })),
      audit: {
        ok: AUDIT_STATE.ok,
        lastFailureAt: AUDIT_STATE.lastFailureAt,
        failures: AUDIT_STATE.failures,
        retentionDays: AUDIT_RETENTION_DAYS,
        retentionRows: AUDIT_RETENTION_ROWS
      }
    });
  }

  if (method === "POST" && p === "/api/registrations/approve") {
    const b = await body();
    const email = String(b.email || "").trim().toLowerCase();
    const action = b.action === "reject" ? "rejected" : "approved";

    if (action === "approved") {
      // Enforce mobile OTP requirement if setting is enabled
      const mobileOtpRequired = await getMobileOtpMode(env);
      if (mobileOtpRequired) {
        const reg = await env.DB.prepare("SELECT mobile_verified FROM registrations WHERE email = ?").bind(email).first();
        if (!reg || !reg.mobile_verified) {
          return json({ error: "Mobile verification required. User must verify mobile OTP first." }, 400);
        }
      }
    }

    const r = await env.DB.prepare("UPDATE registrations SET status = ?, reviewed_at = ? WHERE email = ?")
      .bind(action, new Date().toISOString(), email).run();
    if (!r.meta || r.meta.changes === 0) return json({ error: "Registration not found" }, 404);
    await audit(env, action === "approved" ? "registration.approve" : "registration.reject", email, null, adminActor, ip);
    return json({ ok: true, status: action });
  }

  if (method === "POST" && p === "/api/registrations/delete") {
    const b = await body();
    const email = String(b.email || "").trim().toLowerCase();
    if (!email) return json({ error: "Email is required" }, 400);

    const row = await env.DB.prepare("SELECT * FROM registrations WHERE email = ?").bind(email).first();
    if (!row) return json({ error: "Registration not found" }, 404);

    /* delete se pehle backup - baad me restore ho sake */
    await ensureSessionTables(env);
    const now = new Date().toISOString();
    try {
      await env.DB.prepare(
        `INSERT INTO deleted_registrations
         (email, name, cits_no, mobile, trade, gender, institute, institute_city, address,
          status, deleted_at, deleted_by, payload)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`
      ).bind(row.email, row.name || "", row.cits_no || "", row.mobile || "", row.trade || "",
             row.gender || "", row.institute || "", row.institute_city || "", row.address || "",
             row.status || "", now, "admin", JSON.stringify(row)).run();
    } catch (e) {
      console.error("Registration backup failed", e && e.message ? e.message : e);
      return json({ error: "Backup failed, nothing deleted." }, 500);
    }

    /* row delete nahi - status 'deleted' (data safe, login band) */
    await env.DB.prepare("UPDATE registrations SET status = 'deleted' WHERE email = ?").bind(email).run();
    await audit(env, "registration.delete", email, null, adminActor, ip);
    return json({ ok: true, deleted: email, message: "Trainee deactivated. Record kept for history." });
  }

  if (method === "GET" && p === "/api/admin/deleted") {
    if (await tooMany(env, "admin-del:" + ip, 30, 60 * 1000)) {
      return json({ error: "Too many requests. Slow down." }, 429);
    }
    await ensureSessionTables(env);
    const { limit, offset } = pageParams(url, 100, 500);
    const totalRow = await env.DB.prepare("SELECT COUNT(*) AS n FROM deleted_registrations").first();
    const r = await env.DB.prepare(
      "SELECT email, name, cits_no, institute, deleted_at FROM deleted_registrations ORDER BY deleted_at DESC LIMIT ? OFFSET ?"
    ).bind(limit, offset).all();
    const deleted = r.results || [];
    const total = Number(totalRow && totalRow.n) || 0;
    return json({ deleted, total, limit, offset, hasMore: offset + deleted.length < total });
  }

  if (method === "GET" && p === "/api/admin/audit") {
    if (await tooMany(env, "admin-audit:" + ip, 30, 60 * 1000)) {
      return json({ error: "Too many requests. Slow down." }, 429);
    }
    await ensureSessionTables(env);
    const { limit, offset } = pageParams(url, 100, 500);
    const totalRow = await env.DB.prepare("SELECT COUNT(*) AS n FROM admin_audit").first();
    const r = await env.DB.prepare(
      "SELECT at, actor, action, target, detail, ip FROM admin_audit ORDER BY id DESC LIMIT ? OFFSET ?"
    ).bind(limit, offset).all();
    const entries = r.results || [];
    const total = Number(totalRow && totalRow.n) || 0;
    return json({ entries, total, limit, offset, hasMore: offset + entries.length < total });
  }

  if (method === "POST" && p === "/api/admin/restore") {
    const b = await body();
    const email = String(b.email || "").trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: "Email is not valid" }, 400);
    await ensureSessionTables(env);
    const d = await env.DB.prepare("SELECT payload FROM deleted_registrations WHERE email = ? ORDER BY deleted_at DESC").bind(email).first();
    if (!d || !d.payload) return json({ error: "No backup found for this email" }, 404);
    let row = {};
    try { row = JSON.parse(d.payload); } catch (e) { return json({ error: "Backup is damaged" }, 500); }
    if (!row || typeof row !== "object" || Array.isArray(row)) return json({ error: "Backup is damaged" }, 500);

    /* explicit column whitelist - backup JSON se arbitrary SQL columns nahi */
    const RESTORE_COLS = [
      "email", "name", "address", "cits_no", "mobile", "trade", "gender", "institute",
      "institute_city", "status", "email_verified", "mobile_verified", "via",
      "created_at", "reviewed_at", "pass_hash", "pass_salt"
    ];
    const cols = RESTORE_COLS.filter((c) => Object.prototype.hasOwnProperty.call(row, c));
    if (!cols.includes("email")) return json({ error: "Backup is missing email" }, 500);
    const vals = cols.map((c) => {
      const v = row[c];
      if (c === "email") return email;
      if (c === "email_verified" || c === "mobile_verified") return v ? 1 : 0;
      return v == null ? null : String(v);
    });
    await env.DB.prepare(
      "INSERT OR REPLACE INTO registrations (" + cols.join(",") + ") VALUES (" + cols.map(() => "?").join(",") + ")"
    ).bind(...vals).run();
    await env.DB.prepare("UPDATE registrations SET status = 'approved' WHERE email = ?").bind(email).run();
    await env.DB.prepare("DELETE FROM deleted_registrations WHERE email = ?").bind(email).run();
    await bumpSessionVersion(env, email);
    await bfClear(env, "acct:" + email);
    await audit(env, "registration.restore", email, null, adminActor, ip);
    return json({ ok: true, restored: email });
  }

  if (method === "POST" && p === "/api/registrations/create") {
    const b = await body();
    const email = String(b.email || "").trim().toLowerCase();
    const mobile = String(b.mobile || "").replace(/[^0-9]/g, "").slice(-10);
    const name = String(b.name || "").trim();
    if (!name) return json({ error: "Enter the name" }, 400);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: "Email is not valid" }, 400);
    if (mobile.length !== 10) return json({ error: "Enter a 10 digit mobile number" }, 400);
    if (tooLong(name, 120) || tooLong(email, 254) || tooLong(b.address, 500) || tooLong(b.citsRegNo, 30) ||
        tooLong(b.trade, 100) || tooLong(b.gender, 20) || tooLong(b.institute, 160) ||
        tooLong(b.instituteAddress, 120)) {
      return json({ error: "One or more fields are too long" }, 400);
    }

    await env.DB.prepare(
      `INSERT INTO registrations
       (email, name, address, cits_no, mobile, trade, gender, institute, institute_city,
        status, email_verified, mobile_verified, via, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,'approved',1,0,'admin',?)
       ON CONFLICT(email) DO UPDATE SET
         name=excluded.name, address=excluded.address, cits_no=excluded.cits_no, mobile=excluded.mobile,
         trade=excluded.trade, gender=excluded.gender, institute=excluded.institute,
         institute_city=excluded.institute_city, status='approved', via='admin'`
    ).bind(email, name, String(b.address || "").trim(), String(b.citsRegNo || "").trim(), mobile,
           String(b.trade || "").trim(), String(b.gender || "").trim(),
           String(b.institute || "").trim(), String(b.instituteAddress || "").trim(),
           new Date().toISOString()).run();

    await audit(env, "registration.create", email, { name }, adminActor, ip);
    return json({ ok: true, status: "approved" });
  }

  if (method === "POST" && p === "/api/sync") {
    const b = await body();
    const now = new Date().toISOString();
    const stmts = [];

    for (const t of (Array.isArray(b.trainees) ? b.trainees.slice(0, 1000) : [])) {
      if (!t || !t.id) continue;
      stmts.push(env.DB.prepare(
        `INSERT INTO trainees (id, name, roll, batch, email, mobile, total_leave, active, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?)
         ON CONFLICT(id) DO UPDATE SET name=excluded.name, roll=excluded.roll, batch=excluded.batch,
           email=excluded.email, mobile=excluded.mobile, total_leave=excluded.total_leave,
           active=excluded.active, updated_at=excluded.updated_at`
      ).bind(t.id, t.name || "", t.roll || "", t.batch || "", t.email || "", t.mobile || "",
             Number(t.totalLeaveDays || 12), t.active === false ? 0 : 1, now));
    }

    for (const r of (Array.isArray(b.attendance) ? b.attendance.slice(0, 3000) : [])) {
      if (!r || !r.id) continue;
      stmts.push(env.DB.prepare(
        `INSERT INTO attendance (id, trainee_id, date, in_time, out_time, status, leave_days, source, note, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?)
         ON CONFLICT(id) DO UPDATE SET in_time=excluded.in_time, out_time=excluded.out_time,
           status=excluded.status, leave_days=excluded.leave_days, source=excluded.source,
           note=excluded.note, updated_at=excluded.updated_at`
      ).bind(r.id, r.traineeId || "", r.date || "", r.inTime || null, r.outTime || null,
             r.status || "PRESENT", Number(r.leaveDays || 0), r.source || "manual", r.note || "", now));
    }

    for (const h of (Array.isArray(b.holidays) ? b.holidays.slice(0, 500) : [])) {
      if (!h || !h.date) continue;
      stmts.push(env.DB.prepare("INSERT OR IGNORE INTO holidays (date, name) VALUES (?, ?)")
        .bind(h.date, h.name || "Holiday"));
    }

    if (b.user && b.user.email) {
      stmts.push(env.DB.prepare(
        `INSERT INTO users (email, name, is_admin, last_seen) VALUES (?,?,?,?)
         ON CONFLICT(email) DO UPDATE SET name=excluded.name, last_seen=excluded.last_seen`
      ).bind(String(b.user.email).toLowerCase(), b.user.name || "", b.user.isAdmin ? 1 : 0, now));
    }

    if (stmts.length) await env.DB.batch(stmts);

    // app se aaye trainees ke liye approved registration auto-create
    const created = await env.DB.prepare(
      `INSERT OR IGNORE INTO registrations
        (email, name, cits_no, mobile, trade, status, email_verified, mobile_verified, via, created_at)
       SELECT lower(email), name, roll, mobile, batch, 'approved', 1, 0, 'app-sync', ?
       FROM trainees
       WHERE length(email) > 3 AND length(mobile) = 10`
    ).bind(now).run();

    const counts = await env.DB.prepare(
      "SELECT (SELECT COUNT(*) FROM trainees) AS t, (SELECT COUNT(*) FROM attendance) AS a, (SELECT COUNT(*) FROM holidays) AS h"
    ).first();

    await audit(env, "data.sync", "", {
      trainees: counts ? counts.t : 0, attendance: counts ? counts.a : 0, holidays: counts ? counts.h : 0
    }, adminActor, ip);

    return json({
      ok: true,
      trainees: counts ? counts.t : 0,
      attendance: counts ? counts.a : 0,
      holidays: counts ? counts.h : 0,
      registrationsCreated: created.meta ? created.meta.changes : 0
    });
  }

  if (method === "GET" && p === "/api/summary") {
    const month = url.searchParams.get("month") || todayIso().slice(0, 7);
    const out = await buildSummary(env, month);
    const all = out.rows || [];
    const total = all.length;
    const { limit, offset } = pageParams(url, 500, 500);
    out.rows = all.slice(offset, offset + limit);
    return json(Object.assign({}, out, { total, limit, offset, hasMore: offset + out.rows.length < total }));
  }

  if (method === "GET" && p === "/api/today") {
    const today = todayIso();
    const r = await env.DB.prepare(
      `SELECT a.trainee_id, t.name, a.status, a.in_time, a.out_time
       FROM attendance a LEFT JOIN trainees t ON t.id = a.trainee_id
       WHERE a.date = ? ORDER BY t.name`
    ).bind(today).all();
    return json({
      date: today,
      records: (r.results || []).map((x) => ({
        traineeId: x.trainee_id, name: x.name || x.trainee_id,
        status: x.status, inTime: x.in_time, outTime: x.out_time
      }))
    });
  }

  if (method === "POST" && p === "/api/holidays") {
    const b = await body();
    const date = String(b.date || "").trim();
    const name = String(b.name || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return json({ error: "Date must be YYYY-MM-DD" }, 400);
    if (!name) return json({ error: "Enter the holiday name" }, 400);
    if (tooLong(name, 200)) return json({ error: "Holiday name is too long" }, 400);
    await env.DB.prepare("INSERT OR REPLACE INTO holidays (date, name) VALUES (?, ?)").bind(date, name).run();
    await audit(env, "holiday.save", date, { name }, adminActor, ip);
    return json({ ok: true, holidays: await allHolidays(env) });
  }

  if (method === "DELETE" && p === "/api/holidays") {
    const date = url.searchParams.get("date") || "";
    await env.DB.prepare("DELETE FROM holidays WHERE date = ?").bind(date).run();
    await audit(env, "holiday.delete", date, null, adminActor, ip);
    return json({ ok: true, holidays: await allHolidays(env) });
  }

  // ek baar purana JSON blob (kv table) se data migrate karne ke liye
  if (method === "POST" && p === "/api/migrate") {
    const row = await env.DB.prepare("SELECT value FROM kv WHERE key = 'data'").first();
    if (!row || !row.value) return json({ ok: true, migrated: 0, note: "no legacy data" });
    let legacy = {};
    try { legacy = JSON.parse(row.value); } catch (e) { return json({ error: "legacy data is not valid JSON" }, 400); }

    const now = new Date().toISOString();
    const stmts = [];
    for (const t of legacy.trainees || []) {
      stmts.push(env.DB.prepare(
        `INSERT OR IGNORE INTO trainees (id, name, roll, batch, email, mobile, total_leave, active, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?)`
      ).bind(t.id, t.name || "", t.roll || "", t.batch || "", t.email || "", t.mobile || "",
             Number(t.totalLeaveDays || 12), t.active === false ? 0 : 1, now));
    }
    for (const r of legacy.attendance || []) {
      stmts.push(env.DB.prepare(
        `INSERT OR IGNORE INTO attendance (id, trainee_id, date, in_time, out_time, status, leave_days, source, note, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?)`
      ).bind(r.id, r.traineeId || "", r.date || "", r.inTime || null, r.outTime || null,
             r.status || "PRESENT", Number(r.leaveDays || 0), r.source || "manual", r.note || "", now));
    }
    for (const h of legacy.holidays || []) {
      stmts.push(env.DB.prepare("INSERT OR IGNORE INTO holidays (date, name) VALUES (?, ?)").bind(h.date, h.name || "Holiday"));
    }
    for (const g of legacy.registrations || []) {
      stmts.push(env.DB.prepare(
        `INSERT OR IGNORE INTO registrations
         (email, name, address, cits_no, mobile, trade, gender, institute, institute_city,
          status, email_verified, mobile_verified, via, created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
      ).bind(String(g.email || "").toLowerCase(), g.name || "", g.address || "", g.citsRegNo || "",
             g.mobile || "", g.trade || "", g.gender || "", g.institute || "", g.instituteAddress || "",
             g.status || "pending", g.emailVerified ? 1 : 0, g.mobileVerified ? 1 : 0,
             g.via || "legacy", g.createdAt || now));
    }
    if (stmts.length) await env.DB.batch(stmts);
    await audit(env, "data.migrate", "", { migrated: stmts.length }, adminActor, ip);
    return json({ ok: true, migrated: stmts.length });
  }

  return json({ error: "not found" }, 404);
}

/* ------------------------------------------------------------ dashboard */

function dashboardHtml(nonce, env) {
  const base = String((env && env.SITE_URL) || "https://ritesh04-ai.github.io/Cits-Attendance").replace(/\/+$/, "");
  const siteUrl = escHtml(base + "/");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>CITS Attendance</title>
<style nonce="${nonce}">
 body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#F5F8FB;color:#12212E}
 .wrap{max-width:560px;margin:0 auto;padding:64px 20px}
 .card{background:#fff;border:1px solid #E4ECF3;border-radius:16px;padding:28px}
 h1{font-size:22px;margin:0 0 8px;color:#0F4C81}
 p{color:#5B6B7A;font-size:14px;line-height:1.55;margin:0 0 18px}
 a.btn{display:inline-block;background:#0F4C81;color:#fff;text-decoration:none;font-weight:600;font-size:14px;padding:11px 18px;border-radius:10px}
 .muted{font-size:12px;color:#7A8A98;margin-top:14px}
</style></head>
<body><div class="wrap"><div class="card">
<h1>CITS Attendance</h1>
<p>The web dashboard has moved. Open the CITS Attendance portal to continue.</p>
<a class="btn" href="${siteUrl}">Open CITS Attendance</a>
<div class="muted">API: /api/*</div>
</div></div></body></html>`;
}

/* ---------------------------------------------- DGT schedule watcher */
const DGT_URLS = [
  "https://www.dgt.gov.in/en/CITS",
  "https://nimionlineadmission.in/"
];

async function checkDgtSchedule(env) {
  const target = String(env.NEXT_SESSION_CODE || "2027-28");
  const hits = [];
  for (const url of DGT_URLS) {
    try {
      const r = await fetch(url, { headers: { "User-Agent": "CITS-Attendance-Bot/1.0" } });
      if (!r.ok) continue;
      const txt = await r.text();
      if (txt.indexOf(target) !== -1) hits.push(url);
    } catch (e) { /* network fail - agli baar */ }
  }
  if (!hits.length) return { found: false, target: target };

  /* ek hi din me ek hi mail - kv me flag */
  const key = "dgt:" + target + ":" + todayIso();
  const seen = await env.DB.prepare("SELECT value FROM kv WHERE key = ?").bind(key).first();
  if (seen) return { found: true, target: target, mailed: false, hits: hits };

  await env.DB.prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .bind(key, "1").run();

  let mailed = false;
  try {
    const to = adminEmails(env)[0];
    if (to && env.BREVO_API_KEY) {
      await sendMail(env, to, "DGT schedule update: " + target,
        "DGT/NIMI page par '" + target + "' mila hai.\n\n" + hits.join("\n") +
        "\n\nNaya session banane ke liye:\nPOST /api/admin/session");
      mailed = true;
    }
  } catch (e) {}

  return { found: true, target: target, mailed: mailed, hits: hits };
}

export default {
  /* roz 3 baje IST - session khatam hone par data archive */
  async scheduled(event, env, ctx) {
    try {
      const sess = await getActiveSession(env);
      if (sess && !sess.archived_at) {
        const today = todayIso();
        const cutoff = sess.archive_after || sess.end_date;
        if (cutoff && today > cutoff) {
          await archiveSession(env, sess, {});
        }
      }
    } catch (e) {
      console.error("Scheduled archive check failed", e && e.message ? e.message : e);
    }
    /* roz DGT schedule check - active session na ho to bhi chale */
    try {
      await checkDgtSchedule(env);
    } catch (e) { /* chup-chaap */ }
  },

  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = requestOrigin(request, env);
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }
    let res;
    try {
      const adminRes = adminUiRoute(request, env, url);
      if (adminRes) {
        res = adminRes;
      } else if (isAdminUiPath(url.pathname)) {
        res = plainNotFound();
      } else if (url.pathname === "/" || url.pathname === "") {
        const nonce = randomHex(16);
        const csp = "default-src 'none'; style-src 'nonce-" + nonce +
          "'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
        res = html(dashboardHtml(nonce, env), csp);
      } else if (url.pathname.replace(/\/+$/, "") === "/api/diag") {
        res = json({ version: "2026-12-31-round5", ok: !configProblem(env) });
      } else if (!url.pathname.startsWith("/api/")) {
        /* non-API paths (favicon, scanner probes) -> plain 404, admin auth gate/counter touch nahi hota */
        res = plainNotFound();
      } else if (configProblem(env)) {
        console.error("Worker config error:", configProblem(env));
        res = json({ error: "Server configuration error" }, 503);
      } else {
        res = await handle(request, env);
      }
    } catch (e) {
      console.error("Unhandled request error", e && e.stack ? e.stack : e);
      res = json({ error: "Internal server error" }, 500);
    }
    return withCors(res, origin);
  }
};
