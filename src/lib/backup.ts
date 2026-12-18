// Back up and restore everything Riya keeps in this browser (games, puzzle
// progress, training records, settings) as one JSON file.
import { storageKey } from "./sitePaths";

export const BACKUP_FORMAT = "riya-backup";
export const BACKUP_VERSION = 1;
export const BACKUP_PREFIX = storageKey("");
/** Data that must not travel between browsers: one-off hand-overs and live table secrets. */
const EXCLUDED = new Set([storageKey("analysis-import"), storageKey("online-tables-v1")]);
const excluded = (k: string) => EXCLUDED.has(k) || k.startsWith(storageKey("duel-"));

export interface Backup { format: typeof BACKUP_FORMAT; version: number; exportedAt: string; data: Record<string, string> }

interface KeyedStorage { length: number; key(i: number): string | null; getItem(k: string): string | null; setItem(k: string, v: string): void }

export function createBackup(storage: KeyedStorage, now = new Date()): Backup {
  const data: Record<string, string> = {};
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i);
    if (k && k.startsWith(BACKUP_PREFIX) && !excluded(k)) {
      const v = storage.getItem(k);
      if (v !== null) data[k] = v;
    }
  }
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: now.toISOString(), data };
}

/**
 * The current storage key for a key saved by Riya under any base path (the
 * website lives under /riya, the apps at /), or null if it isn't a Riya key.
 */
export function remapStorageKey(key: string): string | null {
  const m = /^chess-platform:(\/[^:]*):(.+)$/.exec(key);
  return m ? storageKey(m[2]) : null;
}

/** Parses a backup file. Riya keys saved under any base path are accepted and moved to this site's keys. */
export function parseBackup(text: string): Backup {
  if (text.length > 20_000_000) throw new Error("This file is too large to be a Riya backup.");
  let v: unknown;
  try { v = JSON.parse(text); } catch { throw new Error("This file is not valid JSON."); }
  const b = v as Partial<Backup>;
  if (!b || b.format !== BACKUP_FORMAT || typeof b.version !== "number" || b.version > BACKUP_VERSION || !b.data || typeof b.data !== "object")
    throw new Error("This is not a Riya backup file.");
  const data: Record<string, string> = {};
  const own = new Set<string>();
  for (const [k, val] of Object.entries(b.data)) {
    if (typeof val !== "string") throw new Error("The backup contains an invalid entry.");
    const key = remapStorageKey(k);
    if (!key || excluded(key)) continue;
    // If one file somehow holds the same record under two base paths, this site's own copy wins.
    const isOwn = k === key;
    if (key in data && own.has(key) && !isOwn) continue;
    data[key] = val;
    if (isOwn) own.add(key);
  }
  if (!Object.keys(data).length) throw new Error("The backup has no data for this site.");
  return { format: BACKUP_FORMAT, version: b.version, exportedAt: typeof b.exportedAt === "string" ? b.exportedAt : "", data };
}

type RestoreStorage = Pick<KeyedStorage, "setItem" | "getItem"> & { removeItem(k: string): void };

/**
 * Writes every entry, or none: if storage fills up part way, the records already
 * overwritten are put back as they were. Existing records with other keys are left alone.
 */
export function restoreBackup(storage: RestoreStorage, backup: Backup): number {
  const entries = Object.entries(backup.data);
  const before = new Map<string, string | null>();
  let n = 0;
  for (const [k, v] of entries) {
    try {
      if (!before.has(k)) before.set(k, storage.getItem(k));
      storage.setItem(k, v);
      n++;
    } catch {
      // Clear what was written first to free the space, then put the old values back
      // (they all fitted together before the restore began).
      for (const key of before.keys()) { try { storage.removeItem(key); } catch { /* keep going */ } }
      for (const [key, old] of before) { if (old !== null) try { storage.setItem(key, old); } catch { /* best effort */ } }
      throw new Error(`Storage is full, so nothing was restored (${n} of ${entries.length} items fitted). Free some space and try again.`);
    }
  }
  return n;
}
