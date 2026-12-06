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
export interface Progress {
    schema: 1;
    rating: GlickoRating;
    ratedIds: string[];
    dailyDays: string[];
    attempts: Attempt[];
    totals: {
        attempts: number;
        solved: number;
        rated: number;
    };
    runs: SprintResult[];
}
export const PROGRESS_KEY = storageKey('puzzle-progress-v1');
export const freshProgress = (): Progress => ({ schema: 1, rating: { ...DEFAULT_RATING }, ratedIds: [], dailyDays: [], attempts: [], totals: { attempts: 0, solved: 0, rated: 0 }, runs: [] });
export function readProgress(): Progress { try {
    const p = JSON.parse(localStorage.getItem(PROGRESS_KEY) ?? 'null') as Progress | null;
    if (p?.schema === 1 && Number.isFinite(p.rating?.rating) && p.rating.rating >= 100 && p.rating.rating <= 5000 && p.rating.rd >= 1 && p.rating.rd <= 350 && p.rating.volatility > 0 && p.rating.volatility <= 1 && Array.isArray(p.ratedIds) && Array.isArray(p.dailyDays) && Array.isArray(p.attempts) && Array.isArray(p.runs) && Number.isFinite(p.totals?.attempts) && Number.isFinite(p.totals?.solved) && Number.isFinite(p.totals?.rated))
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
        return p;
    const rated = mode === 'rated';
    const old = p.rating;
    const raw = rated ? glicko2(old, [{ opponent: { rating: puzzle.rating, rd: puzzle.rd }, score: solved ? 1 : 0 }]) : old;
    const rating = { ...raw, rating: Math.min(5000, Math.max(100, raw.rating)) };
    const a: Attempt = { id: puzzle.id, mode, solved, rated, ratingBefore: old.rating, ratingAfter: rating.rating, puzzleRating: puzzle.rating, at };
    return { ...p, rating, ratedIds: rated ? [...p.ratedIds, puzzle.id] : p.ratedIds, dailyDays: mode === 'daily' && day ? [...p.dailyDays, day] : p.dailyDays, attempts: [...p.attempts, a].slice(-1000), totals: { attempts: p.totals.attempts + 1, solved: p.totals.solved + Number(solved), rated: p.totals.rated + Number(rated) }, runs: p.runs };
}
export function recordSprint(p: Progress, r: SprintResult): Progress { return { ...p, runs: [r, ...p.runs].sort((a, b) => b.score - a.score || a.elapsedMs - b.elapsedMs).filter((x, i, a) => a.slice(0, i).filter(y => y.mode === x.mode).length < 20) }; }
