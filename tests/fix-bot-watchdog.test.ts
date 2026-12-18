// Unit tests for the "game goes idle" fix: a bot whose engine hangs, crashes
// silently or answers with a broken limit still moves, and only gives up (with the
// Restart engine panel) after several automatic engine replacements.
import { test } from "node:test";
import assert from "node:assert/strict";

const mem = new Map<string, string>();
const memoryStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => { mem.set(k, v); },
  removeItem: (k: string) => { mem.delete(k); },
};
(globalThis as unknown as { window: unknown }).window = {
  localStorage: memoryStorage,
  addEventListener() {},
  removeEventListener() {},
  dispatchEvent() { return true; },
};
(globalThis as unknown as { localStorage: unknown }).localStorage = memoryStorage;

import { BotGameController } from "../src/game/BotGameController";
import { StockfishClient, chooseEngineFlavor, markThreadedEngineUnavailable, type EngineTransport } from "../src/engine/StockfishClient";
import { BOTS } from "../src/lib/bots";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn: () => boolean, ms = 8000) {
  const t = Date.now();
  while (!fn()) { if (Date.now() - t > ms) throw new Error("timeout"); await sleep(10); }
}

/** A fake engine. `hangs(worker, search)` decides whether a search never answers. */
function fakeEngine(hangs: (worker: number, search: number) => boolean, sent: string[] = []) {
  let workers = 0, searches = 0;
  const client = new StockfishClient((): EngineTransport => {
    const id = ++workers;
    const listeners: ((l: string) => void)[] = [];
    const emit = (l: string) => setTimeout(() => listeners.forEach((f) => f(l)), 0);
    return {
      send(cmd) {
        sent.push(cmd);
        if (cmd === "uci") { emit("option name UCI_Elo type spin default 1320 min 1320 max 3190"); emit("uciok"); }
        else if (cmd === "isready") emit("readyok");
        else if (cmd.startsWith("go")) {
          if (hangs(id, ++searches)) return; // no bestmove, no error: a silent stall
          emit("info depth 5 multipv 1 score cp 10 pv e7e5");
          emit("bestmove e7e5");
        }
      },
      onLine: (l) => listeners.push(l),
      onError: () => {},
      terminate: () => {},
    };
  }, { ready: 2_000, search: 30_000 });
  return { client, workers: () => workers };
}

const quickBot = { ...BOTS[9], thinkMs: [0, 0] as [number, number] };

test("a bot whose engine stalls silently is given a fresh engine and still moves", async () => {
  // The first worker's search hangs forever; the replacement answers.
  const { client, workers } = fakeEngine((worker) => worker === 1);
  const c = new BotGameController(client, { bot: quickBot, playerColor: "w", timeControl: null, botMoveWatchdogMs: 200 });
  c.attach();
  await waitFor(() => c.getState().engine.status === "ready");
  assert.ok(c.playerMove("e2", "e4"));
  await waitFor(() => c.canPlayerMove(), 4000);
  assert.equal(c.getState().history.length, 2, "the bot replied");
  assert.equal(c.getState().engine.status, "ready");
  assert.equal(workers(), 2, "one replacement engine");
  c.detach();
});

test("the bot only stops, with the error panel, after several replacements all stall", async () => {
  const { client, workers } = fakeEngine(() => true);
  const c = new BotGameController(client, { bot: quickBot, playerColor: "w", timeControl: null, botMoveWatchdogMs: 100 });
  c.attach();
  await waitFor(() => c.getState().engine.status === "ready");
  c.playerMove("e2", "e4");
  await waitFor(() => c.getState().engine.status === "error", 6000);
  assert.equal(c.getState().botThinking, false);
  assert.equal(workers(), 4, "the first engine plus three replacements");
  assert.equal(c.getState().history.length, 1, "no move was invented");
  c.detach();
});

test("pressing Restart engine after the error panel gets the bot moving again", async () => {
  let healthy = false;
  const { client } = fakeEngine(() => !healthy);
  const c = new BotGameController(client, { bot: quickBot, playerColor: "w", timeControl: null, botMoveWatchdogMs: 100 });
  c.attach();
  await waitFor(() => c.getState().engine.status === "ready");
  c.playerMove("e2", "e4");
  await waitFor(() => c.getState().engine.status === "error", 6000);
  healthy = true;
  c.restartEngine();
  await waitFor(() => c.canPlayerMove(), 4000);
  assert.equal(c.getState().history.length, 2);
  c.detach();
});

test("a takeback while the bot's engine is stalled leaves no stray bot move behind", async () => {
  const { client } = fakeEngine((worker) => worker === 1);
  const c = new BotGameController(client, { bot: quickBot, playerColor: "w", timeControl: null, botMoveWatchdogMs: 300 });
  c.attach();
  await waitFor(() => c.getState().engine.status === "ready");
  c.playerMove("e2", "e4");
  await sleep(50);
  c.takeback();
  assert.equal(c.getState().history.length, 0);
  await sleep(600);
  assert.equal(c.getState().history.length, 0, "the watchdog did not restart a cancelled move");
  assert.ok(c.canPlayerMove());
  c.detach();
});

test("a broken search limit (NaN or Infinity) is left out instead of crashing the engine", async () => {
  const sent: string[] = [];
  const { client } = fakeEngine(() => false, sent);
  const r1 = await client.search({ fen: "startpos", moves: [], go: { movetime: Number.NaN } });
  assert.equal(r1.bestmove, "e7e5");
  assert.ok(sent.includes("go movetime 1000"), "no usable limit: a one-second search");
  const r2 = await client.search({ fen: "startpos", moves: [], go: { depth: 6, movetime: Number.POSITIVE_INFINITY } });
  assert.equal(r2.bestmove, "e7e5");
  assert.ok(sent.includes("go depth 6"));
  assert.ok(!sent.some((c) => /NaN|Infinity/.test(c)));
  client.terminate();
});

test("bot games can ask for the single-threaded engine, and a broken threaded build is remembered", () => {
  assert.equal(chooseEngineFlavor({ isolated: true, cores: 8, singleThreaded: true }).flavor, "single");
  assert.equal(chooseEngineFlavor({ isolated: true, cores: 8 }).flavor, "threaded");
  markThreadedEngineUnavailable();
  assert.ok(Number(mem.get("riya-engine-threaded-failed")) > 0, "saved on the device for later visits");
  assert.equal(chooseEngineFlavor({ isolated: true, cores: 8 }).flavor, "single");
});
