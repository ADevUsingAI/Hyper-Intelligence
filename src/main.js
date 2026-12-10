import "./style.css";

const $ = (id) => document.getElementById(id);
const BASE = import.meta.env.BASE_URL;
const MODEL_ID = "janus-pro-1b";
const MODEL_BYTES = 2305 * 1024 * 1024;
const DB_NAME = "playground-local-library";
const STORE = "images";
const REFERENCE_STORE = "references";
const MAX_CONCEPTS = 7;
const MAX_PERSON_IMAGES = 3;
const MAX_PHOTO_IMAGES = 6;
const MAX_SOURCE_IMAGE_BYTES = 30 * 1024 * 1024;

const STYLES = [
  { id:"animation", name:"アニメーション", css:"style-ball-animation", prompt:"beautiful high-end 3D animated film still, expressive character design, cinematic soft lighting, polished stylized rendering" },
  { id:"illustration", name:"イラスト", css:"style-ball-illustration", prompt:"beautiful contemporary illustration, clean shapes, expressive linework, balanced color blocking, refined editorial composition" },
  { id:"sketch", name:"スケッチ", css:"style-ball-sketch", prompt:"intricate colored pencil and ink sketch, delicate hand-drawn lines, rich fine detail, artistic paper texture" },
  { id:"genmoji", name:"ジェン文字", css:"style-ball-genmoji", prompt:"playful expressive 3D emoji sticker, clean silhouette, vibrant colors, isolated subject" },
  { id:"chatgpt", name:"ChatGPT", css:"style-ball-chatgpt", prompt:"high quality imaginative digital artwork, detailed visual storytelling, polished composition" }
];

const CATEGORIES = [
  { id:"themes", label:"テーマ", items:[
    ["冒険","🧭","epic adventure"],["誕生日","🎂","birthday celebration"],["ディスコ","🪩","disco party"],["ファンタジー","🦄","fantasy world"],["花火","🎆","fireworks at night"],["愛","💗","romantic love theme"],["星空","🌌","starry night"],["夏","🏖️","summer holiday"],["パーティー","🎉","festive party"],["冬","❄️","winter wonderland"],["宇宙","🪐","outer space"],["夕焼け","🌅","beautiful sunset"]
  ]},
  { id:"expressions", label:"表情", items:[
    ["笑顔","😊","warm happy expression"],["好奇心","🤔","curious expression"],["驚き","😮","surprised expression"],["夢見る","💭","dreamy expression"],["自信","😎","confident expression"],["穏やか","😌","calm gentle expression"],["わくわく","🤩","excited joyful expression"],["いたずら","😏","mischievous expression"]
  ]},
  { id:"costumes", label:"衣装", items:[
    ["宇宙飛行士","🧑‍🚀","astronaut suit"],["王族","👑","royal costume"],["探検家","🥾","adventurer outfit"],["魔法使い","🪄","wizard robe"],["パイロット","🧑‍✈️","pilot uniform"],["騎士","🛡️","fantasy knight armor"],["水兵","⚓","sailor outfit"],["ヒーロー","🦸","storybook hero costume"]
  ]},
  { id:"accessories", label:"アクセサリ", items:[
    ["サングラス","🕶️","stylish sunglasses"],["王冠","👑","ornate crown"],["スカーフ","🧣","colorful scarf"],["花飾り","🌸","delicate flower accessory"],["眼鏡","🤓","round eyeglasses"],["リボン","🎀","silk ribbon"],["バックパック","🎒","adventure backpack"],["魔法の杖","🪄","glowing magic wand"]
  ]},
  { id:"places", label:"場所", items:[
    ["森","🌳","enchanted forest"],["都会","🌆","modern city skyline"],["海辺","🏝️","tropical beach"],["山","🏔️","majestic mountains"],["水中","🐠","underwater world"],["宇宙基地","🛰️","futuristic space station"],["花畑","🌷","blooming flower field"],["古城","🏰","ancient castle"]
  ]}
];

let client = null;
let clientPromise = null;
let nativeActiveRequestId = null;
let nativeLastPrompt = "";
let modelLoaded = false;
let modelLoading = false;
let generating = false;
let abortCurrent = null;
let currentBlob = null;
let currentUrl = null;
let currentRecordId = null;
let db = null;
let selectedStyle = STYLES[0];
let selectedConcepts = [];
let categoryIndex = 0;
let suggestionExpanded = false;
let notificationAllowed = false;
let galleryUrls = [];
let referenceImages = [];
let referenceUrls = [];
let pendingImportKind = "photo";

function safeText(element, text) { element.textContent = String(text ?? ""); }
function openModal({eyebrow="PLAYGROUND", title, content, actions=[]}) {
  safeText($("modalEyebrow"), eyebrow);
  safeText($("modalTitle"), title);
  $("modalContent").replaceChildren();
  if (typeof content === "string") {
    const p = document.createElement("p"); p.textContent = content; $("modalContent").append(p);
  } else if (content) $("modalContent").append(content);
  $("modalActions").replaceChildren();
  actions.forEach(({label, kind="secondary", onClick}) => {
    const button = document.createElement("button");
    button.className = "modal-button " + kind;
    button.textContent = label;
    button.addEventListener("click", async () => { button.disabled = true; try { await onClick?.(); } finally { button.disabled = false; } });
    $("modalActions").append(button);
  });
  $("modalBackdrop").hidden = false;
  $("closeModal").focus();
}
function closeModal() { $("modalBackdrop").hidden = true; }
$("closeModal").addEventListener("click", closeModal);
$("modalBackdrop").addEventListener("click", e => { if (e.target === $("modalBackdrop")) closeModal(); });

