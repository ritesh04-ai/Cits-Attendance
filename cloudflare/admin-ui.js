/* CITS admin UI (HTML/CSS/JS) - served ONLY by the Worker at /admin/<ADMIN_PATH>/.
   Source lives here (worker bundle); it is NOT in docs/ and NOT on public GitHub Pages.
   Generated from the previous docs/admin.* files with relative API origin. */

export const ADMIN_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<!-- Admin UI: served only by the Worker under the secret ADMIN_PATH; CSP is sent as an HTTP header. -->

<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Cache-Control" content="no-cache, no-store, must-revalidate">
<title>CITS Admin — Monitor</title>
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="#0B2B4A">
<link rel="stylesheet" href="admin.css">
</head>
<body>

<header>
  <div class="logo">CITS Admin</div>
  <div class="spacer"></div>
  <button class="iconbtn hide" id="logoutBtn" aria-label="Log out" title="Log out">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/></svg>
  </button>
  <button class="iconbtn" id="themeBtn" aria-label="Theme">
    <svg id="ti-sys" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="2" y="4" width="20" height="13" rx="2"/><path d="M8 21h8M12 17v4"/></svg>
    <svg id="ti-light" class="hide" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2"/></svg>
    <svg id="ti-dark" class="hide" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>
  </button>
</header>

<div class="wrap">

  <section id="loginView" class="card">
    <h1>Admin sign in</h1>
    <p class="sub">Enter the admin token to see trainee activity.</p>
    <label for="tokIn">Admin token</label>
    <input id="tokIn" type="password" autocomplete="off" placeholder="APP_TOKEN">
    <button class="btn" id="loginBtn">Sign in</button>
    <div class="msg" id="loginMsg"></div>
  </section>

  <section id="dashView" class="hide">
    <div class="card">
      <h1>Overview</h1>
      <p class="sub" id="updated">—</p>
      <div class="grid">
        <div class="stat"><span>Registrations</span><b id="cReg">0</b></div>
        <div class="stat"><span>Approved</span><b id="cApp">0</b></div>
        <div class="stat"><span>Pending</span><b id="cPen">0</b></div>
        <div class="stat"><span>Trainees</span><b id="cTra">0</b></div>
        <div class="stat"><span>Logged in users</span><b id="cUsr">0</b></div>
        <div class="stat"><span>Attendance rows</span><b id="cAtt">0</b></div>
      </div>
      <button class="btn2" id="refreshBtn">Refresh</button>
      <div class="msg" id="statMsg"></div>
      <div class="msg" id="auditState"></div>
    </div>

    <div class="card">
      <h2>Recent logins</h2>
      <div class="list" id="userList"><div class="row">No data</div></div>
    </div>

    <div class="card">
      <h2>Recent registrations</h2>
      <div class="list" id="regList"><div class="row">No data</div></div>
    </div>

    <div class="card">
      <h2>All registrations</h2>
      <div class="list" id="regAllList"><div class="row">No data</div></div>
      <div class="pager">
        <button type="button" class="btn2" id="regPrev" disabled>Prev</button>
        <button type="button" class="btn2" id="regNext" disabled>Next</button>
        <span class="pager-info" id="regPageInfo"></span>
      </div>
    </div>

    <div class="card">
      <h2>By institute</h2>
      <div class="list" id="instList"><div class="row">No data</div></div>
    </div>

    <div class="card">
      <h2>Admin activity</h2>
      <p class="sub">Newest first · 100 per page</p>
      <div class="list" id="auditList"><div class="row">No activity yet</div></div>
      <div class="pager">
        <button type="button" class="btn2" id="auditPrev" disabled>Prev</button>
        <button type="button" class="btn2" id="auditNext" disabled>Next</button>
        <span class="pager-info" id="auditPageInfo"></span>
      </div>
    </div>

    <div class="card">
      <h2>Settings</h2>
      <div class="set-row">
        <div class="set-l"><b>Mobile OTP at registration</b><span>Off = only email OTP (free). On = mobile and email both.</span></div>
        <button type="button" class="sw" id="swMobile">OFF</button>
      </div>
      <div class="set-row">
        <div class="set-l"><b>Holidays counted as absent</b><span>Off = NSTI rule (holidays excluded). On = DGT style.</span></div>
        <button type="button" class="sw" id="swHoliday">OFF</button>
      </div>
      <div class="set-row">
        <div class="set-l"><b>Image OCR upload</b><span>On = PNG/JPG upload shown. Off = only PDF, CSV, XML, Excel.</span></div>
        <button type="button" class="sw" id="swOcr">ON</button>
      </div>
      <div class="hint" id="setMsg"></div>
    </div>
  </section>

