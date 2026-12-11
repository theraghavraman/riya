// Small JSON store for the Train section (coordinates, openings, endgames).
// Records live only in this browser, next to saved games and puzzle progress.
import type { StorageAccess } from "./localStorageStore";

/** Fired on window after any training record changes, so open pages can refresh. */
export const TRAINING_EVENT = "riya-training";

function browserStorage(): StorageAccess | null {
  try { return typeof window === "undefined" ? null : window.localStorage; } catch { return null; }
}

/** Reads a JSON value; anything missing, unreadable or invalid gives the fallback. */
export function readJson<T>(key: string, parse: (value: unknown) => T | null, fallback: T, storage: StorageAccess | null = browserStorage()): T {
  if (!storage) return fallback;
  try {
    const raw = storage.getItem(key);
    if (raw === null) return fallback;
    return parse(JSON.parse(raw)) ?? fallback;
  } catch {
    return fallback;
  }
}

/** Writes a JSON value. Returns false when storage is full or unavailable. */
export function writeJson(key: string, value: unknown, storage: StorageAccess | null = browserStorage()): boolean {
  if (!storage) return false;
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    return false;
  }
  try { window.dispatchEvent(new Event(TRAINING_EVENT)); } catch { /* not in a browser */ }
  return true;
}

export const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
export const isIsoDate = (v: unknown): v is string => typeof v === "string" && Number.isFinite(Date.parse(v));
export const isCount = (v: unknown, max = 1e6): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= max;
