// Endgame drills: classic technique positions played out against the engine at
// full strength. Positions are standard textbook material, set up for Riya.
import { Chess } from "chess.js";
import { storageKey } from "./sitePaths";
import { isCount, isIsoDate, isRecord, readJson, writeJson } from "./trainingStore";
import type { StorageAccess } from "./localStorageStore";
import { logActivity } from "./activity";

export type DrillGoal = "mate" | "promote" | "draw" | "play";
export type DrillGroup = "Basic mates" | "Pawn endings" | "Rook endings";

export interface EndgameDrill {
  id: string;
  title: string;
  group: DrillGroup;
  fen: string;
  goal: DrillGoal;
  /** Your moves for three stars (mate/promote), or moves to survive (draw). */
  par: number;
  /** Moves before the drill is lost (mate/promote) or judged (draw). */
  limit: number;
  summary: string;
  tip: string;
}

export const ENDGAME_DRILLS: EndgameDrill[] = [
  { id: "kq-k", title: "Queen and king vs king", group: "Basic mates", fen: "8/8/8/4k3/8/8/8/3QK3 w - - 0 1", goal: "mate", par: 10, limit: 40,
    summary: "Checkmate the lone king with your queen.", tip: "Use the queen a knight's move away to shrink the box, then bring your king. Always check that the defender still has a move — stalemate is the only way to fail." },
  { id: "kr-k", title: "Rook and king vs king", group: "Basic mates", fen: "8/8/8/4k3/8/8/8/R3K3 w - - 0 1", goal: "mate", par: 17, limit: 50,
    summary: "Checkmate with a single rook.", tip: "Cut the king off along a rank or file, walk your king up to face it, and give check only when the kings stand in opposition." },
  { id: "krr-k", title: "Two rooks: the ladder", group: "Basic mates", fen: "8/8/3k4/8/8/8/8/R3K2R w - - 0 1", goal: "mate", par: 7, limit: 30,
    summary: "Roll the king to the edge with two rooks.", tip: "One rook guards a rank, the other checks on the next rank. If the king approaches a rook, move it to the far side of the board." },
  { id: "kbb-k", title: "Two bishops mate", group: "Basic mates", fen: "8/8/8/3k4/8/8/8/2B1KB2 w - - 0 1", goal: "mate", par: 20, limit: 50,
    summary: "Mate with the bishop pair.", tip: "Bishops side by side form a wall the king cannot cross. Drive it to a corner, using your king to take away the squares next to the wall." },
  { id: "kbn-k", title: "Bishop and knight mate", group: "Basic mates", fen: "8/8/8/3k4/8/8/8/1N2KB2 w - - 0 1", goal: "mate", par: 33, limit: 50,
    summary: "The hardest basic mate: you have 50 moves.", tip: "Mate only happens in a corner of the bishop's colour. Push the king to the edge, then use the W-manoeuvre of the knight to herd it along." },
  { id: "kp-opposition", title: "King in front of the pawn", group: "Pawn endings", fen: "4k3/8/4K3/4P3/8/8/8/8 w - - 0 1", goal: "promote", par: 4, limit: 20,
    summary: "Promote the pawn safely.", tip: "With your king on the sixth rank in front of the pawn, step to the side to take the key squares. Push the pawn only when it can't be stopped." },
  { id: "kp-outflank", title: "Win the key squares", group: "Pawn endings", fen: "8/8/4k3/8/3K4/3P4/8/8 w - - 0 1", goal: "promote", par: 10, limit: 25,
    summary: "Outflank the defending king and queen the pawn.", tip: "Your king, not your pawn, leads. Aim for a square two ranks in front of the pawn, and use opposition to push the defender aside." },
  { id: "kp-defend", title: "Hold the opposition", group: "Pawn endings", fen: "4k3/8/8/4P3/4K3/8/8/8 b - - 0 1", goal: "draw", par: 12, limit: 12,
    summary: "As Black, draw against king and pawn.", tip: "Stay directly in front of the pawn. When the white king steps up, take the opposition; when the pawn checks you, go straight back." },
  { id: "lucena", title: "Lucena position", group: "Rook endings", fen: "1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1", goal: "promote", par: 8, limit: 30,
    summary: "Build a bridge and promote.", tip: "Push the black king away with a rook check, lift your rook to the fourth rank, then walk your king out. The rook blocks the checks: the bridge." },
  { id: "philidor", title: "Philidor defence", group: "Rook endings", fen: "4k3/R7/1r6/3KP3/8/8/8/8 b - - 0 1", goal: "draw", par: 15, limit: 15,
    summary: "As Black, hold the rook ending a pawn down.", tip: "Keep your rook on the sixth rank so the white king can't advance. Once the pawn reaches the sixth, swing the rook back and check from behind." },
];

export const getDrill = (id: string | null | undefined) => ENDGAME_DRILLS.find(d => d.id === id);

