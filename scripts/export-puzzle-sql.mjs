// Optional future backend: export the verified catalogue as a transaction for psql.
// Run only against a database with the Phase 2 puzzles migration applied.
import { createWriteStream, readFileSync, mkdirSync } from 'node:fs';
import { once } from 'node:events';
import { verifyCatalog } from './puzzle-data.mjs';
const manifest = verifyCatalog('public/puzzle-data', { expected: 100000 });
mkdirSync('data', { recursive: true });
const out = createWriteStream('data/puzzles.sql');
const write = async (text) => { if (!out.write(text))
    await once(out, 'drain'); };
const quote = s => `'${String(s).replaceAll("'", "''")}'`;
const array = a => `ARRAY[${a.map(quote).join(',')}]::text[]`;
await write('BEGIN;\nSET LOCAL standard_conforming_strings = on;\n');
for (const shard of manifest.shards) {
    const rows = JSON.parse(readFileSync(`public/puzzle-data/${shard.file}`, 'utf8'));
    const values = rows.map(x => `(${[quote(x.id), quote(x.fen), quote(x.moves.join(' ')), x.rating, x.rd, x.popularity, x.nbPlays, array(x.themes), array(x.openingTags), quote('lichess')].join(',')})`);
    await write(`INSERT INTO puzzles (id,fen,moves,rating,rating_dev,popularity,nb_plays,themes,opening_tags,source) VALUES\n${values.join(',\n')}\nON CONFLICT (id) DO UPDATE SET fen=EXCLUDED.fen,moves=EXCLUDED.moves,rating=EXCLUDED.rating,rating_dev=EXCLUDED.rating_dev,popularity=EXCLUDED.popularity,nb_plays=EXCLUDED.nb_plays,themes=EXCLUDED.themes,opening_tags=EXCLUDED.opening_tags,source=EXCLUDED.source;\n`);
}
await write('COMMIT;\n');
out.end();
await once(out, 'finish');
console.log(`Exported ${manifest.count} rows to data/puzzles.sql; database not modified.`);
