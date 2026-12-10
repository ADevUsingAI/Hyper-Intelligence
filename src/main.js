import "./style.css";
import { Txt2ImgWorkerClient } from "web-txt2img";

const $ = (id) => document.getElementById(id);
const BASE = import.meta.env.BASE_URL;
const MODEL_ID = "janus-pro-1b";
const MODEL_BYTES = 2305 * 1024 * 1024;
const DB_NAME = "playground-local-library";
const STORE = "images";
const MAX_CONCEPTS = 7;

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
  $("cancelButton").hidden = !generating;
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
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE)) database.createObjectStore(STORE, { keyPath:"id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
function dbCall(mode, action) {
  return new Promise((resolve,reject) => {
    if (!db) return reject(new Error("IndexedDB is unavailable"));
    const tx = db.transaction(STORE, mode);
    const request = action(tx.objectStore(STORE));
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
  setEngine(modelLoaded ? "オンデバイスAI · 準備完了" : "オンデバイスAI · 初回モデル準備が必要", modelLoaded ? "" : "約2.25 GB");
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
  renderSelected(); renderCategories(); renderAllConcepts();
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
$("showMore").addEventListener("click",()=>{suggestionExpanded=!suggestionExpanded;renderCategories();});
$("showMore").addEventListener("contextmenu",e=>e.preventDefault());
$("suggestionRail").addEventListener("touchstart",e=>{window.__railX=e.touches[0].clientX;},{passive:true});
$("suggestionRail").addEventListener("touchend",e=>{const dx=e.changedTouches[0].clientX-(window.__railX||0);if(Math.abs(dx)>65){categoryIndex=(categoryIndex+(dx<0?1:CATEGORIES.length-1))%CATEGORIES.length;suggestionExpanded=false;renderCategories();}},{passive:true});
$("showMore").addEventListener("dblclick",()=>{renderAllConcepts();showSheet("conceptSheet");});
$("showMore").addEventListener("click",()=>{ if(suggestionExpanded){renderAllConcepts();showSheet("conceptSheet");} });
$("prompt").addEventListener("input",updatePromptState);
$("prompt").addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();createImage();}});
function updatePromptState() {
  const hasText=$("prompt").value.trim().length>0;
  $("sendButton").disabled=!hasText||generating;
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
  if (!client) client=Txt2ImgWorkerClient.createDefault();
  return client;
}
async function loadModel() {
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
  const c=await getClient();
  try {
    const {promise,abort}=c.generate({prompt},{}, {busyPolicy:"reject"});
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
        if(registration)await registration.showNotification("Playground",{body:"画像ができました。",icon:BASE+"icon-192.png",tag:"playground-done"});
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
  openModal({title:"モデルデータを削除しますか？",content:"キャッシュを削除すると、次回利用時に約2.25 GBを再ダウンロードする必要があります。",actions:[
    {label:"キャンセル",kind:"secondary",onClick:closeModal},
    {label:"削除",kind:"danger",onClick:async()=>{try{const c=await getClient();try{await c.unload();}catch{}await c.purge(MODEL_ID);modelLoaded=false;setEngine("オンデバイスAI · 初回モデル準備が必要","約2.25 GB");closeModal();}catch(e){closeModal();openModal({title:"削除できませんでした",content:friendlyError(e),actions:[{label:"OK",kind:"primary",onClick:closeModal}]});}}}
  ]});
}
$("personButton").addEventListener("click",()=>openModal({title:"人物を追加",content:"このオンデバイスモデルは現在、人物写真を参照した画像生成に対応していません。写真をサーバーへ送ることはありません。",actions:[{label:"OK",kind:"primary",onClick:closeModal}]}));
$("photoButton").addEventListener("click",()=>openModal({title:"写真を追加",content:"現在のモデルはテキストからの画像生成専用です。写真を使った画像変換はまだ利用できません。",actions:[{label:"OK",kind:"primary",onClick:closeModal}]}));
$("likeButton").addEventListener("click",()=>{$("likeButton").classList.toggle("active");$("dislikeButton").classList.remove("active");});
$("dislikeButton").addEventListener("click",()=>{$("dislikeButton").classList.toggle("active");$("likeButton").classList.remove("active");});

async function init() {
  renderStyleButton();
  renderCategories();
  renderSelected();
  updatePromptState();
  try { db=await openDb(); await renderLibrary(); } catch { db=null; }
  if("serviceWorker" in navigator && location.protocol==="https:") {
    try {
      const registration=await navigator.serviceWorker.register(BASE+"sw.js",{scope:BASE,updateViaCache:"none"});
      registration.update().catch(()=>{});
    } catch {}
  }
  const gpu=await detectGpu();
  if(!gpu.ok)setEngine("WebGPUを利用できません","この端末では生成できません");
  else setEngine("オンデバイスAI · 初回モデル準備が必要","約2.25 GB");
}
init();
