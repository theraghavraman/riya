// Run against the actual production export, with no API server or database.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
if (existsSync(".env")) process.loadEnvFile(".env");
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : "playwright");
async function preferFlat(context){await context.addInitScript(key=>{try{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({boardView:'2d'}));}catch{}},`chess-platform:${process.env.NEXT_PUBLIC_BASE_PATH||'/'}:preferences-v1`);}
const port = 4173;
const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const origin = `http://127.0.0.1:${port}`;
const site = `${origin}${base}`;
const server = spawn(process.execPath,["scripts/serve-static.mjs"],{env:{...process.env,PORT:String(port)},stdio:["ignore","pipe","inherit"]});
let browser;
const delay = ms => new Promise(r=>setTimeout(r,ms));
try {
  let healthy=false;
  for(let i=0;i<100;i++){try{if((await fetch(`${site}/`)).ok){healthy=true;break;}}catch{}await delay(100);}
  assert.ok(healthy,"Static preview failed to start");
  browser=await chromium.launch({headless:true});
  const context=await browser.newContext({viewport:{width:1280,height:920},acceptDownloads:true,colorScheme:"light"});
  await preferFlat(context);const page=await context.newPage();
  const errors=[]; const failed=[];
  function observe(p){p.on("pageerror",e=>errors.push(e.message));p.on("response",r=>{if(r.url().startsWith(origin)&&r.status()>=400)failed.push(`${r.status()} ${r.url()}`);});}
  observe(page);
  page.setDefaultTimeout(35000);
  await page.goto(`${site}/`,{waitUntil:"networkidle"});
  await page.getByRole("heading",{name:"A new way to play chess."}).waitFor();
  // Verify an actual Web Worker from the correct base path, including WASM initialization.
  const engine=await page.evaluate(async url=>await new Promise((resolve,reject)=>{
    const worker=new Worker(url); const timer=setTimeout(()=>{worker.terminate();reject(new Error("Worker timeout"));},25000);
    const stop=()=>{clearTimeout(timer);worker.terminate();};
    worker.onerror=e=>{stop();reject(new Error(e.message));};
    worker.onmessage=e=>{if(typeof e.data!=="string")return;for(const line of e.data.split("\n")){
      if(line.trim()==="uciok")worker.postMessage("isready");
      if(line.trim()==="readyok"){worker.postMessage("position startpos");worker.postMessage("go depth 3");}
      if(line.startsWith("bestmove")){stop();resolve(line.trim());}
    }};
    worker.postMessage("uci");
  }),`${site}/engine/stockfish-19-lite-single.js`);
  assert.match(engine,/^bestmove [a-h][1-8][a-h][1-8]/);
  console.log("PASS actual Web Worker and WASM",engine);
  await page.getByRole("button",{name:"Switch to dark mode"}).click();
  await page.reload({waitUntil:"networkidle"});
  assert.equal(await page.locator("html").evaluate(el=>el.classList.contains("dark")),true);
  await page.getByRole("button",{name:"Switch to light mode"}).click();
  await page.goto(`${site}/play/bot/?bot=tumble`,{waitUntil:"networkidle"});
  await page.getByRole("radio",{name:/Tumble/}).waitFor();
  await page.waitForFunction(()=>document.querySelector('[role="radio"][aria-checked="true"]')?.textContent.includes("Tumble"));
  await page.getByText("White",{exact:true}).click();
  await page.getByText("No clock",{exact:true}).click();
  await page.getByRole("button",{name:"Play Tumble",exact:true}).filter({visible:true}).click();
  const board=page.getByTestId("bot-game");
  await board.waitFor();
  await page.getByText("Your move.",{exact:true}).waitFor();
  const original=await board.getAttribute("data-fen");
  const square=async (sq)=>{const b=await board.boundingBox();assert.ok(b);return {x:b.x+(sq.charCodeAt(0)-97+0.5)*b.width/8,y:b.y+(8-Number(sq[1])+0.5)*b.height/8};};
  const click=async sq=>{const p=await square(sq);await page.mouse.click(p.x,p.y);};
  await click("e2");await click("e5");assert.equal(await board.getAttribute("data-fen"),original,"Illegal move must not change the position");
  await click("e2");await click("e4");
  await page.locator('[data-ply="2"]').waitFor();
  await page.getByText("Your move.",{exact:true}).waitFor();
  assert.equal(await page.locator('[data-ply="1"]').innerText(),"e4");
  await page.getByRole("button",{name:"Takeback",exact:true}).click();
  await page.waitForFunction(fen=>document.querySelector('[data-testid="bot-game"]')?.getAttribute("data-fen")===fen,original);
  await page.waitForTimeout(300); // the takeback animates for 200 ms; a drag can't start on a moving piece
  const from=await square("e2"),to=await square("e4");
  await page.mouse.move(from.x,from.y);await page.mouse.down();await page.mouse.move(to.x,to.y,{steps:12});await page.mouse.up();
  await page.locator('[data-ply="2"]').waitFor();
  await page.getByText("Your move.",{exact:true}).waitFor();
  await page.getByRole("button",{name:"Flip",exact:true}).click();
  assert.equal(await board.getAttribute("data-orientation"),"black");
  await page.getByRole("button",{name:"Resign",exact:true}).click();
  await page.getByRole("button",{name:"Resign game",exact:true}).click();
  await page.getByText("Saved on this device in",{exact:false}).waitFor();
  await page.goto(`${site}/games/`,{waitUntil:"networkidle"});
  await page.getByRole("row").filter({hasText:"Tumble"}).waitFor();
  await page.reload({waitUntil:"networkidle"});
  await page.getByRole("row").filter({hasText:"Tumble"}).waitFor();
  assert.equal(await page.getByRole("row").filter({hasText:"Tumble"}).count(),1);
  const [download]=await Promise.all([page.waitForEvent("download"),page.getByRole("button",{name:"PGN",exact:true}).click()]);
  assert.ok(download.suggestedFilename().endsWith(".pgn"));
  const pgn=readFileSync(await download.path(),"utf8");assert.match(pgn,/\[Result "0-1"\]/);assert.match(pgn,/1\. e4/);
  console.log("PASS desktop legal/illegal moves, takeback, drag, flip, resignation, reload persistence and PGN");
  await page.goto(`${site}/about/`,{waitUntil:"networkidle"});
  const credits=await page.getByRole("link",{name:"Engine binary checksums"}).getAttribute("href");
  assert.equal(credits,`${base}/engine/manifest.json`);
  const mobile=await browser.newContext({viewport:{width:390,height:844},isMobile:true,deviceScaleFactor:2,hasTouch:true});
  await preferFlat(mobile);const mp=await mobile.newPage();observe(mp);mp.setDefaultTimeout(35000);
  await mp.goto(`${site}/play/bot/?bot=zenith`,{waitUntil:"networkidle"});
  await mp.waitForFunction(()=>document.querySelector('[role="radio"][aria-checked="true"]')?.textContent.includes("Zenith"));
  await mp.getByText("Black",{exact:true}).click();await mp.getByText("3 + 2",{exact:true}).click();
  await mp.getByRole("button",{name:"Play Zenith",exact:true}).filter({visible:true}).click();
  await mp.locator('[data-ply="1"]').waitFor();await mp.getByText("Your move.",{exact:true}).waitFor();
  assert.equal(await mp.getByTestId("bot-game").getAttribute("data-orientation"),"black");
  assert.ok(await mp.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),"Mobile page overflows horizontally");
  await mp.goto(`${site}/games/`,{waitUntil:"networkidle"});await mp.getByText("No saved games yet.").waitFor();
  console.log("PASS mobile layout, Black selection, timed game, separate browser history");
  assert.deepEqual(errors,[],"Uncaught browser errors");assert.deepEqual(failed,[],"Failed local resource requests");
  console.log("PASS production export browser acceptance");
} finally {
  if(browser)await browser.close();
  server.kill();
  if(server.exitCode===null && server.signalCode===null)await once(server,"exit").catch(()=>{});
}
