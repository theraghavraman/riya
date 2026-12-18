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
/** Extra time a search may take beyond its movetime before it counts as stalled. */
export const SEARCH_GRACE_MS = 5_000;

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

/** The longest search this bot can ask for in this position, in ms. */
export function botSearchBudgetMs(bot: Bot, clockMs?: number | null, incrementMs = 0): number {
  const s = bot.strategy;
  return timeBudget(s.kind === "casual" ? 1500 : s.movetimeMs, clockMs, incrementMs);
}

/**
 * Search depth at which Stockfish picks a strength-limited move.
 *
 * With UCI_LimitStrength, Stockfish 19 converts UCI_Elo to a skill level and
 * chooses its (deliberately imperfect) move once the search reaches depth
 * 1 + level (Skill::time_to_pick in src/search.h). The move picked then is the
 * one it plays, however long the search keeps running afterwards. Searching past
 * that depth only spent the bot's whole movetime (0.7 to 1.3 s per move) without
 * changing its choice, so we stop there instead.
 */
export function strengthPickDepth(elo: number): number {
  const e = (elo - 1320) / (3190 - 1320);
  const level = Math.min(19, Math.max(0, ((37.2473 * e - 40.8525) * e + 22.2943) * e - 0.311438));
  return 1 + Math.floor(level);
}

/**
 * The limited bots also use their own evaluation to decide on draw offers, so the
 * search continues a few plies past the pick for a steadier score. This still
 * finishes in milliseconds; movetime remains as a ceiling for slow devices.
 */
export const LIMITED_EVAL_DEPTH = 8;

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
    const movetime = timeBudget(1500, ctx.clockMs, ctx.incrementMs);
    const result = await engine.search({
      ...base,
      options: { UCI_LimitStrength: false, "Skill Level": s.skillLevel, MultiPV: s.multiPv },
      go: { depth: s.depth, movetime },
      timeoutMs: movetime + SEARCH_GRACE_MS,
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

  const elo = s.kind === "limited" ? engine.clampOption("UCI_Elo", s.elo) : 0;
  const options: Record<string, string | number | boolean> =
    s.kind === "limited"
      ? { UCI_LimitStrength: true, UCI_Elo: elo, "Skill Level": 20, MultiPV: 1 }
      : { UCI_LimitStrength: false, "Skill Level": 20, MultiPV: 1 };
  const movetime = timeBudget(s.movetimeMs, ctx.clockMs, ctx.incrementMs);

  const result = await engine.search({
    ...base,
    options,
    go: s.kind === "limited"
      ? { depth: Math.max(strengthPickDepth(elo), LIMITED_EVAL_DEPTH), movetime }
      : { movetime },
    timeoutMs: movetime + SEARCH_GRACE_MS,
  });
  if (result.cancelled) return null;
  const evalCp = result.lines[0] ? lineScore(result.lines[0]) : null;
  if (!result.bestmove || !legal.has(result.bestmove)) throw new Error("The engine returned no legal move.");
  return { uci: result.bestmove, evalCp, source: "engine" };
}
