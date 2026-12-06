import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync, readFileSync, rmSync, renameSync } from 'node:fs';
import { join } from 'node:path';
export const SOURCE = 'https://database.lichess.org/lichess_db_puzzle.csv.zst';
export const FILTERS = { minPlays: 500, minPopularity: 80, minRating: 400, maxRating: 3000 };
const MOTIFS = 'mateIn1 mateIn2 mateIn3 mateIn4 mateIn5 smotheredMate backRankMate doubleCheck skewer pin fork discoveredAttack deflection attraction capturingDefender intermezzo trappedPiece sacrifice quietMove defensiveMove zugzwang promotion hangingPiece pawnEndgame rookEndgame endgame kingsideAttack'.split(' ');
export const bandOf = r => Math.min(2900, Math.floor(r / 100) * 100);
const words = s => [...new Set(s.trim().split(/\s+/).filter(Boolean))];
// Source fields contain no multiline text. Handles standard CSV escaping.
export function csv(line) { const out = []; let s = '', q = false; for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
        if (q && line[i + 1] === '"') {
            s += '"';
            i++;
        }
        else
            q = !q;
    }
    else if (c === ',' && !q) {
        out.push(s);
        s = '';
    }
    else
        s += c;
} if (q)
    throw new Error('Unclosed CSV quote'); out.push(s); return out; }
