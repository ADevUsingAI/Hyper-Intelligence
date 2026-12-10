import * as ort from "onnxruntime-web/webgpu";
const MODEL_BASE="https://huggingface.co/cfahlgren1/MiniT2I-B-16-MF-compact-webgpu-int8/resolve/cfdc0d1ed60ac43d922b7ba8da4f365dd8579feb/";
const CACHE_NAME="playground-minit2i-webgpu-v1";
const FILES=[{name:"minit2i.onnx",bytes:2.34*1024*1024},{name:"minit2i.onnx.data",bytes:310*1024*1024},{name:"vocab.json",bytes:1.14*1024*1024}];
const TOTAL_BYTES=314*1024*1024,SIZE=512,PIXELS=SIZE*SIZE,VALUES=PIXELS*3;
const IS_APPLE_MOBILE=/iPhone|iPad|iPod/i.test(self.navigator.userAgent||"");
ort.env.wasm.wasmPaths={wasm:new URL("../ort/ort-wasm-simd-threaded.jsep.wasm",import.meta.url).href,mjs:new URL("../ort/ort-wasm-simd-threaded.jsep.mjs",import.meta.url).href};
let session=null,tokenizer=null,busy=false;
function send(type,data={},transfer=[]){self.postMessage({type,...data},transfer);}
function progress(p,label){send("progress",{progress:Math.max(0,Math.min(100,p)),label});}
const url=name=>MODEL_BASE+name;
async function cachedResponse(name){const cache=await caches.open(CACHE_NAME);const r=await cache.match(url(name));if(!r)throw new Error("モデルファイルがありません: "+name);return r;}
async function cacheFile(file,doneBytes){
  const cache=await caches.open(CACHE_NAME),key=url(file.name),old=await cache.match(key);
  if(old){const n=Number(old.headers.get("content-length"))||file.bytes;progress((doneBytes+n)/TOTAL_BYTES*100,file.name+" は保存済みです");return n;}
  const response=await fetch(key,{mode:"cors",cache:"no-store"});
  if(!response.ok||!response.body)throw new Error("モデル取得に失敗しました ("+response.status+"): "+file.name);
  const expected=Number(response.headers.get("content-length"))||file.bytes,[storeStream,progressStream]=response.body.tee();
  const put=cache.put(key,new Response(storeStream,{status:response.status,statusText:response.statusText,headers:response.headers}));
  // Cache.put may reject before the progress reader completes. Attach a handler immediately.
  put.catch(()=>{});
  const reader=progressStream.getReader();
  let received=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;received+=value.byteLength;progress(Math.min(98,(doneBytes+Math.min(received,expected))/TOTAL_BYTES*100),file.name+" を取得中…");}await put;}
  catch(error){try{await put;}catch{}await cache.delete(key);throw error;}
  const saved=await cache.match(key);if(!saved)throw new Error("モデルを端末に保存できませんでした: "+file.name);
  const size=Number(saved.headers.get("content-length"))||received||expected;if(size<=0)throw new Error("空のモデルファイルです: "+file.name);return size;
}
async function ensureFiles(){
  if(!("caches" in self))throw new Error("このブラウザーではオフラインモデル保存を利用できません。");
  const estimate=await self.navigator.storage?.estimate?.().catch(()=>null);
  if(estimate?.quota&&estimate?.usage!=null&&estimate.quota-estimate.usage<380*1024*1024)throw new Error("モデル保存用の空き容量が不足しています。約400MB以上の空きを確保してください。");
  let done=0;for(const f of FILES)done+=await cacheFile(f,done);progress(100,"MiniT2Iモデルの保存が完了しました");
}
class T5Tokenizer{
  constructor(vocab){
    if(!Array.isArray(vocab)||vocab.length<1000)throw new Error("T5トークナイザーの語彙データが正しくありません。");
    this.pieces=new Map();let max=0,min=0;
    vocab.forEach((e,id)=>{if(id<3||!Array.isArray(e)||typeof e[0]!=="string"||typeof e[1]!=="number")return;const [p,s]=e;this.pieces.set(p,[id,s]);max=Math.max(max,p.length);min=Math.min(min,s);});
    this.maxPieceLength=max;this.unkScore=min-10;if(!this.pieces.size||!max)throw new Error("T5トークナイザーを読み込めませんでした。");
  }
  encode(text){const words=String(text).normalize("NFKC").split(/\s+/).filter(Boolean);const ids=words.flatMap(w=>this.encodeWord("▁"+w));ids.push(1);return ids;}
  encodePadded(text,length){let t=this.encode(text);if(t.length>length)t=[...t.slice(0,length-1),1];const ids=new BigInt64Array(length),mask=new BigInt64Array(length);t.forEach((x,i)=>{ids[i]=BigInt(x);mask[i]=1n;});return {ids,mask};}
  encodeWord(word){
    const n=word.length,best=new Array(n+1).fill(-Infinity),back=new Array(n+1);best[0]=0;
    for(let i=0;i<n;i++){if(best[i]===-Infinity)continue;let single=false;
      for(let len=1;len<=this.maxPieceLength&&i+len<=n;len++){const e=this.pieces.get(word.slice(i,i+len));if(!e)continue;if(len===1)single=true;const score=best[i]+e[1];if(score>best[i+len]){best[i+len]=score;back[i+len]=[i,e[0]];}}
      if(!single&&best[i]+this.unkScore>best[i+1]){best[i+1]=best[i]+this.unkScore;back[i+1]=[i,2];}
    }
    const out=[];for(let j=n;j>0;j=back[j][0])out.push(back[j][1]);out.reverse();return out.filter((id,k)=>!(id===2&&out[k-1]===2));
  }
}
async function loadSession(){
  if(session&&tokenizer)return;progress(96,"WebGPUモデルをメモリに展開中…");
  const [g,w,v]=await Promise.all([cachedResponse("minit2i.onnx"),cachedResponse("minit2i.onnx.data"),cachedResponse("vocab.json")]);
  const [graphBytes,weightsBlob,vocab]=await Promise.all([g.arrayBuffer(),w.blob(),v.json()]);
  const tok=new T5Tokenizer(vocab);
  const s=await ort.InferenceSession.create(graphBytes,{executionProviders:["webgpu"],graphOptimizationLevel:"all",executionMode:"sequential",enableMemPattern:false,externalData:[{path:"minit2i.onnx.data",data:weightsBlob}]});
  tokenizer=tok;session=s;
}
async function ensureReady(){
  if(session&&tokenizer)return;if(!self.navigator.gpu)throw new Error("このブラウザーではWebGPUを利用できません。対応するChromeまたはEdgeで開いてください。");
  const adapter=await self.navigator.gpu.requestAdapter({powerPreference:IS_APPLE_MOBILE?"low-power":"high-performance"});if(!adapter)throw new Error("利用できるGPUアダプターが見つかりません。");
  if(!adapter.features.has("shader-f16"))throw new Error("このGPUはMiniT2Iに必要なFP16シェーダーに対応していません。");
  await ensureFiles();await loadSession();
}
function makeNoise(n){const a=new Float32Array(n);let i=0;while(i<n){const u=Math.max(Math.random(),1e-7),v=Math.random(),m=Math.sqrt(-2*Math.log(u))*2;a[i++]=m*Math.cos(2*Math.PI*v);if(i<n)a[i++]=m*Math.sin(2*Math.PI*v);}return a;}
function halfFloat(h){const s=(h&0x8000)?-1:1,e=(h>>>10)&31,m=h&1023;if(e===0)return s*Math.pow(2,-14)*(m/1024);if(e===31)return m?NaN:s*Infinity;return s*Math.pow(2,e-15)*(1+m/1024);}
async function generate(prompt){
  if(busy)throw new Error("すでに画像を生成しています。");busy=true;
  try{
    await ensureReady();if(typeof prompt!=="string"||!prompt.trim())throw new Error("画像の説明を入力してください。");
    progress(5,"プロンプトを解析中…");const t=tokenizer.encodePadded(prompt,256);
    const feeds={input_ids:new ort.Tensor("int64",t.ids,[1,256]),attention_mask:new ort.Tensor("int64",t.mask,[1,256]),noise:new ort.Tensor("float32",makeNoise(VALUES),[1,3,SIZE,SIZE])};
    progress(10,"MiniT2I · 4ステップ生成中…");const started=performance.now(),outputs=await session.run(feeds),image=outputs.image||outputs[session.outputNames[0]];
    if(!image?.data||image.data.length!==VALUES)throw new Error("MiniT2Iの出力サイズが想定と異なります。");
    const rgba=new Uint8ClampedArray(PIXELS*4),half=image.type==="float16";
    for(let i=0;i<PIXELS;i++){const r=half?halfFloat(image.data[i]):Number(image.data[i]),g=half?halfFloat(image.data[PIXELS+i]):Number(image.data[PIXELS+i]),b=half?halfFloat(image.data[2*PIXELS+i]):Number(image.data[2*PIXELS+i]);
      rgba[4*i]=Math.round(Math.max(-1,Math.min(1,r))*127.5+128);rgba[4*i+1]=Math.round(Math.max(-1,Math.min(1,g))*127.5+128);rgba[4*i+2]=Math.round(Math.max(-1,Math.min(1,b))*127.5+128);rgba[4*i+3]=255;}
    progress(100,"生成完了 · "+((performance.now()-started)/1000).toFixed(2)+"秒");return rgba.buffer;
  }finally{busy=false;}
}
self.addEventListener("message",async e=>{
  const {id,type,prompt}=e.data||{};
  try{
    if(type==="prepare"){await ensureReady();send("done",{id,ready:true});}
    else if(type==="generate"){const pixels=await generate(prompt);send("done",{id,pixels},[pixels]);}
    else if(type==="release"){if(session){await session.release();session=null;}tokenizer=null;send("done",{id,released:true});}
    else if(type==="clear"){if(session){await session.release();session=null;}tokenizer=null;await caches.delete(CACHE_NAME);send("done",{id,cleared:true});}
  }catch(error){send("error",{id,message:error?.message||String(error)});}
});
