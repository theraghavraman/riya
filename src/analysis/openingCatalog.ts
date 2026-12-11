// Every named opening (3,865 lines from the Lichess chess-openings data set, CC0): parsing,
// families, search, and a position index used for opening names, "Book" moves in reviews and
// the opening explorer. Everything is built lazily on first use.
import { Chess } from "chess.js";
import { OPENING_DATA } from "../data/openingCatalog.generated";
import { applyUci, clonePosition, fenKey, keyOf, startPosition } from "./fastPosition";

export interface OpeningEntry {
  id: string;
  eco: string;
  name: string;
  /** "Sicilian Defence" for "Sicilian Defence: Najdorf Variation". */
  family: string;
  /** "Najdorf Variation", or null for the family's main entry. */
  variation: string | null;
  uci: string[];
}

export interface Family { name: string; slug: string; entries: OpeningEntry[]; ecoFrom: string; ecoTo: string; firstMove: string }

const slug = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/['’]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

let entries: OpeningEntry[] | null = null;
export function openings(): OpeningEntry[] {
  if (entries) return entries;
  const seen = new Map<string, number>();
  entries = OPENING_DATA.split("\n").map(row => {
    const [eco, name, moves] = row.split("\t");
    const base = `${eco.toLowerCase()}-${slug(name)}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    const colon = name.indexOf(":");
    return {
      id: n === 1 ? base : `${base}-${n}`, eco, name,
      family: colon < 0 ? name : name.slice(0, colon),
      variation: colon < 0 ? null : name.slice(colon + 1).trim(),
      uci: moves.split(" "),
    };
  });
  return entries;
}

let byId: Map<string, OpeningEntry> | null = null;
export const openingById = (id: string | null | undefined) => (id ? (byId ??= new Map(openings().map(e => [e.id, e]))).get(id) : undefined);

let families: Family[] | null = null;
/** Opening families in ECO order of their first entry. */
export function openingFamilies(): Family[] {
  if (families) return families;
  const map = new Map<string, OpeningEntry[]>();
  for (const e of openings()) (map.get(e.family) ?? map.set(e.family, []).get(e.family)!).push(e);
  families = [...map].map(([name, list]) => {
    const ecos = list.map(e => e.eco).sort();
    const main = list.find(e => !e.variation) ?? [...list].sort((a, b) => a.uci.length - b.uci.length)[0];
    return { name, slug: slug(name), entries: list, ecoFrom: ecos[0], ecoTo: ecos[ecos.length - 1], firstMove: main.uci[0] };
  });
  return families;
}

// ---- Position index ------------------------------------------------------------------------
export interface Continuation { uci: string; to: string; lines: number; named: OpeningEntry | null }
interface Index {
  /** Position key → the opening named at exactly that position (the first entry wins). */
  names: Map<string, OpeningEntry>;
  /** Every position on any catalogue line. */
  book: Set<string>;
  /** Position key → moves that continue a catalogue line from it. */
  next: Map<string, Map<string, Continuation>>;
}
let index: Index | null = null;
const extraLines: string[][] = [];

/** Adds lines (UCI) to the book, e.g. the Opening trainer's own longer main lines. */
export function addBookLines(lines: string[][]) {
  extraLines.push(...lines);
  index = null;
}

export function openingIndex(): Index {
  if (index) return index;
  const names = new Map<string, OpeningEntry>(), book = new Set<string>(), next = new Map<string, Map<string, Continuation>>();
  const walk = (uci: string[], entry: OpeningEntry | null) => {
    const p = startPosition();
    let key = keyOf(p);
    book.add(key);
    for (const m of uci) {
      applyUci(p, m);
      const to = keyOf(p);
      book.add(to);
      const out = next.get(key) ?? next.set(key, new Map()).get(key)!;
      const c = out.get(m) ?? { uci: m, to, lines: 0, named: null };
      c.lines++;
      out.set(m, c);
      key = to;
    }
    if (entry && !names.has(key)) names.set(key, entry);
  };
  for (const e of openings()) walk(e.uci, e);
  for (const l of extraLines) walk(l, null);
  for (const out of next.values()) for (const c of out.values()) c.named = names.get(c.to) ?? null;
  index = { names, book, next };
  return index;
}

export const isBookKey = (fen: string) => openingIndex().book.has(fenKey(fen));
export const openingAtFen = (fen: string) => openingIndex().names.get(fenKey(fen)) ?? null;
/** Catalogue moves from a position, most-played-through first. */
export function continuations(fen: string): Continuation[] {
  return [...(openingIndex().next.get(fenKey(fen))?.values() ?? [])].sort((a, b) => b.lines - a.lines || a.uci.localeCompare(b.uci));
}

/** The deepest named opening along a move list (UCI from the start). */
export function nameAlong(uci: string[]): OpeningEntry | null {
  const { names } = openingIndex();
  const p = startPosition();
  let found: OpeningEntry | null = null;
  for (const m of uci) { applyUci(p, m); found = names.get(keyOf(p)) ?? found; }
  return found;
}

// ---- Search ---------------------------------------------------------------------------------
/** Lower case, no accents or punctuation, and either spelling of Defence/Centre. */
export function normalize(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/defense/g, "defence").replace(/center/g, "centre").replace(/[^a-z0-9]+/g, " ").trim();
}
let haystack: string[] | null = null;

/** Moves typed as SAN ("e4 c5 Nf3", move numbers allowed) → UCI, or null if they aren't a legal line. */
export function parseMoveQuery(q: string): string[] | null {
  const tokens = q.replace(/\d+\.(\.\.)?/g, " ").trim().split(/\s+/).filter(Boolean);
  if (!tokens.length || !tokens.every(t => /^([KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](=?[QRBN])?|O-O(-O)?)[+#]?$/i.test(t))) return null;
  const c = new Chess();
  const out: string[] = [];
  for (const t of tokens) {
    let m;
    try { m = c.move(t); } catch {
      // Allow lower-case piece letters ("nf3") where they aren't pawn moves.
      try { m = c.move(t[0].toUpperCase() + t.slice(1)); } catch { return null; }
    }
    out.push(`${m.from}${m.to}${m.promotion ?? ""}`);
  }
  return out;
}

export interface SearchOptions { first?: string; volume?: string }
/** Openings matching a name, an ECO code ("B90", "B9") or a move sequence. */
export function searchOpenings(query: string, opts: SearchOptions = {}): OpeningEntry[] {
  const all = openings();
  haystack ??= all.map(e => normalize(`${e.name} ${e.eco}`));
  const q = query.trim();
  let hits: OpeningEntry[];
  const moves = q ? parseMoveQuery(q) : null;
  if (!q) hits = all;
  else if (/^[a-e]\d{0,2}$/i.test(q)) hits = all.filter(e => e.eco.startsWith(q.toUpperCase()));
  else if (moves) hits = all.filter(e => moves.every((m, i) => e.uci[i] === m)).sort((a, b) => a.uci.length - b.uci.length);
  else {
    const words = normalize(q).split(" ").filter(Boolean);
    hits = all.filter((_, i) => words.every(w => haystack![i].includes(w)));
    // Names that start with the query first, then shorter (more general) names.
    const n = normalize(q);
    hits.sort((a, b) => Number(!normalize(a.name).startsWith(n)) - Number(!normalize(b.name).startsWith(n)) || a.name.length - b.name.length);
  }
  if (opts.volume) hits = hits.filter(e => e.eco[0] === opts.volume);
  if (opts.first) hits = hits.filter(e => (opts.first === "other" ? !["e2e4", "d2d4", "c2c4", "g1f3"].includes(e.uci[0]) : e.uci[0] === opts.first));
  return hits;
}

/** SAN for an entry's moves (computed on demand). */
export function sanLineOf(uci: string[]): string[] {
  const c = new Chess();
  return uci.map(m => c.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] }).san);
}
/** "1. e4 c5 2. Nf3" */
export function movesText(san: string[]): string {
  return san.map((s, i) => (i % 2 === 0 ? `${i / 2 + 1}. ${s}` : s)).join(" ");
}
/**
 * Which side an opening is usually studied from. The most specific part of the name decides
 * ("…, English Attack" is White's choice, "…: Berlin Defence" is Black's), then the family.
 */
export function naturalSide(e: OpeningEntry): "w" | "b" {
  const last = e.name.split(/[:,]/).pop()!.trim();
  if (/Countergambit|Counterattack|Defence|Declined|Accepted/.test(last)) return "b";
  if (/Attack|Gambit|System|Opening|Game/.test(last)) return "w";
  return /Defence|Countergambit|Counterattack|Declined|Accepted/.test(e.family) ? "b" : "w";
}
/** The position after the first `ply` moves. */
export function fenAfter(uci: string[], ply = uci.length): string {
  const c = new Chess();
  for (const m of uci.slice(0, ply)) c.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });
  return c.fen();
}
export { clonePosition };
