// A minimal position tracker for indexing opening lines quickly. It applies moves that are
// already known to be legal (UCI) and produces the first three FEN fields: placement, side to
// move and castling rights. Tests check it against chess.js on every catalogue line.
const START = "rnbqkbnrpppppppp" + ".".repeat(32) + "PPPPPPPPRNBQKBNR";

export interface FastPosition { board: string[]; turn: "w" | "b"; castling: string }

export const startPosition = (): FastPosition => ({ board: [...START], turn: "w", castling: "KQkq" });
export const clonePosition = (p: FastPosition): FastPosition => ({ board: [...p.board], turn: p.turn, castling: p.castling });

/** Board index (0 = a8, 63 = h1), as in a FEN. */
const idx = (sq: string) => (8 - Number(sq[1])) * 8 + (sq.charCodeAt(0) - 97);
const RIGHTS: Record<string, string> = { a1: "Q", h1: "K", a8: "q", h8: "k" };

export function applyUci(p: FastPosition, uci: string): void {
  const from = idx(uci.slice(0, 2)), to = idx(uci.slice(2, 4));
  const piece = p.board[from];
  const white = piece === piece.toUpperCase();
  const lower = piece.toLowerCase();
  // En passant: a pawn moving diagonally onto an empty square captures the pawn beside it.
  if (lower === "p" && from % 8 !== to % 8 && p.board[to] === ".") p.board[(from - (from % 8)) + (to % 8)] = ".";
  // Castling: the king moves two files and the rook jumps over it.
  if (lower === "k" && Math.abs((from % 8) - (to % 8)) === 2) {
    const row = from - (from % 8);
    const [rf, rt] = to % 8 === 6 ? [row + 7, row + 5] : [row, row + 3];
    p.board[rt] = p.board[rf]; p.board[rf] = ".";
  }
  p.board[to] = uci.length > 4 ? (white ? uci[4].toUpperCase() : uci[4].toLowerCase()) : piece;
  p.board[from] = ".";
  let rights = p.castling;
  if (piece === "K") rights = rights.replace(/[KQ]/g, "");
  if (piece === "k") rights = rights.replace(/[kq]/g, "");
  for (const sq of [uci.slice(0, 2), uci.slice(2, 4)]) if (RIGHTS[sq]) rights = rights.replace(RIGHTS[sq], "");
  p.castling = rights;
  p.turn = p.turn === "w" ? "b" : "w";
}

/** "placement side castling", the same as the first three fields of chess.js's FEN. */
export function keyOf(p: FastPosition): string {
  let out = "";
  for (let r = 0; r < 8; r++) {
    let empty = 0;
    for (let f = 0; f < 8; f++) {
      const c = p.board[r * 8 + f];
      if (c === ".") { empty++; continue; }
      if (empty) { out += empty; empty = 0; }
      out += c;
    }
    if (empty) out += empty;
    if (r < 7) out += "/";
  }
  return `${out} ${p.turn} ${p.castling || "-"}`;
}

/** The same key from any FEN. */
export const fenKey = (fen: string) => fen.split(" ").slice(0, 3).join(" ");
