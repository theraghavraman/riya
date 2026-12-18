// Train section: coordinates, opening trainer, endgame drills, board editor, profile.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Chess } from "chess.js";
import { answer, bestScore, COORD_ROUND_MS, isDarkSquare, loadCoordRecords, nameChoices, newRound, randomSquare, saveCoordRecord, tickRound } from "../src/lib/coordinates";
import { autoplay, expectedMove, learnerMoveCount, lineMoves, loadOpeningProgress, nextDue, OPENING_LINES, recordRun, saveOpeningRun, startDrill, tryMove, withHint } from "../src/lib/openings";
import { customDrill, drillStatus, ENDGAME_DRILLS, getDrill, loadEndgameProgress, saveEndgameSolve, starsFor, verifyResult } from "../src/lib/endgames";
import { checkPosition, EMPTY_SETUP, fenFromSetup, flipPlacement, placePiece, setupFromFen, START_SETUP } from "../src/lib/positionEditor";
import { computeAchievements, computeStats, type GameRow } from "../src/lib/achievements";
import { BOTS } from "../src/lib/bots";

function memory() { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } }; }
function seq(...values: number[]) { let i = 0; return () => values[i++ % values.length]; }

test("coordinates: square colours, prompts and answer choices", () => {
  assert.equal(isDarkSquare("a1"), true); assert.equal(isDarkSquare("h1"), false); assert.equal(isDarkSquare("e4"), false); assert.equal(isDarkSquare("d4"), true);
  for (let i = 0; i < 200; i++) assert.notEqual(randomSquare(Math.random, "e4"), "e4");
  for (let i = 0; i < 100; i++) {
    const target = randomSquare();
    const c = nameChoices(target);
    assert.equal(c.length, 4); assert.equal(new Set(c).size, 4); assert.ok(c.includes(target));
    assert.ok(c.every(s => /^[a-h][1-8]$/.test(s)));
  }
});

test("coordinates: a round scores, keeps the target after a miss, and ends after 30 seconds", () => {
  let r = newRound("find", "w", 0, seq(0.5));
  const first = r.target;
  let res = answer(r, first === "a1" ? "a2" : "a1", 100);
  assert.equal(res.correct, false); assert.equal(res.round.target, first); assert.equal(res.round.misses, 1);
  res = answer(res.round, first, 200);
  assert.equal(res.correct, true); assert.equal(res.round.score, 1); assert.notEqual(res.round.target, first);
  r = tickRound(res.round, COORD_ROUND_MS + 1);
  assert.equal(r.finished, true);
  assert.equal(answer(r, r.target, COORD_ROUND_MS + 2).round.score, 1, "no points after the bell");
  const named = newRound("name", "b", 0);
  assert.equal(named.choices.length, 4);
});

test("coordinates: records are kept and the best score is per mode and side", () => {
  const s = memory();
  saveCoordRecord({ mode: "find", side: "w", score: 12, misses: 1, at: new Date().toISOString() }, s);
  saveCoordRecord({ mode: "name", side: "b", score: 19, misses: 0, at: new Date().toISOString() }, s);
  assert.equal(loadCoordRecords(s).length, 2);
  assert.equal(bestScore(loadCoordRecords(s)), 19);
  assert.equal(bestScore(loadCoordRecords(s), "find"), 12);
  assert.equal(bestScore(loadCoordRecords(s), undefined, "w"), 12);
});

test("openings: every line is legal, unique and gives the learner several moves", () => {
  assert.equal(new Set(OPENING_LINES.map(l => l.id)).size, OPENING_LINES.length);
  for (const l of OPENING_LINES) {
    assert.equal(lineMoves(l).length, l.moves.length, l.id);
    assert.ok(learnerMoveCount(l) >= 6, l.id);
  }
  assert.ok(OPENING_LINES.some(l => l.side === "w") && OPENING_LINES.some(l => l.side === "b"));
});

