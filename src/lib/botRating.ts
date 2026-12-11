// Your playing strength against Riya's bots: Glicko-2 over your saved bot games, in date order.
// Games where you used help (takebacks, hints, threats or the eval bar) don't count.
import { getBot } from "./bots";
import { DEFAULT_RATING, glicko2, isProvisional, type GlickoRating } from "./glicko2";
import { storageKey } from "./sitePaths";
import { readJson, writeJson } from "./trainingStore";
import type { StorageAccess } from "./localStorageStore";
import type { GameResult, Side } from "../game/rules";

export const ASSISTED_KEY = storageKey("assisted-games-v1");
export interface RatedGame { id: string; botId: string; playerColor: Side; result: GameResult; createdAt: string }
export interface BotRating { rating: number; rd: number; games: number; provisional: boolean; history: { at: string; rating: number }[] }

const parseIds = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(-2000) : null);
export const loadAssisted = (storage?: StorageAccess | null) => new Set(readJson(ASSISTED_KEY, parseIds, [], storage));
export function markAssisted(id: string, storage?: StorageAccess | null) {
  const ids = loadAssisted(storage);
  if (ids.has(id)) return;
  ids.add(id);
  writeJson(ASSISTED_KEY, [...ids], storage);
}

const score = (g: RatedGame) => (g.result === "1/2-1/2" ? 0.5 : (g.result === "1-0") === (g.playerColor === "w") ? 1 : 0);

export function computeBotRating(games: RatedGame[], assisted: Set<string> = new Set()): BotRating {
  let r: GlickoRating = { ...DEFAULT_RATING, rating: 1200 };
  const history: BotRating["history"] = [];
  let n = 0;
  for (const g of [...games].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    const bot = getBot(g.botId);
    if (!bot || assisted.has(g.id)) continue;
    r = glicko2(r, [{ opponent: { rating: bot.rating, rd: 60 }, score: score(g) }]);
    n++;
    history.push({ at: g.createdAt, rating: Math.round(r.rating) });
  }
  return { rating: Math.round(r.rating), rd: Math.round(r.rd), games: n, provisional: isProvisional(r.rd), history };
}

/** The bot whose rating is closest to yours, slightly stronger if possible: a good next opponent. */
export function suggestedBot(rating: number, bots: { id: string; rating: number }[]): string | null {
  const above = bots.filter(b => b.rating >= rating - 50).sort((a, b) => a.rating - b.rating)[0];
  return (above ?? [...bots].sort((a, b) => b.rating - a.rating)[0])?.id ?? null;
}
