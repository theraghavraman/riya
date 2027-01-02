// Real Chromium acceptance on the exported site, including a prefixed repository URL.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { Chess } from 'chess.js';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
async function preferFlat(context){await context.addInitScript(key=>{try{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({boardView:'2d'}));}catch{}},`chess-platform:${process.env.NEXT_PUBLIC_BASE_PATH||'/'}:preferences-v1`);}
const port = 4174, base = process.env.NEXT_PUBLIC_BASE_PATH ?? '', site = `http://127.0.0.1:${port}${base}`;
const manifest = JSON.parse(readFileSync('out/puzzle-data/manifest.json', 'utf8'));
assert.equal(manifest.count, 100000);
assert.equal(manifest.source, 'imported');
const catalog = new Map();
for (const s of manifest.shards)
    for (const p of JSON.parse(readFileSync(`out/puzzle-data/${s.file}`, 'utf8')))
        catalog.set(p.id, p);
const server = spawn(process.execPath, ['scripts/serve-static.mjs'], { env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'inherit'] });
let browser;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const play = (c, m) => c.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });
const selector = '[data-testid^="puzzle-"][data-fen]';
const progressKey = `chess-platform:${base || '/'}:puzzle-progress-v1`;
try {
    let ready = false;
    for (let i = 0; i < 100; i++) {
        try {
            if ((await fetch(`${site}/`)).ok) {
                ready = true;
                break;
            }
        }
        catch { }
        await sleep(100);
    }
    assert.ok(ready);
    browser = await chromium.launch();
    const context = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
    await preferFlat(context);const page = await context.newPage();
    page.setDefaultTimeout(30000);
    const errors = [], failed = [];
    const observe = p => { p.on('pageerror', e => errors.push(e.message)); p.on('response', r => { if (r.url().startsWith(site) && r.status() >= 400)
        failed.push(r.url()); }); };
    observe(page);
    const board = page.locator(selector);
    const id = async () => { await board.waitFor(); return (await board.getAttribute('data-testid')).slice(7); };
    const waitFen = async (fen) => page.waitForFunction(({ selector, fen }) => document.querySelector(selector)?.getAttribute('data-fen') === fen, { selector, fen });
    const get = async () => { const p = catalog.get(await id()); assert.ok(p); const c = new Chess(p.fen); play(c, p.moves[0]); await waitFen(c.fen()); await page.getByText(/Find the best move for/).waitFor(); return { p, c }; };
    const clickMove = async (m) => { const b = await board.boundingBox(); assert.ok(b); const white = (await board.getAttribute('data-orientation')) === 'white'; const xy = s => { const file = s.charCodeAt(0) - 97, rank = Number(s[1]) - 1; return { x: b.x + (white ? file + .5 : 7.5 - file) * b.width / 8, y: b.y + (white ? 7.5 - rank : rank + .5) * b.height / 8 }; }; for (const s of [m.slice(0, 2), m.slice(2, 4)]) {
        const q = xy(s);
        await page.mouse.click(q.x, q.y);
    } if (m[4])
        await page.getByRole('button', { name: { q: 'Queen', n: 'Knight', r: 'Rook', b: 'Bishop' }[m[4]], exact: true }).click(); };
    const saved = () => page.evaluate(k => JSON.parse(localStorage.getItem(k) ?? 'null'), progressKey);
    await page.goto(`${site}/puzzles/`);
    await page.getByText('100,000 imported puzzles', { exact: true }).waitFor();
    const first = await get();
    for (let i = 1; i < first.p.moves.length; i += 2) {
        await clickMove(first.p.moves[i]);
        play(first.c, first.p.moves[i]);
        if (first.c.isCheckmate() || i === first.p.moves.length - 1)
            break;
        play(first.c, first.p.moves[i + 1]);
        await waitFen(first.c.fen());
        await page.getByText('Correct. Keep going.', { exact: true }).waitFor();
    }
    await page.getByText('Solved!', { exact: true }).waitFor();
    await page.getByTestId('attempt-feedback').getByText('First attempt correct', { exact: true }).waitFor();
    assert.equal((await saved()).totals.solved, 1);
    assert.ok((await saved()).rating.rating > 1500);
    await page.getByRole('button', { name: 'Next puzzle', exact: true }).click();
    const second = await get();
    assert.notEqual(second.p.id, first.p.id);
    await page.getByRole('button', { name: 'Hint', exact: true }).click();
    await page.getByText('First attempt missed', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Solution', exact: true }).click();
    await page.getByText('That was the solution.', { exact: true }).waitFor();
    assert.equal((await saved()).totals.rated, 2);
    assert.equal((await saved()).totals.solved, 1);
    const afterMiss = await saved();
    await page.getByRole('button', { name: 'Retry', exact: true }).click();
    await waitFen(second.c.fen());
    await page.getByText(/Find the best move for/).waitFor();
    // A clean retry: the board describes this try, the first-attempt panel and rating stay with the first try.
    const retry = new Chess(second.c.fen());
    for (let i = 1; i < second.p.moves.length; i += 2) {
        await clickMove(second.p.moves[i]);
        play(retry, second.p.moves[i]);
        if (retry.isCheckmate() || i === second.p.moves.length - 1)
            break;
        play(retry, second.p.moves[i + 1]);
        await waitFen(retry.fen());
        await page.getByText('Correct. Keep going.', { exact: true }).waitFor();
    }
    await page.getByText('Solved on retry', { exact: true }).waitFor();
    assert.equal(await page.getByText('Solved, with some help.', { exact: true }).count(), 0);
    await page.getByTestId('attempt-feedback').getByText('First attempt missed', { exact: true }).waitFor();
    const afterRetry = await saved();
    assert.deepEqual(afterRetry.rating, afterMiss.rating);
    assert.deepEqual(afterRetry.totals, afterMiss.totals);
    assert.equal(afterRetry.attempts.length, afterMiss.attempts.length);
    await page.getByRole('button', { name: 'Retry', exact: true }).click();
    await waitFen(second.c.fen());
    await page.getByText(/Find the best move for/).waitFor();
    await page.getByRole('button', { name: 'Hint', exact: true }).click();
    assert.equal((await saved()).totals.rated, 2);
    await page.goto(`${site}/puzzles/stats/`);
    await page.getByText('Rated attempts: 2', { exact: false }).waitFor();
    await page.reload();
    await page.getByText('Rated attempts: 2', { exact: false }).waitFor();
    console.log('PASS rated solutions, hints, retries, first-attempt rating and persisted statistics');
    await page.goto(`${site}/puzzles/daily/`);
    const day = await get();
    await page.reload();
    const same = await get();
    assert.equal(day.p.id, same.p.id);
    const rating = (await saved()).rating.rating;
    await page.getByRole('button', { name: 'Solution', exact: true }).click();
    await page.getByText('That was the solution.', { exact: true }).waitFor();
    assert.equal((await saved()).rating.rating, rating);
    assert.equal((await saved()).dailyDays.length, 1);
    console.log('PASS deterministic daily puzzle and unrated result');
    await page.goto(`${site}/puzzles/themes/`);
    await get();
    const select = page.getByLabel('Theme', { exact: true });
    const theme = await select.locator('option:not([disabled])').nth(1).getAttribute('value');
    assert.ok(theme);
    await select.selectOption(theme);
    await page.waitForFunction(({ selector, ids }) => { const id = document.querySelector(selector)?.getAttribute('data-testid')?.slice(7); return ids.includes(id); }, { selector, ids: [...catalog.values()].filter(x => x.themes.includes(theme)).map(x => x.id) });
    const themed = await get();
    assert.ok(themed.p.themes.includes(theme));
    console.log('PASS theme filtering');
    await page.goto(`${site}/puzzles/sprint/`);
    await page.getByRole('radio', { name: /Survival/ }).check();
    await page.getByRole('button', { name: 'Start sprint', exact: true }).click();
    let mistakes = 0;
    for (let n = 0; n < 15 && mistakes < 3; n++) {
        const { p, c } = await get();
        const alternative = c.moves({ verbose: true }).find(m => { const u = m.from + m.to + (m.promotion ?? ''); if (u === p.moves[1])
            return false; const clone = new Chess(c.fen()); play(clone, u); return !clone.isCheckmate(); });
        if (alternative) {
            await clickMove(alternative.from + alternative.to + (alternative.promotion ?? ''));
            mistakes++;
        }
        else {
            for (let i = 1; i < p.moves.length; i += 2) {
                await clickMove(p.moves[i]);
                play(c, p.moves[i]);
                if (c.isCheckmate() || i === p.moves.length - 1)
                    break;
                play(c, p.moves[i + 1]);
                await waitFen(c.fen());
                await page.getByText('Correct. Keep going.', { exact: true }).waitFor();
            }
        }
        if (mistakes < 3)
            await page.waitForFunction(({ selector, id }) => { const b = document.querySelector(selector); return b && b.getAttribute('data-testid') !== `puzzle-${id}`; }, { selector, id: p.id });
    }
    assert.equal(mistakes, 3);
    await page.getByRole('heading', { name: 'Run finished' }).waitFor();
    assert.equal((await saved()).runs.find(r => r.mode === 'survival').mistakes, 3);
    await page.reload();
    await page.getByRole('radio', { name: /Survival/ }).check();
    assert.equal(await page.getByRole('row').count(), 2);
    console.log('PASS survival three lives and persistent local leaderboard');
    const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await preferFlat(mobile);const mp = await mobile.newPage();
    observe(mp);
    await mp.goto(`${site}/puzzles/`);
    await mp.locator(selector).waitFor();
    assert.ok(await mp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2));
    console.log('PASS responsive puzzle board');
    assert.deepEqual(errors, []);
    assert.deepEqual(failed, []);
    console.log('PASS exported puzzle browser acceptance');
}
finally {
    if (browser)
        await browser.close();
    server.kill();
    if (server.exitCode === null && server.signalCode === null)
        await once(server, 'exit').catch(() => { });
}