test("openings: a drill accepts book moves, rejects others and completes", () => {
  const black = OPENING_LINES.find(l => l.side === "b")!;
  let d = startDrill(black);
  assert.equal(d.ply, 1, "White's first move is played for a Black learner");
  const wrong = tryMove(black, d, { from: "a7", to: "a6" });
  assert.equal(wrong.verdict, "wrong"); assert.equal(wrong.drill.ply, 1); assert.equal(wrong.drill.mistakes, 1);
  d = withHint(wrong.drill);
  while (!d.complete) {
    const m = expectedMove(black, d)!;
    const r = tryMove(black, d, { from: m.from, to: m.to, promotion: m.promotion });
    assert.equal(r.verdict, "correct");
    d = autoplay(black, r.drill);
  }
  assert.equal(d.complete, true); assert.equal(d.hints, 1); assert.equal(d.mistakes, 1);
  assert.equal(tryMove(black, d, { from: "e2", to: "e4" }).verdict, "wrong");
});

test("openings: Leitner schedule moves clean runs up and messy runs down", () => {
  // Due dates fall at local midnight, and a clean run only moves a line up once it is due.
  const now = new Date(2026, 0, 1, 10);
  let p = recordRun(undefined, { mistakes: 0, hints: 0 }, now);
  assert.equal(p.box, 1); assert.equal(p.dueAt, new Date(2026, 0, 2).toISOString());
  p = recordRun(p, { mistakes: 0, hints: 0 }, new Date(2026, 0, 2, 9)); assert.equal(p.box, 2);
  p = recordRun(p, { mistakes: 1, hints: 0 }, new Date(2026, 0, 2, 10)); assert.equal(p.box, 1);
  p = recordRun(p, { mistakes: 2, hints: 1 }, new Date(2026, 0, 2, 11)); assert.equal(p.box, 0); assert.equal(p.reps, 4); assert.equal(p.perfect, 2);
  const s = memory();
  saveOpeningRun("italian", { mistakes: 0, hints: 0 }, now, s);
  const progress = loadOpeningProgress(s);
  assert.equal(progress.italian.box, 1);
  assert.notEqual(nextDue(OPENING_LINES, progress, now)?.id, "italian", "an unseen line comes before one not yet due");
  assert.equal(nextDue(OPENING_LINES, progress, new Date("2026-01-03T00:00:00Z"))?.id, "italian", "an overdue line comes first");
  assert.deepEqual(Object.keys(loadOpeningProgress(memory())), []);
});

test("endgames: every drill is a legal position that is not already over", () => {
  assert.equal(new Set(ENDGAME_DRILLS.map(d => d.id)).size, ENDGAME_DRILLS.length);
  for (const d of ENDGAME_DRILLS) {
    const c = new Chess(d.fen);
    assert.equal(c.isGameOver(), false, d.id);
    assert.ok(checkPosition(d.fen).ok, d.id);
    assert.ok(d.par > 0 && d.limit >= d.par, d.id);
  }
});

