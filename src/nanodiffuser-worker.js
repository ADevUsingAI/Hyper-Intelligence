import * as ort from "onnxruntime-web/wasm";

const MODEL_REPO = "https://huggingface.co/utkucoban/NanoDiffuser-iOS/resolve/857a783/int8/";
const CACHE_NAME = "playground-nanodiffuser-int8-v1";
const FILES = [
  "manifest.json",
  "text_encoder.onnx", "text_encoder.onnx.data",
  "unet.onnx", "unet.onnx.data",
  "decoder.onnx", "decoder.onnx.data",
  "tokenizer.json", "tokenizer_config.json"
];
const TOTAL_BYTES = 474881530;
const MANIFEST_BYTES = 1200;
const SCHEDULER = {
  timestep: 999,
  initNoiseSigma: 1,
  modelInputScale: 1,
  sampleCoefficient: 14.642590522766113,
  outputCoefficient: -14.579278945922852
};
ort.env.wasm.numThreads = 1;
ort.env.wasm.proxy = false;
// Resolve both runtime assets explicitly from this worker's deployed URL.
 // This avoids the browser guessing a module URL from the main bundle path.
ort.env.wasm.wasmPaths = {
  wasm: new URL("../ort/ort-wasm-simd-threaded.wasm", import.meta.url).href,
  mjs: new URL("../ort/ort-wasm-simd-threaded.mjs", import.meta.url).href
};

let busy = false;
let tokenizerData = null;
let tokenizerRanks = null;
const textEncoder = new TextEncoder();

