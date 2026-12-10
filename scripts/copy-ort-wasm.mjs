import { mkdir, copyFile, access } from "node:fs/promises";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

// ONNX Runtime Web 1.31.1 ships the SIMD threaded runtime artifacts.
// Keep the binary and its matching loader from the same package release.
const runtimeEntry = require.resolve("onnxruntime-web/wasm");
const artifactDir = dirname(runtimeEntry);
const files = [
  "ort-wasm-simd-threaded.wasm",
  "ort-wasm-simd-threaded.mjs"
];
for (const file of files) await access(join(artifactDir, file));

const destinationDir = join(root, "..", "public", "ort");
await mkdir(destinationDir, { recursive: true });
await Promise.all(files.map(file =>
  copyFile(join(artifactDir, file), join(destinationDir, file))
));
console.log("Copied matching ONNX Runtime SIMD WASM artifacts.");
