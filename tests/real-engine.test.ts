// Runs the actual installed browser engine files via the supported Node CLI.
// This is not a Web Worker/browser test or a measurement of Elo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { resolve } from "node:path";
import { Chess, DEFAULT_POSITION } from "chess.js";
import { StockfishClient, type EngineTransport } from "../src/engine/StockfishClient";
import { chooseBotMove } from "../src/engine/botMove";
import { BOTS } from "../src/lib/bots";
import { toUci, fromUci } from "../src/game/rules";

function installedEngine(): EngineTransport {
  const child = spawn(process.execPath, [resolve("public/engine/stockfish-19-lite-single.js")], { stdio: "pipe" });
  const lines = createInterface({ input: child.stdout });
  let errorListener = (_message: string) => {};
  let terminated = false;
  let diagnostics = "";
  child.stderr.on("data", (data: Buffer) => { diagnostics = (diagnostics + data.toString()).slice(-2000); });
  child.on("error", error => errorListener(error.message));
  child.stdin.on("error", error => { if (!terminated) errorListener(error.message); });
  child.on("close", (code, signal) => { if (!terminated) errorListener(`Stockfish exited (${code ?? signal}): ${diagnostics}`); });
  return {
    send: command => { child.stdin.write(command + "\n"); },
    onLine: listener => { lines.on("line", listener); },
    onError: listener => { errorListener = listener; },
    terminate: () => { terminated = true; lines.close(); child.kill(); },
  };
}

test("installed Stockfish initializes and returns legal moves for every bot, as white and black", {timeout: 150_000}, async t => {
  const engine = new StockfishClient(installedEngine);
  t.after(() => engine.terminate());
  await engine.init();
  for (const option of ["UCI_LimitStrength", "UCI_Elo", "Skill Level", "MultiPV"]) assert.ok(engine.options.has(option), `Missing ${option}`);
  for (const bot of BOTS) {
    for (const side of ["w", "b"] as const) {
      await engine.newGame();
      const chess = new Chess();
      if (side === "b") chess.move("e4");
      const legal = chess.moves({ verbose: true }).map(toUci);
      const choice = await chooseBotMove(engine, bot, {
        startFen: DEFAULT_POSITION, moves: chess.history({verbose:true}).map(toUci),
        legalMoves: legal, random: () => 0.99999,
      });
      assert.ok(choice && legal.includes(choice.uci), `Invalid move at ${bot.name} (${side})`);
      assert.equal(choice.source, "engine");
      assert.ok(chess.move(fromUci(choice.uci)));
      t.diagnostic(`${bot.name} / ${side}: ${choice.uci}`);
    }
  }
});
