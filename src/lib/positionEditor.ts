// Board editor: build a position piece by piece and check that it is legal.
import { Chess, DEFAULT_POSITION, validateFen } from "chess.js";

/** Square → piece code such as "wK" or "bP". */
export type Placement = Record<string, string>;
export interface Setup {
  placement: Placement;
  turn: "w" | "b";
  castling: { K: boolean; Q: boolean; k: boolean; q: boolean };
}

export const PIECE_CODES = ["wK", "wQ", "wR", "wB", "wN", "wP", "bK", "bQ", "bR", "bB", "bN", "bP"] as const;
export const PIECE_NAMES: Record<string, string> = { K: "king", Q: "queen", R: "rook", B: "bishop", N: "knight", P: "pawn" };

export function placementFromFen(fen: string): Placement {
  const rows = fen.trim().split(/\s+/)[0].split("/");
  const out: Placement = {};
  rows.forEach((row, i) => {
    let file = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) { file += Number(ch); continue; }
      if (file < 8) out[`${String.fromCharCode(97 + file)}${8 - i}`] = (ch === ch.toUpperCase() ? "w" : "b") + ch.toUpperCase();
      file++;
    }
  });
  return out;
}

export function setupFromFen(fen: string): Setup {
  const [, turn = "w", castling = "-"] = fen.trim().split(/\s+/);
  return {
    placement: placementFromFen(fen),
    turn: turn === "b" ? "b" : "w",
    castling: { K: castling.includes("K"), Q: castling.includes("Q"), k: castling.includes("k"), q: castling.includes("q") },
  };
}

/** Castling rights that the pieces on the board actually allow. */
export function possibleCastling(p: Placement): Setup["castling"] {
  return {
    K: p.e1 === "wK" && p.h1 === "wR", Q: p.e1 === "wK" && p.a1 === "wR",
    k: p.e8 === "bK" && p.h8 === "bR", q: p.e8 === "bK" && p.a8 === "bR",
  };
}

export function fenFromSetup(s: Setup): string {
  const rows: string[] = [];
  for (let rank = 8; rank >= 1; rank--) {
    let row = "", empty = 0;
    for (let f = 0; f < 8; f++) {
      const code = s.placement[`${String.fromCharCode(97 + f)}${rank}`];
      if (!code) { empty++; continue; }
      if (empty) { row += empty; empty = 0; }
      row += code[0] === "w" ? code[1] : code[1].toLowerCase();
    }
    rows.push(row + (empty ? empty : ""));
  }
  const allowed = possibleCastling(s.placement);
  const castling = (["K", "Q", "k", "q"] as const).filter(k => s.castling[k] && allowed[k]).join("") || "-";
  return `${rows.join("/")} ${s.turn} ${castling} - 0 1`;
}

/** Places a piece; placing the same piece on its own square removes it. Null erases. */
export function placePiece(p: Placement, square: string, code: string | null): Placement {
  const next = { ...p };
  if (code === null || next[square] === code) delete next[square];
  else next[square] = code;
  return next;
}

export const START_SETUP = (): Setup => setupFromFen(DEFAULT_POSITION);
export const EMPTY_SETUP = (): Setup => ({ placement: { e1: "wK", e8: "bK" }, turn: "w", castling: { K: false, Q: false, k: false, q: false } });

export function flipPlacement(p: Placement): Placement {
  const out: Placement = {};
  for (const [sq, code] of Object.entries(p)) {
    const file = String.fromCharCode(97 + 7 - (sq.charCodeAt(0) - 97));
    out[`${file}${9 - Number(sq[1])}`] = (code[0] === "w" ? "b" : "w") + code[1];
  }
  return out;
}

export interface PositionCheck { ok: boolean; errors: string[]; notes: string[] }

/** Everything that makes a position unplayable, in plain words. */
export function checkPosition(fen: string): PositionCheck {
  const errors: string[] = [], notes: string[] = [];
  const p = placementFromFen(fen);
  const count = (code: string) => Object.values(p).filter(c => c === code).length;
  for (const [side, name] of [["w", "White"], ["b", "Black"]] as const) {
    const kings = count(`${side}K`);
    if (kings !== 1) errors.push(`${name} needs exactly one king (has ${kings}).`);
    if (count(`${side}P`) > 8) errors.push(`${name} has more than 8 pawns.`);
    if (Object.values(p).filter(c => c[0] === side).length > 16) errors.push(`${name} has more than 16 pieces.`);
  }
  if (Object.entries(p).some(([sq, c]) => c[1] === "P" && (sq[1] === "1" || sq[1] === "8"))) errors.push("Pawns can't stand on the first or last rank.");
  const wk = Object.keys(p).find(sq => p[sq] === "wK"), bk = Object.keys(p).find(sq => p[sq] === "bK");
  if (wk && bk && Math.abs(wk.charCodeAt(0) - bk.charCodeAt(0)) <= 1 && Math.abs(Number(wk[1]) - Number(bk[1])) <= 1) errors.push("The kings can't stand next to each other.");
  if (!errors.length) {
    const format = validateFen(fen);
    if (!format.ok) errors.push(format.error ?? "This FEN is not valid.");
  }
  if (!errors.length) {
    try {
      const chess = new Chess(fen);
      // The side that just moved must not be left in check.
      const flipped = fen.replace(/ ([wb]) /, (_, t) => ` ${t === "w" ? "b" : "w"} `);
      try { if (new Chess(flipped, { skipValidation: true }).inCheck()) errors.push(`${chess.turn() === "w" ? "Black" : "White"} is in check but it's not their move.`); } catch { /* ignore */ }
      if (!errors.length) {
        if (chess.isCheckmate()) notes.push("This position is already checkmate.");
        else if (chess.isStalemate()) notes.push("This position is stalemate.");
        else if (chess.isInsufficientMaterial()) notes.push("Neither side has enough material to checkmate.");
      }
    } catch (e) {
      errors.push(e instanceof Error ? e.message : "This position is not legal.");
    }
  }
  return { ok: errors.length === 0, errors, notes };
}
