import { readFile } from "node:fs/promises";
const html=await readFile("index.html","utf8");
const css=await readFile("src/style.css","utf8");
const main=await readFile("src/main.js","utf8");
const checks=[
  ["HTML includes visible fallback theme options",/id="suggestionRail"[\s\S]*?class="suggestion"/.test(html)],
  ["Theme rail has all seven initial options",(["冒険","誕生日","ディスコ","ファンタジー","花火","愛","星空"].every(x=>html.includes(x)))],
  ["Theme rail is explicitly visible",/\.suggestion-rail\s*\{[^}]*display:flex!important/.test(css)],
  ["Theme area has its own reserved layout row",/grid-template-rows:minmax\(130px,1fr\) auto 17px 50px 18px/.test(css)],
  ["Dynamic theme rendering remains enabled",main.includes("function renderCategories()")&&main.includes("renderCategories();")],
  ["Theme selection still requests auto generation",main.includes("if(index < 0) requestAutoGeneration();")]
];
const failed=checks.filter(x=>!x[1]);
for(const [name,ok] of checks)console.log((ok?"PASS ":"FAIL ")+name);
if(failed.length)process.exitCode=1;
