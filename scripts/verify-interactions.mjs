import { readFile } from "node:fs/promises";

const html = await readFile("index.html","utf8");
const js = await readFile("src/main.js","utf8");
const failures = [];
const check = (label, ok) => { if (!ok) failures.push(label); };

const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
const idSet = new Set(ids);
check("HTML IDs are unique", idSet.size === ids.length);

const selectors = [...js.matchAll(/\$\("([^"]+)"\)/g)].map(match => match[1]);
const missingSelectors = [...new Set(selectors.filter(id => !idSet.has(id)))];
check("Every JavaScript element lookup exists in HTML", missingSelectors.length === 0);
if (missingSelectors.length) console.error("Missing IDs:", missingSelectors.join(", "));

const listeners = [...js.matchAll(/\$\("([^"]+)"\)\.addEventListener\("([^"]+)"/g)];
const missingListenerTargets = [...new Set(listeners.map(match => match[1]).filter(id => !idSet.has(id)))];
check("Every direct event listener targets an existing element", missingListenerTargets.length === 0);

const required = [
  ["styleButton","click"],["previousCategory","click"],["nextCategory","click"],
  ["showMore","click"],["sendButton","click"],["backButton","click"],
  ["libraryClose","click"],["newImage","click"],["doneButton","click"],
  ["shareButton","click"],["moreButton","click"],["personButton","click"],
  ["photoButton","click"],["closeModal","click"],["cancelButton","click"]
];
for (const [id,event] of required) {
  check("Required interaction is wired: #"+id+" "+event,
    listeners.some(match => match[1]===id && match[2]===event));
}
check("Module reports successful boot",js.includes("window.__PLAYGROUND_BOOT_STATE__.started = true"));
check("Runtime errors are surfaced to the user",js.includes('window.addEventListener("error"')&&js.includes('window.addEventListener("unhandledrejection"'));
check("HTML includes a startup watchdog",html.includes('id="startupError"')&&html.includes("7000"));
const rail=html.match(/<div class="suggestion-rail" id="suggestionRail"[\s\S]*?<\/div>/)?.[0]||"";
const staticButtons=[...rail.matchAll(/<button([^>]*)>/g)];
check("Every static fallback theme button has type=button",staticButtons.length===7&&staticButtons.every(match=>/\btype="button"/.test(match[1])));

if (failures.length) {
  console.error("Interaction verification failed:\n - "+failures.join("\n - "));
  process.exitCode = 1;
} else {
  console.log("Interaction verification passed. "+ids.length+" unique HTML IDs; "+listeners.length+" direct event listeners.");
}
