"use client";
import { useEffect, useRef, useState } from 'react';
import { choosePuzzle, type CatalogPuzzle, type PuzzleManifest } from '@/lib/puzzleCatalog';
import { recordAttempt, recordSprint, type SprintMode } from '@/lib/puzzleProgress';
import { newSprint, tick, outcome, SPRINT_SECONDS, type SprintState } from '@/lib/sprint';
import { PuzzlePlayer } from './PuzzlePlayer';
import { PuzzleShell, StorageNotice, actionClass, secondaryClass, useProgress } from './PuzzleShell';
const MODES: {
    id: SprintMode;
    label: string;
    desc: string;
}[] = [{ id: 'three', label: '3 minutes', desc: '180 seconds' }, { id: 'five', label: '5 minutes', desc: '300 seconds' }, { id: 'survival', label: 'Survival', desc: 'Three lives; no time limit' }];
const time = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
export function SprintPage() { return <PuzzleShell title="Timed Puzzle Sprint">{m => <Sprint key={m.version} manifest={m}/>}</PuzzleShell>; }
function Sprint({ manifest }: {
    manifest: PuzzleManifest;
}) {
    const { progress, change, storageError } = useProgress();
    const [mode, setMode] = useState<SprintMode>('three');
    const [state, setState] = useState<SprintState | null>(null);
    const current = useRef<SprintState | null>(null);
    const [puzzle, setPuzzle] = useState<CatalogPuzzle | null>(null);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState('');
    const [reason, setReason] = useState('');
    const [feedback, setFeedback] = useState('');
    const seen = useRef(new Set<string>());
    const serial = useRef(0);
    const recorded = useRef(false);
    const alive = useRef(true);
    useEffect(() => { alive.current = true; return () => { alive.current = false; serial.current++; }; }, []);
    function update(s: SprintState) { current.current = s; setState(s); if (s.finished) {
        setPuzzle(null);
        setBusy(false);
        if (!recorded.current) {
            recorded.current = true;
            change(p => recordSprint(p, { mode: s.mode, score: s.score, mistakes: s.mistakes, elapsedMs: s.elapsedMs, at: new Date().toISOString() }));
        }
    } }
    useEffect(() => { if (!state || state.finished)
        return; const id = setInterval(() => { const s = current.current; if (s && !s.finished) {
        const next = tick(s, Date.now());
        if (next.finished)
            setReason('Time expired.');
        update(next);
    } }, 200); return () => clearInterval(id); }, [Boolean(state && !state.finished)]);
    async function next(first = false) { const req = ++serial.current; setBusy(true); setPuzzle(null); try {
        const s = current.current;
        const rating = Math.min(2800, 650 + (s?.score ?? 0) * 45);
        const nextPuzzle = await choosePuzzle(manifest, { rating, exclude: seen.current });
        if (!alive.current || req !== serial.current)
            return;
        if (!nextPuzzle) {
            setReason('All available positions completed.');
            if (s && !s.finished)
                update({ ...tick(s, Date.now()), finished: true });
            return;
        }
        if (first) {
            const start = newSprint(mode, Date.now());
            update(start);
        }
        else if (!current.current || current.current.finished)
            return;
        seen.current.add(nextPuzzle.id);
        setPuzzle(nextPuzzle);
    }
    catch (e) {
        if (!alive.current || req !== serial.current)
            return;
        setMessage(e instanceof Error ? e.message : String(e));
        const s = current.current;
        if (s && !s.finished) {
            setReason('Catalogue loading failed; this run was not recorded.');
            recorded.current = true;
            update({ ...tick(s, Date.now()), finished: true });
        }
    }
    finally {
        if (alive.current && req === serial.current)
            setBusy(false);
    } }
    function start() { if (busy)
        return; current.current = null; setState(null); setReason(''); setMessage(''); setFeedback(''); seen.current.clear(); recorded.current = false; void next(true); }
    function result(solved: boolean) { const s = current.current; if (!s || s.finished || !puzzle || busy)
        return; const nextState = outcome(s, solved, Date.now()); const accepted = nextState.score !== s.score || nextState.mistakes !== s.mistakes; if (accepted) {
        setFeedback(solved ? 'Correct position.' : 'Missed position.');
        change(p => recordAttempt(p, puzzle, 'sprint', solved));
    } if (nextState.finished)
        setReason(accepted ? 'Three lives used.' : 'Time expired.'); update(nextState); if (!nextState.finished)
        void next(); }
    function abandon() { const s = current.current; if (!s || s.finished)
        return; recorded.current = true; serial.current++; setReason('Run abandoned; not ranked.'); update({ ...tick(s, Date.now()), finished: true }); }
    const running = Boolean(state && !state.finished);
    // On phones, bring the timer and board to the top of the screen when a run starts.
    // (Wider screens size the board to fit instead; see PuzzlePlayer.)
    useEffect(() => { if (running && window.innerWidth < 640) document.querySelector('[data-testid="sprint-status"]')?.scrollIntoView({ block: 'start' }); }, [running]);
    const active = running, remaining = state ? SPRINT_SECONDS[state.mode] === null ? state.elapsedMs : Math.max(0, SPRINT_SECONDS[state.mode]! * 1000 - state.elapsedMs) : 0;
    return <div className="mt-5">{!active && <p className="text-muted">Find as many correct positions as possible. No hints or retries; every puzzle is new in a run. Sprint scores do not affect your puzzle rating.</p>}{message && <p role="alert" className="mt-3 text-danger">{message}</p>}{!active && <div className="mt-5 rounded-xl border border-line bg-surface p-5">{state?.finished && <div className="mb-4"><h2 className="type-wide text-2xl">Run finished</h2><p>{reason} Score: <strong>{state.score}</strong> · Mistakes: {state.mistakes} · {time(state.elapsedMs)}</p></div>}<fieldset className="grid gap-3 sm:grid-cols-3"><legend className="mb-2 font-semibold">Choose a mode</legend>{MODES.map(x => <label className={`rounded-lg border p-3 ${mode === x.id ? 'border-brass bg-surface-2' : 'border-line'}`} key={x.id}><input type="radio" name="sprint-mode" value={x.id} checked={mode === x.id} disabled={busy} onChange={() => setMode(x.id)}/> <strong>{x.label}</strong><span className="block text-sm text-muted">{x.desc}</span></label>)}</fieldset><button onClick={start} disabled={busy} className={`${actionClass} mt-4`}>{busy ? 'Loading first position…' : 'Start sprint'}</button></div>}{active && state && <div className="mt-4"><div className="grid grid-cols-3 gap-2 rounded-xl border border-line bg-surface p-3" data-testid="sprint-status"><div><p className="text-xs text-muted">{state.mode === 'survival' ? 'Elapsed' : 'Remaining'}</p><strong className="type-clock text-2xl">{time(remaining)}</strong></div><div><p className="text-xs text-muted">Solved</p><strong className="type-clock text-2xl">{state.score}</strong></div><div><p className="text-xs text-muted">{state.mode === 'survival' ? 'Lives' : 'Mistakes'}</p><strong className="type-clock text-2xl">{state.mode === 'survival' ? 3 - state.mistakes : state.mistakes}</strong></div></div>{feedback && <p aria-live="polite" className="mt-2 text-sm text-muted">{feedback}</p>}{puzzle ? <PuzzlePlayer key={puzzle.id} puzzle={puzzle} mode="sprint" onDone={x => result(x === 'solved')}/> : <p role="status" className="mt-5">Loading next position…</p>}<button className={`${secondaryClass} mt-4`} onClick={abandon}>End run</button></div>}<h2 className="type-wide mt-8 text-xl">Local leaderboard — {MODES.find(x => x.id === mode)?.label}</h2><p className="text-sm text-muted">Personal records on this device, not global rankings.</p><div className="mt-3 overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-line"><th className="p-2">Rank</th><th>Score</th><th>Mistakes</th><th>Time</th><th>Date</th></tr></thead><tbody>{progress.runs.filter(x => x.mode === mode).map((x, i) => <tr key={`${x.at}:${i}`} className="border-b border-line"><td className="p-2">{i + 1}</td><td>{x.score}</td><td>{x.mistakes}</td><td>{time(x.elapsedMs)}</td><td>{x.at.slice(0, 10)}</td></tr>)}</tbody></table>{!progress.runs.some(x => x.mode === mode) && <p className="p-3 text-muted">No completed runs yet.</p>}</div><StorageNotice error={storageError}/></div>;
}
