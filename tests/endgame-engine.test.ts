// Checks with the installed Stockfish that every endgame drill is what it claims:
// winning drills are winning for the player, drawing drills are level.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { resolve } from "node:path";
import { StockfishClient, type EngineTransport } from "../src/engine/StockfishClient";
import { ENDGAME_DRILLS } from "../src/lib/endgames";

function installedEngine(): EngineTransport {
  const child = spawn(process.execPath, [resolve("public/engine/stockfish-19-lite-single.js")], { stdio: "pipe" });
  const lines = createInterface({ input: child.stdout });
  let errorListener = (_message: string) => {};
  let terminated = false;
  child.on("close", code => { if (!terminated) errorListener(`Stockfish exited (${code})`); });
  return {
    flavor: "single", setup: [],
    send: command => { child.stdin.write(command + "\n"); },
    onLine: listener => { lines.on("line", listener); },
    onError: listener => { errorListener = listener; },
    terminate: () => { terminated = true; lines.close(); child.kill(); },
  };
}

test("endgame drills have the evaluation their goal promises", { timeout: 120_000 }, async t => {
  const engine = new StockfishClient(() => installedEngine());
  t.after(() => engine.terminate());
  await engine.init();
  for (const drill of ENDGAME_DRILLS) {
    await engine.newGame();
    const r = await engine.search({ fen: drill.fen, moves: [], options: { "Skill Level": 20, UCI_LimitStrength: false, MultiPV: 1 }, go: { movetime: 1500 } });
    const line = r.lines[0];
    assert.ok(line, drill.id);
    if (drill.goal === "draw") assert.ok(line.mate === null && Math.abs(line.cp ?? 0) < 150, `${drill.id} should be level: ${line.cp}/${line.mate}`);
    // The bishop mates are too deep for a short search, so they get a lower bar; on a slow CI machine the
    // two-bishop mate can show about +3.7 after 1.5 s. Both must still clearly favour the player.
    else {
      const bar = drill.id === "kbn-k" ? 100 : drill.id === "kbb-k" ? 250 : 400;
      assert.ok((line.mate !== null && line.mate > 0) || (line.cp ?? 0) >= bar, `${drill.id} should be winning: ${line.cp}/${line.mate}`);
    }
  }
});
