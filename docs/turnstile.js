/* Cloudflare Turnstile helper — shared by index.html + app.html (6.3 fix).
   Site key PUBLIC hai (frontend me safe). Secret key sirf Worker secret
   (TURNSTILE_SECRET) me rehta hai, kabhi yahan nahi.

   Pattern: har form ke liye ek invisible widget render hota hai; submit par
   turnstile.execute() se FRESH token liya jata hai (token single-use + short-lived
   hota hai, isliye submit-time token best hai). Callback token fallback hai.

   Worker config-gated hai: TURNSTILE_SECRET set na ho to verification skip;
   isliye widget load fail ho jaye to bhi app band nahi hoti (jab tak secret set na ho). */
(function () {
  "use strict";
  var TS_SITEKEY = window.TS_SITEKEY || "0x4AAAAAAHJL99rq0MqcIE07";
  var TS_API = "https://challenges.cloudflare.com/turnstile/v0/api.js";
  var loaded = null;
  var widgets = {}; /* key -> widgetId */
  var tokens = {};  /* key -> last callback token (fallback) */

  function loadApi() {
    if (window.turnstile) return Promise.resolve(window.turnstile);
    if (loaded) return loaded;
    loaded = new Promise(function (res, rej) {
      var s = document.createElement("script");
      s.src = TS_API;
      s.async = true;
      s.defer = true;
      var settled = false;
      var timer = setTimeout(function () {
        if (settled) return;
        settled = true;
        loaded = null;
        rej(new Error("Turnstile timed out"));
      }, 15000);
      s.onload = function () {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (window.turnstile) res(window.turnstile);
        else { loaded = null; rej(new Error("Turnstile not ready")); }
      };
      s.onerror = function () {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        loaded = null;
        rej(new Error("Turnstile blocked"));
      };
      document.head.appendChild(s);
    });
    return loaded;
  }

  /* Render an invisible widget into containerId for form `key`.
     Idempotent: pehle hi rendered ho to dobara render nahi (submit-time par call hota hai). */
  window.tsRender = function (containerId, key) {
    if (widgets[key] != null) return Promise.resolve(widgets[key]);
    return loadApi().then(function (T) {
      var el = document.getElementById(containerId);
      if (!el) return null;
      if (widgets[key] != null) { try { T.remove(widgets[key]); } catch (e) {} delete widgets[key]; }
      /* Widget type (managed / non-interactive / invisible) Cloudflare dashboard me
         sitekey ke saath configure hota hai - render param me size NAHI dete
         (invalid param par Turnstile error aata tha). */
      var id = T.render(el, {
        sitekey: TS_SITEKEY,
        callback: function (t) { tokens[key] = t; },
        "expired-callback": function () { tokens[key] = ""; },
        "error-callback": function () { tokens[key] = ""; },
        "timeout-callback": function () { tokens[key] = ""; }
      });
      widgets[key] = id;
      return id;
    });
  };

  /* Get a fresh token on submit. Prefers execute() (fresh), falls back to callback token.
     Resolves "" if no widget/token — worker decides (skips when secret unset). */
  window.tsToken = function (key) {
    var T = window.turnstile;
    /* Callback token pehle (managed / non-interactive widgets yahi dete hain). */
    if (tokens[key]) return Promise.resolve(tokens[key]);
    if (!T || widgets[key] == null) return Promise.resolve("");
    /* Fallback: execute() (invisible / execute-capable widgets ke liye fresh token). */
    try {
      var p = T.execute(widgets[key]);
      if (p && typeof p.then === "function") {
        return p.then(function (t) { return t || tokens[key] || ""; })
                 .catch(function () { return tokens[key] || ""; });
      }
    } catch (e) {}
    return Promise.resolve(tokens[key] || "");
  };

  /* Reset widget after a submit attempt (token is single-use). */
  window.tsReset = function (key) {
    var T = window.turnstile;
    if (T && widgets[key] != null) { try { T.reset(widgets[key]); } catch (e) {} }
    tokens[key] = "";
  };
})();