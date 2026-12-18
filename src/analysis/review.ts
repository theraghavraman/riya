// Game Review: turns engine scores for every position into move classifications,
// accuracy, an estimated game rating, phase grades, key moments and plain-language
// coach notes. Pure and deterministic, so it can run on partial results while the
// engine is still working.
//
// Model (Riya's own, in the spirit of an "expected points" review):
//  - Expected points (EP) for the side to move come from the engine score through the
//    same logistic curve as the evaluation graph (0 = lost, 1 = won).
//  - A move's loss is the EP the mover gave up compared with the engine's best move.
//    Best: the engine's move · Excellent ≤ 0.02 · Good ≤ 0.05 · Inaccuracy ≤ 0.10 ·
//    Mistake ≤ 0.20 · Blunder > 0.20.
//  - Book: still inside Riya's opening book. Great: the only good move (the second-best
//    move is at least 0.15 EP worse). Brilliant: a best or near-best piece sacrifice that
//    leaves you no worse, played when you weren't already completely winning.
//    Miss: after your opponent's error you let the chance go (or let a forced mate slip).
import { Chess, type Move, type PieceSymbol } from "chess.js";
import type { PvLine, StockfishClient } from "../engine/StockfishClient";
import { DEFAULT_MOVETIME, evaluatePosition, moveInput, uci, type PositionScore, type Study } from "./game";
import { bookInfo, openingNameAt } from "./openingBook";
import { displayEval, whiteChance, whiteEvaluation, type Evaluation, type Side } from "./scoring";

export type MoveClass = "brilliant" | "great" | "best" | "excellent" | "good" | "book" | "inaccuracy" | "mistake" | "miss" | "blunder";
export type Phase = "opening" | "middlegame" | "endgame";

export interface ClassInfo { id: MoveClass; label: string; symbol: string; color: string; good: boolean }
export const CLASS_INFO: Record<MoveClass, ClassInfo> = {
  brilliant: { id: "brilliant", label: "Brilliant", symbol: "!!", color: "#15a3a0", good: true },
  great: { id: "great", label: "Great", symbol: "!", color: "#4d6fd8", good: true },
  best: { id: "best", label: "Best", symbol: "★", color: "#3d9a52", good: true },
  excellent: { id: "excellent", label: "Excellent", symbol: "✓", color: "#62a852", good: true },
  good: { id: "good", label: "Good", symbol: "○", color: "#8a9c5c", good: true },
  book: { id: "book", label: "Book", symbol: "≡", color: "#a7845f", good: true },
  inaccuracy: { id: "inaccuracy", label: "Inaccuracy", symbol: "?!", color: "#e0a12a", good: false },
  mistake: { id: "mistake", label: "Mistake", symbol: "?", color: "#e5772c", good: false },
  miss: { id: "miss", label: "Miss", symbol: "✕", color: "#d6577b", good: false },
  blunder: { id: "blunder", label: "Blunder", symbol: "??", color: "#cf3a32", good: false },
};
export const CLASS_ORDER: MoveClass[] = ["brilliant", "great", "best", "excellent", "good", "book", "inaccuracy", "mistake", "miss", "blunder"];
export const KEY_CLASSES = new Set<MoveClass>(["brilliant", "great", "miss", "mistake", "blunder"]);

export const THRESHOLDS = { excellent: 0.02, good: 0.05, inaccuracy: 0.10, mistake: 0.20, onlyMove: 0.15, tie: 0.004 };

const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const NAME: Record<PieceSymbol, string> = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };
const other = (s: Side): Side => (s === "w" ? "b" : "w");

/** Expected points for `side` (0..1). */
export function expectedPoints(e: Evaluation, side: Side): number {
  const w = whiteChance(e) / 100;
  return side === "w" ? w : 1 - w;
}

/** Per-move accuracy from the drop in winning chances (percentage points). */
export function moveAccuracy(winLossPercent: number): number {
  const a = 103.1668 * Math.exp(-0.04354 * Math.max(0, winLossPercent)) - 3.1669 + 1;
  return Math.max(0, Math.min(100, a));
}

