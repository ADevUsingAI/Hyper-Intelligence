'use strict';
const VERSION='v7';
const SHELL_CACHE='hyper-shell-'+VERSION;
const RUNTIME_CACHE='hyper-runtime-'+VERSION;
const SHELL=['./','./index.html','./manifest.webmanifest','./favicon.png','./apple-touch-icon.png','./icon-192.png','./icon-512.png','./icon.svg','./txt2img-worker.js'];
self.addEventListener('install',event=>event.waitUntil((async()=>{const cache=await caches.open(SHELL_CACHE);await cache.addAll(SHELL);await self.skipWaiting()})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{const keys=await caches.keys();await Promise.all(keys.filter(key=>(key.startsWith('hyper-shell-')||key.startsWith('hyper-runtime-'))&&key!==SHELL_CACHE&&key!==RUNTIME_CACHE).map(key=>caches.delete(key)));await self.clients.claim()})()));
self.addEventListener('fetch',event=>{
 const request=event.request;if(request.method!=='GET')return;const url=new URL(request.url);
 if(url.origin!==self.location.origin){
  if(url.hostname==='cdn.jsdelivr.net'&&url.pathname.includes('/@huggingface/transformers@4.3.2')){
   event.respondWith((async()=>{const cache=await caches.open(RUNTIME_CACHE),hit=await cache.match(request);if(hit)return hit;const response=await fetch(request);if(response.ok)await cache.put(request,response.clone());return response})());
  }return;
 }
 if(request.mode==='navigate'){
  event.respondWith((async()=>{try{const response=await fetch(request);if(response.ok){const cache=await caches.open(SHELL_CACHE);await cache.put('./index.html',response.clone())}return response}catch{return(await caches.match('./index.html'))||Response.error()}})());return;
 }
 if(['script','style','image','font'].includes(request.destination)||url.pathname.endsWith('.webmanifest')){
  event.respondWith((async()=>{const cache=await caches.open(SHELL_CACHE),cached=await cache.match(request);const update=fetch(request).then(response=>{if(response.ok&&response.type==='basic')cache.put(request,response.clone());return response}).catch(()=>null);return cached||(await update)||Response.error()})());
 }
});
self.addEventListener('push',event=>{let data={};try{data=event.data?event.data.json():{}}catch{data={body:event.data?event.data.text():''}}const title=String(data.title||'Hyper Intelligence');event.waitUntil(self.registration.showNotification(title,{body:String(data.body||'通知があります。'),icon:'./favicon.png',badge:'./favicon.png',tag:String(data.tag||'hyper-push'),renotify:false,data:{url:data.url||'./'}}))});
self.addEventListener('notificationclick',event=>{event.notification.close();const target=new URL((event.notification.data&&event.notification.data.url)||'./',self.registration.scope).href;event.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(clients=>{for(const client of clients){if(client.url===target&&'focus'in client)return client.focus()}return self.clients.openWindow?self.clients.openWindow(target):undefined}))});
