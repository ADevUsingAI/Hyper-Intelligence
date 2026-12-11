import { readFile } from "node:fs/promises";

const pkg = JSON.parse(await readFile("package.json","utf8"));
const main = await readFile("src/main.js","utf8");
const worker = await readFile("src/nanodiffuser-worker.js","utf8");
const client = await readFile("src/nanodiffuser-client.js","utf8");
const copyScript = await readFile("scripts/copy-ort-wasm.mjs","utf8");
const failures = [];
const check = (label,ok) => { if(!ok) failures.push(label); };

check("ONNX Runtime Web must be pinned",pkg.dependencies?.["onnxruntime-web"]==="1.31.1");
check("NanoDiffuser is the only iPhone engine",main.includes("prepareNanoDiffuser") && main.includes('engineMode = "nano"') && !main.includes("switchToNanoFallback") && main.includes("WASM CPUモード"));
check("iPhone startup bypasses WebGPU",main.includes("iOS SafariではWebGPUを使わず、WASM CPUを使用します。") && /if \(isIOSBrowser\(\)\) \{[\s\S]*?engineMode = "nano";/.test(main));
check("MiniT2I is explicitly blocked on iOS",main.includes('if (isIOSBrowser()) throw new Error("iPhone/iPad SafariではWebGPUモデルを使用しません。");'));
check("Native WKWebView bridge must be absent from runtime",!main.includes("playgroundNative") && !main.includes("beginNativeGeneration"));
check("Model must be pinned to a fixed revision",worker.includes('const MODEL_REVISION = "857a783";') && worker.includes(' + "/int8/"'));
check("Model must use ONNX Runtime WASM CPU only",worker.includes('executionProviders:["wasm"]') && !worker.includes('executionProviders:["webgpu"]'));
check("WASM must use one thread",worker.includes("ort.env.wasm.numThreads = 1;"));
check("CPU session must use memory-conservative options",worker.includes('graphOptimizationLevel:"basic"') && worker.includes("enableCpuMemArena:false") && worker.includes("enableMemPattern:false"));
check("Model download must be stored in Cache API",worker.includes("caches.open(CACHE_NAME)") && worker.includes("cache.put(url"));
check("Model download cache is versioned to discard incomplete old entries",worker.includes('playground-nanodiffuser-int8-v2'));
check("Model downloads retry transient failures three times",worker.includes("attempt <= 3")&&worker.includes("await wait(800 * attempt)"));
check("Complete model files receive durable metadata",worker.includes("metadataUrl(file)")&&worker.includes('revision:MODEL_REVISION,bytes:received'));
check("All model files are checked against the published aggregate size",worker.includes("done !== TOTAL_BYTES")&&worker.includes("474881530"));

check("External ONNX weights must be passed explicitly",worker.includes("externalData:[{path:dataName,data:weightsBlob}]"));
check("Model must decode to 512x512 RGB and use one scheduler step",worker.includes("output.data.length !== 3*512*512") && worker.includes("sampleCoefficient") && worker.includes("await unetSession.run(feeds)"));
check("U-Net output must not be copied into a second prediction array",!worker.includes("const noisePrediction = Float32Array.from(output.data"));
check("Decoder output must be converted directly to RGBA",worker.includes("const pixels = output.data;") && !worker.includes("pixels = Float32Array.from(output.data"));
check("Text, U-Net and decoder sessions are released sequentially",worker.includes("await textSession.release()") && worker.includes("await unetSession.release()") && worker.includes("await decoderSession.release()"));
check("Worker must offload inference from the UI thread",client.includes('new Worker(new URL("./nanodiffuser-worker.js"'));
check("iOS must use the packaged SIMD WASM binary",copyScript.includes("ort-wasm-simd-threaded.wasm"));
check("iOS must use the packaged SIMD WASM loader",copyScript.includes("ort-wasm-simd-threaded.mjs"));
check("WASM binary and module URLs must be explicit",worker.includes('wasm: new URL("../ort/ort-wasm-simd-threaded.wasm", import.meta.url).href') && worker.includes('mjs: new URL("../ort/ort-wasm-simd-threaded.mjs", import.meta.url).href'));
check("Cached model shards use saved byte metadata without Blob materialization",worker.includes("metadataUrl(file)") && worker.includes("const meta = await oldMeta.json();") && !worker.includes("existing.blob()"));
check("CLIP BPE merge ranks must be reused across prompts",worker.includes("let tokenizerRanks = null;") && worker.includes("tokenizerRanks || (tokenizerRanks = new Map("));
check("TextEncoder must be reused",worker.includes("const textEncoder = new TextEncoder();") && worker.includes("textEncoder.encode(piece)"));

if(failures.length){console.error("NanoDiffuser verification failed:\n - "+failures.join("\n - "));process.exitCode=1;}
else console.log("NanoDiffuser iPhone CPU / low-memory verification passed.");
