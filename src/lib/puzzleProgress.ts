import { DEFAULT_RATING, glicko2, type GlickoRating } from './glicko2';
import { storageKey } from './sitePaths';
export type PracticeMode = 'rated' | 'theme' | 'daily' | 'sprint';
export type SprintMode = 'three' | 'five' | 'survival';
export interface Attempt {
    id: string;
    mode: PracticeMode;
    solved: boolean;
    rated: boolean;
    ratingBefore: number;
    ratingAfter: number;
    puzzleRating: number;
    at: string;
}
export interface SprintResult {
    mode: SprintMode;
    score: number;
    mistakes: number;
    elapsedMs: number;
    at: string;
}
/** A rated puzzle that was shown but whose first try has not been decided yet. */
export interface PendingRated {
    id: string;
    rating: number;
    rd: number;
}
export interface Progress {
    schema: 1;
    rating: GlickoRating;
    /** Highest puzzle rating ever reached (badges use it, so a setback never takes one away). */
    peakRating: number;
    ratedIds: string[];
    dailyDays: string[];
    attempts: Attempt[];
    totals: {
        attempts: number;
        solved: number;
        rated: number;
    };
    runs: SprintResult[];
    /** Set when a rated puzzle is shown; a reload before the first try counts it as a miss. */
    pendingRated: PendingRated | null;
}
export const PROGRESS_KEY = storageKey('puzzle-progress-v1');
export const freshProgress = (): Progress => ({ schema: 1, rating: { ...DEFAULT_RATING }, peakRating: DEFAULT_RATING.rating, ratedIds: [], dailyDays: [], attempts: [], totals: { attempts: 0, solved: 0, rated: 0 }, runs: [], pendingRated: null });
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const MODES: readonly string[] = ['rated', 'theme', 'daily', 'sprint'];
const SPRINT_MODES: readonly string[] = ['three', 'five', 'survival'];
export function isAttempt(v: unknown): v is Attempt {
    return isObj(v) && typeof v.id === 'string' && typeof v.mode === 'string' && MODES.includes(v.mode) && typeof v.solved === 'boolean' && typeof v.rated === 'boolean'
        && num(v.ratingBefore) && num(v.ratingAfter) && num(v.puzzleRating) && typeof v.at === 'string';
}
export function isSprintResult(v: unknown): v is SprintResult {
    return isObj(v) && typeof v.mode === 'string' && SPRINT_MODES.includes(v.mode) && num(v.score) && num(v.mistakes) && num(v.elapsedMs) && typeof v.at === 'string';
}
const isPending = (v: unknown): v is PendingRated => isObj(v) && typeof v.id === 'string' && num(v.rating) && num(v.rd);
/** Validates stored progress, dropping malformed entries instead of crashing the pages that read it. */
export function parseProgress(raw: unknown): Progress | null {
    if (!isObj(raw) || raw.schema !== 1) return null;
    const r = raw.rating, t = raw.totals;
    if (!isObj(r) || !num(r.rating) || r.rating < 100 || r.rating > 5000 || !num(r.rd) || r.rd < 1 || r.rd > 350 || !num(r.volatility) || r.volatility <= 0 || r.volatility > 1) return null;
    if (!Array.isArray(raw.ratedIds) || !Array.isArray(raw.dailyDays) || !Array.isArray(raw.attempts) || !Array.isArray(raw.runs)) return null;
    if (!isObj(t) || !num(t.attempts) || !num(t.solved) || !num(t.rated)) return null;
    const rating: GlickoRating = { rating: r.rating, rd: r.rd, volatility: r.volatility };
    const attempts = raw.attempts.filter(isAttempt);
    const peakRating = Math.max(rating.rating, num(raw.peakRating) ? raw.peakRating : 0, ...attempts.filter(a => a.rated).map(a => a.ratingAfter));
    return {
        schema: 1, rating, peakRating: Math.min(5000, peakRating),
        ratedIds: raw.ratedIds.filter((x): x is string => typeof x === 'string'),
        dailyDays: raw.dailyDays.filter((x): x is string => typeof x === 'string'),
        attempts,
        totals: { attempts: t.attempts, solved: t.solved, rated: t.rated },
        runs: raw.runs.filter(isSprintResult),
        pendingRated: isPending(raw.pendingRated) ? { id: raw.pendingRated.id, rating: raw.pendingRated.rating, rd: raw.pendingRated.rd } : null,
    };
}
export function readProgress(): Progress { try {
    const p = parseProgress(JSON.parse(localStorage.getItem(PROGRESS_KEY) ?? 'null'));
    if (p)
        return p;
}
catch { } return freshProgress(); }
export function saveProgress(p: Progress): boolean { try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(p));
    return true;
}
catch {
    return false;
} }
export function recordAttempt(p: Progress, puzzle: {
    id: string;
    rating: number;
    rd: number;
}, mode: PracticeMode, solved: boolean, { day, at = new Date().toISOString() }: {
    day?: string;
    at?: string;
} = {}): Progress {
    if (mode === 'daily' && day && p.dailyDays.includes(day))
        return p;
    if (mode === 'rated' && p.ratedIds.includes(puzzle.id))
        return p.pendingRated?.id === puzzle.id ? { ...p, pendingRated: null } : p;
    const rated = mode === 'rated';
    const old = p.rating;
    const raw = rated ? glicko2(old, [{ opponent: { rating: puzzle.rating, rd: puzzle.rd }, score: solved ? 1 : 0 }]) : old;
    const rating = { ...raw, rating: Math.min(5000, Math.max(100, raw.rating)) };
    const a: Attempt = { id: puzzle.id, mode, solved, rated, ratingBefore: old.rating, ratingAfter: rating.rating, puzzleRating: puzzle.rating, at };
    const pendingRated = rated && p.pendingRated?.id === puzzle.id ? null : p.pendingRated;
    return { ...p, rating, peakRating: Math.max(p.peakRating ?? old.rating, rating.rating), ratedIds: rated ? [...p.ratedIds, puzzle.id] : p.ratedIds, dailyDays: mode === 'daily' && day ? [...p.dailyDays, day] : p.dailyDays, attempts: [...p.attempts, a].slice(-1000), totals: { attempts: p.totals.attempts + 1, solved: p.totals.solved + Number(solved), rated: p.totals.rated + Number(rated) }, runs: p.runs, pendingRated };
}
/** Remembers the rated puzzle on screen, so leaving or reloading before the first try is not a free skip. */
export function markRatedShown(p: Progress, puzzle: PendingRated): Progress {
    return { ...p, pendingRated: { id: puzzle.id, rating: puzzle.rating, rd: puzzle.rd } };
}
/** Records a rated puzzle that was shown but never decided (the page was left or reloaded) as a miss. */
export function settlePendingRated(p: Progress, at?: string): Progress {
    const pending = p.pendingRated;
    if (!pending) return p;
    if (p.ratedIds.includes(pending.id)) return { ...p, pendingRated: null };
    return recordAttempt(p, pending, 'rated', false, { at });
}
/** Puzzle ids that must never be served as rated: rated before, or attempted in any mode. */
export function ratedExclusions(p: Progress): Set<string> {
    return new Set([...p.ratedIds, ...p.attempts.map(a => a.id)]);
}
export function recordSprint(p: Progress, r: SprintResult): Progress { return { ...p, runs: [r, ...p.runs].sort((a, b) => b.score - a.score || a.elapsedMs - b.elapsedMs).filter((x, i, a) => a.slice(0, i).filter(y => y.mode === x.mode).length < 20) }; }
