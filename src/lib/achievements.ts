// Player profile: statistics and achievements worked out from the records that
// already live in this browser. Nothing new is stored: badges are recomputed.
import { LESSONS } from "./lessons";
import { getBot } from "./bots";
import type { GameResult, Side, Termination } from "../game/rules";
import type { CoordRecord } from "./coordinates";
import { bestScore } from "./coordinates";
import { bestBox, MASTERED_BOX, type OpeningProgress } from "./openings";
import { ENDGAME_DRILLS, type EndgameProgress } from "./endgames";

export interface GameRow { botId: string; playerColor: Side; result: GameResult; termination: Termination; plyCount: number; timeControl: string | null; createdAt: string }
export interface PuzzleSummary {
  rating: number;
  /** Highest rating ever reached; falls back to the current rating. */
  peakRating?: number;
  /** Puzzles solved on the first try (hints, misses and retries don't count). */
  solved: number;
  attempts: number; dailyDays: number; bestSprint: number;
}
export interface ProfileInput {
  games: GameRow[];
  friendGames: number;
  puzzles: PuzzleSummary | null;
  coordinates: CoordRecord[];
  openings: OpeningProgress;
  endgames: EndgameProgress;
  /** Longest run of consecutive practice days. */
  bestStreak?: number;
  /** Lessons completed in Learn. */
  lessons?: number;
}

export type Outcome = "win" | "draw" | "loss";
export const outcomeOf = (g: Pick<GameRow, "result" | "playerColor">): Outcome =>
  g.result === "1/2-1/2" ? "draw" : (g.result === "1-0") === (g.playerColor === "w") ? "win" : "loss";

export interface BotRecord { botId: string; win: number; draw: number; loss: number }
export interface ProfileStats {
  games: number; wins: number; draws: number; losses: number;
  /** Score in percent: wins plus half the draws. */
  score: number;
  currentStreak: { kind: Outcome; length: number } | null;
  bestWinStreak: number;
  strongestWin: { botId: string; rating: number } | null;
  byBot: BotRecord[];
  asWhite: { games: number; wins: number };
  asBlack: { games: number; wins: number };
  fastestMate: number | null;
}

export function computeStats(games: GameRow[]): ProfileStats {
  const sorted = [...games].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const out = sorted.map(outcomeOf);
  const wins = out.filter(o => o === "win").length, draws = out.filter(o => o === "draw").length;
  let best = 0, run = 0;
  for (const o of out) { run = o === "win" ? run + 1 : 0; best = Math.max(best, run); }
  let currentStreak: ProfileStats["currentStreak"] = null;
  if (out.length) {
    const kind = out[out.length - 1];
    let length = 0;
    for (let i = out.length - 1; i >= 0 && out[i] === kind; i--) length++;
    currentStreak = { kind, length };
  }
  const byBotMap = new Map<string, BotRecord>();
  let strongestWin: ProfileStats["strongestWin"] = null, fastestMate: number | null = null;
  sorted.forEach((g, i) => {
    const r = byBotMap.get(g.botId) ?? { botId: g.botId, win: 0, draw: 0, loss: 0 };
    r[out[i]]++;
    byBotMap.set(g.botId, r);
    const rating = getBot(g.botId)?.rating ?? 0;
    if (out[i] === "win" && (!strongestWin || rating > strongestWin.rating)) strongestWin = { botId: g.botId, rating };
    if (out[i] === "win" && g.termination === "checkmate") {
      const moves = Math.ceil(g.plyCount / 2);
      fastestMate = fastestMate === null ? moves : Math.min(fastestMate, moves);
    }
  });
  const side = (s: Side) => ({ games: sorted.filter(g => g.playerColor === s).length, wins: sorted.filter((g, i) => g.playerColor === s && out[i] === "win").length });
  return {
    games: games.length, wins, draws, losses: games.length - wins - draws,
    score: games.length ? Math.round(((wins + draws / 2) / games.length) * 100) : 0,
    currentStreak, bestWinStreak: best, strongestWin,
    byBot: [...byBotMap.values()].sort((a, b) => (getBot(a.botId)?.rating ?? 0) - (getBot(b.botId)?.rating ?? 0)),
    asWhite: side("w"), asBlack: side("b"), fastestMate,
  };
}

