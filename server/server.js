/*
 * CITS Attendance - sync server + admin dashboard
 * Zero dependencies: sirf Node.js chahiye (v18+).
 *
 *   APP_TOKEN=cits-admin node server.js
 *
 * Endpoints (token header: X-Auth-Token):
 *   GET  /                          -> admin dashboard (browser)
 *   GET  /api/state                 -> poora data JSON
 *   POST /api/sync                  -> app se trainees + attendance + holidays push
 *   GET  /api/summary?month=YYYY-MM -> monthly summary (5-din hafta + holidays)
 *   GET  /api/today                 -> aaj ki hazri
 *   GET  /api/holidays              -> holiday list
 *   POST /api/holidays              -> {action:"add"|"remove", date, name}
 */

const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = process.env.PORT || 8080;
const TOKEN = process.env.APP_TOKEN || "";
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, "data.json");

function loadData() {
  try {
    const d = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    return {
      trainees: d.trainees || [],
      attendance: d.attendance || [],
      holidays: d.holidays || [],
      users: d.users || [],
      registrations: Array.isArray(d.registrations) ? d.registrations : [],
    };
  } catch (e) {
    return { trainees: [], attendance: [], holidays: [], users: [], registrations: [] };
  }
}


// 2026 closed holidays (RDSDE / NSTI Mumbai circular) - pehli baar chalne par seed hote hain
const DEFAULT_HOLIDAYS = [
  { date: "2026-01-26", name: "Republic Day" },
  { date: "2026-03-03", name: "Holi (Dhulivandan)" },
  { date: "2026-03-19", name: "Gudi Padava" },
  { date: "2026-03-21", name: "Id-ul-Fitr (Ramzan Id)" },
  { date: "2026-03-31", name: "Mahavir Jayanti" },
  { date: "2026-04-03", name: "Good Friday" },
  { date: "2026-05-01", name: "Buddha Purnima" },
  { date: "2026-05-27", name: "Id-ul-Zuha (Bakri Id)" },
  { date: "2026-06-26", name: "Muharram" },
  { date: "2026-08-15", name: "Independence Day" },
  { date: "2026-08-26", name: "Id-e-Milad" },
  { date: "2026-09-14", name: "Ganesh Chaturthi" },
  { date: "2026-10-02", name: "Mahatma Gandhi Jayanti" },
  { date: "2026-10-20", name: "Dussehra (Vijayadashami)" },
  { date: "2026-11-08", name: "Diwali (Deepavali)" },
  { date: "2026-11-24", name: "Guru Nanak Jayanti" },
  { date: "2026-12-25", name: "Christmas Day" }
];

let data = loadData();

// Holidays empty hon to 2026 ki list seed karo
if (!data.holidays || data.holidays.length === 0) {
  data.holidays = DEFAULT_HOLIDAYS.slice();
  saveData();
}

function saveData() {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

function json(res, code, obj) {
  res.writeHead(code, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type, X-Auth-Token",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  });
  res.end(JSON.stringify(obj));
}

function authorized(req) {
  const given = String(req.headers["x-auth-token"] || "");
  try {
    const a = Buffer.from(given);
    const b = Buffer.from(TOKEN);
    if (a.length !== b.length) return false;
    return require("crypto").timingSafeEqual(a, b);
  } catch (e) {
    return false;
  }
}

const MAX_BODY = 1024 * 1024; // 1 MiB

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let settled = false;
    req.on("data", (chunk) => {
      if (settled) return;
      size += chunk.length;
      if (size > MAX_BODY) {
        settled = true;
        reject(new Error("body too large (maximum 1 MiB)"));
        req.resume();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (settled) return;
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw ? JSON.parse(raw) : {});
      } catch (e) {
        reject(e);
      }
    });
    req.on("error", (e) => {
      if (!settled) reject(e);
    });
  });
}

function upsert(list, item, key) {
  const i = list.findIndex((x) => x[key] === item[key]);
  if (i >= 0) list[i] = Object.assign({}, list[i], item);
  else list.push(item);
}

// ------------------------------------------------------- dates & holidays