test("endgames: status covers mate, stalemate, promotion and the move limit", () => {
  const kq = getDrill("kq-k")!;
  assert.deepEqual(drillStatus(kq, new Chess("k7/1Q6/1K6/8/8/8/8/8 b - - 0 1"), "w", 9).state, "won");
  const stale = drillStatus(kq, new Chess("k7/2Q5/1K6/8/8/8/8/8 b - - 0 1"), "w", 9);
  assert.equal(stale.state, "lost"); assert.match((stale as { reason: string }).reason, /Stalemate/);
  assert.equal(drillStatus(kq, new Chess(kq.fen), "w", 0).state, "playing");
  assert.equal(drillStatus(kq, new Chess("8/8/8/4k3/8/8/8/3QK3 b - - 0 1"), "w", kq.limit).state, "lost");
  const kp = getDrill("kp-opposition")!;
  assert.equal(drillStatus(kp, new Chess("4Q3/8/2k1K3/8/8/8/8/8 b - - 0 1"), "w", 4, true).state, "verify");
  assert.equal(verifyResult(kp, null, -9).state, "won"); assert.equal(verifyResult(kp, 30, null).state, "lost");
  const phil = getDrill("philidor")!;
  assert.equal(drillStatus(phil, new Chess("4k3/R7/8/3KP3/8/8/8/1r6 w - - 1 2"), "b", phil.limit).state, "verify");
  assert.equal(verifyResult(phil, 40, null).state, "won"); assert.equal(verifyResult(phil, 900, null).state, "lost"); assert.equal(verifyResult(phil, null, 5).state, "lost");
  const custom = customDrill("4k3/8/8/8/8/8/8/4K3 w - - 0 1");
  assert.equal(drillStatus(custom, new Chess(custom.fen), "w", 0).state, "won", "bare kings are a draw");
});

test("endgames: stars and saved progress keep the best result", () => {
  const kr = getDrill("kr-k")!;
  assert.equal(starsFor(kr, kr.par, 0), 3); assert.equal(starsFor(kr, kr.par + 2, 0), 2); assert.equal(starsFor(kr, kr.par * 3, 0), 1); assert.equal(starsFor(kr, kr.par, 2), 1);
  const s = memory();
  saveEndgameSolve("kr-k", 2, 20, new Date(), s);
  saveEndgameSolve("kr-k", 1, 25, new Date(), s);
  const p = loadEndgameProgress(s)["kr-k"];
  assert.equal(p.stars, 2); assert.equal(p.bestMoves, 20); assert.equal(p.solves, 2);
  assert.deepEqual(saveEndgameSolve("custom", 3, 1, new Date(), s)["custom"], undefined, "free play is not recorded");
});

