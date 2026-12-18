import { test } from "node:test";
import assert from "node:assert/strict";
import { freshProgress, markRatedShown, parseProgress, ratedExclusions, readProgress, recordAttempt, saveProgress, settlePendingRated, PROGRESS_KEY } from "../src/lib/puzzleProgress";
import { bestBox, isDue, recordRun, type LineProgress } from "../src/lib/openings";
import { computeAchievements, type ProfileInput } from "../src/lib/achievements";
import { dayKey } from "../src/lib/activity";
import { localDay } from "../src/lib/puzzleCatalog";

const puzzle = { id: "abcde", rating: 1500, rd: 80 };

function withStorage<T>(initial: Record<string, string>, fn: () => T): T {
  const values = new Map(Object.entries(initial));
  Object.defineProperty(globalThis, "localStorage", { value: { getItem: (k: string) => values.get(k) ?? null, setItem: (k: string, v: string) => values.set(k, v) }, configurable: true });
  try { return fn(); } finally { delete (globalThis as { localStorage?: unknown }).localStorage; }
}

// ---- 1: malformed stored entries are dropped, not passed on -----------------------------------
test("readProgress filters null and incomplete attempts and runs", () => {
  const good = recordAttempt(freshProgress(), puzzle, "theme", true, { at: "2026-12-01T10:00:00.000Z" });
  const run = { mode: "three", score: 5, mistakes: 1, elapsedMs: 180000, at: "2026-12-01T10:00:00.000Z" };
  const stored = { ...good, attempts: [null, { id: "x" }, 7, ...good.attempts, { ...good.attempts[0], at: 5 }], runs: [null, { mode: "three" }, run, { ...run, mode: "bogus" }], ratedIds: ["a", null, 3], dailyDays: [null, "2026-12-01"] };
  const p = withStorage({ [PROGRESS_KEY]: JSON.stringify(stored) }, readProgress);
  assert.deepEqual(p.attempts, good.attempts);
  assert.deepEqual(p.runs, [run]);
  assert.deepEqual(p.ratedIds, ["a"]);
  assert.deepEqual(p.dailyDays, ["2026-12-01"]);
  assert.equal(p.totals.attempts, 1);
  // Pages read these fields without guarding; none may throw.
  assert.doesNotThrow(() => p.attempts.map(a => a.at.slice(0, 10)));
  assert.doesNotThrow(() => p.runs.reduce((m, r) => Math.max(m, r.score), 0));
});

test("readProgress still rejects a broken rating and accepts old saves without the new fields", () => {
  assert.equal(parseProgress({ ...freshProgress(), rating: { rating: 1500, rd: 0, volatility: 0.06 } }), null);
  const old: Record<string, unknown> = { ...freshProgress() };
  delete old.peakRating; delete old.pendingRated;
  const p = parseProgress(old)!;
  assert.equal(p.peakRating, 1500);
  assert.equal(p.pendingRated, null);
  const withHistory = recordAttempt(recordAttempt(freshProgress(), puzzle, "rated", true), { ...puzzle, id: "fghij" }, "rated", false);
  const legacy: Record<string, unknown> = { ...withHistory };
  delete legacy.peakRating;
  assert.equal(parseProgress(legacy)!.peakRating, withHistory.attempts[0].ratingAfter, "peak is rebuilt from rated history");
});

// ---- 4: badges keep a peak rating and a best box ------------------------------------------------
test("peak rating only goes up, and Sharp eye keeps its badge after a setback", () => {
  let p = recordAttempt(freshProgress(), puzzle, "rated", true);
  const high = p.rating.rating;
  assert.equal(p.peakRating, high);
  p = recordAttempt(p, { ...puzzle, id: "fghij" }, "rated", false);
  assert.ok(p.rating.rating < high);
  assert.equal(p.peakRating, high);
  const base: ProfileInput = { games: [], friendGames: 0, puzzles: { rating: 1750, peakRating: 1810, solved: 0, attempts: 3, dailyDays: 0, bestSprint: 0 }, coordinates: [], openings: {}, endgames: {} };
  const earned = (input: ProfileInput, id: string) => computeAchievements(input).find(a => a.id === id)!.earned;
  assert.equal(earned(base, "puzzle-1800"), true);
  assert.equal(earned({ ...base, puzzles: { ...base.puzzles!, peakRating: undefined } }, "puzzle-1800"), false);
  const slipped: LineProgress = { box: 1, best: 3, reps: 5, perfect: 3, lastAt: "2026-12-01T10:00:00.000Z", dueAt: "2026-12-02T00:00:00.000Z" };
  assert.equal(earned({ ...base, openings: { italian: slipped } }, "opening-1"), true);
  assert.equal(earned({ ...base, openings: { italian: { ...slipped, best: undefined } } }, "opening-1"), false);
  assert.match(computeAchievements(base).find(a => a.id === "puzzle-10")!.detail, /first try/);
});

