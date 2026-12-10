import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
const pkg = JSON.parse(await readFile("package.json","utf8"));
const main = await readFile("src/main.js","utf8");
const worker = await readFile("src/nanodiffuser-worker.js","utf8");
const client = await readFile("src/nanodiffuser-client.js","utf8");
const copyScript = await readFile("scripts/copy-ort-wasm.mjs","utf8");
const failures = [];
const check = (label,ok) => { if(!ok) failures.push(label); };
check("ONNX Runtime Web must be pinned",pkg.dependencies?.["onnxruntime-web"]==="1.31.1");
check("iOS must use the NanoDiffuser PWA engine",main.includes("prepareNanoDiffuser") && main.includes("engine.generate(prompt"));
check("Native WKWebView bridge must be absent from runtime",!main.includes("playgroundNative") && !main.includes("beginNativeGeneration"));
check("Model must be pinned to a fixed revision",worker.includes("/resolve/857a783/int8/"));
check("Model must use ONNX Runtime WASM CPU",worker.includes('executionProviders:["wasm"]'));
check("Model download must be stored in Cache API",worker.includes("caches.open(CACHE_NAME)") && worker.includes("cache.put(url"));
check("External ONNX weights must be passed explicitly",worker.includes("externalData:[{path:dataName,data:weightsBlob}]"));
check("Model must decode to 512x512 RGB and use one scheduler step",worker.includes("pixels.length !== 3*512*512") && worker.includes("sampleCoefficient") && worker.includes("const result = await unetSession.run(feeds)"));
check("Worker must offload inference from the UI thread",client.includes("new Worker(new URL(\"./nanodiffuser-worker.js\""));
check("iOS must use the packaged SIMD WASM binary",copyScript.includes("ort-wasm-simd-threaded.wasm"));
check("iOS must use the packaged SIMD WASM loader",copyScript.includes("ort-wasm-simd-threaded.mjs"));

check("WASM binary and module URLs must be explicit",worker.includes('wasm: new URL("../ort/ort-wasm-simd-threaded.wasm", import.meta.url).href') && worker.includes('mjs: new URL("../ort/ort-wasm-simd-threaded.mjs", import.meta.url).href'));
check("Cached model shards must not be materialized as JS Blobs during size checks",worker.includes('const bytes = Number(existing.headers.get("content-length")) || 0;') && !worker.includes('const blob = await existing.blob();'));
check("CLIP BPE merge ranks must be reused across prompts",worker.includes("let tokenizerRanks = null;") && worker.includes("tokenizerRanks || (tokenizerRanks = new Map("));
check("TextEncoder must be reused",worker.includes("const textEncoder = new TextEncoder();") && worker.includes("textEncoder.encode(piece)"));
if(failures.length){console.error("NanoDiffuser verification failed:\n - "+failures.join("\n - "));process.exitCode=1;}
else console.log("NanoDiffuser PWA architecture verification passed.");
