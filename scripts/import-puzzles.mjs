import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createInterface } from 'node:readline';
import { createZstdDecompress } from 'node:zlib';
import { Chess } from 'chess.js';
import { SOURCE, FILTERS, select, publish, verifyCatalog } from './puzzle-data.mjs';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(k); return i < 0 ? d : args[i + 1]; };
const dest = 'public/puzzle-data';
const sample = args.includes('--sample');
const check = args.includes('--verify');
const validate = x => { try {
    const c = new Chess(x.fen);
    if (!Array.isArray(x.moves) || x.moves.length < 2 || x.moves.length % 2)
        return false;
    for (const m of x.moves) {
        if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m) || c.isGameOver())
            return false;
        c.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });
    }
    return true;
}
catch {
    return false;
} };
if (check) {
    const m = verifyCatalog(dest, { expected: 100000, validate });
    console.log('Verified', m.count, 'unique legal imported puzzles', m.version);
}
else if (sample) {
    const rows = JSON.parse(readFileSync('fixtures/sample-puzzles.json', 'utf8')).map(x => ({ id: x.id, fen: x.fen, moves: x.moves.split(' '), rating: x.rating, rd: x.ratingDev, popularity: null, nbPlays: null, themes: x.themes, openingTags: [] }));
    const good = rows.filter(validate);
    if (!good.length)
        throw new Error('No valid sample puzzles');
    console.log('Published development sample:', publish(good, dest, { source: 'sample' }).count, 'of', rows.length);
}
else {
    const limit = Number(opt('--limit', '100000'));
    let file = opt('--file', 'data/puzzles.csv.zst');
    mkdirSync('data', { recursive: true });
    if (!existsSync(file) || args.includes('--refresh')) {
        if (args.includes('--file'))
            throw new Error('Local source file missing (or refresh not supported with --file)');
        console.log('Downloading public CC0 data...');
        const res = await fetch(SOURCE, { signal: AbortSignal.timeout(15 * 60 * 1000) });
        if (!res.ok || !res.body)
            throw new Error(`Download failed ${res.status}`);
        await pipeline(Readable.fromWeb(res.body), createWriteStream(file + '.part'));
        renameSync(file + '.part', file);
    }
    const hash = createHash('sha256');
    for await (const c of createReadStream(file))
        hash.update(c);
    const sourceSha256 = hash.digest('hex');
    const lines = async function* () { const raw = createReadStream(file); const input = file.endsWith('.zst') ? raw.pipe(createZstdDecompress()) : raw; if (input !== raw)
        raw.on('error', e => input.destroy(e)); const rl = createInterface({ input, crlfDelay: Infinity }); try {
        for await (const line of rl)
            yield line;
    }
    finally {
        rl.close();
        input.destroy();
        raw.destroy();
    } };
    const result = await select(lines, { limit, validate, log: console.log });
    const m = publish(result.rows, dest, { source: 'imported', eligible: result.eligible, filters: FILTERS, sourceSha256 });
    verifyCatalog(dest, { expected: limit, validate: () => true });
    console.log(JSON.stringify({ count: m.count, eligible: m.eligible, version: m.version, bands: m.bands, themes: m.themes }, null, 2));
}