</div>

<script src="admin.js" defer></script>
</body>
</html>
`;

export const ADMIN_CSS = `:root{--navy:#0F4C81;--navy2:#0B2B4A;--ink:#0F1B26;--muted:#5B6B7A;--line:#E3E9F0;--bg:#F4F7FA;--card:#fff;--green:#1E7F4F;--red:#C0392B;--amber:#B45309}
[data-theme="dark"]{--ink:#E7EEF6;--muted:#A9BCCE;--line:#243447;--bg:#0C141E;--card:#16222F;--green:#37B57A;--red:#E8695C;--amber:#E0A050}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;line-height:1.55}
header{position:sticky;top:0;z-index:20;background:var(--card);border-bottom:1px solid var(--line);padding:10px 14px;display:flex;align-items:center;gap:10px}
.logo{display:flex;align-items:center;gap:9px;font-weight:800;font-size:15px;color:var(--navy)}
[data-theme="dark"] .logo{color:#8FC4F0}
.logo img{width:30px;height:30px;border-radius:8px}
.spacer{flex:1}
.iconbtn{width:36px;height:36px;display:grid;place-items:center;border:1px solid var(--line);border-radius:10px;background:var(--card);color:var(--ink);cursor:pointer}
.iconbtn svg{width:18px;height:18px}
.wrap{max-width:760px;margin:0 auto;padding:14px 12px 40px}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px;margin-bottom:12px}
h1{font-size:19px;margin:0 0 4px;color:var(--navy);font-weight:800}
[data-theme="dark"] h1{color:#8FC4F0}
p.sub{color:var(--muted);font-size:13px;margin:0 0 12px}
label{display:block;font-size:12px;font-weight:700;color:var(--muted);margin:12px 0 4px}
input{width:100%;height:44px;border:1px solid var(--line);border-radius:11px;background:var(--card);color:var(--ink);font-family:inherit;font-size:15px;padding:0 12px;outline:none}
input:focus{border-color:var(--navy)}
.btn{width:100%;height:46px;margin-top:14px;border:0;border-radius:11px;background:var(--navy);color:#fff;font-family:inherit;font-size:15px;font-weight:800;cursor:pointer}
.btn:disabled{opacity:.5}
.btn2{height:38px;padding:0 14px;border:1px solid var(--line);border-radius:10px;background:var(--card);color:var(--navy);font-weight:800;font-size:12.5px;cursor:pointer;margin-top:12px}
.msg{font-size:12.5px;color:var(--muted);margin-top:10px;min-height:16px}
.msg.err{color:var(--red)}.msg.ok{color:var(--green)}
.hide{display:none !important}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.stat{background:var(--bg);border:1px solid var(--line);border-radius:12px;padding:10px 12px}
.stat span{display:block;font-size:10.5px;font-weight:700;color:var(--muted);text-transform:uppercase;letter-spacing:.5px}
.stat b{font-size:22px;font-weight:800;display:block;margin-top:2px;color:var(--navy)}
[data-theme="dark"] .stat b{color:#8FC4F0}
h2{font-size:14px;margin:16px 0 8px;color:var(--ink);font-weight:800}
.list{border:1px solid var(--line);border-radius:12px;overflow:hidden}
.row{display:flex;justify-content:space-between;gap:10px;padding:9px 11px;border-bottom:1px solid var(--line);font-size:12.5px}
.row:last-child{border-bottom:0}
.row .l{min-width:0}
.row .nm{font-weight:700;color:var(--ink)}
.row .em{font-size:11px;color:var(--muted);word-break:break-all}
.row .r{text-align:right;white-space:nowrap;font-size:11px;color:var(--muted)}
.mtt{margin-top:3px}
.del{margin-top:6px;border:1px solid #E7B4AE;background:#FDECEA;color:#B42318;font-family:inherit;font-size:11px;font-weight:800;padding:5px 9px;border-radius:8px;cursor:pointer}
.del:hover{background:#F9D9D5}
[data-theme="dark"] .del{background:#331714;border-color:#5A2620;color:#F0A9A0}
.set-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 0;border-bottom:1px solid var(--line)}
.set-row:last-of-type{border-bottom:0}
.set-l b{display:block;font-size:13.5px}
.set-l span{display:block;font-size:11.5px;color:var(--muted);margin-top:2px}
.sw{min-width:64px;border:1px solid #CFDDEA;background:#F3F7FB;color:#5B6B7A;font-family:inherit;
    font-size:12px;font-weight:800;padding:8px 12px;border-radius:9px;cursor:pointer}
.sw.on{background:#0F4C81;border-color:#0F4C81;color:#fff}
[data-theme="dark"] .sw{background:#16222F;border-color:#2E4358;color:#AFC6D8}
[data-theme="dark"] .sw.on{background:#1A6AAE;border-color:#1A6AAE;color:#fff}
.chip{font-size:10px;font-weight:800;padding:2px 8px;border-radius:99px}
.chip.p{background:#E6F5EC;color:#1E7F4F}
.chip.a{background:#FDECEA;color:#C0392B}
.chip.w{background:#FFF4DE;color:#B26B00}
.pager{display:flex;align-items:center;gap:8px;margin-top:10px}
.pager .btn2{margin-top:0}
.pager .btn2:disabled{opacity:.45;cursor:default}
.pager-info{font-size:11.5px;color:var(--muted);margin-left:auto}
[data-theme="dark"] .chip.p{background:#10361F;color:#7BE3AC}
[data-theme="dark"] .chip.a{background:#3A1712;color:#F09182}
[data-theme="dark"] .chip.w{background:#3A2A0E;color:#F0C070}
`;

export const ADMIN_JS = `const API = location.origin;
let TOKEN = "";
try { TOKEN = sessionStorage.getItem("cits_admin_token") || ""; } catch(e){}

function $(id){ return document.getElementById(id); }
function esc(s){ return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

async function removeReg(email){
  if (!email) return;
  if (!confirm("Delete " + email + " and all their attendance?")) return;
  msg("statMsg", "Deleting " + email + "...");
  try{
    const r = await fetch(API + "/api/registrations/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Auth-Token": TOKEN },
      body: JSON.stringify({ email: email })
    });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || ("HTTP " + r.status));
    msg("statMsg", "Deleted " + email);
    loadStats().catch(function(){});
  }catch(e){
    msg("statMsg", "Delete failed: " + e.message);
  }
}

function msg(id, t, k){ const el = $(id); if (!el) return; el.textContent = t || ""; el.className = "msg" + (k ? " " + k : ""); }

function applyTheme(mode){
  const m = mode || "system";
  let real = m;
  if (m === "system" && window.matchMedia) real = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  document.documentElement.setAttribute("data-theme", real);
  try { localStorage.setItem("cits_admin_theme", m); } catch(e){}
  $("ti-sys").classList.toggle("hide", m !== "system");
  $("ti-light").classList.toggle("hide", m !== "light");
  $("ti-dark").classList.toggle("hide", m !== "dark");
}
function cycleTheme(){
  let cur = "system";
  try { cur = localStorage.getItem("cits_admin_theme") || "system"; } catch(e){}
  applyTheme(cur === "system" ? "light" : (cur === "light" ? "dark" : "system"));
}
(function(){ let t="system"; try{ t = localStorage.getItem("cits_admin_theme") || "system"; }catch(e){} applyTheme(t); })();

async function doLogin(){
  const tok = ($("tokIn").value || "").trim();
  if (!tok){ msg("loginMsg", "Enter the admin token.", "err"); return; }
  $("loginBtn").disabled = true;
  msg("loginMsg", "Checking...");
  try{
    /* Raw APP_TOKEN browser me store nahi hota: server short-lived sa. session deta hai */
    const r = await fetch(API + "/api/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: tok })
    });
    const d = await r.json().catch(function(){ return {}; });
    if (!r.ok) throw new Error(d.error || ("HTTP " + r.status));
    if (!d.token) throw new Error("Server did not return an admin session.");
    TOKEN = d.token;
    await loadStats();
    try { sessionStorage.setItem("cits_admin_token", TOKEN); } catch(e){}
    $("tokIn").value = "";
    $("loginView").classList.add("hide");
    $("dashView").classList.remove("hide");
    const lb = $("logoutBtn"); if (lb) lb.classList.remove("hide");
    startLock();
    msg("loginMsg", "");
  }catch(e){
    msg("loginMsg", e.message, "err");
    TOKEN = "";
  }finally{ $("loginBtn").disabled = false; }
}



let LOCK_TIMER = null;
const LOCK_MS = 15 * 60 * 1000;

function adminLogout(reason){
  const old = TOKEN;
  TOKEN = "";
  try { sessionStorage.removeItem("cits_admin_token"); } catch(e){}
  const lv = document.getElementById("loginView"), dv = document.getElementById("dashView");
  const lb = document.getElementById("logoutBtn");
  if (lv) lv.classList.remove("hide");
  if (dv) dv.classList.add("hide");
  if (lb) lb.classList.add("hide");
  const ti = document.getElementById("tokIn");
  if (ti) ti.value = "";
  msg("loginMsg", reason || "Logged out.", "ok");
  stopLock();
  /* Server-side session revoke (best effort; local state already cleared) */
  if (old){
    try{
      fetch(API + "/api/admin/logout", { method: "POST", headers: { "X-Auth-Token": old } }).catch(function(){});
    }catch(e){}
  }
}

function startLock(){
  stopLock();
  LOCK_TIMER = setTimeout(function(){
    adminLogout("Session locked after 15 minutes of inactivity. Enter the token again.");
  }, LOCK_MS);
}

function stopLock(){
  if (LOCK_TIMER){ clearTimeout(LOCK_TIMER); LOCK_TIMER = null; }
}

["click","keydown","touchstart","scroll"].forEach(function(ev){
  window.addEventListener(ev, function(){
    if (TOKEN){ startLock(); }
  }, { passive: true });
});

window.addEventListener("visibilitychange", function(){
  if (document.visibilityState === "visible" && TOKEN){ startLock(); }
});

let SETTINGS = { mobileOtpRequired: false, holidayAbsent: false, imageOcrEnabled: true };

async function loadSettings(){
  try{
    const r = await fetch(API + "/api/admin/setting", { headers: { "X-Auth-Token": TOKEN } });
    const d = await r.json();
    if (r.ok) SETTINGS = { mobileOtpRequired: !!d.mobileOtpRequired, holidayAbsent: !!d.holidayAbsent, imageOcrEnabled: d.imageOcrEnabled !== false };
  }catch(e){}
  paintSettings();
}

function paintSettings(){
  const m = document.getElementById("swMobile"), h = document.getElementById("swHoliday"), o = document.getElementById("swOcr");
  if (m){ m.textContent = SETTINGS.mobileOtpRequired ? "ON" : "OFF"; m.classList.toggle("on", SETTINGS.mobileOtpRequired); }
  if (h){ h.textContent = SETTINGS.holidayAbsent ? "ON" : "OFF"; h.classList.toggle("on", SETTINGS.holidayAbsent); }
  if (o){ o.textContent = SETTINGS.imageOcrEnabled ? "ON" : "OFF"; o.classList.toggle("on", SETTINGS.imageOcrEnabled); }
}

async function toggleSetting(key){
  const next = !SETTINGS[key];
  SETTINGS[key] = next;
  paintSettings();
  msg("setMsg", "Saving...");
  try{
    const body = {};
    body[key] = next;
    const r = await fetch(API + "/api/admin/setting", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Auth-Token": TOKEN },
      body: JSON.stringify(body)
    });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || ("HTTP " + r.status));
    SETTINGS = { mobileOtpRequired: !!d.mobileOtpRequired, holidayAbsent: !!d.holidayAbsent, imageOcrEnabled: d.imageOcrEnabled !== false };
    paintSettings();
    msg("setMsg", "Saved.");
  }catch(e){
    SETTINGS[key] = !next;
    paintSettings();
    msg("setMsg", "Could not save: " + e.message);
  }
}

async function loadStats(){
  msg("statMsg", "Loading...");
  const r = await fetch(API + "/api/admin/stats", { headers: { "X-Auth-Token": TOKEN } });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || ("HTTP " + r.status));

  const c = d.counts || {};
  $("cReg").textContent = c.registrations || 0;
  $("cApp").textContent = c.approved || 0;
  $("cPen").textContent = c.pending || 0;
  $("cTra").textContent = c.trainees || 0;
  $("cUsr").textContent = c.loggedInUsers || 0;
  $("cAtt").textContent = c.attendanceRows || 0;
  $("updated").textContent = "Updated " + new Date().toLocaleString("en-IN");

  const au = d.audit || {};
  const as = $("auditState");
  if (as){
    const last = au.lastFailureAt ? fmtDate(au.lastFailureAt) : "never";
    if (au.ok === false){
      as.textContent = "Audit log write FAILED · last failure: " + last + " · total failures: " + (au.failures || 0) +
        " · Check Worker logs.";
      as.className = "msg err";
    } else {
      as.textContent = "Audit log: OK" +
        ((au.failures || 0) > 0 ? " (past failures: " + au.failures + ", last: " + last + ")" : "") +
        " · Retention: " + (au.retentionDays || 90) + " days or last " + (au.retentionRows || 5000) + " entries";
      as.className = "msg ok";
    }
  }

  const us = d.recentUsers || [];
  $("userList").innerHTML = us.length ? us.map(u =>
    '<div class="row"><div class="l"><div class="nm">' + esc(u.name || u.email) + '</div>' +
    '<div class="em">' + esc(u.email) + '</div></div>' +
    '<div class="r">' + esc(fmtDate(u.lastSeen)) + '</div></div>'
  ).join("") : '<div class="row">No logins yet</div>';

  const regs = d.recentRegistrations || [];
  $("regList").innerHTML = regs.length ? regs.map(r => {
    const st = String(r.status || "");
    const chip = st === "approved" ? '<span class="chip p">APPROVED</span>'
      : st === "pending" ? '<span class="chip w">PENDING</span>'
      : '<span class="chip a">REJECTED</span>';
    return '<div class="row"><div class="l"><div class="nm">' + esc(r.name || r.email) + '</div>' +
      '<div class="em">' + esc(r.citsNo || "—") + " · " + esc(r.institute || "—") + '</div></div>' +
      '<div class="r">' + chip + '<div class="mtt">' + esc(fmtDate(r.createdAt)) + '</div>' +
      '<button type="button" class="del" data-email="' + esc(r.email) + '">Remove</button></div></div>';
  }).join("") : '<div class="row">No registrations yet</div>';

  // Event delegation for remove buttons (avoids inline onclick XSS vector)
  $("regList").onclick = function(e) {
    const btn = e.target.closest("button.del[data-email]");
    if (btn) removeReg(btn.dataset.email);
  };

  const inst = d.perInstitute || [];
  $("instList").innerHTML = inst.length ? inst.map(x =>
    '<div class="row"><div class="l"><div class="nm">' + esc(x.institute) + '</div></div>' +
    '<div class="r">' + x.count + '</div></div>'
  ).join("") : '<div class="row">No data</div>';

  msg("statMsg", "");
  loadSettings();
  loadAudit(AUDIT_OFFSET);
  loadRegs(REG_OFFSET);
}

/* Paged admin lists (server limit/offset + total) */
let REG_OFFSET = 0, AUDIT_OFFSET = 0;
const REG_LIMIT = 50, AUDIT_LIMIT = 100;

function paintPager(infoId, prevId, nextId, shown, total, offset, limit){
  const info = $(infoId), prev = $(prevId), next = $(nextId);
  const from = total ? offset + 1 : 0;
  const to = offset + shown;
  if (info) info.textContent = total ? (from + "–" + to + " of " + total) : "None";
  if (prev) prev.disabled = offset <= 0;
  if (next) next.disabled = offset + shown >= total;
}

async function loadRegs(offset){
  const box = $("regAllList");
  if (!box) return;
  REG_OFFSET = Math.max(0, offset || 0);
  try{
    const r = await fetch(API + "/api/registrations?limit=" + REG_LIMIT + "&offset=" + REG_OFFSET,
      { headers: { "X-Auth-Token": TOKEN } });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || ("HTTP " + r.status));
    const list = d.registrations || [];
    box.innerHTML = list.length ? list.map(function(x){
      const st = String(x.status || "");
      const chip = st === "approved" ? '<span class="chip p">APPROVED</span>'
        : st === "pending" ? '<span class="chip w">PENDING</span>'
        : st === "deleted" ? '<span class="chip a">DELETED</span>'
        : '<span class="chip a">REJECTED</span>';
      return '<div class="row"><div class="l"><div class="nm">' + esc(x.name || x.email) + '</div>' +
        '<div class="em">' + esc(x.email) + ' · ' + esc(x.citsRegNo || "—") + ' · ' + esc(x.institute || "—") + '</div></div>' +
        '<div class="r">' + chip + '<div class="mtt">' + esc(fmtDate(x.createdAt)) + '</div>' +
        '<button type="button" class="del" data-email="' + esc(x.email) + '">Remove</button></div></div>';
    }).join("") : '<div class="row">No registrations</div>';
    box.onclick = function(e){
      const btn = e.target.closest("button.del[data-email]");
      if (btn) removeReg(btn.dataset.email);
    };
    const total = Number(d.total) || 0;
    paintPager("regPageInfo", "regPrev", "regNext", list.length, total, REG_OFFSET, REG_LIMIT);
  }catch(e){
    box.innerHTML = '<div class="row">Could not load registrations</div>';
  }
}

async function loadAudit(offset){
  const box = $("auditList");
  if (!box) return;
  AUDIT_OFFSET = Math.max(0, offset || 0);
  try{
    const r = await fetch(API + "/api/admin/audit?limit=" + AUDIT_LIMIT + "&offset=" + AUDIT_OFFSET,
      { headers: { "X-Auth-Token": TOKEN } });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || ("HTTP " + r.status));
    const list = d.entries || [];
    box.innerHTML = list.length ? list.map(x =>
      '<div class="row"><div class="l"><div class="nm">' + esc(x.action || "") + (x.target ? ' · ' + esc(x.target) : '') + '</div>' +
      '<div class="em">' + esc(x.actor || "admin") + (x.ip ? " · " + esc(x.ip) : "") + (x.detail ? " · " + esc(x.detail) : "") + '</div></div>' +
      '<div class="r">' + esc(fmtDate(x.at)) + '</div></div>'
    ).join("") : '<div class="row">No activity yet</div>';
    const total = Number(d.total) || 0;
    paintPager("auditPageInfo", "auditPrev", "auditNext", list.length, total, AUDIT_OFFSET, AUDIT_LIMIT);
  }catch(e){
    box.innerHTML = '<div class="row">Could not load activity</div>';
  }
}

function fmtDate(v){
  if (!v) return "—";
  const d = new Date(v);
  if (isNaN(d.getTime())) return String(v).slice(0, 16);
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short" }) + " " +
         d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
}

/* Event listeners (CSP-safe - koi inline handler nahi) */
document.getElementById("logoutBtn").addEventListener("click", function(){ adminLogout(); });
document.getElementById("themeBtn").addEventListener("click", cycleTheme);
document.getElementById("loginBtn").addEventListener("click", doLogin);
document.getElementById("refreshBtn").addEventListener("click", loadStats);
document.getElementById("swMobile").addEventListener("click", function(){ toggleSetting("mobileOtpRequired"); });
document.getElementById("swHoliday").addEventListener("click", function(){ toggleSetting("holidayAbsent"); });
document.getElementById("swOcr").addEventListener("click", function(){ toggleSetting("imageOcrEnabled"); });
document.getElementById("tokIn").addEventListener("keydown", function(e){
  if (e.key === "Enter"){ e.preventDefault(); doLogin(); }
});
document.getElementById("regPrev").addEventListener("click", function(){ loadRegs(Math.max(0, REG_OFFSET - REG_LIMIT)); });
document.getElementById("regNext").addEventListener("click", function(){ loadRegs(REG_OFFSET + REG_LIMIT); });
document.getElementById("auditPrev").addEventListener("click", function(){ loadAudit(Math.max(0, AUDIT_OFFSET - AUDIT_LIMIT)); });
document.getElementById("auditNext").addEventListener("click", function(){ loadAudit(AUDIT_OFFSET + AUDIT_LIMIT); });

(async function(){
  if (!TOKEN) return;
  /* Purane version me raw APP_TOKEN sessionStorage me tha - use accept nahi karte */
  if (TOKEN.indexOf("sa.") !== 0){
    TOKEN = "";
    try { sessionStorage.removeItem("cits_admin_token"); } catch(err){}
    return;
  }
  try{
    await loadStats();
    $("loginView").classList.add("hide");
    $("dashView").classList.remove("hide");
    $("logoutBtn").classList.remove("hide");
    startLock();
  }catch(e){
    TOKEN = "";
    try { sessionStorage.removeItem("cits_admin_token"); } catch(err){}
    $("dashView").classList.add("hide");
    $("logoutBtn").classList.add("hide");
    $("loginView").classList.remove("hide");
    msg("loginMsg", "Session expired. Enter the admin token again.", "err");
  }
})();
`;
