// Coordinate trainer: name or find as many squares as you can in 30 seconds.
import { storageKey } from "./sitePaths";
import { isCount, isIsoDate, readJson, writeJson } from "./trainingStore";
import type { StorageAccess } from "./localStorageStore";
import { logActivity } from "./activity";

export type CoordMode = "find" | "name";
export type CoordSide = "w" | "b";
export const COORD_ROUND_MS = 30_000;
export const FILES = "abcdefgh";
export const SQUARES: string[] = [...FILES].flatMap(f => [1, 2, 3, 4, 5, 6, 7, 8].map(r => `${f}${r}`));
export const COORD_RECORDS_KEY = storageKey("coordinate-records-v1");

export const isSquare = (s: string) => /^[a-h][1-8]$/.test(s);
/** a1 is a dark square. */
export const isDarkSquare = (s: string) => (s.charCodeAt(0) - 97 + Number(s[1])) % 2 === 1;

/** A random square, never the same as `avoid` (so the prompt always visibly changes). */
export function randomSquare(random: () => number = Math.random, avoid?: string): string {
  for (;;) {
    const sq = SQUARES[Math.floor(random() * SQUARES.length) % SQUARES.length];
    if (sq !== avoid) return sq;
  }
}

/**
 * Answer choices for "name the square": the target plus near neighbours on the
 * same file, rank or diagonal, which are the squares people actually confuse.
 */
export function nameChoices(target: string, random: () => number = Math.random, count = 4): string[] {
  const f = target.charCodeAt(0) - 97, r = Number(target[1]);
  const near = SQUARES.filter(s => {
    if (s === target) return false;
    const df = Math.abs(s.charCodeAt(0) - 97 - f), dr = Math.abs(Number(s[1]) - r);
    return (df === 0 && dr <= 3) || (dr === 0 && df <= 3) || (df === dr && df <= 2);
  });
  const picks = new Set<string>();
  // The square seen from the other side of the board (e4 ↔ d5) is the classic slip.
  const mirrored = `${FILES[7 - f]}${9 - r}`;
  if (mirrored !== target && random() < 0.5) picks.add(mirrored);
  const pool = [...near];
  while (picks.size < count - 1 && pool.length) picks.add(pool.splice(Math.floor(random() * pool.length) % pool.length, 1)[0]);
  while (picks.size < count - 1) { const s = randomSquare(random, target); picks.add(s); }
  const choices = [...picks, target];
  // Shuffle so the answer is not always last.
  for (let i = choices.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1)) % (i + 1);
    [choices[i], choices[j]] = [choices[j], choices[i]];
  }
  return choices;
}

export interface CoordRound {
  mode: CoordMode;
  side: CoordSide;
  startedAt: number;
  target: string;
  choices: string[];
  score: number;
  misses: number;
  streak: number;
  bestStreak: number;
  finished: boolean;
}

export function newRound(mode: CoordMode, side: CoordSide, now: number, random: () => number = Math.random): CoordRound {
  const target = randomSquare(random);
  return { mode, side, startedAt: now, target, choices: mode === "name" ? nameChoices(target, random) : [], score: 0, misses: 0, streak: 0, bestStreak: 0, finished: false };
}

export function remainingMs(round: CoordRound, now: number): number {
  return Math.max(0, COORD_ROUND_MS - (now - round.startedAt));
}

export function tickRound(round: CoordRound, now: number): CoordRound {
  return !round.finished && remainingMs(round, now) === 0 ? { ...round, finished: true } : round;
}

/** Applies an answer. A wrong answer keeps the same target so the player can correct it. */
export function answer(round: CoordRound, square: string, now: number, random: () => number = Math.random): { round: CoordRound; correct: boolean } {
  const live = tickRound(round, now);
  if (live.finished) return { round: live, correct: false };
  if (square !== live.target) return { round: { ...live, misses: live.misses + 1, streak: 0 }, correct: false };
  const target = randomSquare(random, live.target);
  const streak = live.streak + 1;
  return {
    correct: true,
    round: { ...live, target, choices: live.mode === "name" ? nameChoices(target, random) : [], score: live.score + 1, streak, bestStreak: Math.max(live.bestStreak, streak) },
  };
}

export interface CoordRecord { mode: CoordMode; side: CoordSide; score: number; misses: number; at: string }

function parseRecords(v: unknown): CoordRecord[] | null {
  if (!Array.isArray(v)) return null;
  return v.filter((r): r is CoordRecord => !!r && typeof r === "object" &&
    ((r as CoordRecord).mode === "find" || (r as CoordRecord).mode === "name") &&
    ((r as CoordRecord).side === "w" || (r as CoordRecord).side === "b") &&
    isCount((r as CoordRecord).score, 1000) && isCount((r as CoordRecord).misses, 1000) && isIsoDate((r as CoordRecord).at));
}

export function loadCoordRecords(storage?: StorageAccess | null): CoordRecord[] {
  return readJson(COORD_RECORDS_KEY, parseRecords, [], storage);
}

/** Keeps the 100 most recent rounds. */
export function saveCoordRecord(record: CoordRecord, storage?: StorageAccess | null): CoordRecord[] {
  const rows = [record, ...loadCoordRecords(storage)].slice(0, 100);
  writeJson(COORD_RECORDS_KEY, rows, storage);
  logActivity(new Date(record.at), storage);
  return rows;
}

export function bestScore(records: CoordRecord[], mode?: CoordMode, side?: CoordSide): number {
  return records.filter(r => (!mode || r.mode === mode) && (!side || r.side === side)).reduce((m, r) => Math.max(m, r.score), 0);
}
