/* CITS Attendance - extracted from index.html (CSP: external script, no inline handlers) */

window.FBReady = (async () => {
  const appMod = await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js");
  const authMod = await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js");
  let auth = null, provider = null;
  function init(cfg){
    if (!cfg.apiKey || !cfg.projectId || !cfg.appId) return false;
    const app = appMod.getApps().length ? appMod.getApps()[0] : appMod.initializeApp(cfg);
    auth = authMod.getAuth(app);
    provider = new authMod.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    return true;
  }
  async function signIn(){
    const res = await authMod.signInWithPopup(auth, provider);
    return res.user.getIdToken();
  }
  let verifier = null;
  let confirmation = null;
  async function sendOtp(phone){
    if (!verifier){
      verifier = new authMod.RecaptchaVerifier(auth, "recaptcha-container", { size: "invisible" });
    }
    confirmation = await authMod.signInWithPhoneNumber(auth, phone, verifier);
    return true;
  }
  async function confirmOtp(code){
    if (!confirmation) throw new Error("Send the OTP first");
    const res = await confirmation.confirm(code);
    return res.user.getIdToken();
  }
  function signOut(){ if (auth) authMod.signOut(auth); }
  return { init, signIn, signOut, sendOtp, confirmOtp };
})();

const SS = {
  get(k, d){ try { return sessionStorage.getItem(k) || d } catch(e){ return d } },
  set(k, v){ try { sessionStorage.setItem(k, v) } catch(e){} },
  del(k){ try { sessionStorage.removeItem(k) } catch(e){} }
};
const LS = {
  get(k, d){ try { return localStorage.getItem(k) || d } catch(e){ return d } },
  set(k, v){ try { localStorage.setItem(k, v) } catch(e){} },
  del(k){ try { localStorage.removeItem(k) } catch(e){} }
};

const CONFIG = {
  server: LS.get('cits_server', 'https://citsattendance2.riteshsayam2004.workers.dev'),
  month: new Date().toISOString().slice(0, 7),
  fb: {
    apiKey: LS.get('cits_fb_apikey', 'AIzaSyCWqCSE-dRQBGjgGfMhKhnkzhZAvEl9t1w'),
    authDomain: LS.get('cits_fb_authdomain', 'cits-attendance.firebaseapp.com'),
    projectId: LS.get('cits_fb_projectid', 'cits-attendance'),
    appId: LS.get('cits_fb_appid', '1:525405795514:web:26b9470c539a7f85463e83')
  }
};
let ID_TOKEN = SS.get('cits_token', '');

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const num = (n) => (n % 1 === 0 ? n : Number(n).toFixed(1));
const monthName = (m) => new Date(m + '-01T00:00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

const yearEl = $('year'); if (yearEl) yearEl.textContent = new Date().getFullYear();

/* ---------------- settings ---------------- */
function toggleSettings(){
  $('settingsView').classList.toggle('hide');
  $('cfgServer').value = CONFIG.server;
  $('cfgApiKey').value = CONFIG.fb.apiKey;
  $('cfgAuthDomain').value = CONFIG.fb.authDomain;
  $('cfgProjectId').value = CONFIG.fb.projectId;
  $('cfgAppId').value = CONFIG.fb.appId;
}
function saveSettings(){
  CONFIG.server = $('cfgServer').value.trim().replace(/\/$/, '');
  CONFIG.fb = {
    apiKey: $('cfgApiKey').value.trim(),
    authDomain: $('cfgAuthDomain').value.trim(),
    projectId: $('cfgProjectId').value.trim(),
    appId: $('cfgAppId').value.trim()
  };
  LS.set('cits_server', CONFIG.server);
  LS.set('cits_fb_apikey', CONFIG.fb.apiKey);
  LS.set('cits_fb_authdomain', CONFIG.fb.authDomain);
  LS.set('cits_fb_projectid', CONFIG.fb.projectId);
  LS.set('cits_fb_appid', CONFIG.fb.appId);
  $('cfgMsg').textContent = 'Saved. You can sign in now.';
  initFirebase();
  loadHolidays();
}


/* ---------------- holidays ----------------
   Single source of truth: worker /api/holidays (D1 holidays table). Client par
   koi duplicate fallback list nahi; API fail ho to saaf message dikhta hai.
   Display: sirf agla ek upcoming holiday (renderHolidays). */
function renderHolidays(list, box){
  const todayIso = new Date().toISOString().slice(0, 10);
  /* sirf aane wali holidays */
  list = (list || []).filter(h => h && h.date && h.date >= todayIso)
                     .sort((a, b) => a.date < b.date ? -1 : 1);
  if (!list.length){
    box.innerHTML = '<div class="empty">No upcoming holidays.</div>';
    return;
  }
  box.innerHTML = list.slice(0, 1).map(h => {
    const dt = new Date(h.date + 'T00:00:00');
    const day = dt.toLocaleDateString('en-GB', { day: '2-digit' });
    const mon = dt.toLocaleDateString('en-GB', { month: 'short' });
    const full = dt.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    return '<div class="hol"><div class="d">' + day + '<span>' + mon + '</span></div>' +
           '<div><div class="nm">' + esc(h.name) + '</div><div class="sub">' + esc(full) + '</div></div></div>';
  }).join('');
}

async function loadHolidays(){
  const box = $('holWrap');
  if (!box) return;
  if (!CONFIG.server){
    box.innerHTML = '<div class="empty">Server address is not set.</div>';
    return;
  }
  try{
    const r = await fetch(CONFIG.server + '/api/holidays');
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const d = await r.json();
    renderHolidays(d.holidays || [], box);
  }catch(e){
    box.innerHTML = '<div class="empty">Could not load holidays. Check your connection.</div>';
  }
}

/* ---------------- firebase auth ---------------- */
async function waitForFB(){
  for (let i = 0; i < 60; i++){
    if (window.FBReady) return await window.FBReady;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("Firebase script did not load. Reload the page.");
}

async function initFirebase(){
  const btn = $('gbtn');
  if (!CONFIG.fb.apiKey || !CONFIG.fb.projectId || !CONFIG.fb.appId){
    btn.innerHTML = '<button class="btn btn-primary" data-action="toggleSettings">Add Firebase config</button>';
    $('loginMsg').textContent = 'Firebase config required (API key, Auth domain, Project ID, App ID).';
    return;
  }
  try{
    const FB = await waitForFB();
    if (!FB.init(CONFIG.fb)) throw new Error('Firebase config adhoora hai');
    btn.innerHTML = '';
    $('loginMsg').textContent = '';
    if (ID_TOKEN) loadDashboard();
  }catch(e){
    btn.innerHTML = '<button class="btn btn-primary" data-action="toggleSettings">Fix Firebase config</button>';
    $('loginMsg').textContent = 'Firebase load nahi hua: ' + e.message;
  }
}

async function signInWithGoogle(){
  try{
    $('loginMsg').textContent = 'Google window khul rahi hai...';
    const FB = await waitForFB();
    const token = await FB.signIn();
    ID_TOKEN = token;
    SS.set('cits_token', token);
    $('loginMsg').textContent = '';
    await loadDashboard();
  }catch(e){
    $('loginMsg').textContent = 'Sign-in fail: ' + (e.message || e.code || 'unknown');
  }
}

/* Server-side logout: session jti revoke + Firebase ID token auth_time marker.
   Best effort - local state hamesha clear hota hai. */
async function serverLogout(idToken, session){
  if (!CONFIG.server || (!idToken && !session)) return;
  try{
    await fetch(CONFIG.server + '/api/logout', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: idToken || '', session: session || '' })
    });
  }catch(e){}
}

async function logout(){
  const idTok = ID_TOKEN || SS.get('cits_token', '');
  const sess = TD.session || '';
  ID_TOKEN = '';
  TD = { dash: null, rows: [], session: "", err: "" };
  SS.del('cits_token');
  LS.del('cits_token');
  resetPortalUI();
  if (window.FBReady) window.FBReady.then(FB => { try { FB.signOut() } catch(e){} });
  await serverLogout(idTok, sess);
}

/* ---------------- phone login ---------------- */
function togglePhoneMode(){
  const box = $('phoneBox');
  box.classList.toggle('hide');
  const on = !box.classList.contains('hide');
  $('phoneToggle').textContent = on ? 'Hide mobile OTP' : 'Sign in with mobile number';
  $('loginMsg').textContent = '';
  if (on) newCaptcha();
}

function cleanPhone(raw){
  const digits = String(raw || '').replace(/[^0-9]/g, '');
  if (digits.length === 10) return '+91' + digits;
  if (digits.length === 12 && digits.startsWith('91')) return '+' + digits;
  if (digits.length > 10) return '+' + digits;
  return '';
}

async function sendOtp(){
  const phone = cleanPhone($('phoneInput').value);
  if (!phone){ $('loginMsg').textContent = 'Enter a valid mobile number (+91 or 10 digits)'; return; }
  $('loginMsg').textContent = 'OTP bheja ja raha hai...';
  try{
    const FB = await waitForFB();
    await FB.sendOtp(phone);
    $('otpBox').classList.remove('hide');
    $('loginMsg').textContent = 'OTP bhej diya ' + phone + ' par';
  }catch(e){
    $('loginMsg').textContent = 'OTP fail: ' + (e.message || e.code || e);
  }
}

async function verifyOtp(){
  const code = String($('otpInput').value || '').replace(/[^0-9]/g, '');
  if (code.length < 6){ $('loginMsg').textContent = 'Enter the 6 digit OTP'; return; }
  $('loginMsg').textContent = 'Verify ho raha hai...';
  try{
    const FB = await waitForFB();
    const token = await FB.confirmOtp(code);
    ID_TOKEN = token;
    SS.set('cits_token', token);
    $('loginMsg').textContent = '';
    window.markOtp('otpInput', 'ok', 'Verified');
    await loadDashboard();
  }catch(e){
    window.markOtp('otpInput', 'err', 'Incorrect code. Please try again.');
    $('loginMsg').textContent = 'OTP galat ya expire: ' + (e.message || e.code || e);
  }
}

/* ---------------- registration ---------------- */
let regEmail = "";
let regMobileToken = null;
let regMobileNumber = "";
let regConfirmation = null;
let regRecaptcha = null;

function toggleRegister(){
  const box = $('regBox');
  box.classList.toggle('hide');
  const on = !box.classList.contains('hide');
  $('regToggle').textContent = on ? 'Close registration' : 'Registration';
  $('loginMsg').textContent = '';
}

function toggleInstituteOther(){
  const sel = $('rgInstitute');
  const other = $('rgInstituteOther');
  if (!sel || !other) return;
  if (sel.value === 'Other') other.classList.remove('hide');
  else other.classList.add('hide');
}

function regFormData(){
  const sel = $('rgInstitute');
  const cur = ($('rgCurrentAddr').value || '').trim();
  const perm = ($('rgPermanentAddr').value || '').trim() || cur;
  return {
    name: $('rgName').value.trim(),
    address: cur,
    currentAddress: cur,
    permanentAddress: perm,
    citsRegNo: $('rgCits').value.trim(),
    mobile: $('rgMobile').value.replace(/[^0-9]/g, '').slice(-10),
    email: $('rgEmail').value.trim(),
    trade: $('rgTrade').value,
    gender: $('rgGender').value,
    institute: sel.value === 'Other' ? ($('rgInstituteOther').value.trim() || 'Other') : sel.value,
    instituteAddress: '',
    password: $('rgPass').value,
    consent: !!($('rgConsent') && $('rgConsent').checked)
  };
}