function todayIso() {
  // India timezone (IST) ke hisaab se date - UTC se 5:30 aage
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

function dayOfWeek(dateStr) {
  return new Date(dateStr + "T00:00:00Z").getUTCDay(); // 0 = Sunday, 6 = Saturday
}

function holidaySet() {
  return new Set(data.holidays.map((h) => h.date));
}

/** CITS: 5-din hafta (Mon-Fri). Saturday/Sunday + CNDGT holidays off. */
function isWorkingDay(dateStr, holidays) {
  if (holidays.has(dateStr)) return false;
  const d = dayOfWeek(dateStr);
  return d !== 0 && d !== 6;
}

function workingDays(month, holidays) {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const today = todayIso();
  let count = 0;
  for (let d = 1; d <= last; d++) {
    const key = `${month}-${String(d).padStart(2, "0")}`;
    if (key > today) break;
    if (isWorkingDay(key, holidays)) count++;
  }
  return count;
}


// ------------------------------------------------------- web login (Google)

const ADMIN_EMAILS = (process.env.ADMIN_EMAILS || "riteshsayam2004@gmail.com")
  .split(",")
  .map((x) => x.trim().toLowerCase())
  .filter(Boolean);

/** Google ID token ko Google ke tokeninfo endpoint se verify karta hai. */
async function verifyGoogleToken(idToken) {
  const expected = process.env.GOOGLE_CLIENT_ID;
  if (!expected) throw new Error("Server configuration error: GOOGLE_CLIENT_ID is required");
  if (!idToken) throw new Error("Google ID token is missing");
  const url = "https://oauth2.googleapis.com/tokeninfo?id_token=" + encodeURIComponent(idToken);
  let r;
  try {
    r = await fetch(url, { method: "GET" });
  } catch (e) {
    throw new Error("Google se baat nahi ho payi - server ka internet check karo");
  }
  if (!r.ok) throw new Error("Google token verify nahi hua (expired ya galat)");
  const info = await r.json();
  if (String(info.email_verified) !== "true") throw new Error("Email verified nahi hai");
  if (info.aud !== expected) throw new Error("Client ID match nahi kiya");
  if (!info.exp || Number(info.exp) <= Math.floor(Date.now() / 1000)) {
    throw new Error("Google token expire ho chuka hai");
  }
  if (!info.email) throw new Error("Token me email nahi mila");
  return { email: String(info.email).toLowerCase(), name: info.name || info.email };
}

/** Aaj ki hazri ke rows (dashboard aur API dono ke liye). */
function todayRows() {
  const today = todayIso();
  const hol = holidaySet();
  const holiday = data.holidays.find((h) => h.date === today);
  const working = isWorkingDay(today, hol);
  return data.trainees
    .filter((t) => t.active !== false)
    .map((t) => {
      const r = data.attendance.find((x) => x.traineeId === t.id && x.date === today);
      let status;
      if (r) status = r.status;
      else if (holiday) status = "HOLIDAY";
      else if (!working) status = "WEEKLY OFF";
      else status = "ABSENT";
      return {
        name: t.name,
        roll: t.roll || "",
        email: t.email || "",
        status,
        inTime: r ? r.inTime : null,
        outTime: r ? r.outTime : null,
      };
    });
}


// ---------------------------------------------------------- registrations

let nodemailer = null;
try { nodemailer = require("nodemailer"); } catch (e) { /* optional */ }

const pendingOtps = new Map(); // email -> { otp, exp, payload }
const pendingLinks = new Map(); // token -> { email, exp }
const pendingRegs = new Map(); // email -> payload
const registerHits = new Map(); // ip -> { count, reset }

function rateLimited(req) {
  const ip = (req.headers["x-forwarded-for"] || req.socket.remoteAddress || "x").split(",")[0].trim();
  const now = Date.now();
  const rec = registerHits.get(ip) || { count: 0, reset: now + 60 * 60 * 1000 };
  if (now > rec.reset) { rec.count = 0; rec.reset = now + 60 * 60 * 1000; }
  rec.count++;
  registerHits.set(ip, rec);
  return rec.count > 10; // 1 ghante me 10 registration try
}

function smtpReady() {
  return Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);
}