/** Material for one side, in pawns. */
export function material(chess: Chess, side: Side): number {
  return chess.board().flat().reduce((n, p) => n + (p && p.color === side ? VALUE[p.type] : 0), 0);
}
const balance = (c: Chess, side: Side) => material(c, side) - material(c, other(side));
const nonPawnMaterial = (c: Chess) => c.board().flat().reduce((n, p) => n + (p && p.type !== "p" ? VALUE[p.type] : 0), 0);

export function phaseOf(c: Chess, ply: number, inBook: boolean): Phase {
  if (nonPawnMaterial(c) <= 26) return "endgame";
  return inBook || ply <= 20 ? "opening" : "middlegame";
}

interface LineResult { moves: Move[]; settledDelta: number; minDelta: number }

/** Plays a UCI line from `fen` and measures `side`'s material balance change once captures settle. */
export function playLine(fen: string, line: string[], side: Side, maxPlies = 8): LineResult {
  const c = new Chess(fen);
  const start = balance(c, side);
  const moves: Move[] = [];
  const deltas: number[] = [];
  const minAfterOwn: number[] = [];
  for (const u of line.slice(0, maxPlies)) {
    let m: Move;
    try { m = c.move(moveInput(u)); } catch { break; }
    moves.push(m);
    const d = balance(c, side) - start;
    deltas.push(d);
    if (m.color === side) minAfterOwn.push(d);
  }
  // Settle at the first quiet point after at least two plies: the next move is not a capture.
  let settled = deltas.at(-1) ?? 0;
  for (let i = 1; i < deltas.length; i++) if (!moves[i + 1]?.captured) { settled = deltas[i]; break; }
  if (deltas.length === 1) settled = deltas[0];
  return { moves, settledDelta: settled, minDelta: minAfterOwn.length ? Math.min(...minAfterOwn.slice(1), Infinity) : 0 };
}

export interface CoachNote { headline: string; detail: string[] }
export interface ReviewedMove {
  ply: number;
  side: Side;
  san: string;
  uci: string;
  cls: MoveClass;
  epBefore: number;
  epAfter: number;
  loss: number;
  accuracy: number;
  cpLoss: number;
  before: Evaluation;
  after: Evaluation;
  best: { uci: string; san: string } | null;
  /** The engine's best line from the position before the move (SAN). */
  bestLine: string[];
  /** The move played followed by the engine's best continuation (SAN). */
  playedLine: string[];
  phase: Phase;
  key: boolean;
  coach: CoachNote;
}

export interface SideSummary {
  accuracy: number | null;
  rating: number | null;
  counts: Record<MoveClass, number>;
  phases: Record<Phase, { accuracy: number | null; moves: number }>;
}
export interface Review {
  moves: ReviewedMove[];
  sides: Record<Side, SideSummary>;
  opening: { name: string; ply: number } | null;
  bookPlies: number;
  /** Plies of key moments, in order: last book move, then brilliant/great/miss/mistake/blunder. */
  keyPlies: number[];
  complete: boolean;
}

const cp = (e: Evaluation) => (e.mate !== null ? (e.mate > 0 ? 1000 : -1000) : Math.max(-1000, Math.min(1000, e.cp ?? 0)));
const mateFor = (e: Evaluation, side: Side) => (e.mate === null ? null : (e.mate > 0) === (side === "w") ? Math.abs(e.mate) : -Math.abs(e.mate));
const sanLine = (fen: string, line: string[], n = 8) => { const c = new Chess(fen); const out: string[] = []; for (const u of line.slice(0, n)) { try { out.push(c.move(moveInput(u)).san); } catch { break; } } return out; };

function standing(ep: number): string {
  return ep >= 0.9 ? "winning" : ep >= 0.65 ? "better" : ep > 0.35 ? "about equal" : ep > 0.1 ? "worse" : "losing";
}
function materialWords(n: number): string {
  if (n >= 9) return "the queen"; if (n >= 5) return "a rook"; if (n >= 3) return "a piece"; if (n === 2) return "the exchange"; return "a pawn";
}

