import "./style.css";
import { Txt2ImgWorkerClient } from "web-txt2img";

const $ = (id) => document.getElementById(id);
const BASE = import.meta.env.BASE_URL;
const MODEL_ID = "janus-pro-1b";
const MODEL_BYTES = 2305 * 1024 * 1024;
const DB_NAME = "playground-local-library";
const DB_VERSION = 1;
const STORE = "images";

let client = null;
let modelLoaded = false;
let modelLoading = false;
let generating = false;
let activeAbort = null;
let currentBlob = null;
let currentUrl = null;
let selectedStyle = "dreamlike digital illustration, luminous colors, intricate details";
let lastPrompt = "";
let notificationPermission = "default";
let db = null;
let galleryObjectUrls = [];

function setStageState(text) { $("stageState").textContent = text; }
function setEngine(label, detail) { $("engineLabel").textContent = label; $("engineDetail").textContent = detail; }
function showProgress(label, percent = null, foot = "") {
  $("progressWrap").hidden = false;
  $("progressLabel").textContent = label;
  $("progressPercent").textContent = percent == null ? "…" : percent + "%";
  $("progressFill").style.width = percent == null ? "26%" : Math.max(0, Math.min(100, percent)) + "%";
  $("progressFoot").textContent = foot || "Playgroundを開いたままにしてください。";
}
function hideProgress() { $("progressWrap").hidden = true; $("progressFill").style.width = "0%"; }
function formatBytes(n) {
  if (!Number.isFinite(n)) return "";
  return n >= 1024 ** 3 ? (n / 1024 ** 3).toFixed(2) + " GB" : (n / 1024 ** 2).toFixed(0) + " MB";
}
function openModal({eyebrow = "PLAYGROUND", title, content, actions = []}) {
  $("modalEyebrow").textContent = eyebrow;
  $("modalTitle").textContent = title;
  $("modalContent").replaceChildren();
  if (typeof content === "string") {
    const p = document.createElement("p"); p.textContent = content; $("modalContent").append(p);
  } else $("modalContent").append(content);
  $("modalActions").replaceChildren();
  actions.forEach(({label, kind = "secondary", onClick}) => {
    const b = document.createElement("button");
    b.className = "modal-button " + kind;
    b.textContent = label;
    b.addEventListener("click", async () => { if (onClick) await onClick(); });
    $("modalActions").append(b);
  });
  $("modalBackdrop").hidden = false;
  $("closeModal").focus();
}
function closeModal() { $("modalBackdrop").hidden = true; }
$("closeModal").addEventListener("click", closeModal);
$("modalBackdrop").addEventListener("click", (e) => { if (e.target === $("modalBackdrop")) closeModal(); });

