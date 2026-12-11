// The opening book used to mark "Book" moves in a review and to name the opening: every named
// opening in the catalogue (3,865 lines), plus the Opening trainer's longer main lines.
// Positions are matched, so transpositions are recognised.
import { Chess, DEFAULT_POSITION } from "chess.js";
import { OPENING_LINES } from "../lib/openings";
import { addBookLines, isBookKey, openingAtFen, type OpeningEntry } from "./openingCatalog";
import { fenKey } from "./fastPosition";

let trainerLinesAdded = false;
function ready() {
  if (trainerLinesAdded) return;
  trainerLinesAdded = true;
  addBookLines(OPENING_LINES.map(l => { const c = new Chess(); return l.moves.map(san => { const m = c.move(san); return `${m.from}${m.to}${m.promotion ?? ""}`; }); }));
}

/** Book positions are compared on placement, side to move and castling rights. */
export const positionKey = fenKey;
export const isBookPosition = (fen: string) => { ready(); return isBookKey(fen); };
export const openingAt = (fen: string): OpeningEntry | null => { ready(); return openingAtFen(fen); };
export const openingNameAt = (fen: string) => openingAt(fen)?.name ?? null;

export interface BookInfo {
  /** Moves 1..bookPlies were all in the book. */
  bookPlies: number;
  /** Name of the deepest named position reached in the first 30 plies. */
  name: string | null;
  /** The ply at which that name was reached. */
  namedAt: number;
  /** The ECO code of that opening. */
  eco?: string;
}

/** `fens[i]` is the position after ply i (fens[0] is the start). */
export function bookInfo(fens: string[]): BookInfo {
  if (!fens.length || positionKey(fens[0]) !== positionKey(DEFAULT_POSITION)) return { bookPlies: 0, name: null, namedAt: 0 };
  let bookPlies = 0;
  while (bookPlies + 1 < fens.length && isBookPosition(fens[bookPlies + 1])) bookPlies++;
  let found: OpeningEntry | null = null, namedAt = 0;
  for (let i = 1; i < Math.min(fens.length, 31); i++) { const e = openingAt(fens[i]); if (e) { found = e; namedAt = i; } }
  return found ? { bookPlies, name: found.name, namedAt, eco: found.eco } : { bookPlies, name: null, namedAt: 0 };
}