function secondLineEP(score: PositionScore, turn: Side): number | null {
  const l: PvLine | undefined = score.lines[1];
  if (!l) return null;
  try { return expectedPoints(whiteEvaluation(l, turn), turn); } catch { return null; }
}

/** Classifies one move. `prevLoss` is the opponent's loss on the move before (for Miss). */
export function classifyMove(args: {
  isBook: boolean; isBest: boolean; loss: number; epBefore: number; epAfter: number; prevLoss: number;
  secondEP: number | null; onlyMoveEP: number | null; sacrifice: boolean; mateBefore: number | null; mateAfter: number | null; checkmates?: boolean;
}): MoveClass {
  const { isBook, isBest, loss, epBefore, epAfter, prevLoss, secondEP, onlyMoveEP, sacrifice, mateBefore, mateAfter } = args;
  if (isBook) return "book";
  if (args.checkmates) return "best";
  const nearBest = isBest || loss <= THRESHOLDS.excellent;
  // "Already completely winning without it" is judged by the next-best move when the engine gave one.
  if (nearBest && sacrifice && epAfter >= 0.5 && (secondEP ?? epBefore) < 0.97) return "brilliant";
  if (nearBest && onlyMoveEP !== null && epBefore - onlyMoveEP >= THRESHOLDS.onlyMove && epAfter >= 0.4 && onlyMoveEP < 0.97) return "great";
  if (isBest) return "best";
  // A forced mate was there and is gone (but the game is still won): a missed chance.
  if (mateBefore !== null && mateBefore > 0 && mateBefore <= 4 && (mateAfter === null || mateAfter <= 0) && epAfter > 0.3) return "miss";
  if (prevLoss >= THRESHOLDS.inaccuracy && loss >= THRESHOLDS.inaccuracy && epBefore >= 0.65 && epAfter >= 0.3) return "miss";
  if (loss <= THRESHOLDS.excellent) return "excellent";
  if (loss <= THRESHOLDS.good) return "good";
  if (loss <= THRESHOLDS.inaccuracy) return "inaccuracy";
  if (loss <= THRESHOLDS.mistake) return "mistake";
  return "blunder";
}

