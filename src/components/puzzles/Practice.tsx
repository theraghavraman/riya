"use client";
import { useEffect, useRef, useState } from 'react';
import { choosePuzzle, dailyPuzzle, type CatalogPuzzle, type PuzzleManifest } from '@/lib/puzzleCatalog';
import { dayKey } from '@/lib/activity';
import { PUZZLE_THEMES, THEME_GROUPS, themeLabel } from '@/lib/puzzleThemes';
import { markRatedShown, ratedExclusions, recordAttempt, readProgress, settlePendingRated, type PracticeMode } from '@/lib/puzzleProgress';
import { isProvisional } from '@/lib/glicko2';
import { PuzzlePlayer } from './PuzzlePlayer';
import { PuzzleShell, StorageNotice, actionClass, secondaryClass, useProgress } from './PuzzleShell';
export function PracticePage({ mode }: {
    mode: Exclude<PracticeMode, 'sprint'>;
}) { const title = mode === 'rated' ? 'Rated puzzles' : mode === 'daily' ? 'Puzzle of the Day' : 'Themed practice'; return <PuzzleShell title={title}>{m => <Practice key={`${m.version}:${mode}`} manifest={m} mode={mode}/>}</PuzzleShell>; }
function Practice({ manifest, mode }: {
    manifest: PuzzleManifest;
    mode: Exclude<PracticeMode, 'sprint'>;
}) {
    const { progress, change, storageError } = useProgress();
    const [theme, setTheme] = useState('');
    const [puzzle, setPuzzle] = useState<CatalogPuzzle | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [finished, setFinished] = useState(false);
    const [attempt, setAttempt] = useState<'solved' | 'failed' | null>(null);
    const [serial, setSerial] = useState(0);
    // The daily puzzle follows the local calendar day, like the practice streak.
    const [day, setDay] = useState(() => dayKey(new Date()));
    const dayRef = useRef(day);
    const seen = useRef(new Set<string>());
    const request = useRef(0);
    async function load(selected = theme) { const req = ++request.current; setLoading(true); setError(''); setPuzzle(null); setFinished(false); setAttempt(null); try {
        // A rated puzzle left undecided last time (reload, navigation) counts as a miss.
        const p = mode === 'rated' ? change(settlePendingRated) : storageError ? progress : readProgress();
        const exclude = mode === 'rated' ? new Set([...ratedExclusions(p), ...seen.current]) : seen.current;
        const next = mode === 'daily' ? await dailyPuzzle(manifest, dayRef.current) : await choosePuzzle(manifest, { rating: p.rating.rating, theme: mode === 'theme' && selected ? selected : undefined, exclude });
        if (req !== request.current)
            return;
        if (!next) {
            setError(mode === 'rated' ? 'All available rated puzzles are attempted or seen this session. Try themed practice.' : 'No unseen puzzles in this theme. Choose another theme or start a new session.');
            return;
        }
        seen.current.add(next.id);
        if (mode === 'rated')
            change(q => markRatedShown(q, next));
        setPuzzle(next);
        setSerial(x => x + 1);
    }
    catch (e) {
        if (req === request.current)
            setError(e instanceof Error ? e.message : String(e));
    }
    finally {
        if (req === request.current)
            setLoading(false);
    } }
    useEffect(() => { const t = mode === 'theme' ? new URLSearchParams(window.location.search).get('theme') : null; const initial = t && PUZZLE_THEMES.some(x => x.id === t) ? t : ''; if (initial) setTheme(initial); void load(initial); return () => { request.current++; }; }, [manifest, mode]); // load once per catalogue and mode; ?theme=fork preselects a theme
    // A tab left open overnight moves on to the new day's puzzle when it is shown again.
    const loadRef = useRef(load);
    loadRef.current = load;
    useEffect(() => { const onVisible = () => { if (document.visibilityState !== 'visible') return; const today = dayKey(new Date()); if (today === dayRef.current) return; dayRef.current = today; setDay(today); if (mode === 'daily') void loadRef.current(); }; document.addEventListener('visibilitychange', onVisible); window.addEventListener('focus', onVisible); return () => { document.removeEventListener('visibilitychange', onVisible); window.removeEventListener('focus', onVisible); }; }, [mode]);
    const rated = mode === 'rated';
    const daily = mode === 'daily';
    const currentRecorded = daily && progress.dailyDays.includes(day);
    return <div className="mt-4"><div className="flex flex-wrap items-center justify-between gap-4"><p className="text-sm text-muted">{rated ? `Local puzzle rating: ${Math.round(progress.rating.rating)}${isProvisional(progress.rating.rd) ? ' (provisional)' : ''}. First attempt only; hints count as a miss.` : daily ? `${day} (your local date) · Same puzzle for everyone on this date and catalogue version. Unrated.` : 'Choose a tactical theme. Practice does not change your rating.'}</p>{mode === 'theme' && <label className="flex items-center gap-2 text-sm">Theme<select aria-label="Theme" value={theme} onChange={e => { setTheme(e.target.value); seen.current.clear(); void load(e.target.value); }} className="max-w-[13rem] rounded-md border border-line bg-surface p-2"><option value="">All themes</option>{THEME_GROUPS.map(g => <optgroup label={g} key={g}>{PUZZLE_THEMES.filter(t => t.group === g).map(t => <option key={t.id} value={t.id} disabled={!manifest.themes[t.id]}>{t.label} ({manifest.themes[t.id] ?? 0})</option>)}</optgroup>)}</select></label>}</div>{loading ? <p role="status" className="mt-8">Loading position…</p> : error ? <div className="mt-8 rounded-xl border border-line bg-surface p-4"><p role="alert">{error}</p><button className={`${secondaryClass} mt-3`} onClick={() => { if (mode === 'theme')
        seen.current.clear(); void load(); }}>Try again</button></div> : puzzle ? <PuzzlePlayer key={`${puzzle.id}:${serial}`} puzzle={puzzle} mode="train" heading={<div><p className="font-semibold">Puzzle #{puzzle.id}</p><p className="text-sm text-muted">Difficulty {puzzle.rating}</p></div>} onFirstTry={solved => { setAttempt(solved ? 'solved' : 'failed'); change(p => recordAttempt(p, puzzle, mode, solved, { day: daily ? day : undefined })); }} onDone={() => setFinished(true)}><div className="rounded-xl border border-line bg-surface p-4 text-sm"><p data-testid="attempt-feedback" className="font-medium">{attempt === 'solved' ? 'First attempt correct' : attempt === 'failed' ? 'First attempt missed' : currentRecorded ? 'Today’s result is already recorded.' : 'Find the solution without help.'}</p>{finished && <p className="mt-2 text-muted">{puzzle.themes.map(themeLabel).join(' · ')}</p>}{!daily && <button disabled={!finished} onClick={() => void load()} className={`${actionClass} mt-3 w-full`}>Next puzzle</button>}{daily && finished && <p className="mt-3">Come back tomorrow for another position.</p>}</div><StorageNotice error={storageError}/></PuzzlePlayer> : null}</div>;
}