/* current address tick ho to permanent me copy ho jaye */
function syncPermanent(fromCheckbox){
  const cur = $('rgCurrentAddr');
  const perm = $('rgPermanentAddr');
  const chk = $('rgSameAddr');
  if (!cur || !perm || !chk) return;
  if (chk.checked){
    perm.value = cur.value;
    perm.readOnly = true;
    perm.style.opacity = '.65';
  } else {
    perm.readOnly = false;
    perm.style.opacity = '1';
    if (fromCheckbox === true) perm.value = '';
  }
}

/* password show / hide */
function toggleEye(id, btn){
  const el = document.getElementById(id);
  if (!el) return;
  const show = el.type === 'password';
  el.type = show ? 'text' : 'password';
  btn.classList.toggle('on', show);
  btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
}

async function regSendMobileOtp(){
  const msg = $('rgMobileMsg');
  const mobile = ($('rgMobile').value || '').replace(/[^0-9]/g, '').slice(-10);
  if (mobile.length !== 10){ msg.textContent = 'Enter a 10 digit mobile number.'; return; }
  msg.textContent = 'Sending OTP to +91 ' + mobile + '...';
  try{
    const FB = await waitForFB();
    if (!CONFIG.fb.apiKey) throw new Error('Firebase config missing');
    FB.init({ apiKey: CONFIG.fb.apiKey, authDomain: CONFIG.fb.authDomain, projectId: CONFIG.fb.projectId, appId: CONFIG.fb.appId });
    await FB.sendOtp('+91' + mobile);
    $('rgMobileBox').classList.remove('hide');
    window.markOtp('rgMobileOtp', null, '');
    msg.textContent = 'OTP sent to +91 ' + mobile + '.';
    if (window.startOtpResend) window.startOtpResend('rgMobileOtp');
  }catch(e){
    msg.textContent = 'Could not send OTP: ' + (e.message || e);
  }
}

async function regVerifyMobileOtp(){
  const msg = $('rgMobileMsg');
  const code = ($('rgMobileOtp').value || '').replace(/[^0-9]/g, '');
  if (code.length !== 6){ msg.textContent = 'Enter the 6 digit OTP.'; return; }
  msg.textContent = 'Verifying mobile...';
  try{
    const FB = await waitForFB();
    const tok = await FB.confirmOtp(code);
    regMobileToken = tok;
    regMobileNumber = '+91' + (($('rgMobile').value || '').replace(/[^0-9]/g, '').slice(-10));
    msg.textContent = 'Mobile verified. Now verify your email below.';
    window.markOtp('rgMobileOtp', 'ok', 'Mobile verified');
    $('rgEmailSend').disabled = false;
    $('rgMobileBox').classList.add('hide');
  }catch(e){
    window.markOtp('rgMobileOtp', 'err', 'Incorrect code. Please try again.');
    msg.textContent = 'Mobile verification failed: ' + (e.message || e);
  }
}


let MOBILE_OTP_ON = false;

async function loadPublicStats(){
  const el = $("liveLine");
  if (!el) return;
  try{
    const r = await fetch(CONFIG.server + "/api/public-stats");
    const d = await r.json();
    if (!r.ok) return;
    const parts = [];
    if (d.trainees) parts.push(d.trainees + " trainees");
    if (d.records) parts.push(d.records + " attendance records");
    if (d.session) parts.push("Session " + d.session);
    if (parts.length) el.textContent = parts.join(" · ");
  }catch(e){}
}

let A2HS_DEFERRED = null;
window.addEventListener("resize", function(){ try{ fitCard(); }catch(e){} });
window.addEventListener("beforeinstallprompt", function(e){
  e.preventDefault();
  A2HS_DEFERRED = e;
  try{
    if (!localStorage.getItem("cits_a2hs_done")) setTimeout(function(){ $("a2hs").classList.remove("hide"); }, 3500);
  }catch(err){}
});

function hideA2hs(){
  const b = $("a2hs"); if (b) b.classList.add("hide");
  try{ localStorage.setItem("cits_a2hs_done", "1"); }catch(e){}
}

async function doInstall(){
  if (A2HS_DEFERRED){
    A2HS_DEFERRED.prompt();
    try{ await A2HS_DEFERRED.userChoice; }catch(e){}
    A2HS_DEFERRED = null;
    hideA2hs();
  } else {
    hideA2hs();
  }
}

async function loadRegConfig(){
  try{
    const r = await fetch(CONFIG.server + "/api/config");
    const d = await r.json();
    MOBILE_OTP_ON = !!d.mobileOtpRequired;
  }catch(e){ MOBILE_OTP_ON = false; }
  try{
    const rr = await fetch(CONFIG.server + "/api/config");
    const dd = await rr.json();
    const imgBtn = document.querySelector('[data-img-upload]');
    if (imgBtn) imgBtn.style.display = (dd.imageOcrEnabled === false) ? "none" : "";
  }catch(e){}

  const step = document.querySelector('.rg-mini[data-mobile-step]');
  const btn = document.querySelector('[data-mobile-btn]');
  const box = $("rgMobileBox");
  const emailBtn = $("rgEmailSend");
  if (MOBILE_OTP_ON){
    if (step) step.style.display = "";
    if (btn) btn.style.display = "";
    if (emailBtn) emailBtn.disabled = true;
  } else {
    if (step) step.style.display = "none";
    if (btn) btn.style.display = "none";
    if (box) box.classList.add("hide");
    if (emailBtn) emailBtn.disabled = false;
  }
}

async function startRegistration(){
  const msg = $('regMsg');
  const payload = regFormData();
  if (!pwValid($('rgPass').value)){
    msg.textContent = 'Password needs 8+ characters with a capital, a small letter, a number and a symbol.';
    return;
  }
  if ($('rgPass').value !== $('rgPass2').value){
    msg.textContent = 'The two passwords do not match.';
    return;
  }
  if (!payload.name || !payload.address || !payload.citsRegNo || payload.mobile.length !== 10 || !payload.email || !payload.trade || !payload.gender || !payload.institute){
    msg.textContent = 'Fill every field (mobile must be 10 digits, email must be valid).';
    return;
  }
  if (!payload.consent){
    msg.textContent = 'Please accept the Privacy Policy and Terms to register.';
    return;
  }
  if (!CONFIG.server){ msg.textContent = 'Server address is not set. Open Server settings.'; return; }
  msg.textContent = 'Sending OTP to your email...';
  try{
    payload.idToken = regMobileToken;
    try { await window.tsRender("ts-register", "register"); payload.turnstileToken = await window.tsToken("register"); } catch(e){}
    const r = await fetch(CONFIG.server + '/api/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (window.tsReset) window.tsReset("register");
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || ('HTTP ' + r.status));
    regEmail = payload.email;
    $('regOtpBox').classList.remove('hide');
    msg.textContent = 'OTP sent to ' + regEmail + '. Check your inbox and spam folder.';
  }catch(e){
    msg.textContent = 'Failed: ' + e.message;
  }
}

async function verifyRegistration(){
  const msg = $('regMsg');
  const otp = $('rgOtp').value.replace(/[^0-9]/g, '');
  if (otp.length !== 6){ msg.textContent = 'Enter the 6 digit OTP.'; return; }
  msg.textContent = 'Verifying email...';
  try{
    const r = await fetch(CONFIG.server + '/api/register/verify-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: regEmail, otp: otp })
    });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || ('HTTP ' + r.status));
    msg.textContent = 'Registration complete. You can sign in now.';
    window.markOtp('rgOtp', 'ok', 'Email verified');
    $('regOtpBox').classList.add('hide');
  }catch(e){
    window.markOtp('rgOtp', 'err', 'Incorrect code. Please try again.');
    msg.textContent = 'Failed: ' + e.message;
  }
}

async function sendVerifyLink(){
  const msg = $('regMsg');
  if (!regEmail){ msg.textContent = 'Submit the form first.'; return; }
  msg.textContent = 'Sending the verification link...';
  try{
    let captchaToken = "";
    try { await window.tsRender("ts-register", "register"); captchaToken = await window.tsToken("register"); } catch(e){}
    const r = await fetch(CONFIG.server + '/api/register/send-link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: regEmail, turnstileToken: captchaToken })
    });
    if (window.tsReset) window.tsReset("register");
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || ('HTTP ' + r.status));
    msg.textContent = 'Link sent. Open the email and press the button (valid for 30 minutes).';
  }catch(e){
    msg.textContent = 'Failed: ' + e.message;
  }
}

async function checkVerifyLink(){
  const params = new URLSearchParams(location.search);
  const token = params.get('verify');
  if (!token) return;
  const msg = $('regMsg');
  const box = $('regBox');
  if (box) box.classList.remove('hide');
  if (msg) msg.textContent = 'Verifying your email...';
  try{
    const r = await fetch(CONFIG.server + '/api/register/verify-link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: token })
    });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || ('HTTP ' + r.status));
    if (msg) msg.textContent = 'Email verified. You can sign in now.';
    history.replaceState({}, '', location.pathname);
  }catch(e){
    if (msg) msg.textContent = 'Link verification failed: ' + e.message;
  }
}

/* ---------------- dashboard ---------------- */
async function loadDashboard(){
  if (!CONFIG.server){ $('loginMsg').textContent = 'Add the server URL first.'; toggleSettings(); return; }
  if (!ID_TOKEN){ $('loginMsg').textContent = 'Please sign in.'; return; }

  try{
    // Worker API expects the Firebase ID token in the JSON body.
    const r = await fetch(CONFIG.server + '/api/web-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: ID_TOKEN, month: CONFIG.month })
    });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || ('HTTP ' + r.status));
    if (!d.user || !d.summary) throw new Error('Server returned an incomplete dashboard response.');

    /* Month sheet /api/me se (dash), phir wahi portalData UI render karo */
    let dash = null, dashErr = '';
    try{
      const mr = await fetch(CONFIG.server + '/api/me', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: ID_TOKEN, month: CONFIG.month || '' })
      });
      const md = await mr.json().catch(function(){ return {}; });
      if (mr.status === 401){ logout(); return; }
      if (mr.ok && md && md.days){ dash = md; dashErr = md.dashErr || ''; }
      else dashErr = md && md.error ? md.error : ('HTTP ' + mr.status);
    }catch(e){ dashErr = e.message || String(e); }

    if (dash) showPortalSummary({ dash: dash, dashErr: dashErr });
    else showPortalSummary({ mine: d.mine, dashErr: dashErr });
  }catch(e){
    $('loginMsg').textContent = 'Could not load data: ' + e.message;
    if (String(e.message).toLowerCase().includes('token')) logout();
  }
}

function shiftMonth(delta){
  const [y, m] = CONFIG.month.split('-').map(Number);
  const dt = new Date(y, m - 1 + delta, 1);
  CONFIG.month = dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0');
  loadDashboard();
}

/* ---------------- PWA ---------------- */
let deferredPrompt = null;

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  });
}

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredPrompt = e;
  const btn = $("installBtn");
  if (btn) btn.classList.remove("hide");
});

async function installApp(){
  if (!deferredPrompt){ alert("Choose 'Install app' from the browser menu."); return; }
  deferredPrompt.prompt();
  await deferredPrompt.userChoice;
  deferredPrompt = null;
  const btn = $("installBtn");
  if (btn) btn.classList.add("hide");
}

/* ---------------- OCR (screenshot -> attendance) ---------------- */
let TRAINEES = [];
let IMPORT_ROWS = [];

function normalizeTime(raw){
  const m = /(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp][Mm])?/.exec(raw);
  if (!m) return null;
  let h = parseInt(m[1], 10), min = parseInt(m[2], 10);
  const mer = (m[3] || "").toUpperCase();
  if (isNaN(h) || isNaN(min) || min > 59) return null;
  if (mer === "PM" && h < 12) h += 12;
  if (mer === "AM" && h === 12) h = 0;
  if (h > 23) return null;
  return String(h).padStart(2, "0") + ":" + String(min).padStart(2, "0");
}