function coachNote(m: {
  cls: MoveClass; move: Move; side: Side; beforeFen: string; best: { san: string } | null; epBefore: number; epAfter: number;
  played: LineResult; bestRes: LineResult | null; mateBefore: number | null; mateAfter: number | null; afterChess: Chess;
  openingName: string | null; ply: number; sacrificed: PieceSymbol | null; evalBefore: Evaluation; evalAfter: Evaluation;
}): CoachNote {
  const { cls, move, side, best, epAfter, played, bestRes, mateBefore, mateAfter, afterChess } = m;
  const label = CLASS_INFO[cls].label.toLowerCase();
  const art = /^[aeiou]/.test(label) ? "an" : "a";
  const detail: string[] = [];
  const you = side === "w" ? "White" : "Black";
  if (afterChess.isCheckmate()) return { headline: `${move.san} is checkmate!`, detail: [`${you} wins the game.`] };
  if (afterChess.isStalemate()) detail.push("This is stalemate: the game is drawn.");

  const reply = played.moves[1];
  const lostTo = played.moves.slice(1).find(x => x.color !== side && x.captured);
  const describeMove = () => {
    if (move.flags.includes("k") || move.flags.includes("q")) return "Castling tucks the king away and brings a rook toward the centre.";
    if (move.promotion) return `The pawn promotes to a ${NAME[move.promotion]}.`;
    if (move.captured) return `It takes the ${NAME[move.captured]} on ${move.to}.`;
    if (move.san.includes("+")) return "It gives check.";
    if (m.ply <= 16 && (move.piece === "n" || move.piece === "b") && (move.from[1] === "1" || move.from[1] === "8")) return "It develops a piece toward the centre.";
    if (m.ply <= 16 && move.piece === "p" && ["d", "e", "c"].includes(move.to[0])) return "It claims space in the centre.";
    return null;
  };

  switch (cls) {
    case "book": {
      if (m.openingName) detail.push(`This is the ${m.openingName}.`);
      const why = describeMove(); if (why) detail.push(why);
      return { headline: `${move.san} is a book move.`, detail };
    }
    case "brilliant":
      detail.push(`You give up ${m.sacrificed ? `your ${NAME[m.sacrificed]}` : "material"} — and it's the strongest move on the board.`);
      detail.push(`Your position is ${standing(epAfter)} afterwards.`);
      return { headline: `${move.san} is brilliant!`, detail };
    case "great":
      detail.push(`It's the only move that keeps ${epAfter >= 0.65 ? "your advantage" : "the balance"}: everything else is clearly worse.`);
      return { headline: `${move.san} is a great find.`, detail };
    case "best": case "excellent": case "good": {
      const why = describeMove(); if (why) detail.push(why);
      if (cls !== "best" && best) detail.push(cls === "excellent" ? `${best.san} was only slightly more precise.` : `${best.san} was a little stronger.`);
      if (bestRes && cls !== "best" && bestRes.settledDelta >= 2 && played.settledDelta < bestRes.settledDelta) detail.push(`${best?.san} would have won ${materialWords(bestRes.settledDelta)}.`);
      detail.push(`The position is ${standing(epAfter)} for ${you}.`);
      return { headline: `${move.san} is ${cls === "best" ? "the best move" : `${art} ${label} move`}.`, detail };
    }
  }
  // Inaccuracy, mistake, miss, blunder: explain the concrete reason first.
  if (cls === "miss") {
    if (mateBefore !== null && mateBefore > 0 && (mateAfter === null || mateAfter <= 0)) detail.push(`${best?.san ?? "Another move"} had a forced mate in ${mateBefore}.`);
    else if (bestRes && bestRes.settledDelta >= 2) detail.push(`Your opponent left something loose: ${best?.san} would have won ${materialWords(bestRes.settledDelta)}.`);
    else detail.push(`Your opponent's last move gave you a chance. ${best?.san ?? "The best move"} would have kept a ${standing(m.epBefore)} position.`);
  }
  if (mateAfter !== null && mateAfter < 0) detail.push(`It allows mate in ${Math.abs(mateAfter)}${reply ? `, starting with ${reply.san}` : ""}.`);
  else if (played.settledDelta <= -1 && (!bestRes || played.settledDelta <= bestRes.settledDelta - 1)) {
    if (lostTo?.captured && -played.settledDelta >= VALUE[lostTo.captured] - 0.5) detail.push(`After ${lostTo.san}, you lose ${lostTo.captured === "p" ? "a pawn" : `your ${NAME[lostTo.captured]}`} on ${lostTo.to}.`);
    else detail.push(`It loses ${materialWords(-played.settledDelta)}${reply ? ` after ${reply.san}` : ""}.`);
  } else if (cls !== "miss" && bestRes && bestRes.settledDelta >= 2 && played.settledDelta < bestRes.settledDelta) {
    detail.push(`${best?.san} would have won ${materialWords(bestRes.settledDelta)}.`);
  } else if (cls !== "miss") {
    const from = standing(m.epBefore), to = standing(epAfter);
    detail.push(from === to
      ? `It gives your opponent an easier game: the evaluation moves from ${displayEval(m.evalBefore)} to ${displayEval(m.evalAfter)}.`
      : `Your position goes from ${from} to ${to} (${displayEval(m.evalBefore)} → ${displayEval(m.evalAfter)}).`);
  }
  if (best) detail.push(`Best was ${best.san}.`);
  return { headline: `${move.san} is ${art} ${label}.`, detail };
}

/** Estimated playing strength for one side from its average centipawn loss (a rough guide). */
export function estimateRating(cpLosses: number[]): number | null {
  if (cpLosses.length < 6) return null;
  const acpl = cpLosses.reduce((a, b) => a + b, 0) / cpLosses.length;
  return Math.round(Math.max(100, Math.min(3200, 3100 * Math.exp(-0.0125 * acpl))) / 50) * 50;
}

