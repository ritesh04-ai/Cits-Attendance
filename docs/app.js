const API = "https://citsattendance2.riteshsayam2004.workers.dev";
const DAY = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
const MON = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
let SESSION = "";
try { SESSION = sessionStorage.getItem("cits_app_session") || ""; } catch(e){}

/* ---------- theme ---------- */
function applyTheme(mode){
  const m = mode || "system";
  let real = m;
  if (m === "system" && window.matchMedia) real = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  document.documentElement.setAttribute("data-theme", real);
  try { localStorage.setItem("cits_app_theme", m); } catch(e){}
  document.getElementById("ti-sys").classList.toggle("hide", m !== "system");
  document.getElementById("ti-light").classList.toggle("hide", m !== "light");
  document.getElementById("ti-dark").classList.toggle("hide", m !== "dark");
}
function cycleTheme(){
  let cur = "system";
  try { cur = localStorage.getItem("cits_app_theme") || "system"; } catch(e){}
  applyTheme(cur === "system" ? "light" : (cur === "light" ? "dark" : "system"));
}
(function(){
  let t = "system";
  try { t = localStorage.getItem("cits_app_theme") || "system"; } catch(e){}
  applyTheme(t);
})();

/* ---------- helpers ---------- */
function $(id){ return document.getElementById(id); }
function esc(s){ return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function msg(id, txt, kind){ const el = $(id); if (!el) return; el.textContent = txt || ""; el.className = "msg" + (kind ? " " + kind : ""); }

async function api(path, body){
  const r = await fetch(API + path, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body || {})
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || ("HTTP " + r.status));
  return d;
}

/* ---------- login ---------- */
async function doLogin(){
  const id = ($("idIn").value || "").trim();
  const pw = $("pwIn").value || "";
  if (!id || !pw){ msg("loginMsg", "Enter your email / mobile and password.", "err"); return; }
  $("loginBtn").disabled = true;
  msg("loginMsg", "Signing in...");
  try{
    let captchaToken = "";
    try { await window.tsRender("ts-login", "login"); captchaToken = await window.tsToken("login"); } catch(e){}
    const d = await api("/api/password-login", { id: id, password: pw, turnstileToken: captchaToken });
    if (window.tsReset) window.tsReset("login");
    SESSION = d.session || "";
    try { sessionStorage.setItem("cits_app_session", SESSION); } catch(e){}
    if (d.dash) showDash(d.dash);
    else { const m = await api("/api/me", { session: SESSION }); showDash(m); }
    msg("loginMsg", "");
  }catch(e){
    msg("loginMsg", e.message, "err");
  }finally{
    $("loginBtn").disabled = false;
  }
}

function signOut(){
  const old = SESSION;
  SESSION = "";
  try { sessionStorage.removeItem("cits_app_session"); } catch(e){}
  $("dashView").classList.add("hide");
  $("loginView").classList.remove("hide");
  $("outBtn").classList.add("hide");
  $("pwIn").value = "";
  if (old){
    try{
      fetch(API + "/api/logout", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session: old })
      }).catch(function(){});
    }catch(e){}
  }
}

/* ---------- dashboard ---------- */
function showDash(dash){
  $("loginView").classList.add("hide");
  $("dashView").classList.remove("hide");
  $("outBtn").classList.remove("hide");
  renderDash(dash);
  loadHolidays();
  window.scrollTo({ top: 0 });
}

