// Unit tests for the bot-play fixes: premove recaptures, short games not saved,
// draw offers only on your turn, clocks idle until the first move, damaged saved
// records skipped, per-search timeouts, clock paused during an engine restart,
// and the UUID fallback.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Chess } from "chess.js";

// A minimal browser stand-in so saves and the "assisted" list use in-memory storage.
const mem = new Map<string, string>();
const memoryStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); } };
(globalThis as unknown as { window: unknown }).window = {
  localStorage: memoryStorage,
  addEventListener() {},
  removeEventListener() {},
  dispatchEvent() { return true; },
};

import { premoveTargets } from "../src/game/premoves";
import { BotGameController, randomUuid } from "../src/game/BotGameController";
import { ChessClock } from "../src/game/ChessClock";
import { StockfishClient, type EngineTransport } from "../src/engine/StockfishClient";
import { BOTS } from "../src/lib/bots";
import { loadAssisted } from "../src/lib/botRating";
import { backupKey, readRecords, writeRecord } from "../src/lib/localStorageStore";
import { LOCAL_GAMES_KEY, loadLocalGames, saveLocalGame } from "../src/lib/localGames";
import { buildPgn } from "../src/lib/pgn";
import { win } from "../src/game/rules";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn: () => boolean, ms = 8000) {
  const t = Date.now();
  while (!fn()) { if (Date.now() - t > ms) throw new Error("timeout"); await sleep(10); }
}
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

interface FakeOptions {
  /** Delay before each search answers, in ms. */
  goDelay?: number;
  /** Return true to crash the worker on this search instead of answering. */
  crash?: (worker: number) => boolean;
  /** Delay before a worker finishes its handshake, in ms. */
  handshakeDelay?: (worker: number) => number;
}

function fakeEngine(script: string[], opts: FakeOptions = {}) {
  let i = 0, workers = 0;
  const client = new StockfishClient((): EngineTransport => {
    const id = ++workers;
    const listeners: ((l: string) => void)[] = [];
    let onError = (_: string) => {};
    const emit = (l: string, delay = 0) => setTimeout(() => listeners.forEach((f) => f(l)), delay);
    return {
      send(cmd) {
        if (cmd === "uci") {
          const d = opts.handshakeDelay?.(id) ?? 0;
          emit("option name UCI_Elo type spin default 1320 min 1320 max 3190", d);
          emit("uciok", d);
        } else if (cmd === "isready") emit("readyok");
        else if (cmd.startsWith("go")) {
          if (opts.crash?.(id)) { setTimeout(() => onError("worker crashed"), 0); return; }
          const m = script[i++];
          emit(`info depth 5 multipv 1 score cp -20 pv ${m}`, opts.goDelay ?? 0);
          emit(`bestmove ${m}`, opts.goDelay ?? 0);
        }
      },
      onLine: (l) => listeners.push(l),
      onError: (f) => { onError = f; },
      terminate: () => {},
    };
  });
  return { client, workers: () => workers };
}

const quickBot = { ...BOTS[9], thinkMs: [0, 0] as [number, number] };

// ---- premoves ----

test("a premove may target a square held by your own piece (recapture), and rays stop there", () => {
  const c = new Chess();
  const knight = premoveTargets(c.fen(), "w", "g1");
  assert.deepEqual(knight.find((t) => t.square === "e2"), { square: "e2", capture: false });
  const rook = premoveTargets(c.fen(), "w", "a1").map((t) => t.square);
  assert.ok(rook.includes("a2"), "own pawn square is a target");
  assert.ok(!rook.includes("a3"), "the ray stops at the own piece");
  // A pawn can recapture diagonally onto its own knight's square, but never push onto it.
  const fen = "4k3/8/8/8/8/4N3/3P4/4K3 w - - 0 1";
  const pawn = premoveTargets(fen, "w", "d2");
  assert.deepEqual(pawn.find((t) => t.square === "e3"), { square: "e3", capture: false });
  const blocked = premoveTargets("4k3/8/8/8/8/3N4/3P4/4K3 w - - 0 1", "w", "d2").map((t) => t.square);
  assert.ok(!blocked.includes("d3") && !blocked.includes("d4"), "pushes stop at an own piece");
  // Enemy pieces still count as captures.
  const enemy = premoveTargets("4k3/8/8/8/8/4n3/3P4/4K3 w - - 0 1", "w", "d2");
  assert.deepEqual(enemy.find((t) => t.square === "e3"), { square: "e3", capture: true });
});

// ---- short games ----