function showSheet(id) {
  $("sheetBackdrop").hidden = false;
  document.querySelectorAll(".bottom-sheet").forEach(sheet => sheet.hidden = sheet.id !== id);
}
function closeSheet() { $("sheetBackdrop").hidden = true; }
$("sheetBackdrop").addEventListener("click", e => { if (e.target === $("sheetBackdrop")) closeSheet(); });
document.querySelectorAll("[data-close-sheet]").forEach(b => b.addEventListener("click", closeSheet));

function setEngine(text, size="") { safeText($("engineStatus"), text); safeText($("engineSize"), size); }
function setProgress(text, pct=null) {
  $("workingOverlay").hidden = false;
  safeText($("workingLabel"), text);
  $("workingBar").style.width = pct == null ? "28%" : Math.max(0, Math.min(100, pct)) + "%";
  $("cancelButton").hidden = !generating || isNativeShell();
}
function hideProgress() { $("workingOverlay").hidden = true; $("workingBar").style.width = "0"; }
function friendlyError(error) {
  const message = String(error?.message || error || "Unknown error");
  if (/memory|out of memory|allocation|device lost|device was lost/i.test(message)) return "GPUメモリが足りない可能性があります。Safariのほかのタブを閉じ、端末を再起動してから再試行してください。";
  if (/fetch|network|failed to load|ERR_/i.test(message)) return "モデルを取得できませんでした。通信状態を確認してから再試行してください。";
  return message.slice(0, 260);
}
function formatBytes(n) { return n >= 1024**3 ? (n/1024**3).toFixed(2)+" GB" : (n/1024**2).toFixed(0)+" MB"; }

async function openDb() {
  if (!("indexedDB" in window)) return null;
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 2);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE)) database.createObjectStore(STORE, { keyPath:"id" });
      if (!database.objectStoreNames.contains(REFERENCE_STORE)) database.createObjectStore(REFERENCE_STORE, { keyPath:"id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
function dbCall(mode, action, storeName = STORE) {
  return new Promise((resolve,reject) => {
    if (!db) return reject(new Error("IndexedDB is unavailable"));
    const tx = db.transaction(storeName, mode);
    const request = action(tx.objectStore(storeName));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    tx.onabort = () => reject(tx.error || new Error("Database transaction aborted"));
  });
}
async function allRecords() {
  const list = await dbCall("readonly", store => store.getAll());
  return list.sort((a,b) => b.createdAt - a.createdAt);
}
async function persistImage(blob, prompt) {
  if (!db) return null;
  const record = { id: crypto.randomUUID(), blob, prompt, createdAt:Date.now(), style:selectedStyle.name, concepts:selectedConcepts.map(x=>x.name) };
  await dbCall("readwrite", store => store.put(record));
  return record;
}

async function normalizeImageFile(file) {
  const sourceUrl = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.decoding = "async";
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () => reject(new Error("Safariでこの写真形式を読み込めませんでした。JPEGまたはPNGで選び直してください。"));
      image.src = sourceUrl;
    });
    const sourceWidth = image.naturalWidth;
    const sourceHeight = image.naturalHeight;
    if (!sourceWidth || !sourceHeight) throw new Error("画像のサイズを読み取れませんでした。");
    if (sourceWidth * sourceHeight > 60000000) throw new Error("この写真は解像度が大きすぎます。別の写真を選んでください。");
    const scale = Math.min(1, 1440 / Math.max(sourceWidth, sourceHeight));
    const width = Math.max(1, Math.round(sourceWidth * scale));
    const height = Math.max(1, Math.round(sourceHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("写真の変換領域を作成できませんでした。");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);
    const result = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", 0.9));
    canvas.width = 0;
    canvas.height = 0;
    if (!result) throw new Error("写真を保存用の形式に変換できませんでした。");
    return result;
  } finally {
    URL.revokeObjectURL(sourceUrl);
  }
}

function revokeReferenceUrls() {
  referenceUrls.forEach(url => URL.revokeObjectURL(url));
  referenceUrls = [];
}

function renderReferenceStrip() {
  const strip = $("referenceStrip");
  revokeReferenceUrls();
  strip.replaceChildren();
  strip.hidden = referenceImages.length === 0;
  referenceImages.forEach(reference => {
    const item = document.createElement("div");
    item.className = "reference-item";
    const image = document.createElement("img");
    const url = URL.createObjectURL(reference.blob);
    referenceUrls.push(url);
    image.src = url;
    image.alt = reference.kind === "person" ? "読み込んだ人物写真" : "読み込んだ写真";
    image.loading = "lazy";
    const label = document.createElement("span");
    label.className = "reference-label";
    label.textContent = reference.kind === "person" ? "人物" : "写真";
    const remove = document.createElement("button");
    remove.className = "reference-remove";
    remove.type = "button";
    remove.textContent = "×";
    remove.setAttribute("aria-label", "画像を削除");
    remove.addEventListener("click", () => removeReferenceImage(reference.id));
    item.append(image, label, remove);
    strip.append(item);
  });
}

async function loadReferenceImages() {
  if (!db) return;
  try {
    referenceImages = await dbCall("readonly", store => store.getAll(), REFERENCE_STORE);
    referenceImages.sort((a, b) => a.createdAt - b.createdAt);
    renderReferenceStrip();
  } catch {
    referenceImages = [];
    renderReferenceStrip();
  }
}