function findDate(text){
  let m = /(\d{4})-(\d{2})-(\d{2})/.exec(text);
  if (m) return m[1] + "-" + m[2] + "-" + m[3];
  m = /(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/.exec(text);
  if (m){
    let y = parseInt(m[3], 10); if (y < 100) y += 2000;
    const d = parseInt(m[1], 10), mo = parseInt(m[2], 10);
    if (d >= 1 && d <= 31 && mo >= 1 && mo <= 12)
      return y + "-" + String(mo).padStart(2, "0") + "-" + String(d).padStart(2, "0");
  }
  const months = ["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"];
  m = /(\d{1,2})[\s\-\/]*([A-Za-z]{3,9})[\s\-\/]*(\d{2,4})/.exec(text);
  if (m){
    const mi = months.indexOf(m[2].slice(0, 3).toLowerCase());
    if (mi >= 0){
      let y = parseInt(m[3], 10); if (y < 100) y += 2000;
      const d = parseInt(m[1], 10);
      if (d >= 1 && d <= 31)
        return y + "-" + String(mi + 1).padStart(2, "0") + "-" + String(d).padStart(2, "0");
    }
  }
  return null;
}

function cleanName(raw){
  let t = raw.replace(/[|•·:;*_=]/g, " ").replace(/\d/g, " ").replace(/\s+/g, " ").trim();
  if (t.length < 2 || !/[A-Za-z]/.test(t)) return null;
  if (/\b(attendance|report|total|present|absent|leave|late|half|hours|worked|date|name|sr|no|emp|employee|id|shift|department|designation|company|page|month|year|summary)\b/i.test(t)) return null;
  return t.slice(0, 40).trim();
}

function parseAttendanceText(text, fallbackDate){
  const clean = text.replace(/\u00A0/g, " ").replace(/\t/g, " ");
  const date = findDate(clean) || fallbackDate;
  const inTok = /\b(in|check\s*in|checkin|punch\s*in|punchin|entry|arrival)\b/i;
  const outTok = /\b(out|check\s*out|checkout|punch\s*out|punchout|exit|departure)\b/i;
  const accs = {};
  let pending = null;

  clean.split("\n").forEach((lineRaw) => {
    const line = lineRaw.trim();
    if (!line) return;
    const first = /(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp][Mm])?/.exec(line);
    if (!first){ const n = cleanName(line); if (n) pending = n; return; }

    let namePart = line.slice(0, first.index).replace(inTok, " ").replace(outTok, " ");
    const name = cleanName(namePart) || pending;
    if (!name) return;
    const key = name.toLowerCase();
    if (!accs[key]) accs[key] = { name: name, inT: null, outT: null };
    pending = name;

    const times = (line.match(/\d{1,2}:\d{2}(?::\d{2})?\s*([AaPp][Mm])?/g) || [])
      .map(normalizeTime).filter(Boolean);
    if (!times.length) return;

    const inM = inTok.exec(line), outM = outTok.exec(line);
    const after = (idx) => {
      const tail = line.slice(idx);
      const m = /(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp][Mm])?/.exec(tail);
      return m ? normalizeTime(m[0]) : null;
    };

    if (inM && outM){
      accs[key].inT = after(inM.index) || times[0];
      accs[key].outT = after(outM.index) || times[times.length - 1];
    } else if (inM){
      accs[key].inT = after(inM.index) || times[0];
    } else if (outM){
      accs[key].outT = after(outM.index) || times[times.length - 1];
    } else if (!accs[key].inT){
      accs[key].inT = times[0];
    } else if (!accs[key].outT){
      accs[key].outT = times[times.length - 1];
    }
  });

  const rows = Object.values(accs).map((a) => {
    let outT = a.outT;
    if (a.inT && outT){
      const [ih, im] = a.inT.split(":").map(Number);
      let [oh, om] = outT.split(":").map(Number);
      if (oh * 60 + om <= ih * 60 + im && oh * 60 + om < 720){
        oh = (oh + 12) % 24;
        outT = String(oh).padStart(2, "0") + ":" + String(om).padStart(2, "0");
      }
    }
    return { name: a.name, inTime: a.inT, outTime: outT };
  });

  return { date: date, rows: rows };
}

function matchTrainee(name){
  const norm = (x) => String(x || "").toLowerCase().replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim();
  const key = norm(name);
  if (!key) return null;
  let hit = TRAINEES.find((t) => norm(t.name) === key);
  if (hit) return hit;
  hit = TRAINEES.find((t) => norm(t.name).includes(key) || key.includes(norm(t.name)));
  if (hit) return hit;
  const tokens = key.split(" ").filter((w) => w.length > 2);
  if (!tokens.length) return null;
  return TRAINEES.find((t) => tokens.every((w) => norm(t.name).includes(w))) || null;
}

let TESS_LOADING = null;
async function loadTesseract(){
  if (window.Tesseract) return window.Tesseract;
  if (TESS_LOADING) return TESS_LOADING;
  const urls = [
    "https://cdn.jsdelivr.net/npm/tesseract.js@5.0.5/dist/tesseract.min.js",
    "https://unpkg.com/tesseract.js@5.0.5/dist/tesseract.min.js"
  ];
  TESS_LOADING = (async function(){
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
    TESS_LOADING = null;
    throw new Error("OCR library could not be downloaded.");
  })();
  return TESS_LOADING;
}

async function handleScreenshot(file){
  if (!file) return;
  const msg = $("ocrMsg");
  msg.textContent = "Screenshot padha ja raha hai... (pehli baar 20-30 second lag sakte hain)";
  $("ocrRows").innerHTML = "";
  $("ocrActions").classList.add("hide");

  try {
    const T = await loadTesseract();
    const worker = await T.createWorker("eng");
    const res = await worker.recognize(file);
    await worker.terminate();

    const parsed = parseAttendanceText(res.data.text || "", new Date().toISOString().slice(0, 10));
    IMPORT_ROWS = parsed.rows.map((r) => {
      const t = matchTrainee(r.name);
      return Object.assign({ trainee: t }, r);
    });

    if (!IMPORT_ROWS.length){
      msg.textContent = "No names or times found in the screenshot. Try a clearer screenshot.";
      return;
    }

    msg.textContent = IMPORT_ROWS.length + " row mili - date " + parsed.date;
    $("ocrRows").innerHTML = IMPORT_ROWS.map((r, i) =>
      '<div class="hol"><div><div class="nm">' + esc(r.name) + '</div>' +
      '<div class="sub">In ' + (r.inTime || "--:--") + ' | Out ' + (r.outTime || "--:--") + ' | ' +
      (r.trainee ? "match: " + esc(r.trainee.name) : "koi match nahi") + '</div></div></div>'
    ).join("");
    $("ocrActions").classList.remove("hide");
    window.__importDate = parsed.date;
  } catch (e) {
    msg.textContent = "OCR failed: " + (e.message || e);
  }
}

function clearImport(){
  IMPORT_ROWS = [];
  $("ocrRows").innerHTML = "";
  $("ocrActions").classList.add("hide");
  $("ocrMsg").textContent = "";
  const f = $("ocrFile"); if (f) f.value = "";
}

async function saveImported(){
  if (!IMPORT_ROWS.length) return;
  const msg = $("ocrMsg");
  msg.textContent = "Save ho raha hai...";
  try {
    const r = await fetch(CONFIG.server + "/api/web-attendance", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + ID_TOKEN },
      body: JSON.stringify({
        date: window.__importDate || new Date().toISOString().slice(0, 10),
        records: IMPORT_ROWS.map((x) => ({ name: x.name, in: x.inTime, out: x.outTime }))
      })
    });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || ("HTTP " + r.status));
    msg.textContent = d.saved + " record save ho gaye";
    clearImport();
    await loadDashboard();
  } catch (e) {
    msg.textContent = "Save fail: " + (e.message || e);
  }
}

/* ---------------- boot ---------------- */
/* Setup mode: sirf tab dikhta hai jab ?setup=1 ho ya config save na ho */
(function setupMode(){
  const wantsSetup = new URLSearchParams(location.search).has("setup");
  const notConfigured = !CONFIG.fb.apiKey || !CONFIG.fb.projectId || !CONFIG.fb.appId;
  if (wantsSetup || notConfigured){
    const h = $("setupHint"); if (h) h.classList.remove("hide");
    const g = $("setupHelp"); if (g) g.classList.remove("hide");
  }
})();

loadHolidays();
checkVerifyLink();
/* Turnstile: login form default visible hai - widget abhi render karo (best effort) */
if (window.tsRender) window.tsRender("ts-login", "login").catch(function () {});
if (document.readyState === "complete") initFirebase();
else window.addEventListener("load", initFirebase);


/* ---------------- password: register, login, reset ---------------- */
function pwChecks(p){
  return { len: p.length >= 8, upper: /[A-Z]/.test(p), lower: /[a-z]/.test(p),
           digit: /[0-9]/.test(p), sym: /[^A-Za-z0-9]/.test(p) };
}
function pwValid(p){ const c = pwChecks(p); return c.len && c.upper && c.lower && c.digit && c.sym; }
function paintRules(boxId, value){
  const box = $(boxId);
  if (!box) return;
  const c = pwChecks(value);
  box.querySelectorAll("span").forEach(function(sp){
    const ok = c[sp.dataset.r];
    sp.className = ok ? "ok" : "";
    const label = sp.textContent.replace(/^[\u2713\u2022]\s*/, "");
    sp.textContent = (ok ? "\u2713 " : "\u2022 ") + label;
  });
}
function checkRegStrength(){ paintRules("rgPwRules", $("rgPass").value); }
function checkFpStrength(){ paintRules("fpPwRules", $("fpNew").value); }

function togglePwMode(){
  const box = $("pwBox");
  box.classList.toggle("hide");
  const on = !box.classList.contains("hide");
  $("pwToggle").textContent = on ? "Hide password sign in" : "Sign in with password";
  if (!on) $("forgotBox").classList.add("hide");
}

function fitCard(){
  const card = document.querySelector(".auth-card");
  if (!card) return;
  if (window.innerWidth > 820){ card.style.height = ""; card.style.maxHeight = ""; return; }
  card.style.height = ""; card.style.maxHeight = "";
  return;
  const active = card.classList.contains("active")
    ? card.querySelector(".form-box.register")
    : card.querySelector(".form-box.login");
  if (!active) return;
  const banner = 180;
  let bottom = 0;
  for (let i = 0; i < active.children.length; i++){
    const k = active.children[i];
    if (!k || k.offsetHeight === 0) continue;
    const b = k.offsetTop + k.offsetHeight;
    if (b > bottom) bottom = b;
  }
  const need = banner + bottom + 26;
  card.style.maxHeight = "none";
  card.style.height = Math.max(need, 420) + "px";
}

function toggleForgot(){
  $("forgotBox").classList.toggle("hide");
  $("fpMsg").textContent = "";
  const open = !$("forgotBox").classList.contains("hide");
  try{
    const card = document.querySelector(".auth-card");
    if (card) card.classList.toggle("fp-open", open);
  }catch(e){}
  try{ if (open) fpMode("email"); }catch(e){}
  setTimeout(fitCard, 60);
}

async function passwordLogin(){
  const msg = $("loginMsg");
  const id = $("pwId").value.trim();
  const pass = $("pwPass").value;
  if (!id || !pass){ msg.textContent = "Enter your email / mobile and password."; return; }
  if (!CONFIG.server){ msg.textContent = "Server address is not set. Open Server settings."; return; }
  msg.textContent = "Signing in...";
  try{
    let captchaToken = "";
    try { await window.tsRender("ts-login", "login"); captchaToken = await window.tsToken("login"); } catch(e){}
    const r = await fetch(CONFIG.server + "/api/password-login", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: id, password: pass, turnstileToken: captchaToken })
    });
    if (window.tsReset) window.tsReset("login");
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || ("HTTP " + r.status));
    msg.textContent = "Signed in as " + (d.user && d.user.name ? d.user.name : id) + ".";
    showPortalSummary(d);
  }catch(e){
    msg.textContent = "Sign in failed: " + e.message;
  }
}

