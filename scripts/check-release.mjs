// Mechanical pre-publication checks only; no legal compliance certification.
import { existsSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
if (existsSync(".env")) process.loadEnvFile(".env");
const failures = [];
const expect = (ok, reason) => { if (!ok) failures.push(reason); };
const json = path => JSON.parse(readFileSync(path,"utf8"));
const pkg = json("package.json"), lock = json("package-lock.json"), release = json("src/data/engine-release.json");
expect(pkg.license === "GPL-3.0-only" && lock.packages[""].license === pkg.license, "Project licence metadata mismatch");
expect(existsSync("LICENSE") && existsSync("public/credits/project-license.txt") && readFileSync("LICENSE").equals(readFileSync("public/credits/project-license.txt")), "Public project licence missing or inconsistent");
for (const key of ["NEXT_PUBLIC_PROJECT_SOURCE_URL", "NEXT_PUBLIC_ENGINE_SOURCE_URL", "NEXT_PUBLIC_VARIANT_SOURCE_URL"]) {
  let valid = false;
  try { const url = new URL(process.env[key]); valid = url.protocol === "https:" && !url.username && !url.password; } catch {}
  expect(valid, `${key} must be an HTTPS download URL for the exact corresponding source`);
}
if (existsSync("public/engine/manifest.json")) {
  const m = json("public/engine/manifest.json");
  expect(m.packageVersion === release.packageVersion && pkg.dependencies.stockfish === release.packageVersion && lock.packages["node_modules/stockfish"].version === release.packageVersion, "Stockfish version mismatch");
  for (const name of [release.script, release.wasm, release.threadedScript, release.threadedWasm, "COPYING.txt"]) {
    const file = join("public/engine",name);
    if (!existsSync(file)) { failures.push(`Missing ${file}`); continue; }
    const bytes = readFileSync(file);
    expect(m.files?.[name]?.bytes === bytes.length && m.files?.[name]?.sha256 === createHash("sha256").update(bytes).digest("hex"), `Hash/size mismatch: ${file}`);
  }
  expect(existsSync("public/engine/SOURCE.txt"), "Engine source information missing");
} else failures.push("Engine assets not installed; run npm ci");
expect(existsSync("public/credits/notices/index.json"), "Third-party notice inventory missing; run npm ci");
if (existsSync("public/variant-engine/manifest.json")) {
  const m=json("public/variant-engine/manifest.json");
  expect(m.version===pkg.dependencies["ffish-es6"] && m.version===lock.packages["node_modules/ffish-es6"].version,"Variant package version mismatch");
  for(const name of ["ffish.js","ffish.wasm"]){const path=join("public/variant-engine",name);if(!existsSync(path)){failures.push(`Missing ${path}`);continue;}const bytes=readFileSync(path);expect(m.files?.[name]?.bytes===bytes.length&&m.files?.[name]?.sha256===createHash("sha256").update(bytes).digest("hex"),`Variant hash/size mismatch: ${path}`);}
  expect(existsSync("public/variant-engine/COPYING.txt"),"Variant GPL licence missing");
} else failures.push("Variant rules not installed; run npm ci");
if (failures.length) { console.error("Public release checks FAILED:\n- " + failures.join("\n- ")); process.exitCode = 1; }
else console.log("Mechanical release checks passed. Still verify public source availability, exact complete corresponding source (including NNUE/build files), third-party notice completeness, and all runtime acceptance checks manually.");
