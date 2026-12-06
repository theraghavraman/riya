import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, readFileSync, statSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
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
    // The upstream file is written by pzstd: a skippable frame followed by many
    // independent zstd frames. Some Node releases (e.g. 22.x) stop after the first
    // frame and yield no data, so prefer the zstd CLI and fall back to zlib.
    const hasZstdCli = file.endsWith('.zst') && spawnSync('zstd', ['--version'], { stdio: 'ignore' }).status === 0;
    const lines = async function* () {
        if (hasZstdCli) {
            const child = spawn('zstd', ['-dc', '--', file], { stdio: ['ignore', 'pipe', 'inherit'] });
            const exited = new Promise((ok, fail) => { child.on('error', fail); child.on('close', code => ok(code)); });
            const rl = createInterface({ input: child.stdout, crlfDelay: Infinity });
            let n = 0;
            try {
                for await (const line of rl) {
                    n++;
                    yield line;
                }
            }
            finally {
                rl.close();
                if (child.exitCode === null)
                    child.kill();
            }
            const code = await exited;
            if (code !== 0)
                throw new Error(`zstd -dc exited with code ${code} after ${n} lines`);
            return;
        }
        const raw = createReadStream(file); const input = file.endsWith('.zst') ? raw.pipe(createZstdDecompress()) : raw; if (input !== raw)
            raw.on('error', e => input.destroy(e)); const rl = createInterface({ input, crlfDelay: Infinity }); let n = 0; try {
            for await (const line of rl) {
                n++;
                yield line;
            }
        }
        finally {
            rl.close();
            input.destroy();
            raw.destroy();
        }
        if (!n && statSync(file).size > 0)
            throw new Error(`Decompressing ${file} produced no data. Install the zstd command-line tool and retry.`);
    };
    console.log(`Decompressing with ${hasZstdCli ? 'zstd CLI' : 'Node zlib'}`);
    const result = await select(lines, { limit, validate, log: console.log });
    const m = publish(result.rows, dest, { source: 'imported', eligible: result.eligible, filters: FILTERS, sourceSha256 });
    verifyCatalog(dest, { expected: limit, validate: () => true });
    console.log(JSON.stringify({ count: m.count, eligible: m.eligible, version: m.version, bands: m.bands, themes: m.themes }, null, 2));
}