let TD = { dash: null, rows: [], session: "", err: "" };


/* ---------------- captcha (letters + numbers + symbols) ---------------- */
const CAP_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789@#$%&*!";
let CAPTCHA = "";

function newCaptcha(){
  let out = "";
  for (let i = 0; i < 6; i++) out += CAP_CHARS[Math.floor(Math.random() * CAP_CHARS.length)];
  CAPTCHA = out;
  const el = document.getElementById("capCode");
  if (el) el.textContent = out;
  const inp = document.getElementById("capInput");
  if (inp) inp.value = "";
  const btn = document.getElementById("sendOtpBtn");
  if (btn) btn.disabled = true;
}

function checkCaptcha(){
  const inp = document.getElementById("capInput");
  const btn = document.getElementById("sendOtpBtn");
  if (!inp || !btn) return;
  btn.disabled = (inp.value !== CAPTCHA);
}


/* ---------------- theme (light / dark / device) ---------------- */
function applyTheme(mode){
  const m = mode || "system";
  let real = m;
  if (m === "system"){
    real = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  document.documentElement.setAttribute("data-theme", real);
  try { localStorage.setItem("cits_theme", m); } catch(e){}
  const sel = document.getElementById("themeSel");
  if (sel) sel.value = m;
  const btn = document.getElementById("themeBtn");
  if (btn) btn.setAttribute("data-mode", m);
}
function setTheme(v){ applyTheme(v); }

function cycleTheme(){
  let cur = "system";
  try { cur = localStorage.getItem("cits_theme") || "system"; } catch(e){}
  const next = cur === "system" ? "light" : (cur === "light" ? "dark" : "system");
  applyTheme(next);
}

(function initTheme(){
  let saved = "system";
  try { saved = localStorage.getItem("cits_theme") || "system"; } catch(e){}
  applyTheme(saved);
  if (window.matchMedia){
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const handler = function(){
      let cur = "system";
      try { cur = localStorage.getItem("cits_theme") || "system"; } catch(e){}
      if (cur === "system") applyTheme("system");
    };
    if (mq.addEventListener) mq.addEventListener("change", handler);
    else if (mq.addListener) mq.addListener(handler);
  }
})();

/* ---------------- header info tabs ---------------- */
const INFO = {
  features: {
    title: "Features",
    html: "<h4>For trainees</h4><ul>" +
      "<li>Register once with your CITS number, trade and NSTI</li>" +
      "<li>Mobile and email both verified with OTP</li>" +
      "<li>Sign in with email/mobile and password, or mobile OTP</li>" +
      "<li>Forgot password through mobile or email OTP</li>" +
      "<li>See total present, absent, leave used and remaining</li>" +
      "<li>Attendance percentage with the 80% requirement</li>" +
      "<li>Upload a screenshot, CSV or XML to add attendance</li>" +
      "<li>Month-wise sheet with in time, out time and stay hours</li></ul>" +
      "<h4>Automatic</h4><ul>" +
      "<li>Monday to Friday working days, weekends shown as WEEKEND</li>" +
      "<li>CNDGT holidays shown as HOLIDAY, never counted absent</li>" +
      "<li>Leave allowance calculated from the session dates</li></ul>"
  },
  help: {
    title: "Help / FAQ",
    html: "<p style='padding-left:0;margin-bottom:10px'>Tap a question to see the answer.</p>" +
      "<details class='faq'><summary>" + "How do I register?" + "</summary><p>Tap Sign Up, fill your name, gender, mobile, email, trade, CITS number and institute, set a password, then press <b>Send OTP to email</b>. Enter the 6-digit code and you are done.</p></details>" +
      "<details class='faq'><summary>" + "I forgot my password" + "</summary><p>Tap <b>Forgot password?</b> under Sign In. You can reset it with a mobile OTP or an email OTP.</p></details>" +
      "<details class='faq'><summary>" + "How do I add my attendance?" + "</summary><p>Open your dashboard, press <b>Choose screenshot / XML</b>, pick the screenshot (or a CSV, XML or PDF), check the preview, then press <b>Save</b>.</p></details>" +
      "<details class='faq'><summary>" + "Why is 80% important?" + "</summary><p>NSTI requires 80% attendance. If you keep 80% or above, you can appear in the All India Trade Test (AITT).</p></details>" +
      "<details class='faq'><summary>" + "My percentage looks lower than the DGT portal" + "</summary><p>The dashboard shows two numbers: the NSTI rule (holidays excluded) and the DGT style (holidays counted as absent). Both are shown so you can compare.</p></details>" +
      "<details class='faq'><summary>" + "The screenshot is not being read" + "</summary><p>Take a clear screenshot (not a photo), keep the date column visible, or upload a CSV / XML instead. CSV is the fastest and most accurate.</p></details>" +
      "<details class='faq'><summary>" + "When will mobile OTP work?" + "</summary><p>Mobile OTP needs the SMS service to be enabled by the institute. Until then, register and sign in with your email and password.</p></details>" +
      "<details class='faq'><summary>" + "Who can see my data?" + "</summary><p>Only you and the institute admin. Your screenshot never leaves your phone - only the date, in time, out time and status are saved.</p></details>"
  },
  how: {
    title: "How it works",
    html: "<h4>Step by step</h4><ul>" +
      "<li><b>1. Register</b> - fill your details, verify mobile and email with OTP, set a password</li>" +
      "<li><b>2. Sign in</b> - use email or mobile with your password</li>" +
      "<li><b>3. Upload attendance</b> - choose a biometric screenshot, CSV or XML</li>" +
      "<li><b>4. Check the preview</b> - rows are read on your phone, then press Save</li>" +
      "<li><b>5. Read your record</b> - percentage, leave balance and the month table</li></ul>" +
      "<div class='hl'><b>Your screenshot never leaves your phone.</b> Text is read inside the browser; only the date, in time, out time and status are sent to the server.</div>" +
      "<h4>Attendance rule</h4><ul><li>NSTI requires 80% attendance</li>" +
      "<li>The dashboard shows how many days you can still take off</li>" +
      "<li>Saturdays, Sundays and holidays are never counted absent</li></ul>" +
      "<div class='hl'><b>Exam eligibility:</b> If you maintain 80% attendance, you can appear in the All India Trade Test (AITT). Falling below 80% may stop you from sitting in the exam.</div>"
  }
};

async function openInfo(key){
  const m = $("infoModal"), t = $("infoTitle"), b = $("infoBody");
  if (!m) return;
  if (key === "holidays"){
    t.textContent = "Upcoming holidays";
    b.innerHTML = "<p>Loading...</p>";
    m.classList.remove("hide");
    try{
      const r = await fetch(CONFIG.server + "/api/holidays");
      const d = await r.json();
      const list = (d.holidays || []).filter(function(h){ return h.date >= new Date().toISOString().slice(0,10); }).sort(function(a,b){ return a.date < b.date ? -1 : 1; });
      if (!list.length){ b.innerHTML = "<p>No upcoming holidays published yet.</p>"; return; }
      b.innerHTML = "<p>Holidays published by the institute. Nobody is marked absent on these dates.</p><ul>" +
        list.map(function(h){
          const dt = new Date(h.date + "T00:00:00");
          const txt = dt.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
          return "<li><b>" + esc(h.name) + "</b> - " + esc(txt) + "</li>";
        }).join("") + "</ul>";
    }catch(e){
      b.innerHTML = "<p>Could not load holidays. Check your connection.</p>";
    }
    return;
  }
  const item = INFO[key] || INFO.features;
  t.textContent = item.title;
  b.innerHTML = item.html;
  m.classList.remove("hide");
}

function closeInfo(){
  const m = $("infoModal");
  if (m) m.classList.add("hide");
}

function showPortalSummary(d){
  const box = $("portalData");
  if (!box) return;
  if (d && d.session) TD.session = d.session;
  if (d && d.dash){
    TD.dash = d.dash;
    TD.err = d.dashErr || "";
    try {
      renderDash(d.dash);
      box.classList.remove("hide");
      const shell = document.querySelector(".border-shell");
      if (shell) shell.classList.add("hide");
      ["#top", "#features", "#how", ".band", ".cta", "footer",
       "header .links", "header a[href='#portal']", "#installBtn"].forEach(function(sel){
        document.querySelectorAll(sel).forEach(function(el){ el.classList.add("td-off"); });
      });
      const so = document.getElementById("navSignOut");
      if (so){ so.style.display = "inline-flex"; so.classList.remove("td-off"); }
      window.scrollTo({ top: 0, behavior: "auto" });
    } catch (e) {
      TD.err = String(e && e.message || e);
      box.innerHTML = '<div class="hint err">Dashboard render fail: ' + esc(TD.err) + "</div>";
      box.classList.remove("hide");
    }
    return;
  }
  if (d && d.mine){
    box.innerHTML = '<div class="hint">Dashboard load nahi hua. Page reload karo.</div>';
    box.classList.remove("hide");
    return;
  }
  box.innerHTML = '<div class="hint">No trainee record is linked to your account yet. Ask the admin.</div>';
  box.classList.remove("hide");
}

const DAY_NAMES = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];

