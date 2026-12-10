import { readFileSync } from "node:fs";

const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
const nativeFiles = [
  "../ios/PlaygroundNative/ModelStore.swift",
  "../ios/PlaygroundNative/CoreMLImageGenerator.swift",
  "../ios/PlaygroundNative/NativeBridge.swift",
  "../ios/PlaygroundNative/WebShellView.swift"
].map(path => readFileSync(new URL(path, import.meta.url), "utf8"));
const failures = [];
const check = (label, ok) => { if (!ok) failures.push(label); };
const lines = main.split("\n");
const getFunction = (start, end) => {
  const a = main.indexOf(start);
  const b = a < 0 ? -1 : main.indexOf(end, a + start.length);
  return a < 0 || b < 0 ? "" : main.slice(a, b);
};

check("web-txt2img must not be imported statically", !lines.some(line => line.trim().startsWith("import ") && line.includes('"web-txt2img"')));
const getClient = getFunction("async function getClient() {", "function isIOSBrowser()");
check("browser engine must remain dynamically imported", getClient.includes('import("web-txt2img")'));
check("browser engine must be blocked on iOS Safari", getClient.includes("if (isIOSBrowser())"));
check("native WKWebView must expose a message handler", main.includes("playgroundNative") && main.includes("window.PlaygroundNative.receive = handleNativeMessage"));
check("native generation requests must be routed before browser model setup", main.includes("if(isNativeShell()) {\n    beginNativeGeneration();"));
check("native model download must retain checksum verification", nativeFiles[0].includes("SHA256SUMS") && nativeFiles[0].includes("checksumMismatch"));
check("native generator must require the safety checker", nativeFiles[1].includes("pipeline.canSafetyCheck") && nativeFiles[1].includes("disableSafety: false"));
check("native generator must use reduced memory mode", nativeFiles[1].includes("reduceMemory: true"));
check("native bridge must expose generation and download handlers", nativeFiles[2].includes('case "generate":') && nativeFiles[2].includes('case "installModel":'));
check("native web shell must load the existing PWA", nativeFiles[3].includes("adevusingai.github.io/Image-Playground/"));

if (failures.length) {
  console.error("Runtime strategy verification failed:");
  for (const failure of failures) console.error(" - " + failure);
  process.exitCode = 1;
} else {
  console.log("Runtime strategy verification passed (PWA lazy load + native Core ML bridge + enabled safety checker).");
}
