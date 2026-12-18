// Opening trainer: a small, curated repertoire of main lines and a
// spaced-repetition schedule (Leitner boxes) kept in this browser.
import { Chess, type Move } from "chess.js";
import { storageKey } from "./sitePaths";
import { isCount, isIsoDate, isRecord, readJson, writeJson } from "./trainingStore";
import type { StorageAccess } from "./localStorageStore";
import { logActivity } from "./activity";

export interface OpeningLine {
  id: string;
  name: string;
  /** The side the learner plays. */
  side: "w" | "b";
  moves: string[];
  /** One or two sentences on the plan behind the line. */
  idea: string;
}

const line = (id: string, name: string, side: "w" | "b", moves: string, idea: string): OpeningLine =>
  ({ id, name, side, moves: moves.split(/\s+/), idea });

export const OPENING_LINES: OpeningLine[] = [
  line("italian", "Italian Game · Giuoco Pianissimo", "w", "e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O Re1 a6 Bb3 Ba7",
    "A slow build-up: c3 and d3 keep the centre solid, then White castles, brings the rook to e1 and prepares d4 or a knight tour to g3."),
  line("ruy-closed", "Ruy Lopez · Closed", "w", "e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3",
    "The bishop pressures the knight that guards e5. c3 and h3 prepare a lasting d4 without allowing a pin on f3."),
  line("scotch", "Scotch Game", "w", "e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5 Qe7 Qe2 Nd5 c4",
    "White opens the centre at once. After the knight trade, e5 gains space and c4 chases Black's best piece."),
  line("qgd", "Queen's Gambit Declined", "w", "d4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4 b6",
    "c4 challenges Black's centre. The pin with Bg5 adds pressure on d5 while White develops calmly behind it."),
  line("london", "London System", "w", "d4 d5 Bf4 Nf6 e3 e6 Nf3 c5 c3 Nc6 Nbd2 Bd6 Bg3 O-O Bd3",
    "One reliable setup against almost anything: bishop out before e3, a pawn triangle on c3-d4-e3, and a kingside attack later."),
  line("english", "English Opening · Reversed Sicilian", "w", "c4 e5 Nc3 Nf6 g3 d5 cxd5 Nxd5 Bg2 Nb6 Nf3 Nc6 O-O",
    "White plays a Sicilian with an extra move. The fianchettoed bishop on g2 bears down the long diagonal toward b7 and the centre."),
  line("najdorf", "Sicilian Najdorf · English Attack", "b", "e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6 f3 Be7 Qd2 O-O",
    "...a6 keeps knights and bishops off b5. ...e5 kicks the knight and claims d4; Black's counterplay comes on the queenside and with ...d5."),
  line("french-advance", "French Defence · Advance", "b", "e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6 a3 c4",
    "Black attacks White's pawn chain at its base with ...c5, piles on d4, then ...c4 fixes the queenside for a long middlegame."),
  line("caro-classical", "Caro-Kann · Classical", "b", "e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7 h5 Bh7",
    "The light-squared bishop gets outside the pawn chain before ...e6. Black stays solid and waits to strike with ...c5 or ...e5."),
  line("scandinavian", "Scandinavian Defence", "b", "e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 Bf5 Bc4 e6 Bd2 c6",
    "Black trades the e-pawn at once. The queen sits safely on a5, and ...Bf5, ...e6, ...c6 build a sturdy Caro-Kann-like shell."),
  line("kid", "King's Indian · Classical", "b", "d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6 d5 Ne7",
    "Black lets White take the centre, then hits back with ...e5. After d5 the plan is ...Ne8 and ...f5 with a kingside storm."),
  line("nimzo", "Nimzo-Indian · Rubinstein", "b", "d4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5 Nf3 c5 O-O Nc6",
    "The pin on c3 fights for e4. Black castles, strikes the centre with ...d5 and ...c5, and is happy to give the bishop for doubled pawns."),
  line("slav", "Slav Defence · Main Line", "b", "d4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5 e3 e6 Bxc4 Bb4 O-O",
    "...c6 supports d5 without locking in the bishop. Black takes on c4, develops the bishop to f5 first, then completes with ...e6 and ...Bb4."),
];

// ---- Your repertoire: any opening added from the Opening library ------------------------------
export const REPERTOIRE_KEY = storageKey("opening-repertoire-v1");
export interface RepertoireLine extends OpeningLine { eco: string; libraryId: string }
const MAX_REPERTOIRE = 200;

