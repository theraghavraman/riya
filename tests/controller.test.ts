// Drives the real BotGameController with a scripted fake engine to check
// promotion, checkmate detection, takeback and flag fall.
import { BotGameController } from "@/game/BotGameController";
import { StockfishClient, type EngineTransport } from "@/engine/StockfishClient";
import { BOTS } from "@/lib/bots";

function scriptedEngine(script: string[]) {
  let i = 0;
  return new StockfishClient((): EngineTransport => {
    const listeners: ((l: string) => void)[] = [];
    const emit = (l: string) => setTimeout(() => listeners.forEach((f) => f(l)), 0);
    return {
      send(cmd) {
        if (cmd === "uci") { emit("option name UCI_Elo type spin default 1320 min 1320 max 3190"); emit("uciok"); }
        else if (cmd === "isready") emit("readyok");
        else if (cmd.startsWith("go")) { const m = script[i++]; emit(`info depth 5 multipv 1 score cp -20 pv ${m}`); emit(`bestmove ${m}`); }
      },
      onLine: (l) => listeners.push(l),
      onError: () => {},
      terminate: () => {},
    };
  });
}

/** A fake engine whose first worker crashes on its first search; later workers behave. */
function crashOnceEngine(script: string[]) {
  let i = 0, workers = 0;
  const client = new StockfishClient((): EngineTransport => {
    const id = ++workers;
    const listeners: ((l: string) => void)[] = [];
    let onError = (_: string) => {};
    const emit = (l: string) => setTimeout(() => listeners.forEach((f) => f(l)), 0);
    return {
      send(cmd) {
        if (cmd === "uci") { emit("option name UCI_Elo type spin default 1320 min 1320 max 3190"); emit("uciok"); }
        else if (cmd === "isready") emit("readyok");
        else if (cmd.startsWith("go")) {
          if (id === 1) { setTimeout(() => onError("worker crashed"), 0); return; }
          const m = script[i++]; emit(`info depth 5 multipv 1 score cp -20 pv ${m}`); emit(`bestmove ${m}`);
        }
      },
      onLine: (l) => listeners.push(l),
      onError: (f) => { onError = f; },
      terminate: () => {},
    };
  });
  return { client, workers: () => workers };
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn: () => boolean, ms = 8000) { const t = Date.now(); while (!fn()) { if (Date.now() - t > ms) throw new Error("timeout"); await sleep(20); } }
let failures = 0;
const check = (name: string, ok: boolean, info = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name} ${info}`); if (!ok) failures++; };

async function game(script: string[], playerMoves: [string, string, string?][], opts: { level?: number; tc?: { initialSec: number; incrementSec: number } } = {}) {
  const bot = { ...BOTS[(opts.level ?? 10) - 1], thinkMs: [0, 0] as [number, number] };
  const c = new BotGameController(scriptedEngine(script), { bot, playerColor: "w", timeControl: opts.tc ?? null });
  c.attach();
  await waitFor(() => c.getState().engine.status === "ready");
  for (const [from, to, promo] of playerMoves) {
    await waitFor(() => c.canPlayerMove() || c.getState().status === "over");
    if (c.getState().status === "over") break;
    if (!c.playerMove(from, to, promo)) throw new Error(`illegal ${from}${to}`);
  }
  await sleep(50);
  return c;
}

async function main() {
  // Promotion with an under-promotion choice.
  let c = await game(["d7d5", "c7c6", "a7a6", "a6a5", "h7h6"], [["e2", "e4"], ["e4", "d5"], ["d5", "c6"], ["c6", "b7"]]);
  await waitFor(() => c.canPlayerMove());
  check("promotion needs a choice", c.needsPromotion("b7", "a8"));
  c.playerMove("b7", "a8", "n");
  await sleep(50);
  const last = c.getState().history.find((m) => m.promotion);
  check("under-promotion to knight", last?.san === "bxa8=N", last?.san);
  c.detach();

  // Scholar's mate is detected as checkmate for White.
  c = await game(["e7e5", "b8c6", "g8f6"], [["e2", "e4"], ["f1", "c4"], ["d1", "h5"], ["h5", "f7"]]);
  const o = c.getState().outcome;
  check("checkmate detected", o?.termination === "checkmate" && o.result === "1-0", JSON.stringify(o));
  check("final PGN has result", (c.getState().pgn ?? "").includes("Qxf7# 1-0"));
  c.detach();

  // Takeback removes the player's move and the bot's reply.
  c = await game(["e7e5", "b8c6"], [["e2", "e4"], ["g1", "f3"]]);
  await waitFor(() => c.canPlayerMove());
  c.takeback();
  check("takeback returns to ply 2", c.getState().history.length === 2, String(c.getState().history.length));
  c.detach();

  // Flag fall: the player has one second and doesn't move.
  c = await game(["e7e5"], [["e2", "e4"]], { tc: { initialSec: 1, incrementSec: 0 } });
  await waitFor(() => c.getState().status === "over", 4000);
  const t = c.getState().outcome;
  check("timeout loses for the flagged side", t?.termination === "timeout" && t.result === "0-1", JSON.stringify(t));
  c.detach();

  // A crashed engine worker is replaced automatically and the game carries on.
  {
    const engine = crashOnceEngine(["e7e5", "b8c6"]);
    const bot = { ...BOTS[9], thinkMs: [0, 0] as [number, number] };
    c = new BotGameController(engine.client, { bot, playerColor: "w", timeControl: null });
    c.attach();
    await waitFor(() => c.getState().engine.status === "ready");
    c.playerMove("e2", "e4");
    await waitFor(() => c.getState().history.length === 2 || c.getState().engine.status === "error");
    check("bot reply survives a worker crash", c.getState().history.length === 2 && c.getState().engine.status === "ready", JSON.stringify(c.getState().engine));
    check("crashed worker was replaced", engine.workers() === 2, String(engine.workers()));
    c.detach();
  }

  // When the engine keeps failing, the game shows the error, and Restart resumes the same game.
  {
    let healthy = false, i = 0;
    const script = ["e7e5", "b8c6"];
    const client = new StockfishClient((): EngineTransport => {
      const listeners: ((l: string) => void)[] = [];
      let onError = (_: string) => {};
      const emit = (l: string) => setTimeout(() => listeners.forEach((f) => f(l)), 0);
      return {
        send(cmd) {
          if (cmd === "uci") { emit("uciok"); }
          else if (cmd === "isready") emit("readyok");
          else if (cmd.startsWith("go")) {
            if (!healthy) { setTimeout(() => onError("worker crashed"), 0); return; }
            const m = script[i++]; emit(`info depth 5 multipv 1 score cp -20 pv ${m}`); emit(`bestmove ${m}`);
          }
        },
        onLine: (l) => listeners.push(l),
        onError: (f) => { onError = f; },
        terminate: () => {},
      };
    });
    const bot = { ...BOTS[9], thinkMs: [0, 0] as [number, number] };
    c = new BotGameController(client, { bot, playerColor: "w", timeControl: null });
    c.attach();
    await waitFor(() => c.getState().engine.status === "ready");
    c.playerMove("e2", "e4");
    await waitFor(() => c.getState().engine.status === "error");
    check("repeated failure is reported", c.getState().engine.error === "worker crashed", c.getState().engine.error);
    healthy = true;
    c.restartEngine();
    await waitFor(() => c.getState().history.length === 2);
    check("restart continues the same game", c.getState().history[0].san === "e4" && c.getState().history[1].san === "e5" && c.getState().engine.status === "ready");
    c.detach();
  }
  process.exit(failures ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
