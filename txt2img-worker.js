/* Hyper Intelligence — isolated image AI worker. */
let api=null,loaded=false,abortController=null,busy=false;
const send=(id,ok,data={})=>self.postMessage({id,ok,...data});
const progress=(id,p)=>self.postMessage({id,type:'progress',progress:p||{}});
async function engine(){if(api)return api;api=await import('https://esm.sh/web-txt2img@0.3.1?bundle&target=es2022');return api;}
self.addEventListener('message',async(ev)=>{
 const m=ev.data||{},id=m.id;if(!id)return;
 if(busy&&m.kind!=='abort'){send(id,false,{message:'別のAI処理が実行中です。完了後に再試行してください。'});return;}
 try{
  if(m.kind==='load'){
   if(loaded){send(id,false,{message:'モデルはすでに読み込まれています。'});return;}
   busy=true;const a=await engine();
   const r=await a.loadModel('sd-turbo',{backendPreference:['webgpu'],onProgress:p=>progress(id,p)});
   if(!r||!r.ok)throw new Error(r?.message||r?.reason||'モデルの読み込みに失敗しました');
   loaded=true;send(id,true,{backend:r.backendUsed||'webgpu',bytesDownloaded:r.bytesDownloaded||null});return;
  }
  if(m.kind==='generate'){
   if(!loaded)throw new Error('先にモデルを読み込んでください。');
   busy=true;abortController=new AbortController();
   const r=await (await engine()).generateImage({model:'sd-turbo',prompt:String(m.prompt||''),...(Number.isFinite(m.seed)?{seed:m.seed}:{}),signal:abortController.signal,onProgress:p=>progress(id,p)});
   abortController=null;if(!r?.ok)throw new Error(r?.message||r?.reason||'画像生成に失敗しました');
   send(id,true,{blob:r.blob,timeMs:r.timeMs||0});return;
  }
  if(m.kind==='abort'){if(abortController)abortController.abort();send(id,true);return;}
  if(m.kind==='unload'){if(api&&loaded)await api.unloadModel('sd-turbo');loaded=false;send(id,true);return;}
  throw new Error('Unknown worker command');
 }catch(e){abortController=null;send(id,false,{message:String(e?.message||e)});}
 finally{if(m.kind==='load'||m.kind==='generate')busy=false;}
});
self.addEventListener('unhandledrejection',e=>{e.preventDefault();self.postMessage({type:'fatal',message:'画像生成エンジンで回復不能なエラーが発生しました。'});});
self.addEventListener('error',()=>{self.postMessage({type:'fatal',message:'画像生成ワーカーが異常終了しました。'});});