/** Game accuracy: average of a volatility-weighted mean and a harmonic mean of move accuracies. */
export function gameAccuracy(accuracies: number[], weights: number[]): number | null {
  if (!accuracies.length) return null;
  const wsum = weights.reduce((a, b) => a + b, 0);
  const weighted = accuracies.reduce((n, a, i) => n + a * weights[i], 0) / wsum;
  const harmonic = accuracies.length / accuracies.reduce((n, a) => n + 1 / Math.max(a, 1), 0);
  return (weighted + harmonic) / 2;
}

const beforeInCheck = (fen: string) => new Chess(fen).inCheck();
const emptyCounts = () => Object.fromEntries(CLASS_ORDER.map(c => [c, 0])) as Record<MoveClass, number>;

/** Per-move work that only depends on the two engine results, cached so progressive updates stay cheap. */
interface MoveFacts {
  played: LineResult; bestRes: LineResult | null; best: { uci: string; san: string } | null;
  bestLine: string[]; playedLine: string[]; sacrificed: PieceSymbol | null; afterChess: Chess; inCheckBefore: boolean;
}
const factsCache = new WeakMap<PositionScore, WeakMap<PositionScore, Map<string, MoveFacts>>>();
function moveFacts(move: Move, before: PositionScore, after: PositionScore): MoveFacts {
  const moveUci = uci(move);
  let byAfter = factsCache.get(before);
  if (!byAfter) { byAfter = new WeakMap(); factsCache.set(before, byAfter); }
  let byMove = byAfter.get(after);
  if (!byMove) { byMove = new Map(); byAfter.set(after, byMove); }
  const hit = byMove.get(moveUci);
  if (hit) return hit;
  const side = move.color as Side;
  const played = playLine(move.before, [moveUci, ...(after.lines[0]?.pv ?? [])], side);
  const bestRes = before.lines[0]?.pv?.length ? playLine(move.before, before.lines[0].pv, side) : null;
  // A piece sacrifice: after one of your later moves in the engine's line you are still two or more points down
  // (so a trade that is completed by a recapture never counts).
  const sacrificed = played.minDelta <= -2 ? (played.moves.slice(1).find(x => x.color !== side && x.captured && x.captured !== "p")?.captured ?? null) : null;
  const best = before.bestmove ? (() => { try { const m = new Chess(move.before).move(moveInput(before.bestmove!)); return { uci: before.bestmove!, san: m.san }; } catch { return null; } })() : null;
  const facts: MoveFacts = {
    played, bestRes, best, sacrificed, afterChess: new Chess(move.after), inCheckBefore: beforeInCheck(move.before),
    bestLine: sanLine(move.before, before.lines[0]?.pv ?? []),
    playedLine: sanLine(move.before, [moveUci, ...(after.lines[0]?.pv ?? [])]),
  };
  byMove.set(moveUci, facts);
  return facts;
}

/**
 * Expected points for the side to move at every position, made consistent: a position is worth at
 * least as much as the move actually played from it. This removes "the best move looked worse than the
 * move played" noise between separate searches, and credits tactics a shallow search only saw later.
 */
export function consistentValues(study: Study, scores: PositionScore[]): number[] {
  const turn = (i: number): Side => (i === 0 ? (study.startFen.split(" ")[1] === "b" ? "b" : "w") : study.moves[i - 1].color === "w" ? "b" : "w");
  const v = scores.map((s, i) => expectedPoints(s.evaluation, turn(i)));
  for (let i = v.length - 2; i >= 0; i--) v[i] = Math.max(v[i], 1 - v[i + 1]);
  return v;
}

