// With the installed Stockfish: every lesson game against the engine can be won within its move
// limit (the engine plays both sides), and the square-of-the-pawn example is a won race.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { resolve } from "node:path";
import { Chess } from "chess.js";
import { StockfishClient, type EngineTransport } from "../src/engine/StockfishClient";
import { fenOf, LESSONS, lessonById, type PlayStep } from "../src/lib/lessons";
import { drillStatus, verifyResult, type EndgameDrill } from "../src/lib/endgames";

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
const OPTIONS = { "Skill Level": 20, UCI_LimitStrength: false, MultiPV: 1 };
const asDrill = (p: PlayStep): EndgameDrill => ({ id: "lesson", title: "", group: "Basic mates", fen: fenOf(p.position), goal: p.goal, par: p.par, limit: p.limit, summary: "", tip: "" });

test("every lesson game against the engine is winnable within its limit", { timeout: 300_000 }, async t => {
  const engine = new StockfishClient(() => installedEngine());
  t.after(() => engine.terminate());
  await engine.init();
  for (const l of LESSONS) for (const step of l.steps) {
    if (step.kind !== "play") continue;
    const drill = asDrill(step);
    await engine.newGame();
    const c = new Chess(drill.fen), player = c.turn(), moves: string[] = [];
    let status = drillStatus(drill, c, player, 0), mine = 0;
    while (status.state === "playing") {
      const r = await engine.search({ fen: drill.fen, moves, options: OPTIONS, go: { movetime: c.turn() === player ? 400 : 150 } });
      assert.ok(r.bestmove, `${l.id}: engine move`);
      const m = c.move({ from: r.bestmove!.slice(0, 2), to: r.bestmove!.slice(2, 4), promotion: r.bestmove![4] });
      moves.push(r.bestmove!);
      if (m.color === player) mine++;
      status = drillStatus(drill, c, player, mine, m.color === player && !!m.promotion);
      if (status.state === "verify") {
        const v = await engine.search({ fen: drill.fen, moves, options: OPTIONS, go: { movetime: 900 } });
        status = verifyResult(drill, v.lines[0]?.cp ?? null, v.lines[0]?.mate ?? null);
      }
    }
    assert.equal(status.state, "won", `${l.id}: ${"reason" in status ? status.reason : ""}`);
    assert.ok(mine <= step.limit, `${l.id}: won in ${mine} of ${step.limit} moves`);
    t.diagnostic(`${l.id} (${step.goal}): won in ${mine} moves, par ${step.par}, limit ${step.limit}`);
  }
});

test("the square-of-the-pawn example is a won race for White", { timeout: 60_000 }, async t => {
  const engine = new StockfishClient(() => installedEngine());
  t.after(() => engine.terminate());
  await engine.init();
  const step = lessonById("endgame-pawn")!.steps[1] as { position: { fen: string } };
  const r = await engine.search({ fen: step.position.fen, moves: [], options: OPTIONS, go: { movetime: 1500 } });
  const top = r.lines[0];
  // Black to move: a large negative score (or being mated) means White wins.
  assert.ok((top.mate !== null && top.mate < 0) || (top.cp ?? 0) <= -500, `${top.cp}/${top.mate}`);
});