test("board editor: FEN round trip, castling filtering and legality checks", () => {
  const start = START_SETUP();
  assert.equal(fenFromSetup(start), "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
  const noRook = { ...start, placement: placePiece(start.placement, "h1", null) };
  assert.match(fenFromSetup(noRook), / w Qkq /);
  assert.equal(placePiece({ e4: "wQ" }, "e4", "wQ").e4, undefined, "placing the same piece again removes it");
  const empty = EMPTY_SETUP();
  assert.equal(fenFromSetup(empty), "4k3/8/8/8/8/8/8/4K3 w - - 0 1");
  assert.deepEqual(setupFromFen(fenFromSetup(start)).castling, { K: true, Q: true, k: true, q: true });
  assert.equal(flipPlacement({ a1: "wR", e8: "bK" }).h8, "bR");
  assert.ok(checkPosition(fenFromSetup(start)).ok);
  assert.match(checkPosition("8/8/8/8/8/8/8/4K3 w - - 0 1").errors.join(), /Black needs exactly one king/);
  assert.match(checkPosition("4k3/8/8/8/8/8/8/P3K3 w - - 0 1").errors.join(), /first or last rank/);
  assert.match(checkPosition("8/8/8/3kK3/8/8/8/8 w - - 0 1").errors.join(), /next to each other/);
  assert.match(checkPosition("4k3/8/8/8/8/8/8/4R1K1 w - - 0 1").errors.join(), /Black is in check/);
  assert.ok(checkPosition("4k3/8/8/8/8/8/8/4R1K1 b - - 0 1").ok);
  assert.deepEqual(checkPosition("k7/1Q6/1K6/8/8/8/8/8 b - - 0 1").notes, ["This position is already checkmate."]);
});

test("profile: statistics and achievements come from local records", () => {
  const weakest = BOTS[0], strong = BOTS.find(b => b.rating >= 1500)!;
  const row = (botId: string, playerColor: "w" | "b", result: GameRow["result"], day: number, termination: GameRow["termination"] = "checkmate", plyCount = 40): GameRow =>
    ({ botId, playerColor, result, termination, plyCount, timeControl: day % 2 ? "300+0" : null, createdAt: new Date(Date.UTC(2026, 0, day)).toISOString() });
  const games = [row(weakest.id, "w", "1-0", 1), row(weakest.id, "b", "0-1", 2), row(strong.id, "w", "1-0", 3, "resign", 90), row(strong.id, "w", "0-1", 4, "resign"), row(weakest.id, "w", "1/2-1/2", 5, "stalemate")];
  const s = computeStats(games);
  assert.equal(s.games, 5); assert.equal(s.wins, 3); assert.equal(s.draws, 1); assert.equal(s.losses, 1); assert.equal(s.score, 70);
  assert.equal(s.bestWinStreak, 3); assert.deepEqual(s.currentStreak, { kind: "draw", length: 1 });
  assert.equal(s.strongestWin?.botId, strong.id); assert.equal(s.fastestMate, 20);
  assert.equal(s.byBot.find(b => b.botId === weakest.id)?.win, 2);
  const list = computeAchievements({ games, friendGames: 0, puzzles: { rating: 1820, solved: 12, attempts: 20, dailyDays: 2, bestSprint: 4 }, coordinates: [], openings: {}, endgames: {} });
  const earned = new Set(list.filter(a => a.earned).map(a => a.id));
  for (const id of ["first-game", "first-win", "both-colours", "hat-trick", "quick-mate", "giant", "puzzle-10", "puzzle-1800", "clock"]) assert.ok(earned.has(id), id);
  for (const id of ["titan", "marathon", "friends", "daily-7", "opening-1", "endgame-1"]) assert.ok(!earned.has(id), id);
  assert.ok(list.every(a => a.value <= a.target));
  assert.equal(computeAchievements({ games: [], friendGames: 0, puzzles: null, coordinates: [], openings: {}, endgames: {} }).filter(a => a.earned).length, 0);
});

test("typed moves: SAN, coordinates, forgiving case, castling, promotion and errors", async () => {
  const { parseTypedMove } = await import("../src/game/typedMove");
  const start = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
  const ok = (fen: string, text: string) => { const r = parseTypedMove(fen, text); assert.ok(r.ok, `${text}: ${!r.ok && r.error}`); return r.ok ? `${r.from}${r.to}${r.promotion ?? ""}` : ""; };
  assert.equal(ok(start, "e4"), "e2e4"); assert.equal(ok(start, "Nf3"), "g1f3"); assert.equal(ok(start, "nf3"), "g1f3");
  assert.equal(ok(start, "g1f3"), "g1f3"); assert.equal(ok(start, "e2-e4"), "e2e4"); assert.equal(ok(start, " e4! "), "e2e4");
  const castle = "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1";
  assert.equal(ok(castle, "O-O"), "e1g1"); assert.equal(ok(castle, "0-0-0"), "e1c1"); assert.equal(ok(castle, "o-o"), "e1g1");
  const promo = "3r3k/4P3/8/8/8/8/8/K7 w - - 0 1";
  assert.equal(ok(promo, "e8=Q"), "e7e8q"); assert.equal(ok(promo, "e8"), "e7e8q"); assert.equal(ok(promo, "exd8=N"), "e7d8n"); assert.equal(ok(promo, "e7e8r"), "e7e8r"); assert.equal(ok(promo, "e7e8"), "e7e8q");
  // b-pawn capture versus bishop: lower-case b is the pawn when that is legal.
  const bx = "4k3/8/8/8/8/2p5/1P1B4/4K3 w - - 0 1";
  assert.equal(ok(bx, "bxc3"), "b2c3"); assert.equal(ok(bx, "Bxc3"), "d2c3"); assert.equal(ok(bx, "be3"), "d2e3");
  const twoKnights = "4k3/8/8/8/8/8/8/1N2KN2 w - - 0 1";
  const amb = parseTypedMove(twoKnights, "Nd2");
  assert.equal(amb.ok, false); assert.match((amb as { error: string }).error, /ambiguous: Nbd2 or Nfd2/);
  assert.equal(ok(twoKnights, "Nbd2"), "b1d2");
  assert.equal(parseTypedMove(start, "e5").ok, false); assert.equal(parseTypedMove(start, "").ok, false); assert.equal(parseTypedMove(start, "Ke2").ok, false);
});

test("activity: streaks from the training log plus game and puzzle timestamps", async () => {
  const { dayKey, logActivity, loadActivity, summarizeActivity } = await import("../src/lib/activity");
  const now = new Date(2026, 11, 11, 15);
  const day = (n: number) => new Date(2026, 11, 11 + n, 10);
  const s = memory();
  logActivity(day(0), s); logActivity(day(0), s); logActivity(day(-1), s);
  assert.equal(loadActivity(s)[dayKey(day(0))], 2);
  let sum = summarizeActivity(loadActivity(s), [day(-2).toISOString(), day(-5).toISOString(), day(-6).toISOString(), day(-7).toISOString(), day(-8).toISOString()], now);
  assert.equal(sum.streak, 3); assert.equal(sum.best, 4); assert.equal(sum.activeToday, true);
  assert.equal(sum.days.length, 14); assert.equal(sum.days.at(-1)!.count, 2);
  // A streak is still alive on a day you haven't practised yet.
  sum = summarizeActivity({ [dayKey(day(-1))]: 1, [dayKey(day(-2))]: 1 }, [], now);
  assert.equal(sum.streak, 2); assert.equal(sum.activeToday, false);
  assert.equal(summarizeActivity({ [dayKey(day(-3))]: 1 }, [], now).streak, 0);
  // Saving training records logs activity.
  const { saveCoordRecord } = await import("../src/lib/coordinates");
  const t = memory();
  saveCoordRecord({ mode: "find", side: "w", score: 3, misses: 0, at: day(0).toISOString() }, t);
  assert.equal(loadActivity(t)[dayKey(day(0))], 1);
});

test("knight routes: distances, puzzle lengths and records", async () => {
  const { knightDistance, knightMoves, knightPuzzle, saveKnightRecord, loadKnightRecords, bestKnightRecord, KNIGHT_ROUND } = await import("../src/lib/knightRoutes");
  assert.deepEqual(knightMoves("a1").sort(), ["b3", "c2"]); assert.equal(knightMoves("e4").length, 8);
  assert.equal(knightDistance("e4", "e4"), 0); assert.equal(knightDistance("e4", "f6"), 1); assert.equal(knightDistance("e4", "f5"), 2);
  assert.equal(knightDistance("e4", "e5"), 3); assert.equal(knightDistance("e4", "g6"), 4); assert.equal(knightDistance("b2", "a1"), 4); assert.equal(knightDistance("a1", "h8"), 6);
  for (let i = 0; i < KNIGHT_ROUND; i++) { const p = knightPuzzle(i); assert.equal(knightDistance(p.start, p.target), p.optimal); assert.ok(p.optimal >= 2 && p.optimal <= 6); }
  assert.equal(knightPuzzle(0).optimal, 2); assert.equal(knightPuzzle(9).optimal, 5);
  const s = memory();
  saveKnightRecord({ perfect: 8, hops: 40, extra: 3, ms: 50000, at: new Date().toISOString() }, s);
  saveKnightRecord({ perfect: 8, hops: 38, extra: 2, ms: 42000, at: new Date(Date.now() + 1).toISOString() }, s);
  saveKnightRecord({ perfect: 6, hops: 45, extra: 9, ms: 30000, at: new Date(Date.now() + 2).toISOString() }, s);
  assert.equal(loadKnightRecords(s).length, 3); assert.equal(bestKnightRecord(loadKnightRecords(s))?.ms, 42000);
});
