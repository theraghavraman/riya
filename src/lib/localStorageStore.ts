/** Generic browser storage with explicit error reporting and idempotent saves. */
export interface StoreRecord { id: string; createdAt: string }
export interface StorageAccess { getItem(key: string): string | null; setItem(key: string, value: string): void }

export function readRecords<T extends StoreRecord>(storage: StorageAccess, key: string, isRecord: (value: unknown) => value is T): T[] {
  const raw = storage.getItem(key);
  if (raw === null) return [];
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { throw new Error("Saved game history cannot be read. Export your current PGN; existing data has not been overwritten."); }
  if (!Array.isArray(parsed) || !parsed.every(isRecord)) throw new Error("Saved game history has an invalid format. Existing data has not been overwritten.");
  return parsed.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function writeRecord<T extends StoreRecord>(storage: StorageAccess, key: string, record: T, isRecord: (value: unknown) => value is T): T {
  if (!isRecord(record)) throw new Error("Invalid game record.");
  const records = readRecords(storage, key, isRecord);
  const existing = records.find(r => r.id === record.id);
  if (existing) return existing;
  try { storage.setItem(key, JSON.stringify([record, ...records])); }
  catch { throw new Error("Browser storage is full or unavailable. Download the PGN to keep your game and retry saving if storage becomes available."); }
  return record;
}
