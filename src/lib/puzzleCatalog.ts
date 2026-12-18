import type { PuzzleData } from '@/game/puzzle';
import { publicAsset } from './sitePaths';
import { dayKey } from './activity';
export interface CatalogPuzzle extends PuzzleData {
    rd: number;
    popularity: number | null;
    nbPlays: number | null;
    openingTags: string[];
}
export interface PuzzleShard {
    file: string;
    count: number;
    band: number;
    offset: number;
    themes: Record<string, number>;
    sha256: string;
}
export interface PuzzleManifest {
    schema: 1;
    version: string;
    source: 'sample' | 'imported';
    count: number;
    bands: Record<string, number>;
    themes: Record<string, number>;
    shards: PuzzleShard[];
}
export function hashDay(s: string): number { let h = 2166136261; for (const c of s) {
    h ^= c.charCodeAt(0);
    h = Math.imul(h, 16777619);
} return h >>> 0; }
/** The UTC calendar day. Kept for reference; the daily puzzle now follows the local day (see localDay). */
export function utcDay(now = new Date()): string { return now.toISOString().slice(0, 10); }
/** The local calendar day (YYYY-MM-DD), the same day key the practice streak uses. */
export function localDay(now = new Date()): string { return dayKey(now); }
export function dailyIndex(day: string, count: number): number { if (count < 1)
    throw new Error('Empty catalog'); return hashDay(day) % count; }
export function weightedChoice<T>(items: T[], weight: (x: T) => number, random = Math.random): T | undefined { const sum = items.reduce((a, x) => a + weight(x), 0); if (sum <= 0)
    return; let r = random() * sum; for (const x of items) {
    r -= weight(x);
    if (r < 0)
        return x;
} return items.at(-1); }
async function json<T>(name: string): Promise<T> { const r = await fetch(publicAsset(`/puzzle-data/${name}`)); if (!r.ok)
    throw new Error(`Puzzle data unavailable (${r.status}). Run the puzzle import and rebuild.`); return await r.json() as T; }
let manifestPromise: Promise<PuzzleManifest> | undefined;
const cache = new Map<string, Promise<CatalogPuzzle[]>>();
export function getManifest(): Promise<PuzzleManifest> { if (!manifestPromise) {
    manifestPromise = json<PuzzleManifest>('manifest.json').then(m => { if (m.schema !== 1 || !m.count || !m.shards.length || m.shards.reduce((n, s) => n + s.count, 0) !== m.count)
        throw new Error('Invalid puzzle catalog'); return m; }).catch(e => { manifestPromise = undefined; throw e; });
} return manifestPromise; }
export function getShard(s: PuzzleShard): Promise<CatalogPuzzle[]> { let p = cache.get(s.file); if (p) {
    cache.delete(s.file);
    cache.set(s.file, p);
    return p;
} if (!/^[a-f0-9]{16}-\d+-\d+\.json$/.test(s.file))
    return Promise.reject(new Error('Invalid shard')); p = json<CatalogPuzzle[]>(s.file).then(rows => { if (rows.length !== s.count)
    throw new Error('Incomplete puzzle file'); return rows; }).catch(e => { cache.delete(s.file); throw e; }); cache.set(s.file, p); if (cache.size > 12)
    cache.delete(cache.keys().next().value!); return p; }
export async function dailyPuzzle(m: PuzzleManifest, day = localDay()): Promise<CatalogPuzzle> { const index = dailyIndex(day, m.count); const shard = m.shards.find(s => index >= s.offset && index < s.offset + s.count); if (!shard)
    throw new Error('Daily puzzle is missing'); return (await getShard(shard))[index - shard.offset]; }
/** Prefer nearby bands, broaden only when no unseen candidate remains. */
export async function choosePuzzle(m: PuzzleManifest, { rating, theme, exclude = new Set<string>() }: {
    rating: number;
    theme?: string;
    exclude?: Set<string>;
}): Promise<CatalogPuzzle | null> { const pool = m.shards.filter(s => !theme || s.themes[theme] > 0); if (!pool.length)
    return null; const d = (s: PuzzleShard) => Math.abs(s.band + 50 - rating); let pending = [...pool]; while (pending.length) {
    const nearest = Math.min(...pending.map(d));
    const close = pending.filter(s => d(s) <= nearest + 100);
    const shard = weightedChoice(close, s => theme ? s.themes[theme] : s.count)!;
    pending = pending.filter(s => s !== shard);
    const rows = (await getShard(shard)).filter(x => (!theme || x.themes.includes(theme)) && !exclude.has(x.id));
    if (rows.length) {
        const local = rows.filter(x => Math.abs(x.rating - rating) <= 200);
        const pick = local.length ? local : rows;
        return pick[Math.floor(Math.random() * pick.length)];
    }
} return null; }