function renderDash(dash){
  try { setTimeout(preloadOcr, 1200); } catch(e){}
  const box = $("portalData");
  if (!box) return;
  const t = dash.trainee || {};
  const st = dash.stats || {};
  const pct = Number(st.percent || 0);
  const low = pct < Number(st.required || 80);

  const rows = (dash.days || []).map(function(x, i){
    const s = String(x.status || "");
    let chip = '<span class="chip w">WEEKEND</span>';
    if (s === "PRESENT") chip = '<span class="chip p">PRESENT</span>';
    else if (s === "ABSENT") chip = '<span class="chip a">ABSENT</span>';
    else if (s === "LEAVE") chip = '<span class="chip l">LEAVE</span>';
    else if (s === "HALF") chip = '<span class="chip p">HALF DAY</span>';
    else if (s === "HOLIDAY") chip = '<span class="chip h">HOLIDAY' + (x.holiday ? ": " + esc(x.holiday) : "") + '</span>';
    else if (s === "UPCOMING") chip = '<span class="chip w">—</span>';

    const dt = new Date(x.date + "T00:00:00Z");
    const dateTxt = String(dt.getUTCDate()).padStart(2, "0") + "-" +
      String(dt.getUTCMonth() + 1).padStart(2, "0") + "-" + dt.getUTCFullYear();

    const hrs = Number(x.hours || 0);
    let hrsTxt = "—";
    if (hrs > 0){
      const sec = Math.round(hrs * 3600);
      const hh = Math.floor(sec / 3600);
      const mm = Math.floor((sec % 3600) / 60);
      const ss = sec % 60;
      hrsTxt = String(hh).padStart(2,"0") + ":" + String(mm).padStart(2,"0") + ":" + String(ss).padStart(2,"0");
    }

    return "<tr>" +
      "<td>" + (i + 1) + "</td>" +
      "<td>" + dateTxt + '<div class="wd">' + (DAY_NAMES[x.weekday] || "") + "</div></td>" +
      "<td>" + esc(x.locationIn || "—") + "</td>" +
      "<td>" + esc(x.locationOut || "—") + "</td>" +
      "<td>" + esc(x.in || "—") + "</td>" +
      "<td>" + esc(x.out || "—") + "</td>" +
      "<td>" + hrsTxt + "</td>" +
      "<td>" + chip + "</td>" +
      "</tr>";
  }).join("");

  box.innerHTML =
    '<div class="td-head"><div>' +
      '<div class="td-name">' + esc(t.name || "") + "</div>" +
      '<div class="td-sub">CITS: ' + esc(t.roll || "—") + " · " + esc(t.batch || "—") + "</div>" +
    "</div>" +
    "</div>" +
    '<div class="td-stats">' +
      '<div class="td-stat"><span>Total present</span><b class="g">' + (st.present || 0) + '<small> days</small></b></div>' +
      '<div class="td-stat"><span>Total absent</span><b class="r">' + (st.absent || 0) + '<small> days</small></b></div>' +
      '<div class="td-stat"><span>Leave used</span><b class="b">' + (st.leaveUsed || 0) + '<small> days</small></b></div>' +
      '<div class="td-stat"><span>Leave remaining</span><b class="g">' + (st.leaveLeft || 0) + '<small> days</small></b></div>' +
      '<div class="td-stat"><span>Attendance</span><b class="' + (low ? "r" : "g") + '">' + pct + '%</b></div>' +
      '<div class="td-stat"><span>Working days</span><b class="b">' + (st.workingDays || 0) + '<small> / ' + ((dash.session && dash.session.workingDays) || 0) + '</small></b></div>' +
    "</div>" +
    '<div class="td-total">Session total · Present: <b>' + (st.present || 0) + ' days</b> · Absent: <b>' + (st.absent || 0) + ' days</b> · Leave: <b>' + (st.leaveUsed || 0) + ' days</b> · Hours: <b>' + (st.hours || 0) + '</b></div>' +
    '<div class="td-bar"><div class="td-fill' + (low ? " low" : "") + '" style="width:' + Math.min(100, pct) + '%"></div></div>' +
    (st.holidayMode
      ? '<div class="td-note">Attendance (holidays counted as absent): <b>' + (st.dgtPercent != null ? st.dgtPercent : pct) + "%</b>" +
        (st.dgtPercent != null && st.dgtPercent < 80 ? " — " + (80 - st.dgtPercent).toFixed(1) + "% more needed." : " — you are above 80%.") + "</div>" +
        '<div class="td-dgt">NSTI rule (holidays excluded): <b>' + pct + "%</b></div>"
      : '<div class="td-note">NSTI requires <b>80%</b> attendance. Yours: <b>' + pct + "%</b>" +
        (low ? " — " + (80 - pct).toFixed(1) + "% more needed." : " — you are above 80%.") + "</div>" +
        (st.dgtPercent != null && st.dgtPercent !== pct
          ? '<div class="td-dgt">DGT style (holidays counted as absent): <b>' + st.dgtPercent + "%</b>" +
            (st.holidayAbsent ? ' · <span>' + st.holidayAbsent + ' holidays passed</span>' : '') + "</div>"
          : "")) +
    (dash.session ? '<div class="td-session">Session: <b>' + esc(dash.session.start) + '</b> to <b>' + esc(dash.session.end) + '</b> · Working days: <b>' + dash.session.workingDays + '</b> · Present needed for 80%: <b>' + dash.session.requiredPresent + '</b></div>' : "") +
    '<div class="td-leave">' +
      '<div class="td-leave-row"><span>Total leave (session)</span><b>' + (st.totalLeave || 38) + " days</b></div>" +
      '<div class="td-leave-row"><span>Used</span><b>' + (st.leaveUsed || 0) + " days</b></div>" +
      '<div class="td-leave-row"><span>Remaining</span><b class="g">' + (st.leaveLeft || 0) + " days</b></div>" +
      '<div class="td-leave-note">You can take <b>' + (st.safeLeaves || 0) + ' more days</b> off and still keep 80% attendance.</div>' +
    "</div>" +
    '<div class="td-upload">' +
      '<label class="td-file" data-img-upload>PNG / JPG / JPEG<input type="file" data-td-file accept="image/png,image/jpeg,image/jpg,image/webp,image/*" multiple></label>' +
      '<label class="td-file">PDF / CSV / XML<input type="file" data-td-file accept="application/pdf,.pdf,.csv,.xml,.txt,.xlsx,.xls,text/csv,text/xml,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel" multiple></label>' +
      '<button class="td-save" id="tdSaveBtn" data-action="tdSave" disabled>Save</button>' +
      '<button class="td-del" data-action="tdDeleteMonth">Delete</button>' +
    "</div>" +
    '<div id="tdPreview" class="td-preview hide"></div>' +
    (TD.err ? '<div class="td-msg err">Note: kuch data load nahi hua — ' + esc(TD.err) + '</div>' : '') +
    '<div class="td-msg" id="tdMsg"></div>' +
    '<div id="tdHistory" class="td-history hide"></div>' +
    '<div class="td-danger">' +
      '<button class="td-del" data-action="tdDeleteAccount">Delete my account &amp; data</button>' +
      '<div id="tdDelBox" class="td-del-box hide">' +
        '<div class="td-del-title">Delete your account and all attendance data?</div>' +
        '<div class="td-del-note">This permanently removes your registration, trainee record, attendance, archives and sessions. It cannot be undone.</div>' +
        (TD.session
          ? '<input id="tdDelPass" class="td-del-input" type="password" autocomplete="current-password" placeholder="Your password">'
          : '<div class="td-del-note">You will confirm by signing in with Google again.</div>') +
        '<input id="tdDelConfirm" class="td-del-input" type="text" autocomplete="off" placeholder="Type DELETE">' +
        '<div class="td-del-actions"><button class="td-del" data-action="tdDeleteAccountConfirm">Permanently delete</button> <button class="td-save" data-action="tdDeleteAccountCancel">Cancel</button></div>' +
        '<div id="tdDelMsg" class="td-msg"></div>' +
      '</div>' +
    '</div>' +
    '<div class="td-monthbar">' +
      '<label>Month</label>' +
      '<select data-td-month>' +
        (dash.months || []).slice().reverse().map(function(m){
          return '<option value="' + m + '"' + (m === dash.month ? " selected" : "") + ">" + m + "</option>";
        }).join("") +
      "</select>" +
      '<span class="td-count">' + (dash.days || []).length + " days</span>" +
    "</div>" +
    '<div class="td-table"><table class="td-sheet">' +
      "<thead><tr>" +
        "<th>#</th><th>Date</th><th>Log In</th><th>Log Out</th>" +
        "<th>In</th><th>Out</th><th>Stay</th><th>Status</th>" +
      "</tr></thead>" +
      "<tbody>" + (rows || '<tr><td colspan="8">Koi record nahi</td></tr>') + "</tbody>" +
    "</table></div>";
}

function resetPortalUI(){
  document.querySelectorAll(".td-off").forEach(function(el){ el.classList.remove("td-off"); });
  const so = document.getElementById("navSignOut"); if (so) so.style.display = "none";
  const box = $("portalData"); if (box){ box.innerHTML = ""; box.classList.add("hide"); }
  const shell = document.querySelector(".border-shell");
  if (shell) shell.classList.remove("hide");
  const dv = $("dashView"); if (dv) dv.classList.add("hide");
  const lv = $("loginView"); if (lv) lv.classList.remove("hide");
}

function tdSignOut(){
  const idTok = ID_TOKEN || SS.get('cits_token', '');
  const sess = TD.session || '';
  ID_TOKEN = "";
  SS.del('cits_token'); LS.del('cits_token');
  TD = { dash: null, rows: [], session: "" };
  resetPortalUI();
  const anchor = document.getElementById("portal");
  if (anchor) anchor.scrollIntoView({ behavior: "smooth", block: "start" });
  if (window.FBReady) window.FBReady.then(FB => { try { FB.signOut() } catch(e){} });
  serverLogout(idTok, sess);
}

function tdDeleteAccount(){
  const b = $("tdDelBox");
  if (b) b.classList.toggle("hide");
}

function tdDeleteAccountCancel(){
  const b = $("tdDelBox"); if (b) b.classList.add("hide");
  const m = $("tdDelMsg"); if (m){ m.textContent = ""; m.className = "td-msg"; }
  const p = $("tdDelPass"); if (p) p.value = "";
  const c = $("tdDelConfirm"); if (c) c.value = "";
}

async function tdDeleteAccountConfirm(){
  const msg = $("tdDelMsg");
  const setMsg = function(t, err){ if (!msg) return; msg.textContent = t; msg.className = "td-msg" + (err ? " err" : ""); };
  const confirmTxt = (($("tdDelConfirm") || {}).value || "").trim();
  if (confirmTxt !== "DELETE"){ setMsg("Type DELETE to confirm.", true); return; }
  if (!CONFIG.server){ setMsg("Server address is not set.", true); return; }
  const payload = { confirm: "DELETE" };
  if (TD.session){
    const pass = (($("tdDelPass") || {}).value || "");
    if (!pass){ setMsg("Enter your password to confirm.", true); return; }
    payload.session = TD.session;
    payload.password = pass;
  } else {
    setMsg("Confirm with Google in the popup...");
    try{
      const FB = await waitForFB();
      const tok = await FB.signIn();
      if (!tok) throw new Error("Google did not return a token");
      payload.idToken = tok;
    }catch(e){ setMsg("Google re-authentication failed: " + (e.message || e.code || e), true); return; }
  }
  setMsg("Deleting your account and data...");
  try{
    const r = await fetch(CONFIG.server + "/api/account/delete", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload)
    });
    const d = await r.json().catch(function(){ return {}; });
    if (!r.ok) throw new Error(d.error || ("HTTP " + r.status));
    ID_TOKEN = "";
    SS.del("cits_token"); LS.del("cits_token");
    TD = { dash: null, rows: [], session: "", err: "" };
    resetPortalUI();
    if (window.FBReady) window.FBReady.then(FB => { try { FB.signOut() } catch(e){} });
    const lm = $("loginMsg"); if (lm) lm.textContent = d.message || "Your account and data have been deleted.";
    const anchor = $("portal"); if (anchor) anchor.scrollIntoView({ behavior: "smooth", block: "start" });
  }catch(e){ setMsg("Deletion failed: " + e.message, true); }
}

async function tdMonth(m){
  tdSetMsg("Loading the month...");
  try{
    const r = await fetch(CONFIG.server + "/api/me", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken: ID_TOKEN || "", session: TD.session || "", month: m })
    });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || ("HTTP " + r.status));
    TD.dash = d; TD.err = d.dashErr || "";
    renderDash(d);
    tdSetMsg("");
  }catch(e){ tdSetMsg("Could not load the month: " + e.message, "err"); }
}

function tdSetMsg(txt, kind){
  const m = $("tdMsg");
  if (!m) return;
  m.textContent = txt || "";
  m.className = "td-msg" + (kind ? " " + kind : "");
}

const TD_MON = {jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,sept:9,oct:10,nov:11,dec:12};

function tdParseDate(str){
  const t = String(str || "").trim();
  let m = t.match(/(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/);
  if (m) return m[1] + "-" + String(m[2]).padStart(2,"0") + "-" + String(m[3]).padStart(2,"0");
  m = t.match(/(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})/);
  if (m) return m[3] + "-" + String(m[2]).padStart(2,"0") + "-" + String(m[1]).padStart(2,"0");
  /* 01 Oct 2026  /  01-Oct-2026  /  01 Oct, 2026 */
  m = t.match(/(\d{1,2})[\s\-\/.]+([A-Za-z]{3,9})[\s,\-\/.]+(\d{4})/);
  if (m){
    const mo = TD_MON[String(m[2]).toLowerCase().slice(0,3)];
    if (mo) return m[3] + "-" + String(mo).padStart(2,"0") + "-" + String(m[1]).padStart(2,"0");
  }
  /* Oct 01, 2026  /  October 1 2026 */
  m = t.match(/([A-Za-z]{3,9})[\s\-\/.]+(\d{1,2})[\s,\-\/.]+(\d{4})/);
  if (m){
    const mo = TD_MON[String(m[1]).toLowerCase().slice(0,3)];
    if (mo) return m[3] + "-" + String(mo).padStart(2,"0") + "-" + String(m[2]).padStart(2,"0");
  }
  return "";
}