async function removeReferenceImage(id) {
  try {
    if (db) await dbCall("readwrite", store => store.delete(id), REFERENCE_STORE);
  } catch {}
  referenceImages = referenceImages.filter(item => item.id !== id);
  renderReferenceStrip();
}

async function importReferenceFiles(fileList, kind) {
  const files = Array.from(fileList || []);
  if (!files.length) return;
  const limit = kind === "person" ? MAX_PERSON_IMAGES : MAX_PHOTO_IMAGES;
  let imported = 0;
  const failures = [];
  for (const file of files) {
    const used = referenceImages.filter(item => item.kind === kind).length;
    if (used >= limit) {
      failures.push(kind === "person" ? "人物画像は最大3枚までです。" : "写真は最大6枚までです。");
      break;
    }
    const extensionLooksLikeImage = /\.(jpe?g|png|gif|webp|bmp|heic|heif|avif|tiff?)$/i.test(file.name || "");
    if (!(file.type || "").startsWith("image/") && !extensionLooksLikeImage) {
      failures.push((file.name || "ファイル") + "：画像ファイルではありません。");
      continue;
    }
    if (!file.size || file.size > MAX_SOURCE_IMAGE_BYTES) {
      failures.push((file.name || "写真") + "：30MB以下の画像を選んでください。");
      continue;
    }
    try {
      const blob = await normalizeImageFile(file);
      const record = { id:crypto.randomUUID(), blob, name:file.name || "写真", kind, createdAt:Date.now() };
      if (db) await dbCall("readwrite", store => store.put(record), REFERENCE_STORE);
      referenceImages.push(record);
      imported += 1;
    } catch (error) {
      failures.push((file.name || "写真") + "：" + (error?.message || "読み込みに失敗しました。"));
    }
  }
  renderReferenceStrip();
  if (imported > 0) {
    const content = document.createDocumentFragment();
    const message = document.createElement("p");
    message.textContent = imported + "枚の" + (kind === "person" ? "人物画像" : "写真") + "をPlaygroundに読み込みました。";
    const note = document.createElement("div");
    note.className = "warning-note";
    note.textContent = "読み込んだ画像はキャンバスに表示し、この端末に保存します。ただし現在のローカル生成エンジンはテキスト入力専用のため、写真や人物の特徴を生成結果に反映する機能はまだありません。";
    content.append(message, note);
    if (failures.length) {
      const details = document.createElement("p");
      details.textContent = failures.join("\n");
      content.append(details);
    }
    openModal({ eyebrow:"写真の読み込み", title:"読み込み完了", content, actions:[{label:"OK",kind:"primary",onClick:closeModal}] });
  } else {
    openModal({ eyebrow:"写真の読み込み", title:"画像を読み込めませんでした", content:failures.join("\n") || "選択した画像を読み込めませんでした。", actions:[{label:"OK",kind:"primary",onClick:closeModal}] });
  }
}

function openImagePicker(kind) {
  pendingImportKind = kind;
  const input = $("photoInput");
  input.value = "";
  input.multiple = true;
  input.click();
}

$("photoInput").addEventListener("change", async event => {
  const files = Array.from(event.target.files || []);
  const kind = pendingImportKind;
  event.target.value = "";
  if (files.length) await importReferenceFiles(files, kind);
});

function revokeGalleryUrls() {
  galleryUrls.forEach(url => URL.revokeObjectURL(url));
  galleryUrls = [];
}
async function renderLibrary() {
  const grid = $("libraryGrid");
  revokeGalleryUrls();
  grid.replaceChildren();
  if (!db) { $("libraryEmpty").hidden = false; return; }
  const records = await allRecords();
  $("libraryEmpty").hidden = records.length > 0;
  records.forEach(record => {
    const card = document.createElement("button");
    card.className = "library-card";
    const image = document.createElement("img");
    image.src = URL.createObjectURL(record.blob);
    galleryUrls.push(image.src);
    image.alt = record.prompt || "Playground image";
    const caption = document.createElement("span");
    caption.textContent = record.prompt || "画像";
    card.append(image, caption);
    card.addEventListener("click", () => {
      currentRecordId = record.id;
      currentBlob = record.blob;
      if (currentUrl) URL.revokeObjectURL(currentUrl);
      currentUrl = URL.createObjectURL(record.blob);
      $("resultImage").src = currentUrl;
      $("resultImage").hidden = false;
      $("imageWrap").hidden = false;
      $("emptyCenter").hidden = true;
      $("prompt").value = record.prompt || "";
      updatePromptState();
      $("doneButton").disabled = false;
      $("canvasFooter").hidden = false;
      showView("createView");
    });
    grid.append(card);
  });
}
function showView(id) {
  $("createView").classList.toggle("active", id === "createView");
  $("libraryView").classList.toggle("active", id === "libraryView");
  $("libraryView").hidden = id !== "libraryView";
}
async function openLibrary() { await renderLibrary(); showView("libraryView"); }
$("backButton").addEventListener("click", openLibrary);
$("libraryClose").addEventListener("click", () => showView("createView"));
$("newImage").addEventListener("click", resetCanvas);

