// Finished games against friends (online play), stored in this browser only,
// next to the bot games in "My games".

import { storageKey } from "./sitePaths";
import { readRecords, writeRecord, type StorageAccess } from "./localStorageStore";
import type { GameResult, Side } from "../game/rules";
import { TERMINATION_TEXT, type OnlineTermination } from "../online/game";

export const FRIEND_GAMES_KEY = storageKey("friend-games-v1");
const MAX_GAMES = 500;

export interface FriendGame {
  id: string;
  createdAt: string;
  opponent: string;
  playerColor: Side;
  result: GameResult;
  termination: OnlineTermination;
  timeControl: string | null;
  pgn: string;
  plyCount: number;
}

function isFriendGame(v: unknown): v is FriendGame {
  if (!v || typeof v !== "object") return false;
  const r = v as Partial<FriendGame>;
  return typeof r.id === "string" && /^[a-z0-9]{4,32}$/.test(r.id) && typeof r.createdAt === "string" && Number.isFinite(Date.parse(r.createdAt)) &&
    typeof r.opponent === "string" && r.opponent.length <= 40 && (r.playerColor === "w" || r.playerColor === "b") &&
    (r.result === "1-0" || r.result === "0-1" || r.result === "1/2-1/2") && typeof r.termination === "string" && r.termination in TERMINATION_TEXT &&
    (r.timeControl === null || (typeof r.timeControl === "string" && /^\d{1,5}\+\d{1,3}$/.test(r.timeControl))) &&
    typeof r.pgn === "string" && r.pgn.length > 0 && r.pgn.length <= 60000 && Number.isInteger(r.plyCount);
}

function browserStorage(): StorageAccess {
  return window.localStorage;
}

export function loadFriendGames(storage: StorageAccess = browserStorage()): FriendGame[] {
  return readRecords(storage, FRIEND_GAMES_KEY, isFriendGame);
}

/** Saves once per game (the same id is ignored), keeping the newest MAX_GAMES. */
export function saveFriendGame(game: FriendGame, storage: StorageAccess = browserStorage()): FriendGame {
  const saved = writeRecord(storage, FRIEND_GAMES_KEY, game, isFriendGame);
  const all = readRecords(storage, FRIEND_GAMES_KEY, isFriendGame);
  if (all.length > MAX_GAMES) storage.setItem(FRIEND_GAMES_KEY, JSON.stringify(all.slice(0, MAX_GAMES)));
  return saved;
}
