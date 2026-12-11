// Insights from your saved bot games: which openings you play and how they go, how your
// accuracy moves over time, and which phase of the game costs you most.
import { Chess } from "chess.js";
import { bookInfo } from "../analysis/openingBook";
import type { GameResult, Side } from "../game/rules";
import type { ReviewSummary } from "./reviewSummaries";

export interface InsightGame { id: string; pgn: string; playerColor: Side; result: GameResult; createdAt: string; botId: string }
export type Outcome = "win" | "draw" | "loss";

export const outcomeFor = (g: Pick<InsightGame, "result" | "playerColor">): Outcome =>
  g.result === "1/2-1/2" ? "draw" : (g.result === "1-0") === (g.playerColor === "w") ? "win" : "loss";

const openingCache = new Map<string, string | null>();
/** The deepest named opening reached in the first 30 plies, from the PGN. */
export function openingOfPgn(pgn: string): string | null {
  if (openingCache.has(pgn)) return openingCache.get(pgn)!;
  let name: string | null = null;
  try {
    const c = new Chess();
    c.loadPgn(pgn);
    const sans = c.history();
    const replay = new Chess();
    const fens = [replay.fen()];
    for (const san of sans.slice(0, 30)) { replay.move(san); fens.push(replay.fen()); }
    name = bookInfo(fens).name;
  } catch { name = null; }
  if (openingCache.size > 2000) openingCache.clear();
  openingCache.set(pgn, name);
  return name;
}

/** "Sicilian Defence: Najdorf Variation" → "Sicilian Defence". */
export const openingFamily = (name: string | null) => (name ? name.split(":")[0].trim() : "Unnamed opening");

export interface OpeningRecord { family: string; color: Side; games: number; win: number; draw: number; loss: number; score: number; accuracy: number | null }

export function openingRecords(games: InsightGame[], summaries: Record<string, ReviewSummary> = {}): OpeningRecord[] {
  const map = new Map<string, OpeningRecord & { accSum: number; accN: number }>();
  for (const g of games) {
    const family = openingFamily(summaries[g.id]?.opening ?? openingOfPgn(g.pgn));
    const key = `${g.playerColor}|${family}`;
    const r = map.get(key) ?? { family, color: g.playerColor, games: 0, win: 0, draw: 0, loss: 0, score: 0, accuracy: null, accSum: 0, accN: 0 };
    r.games++; r[outcomeFor(g)]++;
    const acc = summaries[g.id]?.[g.playerColor];
    if (typeof acc === "number") { r.accSum += acc; r.accN++; }
    map.set(key, r);
  }
  return [...map.values()].map(({ accSum, accN, ...r }) => ({ ...r, score: Math.round(((r.win + r.draw / 2) / r.games) * 100), accuracy: accN ? accSum / accN : null }))
    .sort((a, b) => b.games - a.games || a.family.localeCompare(b.family));
}

export interface AccuracyPoint { id: string; at: string; accuracy: number; outcome: Outcome }
/** Your accuracy in each reviewed game, oldest first. */
export function accuracyTrend(games: InsightGame[], summaries: Record<string, ReviewSummary>): AccuracyPoint[] {
  return games
    .flatMap(g => { const a = summaries[g.id]?.[g.playerColor]; return typeof a === "number" ? [{ id: g.id, at: g.createdAt, accuracy: a, outcome: outcomeFor(g) }] : []; })
    .sort((a, b) => a.at.localeCompare(b.at));
}

export interface PhaseInsight { phase: "opening" | "middlegame" | "endgame"; accuracy: number; games: number }
/** Your average accuracy per phase over reviewed games (phases seen in at least two games). */
export function phaseInsights(games: InsightGame[], summaries: Record<string, ReviewSummary>): PhaseInsight[] {
  const acc = { opening: [0, 0], middlegame: [0, 0], endgame: [0, 0] } as Record<PhaseInsight["phase"], [number, number]>;
  for (const g of games) {
    const p = summaries[g.id]?.phases?.[g.playerColor];
    if (!p) continue;
    for (const k of ["opening", "middlegame", "endgame"] as const) { const v = p[k]; if (typeof v === "number") { acc[k][0] += v; acc[k][1]++; } }
  }
  return (Object.entries(acc) as [PhaseInsight["phase"], [number, number]][])
    .filter(([, [, n]]) => n >= 2).map(([phase, [sum, n]]) => ({ phase, accuracy: sum / n, games: n }));
}

export interface MistakeTotals { games: number; blunders: number; mistakes: number; misses: number; brilliant: number; great: number }
export function mistakeTotals(games: InsightGame[], summaries: Record<string, ReviewSummary>): MistakeTotals {
  const t: MistakeTotals = { games: 0, blunders: 0, mistakes: 0, misses: 0, brilliant: 0, great: 0 };
  for (const g of games) {
    const c = summaries[g.id]?.counts?.[g.playerColor];
    if (!c) continue;
    t.games++; t.blunders += c.blunder; t.mistakes += c.mistake; t.misses += c.miss; t.brilliant += c.brilliant; t.great += c.great;
  }
  return t;
}

/** One plain sentence about the most useful thing to work on, or null with too little data. */
export function focusTip(phases: PhaseInsight[], totals: MistakeTotals, openings: OpeningRecord[]): string | null {
  if (totals.games >= 3 && totals.blunders / totals.games >= 1.5)
    return `You average ${(totals.blunders / totals.games).toFixed(1)} blunders a game. Before each move, check what your opponent's last move attacks, and what your move leaves undefended.`;
  if (phases.length >= 2) {
    const sorted = [...phases].sort((a, b) => a.accuracy - b.accuracy);
    if (sorted[sorted.length - 1].accuracy - sorted[0].accuracy >= 6) {
      const p = sorted[0].phase;
      return p === "endgame" ? "Your endgames are your weakest phase. The Endgame trainer drills the positions that come up most."
        : p === "opening" ? "Your openings are your weakest phase. Practise your main lines in the Opening trainer."
        : "Most of your accuracy is lost in the middlegame. Puzzles train the tactics that decide it.";
    }
  }
  const weak = openings.filter(o => o.games >= 3).sort((a, b) => a.score - b.score)[0];
  if (weak && weak.score < 40) return `You score ${weak.score}% in the ${weak.family} as ${weak.color === "w" ? "White" : "Black"}. Study it in the Opening trainer or try something else.`;
  return null;
}

export interface GameFilters { result: "all" | Outcome; color: "all" | Side; botId: string; query: string }
export const NO_FILTERS: GameFilters = { result: "all", color: "all", botId: "all", query: "" };
/** Filters saved games by result, colour, bot and a text search over the opening name. */
export function filterGames<T extends InsightGame>(games: T[], f: GameFilters, openingName: (g: T) => string | null): T[] {
  const q = f.query.trim().toLowerCase();
  return games.filter(g =>
    (f.result === "all" || outcomeFor(g) === f.result) &&
    (f.color === "all" || g.playerColor === f.color) &&
    (f.botId === "all" || g.botId === f.botId) &&
    (!q || (openingName(g) ?? "").toLowerCase().includes(q)));
}