function tdParseText(text){
  const out = [];
  const lines = String(text || "").split(/\r?\n/);
  for (const line of lines){
    const date = tdParseDate(line);
    if (!date) continue;
    /* pehle HH:MM:SS, phir HH:MM */
    let times = line.match(/\b([01]?\d|2[0-3])[:.]([0-5]\d)[:.]([0-5]\d)\b/g) || [];
    if (times.length < 2){
      const short = line.match(/\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/g) || [];
      times = short.length >= times.length ? short : times;
    }
    const up = line.toUpperCase();
    let status = "PRESENT";
    if (/ABSENT|\bA\b/.test(up) && !/PRESENT|CLOSED/.test(up)) status = "ABSENT";
    if (/LEAVE|CHUTTI/.test(up)) status = "LEAVE";
    if (/HALF/.test(up)) status = "HALF";
    const norm = function(v){ return v.replace(/\./g, ":"); };
    out.push({
      date: date,
      status: status,
      in: times[0] ? norm(times[0]) : "",
      out: times[1] ? norm(times[1]) : ""
    });
  }
  return out;
}

let OCR_WORKER = null;
let OCR_READY = null;
let UP_PCT = 0;
let UP_ERRORS = [];
let UP_TIMER = null;
function startUploadTicker(prefix){
  stopUploadTicker();
  UP_TIMER = setInterval(function(){ tdSetMsg(prefix + " · " + UP_PCT + "%"); }, 400);
}
function stopUploadTicker(){
  if (UP_TIMER){ clearInterval(UP_TIMER); UP_TIMER = null; }
}



/* dashboard khulte hi OCR engine background me taiyar karo */
function preloadOcr(){
  if (OCR_WORKER || OCR_READY) return OCR_READY;
  OCR_READY = (async function(){
    try{
      const T = await loadTesseract();
      if (!OCR_WORKER){
        tdSetMsg("Loading the OCR engine (first time only)...");
        const mk = T.createWorker("eng", 1, {
          tessedit_pageseg_mode: "6",
          load_system_dawg: "0",
          load_freq_dawg: "0",
          preserve_interword_spaces: "1",
          logger: function(m){
            if (m && m.status === "recognizing text" && typeof m.progress === "number"){
              UP_PCT = Math.round(m.progress * 100);
            }
          }
        });
        OCR_WORKER = await Promise.race([
          mk,
          new Promise(function(_, rej){ setTimeout(function(){ rej(new Error("OCR engine took too long to start")); }, 20000); })
        ]);
      }
    }catch(e){
      OCR_WORKER = null; OCR_READY = null;
      throw e;
    }
    return OCR_WORKER;
  })();
  return OCR_READY;
}


const SEEN_FILES = new Set();

function tdFile(ev){
  let files = Array.prototype.slice.call(ev.target.files || []);
  if (!files.length) return;

  /* duplicate files skip - naam + size + modified */
  const before = files.length;
  const fpOf = function(f){ return f.name + "|" + f.size + "|" + (f.lastModified || 0); };
  files = files.filter(function(f){ return !SEEN_FILES.has(fpOf(f)); });
  const skipped = before - files.length;
  if (!files.length){
    tdSetMsg("These files were already read. Choose a new file.", "err");
    return;
  }
  UP_PCT = 0;
  UP_ERRORS = [];
  startUploadTicker("Uploading...");
  tdSetMsg("Uploading... 0%" + (skipped ? " (" + skipped + " duplicate skipped)" : ""));

  const pdfFiles = files.filter(function(f){ return /pdf$/i.test(f.type) || /\.pdf$/i.test(f.name); });
  const restFiles = files.filter(function(f){ return pdfFiles.indexOf(f) === -1; });
  const xlsFiles = restFiles.filter(function(f){ return /\.xlsx?$/i.test(f.name); });
  const docFiles = restFiles.filter(function(f){ return xlsFiles.indexOf(f) === -1; });
  const isImage = function(f){
    return /^image\//.test(f.type) || /\.(jpe?g|png|webp|gif|bmp|heic)$/i.test(f.name || "");
  };
  const textFiles = docFiles.filter(function(f){ return !isImage(f); });
  const imgFiles = docFiles.filter(isImage);

  const allRows = [];
  let done = 0;

  function finish(){
    stopUploadTicker();
    files.forEach(function(f){
      const fp = fpOf(f);
      const failed = UP_ERRORS.some(function(e){ return e.indexOf(f.name || "file") === 0; });
      if (!failed) SEEN_FILES.add(fp);
    });
    /* ek hi date ki rows ek baar */
    const byDate = {};
    allRows.forEach(function(r){ if (r && r.date) byDate[r.date] = r; });
    const rows = Object.keys(byDate).sort().map(function(d){ return byDate[d]; });
    TD.rows = rows;
    if (!rows.length){
      const why = UP_ERRORS.length
        ? "Could not read the file: " + UP_ERRORS[0]
        : "No dates were found.";
      tdSetMsg(why + " Take a clear screenshot, or use CSV / XML / Excel.", "err");
      return;
    }
    autoPickMonth(rows);
    showPreview(rows);
    const sb = $("tdSaveBtn"); if (sb) sb.disabled = false;
    let m2 = rows.length + " rows found for " + (TD.pickMonth || "this month") + ". Check below, then press Save.";
    if (UP_ERRORS.length) m2 += " (" + UP_ERRORS.length + " file could not be read: " + UP_ERRORS[0] + ")";
    tdSetMsg(m2, UP_ERRORS.length ? "warn" : "ok");
  }

  function tick(){ done++; if (done >= files.length) finish(); }

  /* Excel files - SheetJS se CSV me badlo */
  xlsFiles.forEach(function(f){
    (async function(){
      try{
        const XLSX = await loadSheetJs();
        const buf = await f.arrayBuffer();
        const wb = XLSX.read(buf, { type: "array" });
        const sh = wb.Sheets[wb.SheetNames[0]];
        const csv = XLSX.utils.sheet_to_csv(sh, { blankrows: false });
        tdParseText(csv).forEach(function(r){ allRows.push(r); });
      }catch(e){
        UP_ERRORS.push((f.name || "file") + ": " + (e && e.message ? e.message : e));
      }
      tick();
    })();
  });

  /* text files - turant */
  textFiles.forEach(function(f){
    const fr = new FileReader();
    fr.onload = function(){
      tdParseText(fr.result).forEach(function(r){ allRows.push(r); });
      tick();
    };
    fr.onerror = tick;
    fr.readAsText(f);
  });

  if (!imgFiles.length && !pdfFiles.length){ return; }

  (async function(){
    try{
      const T = await loadTesseract();
      /* preload pehle se chal raha ho to usi ko wait karo - dobara load na ho */
      if (!OCR_WORKER && OCR_READY){
        tdSetMsg("Preparing the OCR engine...");
        try { await OCR_READY; } catch(e){}
      }
      if (!OCR_WORKER){
        OCR_WORKER = await T.createWorker("eng", 1, {
          tessedit_pageseg_mode: "6",
          load_system_dawg: "0",
          load_freq_dawg: "0",
          preserve_interword_spaces: "1",
          logger: function(m){
            if (m && m.status === "recognizing text" && typeof m.progress === "number"){
              UP_PCT = Math.round(m.progress * 100);
            }
          }
        });
      }
      const worker = OCR_WORKER;
      UP_PCT = Math.max(UP_PCT, 0);
      if (pdfFiles.length){
        const pdfjs = await loadPdfJs();
        for (let pf = 0; pf < pdfFiles.length; pf++){
          tdSetMsg("Uploading... PDF " + (pf + 1) + "/" + pdfFiles.length + " · " + UP_PCT + "%");
          try{
            tdSetMsg("Reading PDF " + (pf + 1) + "/" + pdfFiles.length + "...");
            const buf = await pdfFiles[pf].arrayBuffer();
            const doc = await pdfjs.getDocument({ data: new Uint8Array(buf), isEvalSupported: false }).promise;
            const pages = Math.min(doc.numPages, 12);
            for (let pg = 1; pg <= pages; pg++){
              const page = await doc.getPage(pg);
              const base = page.getViewport({ scale: 1 });
              const sc2 = Math.min(2, 1200 / base.width);
              const vp = page.getViewport({ scale: sc2 });
              const cv = document.createElement("canvas");
              cv.width = vp.width; cv.height = vp.height;
              await page.render({ canvasContext: cv.getContext("2d"), viewport: vp }).promise;
              const res = await worker.recognize(cv);
              tdParseText(res.data.text || "").forEach(function(r){ allRows.push(r); });
            }
          }catch(e){
            UP_ERRORS.push((pdfFiles[pf].name || "pdf") + ": " + (e && e.message ? e.message : e));
          }
          tick();
        }
      }

      for (let i = 0; i < imgFiles.length; i++){
        const f = imgFiles[i];
        tdSetMsg("Uploading... " + (i + 1) + "/" + imgFiles.length + " · " + UP_PCT + "%");
        try{
          tdSetMsg("Reading image " + (i + 1) + "/" + imgFiles.length + "...");
          const img = await loadImage(f);
          const MAXW = 650;
          let src = img;
          if (img.width > MAXW){
            const k = MAXW / img.width;
            const cv = document.createElement("canvas");
            cv.width = MAXW;
            cv.height = Math.round(img.height * k);
            cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
            src = cv;
          }
          const res = await worker.recognize(src);
          tdParseText(res.data.text || "").forEach(function(r){ allRows.push(r); });
        }catch(e){
          UP_ERRORS.push((f.name || "image") + ": " + (e && e.message ? e.message : e));
        }
        tick();
      }
      /* worker reuse ke liye chhod do */
    }catch(e){
      tdSetMsg("OCR failed: " + (e.message || e) + " - try CSV / XML instead.", "err");
      imgFiles.forEach(function(){ tick(); });
    }
  })();
}



/* SheetJS CE 0.20.3 - official CDN (npm par 0.20.x publish nahi hai), SRI pinned */
let SHEETJS_READY = null;
function loadSheetJs(){
  if (window.XLSX) return Promise.resolve(window.XLSX);
  if (SHEETJS_READY) return SHEETJS_READY;
  SHEETJS_READY = new Promise(function(res, rej){
    const sc = document.createElement("script");
    let settled = false;
    const timer = setTimeout(function(){
      fail("Spreadsheet library timed out");
    }, 15000);
    function fail(msg){
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      SHEETJS_READY = null;
      try { sc.remove(); } catch(e){}
      rej(new Error(msg));
    }
    sc.src = "https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js";
    sc.integrity = "sha384-EnyY0/GSHQGSxSgMwaIPzSESbqoOLSexfnSMN2AP+39Ckmn92stwABZynq1JyzdT";
    sc.crossOrigin = "anonymous";
    sc.onload = function(){
      if (settled) return;
      if (window.XLSX){ settled = true; clearTimeout(timer); res(window.XLSX); }
      else fail("Spreadsheet library did not load");
    };
    sc.onerror = function(){ fail("Spreadsheet library blocked"); };
    document.head.appendChild(sc);
  });
  return SHEETJS_READY;
}

