let worker=null,nextId=1;
const pending=new Map(),TIMEOUT=20*60*1000;
function failAll(error){for(const [id,p] of pending){clearTimeout(p.timer);p.reject(error);pending.delete(id);}}
function reset(error){if(worker){try{worker.terminate();}catch{}worker=null;}failAll(error instanceof Error?error:new Error(String(error||"MiniT2I worker stopped.")));}
function getWorker(){
  if(worker)return worker;const w=new Worker(new URL("./minit2i-worker.js",import.meta.url),{type:"module"});worker=w;
  w.addEventListener("message",e=>{const m=e.data||{};if(m.type==="progress"){for(const p of pending.values()){try{p.onProgress?.(m.progress,m.label);}catch{}}return;}
    const p=pending.get(m.id);if(!p)return;pending.delete(m.id);clearTimeout(p.timer);if(m.type==="error")p.reject(new Error(m.message||"MiniT2I error."));else if(m.type==="done")p.resolve(m);});
  w.addEventListener("error",e=>reset(new Error(e.message||"MiniT2I worker crashed.")));w.addEventListener("messageerror",()=>reset(new Error("MiniT2I worker message could not be read.")));return w;
}
function request(type,payload={},onProgress){return new Promise((resolve,reject)=>{const id=nextId++,timer=setTimeout(()=>{pending.delete(id);reset(new Error("MiniT2I処理が制限時間を超えました。"));},TIMEOUT);pending.set(id,{resolve,reject,onProgress,timer});try{getWorker().postMessage({id,type,...payload});}catch(error){pending.delete(id);clearTimeout(timer);reject(error);reset(error);}});}
export async function prepare(onProgress){await request("prepare",{},onProgress);return true;}
export async function generate(prompt,onProgress){
  if(typeof prompt!=="string"||!prompt.trim())throw new Error("画像の説明を入力してください。");const result=await request("generate",{prompt},onProgress);
  if(!(result.pixels instanceof ArrayBuffer))throw new Error("MiniT2I画像データを受信できませんでした。");const pixels=new Uint8ClampedArray(result.pixels);
  if(pixels.length!==512*512*4)throw new Error("MiniT2I画像データのサイズが不正です。");const canvas=document.createElement("canvas");canvas.width=512;canvas.height=512;
  const ctx=canvas.getContext("2d",{alpha:false});if(!ctx)throw new Error("画像の描画領域を作成できません。");const image=ctx.createImageData(512,512);image.data.set(pixels);ctx.putImageData(image,0,0);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));if(!blob)throw new Error("PNG画像を作成できませんでした。");return blob;
}
export async function release(){if(!worker)return true;await request("release");return true;}
export async function clear(){if(!worker){await caches.delete("playground-minit2i-webgpu-v1");return true;}await request("clear");return true;}
