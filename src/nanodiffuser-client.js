let worker = null;
let nextId = 1;
const pending = new Map();
const REQUEST_TIMEOUT_MS = 20 * 60 * 1000;

function settleAll(error) {
  for (const [id, entry] of pending) {
    clearTimeout(entry.timer);
    entry.reject(error);
    pending.delete(id);
  }
}

function resetWorker(error) {
  if (worker) {
    try { worker.terminate(); } catch {}
    worker = null;
  }
  settleAll(error instanceof Error ? error : new Error(String(error || "AIワーカーが停止しました。")));
}

function getWorker() {
  if (worker) return worker;
  const instance = new Worker(new URL("./nanodiffuser-worker.js", import.meta.url), {type:"module"});
  worker = instance;
  instance.addEventListener("message", event => {
    const message = event.data || {};
    if (message.type === "progress") {
      for (const entry of pending.values()) {
        try { entry.onProgress?.(message.progress, message.label); } catch {}
      }
      return;
    }
    const entry = pending.get(message.id);
    if (!entry) return;
    pending.delete(message.id);
    clearTimeout(entry.timer);
    if (message.type === "error") entry.reject(new Error(message.message || "ローカルAIでエラーが発生しました。"));
    else if (message.type === "done") entry.resolve(message);
  });
  instance.addEventListener("error", event => {
    resetWorker(new Error(event.message || "AIワーカーが異常終了しました。ページを再読み込みして再試行してください。"));
  });
  instance.addEventListener("messageerror", () => {
    resetWorker(new Error("AIワーカーとのデータ通信に失敗しました。ページを再読み込みして再試行してください。"));
  });
  return instance;
}

function request(type, payload = {}, onProgress) {
  return new Promise((resolve, reject) => {
    const id = nextId++;
    const timer = setTimeout(() => {
      pending.delete(id);
      resetWorker(new Error("AI処理が制限時間を超えました。端末の負荷を下げてから再試行してください。"));
    }, REQUEST_TIMEOUT_MS);
    pending.set(id, {resolve, reject, onProgress, timer});
    try {
      getWorker().postMessage({id, type, ...payload});
    } catch (error) {
      pending.delete(id);
      clearTimeout(timer);
      reject(error);
      resetWorker(error);
    }
  });
}

export async function prepare(onProgress) {
  await request("prepare", {}, onProgress);
  return true;
}

export async function generate(prompt, onProgress) {
  if (typeof prompt !== "string" || !prompt.trim()) throw new Error("画像の説明を入力してください。");
  const result = await request("generate", {prompt}, onProgress);
  if (!(result.pixels instanceof ArrayBuffer)) throw new Error("生成画像のデータを受信できませんでした。");
  const pixels = new Uint8ClampedArray(result.pixels);
  if (pixels.length !== 512 * 512 * 4) throw new Error("生成画像のデータサイズが不正です。");
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const context = canvas.getContext("2d", {alpha:false});
  if (!context) throw new Error("画像の描画領域を作成できません。");
  const image = context.createImageData(512, 512);
  image.data.set(pixels);
  context.putImageData(image, 0, 0);
  const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("PNG画像を作成できませんでした。");
  return blob;
}

export async function clear() {
  await request("clear");
}
