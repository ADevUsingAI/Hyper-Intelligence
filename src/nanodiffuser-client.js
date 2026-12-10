let worker = null;
let nextId = 1;
const pending = new Map();

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL("./nanodiffuser-worker.js", import.meta.url), {type:"module"});
  worker.addEventListener("message", event => {
    const message = event.data || {};
    if (message.type === "progress") {
      for (const entry of pending.values()) entry.onProgress?.(message.progress,message.label);
      return;
    }
    const entry = pending.get(message.id);
    if (!entry) return;
    pending.delete(message.id);
    if (message.type === "error") entry.reject(new Error(message.message || "ローカルAIでエラーが発生しました。"));
    else if (message.type === "done") entry.resolve(message);
  });
  worker.addEventListener("error", event => {
    for (const entry of pending.values()) entry.reject(new Error(event.message || "AIワーカーが停止しました。"));
    pending.clear();
    worker = null;
  });
  return worker;
}
function request(type,payload={},onProgress) {
  return new Promise((resolve,reject)=>{
    const id=nextId++;
    pending.set(id,{resolve,reject,onProgress});
    try { getWorker().postMessage({id,type,...payload}); }
    catch(error){ pending.delete(id);reject(error); }
  });
}
export async function prepare(onProgress) {
  await request("prepare",{},onProgress);
  return true;
}
export async function generate(prompt,onProgress) {
  const result=await request("generate",{prompt},onProgress);
  return new Blob([result.buffer],{type:"image/png"});
}
export async function clear() {
  await request("clear");
}
