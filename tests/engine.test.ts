import { test } from "node:test";
import assert from "node:assert/strict";
import { StockfishClient, chooseEngineFlavor, pageAwareTimeout, parseInfo, type EngineTransport } from "../src/engine/StockfishClient";
import { LIMITED_EVAL_DEPTH, chooseBotMove, strengthPickDepth, timeBudget } from "../src/engine/botMove";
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

test("strength-limited bots stop searching once Stockfish has picked its move", async () => {
  // Pick depth = 1 + floor(skill level) for Stockfish 19's UCI_Elo mapping.
  assert.equal(strengthPickDepth(1320), 1);
  assert.equal(strengthPickDepth(1500), 2);
  assert.equal(strengthPickDepth(1900), 4);
  assert.equal(strengthPickDepth(2200), 6);
  assert.equal(strengthPickDepth(2500), 7);
  assert.equal(strengthPickDepth(3190), 19);
  const f = fixture();
  for (const bot of BOTS) {
    f.commands.length = 0;
    await chooseBotMove(f.client, bot, { startFen: "test", moves: [], legalMoves: ["e2e4", "d2d4"], random: () => 0.99 });
    const go = f.commands.find(c => c.startsWith("go "));
    if (bot.strategy.kind === "limited") {
      const depth = Math.max(strengthPickDepth(bot.strategy.elo), LIMITED_EVAL_DEPTH);
      assert.equal(go, `go depth ${depth} movetime ${bot.strategy.movetimeMs}`, bot.name);
    } else if (bot.strategy.kind === "full") {
      assert.equal(go, `go movetime ${bot.strategy.movetimeMs}`, bot.name);
    }
  }
  f.client.terminate();
});

test("restart replaces a crashed worker with a working one", async () => {
  const f = fixture("error");
  await assert.rejects(f.client.search(request), /worker crashed/);
  await f.client.restart();
  assert.equal(f.client.isLoaded, true);
  assert.equal(f.counts().workers, 2);
  f.client.terminate();
});

test("a deadline that fires long after it was due waits for the worker instead of failing", async () => {
  // Simulates a frozen page: the clock jumps forward between arming and firing.
  const realNow = Date.now;
  let expired = 0;
  let skew = 0;
  Date.now = () => realNow() + skew;
  try {
    const cancel = pageAwareTimeout(10, () => { expired++; });
    skew = 60_000; // the page "slept" for a minute
    await new Promise(r => setTimeout(r, 40));
    assert.equal(expired, 0, "a late timer must not report a timeout");
    cancel();
    const cancelNormal = pageAwareTimeout(10, () => { expired++; });
    await new Promise(r => setTimeout(r, 40));
    assert.equal(expired, 1, "an on-time deadline still expires");
    cancelNormal();
  } finally { Date.now = realNow; }
});

test("the multi-threaded build is chosen only when the page is isolated and cores are free", () => {
  assert.equal(chooseEngineFlavor({ isolated: false, cores: 8 }).flavor, "single");
  assert.equal(chooseEngineFlavor({ isolated: true, cores: 2 }).flavor, "single", "one core must stay free for the page");
  const four = chooseEngineFlavor({ isolated: true, cores: 4, memoryGb: 8 });
  assert.deepEqual([four.flavor, four.threads, four.hashMb], ["threaded", 3, 64]);
  assert.match(four.url, /stockfish-19-lite\.js$/);
  assert.equal(chooseEngineFlavor({ isolated: true, cores: 32 }).threads, 8);
  assert.equal(chooseEngineFlavor({ isolated: true, cores: 4, memoryGb: 2 }).hashMb, 32);
  assert.equal(chooseEngineFlavor({ isolated: true, cores: 4 }).hashMb, 32, "unknown memory uses the smaller table");
});

test("a multi-threaded engine that crashes is replaced by the single-threaded build", async () => {
  const built: string[] = [];
  const commands: string[] = [];
  const client = new StockfishClient(() => {
    const choice = chooseEngineFlavor({ isolated: true, cores: 4 });
    built.push(choice.flavor);
    let line = (_: string) => {}, error = (_: string) => {};
    return {
      flavor: choice.flavor,
      threads: choice.threads,
      setup: choice.flavor === "threaded" ? [`setoption name Threads value ${choice.threads}`] : [],
      onLine: cb => { line = cb; }, onError: cb => { error = cb; }, terminate: () => {},
      send: cmd => {
        commands.push(cmd);
        if (cmd === "uci") line("uciok");
        else if (cmd === "isready") line("readyok");
        else if (cmd.startsWith("go ")) {
          if (choice.flavor === "threaded") error("out of memory");
          else { line("info depth 3 multipv 1 score cp 1 pv e2e4"); line("bestmove e2e4"); }
        }
      },
    };
  }, { ready: 50, search: 50 });
  await client.init();
  assert.equal(client.flavor, "threaded");
  assert.ok(commands.includes("setoption name Threads value 3"), "threads are configured after the handshake");
  await assert.rejects(client.search(request), /out of memory/);
  await client.restart();
  assert.equal(client.flavor, "single");
  assert.equal((await client.search(request)).bestmove, "e2e4");
  assert.deepEqual(built, ["threaded", "single"]);
  client.terminate();
});
