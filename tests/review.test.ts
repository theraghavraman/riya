// Game Review: classifications, coach notes, accuracy, rating, phases and the opening book.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Chess } from "chess.js";
import { parseStudy, type PositionScore } from "../src/analysis/game";
import { classifyMove, estimateRating, gameAccuracy, moveAccuracy, playLine, reviewGame, expectedPoints, CLASS_ORDER, CLASS_INFO } from "../src/analysis/review";
import { bookInfo } from "../src/analysis/openingBook";

const score = (cp: number | null, best: string | null, pv: string[] = best ? [best] : [], mate: number | null = null, terminal?: "white-mate" | "black-mate" | "draw"): PositionScore =>
  ({ evaluation: { cp, mate, ...(terminal ? { terminal } : {}) }, lines: best ? [{ multipv: 1, depth: 14, cp, mate, pv }] : [], bestmove: best, depth: 14 });
const fensOf = (moves: string) => { const c = new Chess(); const f = [c.fen()]; for (const m of moves.split(" ")) { c.move(m); f.push(c.fen()); } return f; };
const base = { isBook: false, isBest: false, loss: 0, epBefore: 0.5, epAfter: 0.5, prevLoss: 0, secondEP: null, onlyMoveEP: null, sacrifice: false, mateBefore: null, mateAfter: null };

test("opening book: every named line is legal, names survive transpositions, book depth stops at the first new move", () => {
  assert.equal(bookInfo(fensOf("d4 Nf6 c4 e6 Nc3 Bb4")).name, "Nimzo-Indian Defence");
  assert.equal(bookInfo(fensOf("c4 e6 d4 Nf6 Nc3 Bb4")).name, "Nimzo-Indian Defence");
  const b = bookInfo(fensOf("e4 e5 Nf3 Nc6 Bc4 h5"));
  assert.equal(b.bookPlies, 5); assert.equal(b.name, "Italian Game"); assert.equal(b.namedAt, 5);
  assert.deepEqual(bookInfo(["8/8/8/4k3/8/8/8/4K3 w - - 0 1"]), { bookPlies: 0, name: null, namedAt: 0 });
});

test("classification thresholds follow expected-points loss", () => {
  const c = (loss: number) => classifyMove({ ...base, loss, epAfter: 0.5 - loss });
  assert.equal(classifyMove({ ...base, isBest: true }), "best");
  assert.equal(c(0.01), "excellent"); assert.equal(c(0.03), "good"); assert.equal(c(0.07), "inaccuracy"); assert.equal(c(0.15), "mistake"); assert.equal(c(0.3), "blunder");
  assert.equal(classifyMove({ ...base, isBook: true, loss: 0.3 }), "book");
  assert.equal(classifyMove({ ...base, isBest: true, checkmates: true, sacrifice: true }), "best", "mate is simply best");
});

test("special classifications: brilliant, great and miss", () => {
  assert.equal(classifyMove({ ...base, isBest: true, sacrifice: true, epBefore: 0.8, epAfter: 0.8, secondEP: 0.6 }), "brilliant");
  assert.equal(classifyMove({ ...base, isBest: true, sacrifice: true, epBefore: 0.2, epAfter: 0.2 }), "best", "a sacrifice that leaves you worse is not brilliant");
  assert.equal(classifyMove({ ...base, isBest: true, sacrifice: true, epBefore: 1, epAfter: 1, secondEP: 0.99 }), "best", "not brilliant when already completely winning anyway");
  assert.equal(classifyMove({ ...base, isBest: true, epBefore: 0.55, epAfter: 0.55, onlyMoveEP: 0.2 }), "great");
  assert.equal(classifyMove({ ...base, isBest: true, epBefore: 0.55, epAfter: 0.55, onlyMoveEP: 0.5 }), "best", "other moves were fine too");
  assert.equal(classifyMove({ ...base, loss: 0.15, prevLoss: 0.2, epBefore: 0.8, epAfter: 0.65 }), "miss");
  assert.equal(classifyMove({ ...base, loss: 0.15, prevLoss: 0, epBefore: 0.8, epAfter: 0.65 }), "mistake", "no opponent error, no miss");
  assert.equal(classifyMove({ ...base, loss: 0.01, epBefore: 1, epAfter: 0.99, mateBefore: 2, mateAfter: null }), "miss", "letting a mate in 2 slip");
  assert.deepEqual(CLASS_ORDER.map(k => CLASS_INFO[k].label), ["Brilliant", "Great", "Best", "Excellent", "Good", "Book", "Inaccuracy", "Mistake", "Miss", "Blunder"]);
});

