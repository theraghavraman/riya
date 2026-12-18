// Backup fixes: a backup made on the website (base path /riya) restores in the
// apps (no base path) and the other way round, and a restore that runs out of
// storage leaves every record as it was.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createBackup, parseBackup, remapStorageKey, restoreBackup, BACKUP_FORMAT } from "../src/lib/backup";
import { storageKey } from "../src/lib/sitePaths";

const file = (data: Record<string, unknown>) => JSON.stringify({ format: BACKUP_FORMAT, version: 1, exportedAt: "2026-01-01T00:00:00.000Z", data });

class MemoryStorage {
  map = new Map<string, string>();
  constructor(private quota = Infinity) {}
  get length() { return this.map.size; }
  key(i: number) { return [...this.map.keys()][i] ?? null; }
  getItem(k: string) { return this.map.get(k) ?? null; }
  removeItem(k: string) { this.map.delete(k); }
  setItem(k: string, v: string) {
    const used = [...this.map].reduce((n, [key, val]) => n + (key === k ? 0 : key.length + val.length), 0);
    if (used + k.length + v.length > this.quota) throw new Error("QuotaExceededError");
    this.map.set(k, v);
  }
}

test("5: keys saved under any base path are moved to this site's keys", () => {
  assert.equal(remapStorageKey("chess-platform:/riya:games-v1"), storageKey("games-v1"));
  assert.equal(remapStorageKey("chess-platform:/:games-v1"), storageKey("games-v1"));
  assert.equal(remapStorageKey("chess-platform:/a/b:x:y"), storageKey("x:y"));
  assert.equal(remapStorageKey("other-app:/:games-v1"), null);
  const b = parseBackup(file({
    "chess-platform:/riya:games-v1": "[1]",
    "chess-platform:/riya:theme": "dark",
    "chess-platform:/riya:online-tables-v1": "secret",
    "chess-platform:/riya:duel-room": "x",
    "someone-else": "y",
  }));
  assert.deepEqual(b.data, { [storageKey("games-v1")]: "[1]", [storageKey("theme")]: "dark" }, "remapped; live secrets still left out");
  // If a record appears under this site's own key too, that copy wins whatever the order.
  // The other copy uses a base path that is never this site's own, so the test holds under /riya too.
  const own = storageKey("theme");
  assert.equal(parseBackup(file({ [own]: "light", "chess-platform:/elsewhere:theme": "dark" })).data[own], "light");
  assert.equal(parseBackup(file({ "chess-platform:/elsewhere:theme": "dark", [own]: "light" })).data[own], "light");
  assert.throws(() => parseBackup(file({ "someone-else": "y" })), /no data/);
});

test("5: a round trip through another base path restores the same records", () => {
  const src = new MemoryStorage();
  src.setItem(storageKey("games-v1"), "[1,2]");
  src.setItem(storageKey("puzzles"), "{}");
  const exported = createBackup(src);
  const website = Object.fromEntries(Object.entries(exported.data).map(([k, v]) => [k.replace(/^chess-platform:[^:]*:/, "chess-platform:/riya:"), v]));
  const dest = new MemoryStorage();
  assert.equal(restoreBackup(dest, parseBackup(file(website))), 2);
  assert.equal(dest.getItem(storageKey("games-v1")), "[1,2]");
});

test("6: if storage fills up part way, nothing is left half-restored", () => {
  const dest = new MemoryStorage(storageKey("a").length * 3 + 40);
  dest.setItem(storageKey("a"), "old-a");
  dest.setItem(storageKey("b"), "old-b");
  const backup = parseBackup(file({ [storageKey("a")]: "new-a", [storageKey("b")]: "new-b", [storageKey("c")]: "x".repeat(200) }));
  assert.throws(() => restoreBackup(dest, backup), /nothing was restored/);
  assert.equal(dest.getItem(storageKey("a")), "old-a");
  assert.equal(dest.getItem(storageKey("b")), "old-b");
  assert.equal(dest.getItem(storageKey("c")), null);
  assert.equal(dest.length, 2);
});