/* pdf.js 4.10.38 self-hosted ESM (docs/vendor/) - no third-party CDN */
let PDFJS_READY = null;
async function loadPdfJs(){
  if (window.pdfjsLib) return window.pdfjsLib;
  if (PDFJS_READY) return PDFJS_READY;
  PDFJS_READY = (async function(){
    try{
      const base = new URL('vendor/', document.baseURI).href;
      const mod = await import(base + 'pdf.min.mjs');
      const lib = mod && typeof mod.getDocument === 'function'
        ? mod
        : (mod && mod.default && typeof mod.default.getDocument === 'function'
            ? mod.default
            : (window.pdfjsLib && typeof window.pdfjsLib.getDocument === 'function' ? window.pdfjsLib : null));
      if (!lib) throw new Error('PDF library did not load');
      if (lib.GlobalWorkerOptions) lib.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.mjs';
      window.pdfjsLib = lib;
      return lib;
    }catch(e){
      PDFJS_READY = null;
      throw new Error('PDF library could not be loaded: ' + (e && e.message ? e.message : e));
    }
  })();
  return PDFJS_READY;
}

function loadImage(file){
  return new Promise(function(res, rej){
    const fr = new FileReader();
    fr.onload = function(){
      const img = new Image();
      img.onload = function(){ res(img); };
      img.onerror = rej;
      img.src = fr.result;
    };
    fr.onerror = rej;
    fr.readAsDataURL(file);
  });
}


async function loadHistory(){
  const box = $("tdHistory");
  if (!box) return;
  try{
    const r = await fetch(CONFIG.server + "/api/my-history", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken: ID_TOKEN || "", session: TD.session || "" })
    });
    const d = await r.json();
    if (!r.ok || !d.history || !d.history.length){ box.classList.add("hide"); return; }
    box.innerHTML = "<div class='td-hist-title'>Past sessions</div>" + d.history.map(function(h){
      return "<div class='td-hist-card'>" +
        "<div class='td-hist-head'><b>" + esc(h.session) + "</b><span>" + h.days.length + " days</span></div>" +
        "<div class='td-hist-row'><span>Present</span><b class='g'>" + h.present + "</b></div>" +
        "<div class='td-hist-row'><span>Absent</span><b class='r'>" + h.absent + "</b></div>" +
        "<div class='td-hist-row'><span>Leave</span><b class='b'>" + h.leave + "</b></div>" +
        "</div>";
    }).join("");
    box.classList.remove("hide");
  }catch(e){ box.classList.add("hide"); }
}

async function tdDeleteMonth(){
  const m = TD.dash && TD.dash.month ? TD.dash.month : "";
  if (!m) return;
  if (!confirm("Delete all attendance rows for " + m + "?")) return;
  tdSetMsg("Deleting " + m + "...");
  try{
    const r = await fetch(CONFIG.server + "/api/my-attendance/delete", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken: ID_TOKEN || "", session: TD.session || "", month: m })
    });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || ("HTTP " + r.status));
    renderDash(d);
    tdSetMsg("Deleted " + (d.deleted || 0) + " rows.", "ok");
  }catch(e){ tdSetMsg("Delete failed: " + e.message, "err"); }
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
  TD.pickMonth = best;
  /* month dropdown turant us mahine par */
  const sel = $("monthSel");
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

function showPreview(rows){
  const box = $("tdPreview");
  if (!box) return;
  const head = '<div class="pv-h">Preview — ' + rows.length + ' rows</div>';
  const tbl = '<table class="pv-t"><thead><tr><th>Date</th><th>In</th><th>Out</th><th>Status</th></tr></thead><tbody>' +
    rows.slice(0, 12).map(function(r){
      return "<tr><td>" + esc(r.date) + "</td><td>" + esc(r.in || "—") + "</td><td>" + esc(r.out || "—") + "</td><td>" + esc(r.status || "") + "</td></tr>";
    }).join("") + "</tbody></table>";
  box.innerHTML = head + tbl + (rows.length > 12 ? '<div class="pv-m">+' + (rows.length - 12) + ' more rows</div>' : "");
  box.classList.remove("hide");
}

async function tdSave(){
  if (!TD.rows.length) return;
  const btn = $("tdSaveBtn");
  if (btn) btn.disabled = true;
  tdSetMsg("Saving...");
  try{
    /* jis mahine ki rows hain, wahi month bhejo aur wahi dikhao */
    const firstMonth = TD.rows[0] && TD.rows[0].date ? String(TD.rows[0].date).slice(0, 7) : "";
    const payload = { idToken: ID_TOKEN || "", session: TD.session || "", rows: TD.rows };
    if (/^\d{4}-\d{2}$/.test(firstMonth)) payload.month = firstMonth;

    const r = await fetch(CONFIG.server + "/api/my-attendance/save", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || ("HTTP " + r.status));
    TD.rows = [];
    TD.dash = d;
    renderDash(d);
    tdSetMsg(d.saved + " rows saved" + (firstMonth ? " for " + firstMonth : "") + ".", "ok");
  }catch(e){
    tdSetMsg("Could not save: " + e.message, "err");
    if (btn) btn.disabled = false;
  }
}

let fpConfirm = null, fpRecaptcha = null, fpToken = null;

let FP_MODE = "mobile", FP_EMAIL = "", FP_OTP = "";

function fpMode(m){
  FP_MODE = m;
  const mw = $("fpMobileWrap"), ew = $("fpEmailWrap");
  if (mw) mw.classList.toggle("hide", m !== "mobile");
  if (ew) ew.classList.toggle("hide", m !== "email");
  const ob = $("fpOtpBox"); if (ob) ob.classList.add("hide");
  const nb = $("fpNewBox"); if (nb) nb.classList.add("hide");
  const msg = $("fpMsg"); if (msg) msg.textContent = "";
  /* email reset section visible - Turnstile widget render karo (best effort) */
  if (m === "email" && window.tsRender) window.tsRender("ts-forgot", "forgot").catch(function () {});
}

async function fpSendEmailOtp(){
  const email = ($("fpEmail").value || "").trim().toLowerCase();
  const msg = $("fpMsg");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)){
    msg.textContent = "Enter a valid email address"; return;
  }
  msg.textContent = "Sending OTP...";
  try{
    let captchaToken = "";
    try { await window.tsRender("ts-forgot", "forgot"); captchaToken = await window.tsToken("forgot"); } catch(e){}
    const r = await fetch(CONFIG.server + "/api/password-reset/email-otp", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: email, turnstileToken: captchaToken })
    });
    if (window.tsReset) window.tsReset("forgot");
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || ("HTTP " + r.status));
    FP_EMAIL = email;
    msg.textContent = d.message || "If this email is registered, an OTP has been sent.";
    $("fpOtpBox").classList.remove("hide");
  }catch(e){ msg.textContent = "Could not send OTP: " + e.message; }
}

async function fpSendOtp(){
  const msg = $('fpMsg');
  const mobile = ($('fpMobile').value || '').replace(/[^0-9]/g, '').slice(-10);
  if (mobile.length !== 10){ msg.textContent = 'Enter a 10 digit mobile number.'; return; }
  msg.textContent = 'Sending OTP to +91 ' + mobile + '...';
  try{
    const FB = await waitForFB();
    if (!CONFIG.fb.apiKey) throw new Error('Firebase config missing');
    FB.init({ apiKey: CONFIG.fb.apiKey, authDomain: CONFIG.fb.authDomain, projectId: CONFIG.fb.projectId, appId: CONFIG.fb.appId });
    await FB.sendOtp('+91' + mobile);
    $('fpOtpBox').classList.remove('hide');
    window.markOtp('fpOtp', null, '');
    msg.textContent = 'OTP sent. Enter it below.';
    if (window.startOtpResend) window.startOtpResend('fpOtp');
  }catch(e){
    msg.textContent = 'Could not send OTP: ' + (e.message || e);
  }
}

async function fpVerifyOtp(){
  const msg = $('fpMsg');
  const code = ($('fpOtp').value || '').replace(/[^0-9]/g, '');
  if (code.length !== 6){ msg.textContent = 'Enter the 6 digit OTP.'; return; }
  if (FP_MODE === "email"){
    FP_OTP = code;
    $("fpNewBox").classList.remove("hide");
    $("fpOtpBox").classList.add("hide");
    msg.textContent = "Now set your new password below.";
    return;
  }
  msg.textContent = 'Verifying...';
  try{
    const FB = await waitForFB();
    const tok = await FB.confirmOtp(code);
    fpToken = tok;
    $('fpNewBox').classList.remove('hide');
    $('fpOtpBox').classList.add('hide');
    msg.textContent = 'Mobile verified. Set your new password below.';
    window.markOtp('fpOtp', 'ok', 'Mobile verified');
  }catch(e){
    window.markOtp('fpOtp', 'err', 'Incorrect code. Please try again.');
    msg.textContent = 'OTP verification failed: ' + (e.message || e);
  }
}

async function fpReset(){
  const msg = $("fpMsg");
  const mobile = $("fpMobile").value.replace(/[^0-9]/g, "").slice(-10);
  const pass = $("fpNew").value, pass2 = $("fpNew2").value;
  if (FP_MODE === "email"){
    if (!FP_EMAIL || !FP_OTP){ msg.textContent = "Verify the email OTP first."; return; }
    if (!pwValid(pass)){ msg.textContent = "Password needs 8+ characters with a capital, a small letter, a number and a symbol."; return; }
    if (pass !== pass2){ msg.textContent = "The two passwords do not match."; return; }
    msg.textContent = "Updating password...";
    try{
      const r = await fetch(CONFIG.server + "/api/password-reset/email-verify", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: FP_EMAIL, otp: FP_OTP, password: pass })
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || ("HTTP " + r.status));
      msg.textContent = "Password updated. You can sign in now.";
      FP_OTP = "";
      $("fpNewBox").classList.add("hide");
    }catch(e){ msg.textContent = "Reset failed: " + e.message; }
    return;
  }
  if (!fpToken){ msg.textContent = "Verify your mobile number first."; return; }
  if (!pwValid(pass)){ msg.textContent = "Password needs 8+ characters with a capital, a small letter, a number and a symbol."; return; }
  if (pass !== pass2){ msg.textContent = "The two passwords do not match."; return; }
  if (!CONFIG.server){ msg.textContent = "Server address is not set. Open Server settings."; return; }
  msg.textContent = "Updating password...";
  try{
    const r = await fetch(CONFIG.server + "/api/password-reset", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mobile: mobile, idToken: fpToken, password: pass })
    });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || ("HTTP " + r.status));
    msg.textContent = "Password updated. You can sign in now.";
    $("pwId").value = mobile;
    $("fpNewBox").classList.add("hide");
  }catch(e){ msg.textContent = "Reset failed: " + e.message; }
}


/* ---------------- auth card mode (login <-> register) ---------------- */
function setAuthMode(register){
  setTimeout(fitCard, 120);
  const card = document.getElementById("authCard");
  if (!card) return;
  card.classList.toggle("active", !!register);
  /* left rail tabs (Sign In / Sign Up) state sync */
  const tabIn = document.getElementById("tabSignin");
  const tabUp = document.getElementById("tabSignup");
  if (tabIn){ tabIn.setAttribute("aria-selected", String(!register)); tabIn.tabIndex = register ? -1 : 0; }
  if (tabUp){ tabUp.setAttribute("aria-selected", String(!!register)); tabUp.tabIndex = register ? 0 : -1; }
  /* register form ab visible - Turnstile widget render karo (best effort) */
  if (register && window.tsRender) window.tsRender("ts-register", "register").catch(function () {});
  const li = document.querySelector(".info-content.login");
  const ri = document.querySelector(".info-content.register");
  if (li) li.setAttribute("aria-hidden", register ? "true" : "false");
  if (ri) ri.setAttribute("aria-hidden", register ? "false" : "true");
  const msg = document.getElementById("loginMsg");
  if (msg) msg.textContent = "";
  if (register) setTimeout(function(){ const n = document.getElementById("rgName"); if (n) n.focus(); }, 450);
}

