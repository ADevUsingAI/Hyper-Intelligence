'use strict';
const CACHE_NAME = "playground-shell-v20";
const BASE = "/Image-Playground/";
const ASSET_NAMES = [
  "favicon.ico",
  "favicon-16x16.png",
  "favicon-32x32.png",
  "apple-touch-icon.png",
  "apple-touch-icon-v20261210d.png",
  "pwa-icon-192-v20261210d.png"
];
const SHELL_PATHS = [
  BASE,
  BASE + "manifest.webmanifest",
  BASE + "ort/ort-wasm-simd-threaded.wasm",
  BASE + "ort/ort-wasm-simd-threaded.mjs",
  ...ASSET_NAMES.map(name => BASE + name)
];
self.addEventListener("install", event => event.waitUntil((async () => {
  const cache = await caches.open(CACHE_NAME);
  await cache.addAll(SHELL_PATHS);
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
  const isAsset = url.pathname.includes("/assets/");
  const isShell = SHELL_PATHS.includes(url.pathname);
  // Cache optional ONNX Runtime files only when requested. iOS CPU-only
  // clients never request WebGPU JSEP files, so they are not precached.
  const isOrtRuntime = url.pathname.startsWith(BASE + "ort/");
  if (!isAsset && !isShell && !isOrtRuntime) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    const response = await fetch(request);
    if (response.ok && response.type === "basic") await cache.put(request, response.clone());
    return response;
  })());
});
self.addEventListener("push", event => {
  let payload = { title: "Playground", body: "お知らせがあります。" };
  try { if (event.data) payload = { ...payload, ...event.data.json() }; } catch {}
  event.waitUntil(self.registration.showNotification(payload.title, {
    body: payload.body,
    icon: BASE + "pwa-icon-192-v20261210d.png",
    badge: BASE + "favicon-32x32.png",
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
