// Run with: npm run test:bots -- "[[10,1],[1,10]]"  (pairs of [white level, black level])
// Plays bot-vs-bot games in Node with the real engine to check the bot logic.
import { Chess, DEFAULT_POSITION } from "chess.js";
import { StockfishClient, type EngineTransport } from "@/engine/StockfishClient";
import { chooseBotMove } from "@/engine/botMove";
import { BOTS } from "@/lib/bots";
import { positionOutcome, toUci, fromUci } from "@/game/rules";
// eslint-disable-next-line @typescript-eslint/no-require-imports
const sf = require("stockfish");

function nodeTransport(): EngineTransport {
  const lineL: ((l: string) => void)[] = [];
  const engine = sf("lite-single", (line: string) => lineL.forEach((l) => l(line)));
  return {
    send: (c) => setTimeout(() => engine.processCommand(c), 0), // async, like postMessage
    onLine: (l) => lineL.push(l),
    onError: () => {},
    terminate: () => engine.terminate(),
  };
}

let sharedEngine: StockfishClient | null = null;
async function play(whiteLevel: number, blackLevel: number, maxPlies = 160) {
  // The Node build supports one engine per process, so both bots share it.
  // Every search sends its own options, exactly as in the browser.
  const shared = sharedEngine ??= new StockfishClient(nodeTransport);
  await shared.init();
  await shared.newGame();
  const engines = { w: shared, b: shared };
  const bots = { w: BOTS[whiteLevel - 1], b: BOTS[blackLevel - 1] };
  const chess = new Chess();
  const sources: Record<string, number> = {};
  while (chess.history().length < maxPlies) {
    const side = chess.turn();
    const choice = await chooseBotMove(engines[side], bots[side], {
      startFen: DEFAULT_POSITION,
      moves: chess.history({ verbose: true }).map(toUci),
      legalMoves: chess.moves({ verbose: true }).map(toUci),
    });
    if (!choice) throw new Error("no move");
    sources[`${side}:${choice.source}`] = (sources[`${side}:${choice.source}`] ?? 0) + 1;
    chess.move(fromUci(choice.uci));
    const o = positionOutcome(chess);
    if (o) { return { result: o.result, why: o.termination, plies: chess.history().length, sources }; }
  }
  return { result: "*", why: "move cap", plies: chess.history().length, sources };
}

async function main() {
  const pairs: [number, number][] = JSON.parse(process.argv[2] ?? "[[10,1],[1,10]]");
  for (const [w, b] of pairs) {
    const t0 = Date.now();
    const r = await play(w, b);
    console.log(`L${w} (white) vs L${b} (black): ${r.result} ${r.why} after ${r.plies} plies in ${((Date.now() - t0) / 1000).toFixed(1)}s`, JSON.stringify(r.sources));
  }
}
main().then(() => { sharedEngine?.terminate(); process.exit(0); }).catch((e) => { console.error(String(e).slice(0, 500)); process.exit(1); });
