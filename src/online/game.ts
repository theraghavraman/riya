// Game record for peer-to-peer games between two friends.
//
// There is no server, so each player's browser keeps a full copy of the game
// and checks every move itself. When the two copies differ (a message was lost,
// one player reloaded or was offline), `mergeGames` combines them the same way on
// both sides, so the copies always converge.

import { Chess, type Move } from "chess.js";
import { buildPgn } from "@/lib/pgn";
import { toPgnTimeControl, type TimeControl } from "@/lib/timeControls";
import { fromUci, other, positionOutcome, timeoutOutcome, toUci, type GameResult, type Side } from "@/game/rules";

export const PROTOCOL_VERSION = 1;
export const MAX_PLIES = 600;
export const MAX_NAME_LENGTH = 24;

export type OnlineTermination =
  | "checkmate" | "stalemate" | "threefold" | "fifty-move" | "insufficient"
  | "resign" | "agreement" | "timeout" | "timeout-insufficient" | "abandoned" | "aborted";

export interface OnlineResult {
  /** "*" only for an aborted game, which has no winner or loser. */
  result: GameResult | "*";
  winner: Side | null;
  termination: OnlineTermination;
  /** Number of moves played when the game ended; later moves are discarded. */
  plies: number;
}

export interface OnlineGame {
  id: string;
  /** 1 for the first game at this table, 2 for the first rematch, and so on. */
  number: number;
  white: string;
  black: string;
  /** Display names chosen by the players, keyed by user id. */
  names: Record<string, string>;
  tc: TimeControl | null;
  /** Moves in UCI form. */
  moves: string[];
  /** Mover's remaining time in ms right after each move (same length as moves; empty values without a clock). */
  clocks: number[];
  result: OnlineResult | null;
  createdAt: number;
}

export const TERMINATION_TEXT: Record<OnlineTermination, string> = {
  checkmate: "by checkmate",
  stalemate: "by stalemate",
  threefold: "by threefold repetition",
  "fifty-move": "by the 50-move rule",
  insufficient: "by insufficient material",
  resign: "by resignation",
  agreement: "by agreement",
  timeout: "on time",
  "timeout-insufficient": "on time, but the opponent can't checkmate",
  abandoned: "because the opponent left",
  aborted: "",
};

const TERMINATIONS = Object.keys(TERMINATION_TEXT) as OnlineTermination[];

export function randomId(bytes = 9): string {
  const alphabet = "abcdefghijkmnpqrstuvwxyz23456789";
  const data = new Uint8Array(bytes * 2);
  crypto.getRandomValues(data);
  let out = "";
  for (const b of data) out += alphabet[b % alphabet.length];
  return out.slice(0, Math.ceil((bytes * 8) / 5));
}

export function createGame(opts: { white: string; black: string; tc: TimeControl | null; number?: number; names?: Record<string, string> }): OnlineGame {
  return {
    id: randomId(8),
    number: opts.number ?? 1,
    white: opts.white,
    black: opts.black,
    names: { ...(opts.names ?? {}) },
    tc: opts.tc ? { initialSec: opts.tc.initialSec, incrementSec: opts.tc.incrementSec } : null,
    moves: [],
    clocks: [],
    result: null,
    createdAt: Date.now(),
  };
}

export function colorOf(game: OnlineGame, userId: string): Side | null {
  return game.white === userId ? "w" : game.black === userId ? "b" : null;
}

export function sanitizeName(value: unknown): string {
  if (typeof value !== "string") return "";
  // Collapse whitespace and drop control characters; React escapes the rest.
  return value.replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim().slice(0, MAX_NAME_LENGTH);
}

/** Replays the moves; returns the position and how many of them are legal (the rest are ignored). */
export function replay(moves: readonly string[]): { chess: Chess; legal: number } {
  const chess = new Chess();
  let legal = 0;
  for (const uci of moves) {
    if (positionOutcome(chess)) break;
    try { chess.move(fromUci(uci)); } catch { break; }
    legal++;
  }
  return { chess, legal };
}

const isTc = (v: unknown): v is TimeControl | null =>
  v === null || (!!v && typeof v === "object" && Number.isInteger((v as TimeControl).initialSec) && (v as TimeControl).initialSec > 0 &&
    (v as TimeControl).initialSec <= 10_800 && Number.isInteger((v as TimeControl).incrementSec) && (v as TimeControl).incrementSec >= 0 && (v as TimeControl).incrementSec <= 180);

