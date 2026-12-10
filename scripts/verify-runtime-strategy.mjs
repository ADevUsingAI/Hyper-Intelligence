import { readFileSync } from "node:fs";

const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
const failures = [];
const check = (label, ok) => {
  if (!ok) failures.push(label);
};

check(
  "web-txt2img must not be imported statically at PWA startup",
  !/^import\\s+.*from\\s+["']web-txt2img["']/m.test(main)
);

const getClient = main.match(/async function getClient\\(\\)\\s*\\{([\\s\\S]*?)\\n\\}/)?.[1] ?? "";
check("the inference package must be dynamically imported inside getClient", getClient.includes('import("web-txt2img")'));
check("the client factory must be initialized only after the dynamic import", /Txt2ImgWorkerClient\\.createDefault\\(\\)/.test(getClient));
check("getClient must reject iOS Safari", /if\\s*\\(isIOSBrowser\\(\\)\\)/.test(getClient));

const loadModel = main.match(/async function loadModel\\(\\)\\s*\\{([\\s\\S]*?)\\n\\}/)?.[1] ?? "";
check("loadModel must retain the iOS safety guard", /if\\s*\\(isIOSBrowser\\(\\)\\)/.test(loadModel) && loadModel.includes("blockUnsafeIOSModelLoad"));

const ensureModel = main.match(/async function ensureModel\\(\\)\\s*\\{([\\s\\S]*?)\\n\\}/)?.[1] ?? "";
check("ensureModel must retain the iOS safety guard", /if\\s*\\(isIOSBrowser\\(\\)\\)/.test(ensureModel) && ensureModel.includes("blockUnsafeIOSModelLoad"));

const safetyDialog = main.match(/function blockUnsafeIOSModelLoad\\(\\)\\s*\\{([\\s\\S]*?)\\n\\}/)?.[1] ?? "";
check("the iOS dialog must explicitly state that model download is not started", safetyDialog.includes("モデルのダウンロードは開始しません"));

if (failures.length) {
  console.error("Runtime strategy verification failed:");
  for (const failure of failures) console.error(" - " + failure);
  process.exitCode = 1;
} else {
  console.log("Runtime strategy verification passed (lazy engine import + iOS download guards).");
}
