import { existsSync, readFileSync, statSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { verifyCatalog } from "./puzzle-data.mjs";
import { createHash } from "node:crypto";
if (existsSync(".env")) process.loadEnvFile(".env");
const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const files = ["index.html","play/bot/index.html","games/index.html","about/index.html","404.html","puzzles/index.html","puzzles/daily/index.html","puzzles/themes/index.html","puzzles/sprint/index.html","puzzles/stats/index.html","puzzle-data/manifest.json","engine/stockfish-19-lite-single.js","engine/stockfish-19-lite-single.wasm","engine/manifest.json","engine/COPYING.txt","engine/SOURCE.txt","credits/project-license.txt","credits/dependencies.json","credits/notices/index.json","sounds/move.wav","sounds/capture.wav","sounds/check.wav"];
for (const f of files) if (!existsSync(join("out",f)) || !statSync(join("out",f)).size) throw new Error(`Missing static export: ${f}`);
for (const id of ["chess960","three-check","king-of-the-hill","crazyhouse","atomic","antichess","horde","racing-kings","duck-chess","fog-of-war"]) files.push(`variants/${id}/index.html`);
files.push("variants/bughouse/index.html","variants/four-player/index.html","analysis/index.html","settings/index.html","notifications/index.html","competitions/index.html","puzzles/duel/index.html","learn/index.html","learn/openings/index.html","train/index.html","train/coordinates/index.html","train/knight/index.html","train/openings/index.html","train/endgames/index.html","train/editor/index.html","profile/index.html");
files.push("variants/index.html","variant-engine/variant-worker.js","variant-engine/ffish.js","variant-engine/ffish.wasm","variant-engine/manifest.json","variant-engine/COPYING.txt");
for (const f of files) if (!existsSync(join("out",f)) || !statSync(join("out",f)).size) throw new Error(`Missing static export: ${f}`);
const vm=JSON.parse(readFileSync("out/variant-engine/manifest.json","utf8"));
for(const [name,entry] of Object.entries(vm.files)){const bytes=readFileSync(join("out/variant-engine",name));if(bytes.length!==entry.bytes||createHash("sha256").update(bytes).digest("hex")!==entry.sha256)throw Error(`Variant rules integrity failed: ${name}`);}
const manifest = JSON.parse(readFileSync("out/engine/manifest.json","utf8"));
for (const [name, entry] of Object.entries(manifest.files)) {
  const bytes = readFileSync(join("out/engine",name));
  if (bytes.length !== entry.bytes || createHash("sha256").update(bytes).digest("hex") !== entry.sha256) throw new Error(`Export engine integrity failed: ${name}`);
}
for (const file of files.filter(f=>f.endsWith("index.html"))) {
  const html=readFileSync(join("out",file),"utf8");
  if (!html.includes(`${base}/_next/`)) throw new Error(`Incorrect Next.js asset prefix in ${file}`);
  if (base && /(?:src|href)="\/_next\//.test(html)) throw new Error(`Root-relative Next.js asset in ${file}`);
}
const puzzleManifest=JSON.parse(readFileSync("out/puzzle-data/manifest.json","utf8"));
verifyCatalog("out/puzzle-data",{expected:puzzleManifest.count,requireImported:false});
const about=readFileSync("out/about/index.html","utf8");
for (const path of ["/engine/manifest.json","/engine/COPYING.txt","/credits/project-license.txt","/credits/notices/index.json"]) if (!about.includes(`href="${base}${path}"`)) throw new Error(`Missing prefixed credit asset: ${path}`);
if (existsSync("out/api")) throw new Error("Dynamic server API leaked into export.");
writeFileSync("out/.nojekyll", "");
function size(dir) { return readdirSync(dir,{withFileTypes:true}).reduce((n,e)=>n+(e.isDirectory()?size(join(dir,e.name)):statSync(join(dir,e.name)).size),0); }
const bytes=size("out");
if(bytes>1_000_000_000)throw new Error("GitHub Pages site exceeds 1 GB.");
console.log(`Static export verified (${bytes} bytes), basePath=${base||"/"}.`);