test("material lines detect sacrifices but not completed trades", () => {
  const c = new Chess();
  for (const m of "e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Nf6 Qb3 Qe7 Nc3 c6 Bg5 b5 Nxb5 cxb5 Bxb5+ Nbd7 O-O-O Rd8 Rxd7 Rxd7 Rd1 Qe6 Bxd7+ Nxd7".split(" ")) c.move(m);
  const queenSac = playLine(c.fen(), ["b3b8", "d7b8", "d1d8"], "w");
  assert.ok(queenSac.minDelta <= -2, `minDelta ${queenSac.minDelta}`);
  const trade = playLine(new Chess("4k3/8/8/3n4/8/2N5/8/4K3 w - - 0 1").fen(), ["c3d5", "e8d7", "e1d2"], "w");
  assert.ok(trade.minDelta >= 0);
  const hang = playLine("4k3/8/8/8/3q4/8/8/R3K3 w - - 0 1", ["a1a4", "d4a4", "e1f2"], "w");
  assert.equal(hang.settledDelta, -5);
});

test("review of a short game: blunder allowing mate, checkmate, key moments, accuracy", () => {
  const s = parseStudy('[White "Ann"]\n[Black "Bo"]\n[Result "0-1"]\n\n1. f3 e5 2. g4 Qh4# 0-1', "pgn");
  const scores = [score(30, "e2e4"), score(-40, "e7e5", ["e7e5", "g2g4"]), score(-50, "e2e4", ["e2e4"]), score(null, "d8h4", ["d8h4"], -1), score(null, null, [], -1, "black-mate")];
  const r = reviewGame(s, scores);
  assert.equal(r.complete, true);
  // Fool's Mate is a named line, but g4 loses at once: the book ends there, and mate is "best".
  assert.deepEqual(r.moves.map(m => m.cls), ["book", "book", "blunder", "best"]);
  assert.equal(r.bookPlies, 2);
  assert.equal(r.opening?.name, "Barnes Opening: Fool's Mate");
  const g4 = r.moves[2];
  assert.equal(g4.coach.headline, "g4 is a blunder.");
  assert.match(g4.coach.detail.join(" "), /allows mate in 1, starting with Qh4#/);
  assert.match(g4.coach.detail.join(" "), /Best was e4\./);
  assert.equal(r.moves[3].coach.headline, "Qh4# is checkmate!");
  assert.ok(r.keyPlies.includes(3));
  assert.ok(r.sides.w.accuracy! < r.sides.b.accuracy!);
  assert.equal(r.sides.b.counts.best, 1); assert.equal(r.sides.b.counts.book, 1); assert.equal(r.sides.w.counts.blunder, 1);
  assert.equal(r.sides.w.rating, null, "too few moves for a rating");
  // Partial results review only the moves whose both positions are scored.
  assert.equal(reviewGame(s, scores.slice(0, 3)).moves.length, 2);
  assert.equal(reviewGame(s, scores.slice(0, 3)).complete, false);
});

test("review marks book moves and names the opening; the last book move is a key moment", () => {
  const s = parseStudy("1. e4 e5 2. Nf3 Nc6 3. Bc4 h5 *", "pgn");
  const scores = Array.from({ length: 7 }, (_, i) => score(20 - i, null));
  const r = reviewGame(s, scores);
  assert.deepEqual(r.moves.slice(0, 5).map(m => m.cls), ["book", "book", "book", "book", "book"]);
  assert.equal(r.opening?.name, "Italian Game");
  assert.match(r.moves[4].coach.detail.join(" "), /This is the Italian Game\./);
  assert.ok(r.keyPlies.includes(5));
  assert.equal(r.moves[0].phase, "opening");
});

test("accuracy, expected points and the rating estimate behave sensibly", () => {
  assert.equal(moveAccuracy(0), 100); assert.ok(moveAccuracy(5) > moveAccuracy(20)); assert.ok(moveAccuracy(80) < 5);
  assert.equal(gameAccuracy([], []), null); assert.equal(Math.round(gameAccuracy([100, 100], [1, 1])!), 100);
  assert.ok(gameAccuracy([100, 20], [1, 1])! < 60, "a harmonic component punishes one bad move");
  assert.equal(expectedPoints({ cp: 0, mate: null }, "w"), 0.5); assert.equal(expectedPoints({ cp: null, mate: 3 }, "b"), 0);
  assert.equal(estimateRating([0, 0, 0]), null);
  const strong = estimateRating([5, 10, 0, 15, 5, 8])!, weak = estimateRating([150, 200, 90, 300, 120, 80])!;
  assert.ok(strong >= 2700 && weak <= 700 && strong % 50 === 0, `${strong} ${weak}`);
});

test("consistent values: a position is worth at least the move played from it", async () => {
  const { consistentValues } = await import("../src/analysis/review");
  const s = parseStudy("1. e4 e5 2. Nf3 *", "pgn");
  // White's e4 looked like +0.2, but after e4 the engine rates Black's position at -1.5 (i.e. White better than thought).
  const raw = [score(20, "e2e4"), score(150, "e7e5"), score(140, "g1f3"), score(130, null)];
  const v = consistentValues(s, raw);
  for (let i = 0; i < v.length - 1; i++) assert.ok(v[i] >= 1 - v[i + 1] - 1e-9, `position ${i}`);
  assert.ok(v[0] > 0.6, "White's starting value is raised to what e4 actually achieved");
});

test("same-search comparison: a second-best candidate is judged from its own line", () => {
  const s = parseStudy('[FEN "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1"]\n[SetUp "1"]\n\n1. Rd7 *', "pgn");
  const before: PositionScore = { evaluation: { cp: null, mate: 1 }, bestmove: "d1d8", depth: 14,
    lines: [{ multipv: 1, depth: 14, cp: null, mate: 1, pv: ["d1d8"] }, { multipv: 2, depth: 14, cp: 110, mate: null, pv: ["d1d7", "g8f8"] }] };
  // A noisy separate search of the next position says -3.0 for White; the same-search line says +1.10.
  const after: PositionScore = { evaluation: { cp: -300, mate: null }, bestmove: "g8f8", depth: 14, lines: [{ multipv: 1, depth: 14, cp: 300, mate: null, pv: ["g8f8"] }] };
  const r = reviewGame(s, [before, after]);
  assert.equal(r.moves[0].cls, "miss", "Rd7 misses mate in 1, judged against the line it came from");
  assert.ok(r.moves[0].epAfter > 0.55, `epAfter ${r.moves[0].epAfter}`);
});

test("smooth graph path passes through every point without overshooting", async () => {
  const { smoothPath } = await import("../src/components/analysis/ReviewParts");
  const pts: [number, number][] = [[0, 50], [10, 50], [20, 10], [30, 10], [40, 90]];
  const d = smoothPath(pts);
  assert.match(d, /^M0\.00 50\.00/); assert.equal((d.match(/C/g) ?? []).length, 4);
  for (const [x, y] of pts.slice(1)) assert.ok(d.includes(`${x.toFixed(2)} ${y.toFixed(2)}`));
  const ys = [...d.matchAll(/(-?\d+\.\d+) (-?\d+\.\d+)/g)].map(m => Number(m[2]));
  assert.ok(Math.min(...ys) >= 10 - 1e-9 && Math.max(...ys) <= 90 + 1e-9, "control points stay within the data range");
});