/**
 * Checks a game ending received from the other browser (or read back from storage).
 * Returns a clean copy, or null if it is malformed or ends after move `maxPlies`.
 */
export function parseResult(value: unknown, maxPlies: number): OnlineResult | null {
  if (!value || typeof value !== "object") return null;
  const r = value as Partial<OnlineResult>;
  const valid = ["1-0", "0-1", "1/2-1/2", "*"].includes(r.result as string) && TERMINATIONS.includes(r.termination as OnlineTermination) &&
    (r.winner === null || r.winner === "w" || r.winner === "b") && Number.isInteger(r.plies) && (r.plies as number) >= 0 && (r.plies as number) <= maxPlies;
  return valid ? { result: r.result as OnlineResult["result"], winner: r.winner as Side | null, termination: r.termination as OnlineTermination, plies: r.plies as number } : null;
}

/** Checks a game record received from the other browser (or read back from storage). Returns a cleaned copy or null. */
export function parseGame(value: unknown): OnlineGame | null {
  if (!value || typeof value !== "object") return null;
  const g = value as Partial<OnlineGame>;
  if (typeof g.id !== "string" || !/^[a-z0-9]{4,32}$/.test(g.id)) return null;
  if (!Number.isInteger(g.number) || (g.number as number) < 1 || (g.number as number) > 10_000) return null;
  if (typeof g.white !== "string" || typeof g.black !== "string" || !g.white || !g.black || g.white === g.black) return null;
  if (g.white.length > 200 || g.black.length > 200) return null;
  if (!isTc(g.tc)) return null;
  if (!Array.isArray(g.moves) || g.moves.length > MAX_PLIES || !g.moves.every((m) => typeof m === "string" && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m))) return null;
  if (!Array.isArray(g.clocks) || !g.clocks.every((c) => c === null || (typeof c === "number" && Number.isFinite(c)))) return null;
  const names: Record<string, string> = {};
  if (g.names && typeof g.names === "object") {
    for (const id of [g.white, g.black]) {
      const n = sanitizeName((g.names as Record<string, unknown>)[id]);
      if (n) names[id] = n;
    }
  }
  const { legal } = replay(g.moves);
  const moves = g.moves.slice(0, legal);
  const result = parseResult(g.result, moves.length);
  const cut = result ? result.plies : moves.length;
  // One clock entry per move; a missing entry keeps that side's previous time.
  // No entry can be more than that side could have: the starting time before the
  // clock runs, then at most its previous time plus the increment.
  const initial = (g.tc?.initialSec ?? 0) * 1000;
  const inc = (g.tc?.incrementSec ?? 0) * 1000;
  const clocks: number[] = [];
  for (let i = 0; i < cut; i++) {
    const c = g.clocks[i];
    const most = i >= 2 ? clocks[i - 2] + inc : initial;
    clocks.push(typeof c === "number" ? Math.min(most, Math.max(0, Math.round(c))) : i >= 2 ? clocks[i - 2] : initial);
  }
  return {
    id: g.id, number: g.number as number, white: g.white, black: g.black, names, tc: g.tc ? { ...g.tc } : null,
    moves: moves.slice(0, cut),
    clocks,
    result, createdAt: typeof g.createdAt === "number" && Number.isFinite(g.createdAt) ? g.createdAt : 0,
  };
}

/** The result the position itself decides (mate, stalemate, repetition…), if any. */
export function automaticResult(game: OnlineGame): OnlineResult | null {
  const { chess } = replay(game.moves);
  const o = positionOutcome(chess);
  return o ? { result: o.result, winner: o.winner, termination: o.termination as OnlineTermination, plies: game.moves.length } : null;
}

export function timeoutResult(game: OnlineGame, flagged: Side): OnlineResult {
  const { chess } = replay(game.moves);
  const o = timeoutOutcome(chess, flagged);
  return { result: o.result, winner: o.winner, termination: o.termination as OnlineTermination, plies: game.moves.length };
}

export function winResult(winner: Side, termination: OnlineTermination, plies: number): OnlineResult {
  return { result: winner === "w" ? "1-0" : "0-1", winner, termination, plies };
}