export type AchievementGroup = "Games" | "Puzzles" | "Training";
export interface Achievement { id: string; group: AchievementGroup; title: string; detail: string; value: number; target: number; earned: boolean }

const BASIC_MATES = ENDGAME_DRILLS.filter(d => d.group === "Basic mates").map(d => d.id);

export function computeAchievements(input: ProfileInput): Achievement[] {
  const s = computeStats(input.games);
  const winsAgainst = (minRating: number) => input.games.some(g => outcomeOf(g) === "win" && (getBot(g.botId)?.rating ?? 0) >= minRating) ? 1 : 0;
  const timedWins = input.games.filter(g => g.timeControl && outcomeOf(g) === "win").length;
  const p = input.puzzles;
  const mastered = Object.values(input.openings).filter(x => bestBox(x) >= MASTERED_BOX).length;
  const practised = Object.keys(input.openings).length;
  const solvedDrills = Object.keys(input.endgames).length;
  const perfectMates = BASIC_MATES.filter(id => (input.endgames[id]?.stars ?? 0) >= 3).length;
  const a = (group: AchievementGroup, id: string, title: string, detail: string, value: number, target: number): Achievement =>
    ({ id, group, title, detail, value: Math.min(value, target), target, earned: value >= target });
  return [
    a("Games", "first-game", "Opening bell", "Finish a game against a bot.", s.games, 1),
    a("Games", "first-win", "First victory", "Win a game against any bot.", s.wins, 1),
    a("Games", "both-colours", "Ambidextrous", "Win with White and with Black.", Number(s.asWhite.wins > 0) + Number(s.asBlack.wins > 0), 2),
    a("Games", "hat-trick", "Hat trick", "Win three games in a row.", s.bestWinStreak, 3),
    a("Games", "quick-mate", "Short and sweet", "Checkmate a bot in 25 moves or fewer.", s.fastestMate !== null && s.fastestMate <= 25 ? 1 : 0, 1),
    a("Games", "clock", "Beat the clock", "Win a game with a clock running.", timedWins, 1),
    a("Games", "giant", "Giant slayer", "Beat a bot rated 1500 or higher.", winsAgainst(1500), 1),
    a("Games", "titan", "Titan tamer", "Beat a bot rated 2200 or higher.", winsAgainst(2200), 1),
    a("Games", "marathon", "Marathon", "Finish 25 games against bots.", s.games, 25),
    a("Games", "friends", "Good company", "Finish a game against a friend online.", input.friendGames, 1),
    a("Puzzles", "puzzle-10", "Tactician", "Solve 10 puzzles on the first try.", p?.solved ?? 0, 10),
    a("Puzzles", "puzzle-100", "Pattern library", "Solve 100 puzzles on the first try.", p?.solved ?? 0, 100),
    a("Puzzles", "puzzle-1800", "Sharp eye", "Reach a puzzle rating of 1800.", p ? Math.floor(Math.max(p.rating, p.peakRating ?? 0)) : 0, 1800),
    a("Puzzles", "daily-7", "Daily habit", "Play the daily puzzle on 7 different days.", p?.dailyDays ?? 0, 7),
    a("Puzzles", "sprint-15", "Sprinter", "Score 15 in a puzzle sprint.", p?.bestSprint ?? 0, 15),
    a("Training", "coords-20", "Square finder", "Get 20 squares right in one coordinate round.", bestScore(input.coordinates), 20),
    a("Training", "coords-black", "From the other side", "Get 15 right in a round from Black's side.", bestScore(input.coordinates, undefined, "b"), 15),
    a("Training", "opening-1", "Book learner", "Master an opening line (three clean reviews).", mastered, 1),
    a("Training", "opening-5", "Repertoire", "Practise five different opening lines.", practised, 5),
    a("Training", "endgame-1", "Technique", "Solve any endgame drill.", solvedDrills, 1),
    a("Training", "mates-3star", "Mating net", "Earn three stars on every basic mate.", perfectMates, BASIC_MATES.length),
    a("Training", "streak-7", "On a roll", "Practise seven days in a row.", input.bestStreak ?? 0, 7),
    a("Training", "lesson-1", "Class is in", "Finish your first lesson in Learn.", input.lessons ?? 0, 1),
    a("Training", "lessons-all", "Graduate", "Finish every lesson in Learn.", input.lessons ?? 0, LESSONS.length),
  ];
}
