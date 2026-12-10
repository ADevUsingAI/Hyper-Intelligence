import { readFileSync } from "node:fs";
const main=readFileSync(new URL("../src/main.js",import.meta.url),"utf8");
const ios=readFileSync(new URL("../src/nanodiffuser-worker.js",import.meta.url),"utf8");
const mini=readFileSync(new URL("../src/minit2i-worker.js",import.meta.url),"utf8");
const failures=[];
const check=(label,ok)=>{if(!ok)failures.push(label);};
check("Old large-model import removed",!main.includes('import("web-txt2img")')&&!main.includes("janus-pro-1b"));
check("Both clients are available",main.includes('import("./minit2i-client.js")')&&main.includes('import("./nanodiffuser-client.js")'));
check("iPhone selects MiniT2I when WebGPU and shader-f16 are supported",main.includes('engineMode = "mini"')&&main.includes("gpu.ok && gpu.shaderF16"));
check("iPhone retains an explicit CPU fallback",main.includes('engineMode = "nano"')&&main.includes("switchToNanoFallback")&&main.includes("prepareNanoDiffuser"));
check("NanoDiffuser fallback uses WASM CPU only",ios.includes('executionProviders:["wasm"]')&&!ios.includes('executionProviders:["webgpu"]'));
check("MiniT2I uses ONNX Runtime WebGPU",mini.includes('from "onnxruntime-web/webgpu"')&&mini.includes('executionProviders:["webgpu"]'));
check("MiniT2I model revision is pinned",mini.includes("cfdc0d1ed60ac43d922b7ba8da4f365dd8579feb"));
check("MiniT2I uses T5 256-token encoding",mini.includes("class T5Tokenizer")&&mini.includes("encodePadded(prompt,256)"));
check("Both models are cached for offline use",ios.includes("caches.open(CACHE_NAME)")&&ios.includes("cache.put(url")&&mini.includes("caches.open(CACHE_NAME)")&&mini.includes("cache.put(key"));
check("WebGPU session can be released before CPU fallback",main.includes("engine.release?.()")&&mini.includes('type==="release"'));
if(failures.length){console.error("Runtime strategy verification failed:\n - "+failures.join("\n - "));process.exitCode=1;}
else console.log("Runtime strategy verification passed (iPhone MiniT2I WebGPU first, NanoDiffuser CPU fallback).");