function resetCanvas() {
  currentBlob = null; currentRecordId = null;
  if (currentUrl) URL.revokeObjectURL(currentUrl);
  currentUrl = null;
  $("resultImage").removeAttribute("src");
  $("resultImage").hidden = true;
  $("imageWrap").hidden = true;
  $("emptyCenter").hidden = false;
  $("canvasFooter").hidden = true;
  $("doneButton").disabled = true;
  $("prompt").value = "";
  selectedConcepts = [];
  renderSelected();
  updatePromptState();
  if (isNativeShell()) setEngine("iPhone Core ML · モデル準備状態を確認", "SD-Turbo 6-bit");
  else if (isIOSBrowser()) setEngine("iOS Safari · ネイティブ版が必要", "Core MLはPWAから直接実行できません");
  else setEngine(modelLoaded ? "オンデバイスAI · 準備完了" : "オンデバイスAI · 初回モデル準備が必要", modelLoaded ? "" : "約2.25 GB");
  showView("createView");
}
$("doneButton").addEventListener("click", async () => {
  if (!currentBlob) return;
  try {
    if (!currentRecordId) {
      const record = await persistImage(currentBlob, $("prompt").value.trim());
      currentRecordId = record?.id || null;
    }
    await openLibrary();
  } catch (error) {
    openModal({title:"保存できませんでした",content:"端末のローカル保存領域を利用できませんでした。画像はこの画面に表示されたままです。",actions:[{label:"閉じる",kind:"primary",onClick:closeModal}]});
  }
});
$("shareButton").addEventListener("click", async () => {
  if (!currentBlob) return;
  const file = new File([currentBlob], "playground.png", {type:currentBlob.type || "image/png"});
  if (navigator.share && navigator.canShare?.({files:[file]})) {
    try { await navigator.share({files:[file],title:"Playground"}); } catch {}
  } else {
    const url = URL.createObjectURL(currentBlob);
    const a = document.createElement("a"); a.href=url; a.download="playground.png"; a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1200);
  }
});

function renderStyleButton() {
  safeText($("styleName"), selectedStyle.name);
  $("styleBall").className = "style-ball " + selectedStyle.css;
}
function renderStyleOptions() {
  const root = $("styleOptions"); root.replaceChildren();
  STYLES.forEach(style => {
    const button = document.createElement("button");
    button.className = "style-option" + (style.id===selectedStyle.id ? " selected":"");
    const icon = document.createElement("span"); icon.className = "style-option-ball " + style.css;
    const label = document.createElement("span"); label.textContent = style.name;
    if (style.id===selectedStyle.id) { const check=document.createElement("span"); check.className="style-check"; check.textContent="✓"; button.append(icon,label,check); }
    else button.append(icon,label);
    button.addEventListener("click",()=>{selectedStyle=style;renderStyleButton();renderStyleOptions();closeSheet();});
    root.append(button);
  });
}
$("styleButton").addEventListener("click",()=>{renderStyleOptions();showSheet("styleSheet");});

function renderCategories() {
  const cat = CATEGORIES[categoryIndex];
  safeText($("categoryTitle"), cat.label.toUpperCase());
  const rail = $("suggestionRail"); rail.replaceChildren();
  const chosen = suggestionExpanded ? cat.items : cat.items.slice(0, 7);
  chosen.forEach(([name,emoji,description],index) => {
    const item = document.createElement("button");
    item.className = "suggestion" + (selectedConcepts.some(c=>c.name===name)?" selected":"");
    const thumb = document.createElement("span");
    thumb.className = "suggestion-thumb thumb-" + ((index%7)+1);
    thumb.textContent = emoji;
    const label = document.createElement("span"); label.className="suggestion-label"; label.textContent=name;
    item.append(thumb,label);
    item.addEventListener("click",()=>toggleConcept({name,emoji,description,category:cat.label}));
    rail.append(item);
  });
  $("showMore").textContent = suggestionExpanded ? "閉じる" : "すべて表示";
}
function toggleConcept(concept) {
  const index = selectedConcepts.findIndex(c=>c.name===concept.name);
  if (index >= 0) selectedConcepts.splice(index,1);
  else {
    if (selectedConcepts.length >= MAX_CONCEPTS) {
      openModal({title:"コンセプトは7個まで",content:"画像に追加できるコンセプトは最大7個です。別のコンセプトを選ぶには、先にいずれかを削除してください。",actions:[{label:"OK",kind:"primary",onClick:closeModal}]});
      return;
    }
    selectedConcepts.push(concept);
  }
  renderSelected(); renderCategories(); renderAllConcepts(); updatePromptState();
}
function renderSelected() {
  const root=$("selectedConcepts");root.replaceChildren();
  selectedConcepts.forEach((concept,index)=>{
    const bubble=document.createElement("div");
    bubble.className="concept-bubble bubble-"+(index%7);
    const remove=document.createElement("button");remove.className="concept-remove";remove.textContent="−";remove.setAttribute("aria-label",concept.name+"を削除");
    remove.addEventListener("click",()=>toggleConcept(concept));
    const icon=document.createElement("span");icon.className="concept-icon";icon.textContent=concept.emoji;
    const label=document.createElement("span");label.className="concept-name";label.textContent=concept.name;
    bubble.append(remove,icon,label);root.append(bubble);
  });
}
function renderAllConcepts() {
  const tabs=$("conceptTabs");tabs.replaceChildren();
  CATEGORIES.forEach((cat,index)=>{
    const b=document.createElement("button");b.className="concept-tab"+(index===categoryIndex?" active":"");b.textContent=cat.label;
    b.addEventListener("click",()=>{categoryIndex=index;renderCategories();renderAllConcepts();});
    tabs.append(b);
  });
  const list=$("allConcepts");list.replaceChildren();
  CATEGORIES[categoryIndex].items.forEach(([name,emoji,description],i)=>{
    const b=document.createElement("button");b.className="all-concept"+(selectedConcepts.some(c=>c.name===name)?" selected":"");
    const ic=document.createElement("span");ic.className="all-concept-icon thumb-"+((i%7)+1);ic.textContent=emoji;
    const label=document.createElement("span");label.textContent=name;
    const check=document.createElement("span");check.className="all-check";check.textContent=selectedConcepts.some(c=>c.name===name)?"✓":"+";
    b.append(ic,label,check);b.addEventListener("click",()=>toggleConcept({name,emoji,description,category:CATEGORIES[categoryIndex].label}));
    list.append(b);
  });
}
$("previousCategory").addEventListener("click",()=>{categoryIndex=(categoryIndex+CATEGORIES.length-1)%CATEGORIES.length;suggestionExpanded=false;renderCategories();});
$("nextCategory").addEventListener("click",()=>{categoryIndex=(categoryIndex+1)%CATEGORIES.length;suggestionExpanded=false;renderCategories();});


