import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
const DIST = "dist";
const BASE = "/Image-Playground/";
function assert(condition, message) { if (!condition) throw new Error(message); }
async function exists(path) { try { await stat(path); return true; } catch { return false; } }
function localPath(urlValue) {
  const url = new URL(urlValue, "https://example.invalid");
  assert(url.pathname.startsWith(BASE), `Unexpected asset base path: ${url.pathname}`);
  return join(DIST, url.pathname.slice(BASE.length));
}
const html = await readFile(join(DIST, "index.html"), "utf8");
const manifest = JSON.parse(await readFile(join(DIST, "manifest.webmanifest"), "utf8"));
const links = [...html.matchAll(/<link\b[^>]*>/gi)].map(match => match[0]);
function hrefFor(rel) {
  const link = links.find(item => new RegExp(`rel=["']${rel}["']`, "i").test(item));
  assert(link, `Missing rel=${rel} link in built index.html`);
  const href = link.match(/href=["']([^"']+)["']/i)?.[1];
  assert(href, `Missing href for rel=${rel}`);
  return href;
}
const assetUrls = [hrefFor("icon"), hrefFor("apple-touch-icon"), ...manifest.icons.map(icon => icon.src)];
for (const url of assetUrls) {
  const file = localPath(url);
  assert(await exists(file), `PWA icon file not found: ${file}`);
}
const appleIcon = await readFile(localPath(hrefFor("apple-touch-icon")));
assert(appleIcon.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])), "Apple touch icon is not a PNG");
assert(appleIcon.readUInt32BE(16) === 180 && appleIcon.readUInt32BE(20) === 180, "Apple touch icon must be 180x180");
for (const [name, expected] of [["favicon-16x16.png",16],["favicon-32x32.png",32],["pwa-icon-192-v20261210d.png",192]]) {
  const image = await readFile(join(DIST,name));
  assert(image.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])), `${name} is not a PNG`);
  assert(image.readUInt32BE(16) === expected && image.readUInt32BE(20) === expected, `${name} has unexpected dimensions`);
}
const wasm = await readFile(join(DIST,"ort","ort-wasm-simd-threaded.wasm"));
assert(wasm.length > 1000000, "ONNX Runtime WASM binary is missing or unexpectedly small");
const wasmModule = await readFile(join(DIST,"ort","ort-wasm-simd-threaded.mjs"), "utf8");
assert(wasmModule.length > 10000, "ONNX Runtime WASM module loader is missing or unexpectedly small");
const jsepWasm = await readFile(join(DIST,"ort","ort-wasm-simd-threaded.jsep.wasm"));
assert(jsepWasm.length > 1000000, "ONNX Runtime WebGPU JSEP WASM binary is missing or unexpectedly small");
const jsepModule = await readFile(join(DIST,"ort","ort-wasm-simd-threaded.jsep.mjs"), "utf8");
assert(jsepModule.length > 10000, "ONNX Runtime WebGPU JSEP loader is missing or unexpectedly small");
const ico = await readFile(join(DIST,"favicon.ico"));
assert(ico.readUInt16LE(0) === 0 && ico.readUInt16LE(2) === 1 && ico.readUInt16LE(4) >= 2, "favicon.ico header is invalid");
for (let i=0;i<ico.readUInt16LE(4);i++) {
  const entry = 6 + i*16, size = ico.readUInt32LE(entry+8), offset = ico.readUInt32LE(entry+12);
  assert(size > 0 && offset >= 6 + ico.readUInt16LE(4)*16 && offset + size <= ico.length, "favicon.ico entry points outside the file");
}
assert(manifest.scope === BASE && manifest.start_url === BASE, "Manifest scope/start_url must match GitHub Pages base path");
console.log("PWA asset verification passed.");
