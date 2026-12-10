const CACHE_NAME = "worktrack-shell-v1";
self.addEventListener("install", (event) => {
  // Cache only the public manifest. Never cache authenticated employee pages or API responses.
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(["/manifest.webmanifest"])));
  self.skipWaiting();
});
self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))));
  self.clients.claim();
});
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  // Network-only for application routes to avoid storing sensitive HR data on shared phones.
  event.respondWith(fetch(event.request));
});
