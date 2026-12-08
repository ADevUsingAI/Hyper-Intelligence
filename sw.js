'use strict';
const CACHE='hyper-motion-shell-v4';
const ASSETS=['./','./index.html','./manifest.webmanifest','./icon.svg','./icon-192.png','./apple-touch-icon.png'];
self.addEventListener('install',event=>event.waitUntil((async()=>{const c=await caches.open(CACHE);await c.addAll(ASSETS);await self.skipWaiting()})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{const keys=await caches.keys();await Promise.all(keys.filter(k=>k.startsWith('hyper-motion-shell-')&&k!==CACHE).map(k=>caches.delete(k)));await self.clients.claim()})()));
self.addEventListener('fetch',event=>{const req=event.request;if(req.method!=='GET')return;const url=new URL(req.url);if(url.origin!==self.location.origin)return;
if(req.mode==='navigate'){event.respondWith((async()=>{try{const res=await fetch(req,{cache:'no-store'});if(res.ok){const c=await caches.open(CACHE);await c.put('./index.html',res.clone())}return res}catch(e){return(await caches.match('./index.html'))||Response.error()}})());return}
if(req.destination==='script'||req.destination==='style'||req.destination==='image'||req.destination==='font'||url.pathname.endsWith('.webmanifest'))event.respondWith((async()=>{const c=await caches.open(CACHE);const hit=await c.match(req);const fresh=fetch(req).then(r=>{if(r.ok&&r.type==='basic')c.put(req,r.clone());return r}).catch(()=>null);return hit||await fresh||Response.error()})())});
self.addEventListener('message',e=>{if(e.data&&e.data.type==='SKIP_WAITING')self.skipWaiting()});
