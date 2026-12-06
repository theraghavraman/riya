// Synthetic structural load test only: verifies cardinality, distribution and sharding.
// These repeated positions are NOT a real puzzle catalogue and are never published.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { select, publish, verifyCatalog } from '../scripts/puzzle-data.mjs';
test('100,000-record selection and shard validation from 110,000 synthetic rows', { timeout: 120000 }, async () => { const rows = async function* () { yield 'PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags,DailyDate'; for (let i = 0; i < 110000; i++) {
    const id = i.toString(36).padStart(5, '0'), band = 400 + 100 * (i % 26), motif = ['fork', 'pin', 'mateIn1', 'endgame'][Math.floor(i / 26) % 4];
    yield `${id},6rk/7p/R2N3P/1r6/1P5K/P7/8/8 b - - 4 50,b5d5 d6f7,${band},80,${80 + i % 21},${500 + i % 1000},${motif},,,`;
} }; const root = mkdtempSync(join(tmpdir(), 'puzzle-scale-')); try {
    const r = await select(rows);
    assert.equal(r.rows.length, 100000);
    assert.equal(r.eligible, 110000);
    const dir = join(root, 'catalog');
    const m = publish(r.rows, dir, { source: 'sample' });
    assert.equal(m.count, 100000);
    assert.equal(Object.keys(m.bands).length, 26);
    assert.ok(Math.max(...Object.values(m.bands)) - Math.min(...Object.values(m.bands)) <= 1);
    assert.ok(m.shards.every(s => s.count <= 400));
    assert.equal(verifyCatalog(dir, { expected: 100000, requireImported: false }).count, 100000);
    assert.throws(() => verifyCatalog(dir), /imported/);
}
finally {
    rmSync(root, { recursive: true, force: true });
} });