function renderDash(dash){
  const t = dash.trainee || {}, st = dash.stats || {};
  const pct = Number(st.percent || 0);
  const low = pct < 80;

  $("dName").textContent = t.name || "—";
  $("dMeta").textContent = "CITS: " + (t.roll || "—") + " · " + (t.batch || "—");

  $("sPresent").textContent = st.present || 0;
  $("sAbsent").textContent = st.absent || 0;
  $("sLeave").textContent = st.leaveLeft || 0;
  $("sUsed").textContent = st.leaveUsed || 0;
  $("sWork").textContent = (st.workingDays || 0) + " / " + ((dash.session && dash.session.workingDays) || 0);
  $("sPct").textContent = pct + "%";
  $("sPct").style.color = low ? "var(--red)" : "var(--green)";

  $("dTotal").innerHTML = "Total present: <b>" + (st.present || 0) + " days</b> · Working days: <b>" + (st.workingDays || 0) + "</b> · Total hours: <b>" + (st.hours || 0) + "</b>";
  $("dBar").style.width = Math.min(100, pct) + "%";
  $("dBar").className = "fill" + (low ? " low" : "");
  $("dNote").innerHTML = "NSTI requires <b>80%</b> attendance. Yours: <b>" + pct + "%</b>" +
    (low ? " — " + (80 - pct).toFixed(1) + "% more needed." : " — you are above 80%.");

  $("lTotal").textContent = (st.totalLeave || 38) + " days";
  $("lUsed").textContent = (st.leaveUsed || 0) + " days";
  $("lLeft").textContent = (st.leaveLeft || 0) + " days";
  $("lNote").textContent = "You can take " + (st.safeLeaves || 0) + " more days off and still keep 80% attendance.";

  const sel = $("monthSel");
  const months = (dash.months || []).slice().reverse();
  sel.innerHTML = months.map(m => '<option value="' + m + '"' + (m === dash.month ? " selected" : "") + ">" + m + "</option>").join("");

  const days = dash.days || [];
  $("dayCount").textContent = days.length + " days";
  $("rowsBody").innerHTML = days.length ? days.map(function(x, i){
    const s = String(x.status || "");
    let chip = '<span class="chip w">WEEKEND</span>';
    if (s === "PRESENT") chip = '<span class="chip p">PRESENT</span>';
    else if (s === "ABSENT") chip = '<span class="chip a">ABSENT</span>';
    else if (s === "LEAVE") chip = '<span class="chip l">LEAVE</span>';
    else if (s === "HALF") chip = '<span class="chip p">HALF</span>';
    else if (s === "HOLIDAY") chip = '<span class="chip h">HOLIDAY</span>';
    else if (s === "UPCOMING") chip = '<span class="chip w">—</span>';
    const d = new Date(x.date + "T00:00:00Z");
    const dt = String(d.getUTCDate()).padStart(2,"0") + "-" + String(d.getUTCMonth()+1).padStart(2,"0") + "-" + d.getUTCFullYear();
    const h = Number(x.hours || 0);
    let hrs = "—";
    if (h > 0){
      const sec = Math.round(h * 3600);
      hrs = String(Math.floor(sec/3600)).padStart(2,"0") + ":" + String(Math.floor((sec%3600)/60)).padStart(2,"0") + ":" + String(sec%60).padStart(2,"0");
    }
    return "<tr><td>" + (i+1) + "</td><td>" + dt + '<div class="wd">' + (DAY[x.weekday] || "") + "</div></td>" +
      "<td>" + esc(x.locationIn || "—") + "</td><td>" + esc(x.locationOut || "—") + "</td>" +
      "<td>" + esc(x.in || "—") + "</td><td>" + esc(x.out || "—") + "</td>" +
      "<td>" + hrs + "</td><td>" + chip + "</td></tr>";
  }).join("") : '<tr><td colspan="8">No records</td></tr>';
}

/* Holidays ka single source worker /api/holidays hai (D1 table) - client par
   duplicate fallback list nahi. Display: sirf agla ek upcoming holiday. */
function renderHolidays(list, box){
  const todayIso = new Date().toISOString().slice(0, 10);
  list = (list || []).filter(h => h && h.date && h.date >= todayIso)
                     .sort((a, b) => a.date < b.date ? -1 : 1)
                     .slice(0, 1);
  if (!list.length){
    box.innerHTML = '<div class="hempty">No upcoming holidays.</div>';
    return;
  }
  box.innerHTML = list.map(h => {
    const dt = new Date(h.date + 'T00:00:00');
    const day = String(dt.getDate()).padStart(2, "0");
    const mon = MON[dt.getMonth()];
    const full = dt.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    return '<div class="hol"><b>' + day + ' ' + mon + '</b>' +
           '<div class="nm">' + esc(h.name) + '</div>' +
           '<div class="sub">' + esc(full) + '</div></div>';
  }).join("");
}

