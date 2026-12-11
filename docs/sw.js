/* CITS Attendance - service worker
   Kuch cache nahi. Har request network se jati hai.
   Purana cache install par delete ho jata hai. */
const CACHE_PREFIX = "cits-shell";

self.addEventListener("install", (event) => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  /* hamesha network - cache bilkul nahi */
  event.respondWith(fetch(req, { cache: "no-store" }));
});
