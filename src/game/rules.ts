import { Chess, type Move } from "chess.js";

export type Side = "w" | "b";
export type GameResult = "1-0" | "0-1" | "1/2-1/2";
export type Termination =
  | "checkmate"
  | "resign"
  | "timeout"
  | "stalemate"
  | "threefold"
  | "fifty-move"
  | "insufficient"
  | "timeout-insufficient"
  | "agreement";

export const TERMINATIONS: Termination[] = [
  "checkmate", "resign", "timeout", "stalemate", "threefold",
  "fifty-move", "insufficient", "timeout-insufficient", "agreement",
];

export interface GameOutcome {
  result: GameResult;
  winner: Side | null;
  termination: Termination;
}

export const TERMINATION_TEXT: Record<Termination, string> = {
  checkmate: "by checkmate",
  resign: "by resignation",
  timeout: "on time",
  stalemate: "by stalemate",
  threefold: "by threefold repetition",
  "fifty-move": "by the 50-move rule",
  insufficient: "by insufficient material",
  "timeout-insufficient": "on time, but the opponent can't checkmate",
  agreement: "by agreement",
};

export const other = (side: Side): Side => (side === "w" ? "b" : "w");

export function win(winner: Side, termination: Termination): GameOutcome {
  return { result: winner === "w" ? "1-0" : "0-1", winner, termination };
}

export function draw(termination: Termination): GameOutcome {
  return { result: "1/2-1/2", winner: null, termination };
}

/** Outcome decided by the position alone, or null if play continues. */
export function positionOutcome(chess: Chess): GameOutcome | null {
  if (chess.isCheckmate()) return win(other(chess.turn()), "checkmate");
  if (chess.isStalemate()) return draw("stalemate");
  if (chess.isInsufficientMaterial()) return draw("insufficient");
  if (chess.isThreefoldRepetition()) return draw("threefold");
  if (chess.isDrawByFiftyMoves()) return draw("fifty-move");
  return null;
}

/** Material-based possible-mate check, including common helpmate cases.
 * Not an exhaustive solver for arbitrary forced dead positions. */
export function hasMatingMaterial(chess: Chess, side: Side): boolean {
  const pieces = chess.board().flat().filter((p) => p && p.type !== "k");
  const mine = pieces.filter((p) => p?.color === side);
  if (!mine.length) return false;
  if (mine.some((p) => p?.type === "p" || p?.type === "r" || p?.type === "q")) return true;
  // Any position containing only same-coloured bishops and kings is dead.
  if (pieces.every((p) => p?.type === "b")) {
    const colors = new Set(pieces.map((p) => (p!.square.charCodeAt(0) + Number(p!.square[1])) % 2));
    if (colors.size === 1) return false;
  }
  // Two knights can mate with cooperation; one minor can sometimes mate
  // when opposing non-king material blocks escape squares.
  return mine.length >= 2 || pieces.some((p) => p?.color !== side);
}

export function timeoutOutcome(chess: Chess, flagged: Side): GameOutcome {
  const opponent = other(flagged);
  return hasMatingMaterial(chess, opponent) ? win(opponent, "timeout") : draw("timeout-insufficient");
}

export const toUci = (m: Pick<Move, "from" | "to" | "promotion">) => `${m.from}${m.to}${m.promotion ?? ""}`;

export function fromUci(uci: string) {
  return { from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci.length > 4 ? uci[4] : undefined };
}

const VALUES: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/** Material on the board for each side, plus the pieces each side has captured. */
export function materialSummary(chess: Chess, history: Move[]) {
  const material = { w: 0, b: 0 };
  for (const row of chess.board()) for (const sq of row) if (sq) material[sq.color] += VALUES[sq.type];
  const captured: Record<Side, string[]> = { w: [], b: [] };
  for (const m of history) if (m.captured) captured[m.color].push(m.captured);
  const order = "qrbnp";
  captured.w.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  captured.b.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return { material, captured };
}
