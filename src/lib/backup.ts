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

/** Parses a backup file. Only Riya keys for this site are accepted. */
export function parseBackup(text: string): Backup {
  if (text.length > 20_000_000) throw new Error("This file is too large to be a Riya backup.");
  let v: unknown;
  try { v = JSON.parse(text); } catch { throw new Error("This file is not valid JSON."); }
  const b = v as Partial<Backup>;
  if (!b || b.format !== BACKUP_FORMAT || typeof b.version !== "number" || b.version > BACKUP_VERSION || !b.data || typeof b.data !== "object")
    throw new Error("This is not a Riya backup file.");
  const data: Record<string, string> = {};
  for (const [k, val] of Object.entries(b.data)) {
    if (typeof val !== "string") throw new Error("The backup contains an invalid entry.");
    if (k.startsWith(BACKUP_PREFIX) && !excluded(k)) data[k] = val;
  }
  if (!Object.keys(data).length) throw new Error("The backup has no data for this site.");
  return { format: BACKUP_FORMAT, version: b.version, exportedAt: typeof b.exportedAt === "string" ? b.exportedAt : "", data };
}

/** Writes every entry. Existing records with other keys are left alone. */
export function restoreBackup(storage: Pick<KeyedStorage, "setItem">, backup: Backup): number {
  let n = 0;
  for (const [k, v] of Object.entries(backup.data)) {
    try { storage.setItem(k, v); n++; } catch { throw new Error(`Storage is full: ${n} of ${Object.keys(backup.data).length} items restored.`); }
  }
  return n;
}
