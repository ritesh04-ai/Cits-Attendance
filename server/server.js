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
const crypto = require("crypto");

const PORT = process.env.PORT || 8080;
const TOKEN = process.env.APP_TOKEN || "";
if (TOKEN.length < 32) {
  throw new Error("APP_TOKEN must be set and contain at least 32 characters.");
}
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, "data.json");

function loadData() {
  try {
    const d = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    return {
      trainees: d.trainees || [],
      attendance: d.attendance || [],
      holidays: d.holidays || [],
      users: d.users || [],
      registrations: d.registrations || [],
    };
  } catch (e) {
    return { trainees: [], attendance: [], holidays: [], users: [], registrations: [] };
  }
}

let data = loadData();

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
  return (req.headers["x-auth-token"] || "") === TOKEN;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (c) => {
      raw += c;
      if (raw.length > 8 * 1024 * 1024) reject(new Error("body too large"));
    });
    req.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (e) {
        reject(e);
      }
    });
    req.on("error", reject);
  });
}

function upsert(list, item, key) {
  const i = list.findIndex((x) => x[key] === item[key]);
  if (i >= 0) list[i] = Object.assign({}, list[i], item);
  else list.push(item);
}

// ------------------------------------------------------- dates & holidays

function todayIso() {
  // Attendance dates follow India local time, not the server's UTC date.
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  const part = (type) => parts.find((x) => x.type === type).value;
  return part("year") + "-" + part("month") + "-" + part("day");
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
  const expected = process.env.GOOGLE_CLIENT_ID;
  if (!expected) throw new Error("Server par GOOGLE_CLIENT_ID configure nahi hai");
  if (info.aud !== expected) throw new Error("Client ID match nahi kiya");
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

const pendingOtps = new Map(); // email -> { otp, exp, payload, attempts }
const otpSendTimes = new Map(); // email -> last send timestamp

function smtpReady() {
  return Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);
}

