import { mkdir, copyFile, access, readdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

// Resolve the package's actual installed distribution directory.
const packageJson = require.resolve("onnxruntime-web/package.json");
const packageDir = dirname(packageJson);
const candidates = [
  join(packageDir, "dist"),
  packageDir
];
let artifactDir = null;
for (const dir of candidates) {
  try {
    const files = await readdir(dir);
    if (files.includes("ort-wasm-simd.wasm") && files.includes("ort-wasm-simd.mjs")) {
      artifactDir = dir;
      break;
    }
  } catch {}
}
if (!artifactDir) {
  throw new Error("ONNX Runtime Web SIMD WASM assets were not found in the installed package.");
}

const destinationDir = join(root, "..", "public", "ort");
await mkdir(destinationDir, { recursive: true });
await Promise.all([
  copyFile(join(artifactDir, "ort-wasm-simd.wasm"), join(destinationDir, "ort-wasm-simd.wasm")),
  copyFile(join(artifactDir, "ort-wasm-simd.mjs"), join(destinationDir, "ort-wasm-simd.mjs"))
]);
console.log("Copied matching ONNX Runtime WASM binary and module loader.");
