import { mkdir, copyFile, access } from "node:fs/promises";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

// Resolve the package through its public "wasm" export. The individual
// .wasm/.mjs files are package assets, not exported Node subpaths.
const wasmEntry = require.resolve("onnxruntime-web/wasm");
const artifactDir = dirname(wasmEntry);
const wasmSource = join(artifactDir, "ort-wasm-simd.wasm");
const wasmModuleSource = join(artifactDir, "ort-wasm-simd.mjs");
const destinationDir = join(root, "..", "public", "ort");

await Promise.all([access(wasmSource), access(wasmModuleSource)]);
await mkdir(destinationDir, { recursive: true });
await Promise.all([
  copyFile(wasmSource, join(destinationDir, "ort-wasm-simd.wasm")),
  copyFile(wasmModuleSource, join(destinationDir, "ort-wasm-simd.mjs"))
]);

console.log("Copied matching ONNX Runtime WASM binary and module loader.");