function parseRepertoire(v: unknown): RepertoireLine[] | null {
  if (!Array.isArray(v)) return null;
  const out: RepertoireLine[] = [];
  for (const r of v.slice(0, MAX_REPERTOIRE)) {
    if (!isRecord(r) || typeof r.id !== "string" || !r.id.startsWith("lib-") || typeof r.name !== "string" || (r.side !== "w" && r.side !== "b")
      || !Array.isArray(r.moves) || !r.moves.length || r.moves.length > 60 || !r.moves.every(m => typeof m === "string") || typeof r.eco !== "string" || typeof r.libraryId !== "string") continue;
    const l: RepertoireLine = { id: r.id, name: r.name.slice(0, 200), side: r.side as "w" | "b", moves: r.moves as string[], idea: typeof r.idea === "string" ? r.idea.slice(0, 400) : "", eco: r.eco.slice(0, 3), libraryId: r.libraryId };
    try { lineMoves(l); out.push(l); } catch { /* an illegal line is dropped */ }
  }
  return out;
}
export const loadRepertoire = (storage?: StorageAccess | null) => readJson(REPERTOIRE_KEY, parseRepertoire, [], storage);
/** The curated lines followed by your own. */
export const allLines = (storage?: StorageAccess | null): OpeningLine[] => [...OPENING_LINES, ...loadRepertoire(storage)];
export const repertoireId = (libraryId: string, side: "w" | "b") => `lib-${libraryId}-${side}`;

/** Adds a library opening to your repertoire (or returns it if it's already there). */
export function addToRepertoire(entry: { libraryId: string; name: string; eco: string; moves: string[]; side: "w" | "b" }, storage?: StorageAccess | null): RepertoireLine {
  const list = loadRepertoire(storage);
  const id = repertoireId(entry.libraryId, entry.side);
  const existing = list.find(l => l.id === id);
  if (existing) return existing;
  const line: RepertoireLine = { id, name: entry.name, side: entry.side, moves: entry.moves, eco: entry.eco, libraryId: entry.libraryId,
    idea: `From the opening library (${entry.eco}). Learn it with the arrows, then play it from memory until it sticks.` };
  lineMoves(line); // throws on an illegal line
  if (!learnerMoveCount(line)) throw new Error("This line has no moves for that side to learn.");
  writeJson(REPERTOIRE_KEY, [...list, line].slice(-MAX_REPERTOIRE), storage);
  return line;
}
export function removeFromRepertoire(id: string, storage?: StorageAccess | null) {
  writeJson(REPERTOIRE_KEY, loadRepertoire(storage).filter(l => l.id !== id), storage);
}

export const getLine = (id: string | null | undefined, storage?: StorageAccess | null) =>
  OPENING_LINES.find(l => l.id === id) ?? (id?.startsWith("lib-") ? loadRepertoire(storage).find(l => l.id === id) : undefined);

/** Every move of the line with its from/to squares (throws if the data is wrong). */
export function lineMoves(l: OpeningLine): Move[] {
  const chess = new Chess();
  return l.moves.map(san => chess.move(san));
}

export const learnerToMove = (l: OpeningLine, ply: number) => (ply % 2 === 0) === (l.side === "w");
export const learnerMoveCount = (l: OpeningLine) => l.moves.filter((_, i) => learnerToMove(l, i)).length;

// ---- One run through a line --------------------------------------------------

export interface Drill {
  lineId: string;
  /** Number of plies already played on the board. */
  ply: number;
  mistakes: number;
  hints: number;
  complete: boolean;
}

/** Starts a run and plays the opponent's moves until it is the learner's turn. */
export function startDrill(l: OpeningLine): Drill {
  return autoplay(l, { lineId: l.id, ply: 0, mistakes: 0, hints: 0, complete: false });
}

/** Plays the opponent's book moves. The UI shows them one at a time by calling this after a short delay. */
export function autoplay(l: OpeningLine, d: Drill, maxPlies = Infinity): Drill {
  let ply = d.ply, played = 0;
  while (ply < l.moves.length && !learnerToMove(l, ply) && played < maxPlies) { ply++; played++; }
  return { ...d, ply, complete: ply >= l.moves.length };
}

export type Verdict = "correct" | "wrong";

/** Checks the learner's move against the book. A wrong move leaves the board unchanged. */
export function tryMove(l: OpeningLine, d: Drill, move: { from: string; to: string; promotion?: string }): { drill: Drill; verdict: Verdict } {
  if (d.complete || !learnerToMove(l, d.ply)) return { drill: d, verdict: "wrong" };
  const expected = lineMoves(l)[d.ply];
  const ok = expected.from === move.from && expected.to === move.to && (expected.promotion ?? "") === (move.promotion ?? "");
  if (!ok) return { drill: { ...d, mistakes: d.mistakes + 1 }, verdict: "wrong" };
  const ply = d.ply + 1;
  return { drill: { ...d, ply, complete: ply >= l.moves.length }, verdict: "correct" };
}