async function openDatabase() {
  if (!("indexedDB" in window)) return null;
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE)) database.createObjectStore(STORE, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
function dbRequest(mode, callback) {
  return new Promise((resolve, reject) => {
    if (!db) return reject(new Error("Local library is not available."));
    const tx = db.transaction(STORE, mode);
    const req = callback(tx.objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    tx.onabort = () => reject(tx.error || new Error("Database transaction aborted."));
  });
}
async function saveImage(blob, prompt) {
  const record = { id: crypto.randomUUID(), blob, prompt, createdAt: Date.now() };
  await dbRequest("readwrite", (store) => store.put(record));
  await renderGallery();
  return record;
}
async function renderGallery() {
  const root = $("gallery");
  galleryObjectUrls.forEach((url) => URL.revokeObjectURL(url));
  galleryObjectUrls = [];
  root.replaceChildren();
  if (!db) { root.innerHTML = '<div class="gallery-empty"><span class="empty-mark">✧</span><span>Local image storage is unavailable.</span></div>'; return; }
  const records = await dbRequest("readonly", (store) => store.getAll());
  records.sort((a, b) => b.createdAt - a.createdAt);
  if (!records.length) {
    const empty = document.createElement("div");
    empty.className = "gallery-empty";
    empty.innerHTML = '<span class="empty-mark">✧</span><span>Your creations will appear here.</span>';
    root.append(empty);
    return;
  }
  records.slice(0, 24).forEach((record) => {
    const card = document.createElement("button");
    card.className = "gallery-card";
    card.type = "button";
    const img = document.createElement("img");
    img.src = URL.createObjectURL(record.blob);
    galleryObjectUrls.push(img.src);
    img.alt = record.prompt || "Saved creation";
    const caption = document.createElement("span");
    caption.textContent = record.prompt || "Untitled creation";
    card.append(img, caption);
    card.addEventListener("click", () => showRecord(record));
    root.append(card);
  });
}
function showRecord(record) {
  currentBlob = record.blob;
  if (currentUrl) URL.revokeObjectURL(currentUrl);
  currentUrl = URL.createObjectURL(record.blob);
  $("resultImage").src = currentUrl;
  $("resultImage").hidden = false;
  $("stageArt").hidden = true;
  $("stageCaption").hidden = true;
  $("resultTools").hidden = false;
  $("prompt").value = record.prompt || "";
  updateCharCount();
  setStageState("SAVED CREATION");
  window.scrollTo({ top: 0, behavior: "smooth" });
}
async function clearGallery() {
  if (!db) return;
  await dbRequest("readwrite", (store) => store.clear());
  await renderGallery();
  $("resultImage").hidden = true;
  $("stageArt").hidden = false;
  $("stageCaption").hidden = false;
  $("resultTools").hidden = true;
  currentBlob = null;
  currentUrl && URL.revokeObjectURL(currentUrl);
  currentUrl = null;
  setStageState("READY TO CREATE");
}
$("clearGallery").addEventListener("click", () => openModal({
  title: "Clear your collection?",
  content: "この端末に保存した生成画像をすべて削除します。この操作は取り消せません。",
  actions: [
    { label: "Cancel", kind: "secondary", onClick: closeModal },
    { label: "Delete all", kind: "danger", onClick: async () => { await clearGallery(); closeModal(); } }
  ]
}));

function updateCharCount() { $("charCount").textContent = $("prompt").value.length; }
$("prompt").addEventListener("input", updateCharCount);
$("clearPrompt").addEventListener("click", () => { $("prompt").value = ""; updateCharCount(); $("prompt").focus(); });
document.querySelectorAll(".style-chip").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".style-chip").forEach((x) => x.classList.toggle("active", x === button));
    selectedStyle = button.dataset.style;
  });
});