test("resigning before two plies aborts: no result, not saved", async () => {
  const { client } = fakeEngine(["e2e4"]);
  const c = new BotGameController(client, { bot: quickBot, playerColor: "b", timeControl: null });
  c.attach();
  await waitFor(() => c.canPlayerMove());
  assert.equal(c.getState().history.length, 1);
  assert.equal(c.canAbort(), true);
  const before = mem.get(LOCAL_GAMES_KEY);
  c.resign();
  const s = c.getState();
  assert.equal(s.status, "over");
  assert.equal(s.aborted, true);
  assert.equal(s.outcome, null);
  assert.equal(s.save.state, "skipped");
  await sleep(20);
  assert.equal(mem.get(LOCAL_GAMES_KEY), before, "nothing was written to My games");
  c.detach();
});

test("a game of two or more plies is still saved on resignation", async () => {
  const { client } = fakeEngine(["e7e5"]);
  const c = new BotGameController(client, { bot: quickBot, playerColor: "w", timeControl: null });
  c.attach();
  await waitFor(() => c.getState().engine.status === "ready");
  c.playerMove("e2", "e4");
  await waitFor(() => c.canPlayerMove());
  assert.equal(c.canAbort(), false);
  c.resign();
  await waitFor(() => c.getState().save.state !== "saving" && c.getState().save.state !== "idle");
  assert.equal(c.getState().outcome?.termination, "resign");
  assert.equal(c.getState().save.state, "saved");
  assert.ok(!loadAssisted().has(c.gameId), "a normal resignation stays rated");
  c.detach();
});

test("resigning while the engine is in error marks the game unrated", async () => {
  let healthy = true;
  const { client } = fakeEngine(["e2e4"], { crash: () => !healthy });
  const c = new BotGameController(client, { bot: quickBot, playerColor: "b", timeControl: null });
  c.attach();
  await waitFor(() => c.canPlayerMove());
  healthy = false;
  c.playerMove("e7", "e5");
  await waitFor(() => c.getState().engine.status === "error");
  c.resign();
  assert.equal(c.getState().outcome?.termination, "resign");
  assert.ok(loadAssisted().has(c.gameId), "the game is on the assisted (unrated) list");
  c.detach();
});

// ---- draw offers ----

test("no draw offer while the bot is thinking", async () => {
  const { client } = fakeEngine(["e7e5"], { goDelay: 300 });
  const c = new BotGameController(client, { bot: quickBot, playerColor: "w", timeControl: null });
  c.attach();
  await waitFor(() => c.getState().engine.status === "ready");
  assert.equal(c.canOfferDraw(), true, "allowed on your own turn");
  c.playerMove("e2", "e4");
  assert.equal(c.getState().botThinking, true);
  assert.equal(c.canOfferDraw(), false);
  const line = c.getState().botLine;
  c.offerDraw();
  assert.equal(c.getState().botLine, line, "the offer is ignored");
  assert.equal(c.getState().drawOfferAvailableAtPly, 0);
  await waitFor(() => c.canPlayerMove());
  assert.equal(c.canOfferDraw(), true);
  c.detach();
});

// ---- clocks ----

test("ChessClock.press works with no clock running", () => {
  const clock = new ChessClock({ initialSec: 60, incrementSec: 2 });
  assert.equal(clock.active, null);
  clock.press("w");
  assert.equal(clock.active, "b");
  assert.equal(clock.read("w"), 60_000, "white isn't charged or credited for a move made with no clock running");
});

test("clocks don't run before the first move", async () => {
  const { client } = fakeEngine(["e7e5"]);
  const c = new BotGameController(client, { bot: quickBot, playerColor: "w", timeControl: { initialSec: 60, incrementSec: 0 } });
  c.attach();
  await waitFor(() => c.getState().engine.status === "ready");
  assert.equal(c.getClock()?.running, null);
  await sleep(250);
  assert.equal(c.getClock()?.w, 60_000);
  c.playerMove("e2", "e4");
  await waitFor(() => c.canPlayerMove());
  assert.equal(c.getClock()?.running, "w", "after the bot's reply White's clock runs");
  c.detach();
});

test("the bot's clock is paused while a failed engine restarts", async () => {
  const { client, workers } = fakeEngine(["e7e5"], { crash: (w) => w === 1, handshakeDelay: (w) => (w === 2 ? 400 : 0) });
  const c = new BotGameController(client, { bot: quickBot, playerColor: "w", timeControl: { initialSec: 60, incrementSec: 0 } });
  c.attach();
  await waitFor(() => c.getState().engine.status === "ready");
  c.playerMove("e2", "e4");
  await waitFor(() => workers() === 2);
  const during = c.getClock();
  assert.equal(during?.running, null, "no clock runs during the restart");
  await sleep(200);
  assert.equal(c.getClock()?.b, during?.b, "the bot isn't charged for the restart");
  await waitFor(() => c.getState().history.length === 2);
  assert.equal(c.getState().engine.status, "ready");
  assert.equal(c.getClock()?.running, "w");
  c.detach();
});

