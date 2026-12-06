import type { Bot } from "@/lib/bots";
import type { PvLine, StockfishClient } from "./StockfishClient";

export interface BotMoveContext {
  startFen: string;
  /** UCI moves from startFen to the current position. */
  moves: string[];
  /** Every legal move in the current position, in UCI form. */
  legalMoves: string[];
  /** Bot's remaining clock and increment in ms, when the game is timed. */
  clockMs?: number | null;
  incrementMs?: number;
  random?: () => number;
}

export interface BotMoveChoice {
  uci: string;
  /** Engine evaluation in centipawns from the bot's point of view, if known. */
  evalCp: number | null;
  /** How the move was chosen; handy for debugging calibration. */
  source: "engine" | "weak-pick" | "random";
}

const MATE_CP = 100_000;

export function lineScore(line: PvLine): number {
  if (line.mate !== null) {
    return line.mate > 0 ? MATE_CP - line.mate * 100 : -MATE_CP - line.mate * 100;
  }
  return line.cp ?? 0;
}

/** Keeps the bot from spending more than a sensible slice of its clock. */
export function timeBudget(baseMs: number, clockMs?: number | null, incrementMs = 0): number {
  if (clockMs == null) return baseMs;
  const slice = clockMs / 35 + incrementMs * 0.7;
  return Math.max(1, Math.min(baseMs, Math.max(1, clockMs - 20), Math.max(60, slice)));
}

function softmaxPick(lines: PvLine[], temperatureCp: number, random: () => number): PvLine {
  const scores = lines.map(lineScore);
  const best = Math.max(...scores);
  const weights = scores.map((s) => Math.exp((s - best) / Math.max(1, temperatureCp)));
  const total = weights.reduce((a, b) => a + b, 0);
  let r = random() * total;
  for (let i = 0; i < lines.length; i++) {
    r -= weights[i];
    if (r <= 0) return lines[i];
  }
  return lines[lines.length - 1];
}

export async function chooseBotMove(
  engine: StockfishClient,
  bot: Bot,
  ctx: BotMoveContext,
): Promise<BotMoveChoice | null> {
  const random = ctx.random ?? Math.random;
  const s = bot.strategy;
  const legal = new Set(ctx.legalMoves);
  if (legal.size === 0) return null;

  const base = { fen: ctx.startFen, moves: ctx.moves };

  if (s.kind === "casual") {
    const result = await engine.search({
      ...base,
      options: { UCI_LimitStrength: false, "Skill Level": s.skillLevel, MultiPV: s.multiPv },
      go: { depth: s.depth, movetime: timeBudget(1500, ctx.clockMs, ctx.incrementMs) },
    });
    if (result.cancelled) return null;
    if (!result.bestmove || !legal.has(result.bestmove)) throw new Error("The engine returned no legal move.");
    const candidates = result.lines.filter((l) => l.pv[0] && legal.has(l.pv[0]));
    const evalCp = candidates[0] ? lineScore(candidates[0]) : null;
    const roll = random();

    if (roll < s.randomMoveChance) {
      const all = [...legal];
      return { uci: all[Math.floor(random() * all.length)], evalCp, source: "random" };
    }
    if (roll < s.randomMoveChance + s.weakPickChance && candidates.length > 1) {
      return { uci: softmaxPick(candidates, s.temperatureCp, random).pv[0], evalCp, source: "weak-pick" };
    }
    // Skill Level already makes Stockfish's own `bestmove` imperfect.
    return { uci: result.bestmove, evalCp, source: "engine" };
  }

  const options: Record<string, string | number | boolean> =
    s.kind === "limited"
      ? { UCI_LimitStrength: true, UCI_Elo: engine.clampOption("UCI_Elo", s.elo), "Skill Level": 20, MultiPV: 1 }
      : { UCI_LimitStrength: false, "Skill Level": 20, MultiPV: 1 };

  const result = await engine.search({
    ...base,
    options,
    go: { movetime: timeBudget(s.movetimeMs, ctx.clockMs, ctx.incrementMs) },
  });
  if (result.cancelled) return null;
  const evalCp = result.lines[0] ? lineScore(result.lines[0]) : null;
  if (!result.bestmove || !legal.has(result.bestmove)) throw new Error("The engine returned no legal move.");
  return { uci: result.bestmove, evalCp, source: "engine" };
}
