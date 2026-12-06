import { test } from 'node:test';
import assert from 'node:assert/strict';
import { glicko2 } from '../src/lib/glicko2';
import { freshProgress, recordAttempt, recordSprint, readProgress, saveProgress, PROGRESS_KEY } from '../src/lib/puzzleProgress';
import { dailyIndex, utcDay, weightedChoice, choosePuzzle, dailyPuzzle, getShard, type PuzzleManifest } from '../src/lib/puzzleCatalog';
import { newSprint, tick, outcome } from '../src/lib/sprint';
const p = { id: 'abcde', rating: 1500, rd: 80 };
test('published Glicko-2 example', () => { const x = glicko2({ rating: 1500, rd: 200, volatility: .06 }, [{ opponent: { rating: 1400, rd: 30 }, score: 1 }, { opponent: { rating: 1550, rd: 100 }, score: 0 }, { opponent: { rating: 1700, rd: 300 }, score: 0 }], { minRd: 0 }); assert.ok(Math.abs(x.rating - 1464.06) < .1); assert.ok(Math.abs(x.rd - 151.52) < .1); assert.ok(Math.abs(x.volatility - .05999) < .0001); });
test('rated solve updates rating once and totals', () => { const start = freshProgress(), a = recordAttempt(start, p, 'rated', true); assert.ok(a.rating.rating > 1500); assert.equal(a.totals.solved, 1); assert.equal(a.totals.rated, 1); assert.equal(recordAttempt(a, p, 'rated', false), a); });
test('rated miss lowers rating; unrated modes never update it', () => { const a = recordAttempt(freshProgress(), p, 'rated', false); assert.ok(a.rating.rating < 1500); for (const mode of ['theme', 'daily', 'sprint'] as const) {
    const b = recordAttempt(a, p, mode, true);
    assert.equal(b.rating.rating, a.rating.rating);
    assert.equal(b.totals.attempts, 2);
} });
test('daily result can only be recorded once per UTC day', () => { const a = recordAttempt(freshProgress(), p, 'daily', true, { day: '2026-12-06' }); assert.equal(recordAttempt(a, p, 'daily', false, { day: '2026-12-06' }), a); assert.equal(recordAttempt(a, p, 'daily', true, { day: '2026-12-07' }).totals.attempts, 2); });
test('history is bounded but totals survive truncation', () => { let a = freshProgress(); for (let i = 0; i < 1005; i++)
    a = recordAttempt(a, p, 'theme', true); assert.equal(a.attempts.length, 1000); assert.equal(a.totals.attempts, 1005); });
test('sprint personal leaderboard sorts by score, then time; independent mode caps', () => { let a = freshProgress(); for (let i = 0; i < 30; i++)
    a = recordSprint(a, { mode: 'three', score: i, elapsedMs: 180000, mistakes: 0, at: String(i) }); a = recordSprint(a, { mode: 'five', score: 1, elapsedMs: 300000, mistakes: 0, at: 'x' }); assert.equal(a.runs.length, 21); assert.equal(a.runs[0].score, 29); assert.equal(a.runs.filter(x => x.mode === 'five').length, 1); });
test('wall-clock timeout rejects late answers and is not affected by backwards time', () => { let a = newSprint('three', 1000); a = outcome(a, true, 2000); assert.equal(a.score, 1); a = tick(a, 1500); assert.equal(a.elapsedMs, 1000); a = outcome(a, true, 181000); assert.ok(a.finished); assert.equal(a.score, 1); assert.equal(a.elapsedMs, 180000); });
test('five-minute run and survival lives', () => { assert.equal(tick(newSprint('five', 0), 299999).finished, false); assert.equal(tick(newSprint('five', 0), 300000).finished, true); let a = newSprint('survival', 0); a = outcome(a, false, 1000); a = outcome(a, true, 2000); a = outcome(a, false, 3000); assert.equal(a.finished, false); a = outcome(a, false, 4000); assert.equal(a.finished, true); assert.equal(a.score, 1); assert.equal(a.mistakes, 3); assert.deepEqual(outcome(a, true, 5000), a); });
test('daily index is deterministic and UTC', () => { assert.equal(utcDay(new Date('2026-12-06T01:00:00+05:30')), '2026-12-05'); assert.equal(dailyIndex('2026-12-06', 100000), dailyIndex('2026-12-06', 100000)); assert.ok(dailyIndex('2026-12-06', 100000) < 100000); assert.throws(() => dailyIndex('x', 0)); });
test('weighted choices honor counts and empty pools', () => { assert.equal(weightedChoice(['a', 'b'], x => x === 'a' ? 1 : 3, () => .9), 'b'); assert.equal(weightedChoice([], () => 1), undefined); });
test('progress persists through storage and errors are visible', () => { const values = new Map<string, string>(); Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k: string) => values.get(k) ?? null, setItem: (k: string, v: string) => values.set(k, v) }, configurable: true }); const a = recordAttempt(freshProgress(), p, 'rated', true); assert.ok(saveProgress(a)); assert.deepEqual(readProgress(), a); assert.ok(values.has(PROGRESS_KEY)); Object.defineProperty(globalThis, 'localStorage', { value: { getItem: () => null, setItem: () => { throw new Error('quota'); } }, configurable: true }); assert.equal(saveProgress(a), false); delete (globalThis as any).localStorage; });
test('catalog fetch honors theme and excludes seen IDs, daily offsets and near bands', async () => { const old = globalThis.fetch; const a = { id: 'abcde', fen: 'test', moves: ['a1a2', 'b1b2'], rating: 700, rd: 80, popularity: 90, nbPlays: 500, themes: ['fork'], openingTags: [] }; const b = { ...a, id: 'fghij', rating: 1600, themes: ['pin'] }; const s1 = { file: '1111111111111111-700-0.json', count: 1, band: 700, offset: 0, themes: { fork: 1 }, sha256: '' }; const s2 = { file: '1111111111111111-1600-0.json', count: 1, band: 1600, offset: 1, themes: { pin: 1 }, sha256: '' }; const m: PuzzleManifest = { schema: 1, version: 'test', source: 'imported', count: 2, bands: { 700: 1, 1600: 1 }, themes: { fork: 1, pin: 1 }, shards: [s1, s2] }; const requests: string[] = []; globalThis.fetch = async (url) => { requests.push(String(url)); return new Response(JSON.stringify(String(url).endsWith(s1.file) ? [a] : [b])); }; try {
    assert.equal((await choosePuzzle(m, { rating: 700 }))?.id, a.id);
    assert.equal((await choosePuzzle(m, { rating: 700, theme: 'pin' }))?.id, b.id);
    assert.equal(await choosePuzzle(m, { rating: 700, theme: 'fork', exclude: new Set([a.id]) }), null);
    assert.equal((await dailyPuzzle(m, '2026-12-06')).id, [a, b][dailyIndex('2026-12-06', 2)].id);
    await getShard(s1);
    assert.equal(requests.length, 2);
}
finally {
    globalThis.fetch = old;
} });
