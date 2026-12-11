import * as ort from "onnxruntime-web/wasm";

const MODEL_REVISION = "857a783";
const MODEL_REPO = "https://huggingface.co/utkucoban/NanoDiffuser-iOS/resolve/" + MODEL_REVISION + "/int8/";
// v2 intentionally discards incomplete downloads from the earlier prototype.
const CACHE_NAME = "playground-nanodiffuser-int8-v2";
const FILES = [
  "text_encoder.onnx", "text_encoder.onnx.data",
  "unet.onnx", "unet.onnx.data",
  "decoder.onnx", "decoder.onnx.data",
  "tokenizer.json", "tokenizer_config.json"
];
// Exact aggregate asset byte count published by int8/manifest.json at 857a783.
const TOTAL_BYTES = 474881530;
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
function metadataUrl(file) {
  return new URL("../__playground_model_meta__/" + encodeURIComponent(file), self.location.href).href;
}
function wait(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}
async function downloadFileOnce(file, doneBytes, totalBytes) {
  const cache = await caches.open(CACHE_NAME);
  const url = modelUrl(file);
  const metaKey = metadataUrl(file);
  const existing = await cache.match(url);
  const oldMeta = await cache.match(metaKey);

  // Cache.put resolves only after the complete response has been written.
  // Store a tiny sidecar with the actual streamed byte count so a later launch
  // can trust complete entries without materializing 475 MB in JS memory.
  if (existing && oldMeta) {
    try {
      const meta = await oldMeta.json();
      if (meta.file === file && meta.revision === MODEL_REVISION && Number(meta.bytes) > 0) {
        return {bytes:Number(meta.bytes),cached:true};
      }
    } catch {}
  }
  if (existing) await cache.delete(url);
  if (oldMeta) await cache.delete(metaKey);

  const response = await fetch(url, {mode:"cors",cache:"no-store",credentials:"omit"});
  if (!response.ok || !response.body || response.type === "opaque") {
    throw new Error("モデル取得に失敗しました (HTTP " + response.status + "): " + file);
  }
  const expected = Number(response.headers.get("content-length")) || 0;
  const [cacheStream, progressStream] = response.body.tee();
  const putPromise = cache.put(url, new Response(cacheStream, {
    status:response.status,
    statusText:response.statusText,
    headers:response.headers
  }));
  putPromise.catch(()=>{});
  const reader = progressStream.getReader();
  let received = 0;
  try {
    while (true) {
      const {done,value} = await reader.read();
      if (done) break;
      received += value.byteLength;
      if (expected && received > expected) throw new Error("モデルファイルのサイズが不正です: " + file);
      const ratioBytes = Math.min(received, expected || received);
      progress((doneBytes + ratioBytes) / totalBytes * 100, file + " を取得中…");
    }
    await putPromise;
    if (expected && received !== expected) {
      throw new Error("モデルファイルが途中で切れています: " + file + " (" + received + "/" + expected + " bytes)");
    }
    const stored = await cache.match(url);
    if (!stored || received <= 0) throw new Error("モデルを端末に完全保存できませんでした: " + file);
    const metadata = {file,revision:MODEL_REVISION,bytes:received};
    await cache.put(metaKey, new Response(JSON.stringify(metadata), {
      headers:{"content-type":"application/json"}
    }));
    return {bytes:received,cached:false};
  } catch (error) {
    try { await reader.cancel(error); } catch {}
    try { await putPromise; } catch {}
    await cache.delete(url);
    await cache.delete(metaKey);
    throw error;
  }
}
async function downloadFile(file, doneBytes, totalBytes) {
  let lastError = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      return await downloadFileOnce(file,doneBytes,totalBytes);
    } catch (error) {
      lastError = error;
      const message = String(error?.message || error);
      const permanent = /HTTP 4\d\d/.test(message) && !/HTTP (408|429)/.test(message);
      const quota = /quota|QuotaExceeded|storage/i.test(message);
      if (permanent || quota || attempt === 3) break;
      progress((doneBytes / totalBytes) * 100, file + " の取得に失敗 · " + (attempt + 1) + "/3 回目を再試行中…");
      await wait(800 * attempt);
    }
  }
  throw new Error(file + " の取得に失敗しました。3回再試行しましたが完了しませんでした。通信と空き容量を確認してください。詳細: " + String(lastError?.message || lastError || "unknown error"));
}
async function ensureModel() {
  if (!("caches" in self)) throw new Error("このSafariではオフラインモデル保存を利用できません。");
  // Remove the old cache once; it did not record complete-file metadata.
  await caches.delete("playground-nanodiffuser-int8-v1");
  const cache = await caches.open(CACHE_NAME);
  const estimate = await navigator.storage?.estimate?.().catch(()=>null);
  if (estimate?.quota && estimate?.usage != null && estimate.quota-estimate.usage < 620*1024*1024) {
    throw new Error("モデル保存用の空き容量が不足しています。少なくとも約620MBの空きを確保してください。");
  }
  if (navigator.storage?.persist) { try { await navigator.storage.persist(); } catch {} }
  let done = 0;
  for (const file of FILES) {
    const result = await downloadFile(file,done,TOTAL_BYTES);
    done += result.bytes;
  }
  if (done !== TOTAL_BYTES) {
    await caches.delete(CACHE_NAME);
    throw new Error("モデルの検証に失敗しました。取得した合計サイズが一致しません (" + done + "/" + TOTAL_BYTES + " bytes)。不完全なデータは削除しました。もう一度ダウンロードしてください。");
  }
  // Confirm every required file and its metadata exist before reporting ready.
  for (const file of FILES) {
    const saved = await cache.match(modelUrl(file));
    const meta = await cache.match(metadataUrl(file));
    if (!saved || !meta) {
      await caches.delete(CACHE_NAME);
      throw new Error("モデルファイルの保存確認に失敗しました: " + file + "。もう一度ダウンロードしてください。");
    }
  }
  progress(100,"モデルファイルの保存とサイズ検証が完了しました");
  return {ready:true};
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
    // Favor a smaller session-init footprint over aggressive CPU optimization.
    graphOptimizationLevel:"basic",
    executionMode:"sequential",
    intraOpNumThreads:1,
    interOpNumThreads:1,
    enableCpuMemArena:false,
    enableMemPattern:false,
    externalData:[{path:dataName,data:weightsBlob}]
  });
}
function getOutput(session,results) { return results[session.outputNames[0]]; }
async function generate(prompt) {
  if (busy) throw new Error("すでに画像を生成しています。");
  busy = true;
  let embeddings = null;
  let denoised = null;
  try {
    const tokenizer = await loadTokenizer();
    const ids = clipEncode(prompt,tokenizer);

    progress(4,"文章を解析中…");
    const textSession = await openSession("text_encoder.onnx","text_encoder.onnx.data");
    try {
      const inputName = textSession.inputNames.find(n=>/input_ids/i.test(n)) || textSession.inputNames[0];
      const type = metadataType(textSession,inputName);
      const result = await textSession.run({[inputName]:tensorFor(type,ids,[1,77])});
      const output = getOutput(textSession,result);
      embeddings = output.data instanceof Float32Array
        ? output.data
        : Float32Array.from(output.data,v=>output.type==="float16"?halfToFloat(v):Number(v));
    } finally {
      await textSession.release();
    }

    progress(20,"テキスト解析完了 · 画像を計算中…");
    const latent = gaussianNoise((Date.now() ^ Math.floor(Math.random()*0xffffffff))>>>0,4*64*64);
    const unetSession = await openSession("unet.onnx","unet.onnx.data");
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
      if (!output?.data || output.data.length !== latent.length) {
        throw new Error("U-Netの出力サイズが想定と異なります。");
      }
      const half = output.type === "float16";
      const values = output.data;
      denoised = new Float32Array(latent.length);
      for(let i=0;i<latent.length;i++){
        const prediction = half ? halfToFloat(values[i]) : Number(values[i]);
        const initial = latent[i] * SCHEDULER.initNoiseSigma * SCHEDULER.modelInputScale;
        denoised[i] = SCHEDULER.sampleCoefficient * initial + SCHEDULER.outputCoefficient * prediction;
      }
    } finally {
      await unetSession.release();
    }
    embeddings = null;

    progress(65,"画像デコーダーを実行中…");
    const decoderSession = await openSession("decoder.onnx","decoder.onnx.data");
    const rgba = new Uint8ClampedArray(512*512*4);
    try {
      const inputName = decoderSession.inputNames[0];
      const type = metadataType(decoderSession,inputName);
      const result = await decoderSession.run({[inputName]:tensorFor(type,denoised,[1,4,64,64])});
      const output = getOutput(decoderSession,result);
      if (!output?.data || output.data.length !== 3*512*512) {
        throw new Error("デコーダーの出力サイズが想定と異なります。");
      }
      const pixels = output.data;
      const half = output.type === "float16";
      const plane = 512*512;
      for(let i=0;i<plane;i++){
        const r = half ? halfToFloat(pixels[i]) : Number(pixels[i]);
        const g = half ? halfToFloat(pixels[plane+i]) : Number(pixels[plane+i]);
        const b = half ? halfToFloat(pixels[plane*2+i]) : Number(pixels[plane*2+i]);
        rgba[i*4]=Math.max(0,Math.min(255,Math.round(r*255)));
        rgba[i*4+1]=Math.max(0,Math.min(255,Math.round(g*255)));
        rgba[i*4+2]=Math.max(0,Math.min(255,Math.round(b*255)));
        rgba[i*4+3]=255;
      }
    } finally {
      await decoderSession.release();
    }
    denoised = null;
    progress(100,"画像生成が完了しました");
    return rgba.buffer;
  } finally {
    embeddings = null;
    denoised = null;
    busy = false;
  }
}
self.addEventListener("message",async event=>{
  const {id,type,prompt} = event.data || {};
  if(type==="prepare"){
    try {
      await ensureModel();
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
