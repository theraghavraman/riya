import { getBot } from "./bots";
import { storageKey } from "./sitePaths";
import { readRecords, writeRecord, type StorageAccess } from "./localStorageStore";
import { validateFinishedGame, type FinishedGameInput } from "../game/validateSavedGame";
import { TERMINATIONS } from "../game/rules";

export const LOCAL_GAMES_KEY = storageKey("finished-games-v1");
export interface LocalGame extends FinishedGameInput {
  id: string;
  botId: string;
  createdAt: string;
  plyCount: number;
  finalFen: string;
}
export interface SaveGameInput extends FinishedGameInput { clientGameId: string; botId: string }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function isLocalGame(v: unknown): v is LocalGame {
  if (!v || typeof v !== "object") return false;
  const r = v as Partial<LocalGame>;
  return typeof r.id === "string" && UUID.test(r.id) && typeof r.botId === "string" && !!getBot(r.botId) &&
    (r.playerColor === "w" || r.playerColor === "b") &&
    (r.result === "1-0" || r.result === "0-1" || r.result === "1/2-1/2") &&
    TERMINATIONS.includes(r.termination!) && (r.timeControl === null || (typeof r.timeControl === "string" && /^\d{1,5}\+\d{1,3}$/.test(r.timeControl))) &&
    typeof r.pgn === "string" && r.pgn.length > 0 && r.pgn.length <= 60000 &&
    typeof r.createdAt === "string" && Number.isFinite(Date.parse(r.createdAt)) &&
    typeof r.plyCount === "number" && Number.isInteger(r.plyCount) && r.plyCount >= 0 && typeof r.finalFen === "string";
}
function browserStorage(): StorageAccess {
  try { return window.localStorage; }
  catch { throw new Error("Browser storage is unavailable. Download your game as PGN instead."); }
}
export function loadLocalGames(storage: StorageAccess = browserStorage()): LocalGame[] {
  return readRecords(storage, LOCAL_GAMES_KEY, isLocalGame);
}
export function saveLocalGame(input: SaveGameInput, storage: StorageAccess = browserStorage()): LocalGame {
  if (!UUID.test(input.clientGameId) || !getBot(input.botId) || !input.pgn || input.pgn.length > 60000) throw new Error("Invalid game data.");
  const chess = validateFinishedGame(input);
  const game: LocalGame = {
    id: input.clientGameId, botId: input.botId, playerColor: input.playerColor, result: input.result,
    termination: input.termination, timeControl: input.timeControl, pgn: `${chess.pgn({ maxWidth: 80 })}\n`,
    finalFen: chess.fen(), plyCount: chess.history().length, createdAt: new Date().toISOString(),
  };
  return writeRecord(storage, LOCAL_GAMES_KEY, game, isLocalGame);
}
