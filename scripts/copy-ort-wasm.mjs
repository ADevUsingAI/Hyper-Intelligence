import { mkdir, copyFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

// ONNX Runtime Web 1.31.1 needs both the WASM binary and its matching
// JavaScript module loader. Copy them from the exact same package build.
const wasmSource = require.resolve("onnxruntime-web/ort-wasm-simd-threaded.wasm");
const artifactDir = dirname(wasmSource);
const wasmModuleSource = join(artifactDir, "ort-wasm-simd-threaded.mjs");
const destinationDir = join(root, "..", "public", "ort");

await mkdir(destinationDir, { recursive: true });
await Promise.all([
  copyFile(wasmSource, join(destinationDir, "ort-wasm-simd-threaded.wasm")),
  copyFile(wasmModuleSource, join(destinationDir, "ort-wasm-simd-threaded.mjs"))
]);

console.log("Copied matching ONNX Runtime WASM binary and module loader.");
