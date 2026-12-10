import { readFileSync } from "node:fs";

const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
const failures = [];
const check = (label, ok) => {
  if (!ok) failures.push(label);
};
const functionBody = (start, end) => {
  const startAt = main.indexOf(start);
  if (startAt < 0) return "";
  const endAt = main.indexOf(end, startAt + start.length);
  return endAt < 0 ? "" : main.slice(startAt, endAt);
};
const lines = main.split("\n");

check(
  "web-txt2img must not be imported statically at PWA startup",
  !lines.some(line => line.trim().startsWith("import ") && line.includes('"web-txt2img"'))
);

const getClient = functionBody("async function getClient() {", "function isIOSBrowser()");
check("the inference package must be dynamically imported inside getClient", getClient.includes('import("web-txt2img")'));
check("the client factory must be initialized only after the dynamic import", getClient.includes("Txt2ImgWorkerClient.createDefault()"));
check("getClient must reject iOS Safari", getClient.includes("if (isIOSBrowser())"));

const loadModel = functionBody("async function loadModel() {", "async function ensureModel()");
check("loadModel must retain the iOS safety guard", loadModel.includes("if (isIOSBrowser())") && loadModel.includes("blockUnsafeIOSModelLoad"));

const ensureModel = functionBody("async function ensureModel() {", "async function createImage()");
check("ensureModel must retain the iOS safety guard", ensureModel.includes("if (isIOSBrowser())") && ensureModel.includes("blockUnsafeIOSModelLoad"));

const safetyDialog = functionBody("function blockUnsafeIOSModelLoad() {", "async function loadModel()");
check("the iOS dialog must explicitly state that model download is not started", safetyDialog.includes("モデルのダウンロードは開始しません"));

if (failures.length) {
  console.error("Runtime strategy verification failed:");
  for (const failure of failures) console.error(" - " + failure);
  process.exitCode = 1;
} else {
  console.log("Runtime strategy verification passed (lazy engine import + iOS download guards).");
}
