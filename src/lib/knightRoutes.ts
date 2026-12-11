// Knight routes: steer a knight to a target square in as few hops as possible.
import { storageKey } from "./sitePaths";
import { isCount, isIsoDate, readJson, writeJson } from "./trainingStore";
import type { StorageAccess } from "./localStorageStore";
import { logActivity } from "./activity";
import { SQUARES } from "./coordinates";

export const KNIGHT_ROUND = 10;
export const KNIGHT_RECORDS_KEY = storageKey("knight-routes-v1");
const JUMPS = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];

export function knightMoves(sq: string): string[] {
  const f = sq.charCodeAt(0) - 97, r = Number(sq[1]) - 1;
  return JUMPS.map(([df, dr]) => [f + df, r + dr]).filter(([x, y]) => x >= 0 && x < 8 && y >= 0 && y < 8).map(([x, y]) => `${String.fromCharCode(97 + x)}${y + 1}`);
}

/** Fewest knight hops between two squares (breadth-first search). */
export function knightDistance(from: string, to: string): number {
  if (from === to) return 0;
  const seen = new Map([[from, 0]]);
  const queue = [from];
  while (queue.length) {
    const sq = queue.shift()!;
    for (const n of knightMoves(sq)) {
      if (seen.has(n)) continue;
      const d = seen.get(sq)! + 1;
      if (n === to) return d;
      seen.set(n, d); queue.push(n);
    }
  }
  return Infinity;
}

export interface KnightPuzzle { start: string; target: string; optimal: number }

/** A start and target 2–5 hops apart; later puzzles in a round tend to be longer. */
export function knightPuzzle(index: number, random: () => number = Math.random): KnightPuzzle {
  const want = Math.min(5, 2 + Math.floor(index / 3));
  for (let tries = 0; ; tries++) {
    const start = SQUARES[Math.floor(random() * 64) % 64], target = SQUARES[Math.floor(random() * 64) % 64];
    const optimal = knightDistance(start, target);
    if (optimal >= 2 && (optimal === want || (tries > 200 && optimal <= 6))) return { start, target, optimal };
  }
}

export interface KnightRecord { perfect: number; hops: number; extra: number; ms: number; at: string }

function parse(v: unknown): KnightRecord[] | null {
  if (!Array.isArray(v)) return null;
  return v.filter((r): r is KnightRecord => !!r && typeof r === "object" && isCount((r as KnightRecord).perfect, KNIGHT_ROUND) &&
    isCount((r as KnightRecord).hops, 1000) && isCount((r as KnightRecord).extra, 1000) && isCount((r as KnightRecord).ms, 36e5) && isIsoDate((r as KnightRecord).at));
}
export const loadKnightRecords = (storage?: StorageAccess | null) => readJson(KNIGHT_RECORDS_KEY, parse, [], storage);
export function saveKnightRecord(r: KnightRecord, storage?: StorageAccess | null): KnightRecord[] {
  const rows = [r, ...loadKnightRecords(storage)].slice(0, 50);
  writeJson(KNIGHT_RECORDS_KEY, rows, storage);
  logActivity(new Date(r.at), storage);
  return rows;
}
/** Best = most perfect routes, then fastest. */
export const bestKnightRecord = (rows: KnightRecord[]) => [...rows].sort((a, b) => b.perfect - a.perfect || a.ms - b.ms)[0] ?? null;
