import { readFileSync } from "node:fs";
const main=readFileSync(new URL("../src/main.js",import.meta.url),"utf8");
const ios=readFileSync(new URL("../src/nanodiffuser-worker.js",import.meta.url),"utf8");
const mini=readFileSync(new URL("../src/minit2i-worker.js",import.meta.url),"utf8");
const failures=[];
const check=(label,ok)=>{if(!ok)failures.push(label);};
check("Old large-model import removed",!main.includes('import("web-txt2img")')&&!main.includes("janus-pro-1b"));
check("Desktop loads MiniT2I client",main.includes('import("./minit2i-client.js")'));
check("iOS keeps NanoDiffuser CPU inference",main.includes("prepareNanoDiffuser")&&main.includes("engine.generate(prompt"));
check("iOS worker uses WASM CPU only",ios.includes('executionProviders:["wasm"]'));
check("iOS worker does not use WebGPU",!ios.includes('executionProviders:["webgpu"]'));
check("iOS model is cached for offline use",ios.includes("caches.open(CACHE_NAME)")&&ios.includes("cache.put(url"));
check("MiniT2I uses ONNX Runtime WebGPU",mini.includes('from "onnxruntime-web/webgpu"')&&mini.includes('executionProviders:["webgpu"]'));
check("MiniT2I model revision is pinned",mini.includes("cfdc0d1ed60ac43d922b7ba8da4f365dd8579feb"));
check("MiniT2I uses T5 256-token encoding",mini.includes("class T5Tokenizer")&&mini.includes("encodePadded(prompt,256)"));
check("MiniT2I model is cached for offline use",mini.includes("caches.open(CACHE_NAME)")&&mini.includes("cache.put(key"));
if(failures.length){console.error("Runtime strategy verification failed:\n - "+failures.join("\n - "));process.exitCode=1;}
else console.log("Runtime strategy verification passed (iPhone NanoDiffuser CPU + desktop MiniT2I WebGPU).");
