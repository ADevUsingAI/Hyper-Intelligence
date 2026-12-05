/* Hyper Intelligence — real text-to-image worker.
 * Uses web-txt2img (MIT) and SD-Turbo ONNX on WebGPU.
 * Model license: Stability AI Community License + AUP.
 */
let api=null, loaded=false, abortController=null;
const send=(id,ok,data={})=>self.postMessage({id,ok,...data});
const progress=(id,p)=>self.postMessage({id,type:'progress',progress:p||{}});
async function engine(){if(api)return api;api=await import('https://esm.sh/web-txt2img@0.3.1?bundle&target=es2022');return api;}
self.addEventListener('message',async(ev)=>{const m=ev.data||{},id=m.id;if(!id)return;try{
 if(m.kind==='load'){const a=await engine();const r=await a.loadModel('sd-turbo',{backendPreference:['webgpu'],onProgress:p=>progress(id,p)});if(!r||!r.ok)throw new Error(r?.message||r?.reason||'Model load failed');loaded=true;send(id,true,{backend:r.backendUsed||'webgpu',bytesDownloaded:r.bytesDownloaded||null});return;}
 if(m.kind==='generate'){if(!loaded)throw new Error('先にモデルを読み込んでください。');const a=await engine();abortController=new AbortController();const r=await a.generateImage({model:'sd-turbo',prompt:String(m.prompt||''),...(Number.isFinite(m.seed)?{seed:m.seed}:{}),signal:abortController.signal,onProgress:p=>progress(id,p)});abortController=null;if(!r?.ok)throw new Error(r?.message||r?.reason||'Image generation failed');send(id,true,{blob:r.blob,timeMs:r.timeMs||0});return;}
 if(m.kind==='abort'){if(abortController)abortController.abort();send(id,true);return;}
 if(m.kind==='unload'){if(api&&loaded)await api.unloadModel('sd-turbo');loaded=false;send(id,true);return;}
 throw new Error('Unknown worker command: '+m.kind);
 }catch(e){if(m.kind==='generate')abortController=null;send(id,false,{message:String(e?.message||e)});}
});