$("suggestionRail").addEventListener("touchstart",e=>{window.__railX=e.touches[0].clientX;},{passive:true});
$("suggestionRail").addEventListener("touchend",e=>{const dx=e.changedTouches[0].clientX-(window.__railX||0);if(Math.abs(dx)>65){categoryIndex=(categoryIndex+(dx<0?1:CATEGORIES.length-1))%CATEGORIES.length;suggestionExpanded=false;renderCategories();}},{passive:true});

$("showMore").addEventListener("click",()=>{renderAllConcepts();showSheet("conceptSheet");});
$("prompt").addEventListener("input",updatePromptState);
$("prompt").addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();createImage();}});
function updatePromptState() {
  const hasContent=$("prompt").value.trim().length>0||selectedConcepts.length>0;
  $("sendButton").disabled=!hasContent||generating;
  $("prompt").style.height="auto";
  $("prompt").style.height=Math.min($("prompt").scrollHeight,96)+"px";
}
$("sendButton").addEventListener("click",createImage);

function buildModelPrompt() {
  const base=$("prompt").value.trim();
  const tags=selectedConcepts.map(c=>c.description);
  return [base,...tags,selectedStyle.prompt].filter(Boolean).join(", ");
}
async function detectGpu() {
  if (!navigator.gpu) return {ok:false,reason:"このSafariではWebGPUが利用できません。"};
  try {
    const adapter=await navigator.gpu.requestAdapter({powerPreference:"high-performance"});
    if (!adapter) return {ok:false,reason:"利用できるGPUアダプターが見つかりません。"};
    return {ok:true,features:[...adapter.features]};
  } catch(e) { return {ok:false,reason:e?.message||"WebGPUを初期化できません。"}; }
}
async function getStorage() {
  try {
    const result=await navigator.storage?.estimate?.();
    return result?.quota!=null&&result?.usage!=null?result.quota-result.usage:null;
  } catch { return null; }
}
async function getClient() {
  if (isIOSBrowser()) {
    throw new Error("iOS Safariではこのブラウザー用生成エンジンを起動できません。");
  }
  if (client) return client;
  if (!clientPromise) {
    clientPromise = import("web-txt2img").then(({ Txt2ImgWorkerClient }) => {
      if (typeof Txt2ImgWorkerClient?.createDefault !== "function") {
        throw new Error("画像生成エンジンを初期化できませんでした。");
      }
      client = Txt2ImgWorkerClient.createDefault();
      return client;
    }).catch(error => {
      clientPromise = null;
      throw error;
    });
  }
  return clientPromise;
}

function isIOSBrowser() {
  const ua = navigator.userAgent || "";
  const touchMac = navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  return /iPhone|iPad|iPod/i.test(ua) || touchMac;
}

function isNativeShell() {
  return Boolean(window.webkit?.messageHandlers?.playgroundNative);
}

function postNativeMessage(payload) {
  const handler = window.webkit?.messageHandlers?.playgroundNative;
  if (!handler) return false;
  handler.postMessage(payload);
  return true;
}

function beginNativeGeneration() {
  if (generating) return;
  const prompt = buildModelPrompt();
  if (!prompt.trim()) return;
  nativeActiveRequestId = crypto.randomUUID();
  nativeLastPrompt = prompt;
  generating = true;
  $("sendButton").disabled = true;
  $("doneButton").disabled = true;
  setEngine("iPhone Core ML · 準備中", "SD-Turbo 6-bit");
  setProgress("iPhoneのAIを準備しています…", 0);
  if (!postNativeMessage({ type: "generate", requestId: nativeActiveRequestId, prompt })) {
    generating = false;
    hideProgress();
    updatePromptState();
    openModal({title:"ネイティブ生成エンジンに接続できません",content:"Safari版ではなく、PlaygroundのiOSアプリから起動してください。",actions:[{label:"閉じる",kind:"primary",onClick:closeModal}]});
  }
}

function startNativeModelDownload() {
  closeModal();
  generating = true;
  $("sendButton").disabled = true;
  setProgress("iPhone用モデルをダウンロード中…", 0);
  setEngine("iPhone Core ML · モデル準備中", "約1.6 GB");
  if (!postNativeMessage({ type: "installModel", requestId: nativeActiveRequestId })) {
    generating = false;
    hideProgress();
    openModal({title:"モデルを準備できません",content:"ネイティブアプリとの接続が切れました。アプリを再起動してください。",actions:[{label:"閉じる",kind:"primary",onClick:closeModal}]});
  }
}

