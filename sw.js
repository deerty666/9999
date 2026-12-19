"use strict";

const CACHE_NAME = "deerty-drivers-v6";

/* ملفات أساسية: غياب أيٍّ منها لا يمنع تثبيت الباقي */
const APP_FILES = [
  "./",
  "./index.html",
  "./style.css",
  "./app.js",
  "./manifest.json",
  "./logo.png",
  "./Icon-192.png",
  "./Icon-512.png"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache =>
      Promise.allSettled(APP_FILES.map(file => cache.add(file)))
    )
    /* بدون skipWaiting: التحديث يُفعَّل عند الفتح التالي حتى لا تضيع مسودة فاتورة */
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys
          .filter(key => key.startsWith("deerty-drivers-") && key !== CACHE_NAME)
          .map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;
  const requestURL = new URL(event.request.url);
  if (requestURL.origin !== self.location.origin) return;

  const isAppFile = event.request.mode === "navigate" ||
    APP_FILES.some(file => new URL(file, self.registration.scope).pathname === requestURL.pathname);

  if (isAppFile) {
    /* الشبكة أولًا لآخر إصدار، والكاش عند انقطاع الاتصال */
    event.respondWith(
      fetch(event.request)
        .then(response => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy));
            return response;
          }
          return caches.match(event.request).then(cached => cached || response);
        })
        .catch(() => caches.match(event.request)
          .then(cached => cached || caches.match("./index.html")))
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then(cached => cached || fetch(event.request)
      .then(response => {
        if (response && response.ok && response.type === "basic") {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy));
        }
        return response;
      })
      .catch(() => new Response("هذا الملف غير متاح دون اتصال بالإنترنت.", {
        status: 503,
        headers: { "Content-Type": "text/plain; charset=utf-8" }
      })))
  );
});
