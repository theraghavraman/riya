// Local integration test. Start the app and migrate the local test DB first.
// Creates one disposable guest game; no production endpoints are permitted.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createHash } from "node:crypto";

const base = new URL(process.env.PHASE1_TEST_URL || "http://localhost:3000");
if (!["localhost", "127.0.0.1", "[::1]"].includes(base.hostname)) throw new Error("Test URL must be loopback; use a disposable database.");
const get = (path, headers = {}) => fetch(new URL(path, base), {headers, signal: AbortSignal.timeout(45_000)});

test("Phase 1 pages and exact engine assets are served", {timeout: 120_000}, async () => {
  for (const path of ["/", "/play/bot", "/games", "/about", "/credits/project-license.txt", "/credits/dependencies.json", "/credits/notices/index.json", "/engine/COPYING.txt", "/engine/SOURCE.txt"]) {
    const r = await get(path); assert.equal(r.status, 200, path); await r.arrayBuffer();
  }
  const manifestResponse = await get("/engine/manifest.json");
  assert.equal(manifestResponse.status, 200);
  const manifest = await manifestResponse.json();
  assert.equal(manifest.packageVersion, "19.0.1");
  for (const name of ["stockfish-lite-single.js", "stockfish-lite-single.wasm"]) {
    const r = await get(`/engine/${name}`); assert.equal(r.status, 200);
    assert.match(r.headers.get("content-type") || "", name.endsWith("wasm") ? /application\/wasm/i : /javascript|ecmascript/i);
    const bytes = Buffer.from(await r.arrayBuffer());
    assert.equal(createHash("sha256").update(bytes).digest("hex"), manifest.files[name].sha256);
  }
});

test("save PGN, retry with same UUID, retrieve only in the same guest session", {timeout: 120_000}, async () => {
  const id = randomUUID();
  const payload = {clientGameId:id, botId:"tumble", playerColor:"w", timeControl:null, result:"0-1", termination:"resign", pgn:'[Event "Phase 1 smoke test"]\n[White "Guest"]\n[Black "Tumble"]\n[Result "0-1"]\n[TimeControl "-"]\n\n1. e4 0-1'};
  const post = (body, cookie) => fetch(new URL("/api/games", base), {method:"POST", headers:{"content-type":"application/json", ...(cookie ? {cookie}: {})}, body:JSON.stringify(body), signal:AbortSignal.timeout(45_000)});
  const r = await post(payload); assert.equal(r.status, 201, await r.clone().text());
  const cookie = r.headers.getSetCookie().find(c => c.startsWith("guest_id="))?.split(";")[0];
  assert.ok(cookie, "Expected guest cookie");
  assert.equal((await r.json()).id, id);
  const retry = await post(payload,cookie); assert.equal(retry.status,201); assert.equal((await retry.json()).id,id);
  const game = await get(`/api/games/${id}/pgn`, {cookie}); assert.equal(game.status,200);
  assert.match(await game.text(), /e4 0-1/);
  assert.match(game.headers.get("content-disposition") || "", /attachment/);
  const listing = await get("/games",{cookie}); assert.equal(listing.status,200);
  assert.ok((await listing.text()).includes(`/api/games/${id}/pgn`));
  assert.equal((await get(`/api/games/${id}/pgn`)).status,404);
  const bad = await post({...payload,clientGameId:randomUUID(),result:"1-0"},cookie); assert.equal(bad.status,400);
});
