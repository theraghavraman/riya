// Game Review against the installed Stockfish on two well-known games.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { resolve } from "node:path";
import { StockfishClient, type EngineTransport } from "../src/engine/StockfishClient";
import { analyzeGame, parseStudy, type PositionScore } from "../src/analysis/game";
import { reviewGame } from "../src/analysis/review";

function installedEngine(): EngineTransport {
  const child = spawn(process.execPath, [resolve("public/engine/stockfish-19-lite-single.js")], { stdio: "pipe" });
  const lines = createInterface({ input: child.stdout });
  let errorListener = (_m: string) => {}; let terminated = false;
  child.on("close", code => { if (!terminated) errorListener(`Stockfish exited (${code})`); });
  return { flavor: "single", setup: [], send: c => { child.stdin.write(c + "\n"); }, onLine: l => { lines.on("line", l); }, onError: l => { errorListener = l; }, terminate: () => { terminated = true; lines.close(); child.kill(); } };
}

async function review(engine: StockfishClient, pgn: string) {
  const s = parseStudy(pgn, "pgn"); let scores: PositionScore[] = [];
  await analyzeGame(engine, s, 14, sc => { scores = sc; }, () => false, 2);
  return reviewGame(s, scores);
}

test("Game Review finds Morphy's brilliant queen sacrifice and a mate-allowing blunder", { timeout: 180_000 }, async t => {
  const engine = new StockfishClient(() => installedEngine());
  t.after(() => engine.terminate());
  await engine.init();
  const opera = await review(engine, "1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0");
  assert.equal(opera.complete, true);
  assert.equal(opera.moves[30].san, "Qb8+"); assert.equal(opera.moves[30].cls, "brilliant");
  assert.equal(opera.moves[32].coach.headline, "Rd8# is checkmate!");
  assert.equal(opera.opening?.name, "Philidor Defence");
  assert.ok(opera.sides.w.accuracy! > opera.sides.b.accuracy!);
  assert.ok(opera.sides.w.rating! > opera.sides.b.rating!);
  const scholar = await review(engine, "1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0");
  assert.equal(scholar.moves[5].cls, "blunder");
  assert.match(scholar.moves[5].coach.detail.join(" "), /allows mate in 1, starting with Qxf7#/);
  assert.ok(scholar.keyPlies.includes(6));
});
