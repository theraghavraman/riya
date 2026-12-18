import { Chess } from "chess.js";

export interface PremoveTarget { square: string; capture: boolean }

/**
 * Speculative geometric targets, NOT legal moves. The controller revalidates on the player's turn.
 *
 * A square holding one of your own pieces is included (the bot may capture it first, and you
 * then recapture there), but a ray still stops at it. `capture` is only set for enemy pieces.
 */
export function premoveTargets(fen: string, side: "w" | "b", from: string): PremoveTarget[] {
  if (!/^[a-h][1-8]$/.test(from)) return [];
  const c = new Chess(fen);
  const p = c.get(from as never);
  if (!p || p.color !== side) return [];
  const x = from.charCodeAt(0) - 97;
  const y = Number(from[1]) - 1;
  const result: PremoveTarget[] = [];
  const seen = new Set<string>();
  const add = (square: string, capture: boolean) => {
    if (seen.has(square)) return;
    seen.add(square);
    result.push({ square, capture });
  };
  /** Adds the square (own pieces included) and returns true while a ray may continue past it. */
  const put = (dx: number, dy: number): boolean => {
    const a = x + dx, b = y + dy;
    if (a < 0 || a > 7 || b < 0 || b > 7) return false;
    const square = "abcdefgh"[a] + (b + 1);
    const q = c.get(square as never);
    add(square, !!q && q.color !== side);
    return !q;
  };
  /** A pawn's straight push can never land on an occupied square, and is blocked by any piece. */
  const push = (dy: number): boolean => {
    const b = y + dy;
    if (b < 0 || b > 7) return false;
    const square = "abcdefgh"[x] + (b + 1);
    const q = c.get(square as never);
    if (q && q.color === side) return false;
    add(square, false);
    return !q;
  };

  if (p.type === "p") {
    const d = side === "w" ? 1 : -1;
    put(-1, d);
    put(1, d);
    if (push(d) && y === (side === "w" ? 1 : 6)) push(2 * d);
  } else if (p.type === "n") {
    for (const [a, b] of [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]]) put(a, b);
  } else {
    const diag = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
    const straight = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    const dirs = p.type === "b" ? diag : p.type === "r" ? straight : [...diag, ...straight];
    const reach = p.type === "k" ? 1 : 7;
    for (const [a, b] of dirs) for (let i = 1; i <= reach; i++) if (!put(a * i, b * i)) break;
    if (p.type === "k" && from === (side === "w" ? "e1" : "e8")) {
      // Castling never lands on a piece of your own.
      for (const dx of [2, -2]) {
        const square = "abcdefgh"[x + dx] + (y + 1);
        if (c.get(square as never)?.color !== side) put(dx, 0);
      }
    }
  }
  return result;
}
