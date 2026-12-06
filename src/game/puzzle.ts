import { Chess } from "chess.js";
import { fromUci, type Side } from "./rules";

/** A puzzle as sent to the browser. */
export interface PuzzleData {
  id: string;
  /** Position before the opponent's first move. */
  fen: string;
  /** UCI moves: the opponent's move first, then the solution. */
  moves: string[];
  rating: number;
  themes: string[];
}

export const UCI_MOVE = /^[a-h][1-8][a-h][1-8][qrbn]?$/;

/** The side the solver plays: the one to move after the opponent's first move. */
export function solverColor(fen: string): Side {
  return fen.split(" ")[1] === "w" ? "b" : "w";
}

/** Number of moves the solver has to find. */
export function solutionLength(puzzle: Pick<PuzzleData, "moves">): number {
  return Math.floor(puzzle.moves.length / 2);
}

/**
 * Checks a solver's moves against the solution. Every solver move must match,
 * except that any checkmate wins the puzzle (a mate in one can have several
 * answers). Used by the server: it never takes the browser's word for it.
 */
export function verifySolution(puzzle: Pick<PuzzleData, "fen" | "moves">, solverMoves: string[]): boolean {
  if (puzzle.moves.length < 2 || solverMoves.length === 0) return false;
  let chess: Chess;
  try {
    chess = new Chess(puzzle.fen);
    chess.move(fromUci(puzzle.moves[0]));
  } catch {
    return false;
  }
  for (let i = 0; i < solverMoves.length; i++) {
    const expected = puzzle.moves[1 + i * 2];
    const played = solverMoves[i];
    if (expected === undefined || !UCI_MOVE.test(played)) return false;
    if (played !== expected) {
      try {
        chess.move(fromUci(played));
      } catch {
        return false;
      }
      return chess.isCheckmate() && i === solverMoves.length - 1;
    }
    try { chess.move(fromUci(expected)); } catch { return false; }
    if (chess.isCheckmate()) return i === solverMoves.length - 1;
    const reply = puzzle.moves[2 + i * 2];
    if (reply === undefined) return i === solverMoves.length - 1;
    try { chess.move(fromUci(reply)); } catch { return false; }
  }
  return false; // stopped before the end of the solution
}

/** Parses the space-separated move string stored in the database. */
export function parseMoves(moves: string): string[] {
  return moves.trim().split(/\s+/).filter(Boolean);
}