/** Applies one move if it is legal and it is that side's turn. Returns the new record or null. */
export function applyMove(game: OnlineGame, uci: string, by: Side, clockAfter: number | null): OnlineGame | null {
  if (game.result || game.moves.length >= MAX_PLIES) return null;
  const { chess } = replay(game.moves);
  if (chess.turn() !== by) return null;
  try { chess.move(fromUci(uci)); } catch { return null; }
  const next: OnlineGame = {
    ...game,
    moves: [...game.moves, uci],
    clocks: [...game.clocks, game.tc && clockAfter !== null ? Math.max(0, Math.round(clockAfter)) : 0],
  };
  const auto = automaticResult(next);
  return auto ? { ...next, result: auto } : next;
}

function resultRank(r: OnlineResult): string {
  // Deterministic tie-break when both sides recorded different endings at the same move.
  return `${String(r.plies).padStart(4, "0")}|${r.termination}|${r.result}`;
}

/** True when neither move list contradicts the other (one is a prefix of the other). */
export function movesAgree(a: readonly string[], b: readonly string[]): boolean {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return false;
  return true;
}

/**
 * Combines this browser's copy of the game (`local`) with one from the other
 * browser so both end up with the same game, whichever order they arrive in. A
 * newer game at the table (a rematch) wins; for the same game, the longer legal
 * move list wins, and the earliest recorded ending wins and cuts off any move made
 * after it.
 *
 * Two things are never taken from the other copy: a move list that contradicts
 * the local one (there is no takeback, so that copy is ignored as tampered), and
 * the recorded times for moves this browser already has (so a peer can't rewrite
 * how much time this player has left).
 */
export function mergeGames(local: OnlineGame | null, incoming: OnlineGame | null): OnlineGame | null {
  const a = local, b = incoming;
  if (!a) return b;
  if (!b) return a;
  if (a.id !== b.id) {
    if (a.number !== b.number) return a.number > b.number ? a : b;
    return a.createdAt !== b.createdAt ? (a.createdAt > b.createdAt ? a : b) : a.id > b.id ? a : b;
  }
  if (!movesAgree(a.moves, b.moves)) return a;
  let moves = a.moves.length >= b.moves.length ? a.moves : b.moves;
  let clocks = [...a.clocks.slice(0, a.moves.length), ...b.clocks.slice(a.moves.length, moves.length)];
  const results = [a.result, b.result].filter((r): r is OnlineResult => !!r && r.plies <= moves.length);
  results.sort((x, y) => resultRank(x).localeCompare(resultRank(y)));
  const result = results[0] ?? null;
  if (result) { moves = moves.slice(0, result.plies); clocks = clocks.slice(0, result.plies); }
  const names = { ...a.names, ...b.names };
  for (const id of Object.keys(names)) if (id !== a.white && id !== a.black) delete names[id];
  return { ...a, names, moves, clocks, result };
}

/** Remaining time for each side as of the last move (before the current turn's thinking time). */
export function bankedClocks(game: OnlineGame): Record<Side, number> {
  const initial = (game.tc?.initialSec ?? 0) * 1000;
  const out: Record<Side, number> = { w: initial, b: initial };
  game.clocks.forEach((ms, i) => { out[i % 2 === 0 ? "w" : "b"] = ms; });
  return out;
}

/** Clocks run from the second move on, so neither player loses time while the game is being set up. */
export function clockRunning(game: OnlineGame): boolean {
  return !!game.tc && !game.result && game.moves.length >= 2;
}

export function sideToMove(game: OnlineGame): Side {
  return game.moves.length % 2 === 0 ? "w" : "b";
}

export function verboseHistory(game: OnlineGame): Move[] {
  const chess = new Chess();
  for (const uci of game.moves) chess.move(fromUci(uci));
  return chess.history({ verbose: true });
}

export function displayName(game: OnlineGame, side: Side): string {
  const id = side === "w" ? game.white : game.black;
  return game.names[id] || (side === "w" ? "White" : "Black");
}

export function gamePgn(game: OnlineGame): string {
  const sans = verboseHistory(game).map((m) => m.san);
  const r = game.result;
  // An aborted game has no result ("*"); timeouts get the "Time forfeit" tag.
  const outcome = r && r.result !== "*" ? { result: r.result, winner: r.winner, termination: r.termination } : null;
  return buildPgn(sans, {
    event: "Casual game between friends",
    white: displayName(game, "w"),
    black: displayName(game, "b"),
    timeControl: toPgnTimeControl(game.tc),
    outcome: outcome as Parameters<typeof buildPgn>[1]["outcome"],
    date: new Date(game.createdAt || Date.now()),
  });
}

export { other, toUci };