/* purane toggleRegister ko naye mode se jodo */
window.toggleRegister = function(){ setAuthMode(true); };

/* institute "Other" input ka wrapper bhi dikhaye */
window.toggleInstituteOther = function(){
  const sel = document.getElementById("rgInstitute");
  const wrap = document.getElementById("rgInstituteOtherBox");
  if (!sel || !wrap) return;
  wrap.classList.toggle("hide", sel.value !== "Other");
};

/* checkVerifyLink me regBox optional ho sakta hai */
(function(){
  const orig = window.checkVerifyLink;
  if (typeof orig === "function"){
    window.checkVerifyLink = function(){
      setAuthMode(true);
      return orig();
    };
  }
})();

/* ---------------- digit sphere OTP ---------------- */
(function(){
  var MAP = {
    otpInput:    { send: 'sendOtp',           verify: 'verifyOtp' },
    fpOtp:       { send: 'fpSendOtp',         verify: 'fpVerifyOtp' },
    rgMobileOtp: { send: 'regSendMobileOtp',  verify: 'regVerifyMobileOtp' },
    rgOtp:       { send: 'startRegistration', verify: 'verifyRegistration' }
  };

  function buildSphere(box){
    if (!box || box.dataset.built) return;
    box.dataset.built = '1';
    var ring = document.createElement('div');
    ring.className = 'ring';
    var N = 34;
    for (var i = 0; i < N; i++){
      var d = document.createElement('span');
      d.className = 'd';
      d.style.transform = 'rotate(' + ((360 / N) * i) + 'deg) translateY(-40px)';
      var inner = document.createElement('i');
      inner.textContent = String((i * 7) % 10);
      d.appendChild(inner);
      ring.appendChild(d);
    }
    box.appendChild(ring);
  }

  function sync(card){
    var hidden = card.querySelector('.otp-hidden');
    var boxes = card.querySelectorAll('.otp-boxes input');
    var val = '';
    boxes.forEach(function(b){ val += (b.value || ''); });
    if (hidden) hidden.value = val;
    return val;
  }

  window.markOtp = function(id, state, msg){
    var card = document.getElementById('otpCard-' + id);
    if (!card) return;
    card.classList.remove('err', 'ok');
    if (state) card.classList.add(state);
    var m = card.querySelector('[data-msg]');
    if (m && typeof msg === 'string') m.textContent = msg;
  };

  function startResend(id){
    var card = document.getElementById('otpCard-' + id);
    if (!card) return;
    var el = card.querySelector('[data-resend]');
    if (!el) return;
    var left = 30;
    clearInterval(el._t);
    el.innerHTML = 'Resend in <b>' + left + 's</b>';
    el._t = setInterval(function(){
      left--;
      if (left <= 0){
        clearInterval(el._t);
        el.innerHTML = '<button type="button" class="linkbtn" style="color:#FF9933" data-resend-otp="' + esc(id) + '">Resend code</button>';
      } else {
        el.innerHTML = 'Resend in <b>' + left + 's</b>';
      }
    }, 1000);
  }
  window.startOtpResend = startResend;

  window.resendOtp = function(id){
    var m = MAP[id];
    if (!m) return;
    var fn = window[m.send];
    if (typeof fn === 'function') fn();
    startResend(id);
  };

  function wire(card){
    var wrap = card.querySelector('.otp-boxes');
    if (!wrap || wrap.dataset.wired) return;
    wrap.dataset.wired = '1';
    var len = Number(wrap.dataset.len || 6);
    var target = wrap.dataset.target;

    for (var i = 0; i < len; i++){
      var inp = document.createElement('input');
      inp.type = 'tel';
      inp.inputMode = 'numeric';
      inp.maxLength = 1;
      inp.autocomplete = 'one-time-code';
      wrap.appendChild(inp);
    }
    var inputs = Array.prototype.slice.call(wrap.querySelectorAll('input'));

    var LABELS = {
      otpInput: "Verify and sign in",
      fpOtp: "Verify OTP",
      rgMobileOtp: "Verify mobile",
      rgOtp: "Verify email"
    };
    var isLoginOtp = (target === "otpInput");

    if (isLoginOtp){
      /* login: auto verify (captcha pehle hi lag chuka hai) */
      function submitIfFull(){
        var v = sync(card);
        if (v.length !== len) return;
        var m = MAP[target];
        var fn = m && window[m.verify];
        if (typeof fn === "function") setTimeout(fn, 130);
      }
    } else {
      var vbtn = document.createElement("button");
      vbtn.type = "button";
      vbtn.className = "otp-verify";
      vbtn.textContent = LABELS[target] || "Verify";
      vbtn.disabled = true;
      wrap.parentNode.insertBefore(vbtn, wrap.nextSibling);

      function submitIfFull(){
        var v = sync(card);
        vbtn.disabled = (v.length !== len);
      }

      vbtn.addEventListener("click", function(){
        var v = sync(card);
        if (v.length !== len) return;
        var m = MAP[target];
        var fn = m && window[m.verify];
        if (typeof fn === "function") fn();
      });
    }

    inputs.forEach(function(inp, idx){
      inp.addEventListener('input', function(){
        inp.value = (inp.value || '').replace(/[^0-9]/g, '').slice(-1);
        inp.classList.toggle('filled', !!inp.value);
        window.markOtp(target, null, '');
        if (inp.value && idx < inputs.length - 1) inputs[idx + 1].focus();
        submitIfFull();
      });
      inp.addEventListener('keydown', function(e){
        if (e.key === 'Backspace' && !inp.value && idx > 0){
          inputs[idx - 1].focus();
          inputs[idx - 1].value = '';
          inputs[idx - 1].classList.remove('filled');
          sync(card);
        }
      });
      inp.addEventListener('paste', function(e){
        var t = ((e.clipboardData || window.clipboardData).getData('text') || '').replace(/[^0-9]/g, '').slice(0, len);
        if (!t) return;
        e.preventDefault();
        t.split('').forEach(function(ch, i){
          if (inputs[i]){ inputs[i].value = ch; inputs[i].classList.add('filled'); }
        });
        sync(card);
        submitIfFull();
      });
    });
  }

  function init(){
    document.querySelectorAll('.otp-card').forEach(function(card){
      var sphere = card.querySelector('[data-sphere]');
      if (sphere) buildSphere(sphere);
      wire(card);
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

/* ---------------- 3D hero tilt + parallax ---------------- */
(function(){
  var scene = document.getElementById('scene3d');
  var stack = document.getElementById('stack3d');
  if (!scene || !stack) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var root = document.documentElement;
  scene.addEventListener('mousemove', function(e){
    var r = scene.getBoundingClientRect();
    var px = (e.clientX - r.left) / r.width - 0.5;
    var py = (e.clientY - r.top) / r.height - 0.5;
    root.style.setProperty('--rx', (py * -14).toFixed(2) + 'deg');
    root.style.setProperty('--ry', (px * 18).toFixed(2) + 'deg');
  });
  scene.addEventListener('mouseleave', function(){
    root.style.setProperty('--rx', '0deg');
    root.style.setProperty('--ry', '0deg');
  });
  window.addEventListener('deviceorientation', function(e){
    if (e.gamma == null) return;
    var gx = Math.max(-25, Math.min(25, e.gamma)) / 25;
    var gy = Math.max(-25, Math.min(25, (e.beta || 0) - 40)) / 25;
    root.style.setProperty('--ry', (gx * 12).toFixed(2) + 'deg');
    root.style.setProperty('--rx', (gy * -9).toFixed(2) + 'deg');
  }, { passive: true });
  var tick = false;
  window.addEventListener('scroll', function(){
    if (tick) return;
    tick = true;
    requestAnimationFrame(function(){
      var t = Math.min(1, (window.scrollY || 0) / 620);
      stack.style.transform = 'translateY(' + (t * -20).toFixed(1) + 'px) rotateX(calc(var(--rx,0deg) + ' + (t * 6).toFixed(1) + 'deg)) rotateY(var(--ry,0deg))';
      tick = false;
    });
  }, { passive: true });
})();

/* ---------------- CSP-safe event wiring (koi inline handler nahi) ---------------- */
(function wireEvents(){
  function on(id, ev, fn){ const el = document.getElementById(id); if (el) el.addEventListener(ev, fn); }

  on('themeBtn', 'click', cycleTheme);
  on('navSignOut', 'click', tdSignOut);
  on('installBtn', 'click', installApp);
  on('regToggle', 'click', function(){ setAuthMode(true); });
  on('tabSignin', 'click', function(){ setAuthMode(false); });
  on('tabSignup', 'click', function(){ setAuthMode(true); });
  on('tabSignin', 'keydown', function(e){
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight'){ e.preventDefault(); setAuthMode(true); const t = document.getElementById('tabSignup'); if (t) t.focus(); }
  });
  on('tabSignup', 'keydown', function(e){
    if (e.key === 'ArrowUp' || e.key === 'ArrowLeft'){ e.preventDefault(); setAuthMode(false); const t = document.getElementById('tabSignin'); if (t) t.focus(); }
  });
  on('phoneToggle', 'click', togglePhoneMode);
  on('capInput', 'input', checkCaptcha);
  on('sendOtpBtn', 'click', sendOtp);
  on('fpNew', 'input', checkFpStrength);
  on('rgInstitute', 'change', toggleInstituteOther);
  on('rgCurrentAddr', 'input', function(){ syncPermanent(); });
  on('rgSameAddr', 'change', function(){ syncPermanent(true); });
  on('rgPass', 'input', checkRegStrength);
  on('rgEmailSend', 'click', startRegistration);

  const infoModal = document.getElementById('infoModal');
  if (infoModal) infoModal.addEventListener('click', function(e){ if (e.target === infoModal) closeInfo(); });

  const ACTIONS = {
    passwordLogin, toggleForgot, newCaptcha, verifyOtp, fpSendOtp, fpSendEmailOtp,
    fpVerifyOtp, fpReset, regSendMobileOtp, regVerifyMobileOtp, verifyRegistration,
    sendVerifyLink, saveSettings, toggleSettings, tdSave, tdDeleteMonth, closeInfo,
    doInstall, hideA2hs, tdDeleteAccount, tdDeleteAccountConfirm, tdDeleteAccountCancel
  };

  document.addEventListener('click', function(e){
    const t = e.target;
    if (!t || !t.closest) return;
    const info = t.closest('[data-info]');
    if (info){ e.preventDefault(); openInfo(info.getAttribute('data-info')); return; }
    const mode = t.closest('[data-auth-mode]');
    if (mode){ e.preventDefault(); setAuthMode(mode.getAttribute('data-auth-mode') === 'signup'); return; }
    const eye = t.closest('[data-eye]');
    if (eye){ toggleEye(eye.getAttribute('data-eye'), eye); return; }
    const fpm = t.closest('[data-fp-mode]');
    if (fpm){ fpMode(fpm.getAttribute('data-fp-mode')); return; }
    const rs = t.closest('[data-resend-otp]');
    if (rs){ resendOtp(rs.getAttribute('data-resend-otp')); return; }
    const act = t.closest('[data-action]');
    if (act){
      const fn = ACTIONS[act.getAttribute('data-action')];
      if (typeof fn === 'function') fn(act);
    }
  });

  document.addEventListener('change', function(e){
    const t = e.target;
    if (!t || !t.matches) return;
    if (t.matches('[data-td-file]')) { tdFile(e); return; }
    if (t.matches('[data-td-month]')) { tdMonth(t.value); return; }
  });
})();
