import { test } from "node:test";
import assert from "node:assert/strict";
import { StockfishClient, parseInfo, type EngineTransport } from "../src/engine/StockfishClient";
import { chooseBotMove, timeBudget } from "../src/engine/botMove";
import { BOTS } from "../src/lib/bots";

const request = { fen: "start-test", moves: [], go: { depth: 3 } };
function fixture(mode: "normal" | "hang" | "error" | "not-ready" | "invalid-move" = "normal") {
  const commands: string[] = [];
  let workers = 0, stopped = 0;
  let readyCalls = 0;
  const client = new StockfishClient(() => {
    workers++;
    let line = (_: string) => {};
    let error = (_: string) => {};
    const transport: EngineTransport = {
      onLine: cb => { line = cb; }, onError: cb => { error = cb; },
      terminate: () => { stopped++; },
      send: cmd => {
        commands.push(cmd);
        if (cmd === "uci") {
          line("option name UCI_Elo type spin default 1320 min 1320 max 3190"); line("uciok");
        } else if (cmd === "isready") {
          if (++readyCalls === 1 || mode !== "not-ready") line("readyok");
        } else if (cmd.startsWith("go ")) {
          if (mode === "normal") { line("info depth 3 multipv 1 score cp 28 pv e2e4 e7e5"); line("bestmove e2e4"); }
          else if (mode === "error") error("worker crashed");
          else if (mode === "invalid-move") line("bestmove a1a8");
        } else if (cmd === "stop") line("bestmove e2e4");
      },
    };
    return transport;
  }, { ready: 35, search: 50 });
  return { client, commands, counts: () => ({ workers, stopped }) };
}

test("UCI handshake is shared; options and principal variation are parsed", async () => {
  const f = fixture();
  await Promise.all([f.client.init(), f.client.init()]);
  assert.equal(f.client.isLoaded, true);
  assert.equal(f.counts().workers, 1);
  assert.equal(f.client.clampOption("UCI_Elo", 400), 1320);
  await f.client.newGame();
  const result = await f.client.search(request);
  assert.equal(result.bestmove, "e2e4");
  assert.deepEqual(result.lines[0].pv, ["e2e4", "e7e5"]);
  assert.equal(result.lines[0].cp, 28);
  f.client.terminate();
  assert.equal(f.client.isLoaded, false);
});

test("queued and active searches cancel without returning a playable move", async () => {
  const f = fixture("hang"); await f.client.init();
  const a = f.client.search(request), b = f.client.search(request);
  await new Promise<void>(resolve => setImmediate(resolve));
  f.client.cancelAll();
  assert.equal((await a).cancelled, true); assert.equal((await b).cancelled, true);
  assert.equal(f.commands.filter(c => c.startsWith("go ")).length, 1);
  f.client.terminate();
});

test("search deadline resets an unresponsive worker", async () => {
  const f = fixture("hang");
  await assert.rejects(f.client.search(request), /search timed out/);
  assert.equal(f.client.isLoaded, false); assert.equal(f.counts().stopped, 1);
});

test("readiness deadline prevents an indefinitely blocked queue", async () => {
  const f = fixture("not-ready");
  await assert.rejects(f.client.search(request), /readiness timed out/);
  assert.equal(f.client.isLoaded, false);
});

test("worker crash rejects pending search and permits reinitialization", async () => {
  const f = fixture("error");
  await assert.rejects(f.client.search(request), /worker crashed/);
  await f.client.init(); assert.equal(f.counts().workers, 2);
  f.client.terminate();
});

test("shutdown rejects an active search", async () => {
  const f = fixture("hang"); await f.client.init();
  const a = f.client.search(request); const rejected = assert.rejects(a, /shut down/);
  await new Promise<void>(resolve => setImmediate(resolve)); f.client.terminate(); await rejected;
});

test("UCI parser handles mate, whitespace and bound-only lines", () => {
  assert.equal(parseInfo("info depth 12 score mate -2 pv a1a2")?.mate, -2);
  assert.equal(parseInfo("info  depth  5  score cp  23 pv e2e4")?.cp, 23);
  assert.equal(parseInfo("info depth 5 score cp 20 lowerbound pv e2e4"), null);
});

test("all ten bot configurations produce legal choices with the mocked engine", async () => {
  const f = fixture();
  assert.equal(new Set(BOTS.map(b => b.id)).size, 10);
  for (const bot of BOTS) {
    const choice = await chooseBotMove(f.client, bot, { startFen: "test", moves: [], legalMoves: ["e2e4", "d2d4"], random: () => 0.99 });
    assert.ok(choice && ["e2e4", "d2d4"].includes(choice.uci));
  }
  assert.ok(f.commands.includes("setoption name UCI_LimitStrength value true"));
  assert.ok(f.commands.includes("setoption name UCI_Elo value 2500"));
  assert.ok(f.commands.includes("setoption name Skill Level value 0"));
  f.client.terminate();
});

test("engine think-time budget stays below the remaining clock when possible", () => {
  assert.equal(timeBudget(1500, null), 1500); assert.equal(timeBudget(1500, 25), 5); assert.equal(timeBudget(1500, 0), 1);
});

test("an illegal engine response is never disguised as a random or valid move", async () => {
  const f = fixture("invalid-move");
  try {
    for (const bot of BOTS) {
      await assert.rejects(chooseBotMove(f.client, bot, {startFen: "test", moves: [], legalMoves: ["e2e4", "d2d4"], random: () => 0}), /no legal move/);
    }
  } finally { f.client.terminate(); }
});
