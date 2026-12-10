'use strict';
const CACHE_NAME = "playground-shell-v2";
const BASE = "/Image-Playground/";
const SHELL = [BASE,BASE+"manifest.webmanifest",BASE+"icon.svg",BASE+"icon-192.png",BASE+"apple-touch-icon.png"];
self.addEventListener("install",event=>event.waitUntil((async()=>{const c=await caches.open(CACHE_NAME);await c.addAll(SHELL);await self.skipWaiting();})()));
self.addEventListener("activate",event=>event.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith("playground-shell-")&&k!==CACHE_NAME)await caches.delete(k);await self.clients.claim();})()));
self.addEventListener("fetch",event=>{
 const req=event.request;if(req.method!=="GET")return;
 const url=new URL(req.url);if(url.origin!==self.location.origin||!url.pathname.startsWith(BASE))return;
 if(req.mode==="navigate"){event.respondWith((async()=>{try{const r=await fetch(req,{cache:"no-store"});if(r.ok){const c=await caches.open(CACHE_NAME);await c.put(BASE,r.clone());}return r;}catch{return(await caches.match(BASE))||Response.error();}})());return;}
 if(url.pathname.includes("/assets/")||SHELL.includes(url.pathname)){event.respondWith((async()=>{const c=await caches.open(CACHE_NAME);const hit=await c.match(req);if(hit)return hit;const r=await fetch(req);if(r.ok&&r.type==="basic")await c.put(req,r.clone());return r;})());}
});
self.addEventListener("push",event=>{let p={title:"Playground",body:"お知らせがあります。"};try{if(event.data)p={...p,...event.data.json()};}catch{}event.waitUntil(self.registration.showNotification(p.title,{body:p.body,icon:BASE+"icon-192.png",badge:BASE+"icon-192.png",tag:"playground-push",data:{url:p.url||BASE}}));});
self.addEventListener("notificationclick",event=>{event.notification.close();const u=event.notification.data?.url||BASE;event.waitUntil(self.clients.matchAll({type:"window",includeUncontrolled:true}).then(cs=>{for(const c of cs)if("focus"in c){c.navigate(u);return c.focus();}return self.clients.openWindow(u);}));});
