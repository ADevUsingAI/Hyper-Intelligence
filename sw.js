'use strict';
const CACHE='hyper-intelligence-shell-v2';
const RUNTIME_CACHE='hyper-intelligence-runtime-v1';
const SHELL=['./','./index.html','./manifest.webmanifest','./favicon.png'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(SHELL)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('hyper-intelligence-shell-')&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
 const req=event.request;if(req.method!=='GET')return;const url=new URL(req.url);
 // Cache the pinned Transformers.js runtime and its WASM support files after first download.
 // Model weights are cached by Transformers.js itself using the Cache API.
 if(url.origin!==self.location.origin){
  if(url.hostname==='cdn.jsdelivr.net'&&url.pathname.includes('/@huggingface/transformers@4.3.2')){
   event.respondWith(caches.open(RUNTIME_CACHE).then(async cache=>{const hit=await cache.match(req);if(hit)return hit;const response=await fetch(req);if(response.ok){try{await cache.put(req,response.clone())}catch(error){console.warn('Runtime cache write skipped',error)}}return response}));
  }
  return;
 }
 if(req.mode==='navigate'){
  event.respondWith(fetch(req).then(response=>{if(response.ok){const copy=response.clone();caches.open(CACHE).then(cache=>cache.put('./index.html',copy))}return response}).catch(()=>caches.match('./index.html')));return;
 }
 event.respondWith(caches.match(req).then(cached=>cached||fetch(req).then(response=>{if(response.ok&&response.type==='basic'){const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(req,copy))}return response})));
});
self.addEventListener('push',event=>{let data={};try{data=event.data?event.data.json():{}}catch{data={body:(event.data&&event.data.text?event.data.text():'')}}const title=String(data.title||'Hyper Intelligence');const options={body:String(data.body||'通知があります。'),icon:'./favicon.png',badge:'./favicon.png',tag:String(data.tag||'hyper-push'),renotify:false,data:{url:data.url||'./'}};event.waitUntil(self.registration.showNotification(title,options))});
self.addEventListener('notificationclick',event=>{event.notification.close();const target=new URL((event.notification.data&&event.notification.data.url)||'./',self.registration.scope).href;event.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(clients=>{for(const client of clients){if(client.url===target&&'focus'in client)return client.focus()}return self.clients.openWindow?self.clients.openWindow(target):undefined}))});
