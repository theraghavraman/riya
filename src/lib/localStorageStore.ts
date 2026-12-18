/** Generic browser storage with explicit error reporting and idempotent saves. */
export interface StoreRecord { id: string; createdAt: string }
export interface StorageAccess { getItem(key: string): string | null; setItem(key: string, value: string): void }

export interface RecordScan<T> {
  /** Valid records, newest first. */
  records: T[];
  /** How many stored entries failed validation and were skipped. */
  invalid: number;
  /** The stored text as read, for a backup before anything is rewritten. */
  raw: string | null;
}

/** Where the original text is kept before a store with invalid entries is rewritten. */
export function backupKey(key: string): string {
  return `${key}:backup`;
}

const newestFirst = <T extends StoreRecord>(a: T, b: T) => b.createdAt.localeCompare(a.createdAt);

/**
 * Reads a store, skipping entries that fail validation. Throws only when the stored
 * text isn't a JSON array at all, since nothing in it can then be trusted.
 */
export function scanRecords<T extends StoreRecord>(storage: StorageAccess, key: string, isRecord: (value: unknown) => value is T): RecordScan<T> {
  const raw = storage.getItem(key);
  if (raw === null) return { records: [], invalid: 0, raw };
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { throw new Error("Saved game history cannot be read. Export your current PGN; existing data has not been overwritten."); }
  if (!Array.isArray(parsed)) throw new Error("Saved game history has an invalid format. Existing data has not been overwritten.");
  const records = parsed.filter(isRecord);
  return { records: records.slice().sort(newestFirst), invalid: parsed.length - records.length, raw };
}

/**
 * The valid records, newest first. A damaged entry is skipped rather than hiding the
 * whole history; only a store with nothing valid in it at all is reported as invalid.
 */
export function readRecords<T extends StoreRecord>(storage: StorageAccess, key: string, isRecord: (value: unknown) => value is T): T[] {
  const scan = scanRecords(storage, key, isRecord);
  if (scan.invalid > 0 && scan.records.length === 0) throw new Error("Saved game history has an invalid format. Existing data has not been overwritten.");
  return scan.records;
}

/** Keeps the original text before a rewrite drops invalid entries; never replaces an older, different backup. */
function backUp(storage: StorageAccess, key: string, raw: string) {
  const base = backupKey(key);
  const existing = storage.getItem(base);
  if (existing === raw) return;
  storage.setItem(existing === null ? base : `${base}-${Date.now()}`, raw);
}

export function writeRecord<T extends StoreRecord>(storage: StorageAccess, key: string, record: T, isRecord: (value: unknown) => value is T): T {
  if (!isRecord(record)) throw new Error("Invalid game record.");
  const { records, invalid, raw } = scanRecords(storage, key, isRecord);
  const existing = records.find(r => r.id === record.id);
  if (existing) return existing;
  try {
    // Invalid entries are dropped from the store, so the original is kept first.
    if (invalid > 0 && raw !== null) backUp(storage, key, raw);
    storage.setItem(key, JSON.stringify([record, ...records]));
  }
  catch { throw new Error("Browser storage is full or unavailable. Download the PGN to keep your game and retry saving if storage becomes available."); }
  return record;
}