// ---- 2: spaced repetition ------------------------------------------------------------------------
test("a clean review before the line is due keeps its box and due date", () => {
  const t0 = new Date(2026, 11, 1, 9, 30);
  let p = recordRun(undefined, { mistakes: 0, hints: 0 }, t0);
  assert.equal(p.box, 1);
  assert.equal(p.dueAt, new Date(2026, 11, 2).toISOString(), "due at local start of the next day");
  for (let i = 1; i <= 5; i++) p = recordRun(p, { mistakes: 0, hints: 0 }, new Date(2026, 11, 1, 9, 30 + i));
  assert.equal(p.box, 1, "repeating a line in one sitting doesn't master it");
  assert.equal(p.dueAt, new Date(2026, 11, 2).toISOString());
  assert.equal(p.reps, 6);
  assert.equal(p.perfect, 6);
  // Late at night, "due tomorrow" means tomorrow morning, not 24 hours later.
  p = recordRun(p, { mistakes: 0, hints: 0 }, new Date(2026, 11, 2, 23, 50));
  assert.equal(p.box, 2);
  assert.equal(p.dueAt, new Date(2026, 11, 5).toISOString());
  assert.ok(isDue(p, new Date(2026, 11, 5, 0, 1)));
  assert.ok(!isDue(p, new Date(2026, 11, 4, 23, 59)));
});

test("a messy early review still moves the line down, and the best box is kept", () => {
  let p = recordRun(undefined, { mistakes: 0, hints: 0 }, new Date(2026, 11, 1, 12));
  p = recordRun(p, { mistakes: 0, hints: 0 }, new Date(2026, 11, 2, 12));
  p = recordRun(p, { mistakes: 0, hints: 0 }, new Date(2026, 11, 5, 12));
  assert.equal(p.box, 3);
  p = recordRun(p, { mistakes: 3, hints: 0 }, new Date(2026, 11, 6, 12));
  assert.equal(p.box, 0);
  assert.equal(p.best, 3);
  assert.equal(bestBox(p), 3);
  assert.ok(isDue(p, new Date(2026, 11, 6, 12)), "box 0 is due again today");
});

// ---- 6: rated puzzles can't be skipped or replayed --------------------------------------------
test("a rated puzzle left before the first try counts as a miss on the next load", () => {
  let p = markRatedShown(freshProgress(), puzzle);
  assert.deepEqual(p.pendingRated, puzzle);
  const saved = withStorage({}, () => { saveProgress(p); return readProgress(); });
  assert.deepEqual(saved.pendingRated, puzzle, "pending survives a reload");
  p = settlePendingRated(saved, "2026-12-01T10:00:00.000Z");
  assert.equal(p.pendingRated, null);
  assert.deepEqual(p.ratedIds, ["abcde"]);
  assert.equal(p.attempts.at(-1)?.solved, false);
  assert.ok(p.rating.rating < 1500);
  assert.equal(settlePendingRated(p), p, "nothing pending: unchanged");
});

test("a decided first try clears the pending puzzle", () => {
  let p = markRatedShown(freshProgress(), puzzle);
  p = recordAttempt(p, puzzle, "rated", true);
  assert.equal(p.pendingRated, null);
  assert.equal(settlePendingRated(p), p);
  // A theme attempt on another puzzle leaves a pending rated one alone.
  const q = recordAttempt(markRatedShown(freshProgress(), puzzle), { ...puzzle, id: "zzzzz" }, "theme", true);
  assert.deepEqual(q.pendingRated, puzzle);
  // Pending on a puzzle that was already rated just clears.
  const r = settlePendingRated(markRatedShown(p, puzzle));
  assert.equal(r.pendingRated, null);
  assert.equal(r.totals.rated, 1);
});

test("puzzles attempted in any mode are excluded from rated play", () => {
  let p = recordAttempt(freshProgress(), { ...puzzle, id: "theme1" }, "theme", false);
  p = recordAttempt(p, { ...puzzle, id: "daily1" }, "daily", true, { day: "2026-12-01" });
  p = recordAttempt(p, { ...puzzle, id: "sprint1" }, "sprint", true);
  p = recordAttempt(p, { ...puzzle, id: "rated1" }, "rated", true);
  assert.deepEqual([...ratedExclusions(p)].sort(), ["daily1", "rated1", "sprint1", "theme1"]);
});

// ---- 3: the daily puzzle follows the local day ----------------------------------------------
test("daily puzzle day is the local calendar day used by the streak", () => {
  const late = new Date(2026, 11, 6, 23, 30);
  assert.equal(localDay(late), "2026-12-06");
  assert.equal(localDay(late), dayKey(late));
});