async function handleNativeMessage(message) {
  if (!message || (nativeActiveRequestId && message.requestId && message.requestId !== nativeActiveRequestId)) return;

  if (message.type === "modelRequired") {
    generating = false;
    hideProgress();
    updatePromptState();
    const content = document.createDocumentFragment();
    const description = document.createElement("p");
    description.textContent = "初回のみ、iPhone向けSD-Turbo 6-bit Core MLモデルをこの端末にダウンロードします。合計約1.6GBです。ダウンロード後の画像生成はオフラインで端末内実行します。Wi-Fi接続と十分な空き容量をおすすめします。";
    const safety = document.createElement("div");
    safety.className = "warning-note";
    safety.textContent = "安全判定モデルも一緒に取得し、生成時に有効のまま使用します。モデルの利用条件・Stability AI Community License・Acceptable Use Policyを確認し、未成年者は保護者と確認してから続行してください。";
    const links = document.createElement("p");
    const modelLink = document.createElement("a");
    modelLink.href = "https://huggingface.co/CommuniDev/sd-turbo-coreml";
    modelLink.target = "_blank";
    modelLink.rel = "noopener noreferrer";
    modelLink.textContent = "モデルの説明・ライセンスを確認";
    const policyLink = document.createElement("a");
    policyLink.href = "https://stability.ai/use-policy";
    policyLink.target = "_blank";
    policyLink.rel = "noopener noreferrer";
    policyLink.textContent = "Stability AI 利用ポリシー";
    links.append(modelLink, document.createTextNode(" · "), policyLink);
    content.append(description, safety, links);
    openModal({
      eyebrow:"iPhone Core ML · 初回のみ",
      title:"画像生成モデルを準備しますか？",
      content,
      actions:[
        {label:"あとで",kind:"secondary",onClick:closeModal},
        {label:"確認してダウンロード",kind:"primary",onClick:startNativeModelDownload}
      ]
    });
    return;
  }

  if (message.type === "modelDownloadProgress") {
    const percentage = typeof message.progress === "number" ? Math.round(message.progress * 100) : null;
    setProgress(message.title || "モデルをダウンロード中…", percentage);
    if (percentage !== null) safeText($("engineSize"), percentage + "%");
    return;
  }

  if (message.type === "modelInstalled") {
    setEngine("iPhone Core ML · 準備完了", "SD-Turbo 6-bit");
    setProgress("画像を作成しています…", 0);
    generating = true;
    postNativeMessage({ type:"generate", requestId:nativeActiveRequestId, prompt:nativeLastPrompt });
    return;
  }

  if (message.type === "generationProgress") {
    const step = Number(message.step || 0);
    const count = Math.max(1, Number(message.stepCount || 4));
    setProgress("画像を生成中… " + step + "/" + count, Math.round(step / count * 100));
    return;
  }

  if (message.type === "imageGenerated") {
    try {
      const response = await fetch("data:image/png;base64," + message.imageBase64);
      const blob = await response.blob();
      if (!blob.size) throw new Error("生成画像が空でした。");
      currentBlob = blob;
      currentRecordId = null;
      if (currentUrl) URL.revokeObjectURL(currentUrl);
      currentUrl = URL.createObjectURL(blob);
      $("resultImage").src = currentUrl;
      $("resultImage").hidden = false;
      $("imageWrap").hidden = false;
      $("emptyCenter").hidden = true;
      $("canvasFooter").hidden = false;
      $("doneButton").disabled = false;
      hideProgress();
      setEngine("iPhone Core ML · 生成完了", "SD-Turbo 6-bit");
      if (db) {
        try {
          const record = await persistImage(blob, $("prompt").value.trim());
          currentRecordId = record?.id || null;
        } catch {}
      }
      if (notificationAllowed && document.visibilityState === "visible") {
        try {
          const registration = await navigator.serviceWorker?.getRegistration();
          if (registration) await registration.showNotification("Playground", {body:"画像ができました。",icon:BASE+"pwa-icon-192-v20261210d.png",tag:"playground-done"});
        } catch {}
      }
    } catch (error) {
      openModal({eyebrow:"画像生成",title:"生成画像を表示できませんでした",content:friendlyError(error),actions:[{label:"閉じる",kind:"primary",onClick:closeModal}]});
    } finally {
      generating = false;
      nativeActiveRequestId = null;
      nativeLastPrompt = "";
      updatePromptState();
    }
    return;
  }

  if (message.type === "modelRemoved") {
    setEngine("iPhone Core ML · 初回モデル準備が必要", "約1.6 GB");
    closeModal();
    return;
  }

  if (message.type === "error") {
    generating = false;
    hideProgress();
    nativeActiveRequestId = null;
    nativeLastPrompt = "";
    updatePromptState();
    openModal({eyebrow:"iPhone Core ML",title:"処理を完了できませんでした",content:String(message.message || "原因不明のエラーです。"),actions:[{label:"閉じる",kind:"primary",onClick:closeModal}]});
  }
}

window.PlaygroundNative = window.PlaygroundNative || {};
window.PlaygroundNative.receive = handleNativeMessage;

async function clearInterruptedModelCaches() {
  if (!("caches" in window)) return;
  for (const name of ["web-txt2img-v1", "transformers-cache"]) {
    try { await caches.delete(name); } catch {}
  }
}

