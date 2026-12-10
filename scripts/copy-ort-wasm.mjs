import { mkdir, copyFile, access } from "node:fs/promises";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const root=dirname(fileURLToPath(import.meta.url));
const require=createRequire(import.meta.url);
const wasmDir=dirname(require.resolve("onnxruntime-web/wasm"));
const webgpuDir=dirname(require.resolve("onnxruntime-web/webgpu"));
const artifacts=[
  {source:join(wasmDir,"ort-wasm-simd-threaded.wasm"),name:"ort-wasm-simd-threaded.wasm"},
  {source:join(wasmDir,"ort-wasm-simd-threaded.mjs"),name:"ort-wasm-simd-threaded.mjs"},
  {source:join(webgpuDir,"ort-wasm-simd-threaded.jsep.wasm"),name:"ort-wasm-simd-threaded.jsep.wasm"},
  {source:join(webgpuDir,"ort-wasm-simd-threaded.jsep.mjs"),name:"ort-wasm-simd-threaded.jsep.mjs"}
];
for(const artifact of artifacts)await access(artifact.source);
const destination=join(root,"..","public","ort");
await mkdir(destination,{recursive:true});
await Promise.all(artifacts.map(artifact=>copyFile(artifact.source,join(destination,artifact.name))));
console.log("Copied ONNX Runtime WASM CPU and WebGPU JSEP artifacts.");