// ---- engine ----

test("a search can carry its own timeout", async () => {
  const client = new StockfishClient((): EngineTransport => {
    const listeners: ((l: string) => void)[] = [];
    const emit = (l: string) => setTimeout(() => listeners.forEach((f) => f(l)), 0);
    return {
      send(cmd) { if (cmd === "uci") emit("uciok"); else if (cmd === "isready") emit("readyok"); },
      onLine: (l) => listeners.push(l), onError: () => {}, terminate: () => {},
    };
  }, { ready: 5_000, search: 60_000 });
  const started = Date.now();
  await assert.rejects(client.search({ fen: new Chess().fen(), moves: [], go: { movetime: 10 }, timeoutMs: 80 }), /search timed out/);
  assert.ok(Date.now() - started < 3_000);
});

// ---- storage ----

type Rec = { id: string; createdAt: string; pgn: string };
const valid = (r: unknown): r is Rec => !!r && typeof r === "object" && ["id", "createdAt", "pgn"].every((k) => typeof (r as Record<string, unknown>)[k] === "string");
function memory() { const m = new Map<string, string>(); return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } }; }

test("an invalid stored record is skipped and the original is backed up before rewriting", () => {
  const s = memory();
  const good = { id: "a", createdAt: "2026-12-06T00:00:00Z", pgn: "one" };
  const raw = JSON.stringify([good, { id: "broken" }]);
  s.setItem("games", raw);
  assert.deepEqual(readRecords(s, "games", valid), [good]);
  const next = { id: "b", createdAt: "2026-12-07T00:00:00Z", pgn: "two" };
  assert.deepEqual(writeRecord(s, "games", next, valid), next);
  assert.equal(s.getItem(backupKey("games")), raw, "the original text is kept");
  assert.deepEqual(readRecords(s, "games", valid), [next, good]);
  assert.deepEqual(JSON.parse(s.getItem("games")!), [next, good]);
});

test("a store where every record is invalid still accepts a new save", () => {
  const s = memory();
  s.setItem("games", JSON.stringify([{ id: "x" }]));
  const next = { id: "b", createdAt: "2026-12-07T00:00:00Z", pgn: "two" };
  writeRecord(s, "games", next, valid);
  assert.deepEqual(readRecords(s, "games", valid), [next]);
  assert.equal(s.getItem(backupKey("games")), JSON.stringify([{ id: "x" }]));
});

test("an earlier different backup is not overwritten", () => {
  const s = memory();
  s.setItem(backupKey("games"), "older");
  s.setItem("games", JSON.stringify([{ id: "x" }]));
  writeRecord(s, "games", { id: "b", createdAt: "2026-12-07T00:00:00Z", pgn: "two" }, valid);
  assert.equal(s.getItem(backupKey("games")), "older");
  assert.ok([...s.m.keys()].some((k) => k.startsWith(`${backupKey("games")}-`)));
});

test("My games loads and saves around a damaged entry", () => {
  const s = memory();
  const outcome = win("b", "resign");
  const pgn = buildPgn(["e4", "e5"], { event: "Test", white: "Guest", black: BOTS[0].name, timeControl: "-", outcome });
  const input = { pgn, clientGameId: randomUuid(), botId: BOTS[0].id, playerColor: "w" as const, result: "0-1" as const, termination: "resign" as const, timeControl: null };
  const first = saveLocalGame(input, s);
  s.setItem(LOCAL_GAMES_KEY, JSON.stringify([first, { id: "not-a-game" }]));
  assert.deepEqual(loadLocalGames(s), [first]);
  const second = saveLocalGame({ ...input, clientGameId: randomUuid() }, s);
  assert.equal(loadLocalGames(s).length, 2);
  assert.equal(loadLocalGames(s)[0].id, second.id);
});

// ---- ids ----

test("randomUuid gives a valid v4 UUID, also without crypto.randomUUID", () => {
  assert.match(randomUuid(), UUID_V4);
  const desc = Object.getOwnPropertyDescriptor(globalThis, "crypto");
  try {
    Object.defineProperty(globalThis, "crypto", { configurable: true, value: { getRandomValues: (b: Uint8Array) => { for (let i = 0; i < b.length; i++) b[i] = (i * 37) & 255; return b; } } });
    assert.match(randomUuid(), UUID_V4);
    Object.defineProperty(globalThis, "crypto", { configurable: true, value: undefined });
    const ids = new Set(Array.from({ length: 20 }, randomUuid));
    for (const id of ids) assert.match(id, UUID_V4);
    assert.equal(ids.size, 20);
  } finally {
    if (desc) Object.defineProperty(globalThis, "crypto", desc);
  }
});
