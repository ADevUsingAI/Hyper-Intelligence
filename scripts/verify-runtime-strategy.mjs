import { readFileSync } from "node:fs";

const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
const worker = readFileSync(new URL("../src/nanodiffuser-worker.js", import.meta.url), "utf8");
const failures = [];
const check = (label, ok) => { if (!ok) failures.push(label); };
const lines = main.split("\n");
const getFunction = (start, end) => {
  const a = main.indexOf(start);
  const b = a < 0 ? -1 : main.indexOf(end, a + start.length);
  return a < 0 || b < 0 ? "" : main.slice(a, b);
};
check("web-txt2img must not be imported statically", !lines.some(line => line.trim().startsWith("import ") && line.includes('"web-txt2img"')));
check("desktop browser engine must remain dynamically imported", main.includes('import("web-txt2img")'));
check("iOS Safari must route to the offline PWA engine", main.includes("prepareNanoDiffuser") && main.includes("engine.generate(prompt"));
check("native bridge must not be present", !main.includes("playgroundNative") && !main.includes("window.PlaygroundNative"));
check("iOS worker must use WebAssembly CPU only", worker.includes('executionProviders:["wasm"]'));
check("iOS worker must not use WebGPU", !worker.includes('executionProviders:["webgpu"]'));
check("model files must remain cached for offline use", worker.includes("caches.open(CACHE_NAME)") && worker.includes("cache.put(url"));
if (failures.length) {
  console.error("Runtime strategy verification failed:");
  for (const failure of failures) console.error(" - " + failure);
  process.exitCode = 1;
} else {
  console.log("Runtime strategy verification passed (iOS PWA + local ONNX WASM CPU + offline model cache).");
}