const required = ['PuzzleId', 'FEN', 'Moves', 'Rating', 'RatingDeviation', 'Popularity', 'NbPlays', 'Themes', 'OpeningTags'];
export async function* candidates(lines, filters = FILTERS) {
    let header;
    for await (const line of lines) {
        if (!line.trim())
            continue;
        const f = csv(line);
        if (!header) {
            header = Object.fromEntries(f.map((x, i) => [x.replace(/^\uFEFF/, '').trim(), i]));
            for (const k of required)
                if (header[k] === undefined)
                    throw new Error(`Missing CSV field ${k}`);
            continue;
        }
        if (f.length !== Object.keys(header).length)
            continue;
        const get = k => f[header[k]] ?? '';
        const rating = Number(get('Rating')), rd = Number(get('RatingDeviation')), popularity = Number(get('Popularity')), nbPlays = Number(get('NbPlays'));
        const id = get('PuzzleId'), fen = get('FEN'); // repeated UCI moves must remain in order
        const sequence = get('Moves').trim().split(/\s+/);
        if (!['Rating', 'RatingDeviation', 'Popularity', 'NbPlays'].every(k => /^[-]?\d+$/.test(get(k))) || !Number.isInteger(rating) || rating < filters.minRating || rating > filters.maxRating || rd < 1 || rd > 350 || popularity < filters.minPopularity || popularity > 100 || nbPlays < filters.minPlays || !/^[A-Za-z0-9]{5,10}$/.test(id) || fen.split(' ').length !== 6 || sequence.length < 2 || sequence.length % 2 || !sequence.every(m => /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m)))
            continue;
        const themes = words(get('Themes'));
        yield { id, fen, moves: sequence, rating, rd, popularity, nbPlays, themes, openingTags: words(get('OpeningTags')), motif: MOTIFS.find(t => themes.includes(t)) ?? 'other' };
    }
    if (!header)
        throw new Error('Empty puzzle CSV');
}
// Equal water-filled quotas, with deterministic redistribution for sparse groups.
export function quotas(counts, total) { const q = counts.map(() => 0); let left = Math.min(total, counts.reduce((a, b) => a + b, 0)); let open = counts.map((_, i) => i).filter(i => counts[i]); while (left && open.length) {
    const share = Math.floor(left / open.length);
    const small = open.filter(i => counts[i] <= share);
    if (!small.length) {
        open.forEach((i, j) => q[i] = share + (j < left % open.length ? 1 : 0));
        break;
    }
    for (const i of small) {
        q[i] = counts[i];
        left -= q[i];
    }
    open = open.filter(i => !small.includes(i));
} return q; }
const cmp = (a, b) => a.popularity - b.popularity || a.nbPlays - b.nbPlays || b.id.localeCompare(a.id, 'en');
class Heap {
    constructor(cap) { this.cap = cap; this.a = []; }
    wants(x) { return this.cap > 0 && (this.a.length < this.cap || cmp(x, this.a[0]) > 0); }
    push(x) { if (!this.wants(x))
        return; const a = this.a; if (a.length < this.cap) {
        a.push(x);
        for (let i = a.length - 1; i > 0;) {
            const p = (i - 1) >> 1;
            if (cmp(a[p], a[i]) <= 0)
                break;
            [a[p], a[i]] = [a[i], a[p]];
            i = p;
        }
    }
    else {
        a[0] = x;
        for (let i = 0;;) {
            let m = i, l = i * 2 + 1, r = l + 1;
            if (l < a.length && cmp(a[l], a[m]) < 0)
                m = l;
            if (r < a.length && cmp(a[r], a[m]) < 0)
                m = r;
            if (m === i)
                break;
            [a[m], a[i]] = [a[i], a[m]];
            i = m;
        }
    } }
}
export async function select(makeLines, { limit = 100000, filters = FILTERS, validate = () => true, log = () => { } } = {}) {
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100000)
        throw new Error('Invalid limit');
    const groups = new Map();
    let seen = new Set();
    const key = x => `${bandOf(x.rating)}:${x.motif}`;
    for await (const x of candidates(makeLines(), filters)) {
        if (seen.has(x.id))
            continue;
        seen.add(x.id);
        const k = key(x);
        groups.set(k, (groups.get(k) ?? 0) + 1);
    }
    const eligible = seen.size;
    if (eligible < limit)
        throw new Error(`Only ${eligible} eligible unique puzzles; need ${limit}. No filters silently relaxed.`);
    const bands = [...new Set([...groups.keys()].map(k => Number(k.split(':')[0])))].sort((a, b) => a - b);
    const keys = bands.map(b => [...groups.keys()].filter(k => k.startsWith(`${b}:`)).sort());
    const bq = quotas(keys.map(ks => ks.reduce((s, k) => s + groups.get(k), 0)), limit);
    const heaps = new Map();
    keys.forEach((ks, i) => { const q = quotas(ks.map(k => groups.get(k)), bq[i]); ks.forEach((k, j) => heaps.set(k, new Heap(q[j]))); });
    log(`Eligible unique: ${eligible}; validating top candidates in second pass`);
    seen = new Set();
    let rejected = 0;
    for await (const x of candidates(makeLines(), filters)) {
        if (seen.has(x.id))
            continue;
        seen.add(x.id);
        const h = heaps.get(key(x));
        if (h?.wants(x)) {
            if (validate(x))
                h.push(x);
            else
                rejected++;
        }
    }
    const rows = [...heaps.values()].flatMap(h => h.a).sort((a, b) => a.rating - b.rating || a.id.localeCompare(b.id, 'en')).map(({ motif, ...x }) => x);
    if (rows.length !== limit)
        throw new Error(`Only ${rows.length} valid selected puzzles of ${limit}; ${rejected} invalid candidate lines. Import stopped.`);
    return { rows, eligible, rejected };
}
export function publish(rows, dest, { source = 'imported', eligible = rows.length, filters = null, sourceSha256 = null, shardSize = 400 } = {}) {
    if (!rows.length || new Set(rows.map(x => x.id)).size !== rows.length)
        throw new Error('Empty or duplicate puzzle catalog');
    const version = createHash('sha256').update(JSON.stringify(rows)).digest('hex').slice(0, 16);
    const temp = dest + '.tmp';
    rmSync(temp, { recursive: true, force: true });
    mkdirSync(temp, { recursive: true });
    const shards = [], themes = {}, bands = {};
    let start = 0;
    for (const band of [...new Set(rows.map(x => bandOf(x.rating)))].sort((a, b) => a - b)) {
        const group = rows.filter(x => bandOf(x.rating) === band);
        bands[band] = group.length;
        for (let i = 0; i < group.length; i += shardSize) {
            const data = group.slice(i, i + shardSize), counts = {};
            for (const row of data)
                for (const theme of row.themes) {
                    counts[theme] = (counts[theme] ?? 0) + 1;
                    themes[theme] = (themes[theme] ?? 0) + 1;
                }
            const body = JSON.stringify(data);
            const sha256 = createHash('sha256').update(body).digest('hex');
            const file = `${version}-${band}-${i / shardSize}.json`;
            writeFileSync(join(temp, file), body);
            shards.push({ file, count: data.length, band, offset: start, themes: counts, sha256 });
            start += data.length;
        }
    }
    const manifest = { schema: 1, version, source, count: rows.length, eligible, filters, sourceSha256, bands, themes, shards };
    writeFileSync(join(temp, 'manifest.json'), JSON.stringify(manifest, null, 2));
    rmSync(dest, { recursive: true, force: true });
    renameSync(temp, dest);
    return manifest;
}
export function verifyCatalog(dir, { expected = 100000, requireImported = true, validate = () => true } = {}) {
    const m = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
    if (m.schema !== 1 || (requireImported && m.source !== 'imported') || m.count !== expected)
        throw new Error(`Expected ${expected} ${requireImported ? 'imported ' : ''}puzzles, found ${m.count} (${m.source})`);
    const seen = new Set();
    let count = 0;
    const themeCounts = {}, bandCounts = {};
    for (const s of m.shards) {
        if (!/^[a-f0-9]{16}-\d+-\d+\.json$/.test(s.file) || s.offset !== count)
            throw new Error('Invalid shard path/offset');
        const bytes = readFileSync(join(dir, s.file));
        if (createHash('sha256').update(bytes).digest('hex') !== s.sha256)
            throw new Error(`Hash mismatch ${s.file}`);
        const rows = JSON.parse(bytes);
        if (rows.length !== s.count)
            throw new Error('Shard count mismatch');
        const local = {};
        for (const x of rows) {
            if (seen.has(x.id) || bandOf(x.rating) !== s.band || !validate(x))
                throw new Error(`Invalid puzzle ${x.id}`);
            if (requireImported && (!(x.nbPlays >= 500) || !(x.popularity >= 80) || x.rating < 400 || x.rating > 3000))
                throw new Error('Quality filter failed');
            seen.add(x.id);
            count++;
            bandCounts[s.band] = (bandCounts[s.band] ?? 0) + 1;
            for (const t of x.themes) {
                local[t] = (local[t] ?? 0) + 1;
                themeCounts[t] = (themeCounts[t] ?? 0) + 1;
            }
        }
        if (JSON.stringify(local) !== JSON.stringify(s.themes))
            throw new Error('Shard theme counts mismatch');
    }
    const equal = (a, b) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());
    if (count !== expected || !equal(themeCounts, m.themes) || !equal(bandCounts, m.bands))
        throw new Error('Manifest totals mismatch');
    return m;
}
