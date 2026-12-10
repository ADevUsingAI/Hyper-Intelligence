'use strict';
const CACHE_NAME = "playground-shell-v4";
const BASE = "/Image-Playground/";
const SHELL = [
  BASE,
  BASE + "manifest.webmanifest",
  BASE + "playground-icon-180.png?v=20261210b",
  BASE + "playground-icon-192.png?v=20261210b",
  BASE + "playground-icon-32.png?v=20261210b",
  BASE + "playground-icon-16.png?v=20261210b"
];
self.addEventListener("install", event => event.waitUntil((async () => {
  const cache = await caches.open(CACHE_NAME);
  await cache.addAll(SHELL);
  await self.skipWaiting();
})()));
self.addEventListener("activate", event => event.waitUntil((async () => {
  for (const key of await caches.keys()) {
    if (key.startsWith("playground-shell-") && key !== CACHE_NAME) await caches.delete(key);
  }
  await self.clients.claim();
})()));
self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(BASE)) return;
  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const response = await fetch(request, { cache: "no-store" });
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(BASE, response.clone());
        }
        return response;
      } catch {
        return (await caches.match(BASE)) || Response.error();
      }
    })());
    return;
  }
  if (url.pathname.includes("/assets/") || url.pathname === BASE || url.pathname === BASE + "manifest.webmanifest" || /playground-icon-(16|32|180|192)\\.png$/.test(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok && response.type === "basic") await cache.put(request, response.clone());
      return response;
    })());
  }
});
self.addEventListener("push", event => {
  let payload = { title: "Playground", body: "お知らせがあります。" };
  try { if (event.data) payload = { ...payload, ...event.data.json() }; } catch {}
  event.waitUntil(self.registration.showNotification(payload.title, {
    body: payload.body,
    icon: BASE + "playground-icon-192.png?v=20261210b",
    badge: BASE + "playground-icon-32.png?v=20261210b",
    data: { url: payload.url || BASE },
    tag: "playground-push"
  }));
});
self.addEventListener("notificationclick", event => {
  event.notification.close();
  const target = event.notification.data?.url || BASE;
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(clients => {
    for (const client of clients) {
      if ("focus" in client) { client.navigate(target); return client.focus(); }
    }
    return self.clients.openWindow(target);
  }));
});