function mailTransport() {
  if (!nodemailer) throw new Error("nodemailer is not installed. Run npm install.");
  const host = process.env.SMTP_HOST || "smtp-relay.brevo.com";
  const port = Number(process.env.SMTP_PORT || 587);
  return nodemailer.createTransport({
    host: host,
    port: port,
    secure: port === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
}

function mailFrom() {
  return '"CITS Attendance" <' + (process.env.SMTP_FROM || process.env.SMTP_USER || "no-reply@cits.local") + ">";
}

async function sendEmailOtp(email, otp) {
  if (!smtpReady()) throw new Error("Email is not configured on the server (SMTP_USER / SMTP_PASS)");
  const t = mailTransport();
  await t.sendMail({
    from: mailFrom(),
    to: email,
    subject: "CITS Attendance - email verification OTP",
    text: "Aapka verification OTP: " + otp + "\n\nYe 10 minute tak valid hai.\nAgar aapne request nahi ki, is mail ko ignore karo.",
  });
}

async function sendVerifyLink(email, link) {
  if (!smtpReady()) throw new Error("Email is not configured on the server (SMTP_USER / SMTP_PASS)");
  const t = mailTransport();
  await t.sendMail({
    from: mailFrom(),
    to: email,
    subject: "CITS Attendance - email verification link",
    text: "Registration verify karne ke liye is link par click karo:\n\n" + link + "\n\nYe link 30 minute tak valid hai.",
    html: "<p>Registration verify karne ke liye neeche wale button par click karo:</p>" +
          "<p><a href=\"" + link + "\" style=\"background:#0F4C81;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none\">Email verify karo</a></p>" +
          "<p>Ye link 30 minute tak valid hai.</p>",
  });
}



function sha256Hex(str) {
  return require("crypto").createHash("sha256").update(String(str), "utf8").digest("hex");
}
function randomHex(n) {
  return require("crypto").randomBytes(n).toString("hex");
}
function validPassword(pw) {
  const p = String(pw || "");
  return p.length >= 8 && /[A-Z]/.test(p) && /[a-z]/.test(p) && /[0-9]/.test(p) && /[^A-Za-z0-9]/.test(p);
}

async function verifyMobileToken(idToken, mobile) {
  const key = process.env.FIREBASE_API_KEY || "";
  if (!key) throw new Error("Server is missing FIREBASE_API_KEY (Firebase web API key)");
  if (!idToken) throw new Error("Verify your mobile number first");
  const r = await fetch("https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" + key, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken: idToken }),
  });
  let d = {};
  try { d = await r.json(); } catch (e) {}
  if (!r.ok) {
    const m = (d && d.error && d.error.message) || ("HTTP " + r.status);
    throw new Error("Mobile verification failed: " + m);
  }
  const u = (d.users || [])[0];
  if (!u || !u.phoneNumber) throw new Error("Mobile verification failed: no phone number in token");
  const verified = String(u.phoneNumber).replace(/[^0-9]/g, "").slice(-10);
  if (verified !== mobile) throw new Error("This mobile number was not verified. Verify it again.");
  return verified;
}

function validCitsNo(v) {
  return /^[A-Za-z0-9][A-Za-z0-9\/\-]{3,29}$/.test(String(v || "").trim());
}

// ---------------------------------------------------------------- summary

function summary(month) {
  const hol = holidaySet();
  const wd = workingDays(month, hol);
  const holCount = data.holidays.filter((h) => (h.date || "").startsWith(month)).length;

  return data.trainees
    .filter((t) => t.active !== false)
    .map((t) => {
      const recs = data.attendance.filter(
        (r) => r.traineeId === t.id && (r.date || "").startsWith(month)
      );
      const present = recs.filter((r) => r.status === "PRESENT").length;
      const half = recs.filter((r) => r.status === "HALF_DAY").length;
      const leaveUsed =
        recs.filter((r) => r.status === "LEAVE").reduce((s, r) => s + (r.leaveDays || 1), 0) +
        half * 0.5;
      const total = t.totalLeaveDays == null ? 12 : t.totalLeaveDays;
      const absent = Math.max(0, wd - present - half - leaveUsed);
      return {
        name: t.name,
        roll: t.roll || "",
        email: t.email || "",
        present,
        absent,
        halfDays: half,
        leaveUsed,
        leaveRemaining: Math.max(0, total - leaveUsed),
        workingDays: wd,
        holidays: holCount,
      };
    });
}

// --------------------------------------------------------------- dashboard