function blockUnsafeIOSModelLoad() {
  setEngine("iOS Safari · ネイティブ版が必要", "Core MLはPWAから直接実行できません");
  const content = document.createDocumentFragment();
  const explanation = document.createElement("p");
  explanation.textContent = "SafariのPWAからApple Core MLを直接呼び出すことはできません。iPhoneでローカル生成するにはPlaygroundのネイティブiOSアプリが必要です。ネイティブ版にはiPhone向け6-bit SD-Turboと安全判定モデルを組み込んでいます。Safari版では写真の読み込みと端末内ライブラリを利用できますが、画像生成は開始しません。";
  const linkText = document.createElement("p");
  const link = document.createElement("a");
  link.href = "https://github.com/ADevUsingAI/Image-Playground/tree/main/ios";
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.textContent = "ネイティブiOS版のソースとビルド手順";
  linkText.append(link);
  const requirement = document.createElement("p");
  requirement.textContent = "実機にインストールするには、macOS・Xcode・Appleの開発用署名設定が必要です。";
  content.append(explanation, linkText, requirement);
  openModal({
    eyebrow:"iPhone向け生成エンジン",
    title:"Safari版ではローカル生成できません",
    content,
    actions:[{label:"閉じる",kind:"primary",onClick:closeModal}]
  });
}

