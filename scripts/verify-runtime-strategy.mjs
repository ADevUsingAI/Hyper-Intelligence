import { readFileSync } from "node:fs";
const main=readFileSync(new URL("../src/main.js",import.meta.url),"utf8");
const ios=readFileSync(new URL("../src/nanodiffuser-worker.js",import.meta.url),"utf8");
const mini=readFileSync(new URL("../src/minit2i-worker.js",import.meta.url),"utf8");
const sw=readFileSync(new URL("../public/sw.js",import.meta.url),"utf8");
const failures=[];
const check=(label,ok)=>{if(!ok)failures.push(label);};

const initStart=main.indexOf("async function init()");
const initEnd=main.indexOf("init()",initStart + 20);
const init=main.slice(initStart,initEnd < 0 ? undefined : initEnd);
check("iPhone init selects NanoDiffuser before any GPU probe",
  /if \(isIOSBrowser\(\)\) \{[\s\S]*?engineMode = "nano";[\s\S]*?\} else \{\s*const gpu = await detectGpu\(\);/.test(init));
check("GPU detector explicitly excludes iOS Safari",
  main.includes('if (isIOSBrowser()) return {ok:false,reason:"iOS SafariではWebGPUを使わず、WASM CPUを使用します。"};'));
check("MiniT2I client explicitly rejects iOS Safari",
  main.includes('if (isIOSBrowser()) throw new Error("iPhone/iPad SafariではWebGPUモデルを使用しません。");'));
check("iPhone/iPad image generation uses NanoDiffuser",
  /if \(engineMode === "nano"\) \{[\s\S]*?getNanoClient\(\)/.test(main));
check("NanoDiffuser uses ONNX Runtime WASM CPU only",ios.includes('executionProviders:["wasm"]')&&!ios.includes('executionProviders:["webgpu"]'));
check("NanoDiffuser runs one WASM thread",ios.includes("ort.env.wasm.numThreads = 1;"));
check("MiniT2I remains a non-iOS WebGPU model",mini.includes('from "onnxruntime-web/webgpu"')&&mini.includes('executionProviders:["webgpu"]')&&main.includes("MiniT2I WebGPU"));
check("MiniT2I model revision is pinned",mini.includes("cfdc0d1ed60ac43d922b7ba8da4f365dd8579feb"));
check("Both model caches remain available for offline use",ios.includes("caches.open(CACHE_NAME)")&&ios.includes("cache.put(url")&&mini.includes("caches.open(CACHE_NAME)")&&mini.includes("cache.put(key"));
check("WebGPU JSEP runtime is not precached on iOS shell install",!sw.includes('BASE + "ort/ort-wasm-simd-threaded.jsep.wasm"')&&!sw.includes('BASE + "ort/ort-wasm-simd-threaded.jsep.mjs"'));
check("Optional ORT runtime files are cached when first requested",sw.includes('url.pathname.startsWith(BASE + "ort/")'));
if(failures.length){console.error("Runtime strategy verification failed:\n - "+failures.join("\n - "));process.exitCode=1;}
else console.log("Runtime strategy verification passed (iOS WASM CPU only; MiniT2I WebGPU desktop only).");