export function reviewGame(study: Study, scores: PositionScore[]): Review {
  const fens = [study.startFen, ...study.moves.map(m => m.after)];
  const book = bookInfo(fens);
  const moves: ReviewedMove[] = [];
  const value = consistentValues(study, scores);
  const winPercent = scores.map(s => whiteChance(s.evaluation));
  const windowSize = Math.max(2, Math.min(8, Math.floor(study.moves.length / 10)));
  const weights: number[] = [];
  // The catalogue also names traps (Fool's Mate, Scholar's Mate...). A move only counts as Book
  // while the book line is still sound: once a move loses heavily or allows mate, the book ends.
  let bookPlies = 0;
  for (let ply = 1; ply < scores.length && ply <= study.moves.length; ply++) {
    const move = study.moves[ply - 1];
    const before = scores[ply - 1], after = scores[ply];
    const side = move.color as Side;
    const f = moveFacts(move, before, after);
    const moveUci = uci(move);
    const engineBest = before.bestmove === moveUci;
    // Same-search comparison: when the move played is one of the engine's candidate lines, judge it
    // against the best line from that very search instead of against a separate search of the next position.
    const asLine = engineBest ? null : before.lines.find(l => l.pv[0] === moveUci && l.multipv > 1);
    const lineEP = asLine ? (() => { try { return expectedPoints(whiteEvaluation(asLine, side), side); } catch { return null; } })() : null;
    const epBefore = value[ply - 1];
    // A candidate the same search scores level with the top move is just as good: both are "Best".
    const isBest = engineBest || (lineEP !== null && epBefore - lineEP <= THRESHOLDS.tie);
    const epAfter = lineEP !== null ? Math.min(epBefore, lineEP) : 1 - value[ply];
    const loss = isBest ? 0 : Math.max(0, epBefore - epAfter);
    const prev = moves[ply - 2];
    const mateBefore = mateFor(before.evaluation, side), mateAfter = mateFor(after.evaluation, side);
    const isBook = bookPlies === ply - 1 && ply <= book.bookPlies && loss < THRESHOLDS.mistake && !f.afterChess.isCheckmate() && !(mateAfter !== null && mateAfter < 0);
    if (isBook) bookPlies = ply;
    // Taking back a piece that was just captured is obvious, not "great", even when it's the only move.
    const recapture = !!move.captured && !!study.moves[ply - 2]?.captured && study.moves[ply - 2].to === move.to;
    const second = secondLineEP(before, side);
    const cls = classifyMove({ isBook, isBest, loss, epBefore, epAfter, prevLoss: prev?.loss ?? 0, secondEP: second,
      onlyMoveEP: recapture || f.inCheckBefore ? null : second, sacrifice: f.sacrificed !== null, mateBefore, mateAfter,
      checkmates: f.afterChess.isCheckmate() });
    // Accuracy uses the same consistent values, in win-percentage points.
    const winLoss = loss * 100;
    const cpLoss = isBest || isBook ? 0 : Math.max(0, Math.min(1000, lineEP !== null && asLine
      ? cp(before.evaluation) * (side === "w" ? 1 : -1) - cp(whiteEvaluation(asLine, side)) * (side === "w" ? 1 : -1)
      : (side === "w" ? 1 : -1) * (cp(before.evaluation) - cp(after.evaluation))));
    const lo = Math.max(0, ply - windowSize), hi = Math.min(winPercent.length, ply + windowSize);
    const slice = winPercent.slice(lo, hi), mean = slice.reduce((a, b) => a + b, 0) / slice.length;
    weights.push(Math.max(0.5, Math.min(12, Math.sqrt(slice.reduce((n, v) => n + (v - mean) ** 2, 0) / slice.length))));
    const openingName = ply === book.namedAt ? book.name : isBook ? openingNameAt(move.after) : null;
    moves.push({
      ply, side, san: move.san, uci: moveUci, cls, epBefore, epAfter, loss,
      accuracy: isBook || isBest ? 100 : moveAccuracy(winLoss), cpLoss,
      before: before.evaluation, after: after.evaluation, best: f.best,
      bestLine: f.bestLine, playedLine: f.playedLine,
      phase: phaseOf(f.afterChess, ply, isBook), key: KEY_CLASSES.has(cls),
      coach: coachNote({ cls, move, side, beforeFen: move.before, best: f.best, epBefore, epAfter, played: f.played, bestRes: f.bestRes, mateBefore, mateAfter, afterChess: f.afterChess, openingName, ply, sacrificed: f.sacrificed, evalBefore: before.evaluation, evalAfter: after.evaluation }),
    });
  }
  // The last book move is a key moment: where the game leaves known theory.
  const lastBook = moves[bookPlies - 1];
  if (lastBook) lastBook.key = true;
  const sides = {} as Record<Side, SideSummary>;
  for (const s of ["w", "b"] as const) {
    const own = moves.map((m, i) => ({ m, w: weights[i] })).filter(x => x.m.side === s);
    const counts = emptyCounts();
    for (const { m } of own) counts[m.cls]++;
    const phases = {} as SideSummary["phases"];
    for (const p of ["opening", "middlegame", "endgame"] as const) {
      const inPhase = own.filter(x => x.m.phase === p);
      phases[p] = { moves: inPhase.length, accuracy: inPhase.length >= 2 ? gameAccuracy(inPhase.map(x => x.m.accuracy), inPhase.map(x => x.w)) : null };
    }
    sides[s] = {
      accuracy: gameAccuracy(own.map(x => x.m.accuracy), own.map(x => x.w)),
      rating: estimateRating(own.filter(x => x.m.cls !== "book").map(x => x.m.cpLoss)),
      counts, phases,
    };
  }
  return {
    moves, sides, bookPlies,
    opening: book.name ? { name: book.name, ply: book.namedAt } : null,
    keyPlies: moves.filter(m => m.key).map(m => m.ply),
    complete: scores.length >= study.moves.length + 1,
  };
}