function send(type, data = {}, transfer = []) { self.postMessage({type, ...data}, transfer); }
function progress(pct, label) { send("progress", {progress:Math.max(0,Math.min(100,pct)),label}); }
function modelUrl(file) { return MODEL_REPO + file; }
async function cachedFile(file) {
  const cache = await caches.open(CACHE_NAME);
  const url = modelUrl(file);
  let response = await cache.match(url);
  if (!response) throw new Error("モデルファイルがまだ保存されていません: " + file);
  return response;
}
async function downloadFile(file, doneBytes, totalBytes) {
  const cache = await caches.open(CACHE_NAME);
  const url = modelUrl(file);
  const existing = await cache.match(url);
  if (existing) {
    // Response.blob() materializes large model shards in JS memory. Read only
    // the stored Content-Length metadata; ONNX Runtime consumes the cached
    // response later, one graph at a time.
    const bytes = Number(existing.headers.get("content-length")) || 0;
    if (file === "manifest.json" || bytes > 0) return {bytes};
    await cache.delete(url);
  }
  const response = await fetch(url, {mode:"cors",cache:"no-store"});
  if (!response.ok || !response.body) throw new Error("モデル取得に失敗しました (" + response.status + "): " + file);
  const [cacheStream, progressStream] = response.body.tee();
  const putPromise = cache.put(url, new Response(cacheStream, {status:response.status,statusText:response.statusText,headers:response.headers}));
  const reader = progressStream.getReader();
  let received = 0;
  const expected = Number(response.headers.get("content-length")) || 0;
  while (true) {
    const {done,value} = await reader.read();
    if (done) break;
    received += value.byteLength;
    const ratio = expected ? received / expected : 0;
    progress((doneBytes + Math.min(received,expected || received)) / totalBytes * 100, file + " を取得中…");
    if (ratio > 1.001) throw new Error("ダウンロードサイズが不正です: " + file);
  }
  await putPromise;
  const stored = await cache.match(url);
  if (!stored) throw new Error("モデルを端末に保存できませんでした: " + file);
  const bytes = Number(stored.headers.get("content-length")) || received;
  if (bytes <= 0) throw new Error("空のモデルファイルです: " + file);
  return {bytes};
}
async function ensureModel() {
  if (!("caches" in self)) throw new Error("このSafariではオフラインモデル保存を利用できません。");
  const cache = await caches.open(CACHE_NAME);
  let manifestResponse = await cache.match(modelUrl("manifest.json"));
  if (!manifestResponse) {
    progress(0,"モデル情報を取得中…");
    const response = await fetch(modelUrl("manifest.json"), {mode:"cors",cache:"no-store"});
    if (!response.ok) throw new Error("モデル情報を取得できませんでした。");
    await cache.put(modelUrl("manifest.json"),response.clone());
    manifestResponse = response;
  }
  const manifest = await manifestResponse.json();
  if (manifest.format !== "nanodiffuser-ios-v1" || manifest.width !== 512 || manifest.height !== 512 ||
      manifest.bytes !== TOTAL_BYTES || manifest.quality !== "int8-test") {
    throw new Error("モデルの仕様が想定と一致しません。安全のため読み込みを中止しました。");
  }
  const estimate = await navigator.storage?.estimate?.().catch(()=>null);
  if (estimate?.quota && estimate?.usage != null && estimate.quota-estimate.usage < 620*1024*1024) {
    throw new Error("モデル保存用の空き容量が不足しています。少なくとも約620MBの空きを確保してください。");
  }
  if (navigator.storage?.persist) { try { await navigator.storage.persist(); } catch {} }
  const sizes = new Map();
  let done = 0;
  for (const file of FILES) {
    if (file === "manifest.json") { sizes.set(file,MANIFEST_BYTES); done += MANIFEST_BYTES; continue; }
    const result = await downloadFile(file,done,TOTAL_BYTES);
    sizes.set(file,result.bytes);
    done += result.bytes;
  }
  const downloaded = [...sizes.entries()].filter(([name])=>name!=="manifest.json").reduce((sum,[,size])=>sum+size,0);
  if (Math.abs(downloaded - (TOTAL_BYTES - MANIFEST_BYTES)) > 8*1024*1024) {
    throw new Error("モデルの合計サイズが配布元の仕様と一致しません。再ダウンロードしてください。");
  }
  progress(100,"オフラインモデルの保存が完了しました");
  return manifest;
}
async function loadTokenizer() {
  if (tokenizerData) return tokenizerData;
  const response = await cachedFile("tokenizer.json");
  tokenizerData = await response.json();
  if (!tokenizerData.model?.vocab || !Array.isArray(tokenizerData.model?.merges)) {
    throw new Error("CLIPトークナイザーの形式が正しくありません。");
  }
  return tokenizerData;
}
function makeByteEncoder() {
  const bytes = [];
  for (let i=33;i<=126;i++) bytes.push(i);
  for (let i=161;i<=172;i++) bytes.push(i);
  for (let i=174;i<=255;i++) bytes.push(i);
  const codepoints = [...bytes];
  let extra = 0;
  for (let b=0;b<256;b++) if (!bytes.includes(b)) { bytes.push(b); codepoints.push(256+extra++); }
  return new Map(bytes.map((b,i)=>[b,String.fromCodePoint(codepoints[i])]));
}
const BYTE_ENCODER = makeByteEncoder();
const CLIP_PATTERN = /<\|startoftext\|>|<\|endoftext\|>|'s|'t|'re|'ve|'m|'ll|'d|[\p{L}]+|[\p{N}]|[^\s\p{L}\p{N}]+/giu;
function clipEncode(text, json) {
  const vocab = json.model.vocab;
  const ranks = tokenizerRanks || (tokenizerRanks = new Map(
    json.model.merges.map((merge,index)=>[Array.isArray(merge)?merge.join(" "):merge,index])
  ));
  const bos = vocab["<|startoftext|>"] ?? 49406;
  const eos = vocab["<|endoftext|>"] ?? 49407;
  const result = [bos];
  const pieces = String(text).normalize("NFKC").toLowerCase().match(CLIP_PATTERN) || [];
  for (const piece of pieces) {
    const encoded = Array.from(textEncoder.encode(piece),byte=>BYTE_ENCODER.get(byte)).join("");
    let symbols = Array.from(encoded);
    if (symbols.length) symbols[symbols.length-1] += "</w>";
    while (symbols.length > 1) {
      let bestRank = Infinity, bestPair = null;
      for (let i=0;i<symbols.length-1;i++) {
        const pair = symbols[i] + " " + symbols[i+1];
        const rank = ranks.get(pair);
        if (rank != null && rank < bestRank) { bestRank=rank;bestPair=pair; }
      }
      if (!bestPair) break;
      const [left,right] = bestPair.split(" ");
      const merged = [];
      for (let i=0;i<symbols.length;i++) {
        if (i<symbols.length-1 && symbols[i]===left && symbols[i+1]===right) { merged.push(left+right);i++; }
        else merged.push(symbols[i]);
      }
      symbols = merged;
    }
    for (const token of symbols) {
      const id = vocab[token];
      if (id == null) throw new Error("プロンプトをトークン化できませんでした。");
      result.push(id);
    }
  }
  result.push(eos);
  if (result.length > 77) result.length = 77;
  while (result.length < 77) result.push(eos);
  return result;
}
function floatToHalf(value) {
  const f = new Float32Array(1); const u = new Uint32Array(f.buffer);
  f[0] = value;
  const x = u[0], sign = (x >>> 16) & 0x8000;
  let mantissa = x & 0x7fffff;
  let exponent = (x >>> 23) & 0xff;
  if (exponent === 255) return sign | (mantissa ? 0x7e00 : 0x7c00);
  exponent = exponent - 127 + 15;
  if (exponent >= 31) return sign | 0x7c00;
  if (exponent <= 0) {
    if (exponent < -10) return sign;
    mantissa = (mantissa | 0x800000) >>> (1-exponent);
    return sign | ((mantissa + 0x1000) >>> 13);
  }
  return sign | (exponent << 10) | ((mantissa + 0x1000) >>> 13);
}
function halfToFloat(h) {
  const sign = (h & 0x8000) ? -1 : 1, exp=(h>>>10)&31, mant=h&1023;
  if (exp===0) return sign * Math.pow(2,-14) * (mant/1024);
  if (exp===31) return mant ? NaN : sign*Infinity;
  return sign * Math.pow(2,exp-15) * (1+mant/1024);
}
function convertFloatArray(values,type) {
  if (type === "float16") return Uint16Array.from(values,floatToHalf);
  return Float32Array.from(values);
}
function tensorFor(type,data,dims) {
  if (type === "int64") return new ort.Tensor("int64",BigInt64Array.from(data,x=>BigInt(x)),dims);
  if (type === "int32") return new ort.Tensor("int32",Int32Array.from(data),dims);
  if (type === "float16") return new ort.Tensor("float16",convertFloatArray(data,"float16"),dims);
  return new ort.Tensor("float32",Float32Array.from(data),dims);
}
function metadataType(session,name) {
  const i=session.inputNames.indexOf(name);
  return session.inputMetadata?.[i]?.type || "float32";
}
function gaussianNoise(seed,count) {
  let state = seed >>> 0 || 0x6d2b79f5;
  const random = () => { state ^= state << 13;state ^= state >>> 17;state ^= state << 5;return (state>>>0)/4294967296; };
  const out = new Float32Array(count);
  for(let i=0;i<count;i+=2){
    const u=Math.max(random(),1e-7),v=random();
    const mag=Math.sqrt(-2*Math.log(u));
    out[i]=mag*Math.cos(2*Math.PI*v);
    if(i+1<count)out[i+1]=mag*Math.sin(2*Math.PI*v);
  }
  return out;
}
async function openSession(graphName,dataName) {
  const graph = await cachedFile(graphName);
  const weights = await cachedFile(dataName);
  const graphBytes = await graph.arrayBuffer();
  const weightsBlob = await weights.blob();
  return ort.InferenceSession.create(graphBytes,{
    executionProviders:["wasm"],
    graphOptimizationLevel:"all",
    executionMode:"sequential",
    intraOpNumThreads:1,
    interOpNumThreads:1,
    enableMemPattern:false,
    externalData:[{path:dataName,data:weightsBlob}]
  });
}
function getOutput(session,results) { return results[session.outputNames[0]]; }
async function validateModelSessions() {
  const models = [
    ["text_encoder.onnx","text_encoder.onnx.data","テキストモデルを確認中…"],
    ["unet.onnx","unet.onnx.data","画像生成モデルを確認中…"],
    ["decoder.onnx","decoder.onnx.data","画像デコーダーを確認中…"]
  ];
  for (let i=0;i<models.length;i++) {
    const [graph,data,label] = models[i];
    progress(96 + i,label);
    const session = await openSession(graph,data);
    await session.release();
  }
}
async function generate(prompt) {
  if (busy) throw new Error("すでに画像を生成しています。");
  busy = true;
  try {
    const tokenizer = await loadTokenizer();
    const ids = clipEncode(prompt,tokenizer);
    progress(4,"文章を解析中…");
    const textSession = await openSession("text_encoder.onnx","text_encoder.onnx.data");
    let embeddings;
    try {
      const inputName = textSession.inputNames.find(n=>/input_ids/i.test(n)) || textSession.inputNames[0];
      const type = metadataType(textSession,inputName);
      const result = await textSession.run({[inputName]:tensorFor(type,ids,[1,77])});
      const output = getOutput(textSession,result);
      embeddings = Float32Array.from(output.data,(v)=>output.type==="float16"?halfToFloat(v):Number(v));
    } finally { await textSession.release(); }
    progress(20,"テキストエンコーダー完了…");
    const latent = gaussianNoise((Date.now() ^ Math.floor(Math.random()*0xffffffff))>>>0,4*64*64);
    const unetSession = await openSession("unet.onnx","unet.onnx.data");
    let denoised;
    try {
      const feeds = {};
      for (let i=0;i<unetSession.inputNames.length;i++) {
        const name = unetSession.inputNames[i];
        const lower = name.toLowerCase();
        const type = metadataType(unetSession,name);
        if (/sample|latent|noise/i.test(lower)) feeds[name]=tensorFor(type,latent,[1,4,64,64]);
        else if (/timestep|time_step/i.test(lower)) feeds[name]=tensorFor(type,[SCHEDULER.timestep],[1]);
        else if (/encoder|hidden|text/i.test(lower)) feeds[name]=tensorFor(type,embeddings,[1,77,768]);
        else throw new Error("未対応のU-Net入力です: "+name);
      }
      const result = await unetSession.run(feeds);
      const output = getOutput(unetSession,result);
      const noisePrediction = Float32Array.from(output.data,v=>output.type==="float16"?halfToFloat(v):Number(v));
      if (noisePrediction.length !== latent.length) throw new Error("U-Netの出力サイズが想定と異なります。");
      denoised = new Float32Array(latent.length);
      for(let i=0;i<latent.length;i++){
        const initial = latent[i] * SCHEDULER.initNoiseSigma * SCHEDULER.modelInputScale;
        denoised[i] = SCHEDULER.sampleCoefficient * initial + SCHEDULER.outputCoefficient * noisePrediction[i];
      }
    } finally { await unetSession.release(); }
    progress(65,"画像デコーダーを実行中…");
    const decoderSession = await openSession("decoder.onnx","decoder.onnx.data");
    let pixels;
    try {
      const inputName = decoderSession.inputNames[0];
      const type = metadataType(decoderSession,inputName);
      const result = await decoderSession.run({[inputName]:tensorFor(type,denoised,[1,4,64,64])});
      const output = getOutput(decoderSession,result);
      pixels = Float32Array.from(output.data,v=>output.type==="float16"?halfToFloat(v):Number(v));
    } finally { await decoderSession.release(); }
    if (pixels.length !== 3*512*512) throw new Error("デコーダーの出力サイズが想定と異なります。");
    const rgba = new Uint8ClampedArray(512*512*4);
    for(let i=0;i<512*512;i++){
      rgba[i*4]=Math.max(0,Math.min(255,Math.round(pixels[i]*255)));
      rgba[i*4+1]=Math.max(0,Math.min(255,Math.round(pixels[512*512+i]*255)));
      rgba[i*4+2]=Math.max(0,Math.min(255,Math.round(pixels[2*512*512+i]*255)));
      rgba[i*4+3]=255;
    }
    progress(100,"画像生成が完了しました");
    return rgba.buffer;
  } finally { busy = false; }
}
self.addEventListener("message",async event=>{
  const {id,type,prompt} = event.data || {};
  if(type==="prepare"){
    try {
      await ensureModel();
      await validateModelSessions();
      send("done",{id,ready:true});
    }
    catch(error){ send("error",{id,message:error?.message||String(error)}); }
  } else if(type==="generate"){
    try {
      await ensureModel();
      const pixels = await generate(prompt);
      send("done",{id,pixels},[pixels]);
    } catch(error){ send("error",{id,message:error?.message||String(error)}); }
  } else if(type==="clear"){
    try { await caches.delete(CACHE_NAME);tokenizerData=null;tokenizerRanks=null;send("done",{id,cleared:true}); }
    catch(error){ send("error",{id,message:error?.message||String(error)}); }
  }
});
