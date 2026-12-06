import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { csv, candidates, quotas, select, publish, verifyCatalog } from '../scripts/puzzle-data.mjs';
const header = 'PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags,DailyDate';
const fen = '6rk/7p/R2N3P/1r6/1P5K/P7/8/8 b - - 4 50';
const line = (id, r = 700, pop = 90, plays = 500, theme = 'mateIn1', moves = 'b5d5 d6f7') => `${id},${fen},${moves},${r},80,${pop},${plays},${theme},,Example_Opening,`;
const lines = (rows) => async function* () { yield header; yield* rows; };
test('CSV supports quoted commas and escaped quotes', () => assert.deepEqual(csv('a,"b,c","x""y",'), ['a', 'b,c', 'x"y', '']));
test('all strict filters and inclusive endpoints', async () => { const a = []; for await (const r of candidates(lines([line('a0001', 400), line('a0002', 3000), line('a0003', 399), line('a0004', 3001), line('a0005', 700, 79), line('a0006', 700, 90, 499), line('a0007', 700, 90, 500, 'mateIn1', 'bad')])()))
    a.push(r); assert.deepEqual(a.map(x => x.id), ['a0001', 'a0002']); assert.deepEqual(a[0].openingTags, ['Example_Opening']); });
test('repeated moves stay ordered', async () => { for await (const r of candidates(lines([line('a0001', 700, 90, 500, 'fork', 'b5d5 d6f7 b5d5 d6f7')])()))
    assert.equal(r.moves.length, 4); });
test('water filling redistributes sparse bands', () => { assert.deepEqual(quotas([1, 100, 100], 9), [1, 4, 4]); assert.deepEqual(quotas([0, 1, 1, 1], 2), [0, 1, 1, 0]); });
test('two-pass selection balances bands and motifs; popularity ranks first', async () => { const a = await select(lines([line('a0001', 700, 81, 10000, 'fork'), line('a0002', 700, 99, 500, 'fork'), line('a0003', 700, 90, 500, 'pin'), line('a0004', 900, 90, 500, 'mateIn1'), line('a0005', 900, 95, 500, 'mateIn1'), line('a0002', 700, 99, 500, 'fork')]), { limit: 4 }); assert.deepEqual(a.rows.map(x => x.id), ['a0002', 'a0003', 'a0004', 'a0005']); assert.equal(a.eligible, 5); });
test('underfilled or invalid catalog fails closed', async () => { await assert.rejects(select(lines([line('a0001')]), { limit: 2 }), /Only 1 eligible/); await assert.rejects(select(lines([line('a0001')]), { limit: 1, validate: () => false }), /Only 0 valid/); });
test('invalid high-ranked candidate is replaced by a legal candidate', async () => { const x = await select(lines([line('a0001', 700, 99), line('a0002', 700, 90)]), { limit: 1, validate: r => r.id !== 'a0001' }); assert.equal(x.rows[0].id, 'a0002'); assert.equal(x.rejected, 1); });
test('shards are deterministic, unique, and manifest counts and hashes checked', async () => { const root = mkdtempSync(join(tmpdir(), 'puzzle-catalog-')); try {
    const x = await select(lines([line('a0001'), line('a0002', 900)]), { limit: 2 });
    const m = publish(x.rows, join(root, 'catalog'), { source: 'imported', shardSize: 1 });
    const dir = join(root, 'catalog');
    assert.equal(verifyCatalog(dir, { expected: 2 }).count, 2);
    assert.equal(publish(x.rows, dir, { source: 'imported', shardSize: 1 }).version, m.version);
    assert.throws(() => verifyCatalog(dir, { expected: 100000 }), /Expected/);
    const path = join(dir, m.shards[0].file);
    writeFileSync(path, readFileSync(path, 'utf8') + ' ');
    assert.throws(() => verifyCatalog(dir, { expected: 2 }), /Hash mismatch/);
}
finally {
    rmSync(root, { recursive: true, force: true });
} });
test('bundled sample is never mistaken for production import', () => { const root = mkdtempSync(join(tmpdir(), 'puzzle-sample-')); try {
    const rows = JSON.parse(readFileSync('fixtures/sample-puzzles.json', 'utf8')).map(x => ({ id: x.id, fen: x.fen, moves: x.moves.split(' '), rating: x.rating, rd: x.ratingDev, themes: x.themes, openingTags: [], popularity: null, nbPlays: null }));
    const dir = join(root, 'catalog');
    publish(rows, dir, { source: 'sample' });
    assert.equal(verifyCatalog(dir, { expected: 60, requireImported: false }).source, 'sample');
    assert.throws(() => verifyCatalog(dir, { expected: 60 }), /imported/);
}
finally {
    rmSync(root, { recursive: true, force: true });
} });
