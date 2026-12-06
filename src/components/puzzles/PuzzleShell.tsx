"use client";
import { APP_SHELL } from '@/lib/appShell';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { getManifest, type PuzzleManifest } from '@/lib/puzzleCatalog';
import { readProgress, saveProgress, freshProgress, type Progress } from '@/lib/puzzleProgress';
export const actionClass = 'inline-flex min-h-11 items-center justify-center rounded-lg bg-brass px-4 py-2 font-semibold text-on-brass hover:bg-brass-hover disabled:opacity-40';
export const secondaryClass = 'inline-flex min-h-11 items-center justify-center rounded-lg border border-line bg-surface-2 px-4 py-2 font-medium hover:bg-line disabled:opacity-40';
export function useProgress() { const [progress, setProgress] = useState(freshProgress); const [storageError, setStorageError] = useState(false); const current = useRef(progress); const persistent = useRef(true); useEffect(() => { current.current = readProgress(); setProgress(current.current); }, []); function change(update: (p: Progress) => Progress) { const old = persistent.current ? readProgress() : current.current; const p = update(old); current.current = p; setProgress(p); persistent.current = saveProgress(p); setStorageError(!persistent.current); return p; } return { progress, change, storageError }; }
export function PuzzleShell({ title, children }: {
    title: string;
    children: (manifest: PuzzleManifest) => ReactNode;
}) { const [manifest, setManifest] = useState<PuzzleManifest>(); const [error, setError] = useState(''); const [retry, setRetry] = useState(0); const pathname = usePathname(); useEffect(() => { let active = true; getManifest().then(m => { if (active) {
    setManifest(m);
    setError('');
} }).catch(e => { if (active)
    setError(String(e.message ?? e)); }); return () => { active = false; }; }, [retry]); const links = [['/puzzles', 'Rated'], ['/puzzles/daily', 'Puzzle of the Day'], ['/puzzles/themes', 'Themes'], ['/puzzles/sprint', 'Timed Puzzle Sprint'], ['/puzzles/duel', 'Puzzle Duel'], ['/puzzles/stats', 'Statistics']]; return <section className="pt-5 lg:pt-8"><nav aria-label="Puzzle navigation" className="flex flex-wrap gap-2 border-b border-line pb-4">{links.map(([href, label]) => <Link key={href} href={href} aria-current={pathname.replace(/\/$/, '') === href ? 'page' : undefined} className={`rounded-md px-3 py-2 text-sm font-medium ${pathname.replace(/\/$/, '') === href ? 'bg-surface-2 text-ink' : 'text-muted hover:bg-surface'}`}>{label}</Link>)}</nav><div className="mt-6 flex flex-wrap items-baseline justify-between gap-2"><h1 className="type-display text-3xl sm:text-4xl">{title}</h1>{manifest && <p className="text-sm text-muted" data-testid="catalog-count">{manifest.count.toLocaleString('en-US')} {manifest.source === 'sample' ? 'development sample' : 'imported'} puzzles</p>}</div>{manifest?.source === 'sample' && <p className="mt-3 rounded-lg border border-line bg-surface p-3 text-sm text-muted">Development catalogue only. Puzzle ratings are estimates; the production deployment requires 100,000 verified imported puzzles.</p>}{error ? <div role="alert" className="mt-6"><p>{error}</p><button className={secondaryClass} onClick={() => { setError(''); setRetry(x => x + 1); }}>Retry loading</button></div> : manifest ? children(manifest) : <p className="mt-6 text-muted" role="status">Loading puzzle catalogue…</p>}</section>; }
export function StorageNotice({ error }: {
    error: boolean;
}) { return error ? <p role="alert" className="text-sm text-danger">Browser storage is unavailable or full. New progress will not survive reload.</p> : <p className="text-xs text-muted">{APP_SHELL ? "Progress and records are kept on this device." : "Progress and records are local to this browser; clearing its data removes them."}</p>; }
