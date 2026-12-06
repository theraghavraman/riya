import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { installEngine } from "../scripts/copy-engine.mjs";

function fixture(t, version = "19.0.1", {missing = false, badWasm = false, badLicence = false} = {}) {
  const base = mkdtempSync(join(tmpdir(), "engine-pack-"));
  t.after(() => rmSync(base, {recursive:true, force:true}));
  const pkg = join(base, "package"), out = join(base, "public");
  mkdirSync(join(pkg, "bin"), {recursive:true});
  writeFileSync(join(pkg, "package.json"), JSON.stringify({version}));
  const js = Buffer.from("// fixture only; not Stockfish\n");
  const wasm = Buffer.from(badWasm ? [1,2,3] : [0,97,115,109,1,0,0,0,0,1,0]);
  writeFileSync(join(pkg, "bin", "stockfish-19-lite-single.js"), js);
  if (!missing) writeFileSync(join(pkg, "bin", "stockfish-19-lite-single.wasm"), wasm);
  writeFileSync(join(pkg, "bin", "stockfish-19-lite.js"), js);
  writeFileSync(join(pkg, "bin", "stockfish-19-lite.wasm"), wasm);
  writeFileSync(join(pkg, "Copying.txt"), badLicence ? "fixture invalid licence" : readFileSync(new URL("../LICENSE", import.meta.url)));
  return {pkg, out, js, wasm};
}

test("pinned engine packaging preserves bytes and records checksums", t => {
  const {pkg,out,js,wasm} = fixture(t);
  const m = installEngine(pkg,out);
  assert.deepEqual(readFileSync(join(out,"stockfish-19-lite-single.js")),js);
  assert.deepEqual(readFileSync(join(out,"stockfish-19-lite-single.wasm")),wasm);
  assert.equal(m.files["stockfish-19-lite-single.wasm"].sha256,createHash("sha256").update(wasm).digest("hex"));
  assert.deepEqual(readFileSync(join(out,"stockfish-19-lite.js")),js);
  assert.deepEqual(readFileSync(join(out,"stockfish-19-lite.wasm")),wasm);
  assert.equal(m.files["stockfish-19-lite.wasm"].sha256,createHash("sha256").update(wasm).digest("hex"));
  assert.match(readFileSync(join(out,"SOURCE.txt"),"utf8"),/v19\.0\.1/);
  assert.deepEqual(JSON.parse(readFileSync(join(out,"manifest.json"),"utf8")),m);
});
for (const [name,version,options,error] of [
  ["wrong package version", "18.0.0", {}, /Expected Stockfish/],
  ["missing WASM", "19.0.1", {missing:true}, /pair missing/],
  ["invalid WASM", "19.0.1", {badWasm:true}, /Invalid or empty/],
  ["invalid licence", "19.0.1", {badLicence:true}, /GPL version 3/],
]) test(`packaging rejects ${name}`, t => {
  const {pkg,out} = fixture(t,version,options);
  assert.throws(() => installEngine(pkg,out),error);
  assert.equal(existsSync(out),false);
});