export const expectedMove = (l: OpeningLine, d: Drill): Move | null => (d.complete ? null : lineMoves(l)[d.ply] ?? null);
export const withHint = (d: Drill): Drill => ({ ...d, hints: d.hints + 1 });

// ---- Spaced repetition --------------------------------------------------------

/** Days until the next review for each Leitner box. */
export const BOX_DAYS = [0, 1, 3, 7, 14, 30];
export const MASTERED_BOX = 3;
export interface LineProgress {
  box: number; reps: number; perfect: number; lastAt: string; dueAt: string;
  /** Highest box this line has reached (badges use it, so a later slip never takes one away). */
  best?: number;
}
export type OpeningProgress = Record<string, LineProgress>;
export const OPENING_PROGRESS_KEY = storageKey("opening-progress-v1");

/** Local midnight `days` calendar days after `now`. */
const startOfLocalDay = (now: Date, days: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);

/**
 * A clean run (no mistakes or hints) moves a due line up a box; a messy one moves it down.
 * A clean run before the line is due is extra practice: it keeps the box and the due date,
 * so a line can't be "mastered" by repeating it in one sitting. Due dates fall at the
 * start of the local day, so "due tomorrow" means any time tomorrow.
 */
export function recordRun(prev: LineProgress | undefined, d: Pick<Drill, "mistakes" | "hints">, now: Date): LineProgress {
  const box0 = prev?.box ?? 0;
  const clean = d.mistakes === 0 && d.hints === 0;
  const early = !!prev && !isDue(prev, now);
  const reps = (prev?.reps ?? 0) + 1, perfect = (prev?.perfect ?? 0) + Number(clean), lastAt = now.toISOString();
  const bestBefore = Math.max(prev?.best ?? 0, box0);
  if (clean && early) return { box: box0, reps, perfect, lastAt, dueAt: prev.dueAt, best: bestBefore };
  const box = clean ? Math.min(BOX_DAYS.length - 1, box0 + 1) : d.mistakes + d.hints <= 1 ? Math.max(0, box0 - 1) : 0;
  return { box, reps, perfect, lastAt, dueAt: startOfLocalDay(now, BOX_DAYS[box]).toISOString(), best: Math.max(bestBefore, box) };
}

/** The highest box a line has reached. */
export const bestBox = (p: LineProgress) => Math.max(p.best ?? 0, p.box);

export const isDue = (p: LineProgress | undefined, now: Date) => !p || Date.parse(p.dueAt) <= now.getTime();

/** The next line to review: overdue lines first (oldest due date), then lines never practised. */
export function nextDue(lines: OpeningLine[], progress: OpeningProgress, now: Date): OpeningLine | null {
  const seen = lines.filter(l => progress[l.id] && isDue(progress[l.id], now)).sort((a, b) => progress[a.id].dueAt.localeCompare(progress[b.id].dueAt));
  return seen[0] ?? lines.find(l => !progress[l.id]) ?? null;
}

function parseProgress(v: unknown, known: Set<string>): OpeningProgress | null {
  if (!isRecord(v)) return null;
  const out: OpeningProgress = {};
  for (const [id, p] of Object.entries(v)) {
    if (!known.has(id) || !isRecord(p)) continue;
    if (isCount(p.box, BOX_DAYS.length - 1) && isCount(p.reps) && isCount(p.perfect) && isIsoDate(p.lastAt) && isIsoDate(p.dueAt))
      out[id] = { box: p.box, reps: p.reps, perfect: p.perfect, lastAt: p.lastAt, dueAt: p.dueAt, best: isCount(p.best, BOX_DAYS.length - 1) ? Math.max(p.best, p.box) : p.box };
  }
  return out;
}

export function loadOpeningProgress(storage?: StorageAccess | null): OpeningProgress {
  const known = new Set(allLines(storage).map(l => l.id));
  return readJson(OPENING_PROGRESS_KEY, v => parseProgress(v, known), {}, storage);
}

export function saveOpeningRun(lineId: string, d: Pick<Drill, "mistakes" | "hints">, now = new Date(), storage?: StorageAccess | null): OpeningProgress {
  const all = loadOpeningProgress(storage);
  const next = { ...all, [lineId]: recordRun(all[lineId], d, now) };
  writeJson(OPENING_PROGRESS_KEY, next, storage);
  logActivity(now, storage);
  return next;
}