async function sendEmailOtp(email, otp) {
  if (!smtpReady()) throw new Error("Server par email configure nahi hai (SMTP_USER / SMTP_PASS)");
  if (!nodemailer) throw new Error("nodemailer install nahi hai - npm install chalao");
  const t = nodemailer.createTransport({
    service: "gmail",
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
  await t.sendMail({
    from: '"CITS Attendance" <' + process.env.SMTP_USER + '>',
    to: email,
    subject: "CITS Attendance - email verification OTP",
    text: "Aapka verification OTP: " + otp + "\n\nYe 10 minute tak valid hai.\nAgar aapne request nahi ki, is mail ko ignore karo.",
  });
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
    <tbody id="rows"><tr><td colspan="7" class="muted">Data nahi</td></tr></tbody></table>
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
document.getElementById('month').value = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit'}).format(new Date());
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
      : '<tr><td colspan="7" class="muted">Koi trainee nahi</td></tr>';

    await loadHolidays();
    msg.textContent = 'Loaded: '+s.rows.length+' trainees, '+t.rows.length+' records aaj';
  }catch(e){ msg.textContent = 'Error: '+e.message+' (token check karo)'; }
}
async function loadHolidays(){
  const h = await api('/api/holidays');
  document.getElementById('holidays').innerHTML = h.holidays.length ? h.holidays.map(x=>
    '<tr><td>'+esc(x.date)+'</td><td>'+esc(x.name)+'</td>'+
    '<td><button class="ghost" onclick="delHoliday(\\''+x.date+'\\')">Hatao</button></td></tr>').join('')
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

  if (req.method === "POST" && p === "/api/web-login") {
    try {
      const authHeader = req.headers["authorization"] || "";
      const idToken = authHeader.replace(/^Bearer\s+/i, "").trim();
      if (!idToken) return json(res, 401, { error: "Google id token chahiye" });
      const guser = await verifyGoogleToken(idToken);
      const month = url.searchParams.get("month") || todayIso().slice(0, 7);
      const isAdmin = ADMIN_EMAILS.includes(guser.email);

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
    try {
      const b = await readBody(req);
      const name = String(b.name || "").trim();
      const address = String(b.address || "").trim();
      const citsNo = String(b.citsRegNo || "").trim();
      const mobile = String(b.mobile || "").replace(/[^0-9]/g, "").slice(-10);
      const email = String(b.email || "").trim().toLowerCase();
      const trade = String(b.trade || "").trim();
      const gender = String(b.gender || "").trim();

      if (name.length < 3) return json(res, 400, { error: "Poora naam daalo" });
      if (address.length < 5) return json(res, 400, { error: "Address daalo" });
      if (!validCitsNo(citsNo)) return json(res, 400, { error: "CITS registration number sahi nahi hai" });
      if (mobile.length !== 10) return json(res, 400, { error: "10 digit ka mobile number daalo" });
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json(res, 400, { error: "Email sahi nahi hai" });
      if (!trade) return json(res, 400, { error: "Trade chuno" });
      if (!gender) return json(res, 400, { error: "Gender chuno" });

      const regs = data.registrations || (data.registrations = []);
      if (regs.some((r) => r.email === email)) return json(res, 409, { error: "Is email se registration pehle ho chuka hai" });
      if (regs.some((r) => r.mobile === mobile)) return json(res, 409, { error: "Is mobile number se registration pehle ho chuka hai" });

      const lastSent = otpSendTimes.get(email) || 0;
      if (Date.now() - lastSent < 60 * 1000) return json(res, 429, { error: "OTP dobara bhejne se pehle 1 minute rukhein" });
      const otp = String(crypto.randomInt(100000, 1000000));
      pendingOtps.set(email, {
        otp: otp,
        exp: Date.now() + 10 * 60 * 1000,
        attempts: 0,
        payload: { name, address, citsRegNo: citsNo, mobile, email, trade, gender },
      });
      otpSendTimes.set(email, Date.now());

      try {
        await sendEmailOtp(email, otp);
      } catch (mailErr) {
        pendingOtps.delete(email);
        return json(res, 400, { error: mailErr.message });
      }
      return json(res, 200, { ok: true, message: "OTP bhej diya " + email + " par" });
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
      if (!entry) return json(res, 400, { error: "Pehle OTP bhejo" });
      if (Date.now() > entry.exp) { pendingOtps.delete(email); return json(res, 400, { error: "OTP expire ho gaya, dobara bhejo" }); }
      if (entry.attempts >= 5) { pendingOtps.delete(email); return json(res, 429, { error: "OTP attempts limit poori ho gayi. Naya OTP mangayein." }); }
      if (entry.otp !== otp) {
        entry.attempts += 1;
        if (entry.attempts >= 5) pendingOtps.delete(email);
        return json(res, 400, { error: "OTP galat hai" });
      }

      const regs = data.registrations || (data.registrations = []);
      const rec = Object.assign({}, entry.payload, {
        status: "pending",
        createdAt: new Date().toISOString(),
        emailVerified: true,
      });
      const i = regs.findIndex((r) => r.email === email);
      if (i >= 0) regs[i] = rec; else regs.push(rec);
      pendingOtps.delete(email);
      saveData();
      return json(res, 200, { ok: true, status: "pending", message: "Registration ho gaya - admin approval ka intezaar hai" });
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
      if (!rec) return json(res, 404, { error: "Registration nahi mila" });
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
      saveData();
      return json(res, 200, {
        ok: true,
        trainees: data.trainees.length,
        attendance: data.attendance.length,
        holidays: data.holidays.length,
      });
    } catch (e) {
      return json(res, 400, { error: e.message });
    }
  }

  return json(res, 404, { error: "not found" });
});

server.listen(PORT, () => {
  console.log(`CITS Attendance server chal raha hai: http://localhost:${PORT}`);
  console.log("Authentication token configured.");
});