/** A free-play drill for any legal position, e.g. one sent from the board editor. */
export function customDrill(fen: string): EndgameDrill {
  return { id: "custom", title: "Your position", group: "Basic mates", fen, goal: "play", par: 0, limit: 0,
    summary: "Play your position against the engine at full strength.", tip: "Win, draw or lose: the game ends by the normal rules." };
}

export type DrillStatus =
  | { state: "playing" }
  /** Ask the engine whether the player is still winning (promote) or holding (draw). */
  | { state: "verify" }
  | { state: "won"; reason: string }
  | { state: "lost"; reason: string };

/**
 * Judges the position after a move. `playerMoves` counts the player's moves made so far;
 * `promoted` says whether the player's last move was a promotion.
 */
export function drillStatus(drill: EndgameDrill, chess: Chess, player: "w" | "b", playerMoves: number, promoted = false): DrillStatus {
  if (chess.isCheckmate()) {
    return chess.turn() === player ? { state: "lost", reason: "You were checkmated." } : { state: "won", reason: "Checkmate!" };
  }
  if (chess.isDraw()) {
    const why = chess.isStalemate() ? "Stalemate" : chess.isInsufficientMaterial() ? "Not enough material is left to mate" : chess.isThreefoldRepetition() ? "Threefold repetition" : "The 50-move rule";
    if (drill.goal === "draw") return { state: "won", reason: `${why}: you held the draw.` };
    if (drill.goal === "play") return { state: "won", reason: `${why}: the game is drawn.` };
    return { state: "lost", reason: `${why} — the win slipped away.` };
  }
  if (drill.goal === "promote" && promoted) return { state: "verify" };
  if (drill.goal === "draw" && playerMoves >= drill.limit && chess.turn() !== player) return { state: "verify" };
  if ((drill.goal === "mate" || drill.goal === "promote") && playerMoves >= drill.limit && chess.turn() !== player)
    return { state: "lost", reason: `You ran out of moves (${drill.limit}).` };
  return { state: "playing" };
}

/**
 * Turns the engine's view of the verified position into a result. `engineCp` and
 * `engineMate` are from the engine's (the defender's or attacker's) side to move.
 */
export function verifyResult(drill: EndgameDrill, engineCp: number | null, engineMate: number | null): DrillStatus {
  if (drill.goal === "promote") {
    const playerWinning = (engineMate !== null && engineMate < 0) || (engineMate === null && (engineCp ?? 0) <= -400);
    return playerWinning ? { state: "won", reason: "Promoted — and the position is winning." } : { state: "lost", reason: "You promoted, but the win is gone." };
  }
  const holding = engineMate === null && (engineCp ?? 0) < 250;
  return holding ? { state: "won", reason: `You held for ${drill.limit} moves — a textbook draw.` } : { state: "lost", reason: "The position is now lost." };
}

/** 3 stars: within par and no help. 2: within 1.5× par or one hint/takeback. 1: solved. */
export function starsFor(drill: EndgameDrill, playerMoves: number, help: number): 1 | 2 | 3 {
  if (drill.goal === "draw") return help === 0 ? 3 : help <= 1 ? 2 : 1;
  if (help === 0 && playerMoves <= drill.par) return 3;
  if (help <= 1 && playerMoves <= Math.ceil(drill.par * 1.5)) return 2;
  return 1;
}

export interface DrillRecord { stars: number; bestMoves: number; solves: number; lastAt: string }
export type EndgameProgress = Record<string, DrillRecord>;
export const ENDGAME_PROGRESS_KEY = storageKey("endgame-progress-v1");

function parseProgress(v: unknown): EndgameProgress | null {
  if (!isRecord(v)) return null;
  const out: EndgameProgress = {};
  for (const [id, r] of Object.entries(v))
    if (getDrill(id) && isRecord(r) && isCount(r.stars, 3) && isCount(r.bestMoves, 500) && isCount(r.solves) && isIsoDate(r.lastAt))
      out[id] = { stars: r.stars, bestMoves: r.bestMoves, solves: r.solves, lastAt: r.lastAt };
  return out;
}

export function loadEndgameProgress(storage?: StorageAccess | null): EndgameProgress {
  return readJson(ENDGAME_PROGRESS_KEY, parseProgress, {}, storage);
}

export function saveEndgameSolve(drillId: string, stars: number, moves: number, now = new Date(), storage?: StorageAccess | null): EndgameProgress {
  if (!getDrill(drillId)) return loadEndgameProgress(storage);
  const all = loadEndgameProgress(storage);
  const prev = all[drillId];
  const next = { ...all, [drillId]: { stars: Math.max(prev?.stars ?? 0, stars), bestMoves: prev ? Math.min(prev.bestMoves, moves) : moves, solves: (prev?.solves ?? 0) + 1, lastAt: now.toISOString() } };
  writeJson(ENDGAME_PROGRESS_KEY, next, storage);
  logActivity(now, storage);
  return next;
}