async function loadModel() {
  if (isIOSBrowser()) {
    blockUnsafeIOSModelLoad();
    return false;
  }
  if (modelLoaded) return true;
  if (modelLoading) return false;
  modelLoading=true;
  $("sendButton").disabled=true;
  setEngine("モデルを準備しています…","初回のみ · 約2.25 GB");
  setProgress("モデルをダウンロード中…",0);
  try {
    const c=await getClient();
    const caps=await c.detect();
    if (!caps.webgpu) throw new Error("WebGPU is not available in the model worker.");
    const loaded=await c.load(MODEL_ID,{backendPreference:["webgpu"]},event=>{
      const p=typeof event?.pct==="number"?Math.round(event.pct):null;
      const bytes=typeof event?.bytesDownloaded==="number"?formatBytes(event.bytesDownloaded):"";
      setProgress(event?.message||"モデルを取得中…",p);
      if(bytes) safeText($("engineSize"),bytes);
    });
    if (!loaded?.ok) throw new Error(loaded?.message||loaded?.reason||"Model load failed.");
    modelLoaded=true;
    setEngine("オンデバイスAI · 準備完了","");
    hideProgress();
    return true;
  } catch(error) {
    hideProgress();
    setEngine("モデルを準備できませんでした","再試行できます");
    openModal({eyebrow:"モデルの準備",title:"モデルを読み込めませんでした",content:friendlyError(error),actions:[
      {label:"閉じる",kind:"secondary",onClick:closeModal},
      {label:"もう一度試す",kind:"primary",onClick:async()=>{closeModal();const ok=await loadModel();if(ok)await runGeneration();}}
    ]});
    return false;
  } finally {
    modelLoading=false;
    updatePromptState();
  }
}
async function ensureModel() {
  if (isIOSBrowser()) {
    blockUnsafeIOSModelLoad();
    return false;
  }
  const gpu=await detectGpu();
  if (!gpu.ok) {
    openModal({eyebrow:"デバイスの確認",title:"この端末では生成できません",content:gpu.reason+" WebGPUに対応したSafariで開いてください。",actions:[{label:"閉じる",kind:"primary",onClick:closeModal}]});
    return false;
  }
  const free=await getStorage();
  if (free!=null&&free<MODEL_BYTES*1.08) {
    openModal({eyebrow:"ストレージの確認",title:"保存容量が不足しています",content:"このモデルには約2.25 GB以上の空き容量が必要です。Safariのサイトデータ保存領域を確認してください。",actions:[{label:"閉じる",kind:"primary",onClick:closeModal}]});
    return false;
  }
  if(navigator.storage?.persist){try{await navigator.storage.persist();}catch{}}
  const content=document.createDocumentFragment();
  const p=document.createElement("p");
  p.textContent="初回のみ、画像生成モデルをこのiPhoneにダウンロードします。ダウンロード後の画像生成はWebGPUを使って端末内で実行します。";
  const note=document.createElement("div");note.className="warning-note";
  note.textContent="注意：iPhone 12 miniではモデルとGPU処理用メモリを同時に確保できず、Safariが終了する可能性があります。Apple純正と同等の画質や10秒以内の生成は保証できません。";
  content.append(p,note);
  openModal({eyebrow:"初回セットアップ",title:"モデルをダウンロードしますか？",content,actions:[
    {label:"あとで",kind:"secondary",onClick:closeModal},
    {label:"ダウンロード",kind:"primary",onClick:async()=>{closeModal();const ok=await loadModel();if(ok)await runGeneration();}}
  ]});
  return false;
}
async function createImage() {
  if(generating)return;
  if(!$("prompt").value.trim()&&!selectedConcepts.length)return;
  if(isNativeShell()) {
    beginNativeGeneration();
    return;
  }
  if(!modelLoaded){await ensureModel();return;}
  await runGeneration();
}
async function runGeneration() {
  if(generating)return;
  const prompt=buildModelPrompt();
  if(!prompt.trim())return;
  generating=true;
  $("sendButton").disabled=true;
  $("doneButton").disabled=true;
  $("workingOverlay").hidden=false;
  setProgress("画像を作成中…",null);
  try {
    const c=await getClient();
    const {promise,abort}=c.generate({prompt},undefined,{busyPolicy:"reject"});
    abortCurrent=abort;
    const result=await promise;
    abortCurrent=null;
    if(!result?.ok||!result.blob)throw new Error(result?.message||result?.reason||"Generation failed");
    currentBlob=result.blob;
    currentRecordId=null;
    if(currentUrl)URL.revokeObjectURL(currentUrl);
    currentUrl=URL.createObjectURL(result.blob);
    $("resultImage").src=currentUrl;
    $("resultImage").hidden=false;
    $("imageWrap").hidden=false;
    $("emptyCenter").hidden=true;
    $("canvasFooter").hidden=false;
    $("doneButton").disabled=false;
    safeText($("engineStatus"),"オンデバイスAI · 生成完了");
    hideProgress();
    if(db){try{const record=await persistImage(result.blob,$("prompt").value.trim());currentRecordId=record?.id||null;}catch{}}
    if(notificationAllowed&&document.visibilityState==="visible") {
      try {
        const registration=await navigator.serviceWorker?.getRegistration();
        if(registration)await registration.showNotification("Playground",{body:"画像ができました。",icon:BASE+"pwa-icon-192-v20261210d.png",tag:"playground-done"});
      } catch {}
    }
  } catch(error) {
    hideProgress();
    openModal({eyebrow:"画像生成",title:"画像を作成できませんでした",content:friendlyError(error),actions:[{label:"閉じる",kind:"primary",onClick:closeModal}]});
  } finally {
    generating=false;
    abortCurrent=null;
    $("doneButton").disabled=!currentBlob;
    updatePromptState();
  }
}
$("cancelButton").addEventListener("click",async()=>{if(abortCurrent){try{await abortCurrent();}catch{}}});
$("moreButton").addEventListener("click",()=>{
  openModal({eyebrow:"PLAYGROUND",title:"その他の操作",content:"画像はこの端末のライブラリに保存できます。写真を使った生成や対象物の部分編集は、現在のオンデバイスモデルでは利用できません。",actions:[
    {label:"通知を有効にする",kind:"secondary",onClick:enableNotifications},
    {label:"モデルデータを削除",kind:"danger",onClick:clearModel},
    {label:"閉じる",kind:"primary",onClick:closeModal}
  ]});
});
async function enableNotifications() {
  if(!("Notification" in window)){closeModal();openModal({title:"通知に対応していません",content:"このブラウザでは通知を利用できません。",actions:[{label:"OK",kind:"primary",onClick:closeModal}]});return;}
  const result=await Notification.requestPermission();
  notificationAllowed=result==="granted";
  closeModal();
  openModal({title:notificationAllowed?"通知を有効にしました":"通知は許可されませんでした",content:notificationAllowed?"アプリが開いている間の生成完了を通知します。iOSがPWAを停止した後もローカル生成を継続することはできません。":"通知を利用するにはiOSの設定で許可してください。",actions:[{label:"OK",kind:"primary",onClick:closeModal}]});
}
async function clearModel() {
  closeModal();
  openModal({title:"モデルデータを削除しますか？",content:"この端末に保存された画像生成モデルのキャッシュを削除します。次回のモデル取得時には再ダウンロードが必要です。",actions:[
    {label:"キャンセル",kind:"secondary",onClick:closeModal},
    {label:"削除",kind:"danger",onClick:async()=>{
      try {
        if (isNativeShell()) {
          closeModal();
          openModal({title:"モデルを削除しています…",content:"端末内のCore MLモデルを削除しています。",actions:[]});
          if (!postNativeMessage({type:"clearModel"})) throw new Error("ネイティブアプリに接続できません。");
          return;
        }
        if (client) {
          try { await client.unload(); } catch {}
          try { await client.purgeAll(); } catch {}
        }
        await clearInterruptedModelCaches();
        modelLoaded=false;
        setEngine(isIOSBrowser() ? "iOS Safari · ローカル生成非対応" : "オンデバイスAI · 初回モデル準備が必要", isIOSBrowser() ? "Core MLネイティブ版が必要" : "約2.25 GB");
        closeModal();
      } catch(error) {
        closeModal();
        openModal({title:"削除できませんでした",content:friendlyError(error),actions:[{label:"OK",kind:"primary",onClick:closeModal}]});
      }
    }}
  ]});
}
$("personButton").addEventListener("click",()=>openImagePicker("person"));
$("photoButton").addEventListener("click",()=>openImagePicker("photo"));
$("likeButton").addEventListener("click",()=>{$("likeButton").classList.toggle("active");$("dislikeButton").classList.remove("active");});
$("dislikeButton").addEventListener("click",()=>{$("dislikeButton").classList.toggle("active");$("likeButton").classList.remove("active");});

async function init() {
  renderStyleButton();
  renderCategories();
  renderSelected();
  updatePromptState();
  try {
    db=await openDb();
    await renderLibrary();
    await loadReferenceImages();
  } catch { db=null; }
  notificationAllowed = "Notification" in window && Notification.permission === "granted";
  if("serviceWorker" in navigator && location.protocol==="https:") {
    try {
      const registration=await navigator.serviceWorker.register(BASE+"sw.js",{scope:BASE,updateViaCache:"none"});
      registration.update().catch(()=>{});
    } catch {}
  }
  if (isNativeShell()) {
    setEngine("iPhone Core ML · 初回モデル準備が必要", "SD-Turbo 6-bit · 約1.6 GB");
  } else if (isIOSBrowser()) {
    setEngine("iOS Safari · ネイティブ版が必要","Safari PWAではCore MLを利用できません");
  } else {
    const gpu=await detectGpu();
    if(!gpu.ok)setEngine("WebGPUを利用できません","この端末では生成できません");
    else setEngine("オンデバイスAI · 初回モデル準備が必要","約2.25 GB");
  }
}
init();