function dashboardHtml() {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>CITS Attendance - Admin</title>
<style>
 :root{--navy:#0F4C81;--green:#2E7D32;--red:#C62828;--amber:#EF6C00}
 body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#F7F9FC;color:#111}
 header{background:var(--navy);color:#fff;padding:16px 20px}
 header h1{margin:0;font-size:18px}
 header p{margin:4px 0 0;font-size:12px;opacity:.85}
 .wrap{max-width:980px;margin:0 auto;padding:16px}
 .card{background:#fff;border-radius:12px;padding:14px;box-shadow:0 1px 3px rgba(0,0,0,.08);margin-bottom:14px}
 .row{display:flex;gap:10px;flex-wrap:wrap;align-items:center}
 input,button{font-size:14px;padding:9px 12px;border-radius:8px;border:1px solid #cfd8e3}
 button{background:var(--navy);color:#fff;border:none;cursor:pointer}
 button.ghost{background:#eef2f7;color:#0F4C81}
 table{width:100%;border-collapse:collapse;font-size:13px}
 th,td{text-align:left;padding:8px 6px;border-bottom:1px solid #eef2f7}
 th{color:#5b6b7c;font-weight:600;font-size:12px}
 .p{color:var(--green);font-weight:600}.a{color:var(--red);font-weight:600}
 .l{color:var(--amber);font-weight:600}
 .muted{color:#7b8794;font-size:12px}
 h3{margin:0 0 10px;font-size:15px}
</style></head>
<body>
<header><h1>CITS Attendance - Admin</h1><p>5-din hafta (Mon-Fri) + CNDGT holidays | trainee hazri, leave balance, in/out time</p></header>
<div class="wrap">
  <div class="card">
    <div class="row">
      <input id="token" placeholder="Server token" style="flex:1;min-width:180px">
      <input id="month" placeholder="YYYY-MM" style="width:130px">
      <button onclick="load()">Dekho</button>
    </div>
    <p class="muted" id="msg">Token daalkar "Dekho" dabaiye.</p>
  </div>

  <div class="card"><h3>Aaj ki hazri</h3>
    <table><thead><tr><th>Trainee</th><th>Status</th><th>In</th><th>Out</th></tr></thead>
    <tbody id="today"><tr><td colspan="4" class="muted">Data nahi</td></tr></tbody></table>
  </div>

  <div class="card"><h3>Monthly summary</h3>
    <table><thead><tr><th>Trainee</th><th>Present</th><th>Absent</th><th>Half</th><th>Leave liye</th><th>Leave bache</th><th>Working days</th></tr></thead>
    <tbody id="rows"><tr><td colspan="8" class="muted">Data nahi</td></tr></tbody></table>
  </div>

  <div class="card"><h3>Registrations (approval)</h3>
    <p class="muted" style="margin-top:-4px">Trainee ka CITS number verify karke Approve ya Reject dabao.</p>
    <table><thead><tr><th>Naam</th><th>CITS no.</th><th>Institute</th><th>Mobile</th><th>Email</th><th>Trade</th><th>Status</th><th></th></tr></thead>
    <tbody id="regs"><tr><td colspan="8" class="muted">Data nahi</td></tr></tbody></table>
  </div>

  <div class="card"><h3>CNDGT holidays</h3>
    <div class="row" style="margin-bottom:10px">
      <input id="hdate" placeholder="YYYY-MM-DD" style="width:150px">
      <input id="hname" placeholder="Holiday ka naam" style="flex:1;min-width:160px">
      <button onclick="addHoliday()">Add</button>
    </div>
    <table><thead><tr><th>Date</th><th>Naam</th><th></th></tr></thead>
    <tbody id="holidays"><tr><td colspan="3" class="muted">Data nahi</td></tr></tbody></table>
  </div>
</div>
<script>
document.getElementById('month').value = new Date().toISOString().slice(0,7);
function tok(){ return document.getElementById('token').value.trim(); }
async function api(path, opts){
  const o = Object.assign({headers:{'X-Auth-Token':tok(),'Content-Type':'application/json'}}, opts||{});
  const r = await fetch(path, o);
  if(!r.ok) throw new Error('HTTP '+r.status);
  return r.json();
}
async function load(){
  const msg = document.getElementById('msg');
  try{
    const month = document.getElementById('month').value.trim();
    const t = await api('/api/today');
    document.getElementById('today').innerHTML = t.rows.length ? t.rows.map(r=>
      '<tr><td>'+esc(r.name)+'</td><td class="'+(r.status==='PRESENT'?'p':r.status==='ABSENT'?'a':'l')+'">'+
      esc(r.status)+'</td><td>'+(r.inTime||'--:--')+'</td><td>'+(r.outTime||'--:--')+'</td></tr>').join('')
      : '<tr><td colspan="4" class="muted">Aaj ka data nahi</td></tr>';

    const s = await api('/api/summary?month='+encodeURIComponent(month));
    document.getElementById('rows').innerHTML = s.rows.length ? s.rows.map(r=>
      '<tr><td>'+esc(r.name)+'<div class="muted">'+esc(r.roll||'')+'</div></td>'+
      '<td class="p">'+r.present+'</td><td class="a">'+r.absent+'</td><td>'+r.halfDays+'</td>'+
      '<td class="l">'+r.leaveUsed+'</td><td>'+r.leaveRemaining+'</td><td>'+r.workingDays+'</td></tr>').join('')
      : '<tr><td colspan="8" class="muted">Koi trainee nahi</td></tr>';

    await loadHolidays();
    await loadRegs();
    msg.textContent = 'Loaded: '+s.rows.length+' trainees, '+t.rows.length+' records aaj';
  }catch(e){ msg.textContent = 'Error: '+e.message+' (token check karo)'; }
}
async function loadRegs(){
  try{
    const d = await api('/api/registrations');
    const rows = d.registrations || [];
    document.getElementById('regs').innerHTML = rows.length ? rows.map(r => {
      const st = (r.status || 'pending');
      const cls = st === 'approved' ? 'p' : (st === 'rejected' ? 'a' : 'l');
      const btns = st === 'pending'
        ? '<button data-email="' + esc(r.email) + '" data-action="approve">Approve</button> ' +
          '<button class="ghost" data-email="' + esc(r.email) + '" data-action="reject">Reject</button>'
        : '';
      return '<tr><td>' + esc(r.name) + '</td><td>' + esc(r.citsRegNo || '') + '</td>' +
        '<td>' + esc(r.institute || '-') + '</td>' +
        '<td>' + esc(r.mobile || '') + '</td><td>' + esc(r.email) + '</td>' +
        '<td>' + esc(r.trade || '') + '</td>' +
        '<td class="' + cls + '">' + esc(st) + '</td><td>' + btns + '</td></tr>';
    }).join('') : '<tr><td colspan="8" class="muted">Koi registration nahi</td></tr>';
  }catch(e){
    document.getElementById('regs').innerHTML = '<tr><td colspan="8" class="muted">Load fail: ' + esc(e.message) + '</td></tr>';
  }
}

async function approveReg(email, action){
  try{
    await api('/api/registrations/approve', {method:'POST', body: JSON.stringify({email: email, action: action})});
    await loadRegs();
  }catch(e){ alert('Fail: ' + e.message); }
}

async function loadHolidays(){
  const h = await api('/api/holidays');
  document.getElementById('holidays').innerHTML = h.holidays.length ? h.holidays.map(x=>
    '<tr><td>'+esc(x.date)+'</td><td>'+esc(x.name)+'</td>'+
    '<td><button class="ghost" data-date="'+esc(x.date)+'">Hatao</button></td></tr>').join('')
    : '<tr><td colspan="3" class="muted">Koi holiday nahi</td></tr>';
}
async function addHoliday(){
  const date = document.getElementById('hdate').value.trim();
  const name = document.getElementById('hname').value.trim();
  try{
    await api('/api/holidays', {method:'POST', body: JSON.stringify({action:'add', date, name})});
    document.getElementById('hdate').value=''; document.getElementById('hname').value='';
    await loadHolidays();
  }catch(e){ alert('Holiday add nahi hui: '+e.message); }
}
async function delHoliday(date){
  try{ await api('/api/holidays', {method:'POST', body: JSON.stringify({action:'remove', date})}); await loadHolidays(); }
  catch(e){ alert('Hata nahi paye: '+e.message); }
}
document.getElementById('regs').addEventListener('click', event => {
  const button = event.target.closest('button[data-email][data-action]');
  if (button) approveReg(button.dataset.email, button.dataset.action);
});
document.getElementById('holidays').addEventListener('click', event => {
  const button = event.target.closest('button[data-date]');
  if (button) delHoliday(button.dataset.date);
});
function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));}
load();
</script>
</body></html>`;
}

// ------------------------------------------------------------------ routes

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  const p = url.pathname;

  if (req.method === "OPTIONS") return json(res, 200, { ok: true });

  if (req.method === "GET" && (p === "/" || p === "/index.html")) {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    return res.end(dashboardHtml());
  }

  if (req.method === "POST" && p === "/api/password-login") {
    try {
      const b = await readBody(req);
      const ident = String(b.id || "").trim().toLowerCase();
      const phone = ident.replace(/[^0-9]/g, "").slice(-10);
      const password = String(b.password || "");
      if (!ident || !password) return json(res, 400, { error: "Enter your email / mobile and password" });

      const regs = data.registrations || [];
      const row = regs.find((r) => (r.email || "").toLowerCase() === ident) ||
                  regs.find((r) => (r.mobile || "").slice(-10) === phone);
      if (!row || !row.passHash) return json(res, 404, { error: "No password account found for this email or mobile" });

      const hash = sha256Hex(String(row.passSalt || "") + ":" + password);
      if (hash !== row.passHash) return json(res, 401, { error: "Incorrect password" });
      if (row.status !== "approved") {
        return json(res, 403, {
          error: row.status === "rejected"
            ? "Your registration was rejected. Please contact the admin."
            : "Your registration is waiting for admin approval.",
        });
      }
      return json(res, 200, {
        ok: true,
        user: { email: row.email, name: row.name, isAdmin: false },
        holidays: data.holidays || [],
      });
    } catch (e) {
      return json(res, 400, { error: e.message });
    }
  }

  if (req.method === "POST" && p === "/api/password-reset") {
    try {
      const b = await readBody(req);
      const mobile = String(b.mobile || "").replace(/[^0-9]/g, "").slice(-10);
      const password = String(b.password || "");
      if (mobile.length !== 10) return json(res, 400, { error: "Enter a 10 digit mobile number" });
      if (!validPassword(password)) {
        return json(res, 400, { error: "Password needs 8+ characters with a capital, a small letter, a number and a symbol" });
      }
      try {
        await verifyMobileToken(String(b.idToken || ""), mobile);
      } catch (e) {
        return json(res, 401, { error: e.message });
      }
      const regs = data.registrations || [];
      const row = regs.find((r) => (r.mobile || "").slice(-10) === mobile);
      if (!row) return json(res, 404, { error: "No account found for this mobile number" });

      const salt = randomHex(16);
      row.passSalt = salt;
      row.passHash = sha256Hex(salt + ":" + password);
      saveData();
      return json(res, 200, { ok: true, message: "Password updated. You can sign in now." });
    } catch (e) {
      return json(res, 400, { error: e.message });
    }
  }

  if (req.method === "POST" && p === "/api/web-login") {
    try {
      const authHeader = req.headers["authorization"] || "";
      const idToken = authHeader.replace(/^Bearer\s+/i, "").trim();
      if (!idToken) return json(res, 401, { error: "Google id token chahiye" });
      const guser = await verifyGoogleToken(idToken);
      const month = url.searchParams.get("month") || todayIso().slice(0, 7);
      const isAdmin = ADMIN_EMAILS.includes(guser.email);

      // STRICT: sirf registered + approved trainees login kar sakte hain
      if (!isAdmin) {
        const ident = String(guser.email || "").toLowerCase();
        const phone = ident.replace(/[^0-9]/g, "").slice(-10);
        const regs = data.registrations || [];
        const reg = regs.find((r) => (r.email || "").toLowerCase() === ident) ||
                    (phone.length === 10 ? regs.find((r) => (r.mobile || "").slice(-10) === phone) : null);

        if (!reg) {
          return json(res, 403, { error: "Please register first on the website." });
        }
        if (reg.status !== "approved") {
          return json(res, 403, {
            error: reg.status === "rejected"
              ? "Your registration was rejected. Please contact the admin."
              : "Your registration is waiting for admin approval.",
          });
        }
      }

      if (isAdmin) {
        return json(res, 200, {
          role: "admin",
          user: guser,
          month,
          rows: summary(month),
          today: todayRows(),
          holidays: data.holidays,
        });
      }

      const trainee = data.trainees.find(
        (t) => (t.email || "").toLowerCase() === guser.email
      );
      if (!trainee) {
        return json(res, 200, {
          role: "trainee",
          user: guser,
          linked: false,
          month,
          rows: [],
          today: [],
          holidays: data.holidays,
        });
      }
      const all = summary(month).filter((r) => r.name === trainee.name);
      const todayAll = todayRows().filter((r) => r.name === trainee.name);
      return json(res, 200, {
        role: "trainee",
        user: guser,
        linked: true,
        month,
        rows: all,
        today: todayAll,
        holidays: data.holidays,
      });
    } catch (e) {
      return json(res, 401, { error: e.message });
    }
  }

  // Holiday list public hai - website bina login dikhati hai
  if (req.method === "GET" && p === "/api/holidays") {
    return json(res, 200, { holidays: data.holidays.slice().sort((a, b) => a.date.localeCompare(b.date)) });
  }

  if (req.method === "POST" && p === "/api/register") {
    if (rateLimited(req)) return json(res, 429, { error: "Too many attempts. Try again after an hour." });
    try {
      const b = await readBody(req);
      const name = String(b.name || "").trim();
      const address = String(b.address || "").trim();
      const citsNo = String(b.citsRegNo || "").trim();
      const mobile = String(b.mobile || "").replace(/[^0-9]/g, "").slice(-10);
      const email = String(b.email || "").trim().toLowerCase();
      const trade = String(b.trade || "").trim();
      const gender = String(b.gender || "").trim();
      const institute = String(b.institute || "").trim();
      const instituteAddress = String(b.instituteAddress || "").trim();

      if (name.length < 3) return json(res, 400, { error: "Enter the full name" });
      if (address.length < 5) return json(res, 400, { error: "Enter the address" });
      if (!validCitsNo(citsNo)) return json(res, 400, { error: "CITS registration number is not valid" });
      if (mobile.length !== 10) return json(res, 400, { error: "Enter a 10 digit mobile number" });
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json(res, 400, { error: "Email is not valid" });
      if (!trade) return json(res, 400, { error: "Select a trade" });
      if (!gender) return json(res, 400, { error: "Select gender" });

      const password = String(b.password || "");
      if (!validPassword(password)) {
        return json(res, 400, { error: "Password needs 8+ characters with a capital, a small letter, a number and a symbol" });
      }

      const idToken = String(b.idToken || "");
      try {
        await verifyMobileToken(idToken, mobile);
      } catch (e) {
        return json(res, 400, { error: e.message });
      }

      const regs = data.registrations || (data.registrations = []);
      if (regs.some((r) => r.email === email)) return json(res, 409, { error: "This email is already registered" });
      if (regs.some((r) => r.mobile === mobile)) return json(res, 409, { error: "This mobile number is already registered" });

      const otp = String(Math.floor(100000 + Math.random() * 900000));
      const payload = { name, address, citsRegNo: citsNo, mobile, email, trade, gender, institute, instituteAddress };
      pendingRegs.set(email, payload);
      pendingOtps.set(email, {
        otp: otp,
        exp: Date.now() + 10 * 60 * 1000,
        payload: payload,
      });

      try {
        await sendEmailOtp(email, otp);
      } catch (mailErr) {
        pendingOtps.delete(email);
        return json(res, 400, { error: mailErr.message });
      }
      return json(res, 200, { ok: true, message: "OTP sent to " + email });
    } catch (e) {
      return json(res, 400, { error: e.message });
    }
  }

  if (req.method === "POST" && p === "/api/register/send-link") {
    try {
      const b = await readBody(req);
      const email = String(b.email || "").trim().toLowerCase();
      const payload = pendingRegs.get(email);
      if (!payload) return json(res, 400, { error: "Submit the registration form first" });

      const token = require("crypto").randomBytes(24).toString("hex");
      pendingLinks.set(token, { email: email, exp: Date.now() + 30 * 60 * 1000 });

      const site = (process.env.SITE_URL || "https://ritesh04-ai.github.io/Cits-Attendance").replace(/\/$/, "");
      const link = site + "/?verify=" + token;
      await sendVerifyLink(email, link);
      return json(res, 200, { ok: true, message: "Verification link bhej diya " + email + " par" });
    } catch (e) {
      return json(res, 400, { error: e.message });
    }
  }

  if (req.method === "POST" && p === "/api/register/verify-link") {
    try {
      const b = await readBody(req);
      const token = String(b.token || "").trim();
      const entry = pendingLinks.get(token);
      if (!entry) return json(res, 400, { error: "This link is invalid or already used" });
      if (Date.now() > entry.exp) { pendingLinks.delete(token); return json(res, 400, { error: "This link has expired" }); }

      const payload = pendingRegs.get(entry.email);
      if (!payload) return json(res, 400, { error: "Registration data not found. Fill the form again." });

      const regs = data.registrations || (data.registrations = []);
      const rec = Object.assign({}, payload, {
        status: "pending",
        createdAt: new Date().toISOString(),
        emailVerified: true,
        via: "link",
      });
      const i = regs.findIndex((r) => r.email === entry.email);
      if (i >= 0) regs[i] = rec; else regs.push(rec);
      pendingLinks.delete(token);
      pendingRegs.delete(entry.email);
      saveData();
      return json(res, 200, { ok: true, status: "pending", message: "Email verified. Waiting for admin approval." });
    } catch (e) {
      return json(res, 400, { error: e.message });
    }
  }

  if (req.method === "POST" && p === "/api/register/verify-email") {
    try {
      const b = await readBody(req);
      const email = String(b.email || "").trim().toLowerCase();
      const otp = String(b.otp || "").trim();
      const entry = pendingOtps.get(email);
      if (!entry) return json(res, 400, { error: "Send the OTP first" });
      if (Date.now() > entry.exp) { pendingOtps.delete(email); return json(res, 400, { error: "OTP expired. Send it again." }); }
      if (entry.otp !== otp) return json(res, 400, { error: "Incorrect OTP" });

      const regs = data.registrations || (data.registrations = []);
      const salt = randomHex(16);
      const passHash = sha256Hex(salt + ":" + String(entry.payload.password || ""));
      const rec = Object.assign({}, entry.payload, {
        status: "pending",
        createdAt: new Date().toISOString(),
        emailVerified: true,
        passHash,
        passSalt: salt,
      });
      delete rec.password;
      const i = regs.findIndex((r) => r.email === email);
      if (i >= 0) regs[i] = rec; else regs.push(rec);
      pendingOtps.delete(email);
      saveData();
      return json(res, 200, { ok: true, status: "pending", message: "Registration complete. Waiting for admin approval." });
    } catch (e) {
      return json(res, 400, { error: e.message });
    }
  }

  if (!authorized(req)) return json(res, 401, { error: "unauthorized" });

  if (req.method === "GET" && p === "/api/state") {
    return json(res, 200, data);
  }

  if (req.method === "GET" && p === "/api/summary") {
    const month = url.searchParams.get("month") || todayIso().slice(0, 7);
    return json(res, 200, { month, rows: summary(month) });
  }

  if (req.method === "POST" && p === "/api/holidays") {
    try {
      const body = await readBody(req);
      const date = (body.date || "").slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return json(res, 400, { error: "date YYYY-MM-DD me do" });
      if (body.action === "remove") {
        data.holidays = data.holidays.filter((h) => h.date !== date);
      } else {
        data.holidays = data.holidays.filter((h) => h.date !== date);
        data.holidays.push({ date, name: body.name || "Holiday" });
        data.holidays.sort((a, b) => a.date.localeCompare(b.date));
      }
      saveData();
      return json(res, 200, { ok: true, holidays: data.holidays });
    } catch (e) {
      return json(res, 400, { error: e.message });
    }
  }

  if (req.method === "GET" && p === "/api/today") {
    const today = todayIso();
    const holiday = data.holidays.find((h) => h.date === today);
    return json(res, 200, {
      date: today,
      holiday: holiday ? holiday.name : null,
      workingDay: isWorkingDay(today, holidaySet()),
      rows: todayRows(),
    });
  }

  if (req.method === "POST" && p === "/api/registrations/create") {
    try {
      const b = await readBody(req);
      const email = String(b.email || "").trim().toLowerCase();
      const mobile = String(b.mobile || "").replace(/[^0-9]/g, "").slice(-10);
      const name = String(b.name || "").trim();
      if (!name) return json(res, 400, { error: "Enter the name" });
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json(res, 400, { error: "Email is not valid" });
      if (mobile.length !== 10) return json(res, 400, { error: "Enter a 10 digit mobile number" });

      const regs = data.registrations || (data.registrations = []);
      const rec = {
        name: name,
        address: String(b.address || "").trim(),
        citsRegNo: String(b.citsRegNo || "").trim(),
        mobile: mobile,
        email: email,
        trade: String(b.trade || "").trim(),
        gender: String(b.gender || "").trim(),
        institute: String(b.institute || "").trim(),
        instituteAddress: String(b.instituteAddress || "").trim(),
        status: "approved",
        emailVerified: true,
        via: "admin",
        createdAt: new Date().toISOString(),
      };
      const i = regs.findIndex((r) => r.email === email);
      if (i >= 0) regs[i] = Object.assign({}, regs[i], rec); else regs.push(rec);
      saveData();
      return json(res, 200, { ok: true, registration: rec });
    } catch (e) {
      return json(res, 400, { error: e.message });
    }
  }

  if (req.method === "GET" && p === "/api/registrations") {
    return json(res, 200, { registrations: data.registrations || [] });
  }

  if (req.method === "POST" && p === "/api/registrations/approve") {
    try {
      const b = await readBody(req);
      const email = String(b.email || "").trim().toLowerCase();
      const action = b.action === "reject" ? "rejected" : "approved";
      const regs = data.registrations || [];
      const rec = regs.find((r) => r.email === email);
      if (!rec) return json(res, 404, { error: "Registration not found" });
      rec.status = action;
      rec.reviewedAt = new Date().toISOString();
      saveData();
      return json(res, 200, { ok: true, status: action });
    } catch (e) {
      return json(res, 400, { error: e.message });
    }
  }

  if (req.method === "POST" && p === "/api/sync") {
    try {
      const body = await readBody(req);
      (body.trainees || []).forEach((t) => upsert(data.trainees, t, "id"));
      (body.attendance || []).forEach((r) => upsert(data.attendance, r, "id"));
      (body.holidays || []).forEach((h) => {
        if (!data.holidays.some((x) => x.date === h.date)) data.holidays.push(h);
      });
      data.holidays.sort((a, b) => a.date.localeCompare(b.date));
      if (body.user && body.user.email) {
        upsert(data.users, Object.assign({ lastSeen: new Date().toISOString() }, body.user), "email");
      }

      // App se aaye trainees ke liye approved registration auto-create
      const regs = data.registrations || (data.registrations = []);
      let made = 0;
      for (const t of data.trainees) {
        const email = (t.email || "").toLowerCase().trim();
        const mobile = (t.mobile || "").replace(/[^0-9]/g, "").slice(-10);
        if (!email || mobile.length !== 10) continue;
        if (regs.some((r) => r.email === email)) continue;
        regs.push({
          name: t.name,
          address: "",
          citsRegNo: t.roll || "",
          mobile: mobile,
          email: email,
          trade: t.batch || "",
          gender: "",
          status: "approved",
          emailVerified: true,
          via: "app-sync",
          createdAt: new Date().toISOString(),
        });
        made++;
      }

      saveData();
      return json(res, 200, {
        ok: true,
        trainees: data.trainees.length,
        attendance: data.attendance.length,
        holidays: data.holidays.length,
        registrationsCreated: made,
      });
    } catch (e) {
      return json(res, 400, { error: e.message });
    }
  }

  return json(res, 404, { error: "not found" });
});

if (!TOKEN) {
  console.error("Startup blocked: APP_TOKEN environment variable is required. Set a long, random secret before starting the server.");
  process.exit(1);
}

server.listen(PORT, () => {
  console.log(`CITS Attendance server chal raha hai: http://localhost:${PORT}`);
  console.log("Authentication token configured.");
});