/** Grade words for an accuracy figure, used for phase badges. */
export function gradeFor(accuracy: number | null): MoveClass | null {
  if (accuracy === null) return null;
  return accuracy >= 90 ? "best" : accuracy >= 80 ? "excellent" : accuracy >= 70 ? "good" : accuracy >= 55 ? "inaccuracy" : accuracy >= 40 ? "mistake" : "blunder";
}

export const evalText = displayEval;

/** Moves worth a second, deeper look: the ones that change a label's meaning most. */
export function pliesToRecheck(review: Review, limit = 8): number[] {
  const weight = (m: ReviewedMove) => (m.cls === "blunder" || m.cls === "miss" ? 3 : m.cls === "brilliant" || m.cls === "great" ? 2.5 : m.cls === "mistake" ? 2 : m.cls === "inaccuracy" ? 1 : 0) + m.loss;
  return review.moves.filter(m => weight(m) >= 1).sort((a, b) => weight(b) - weight(a)).slice(0, limit).map(m => m.ply).sort((a, b) => a - b);
}

/**
 * Double-check pass: re-searches the positions around key moments deeper and with more time, then
 * reviews again. Labels on the moments that matter most no longer hinge on a single shallow search.
 */
export function refineBudget(depth: number): { moves: number; movetime: number } {
  // Never less time than the first pass had, or the "double check" could be the shallower search.
  const budget = depth <= 12 ? { moves: 4, movetime: 1200 } : depth <= 14 ? { moves: 6, movetime: 2000 } : { moves: 8, movetime: 3500 };
  return { moves: budget.moves, movetime: Math.max(DEFAULT_MOVETIME, budget.movetime) };
}
export async function refineReview(engine: StockfishClient, study: Study, scores: PositionScore[], depth: number,
  onProgress?: (done: number, total: number) => void, isCancelled: () => boolean = () => false): Promise<{ review: Review; scores: PositionScore[] }> {
  const first = reviewGame(study, scores);
  const budget = refineBudget(depth);
  const positions = [...new Set(pliesToRecheck(first, budget.moves).flatMap(p => [p - 1, p]))].filter(i => i >= 0 && i < scores.length).sort((a, b) => a - b);
  const refined = [...scores];
  for (const [n, i] of positions.entries()) {
    if (isCancelled()) break;
    onProgress?.(n, positions.length);
    const terminal = refined[i].evaluation.terminal;
    if (terminal) continue;
    try {
      const again = await evaluatePosition(engine, study, i, depth + 4, 2, budget.movetime);
      // Only a search at least as deep as the first one replaces it.
      if (again.depth >= refined[i].depth) refined[i] = again;
    } catch { /* keep the first result */ }
  }
  onProgress?.(positions.length, positions.length);
  return { review: reviewGame(study, refined), scores: refined };
}