async function detectRuntime() {
  if (!("gpu" in navigator)) return { ok: false, reason: "このSafariではWebGPUが利用できません。" };
  try {
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
    if (!adapter) return { ok: false, reason: "この端末で利用できるGPUアダプターが見つかりません。" };
    const features = [...adapter.features];
    const limits = adapter.limits;
    return { ok: true, adapter, features, limits };
  } catch (error) {
    return { ok: false, reason: error?.message || "WebGPUの初期化に失敗しました。" };
  }
}
async function storageStatus() {
  try {
    const estimate = await navigator.storage?.estimate?.();
    return {
      quota: estimate?.quota ?? null,
      usage: estimate?.usage ?? null,
      available: estimate?.quota != null && estimate?.usage != null ? estimate.quota - estimate.usage : null
    };
  } catch { return { quota: null, usage: null, available: null }; }
}
function friendlyError(error) {
  const message = String(error?.message || error || "Unknown error");
  if (/memory|out of memory|allocation|device lost|device was lost/i.test(message)) {
    return "GPUメモリが不足した可能性があります。Safariを閉じて開き直し、他のタブを閉じてから再試行してください。";
  }
  if (/fetch|network|failed to load|ERR_/i.test(message)) {
    return "モデルの取得に失敗しました。通信状態を確認してから再試行してください。";
  }
  return message.slice(0, 260);
}
async function getClient() {
  if (client) return client;
  client = Txt2ImgWorkerClient.createDefault();
  return client;
}
function modelPreflightMessage(runtime, storage) {
  const fragment = document.createDocumentFragment();
  const p = document.createElement("p");
  p.textContent = "高品質モデル Janus-Pro-1B をこの端末にダウンロードします。画像生成は端末内のWebGPUで実行され、プロンプトや生成画像を生成サーバーへ送信しません。";
  const list = document.createElement("div");
  list.className = "spec-list";
  const rows = [
    ["モデル容量", "約2.25 GB（初回のみ）"],
    ["GPU", runtime.features.includes("shader-f16") ? "WebGPU · shader-f16 対応" : "WebGPU · shader-f16 非対応"],
    ["生成処理", "この端末内で実行"],
    ["通信", "初回モデル取得時のみ必要"]
  ];
  if (storage.available != null) rows.push(["利用可能な保存容量", formatBytes(storage.available)]);
  rows.forEach(([key, value]) => {
    const row = document.createElement("div");
    const k = document.createElement("span"); k.textContent = key;
    const v = document.createElement("strong"); v.textContent = value;
    row.append(k, v); list.append(row);
  });
  const warning = document.createElement("div");
  warning.className = "warning-note";
  warning.textContent = "重要：iPhone 12 miniでは、このモデルの重みとGPUメモリを同時に確保できず、Safariが終了する可能性があります。Apple純正Image Playgroundと同等の画質・10秒以内の生成は保証できません。端末で実測されていないため、無理にダウンロードしない選択もできます。";
  fragment.append(p, list, warning);
  return fragment;
}
async function ensureModel() {
  if (modelLoaded || modelLoading) return modelLoaded;
  const runtime = await detectRuntime();
  if (!runtime.ok) {
    openModal({
      eyebrow: "DEVICE CHECK",
      title: "Local AI isn't available",
      content: runtime.reason + " このPWAはWebGPUなしでは画像生成を実行しません。",
      actions: [{ label: "OK", kind: "primary", onClick: closeModal }]
    });
    return false;
  }
  const storage = await storageStatus();
  if (storage.available != null && storage.available < MODEL_BYTES * 1.1) {
    openModal({
      eyebrow: "STORAGE CHECK",
      title: "Not enough local storage",
      content: "このモデルには約2.25 GBが必要です。Safariのサイトデータ保存領域に十分な空き容量がないため、ダウンロードを開始しません。",
      actions: [{ label: "OK", kind: "primary", onClick: closeModal }]
    });
    return false;
  }
  if (navigator.storage?.persist) {
    try { await navigator.storage.persist(); } catch {}
  }
  const body = modelPreflightMessage(runtime, storage);
  openModal({
    eyebrow: "FIRST-TIME SETUP",
    title: "Download the local model?",
    content: body,
    actions: [
      { label: "Not now", kind: "secondary", onClick: closeModal },
      { label: "I understand · Continue", kind: "primary", onClick: async () => { closeModal(); await loadModel(); } }
    ]
  });
  return false;
}
async function loadModel() {
  if (modelLoading || modelLoaded) return modelLoaded;
  modelLoading = true;
  $("cancelTask").hidden = true;
  $("generate").disabled = true;
  setStageState("PREPARING LOCAL AI");
  setEngine("Downloading local model…", "First-time setup · approx. 2.25 GB");
  showProgress("Preparing the local model…", 0, "通信が切れないようにしてください。");
  try {
    const c = await getClient();
    const caps = await c.detect();
    if (!caps.webgpu) throw new Error("WebGPU is not available in this worker.");
    const result = await c.load(MODEL_ID, { backendPreference: ["webgpu"] }, (event) => {
      const pct = typeof event?.pct === "number" ? Math.round(event.pct) : null;
      const bytes = typeof event?.bytesDownloaded === "number" ? formatBytes(event.bytesDownloaded) : "";
      const total = typeof event?.totalBytesExpected === "number" ? formatBytes(event.totalBytesExpected) : "approx. 2.25 GB";
      showProgress(event?.message || "Downloading model…", pct, bytes ? bytes + " / " + total : "初回のみ大容量モデルをダウンロードします。");
    });
    if (!result?.ok) throw new Error(result?.message || result?.reason || "Model loading failed.");
    modelLoaded = true;
    setEngine("Local AI ready", "Janus-Pro-1B · stored in browser cache");
    setStageState("READY TO CREATE");
    hideProgress();
    $("generate").disabled = false;
    return true;
  } catch (error) {
    setEngine("Model setup failed", "Tap Create to retry");
    setStageState("MODEL SETUP FAILED");
    hideProgress();
    openModal({
      eyebrow: "MODEL SETUP",
      title: "Couldn't prepare the local model",
      content: friendlyError(error),
      actions: [
        { label: "Close", kind: "secondary", onClick: closeModal },
        { label: "Retry", kind: "primary", onClick: async () => { closeModal(); await loadModel(); } }
      ]
    });
    return false;
  } finally {
    modelLoading = false;
    $("cancelTask").hidden = false;
    $("generate").disabled = !modelLoaded;
  }
}
async function generateImage() {
  if (generating) return;
  const rawPrompt = $("prompt").value.trim();
  if (!rawPrompt) {
    $("prompt").focus();
    $("prompt").placeholder = "まずは、つくりたい画像を言葉にしてみてください。";
    return;
  }
  if (!modelLoaded) {
    await ensureModel();
    return;
  }
  generating = true;
  $("generate").disabled = true;
  $("generateLabel").textContent = "Creating…";
  setStageState("CREATING ON DEVICE");
  const prompt = rawPrompt + ", " + selectedStyle;
  lastPrompt = prompt;
  $("cancelTask").hidden = false;
  showProgress("Creating your image…", null, "生成中はPlaygroundを開いたままにしてください。");
  const start = performance.now();
  try {
    const { promise, abort } = client.generate({ prompt }, (event) => {
      const p = typeof event?.pct === "number" ? Math.round(event.pct) : (typeof event?.progress === "number" ? Math.round(event.progress * 100) : null);
      const phase = event?.phase === "image_tokens" ? "Rendering image…" : "Creating your image…";
      showProgress(phase, p, event?.count && event?.total ? event.count + " / " + event.total + " image tokens" : "すべての処理は端末内で行われます。");
    }, { busyPolicy: "reject" });
    activeAbort = abort;
    const result = await promise;
    activeAbort = null;
    if (!result?.ok || !result.blob) throw new Error(result?.message || result?.reason || "Generation failed.");
    currentBlob = result.blob;
    if (currentUrl) URL.revokeObjectURL(currentUrl);
    currentUrl = URL.createObjectURL(result.blob);
    $("resultImage").src = currentUrl;
    $("resultImage").hidden = false;
    $("stageArt").hidden = true;
    $("stageCaption").hidden = true;
    $("resultTools").hidden = false;
    setStageState("CREATED · " + ((result.timeMs || performance.now() - start) / 1000).toFixed(1) + " SEC");
    try {
      await saveImage(result.blob, rawPrompt);
    } catch {
      showProgress("Image created", 100, "画像は表示されましたが、この端末のライブラリには保存できませんでした。");
    }
    hideProgress();
    setEngine("Local AI ready", "Generated entirely on this device");
    await notifyCompletion();
  } catch (error) {
    setStageState("GENERATION STOPPED");
    showProgress("Generation could not be completed.", 0, friendlyError(error));
    openModal({
      eyebrow: "GENERATION",
      title: "Image generation failed",
      content: friendlyError(error),
      actions: [{ label: "Close", kind: "primary", onClick: closeModal }]
    });
  } finally {
    generating = false;
    activeAbort = null;
    $("generate").disabled = !modelLoaded;
    $("generateLabel").textContent = "Create";
  }
}
$("generate").addEventListener("click", generateImage);
$("cancelTask").addEventListener("click", async () => {
  if (activeAbort) { try { await activeAbort(); } catch {} }
  hideProgress();
  setStageState("CANCEL REQUESTED");
});
async function notifyCompletion() {
  if (document.visibilityState !== "visible") return;
  if (Notification.permission === "granted") {
    try {
      const registration = await navigator.serviceWorker?.getRegistration();
      if (registration) await registration.showNotification("Playground", {
        body: "画像ができました。",
        icon: BASE + "icon-192.png",
        badge: BASE + "icon-192.png",
        tag: "playground-created",
        data: { url: BASE }
      });
      else new Notification("Playground", { body: "画像ができました。" });
    } catch {}
  }
}
async function requestNotifications() {
  if (!("Notification" in window)) {
    openModal({ title: "Notifications unavailable", content: "このブラウザでは通知を利用できません。", actions: [{ label: "OK", kind: "primary", onClick: closeModal }] });
    return;
  }
  if (Notification.permission === "granted") {
    openModal({ title: "Completion alerts are on", content: "アプリを開いている間に生成が完了すると通知します。バックグラウンドでの生成継続や完了通知は保証できません。", actions: [{ label: "OK", kind: "primary", onClick: closeModal }] });
    return;
  }
  const permission = await Notification.requestPermission();
  notificationPermission = permission;
  openModal({ title: permission === "granted" ? "Notifications enabled" : "Notifications not enabled", content: permission === "granted" ? "生成完了時に通知します。PWAを閉じた状態でのローカル生成は継続しません。" : "通知は許可されませんでした。設定アプリから変更できます。", actions: [{ label: "OK", kind: "primary", onClick: closeModal }] });
}
$("openSettings").addEventListener("click", async () => {
  const runtime = await detectRuntime();
  const content = document.createDocumentFragment();
  const state = document.createElement("div"); state.className = "settings-state";
  state.textContent = runtime.ok ? "WebGPU available · " + (runtime.features.includes("shader-f16") ? "FP16 support" : "FP16 feature not reported") : "WebGPU unavailable";
  const p = document.createElement("p");
  p.textContent = "Playgroundはオンデバイス生成を優先します。モデル取得後の画像生成は端末内で処理します。生成完了通知はアプリを開いている間のみ対応します。";
  const note = document.createElement("div"); note.className = "warning-note";
  note.textContent = "Janus-Pro-1Bは約2.25 GBです。iPhone 12 miniではメモリ不足になる可能性があり、Apple純正と同等の品質・速度は保証できません。";
  content.append(state, p, note);
  const actions = [
    { label: "Enable completion alerts", kind: "secondary", onClick: requestNotifications },
    { label: "Clear downloaded model", kind: "danger", onClick: async () => {
      openModal({ title: "Delete local model data?", content: "保存済みのモデルキャッシュを削除します。次回利用時は再ダウンロードが必要です。", actions: [
        {label:"Cancel",kind:"secondary",onClick:closeModal},
        {label:"Delete model",kind:"danger",onClick:async()=>{try{const c=await getClient();try{await c.unload()}catch{}await c.purge(MODEL_ID);modelLoaded=false;setEngine("AI model not downloaded","First setup required · approx. 2.25 GB");$("generate").disabled=false;closeModal()}catch(e){closeModal();openModal({title:"Could not clear model",content:friendlyError(e),actions:[{label:"OK",kind:"primary",onClick:closeModal}]})}}}
      ]});
    }},
    { label: "Close", kind: "primary", onClick: closeModal }
  ];
  openModal({ eyebrow: "PREFERENCES", title: "Playground settings", content, actions });
});
$("downloadImage").addEventListener("click", () => {
  if (!currentBlob) return;
  const url = URL.createObjectURL(currentBlob);
  const a = document.createElement("a"); a.href = url; a.download = "playground-" + Date.now() + ".png";
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1500);
});
$("shareImage").addEventListener("click", async () => {
  if (!currentBlob) return;
  const file = new File([currentBlob], "playground.png", { type: currentBlob.type || "image/png" });
  if (navigator.canShare?.({ files: [file] }) && navigator.share) {
    try { await navigator.share({ files: [file], title: "Playground" }); } catch {}
  } else {
    const url = URL.createObjectURL(currentBlob);
    const a = document.createElement("a"); a.href = url; a.download = "playground.png"; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
});
$("imageInput").addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  if (!file || !file.type.startsWith("image/")) return;
  currentBlob = file;
  if (currentUrl) URL.revokeObjectURL(currentUrl);
  currentUrl = URL.createObjectURL(file);
  $("resultImage").src = currentUrl; $("resultImage").hidden = false;
  $("stageArt").hidden = true; $("stageCaption").hidden = true; $("resultTools").hidden = false;
  setStageState("LOCAL IMAGE");
  event.target.value = "";
});

async function init() {
  updateCharCount();
  try { db = await openDatabase(); await renderGallery(); } catch { db = null; await renderGallery(); }
  if ("serviceWorker" in navigator && location.protocol === "https:") {
    try {
      const registration = await navigator.serviceWorker.register(BASE + "sw.js", { scope: BASE, updateViaCache: "none" });
      registration.update().catch(() => {});
    } catch {}
  }
  const runtime = await detectRuntime();
  if (runtime.ok) {
    setEngine("Local AI available", "Model download required · approx. 2.25 GB");
    $("generate").disabled = false;
  } else {
    setEngine("WebGPU unavailable", "This device or browser cannot run the local model");
    $("generate").disabled = false;
  }
}
init();
