// Practice streak: which days you trained, played or solved puzzles (local time).
import { storageKey } from "./sitePaths";
import { isCount, isRecord, readJson, writeJson } from "./trainingStore";
import type { StorageAccess } from "./localStorageStore";

export const ACTIVITY_KEY = storageKey("activity-v1");
const MAX_DAYS = 400;

export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12);

export type ActivityLog = Record<string, number>;

function parseLog(v: unknown): ActivityLog | null {
  if (!isRecord(v)) return null;
  const out: ActivityLog = {};
  for (const [k, n] of Object.entries(v)) if (/^\d{4}-\d{2}-\d{2}$/.test(k) && isCount(n)) out[k] = n;
  return out;
}

export function loadActivity(storage?: StorageAccess | null): ActivityLog {
  return readJson(ACTIVITY_KEY, parseLog, {}, storage);
}

/** Counts one training session today. */
export function logActivity(now = new Date(), storage?: StorageAccess | null): void {
  const log = loadActivity(storage);
  const k = dayKey(now);
  log[k] = (log[k] ?? 0) + 1;
  const keep = Object.keys(log).sort().slice(-MAX_DAYS);
  writeJson(ACTIVITY_KEY, Object.fromEntries(keep.map(d => [d, log[d]])), storage);
}

export interface ActivitySummary {
  /** Consecutive active days ending today, or yesterday if today is still open. */
  streak: number;
  best: number;
  activeToday: boolean;
  days: { day: string; count: number }[];
}

/** Merges the training log with timestamps of games and puzzles. */
export function summarizeActivity(log: ActivityLog, timestamps: string[], now: Date, window = 14): ActivitySummary {
  const counts = new Map<string, number>(Object.entries(log));
  for (const t of timestamps) {
    const d = new Date(t);
    if (Number.isFinite(d.getTime())) { const k = dayKey(d); counts.set(k, (counts.get(k) ?? 0) + 1); }
  }
  const today = dayKey(now);
  const activeToday = (counts.get(today) ?? 0) > 0;
  let streak = 0;
  for (let i = activeToday ? 0 : 1; (counts.get(dayKey(addDays(now, -i))) ?? 0) > 0; i++) streak++;
  let best = 0, run = 0, prev: string | null = null;
  for (const k of [...counts.keys()].filter(k => (counts.get(k) ?? 0) > 0).sort()) {
    const [y, m, d] = k.split("-").map(Number);
    run = prev && dayKey(addDays(new Date(y, m - 1, d, 12), -1)) === prev ? run + 1 : 1;
    best = Math.max(best, run);
    prev = k;
  }
  const days = Array.from({ length: window }, (_, i) => { const k = dayKey(addDays(now, i - window + 1)); return { day: k, count: counts.get(k) ?? 0 }; });
  return { streak, best: Math.max(best, streak), activeToday, days };
}
