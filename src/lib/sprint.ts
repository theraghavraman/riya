import type { SprintMode } from './puzzleProgress';
export const SPRINT_SECONDS: Record<SprintMode, number | null> = { three: 180, five: 300, survival: null };
export interface SprintState {
    mode: SprintMode;
    started: number;
    score: number;
    mistakes: number;
    finished: boolean;
    elapsedMs: number;
}
export const newSprint = (mode: SprintMode, now: number): SprintState => ({ mode, started: now, score: 0, mistakes: 0, finished: false, elapsedMs: 0 });
export function tick(s: SprintState, now: number): SprintState { if (s.finished)
    return s; const limit = SPRINT_SECONDS[s.mode]; const elapsed = Math.max(s.elapsedMs, now - s.started); return { ...s, elapsedMs: limit === null ? elapsed : Math.min(elapsed, limit * 1000), finished: limit !== null && elapsed >= limit * 1000 }; }
export function outcome(s: SprintState, solved: boolean, now: number): SprintState { const x = tick(s, now); if (x.finished)
    return x; const mistakes = x.mistakes + Number(!solved); return { ...x, score: x.score + Number(solved), mistakes, finished: x.mode === 'survival' && mistakes >= 3 }; }
