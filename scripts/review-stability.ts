// Measures how steady Game Review is: each game is reviewed at depths 12, 14 and 16 with
// the installed Stockfish, and the faster reviews are compared with the deepest one.
//   npx tsx scripts/review-stability.ts            # uses tests/fixtures/review-games.json
//   npx tsx scripts/review-stability.ts --generate # first plays a fresh set of bot games
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { Chess } from "chess.js";
import { StockfishClient, type EngineTransport } from "../src/engine/StockfishClient";
import { chooseBotMove } from "../src/engine/botMove";
import { getBot } from "../src/lib/bots";
import { analyzeGame, parseStudy, type PositionScore, type Study } from "../src/analysis/game";
import { reviewGame, refineReview, type Review } from "../src/analysis/review";

const FIXTURE = resolve("tests/fixtures/review-games.json");
const PAIRS: [string, string][] = [["fennick", "ottoline"], ["mossy", "fennick"], ["ottoline", "bastion"], ["bastion", "saffron"], ["tumble", "ottoline"], ["fennick", "bastion"]];

function engine(): EngineTransport {
  const child = spawn(process.execPath, [resolve("public/engine/stockfish-19-lite-single.js")], { stdio: "pipe" });
  const lines = createInterface({ input: child.stdout });
  return { flavor: "single", setup: [], send: c => { child.stdin.write(c + "\n"); }, onLine: l => { lines.on("line", l); }, onError: () => {}, terminate: () => { lines.close(); child.kill(); } };
}
function seeded(seed: number) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

async function playGame(e: StockfishClient, white: string, black: string, seed: number): Promise<string> {
  const c = new Chess(); const moves: string[] = []; const random = seeded(seed);
  c.setHeader("White", getBot(white)!.name); c.setHeader("Black", getBot(black)!.name);
  await e.newGame();
  while (!c.isGameOver() && moves.length < 80) {
    const bot = getBot(c.turn() === "w" ? white : black)!;
    const legal = c.moves({ verbose: true }).map(m => m.from + m.to + (m.promotion ?? ""));
    const choice = await chooseBotMove(e, bot, { startFen: new Chess().fen(), moves, legalMoves: legal, random });
    const u = choice!.uci; c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); moves.push(u);
  }
  return c.pgn();
}

async function review(e: StockfishClient, s: Study, depth: number, refine: boolean): Promise<{ review: Review; ms: number }> {
  let scores: PositionScore[] = []; const t = Date.now();
  await analyzeGame(e, s, depth, x => { scores = x; }, () => false, 2);
  let r = reviewGame(s, scores);
  if (refine) r = (await refineReview(e, s, scores, depth)).review;
  return { review: r, ms: Date.now() - t };
}

const BAD = new Set(["inaccuracy", "mistake", "miss", "blunder"]);
(async () => {
  const e = new StockfishClient(() => engine());
  await e.init();
  if (process.argv.includes("--generate") || !existsSync(FIXTURE)) {
    const games: string[] = [];
    for (const [i, [w, b]] of PAIRS.entries()) { games.push(await playGame(e, w, b, 1000 + i)); process.stdout.write("."); }
    mkdirSync(resolve("tests/fixtures"), { recursive: true });
    writeFileSync(FIXTURE, JSON.stringify(games, null, 1));
    console.log(` generated ${games.length} games`);
  }
  const games: string[] = JSON.parse(readFileSync(FIXTURE, "utf8"));
  const refine = !process.argv.includes("--no-refine");
  const totals = { accDiff: [] as number[], agree: 0, moves: 0, badAgree: 0, badEither: 0, ms: { 12: 0, 14: 0, 16: 0 } as Record<number, number> };
  for (const pgn of games) {
    const s = parseStudy(pgn, "pgn");
    const ref = await review(e, s, 16, refine); totals.ms[16] += ref.ms;
    for (const d of [12, 14]) {
      const r = await review(e, s, d, refine); totals.ms[d] += r.ms;
      for (const side of ["w", "b"] as const) totals.accDiff.push(Math.abs((r.review.sides[side].accuracy ?? 0) - (ref.review.sides[side].accuracy ?? 0)));
      r.review.moves.forEach((m, i) => {
        const o = ref.review.moves[i];
        totals.moves++; if (m.cls === o.cls) totals.agree++;
        if (BAD.has(m.cls) || BAD.has(o.cls)) { totals.badEither++; if (BAD.has(m.cls) && BAD.has(o.cls)) totals.badAgree++; }
      });
    }
    console.log(`${s.headers.White} vs ${s.headers.Black} (${s.moves.length} plies): depth16 accuracy ${ref.review.sides.w.accuracy?.toFixed(1)} / ${ref.review.sides.b.accuracy?.toFixed(1)}`);
  }
  const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
  console.log(JSON.stringify({
    refine,
    meanAccuracyDrift: +mean(totals.accDiff).toFixed(2),
    maxAccuracyDrift: +Math.max(...totals.accDiff).toFixed(2),
    labelAgreement: +(totals.agree / totals.moves * 100).toFixed(1),
    errorLabelAgreement: +(totals.badAgree / totals.badEither * 100).toFixed(1),
    seconds: Object.fromEntries(Object.entries(totals.ms).map(([d, ms]) => [d, +(ms / 1000).toFixed(1)])),
  }, null, 1));
  e.terminate();
})();
