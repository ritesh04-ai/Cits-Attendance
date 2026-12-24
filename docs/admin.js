const API = "https://citsattendance2.riteshsayam2004.workers.dev";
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