async function loadHolidays(){
  const box = $("holList");
  if (!box) return;
  try{
    const r = await fetch(API + "/api/holidays", { method: "GET" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const d = await r.json();
    renderHolidays(d.holidays || [], box);
  }catch(e){
    box.innerHTML = '<div class="hempty">Could not load holidays. Check your connection.</div>';
  }
}

async function loadMonth(m){
  msg("upMsg", "Loading month...");
  try{
    const d = await api("/api/me", { session: SESSION, month: m });
    renderDash(d);
    msg("upMsg", "");
  }catch(e){ msg("upMsg", e.message, "err"); }
}

/* ---------- upload ---------- */
let PENDING = [];

const MONTHS = {jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,sept:9,oct:10,nov:11,dec:12};

function parseDate(t){
  const s = String(t || "");
  let m = s.match(/(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/);
  if (m) return m[1] + "-" + String(m[2]).padStart(2,"0") + "-" + String(m[3]).padStart(2,"0");
  m = s.match(/(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})/);
  if (m) return m[3] + "-" + String(m[2]).padStart(2,"0") + "-" + String(m[1]).padStart(2,"0");
  m = s.match(/(\d{1,2})[\s\-\/.]+([A-Za-z]{3,9})[\s,\-\/.]+(\d{4})/);
  if (m){
    const mo = MONTHS[String(m[2]).toLowerCase().slice(0,3)];
    if (mo) return m[3] + "-" + String(mo).padStart(2,"0") + "-" + String(m[1]).padStart(2,"0");
  }
  m = s.match(/([A-Za-z]{3,9})[\s\-\/.]+(\d{1,2})[\s,\-\/.]+(\d{4})/);
  if (m){
    const mo = MONTHS[String(m[1]).toLowerCase().slice(0,3)];
    if (mo) return m[3] + "-" + String(mo).padStart(2,"0") + "-" + String(m[2]).padStart(2,"0");
  }
  return "";
}
function parseText(text){
  const out = [];
  String(text || "").split(/\r?\n/).forEach(function(line){
    const date = parseDate(line);
    if (!date) return;
    let times = line.match(/\b([01]?\d|2[0-3])[:.]([0-5]\d)[:.]([0-5]\d)\b/g) || [];
    if (times.length < 2){
      const short = line.match(/\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/g) || [];
      times = short.length >= times.length ? short : times;
    }
    const up = line.toUpperCase();
    let status = "PRESENT";
    if (/ABSENT/.test(up) && !/PRESENT/.test(up)) status = "ABSENT";
    if (/LEAVE|CHUTTI/.test(up)) status = "LEAVE";
    if (/HALF/.test(up)) status = "HALF";
    out.push({ date: date, status: status,
      in: times[0] ? times[0].replace(/\./g, ":") : "",
      out: times[1] ? times[1].replace(/\./g, ":") : "" });
  });
  return out;
}

let TESS_READY = null;
function loadTesseract(){
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  if (TESS_READY) return TESS_READY;
  const urls = [
    "https://cdn.jsdelivr.net/npm/tesseract.js@5.0.5/dist/tesseract.min.js",
    "https://unpkg.com/tesseract.js@5.0.5/dist/tesseract.min.js"
  ];
  TESS_READY = (async function(){
    for (let i = 0; i < urls.length; i++){
      try{
        await new Promise(function(res, rej){
          const sc = document.createElement("script");
          let settled = false;
          const finish = function(err){
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            if (err){ try { sc.remove(); } catch(e){} rej(err); } else res();
          };
          sc.src = urls[i];
          sc.integrity = "sha384-sZlPHqJ8Pk1GMyFXfg9vOgDjyUZZe7wE2c0NoPg2z1vs2fmI4wOC0O1ONVyr73qa";
          sc.crossOrigin = "anonymous";
          sc.onload = function(){ finish(null); };
          sc.onerror = function(){ finish(new Error("blocked")); };
          const timer = setTimeout(function(){ finish(new Error("timeout")); }, 15000);
          document.head.appendChild(sc);
        });
        if (window.Tesseract) return window.Tesseract;
      }catch(e){ /* agla CDN */ }
    }
    TESS_READY = null;
    throw new Error("OCR library could not be downloaded.");
  })();
  return TESS_READY;
}

function onFile(ev){
  const f = ev.target.files && ev.target.files[0];
  if (!f) return;
  const isImg = /^image\//.test(f.type);
  msg("upMsg", isImg ? "Uploading screenshot..." : "Reading file...");
  if (!isImg){
    const fr = new FileReader();
    fr.onload = function(){
      const rows = parseText(fr.result);
      PENDING = rows;
      if (rows.length) saveRows();
      else msg("upMsg", "No date found in this file.", "err");
    };
    fr.readAsText(f);
    return;
  }
  const fr = new FileReader();
  fr.onload = function(){
    const img = new Image();
    img.onload = async function(){
      try{
        const T = await loadTesseract();
        const MAXW = 900;
        let src = img;
        if (img.width > MAXW){
          const k = MAXW / img.width;
          const cv = document.createElement("canvas");
          cv.width = MAXW; cv.height = Math.round(img.height * k);
          cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
          src = cv;
        }
        const res = await T.recognize(src, "eng", { tessedit_pageseg_mode: "6" });
        const rows = parseText(res.data.text || "");
        PENDING = rows;
        if (rows.length) saveRows();
        else msg("upMsg", "No date found in the screenshot.", "err");
      }catch(e){ msg("upMsg", "Could not read the screenshot: " + e.message, "err"); }
    };
    img.src = fr.result;
  };
  fr.readAsDataURL(f);
}

async function deleteMonth(){
  const m = document.getElementById("monthSel").value;
  if (!m || !confirm("Delete all attendance rows for " + m + "?")) return;
  msg("upMsg", "Deleting " + m + "...");
  try{
    const d = await api("/api/my-attendance/delete", { session: SESSION, month: m });
    renderDash(d);
    msg("upMsg", "Deleted " + (d.deleted || 0) + " rows.", "ok");
  }catch(e){ msg("upMsg", "Delete failed: " + e.message, "err"); }
}

function autoPickMonth(rows){
  if (!rows || !rows.length) return "";
  const counts = {};
  rows.forEach(function(r){
    const m = String(r.date || "").slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(m)) counts[m] = (counts[m] || 0) + 1;
  });
  let best = "", n = 0;
  Object.keys(counts).forEach(function(m){ if (counts[m] > n){ n = counts[m]; best = m; } });
  if (!best) return "";
  const sel = document.getElementById("monthSel");
  if (sel){
    if (![].some.call(sel.options, function(o){ return o.value === best; })){
      const op = document.createElement("option");
      op.value = best; op.textContent = best;
      sel.appendChild(op);
    }
    sel.value = best;
  }
  return best;
}

async function saveRows(){
  if (!PENDING.length) return;
  $("saveBtn").disabled = true;
  msg("upMsg", PENDING.length + " rows found — uploading...");
  try{
    const fm = PENDING[0] && PENDING[0].date ? String(PENDING[0].date).slice(0,7) : "";
    const d = await api("/api/my-attendance/save", { session: SESSION, rows: PENDING, month: fm || $("monthSel").value });
    PENDING = [];
    renderDash(d);
    msg("upMsg", (d.saved || 0) + " rows saved" + (fm ? " for " + fm : "") + ".", "ok");
  }catch(e){
    msg("upMsg", "Save failed: " + e.message, "err");
  }finally{
    $("saveBtn").disabled = false;
  }
}

/* ---------- event listeners (CSP-safe - koi inline handler nahi) ---------- */
$("themeBtn").addEventListener("click", cycleTheme);
$("outBtn").addEventListener("click", signOut);
$("loginBtn").addEventListener("click", doLogin);
$("fileIn").addEventListener("change", onFile);
$("saveBtn").addEventListener("click", saveRows);
$("delBtn").addEventListener("click", deleteMonth);
$("monthSel").addEventListener("change", function(){ loadMonth(this.value); });
$("pwIn").addEventListener("keydown", function(e){
  if (e.key === "Enter"){ e.preventDefault(); doLogin(); }
});

/* Turnstile: login form default visible - widget abhi render karo (best effort) */
if (window.tsRender) window.tsRender("ts-login", "login").catch(function () {});

/* auto login if session exists */
(async function(){
  if (!SESSION) return;
  try{
    const d = await api("/api/me", { session: SESSION });
    showDash(d);
  }catch(e){
    SESSION = "";
    try { sessionStorage.removeItem("cits_app_session"); } catch(err){}
  }
})();
