// Invite links and the tables this browser has played at, kept in local storage.

import { storageKey } from "@/lib/sitePaths";
import { randomId } from "./game";
import type { TableRecord, TableStore } from "./OnlineGameController";

export const TABLES_KEY = storageKey("online-tables-v1");
const MAX_TABLES = 20;

export interface Invite { roomId: string; key: string }

/** "#<room>.<secret>": the secret never reaches any server (browsers don't send the part after #). */
export function parseInvite(hash: string): Invite | null {
  const m = /^#?([a-z2-9]{8,32})\.([a-z2-9]{16,64})$/.exec(hash.trim());
  return m ? { roomId: m[1], key: m[2] } : null;
}

export function newInvite(): Invite {
  return { roomId: randomId(7), key: randomId(15) };
}

export function inviteHash(invite: Invite): string {
  return `#${invite.roomId}.${invite.key}`;
}

function readAll(): Record<string, TableRecord> {
  try {
    const raw = JSON.parse(localStorage.getItem(TABLES_KEY) ?? "{}");
    return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  } catch { return {}; }
}

export function loadTable(roomId: string): TableRecord | null {
  const r = readAll()[roomId];
  return r && typeof r === "object" && r.roomId === roomId && typeof r.key === "string" && (r.role === "host" || r.role === "guest") ? r : null;
}

export function listTables(): TableRecord[] {
  return Object.values(readAll()).filter((r) => r && typeof r.roomId === "string").sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
}

export function deleteTable(roomId: string) {
  const all = readAll();
  delete all[roomId];
  try { localStorage.setItem(TABLES_KEY, JSON.stringify(all)); } catch { /* ignore */ }
}

export const browserTableStore: TableStore = {
  save(record) {
    const all = readAll();
    all[record.roomId] = record;
    // Keep the most recent tables; games in progress are dropped last.
    const rows = Object.values(all).sort((a, b) => Number(!b.game?.result) - Number(!a.game?.result) || (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
    const kept = Object.fromEntries(rows.slice(0, MAX_TABLES).map((r) => [r.roomId, r]));
    localStorage.setItem(TABLES_KEY, JSON.stringify(kept));
  },
};

export const NAME_KEY = storageKey("online-name-v1");
export function savedName(): string { try { return localStorage.getItem(NAME_KEY) ?? ""; } catch { return ""; } }
export function rememberName(name: string) { try { localStorage.setItem(NAME_KEY, name); } catch { /* ignore */ } }
