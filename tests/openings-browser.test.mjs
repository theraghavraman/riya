// Real-browser acceptance for the Opening library: browse families, search by name, ECO and
// moves, step through a line, practise it in the Opening trainer, open it in Analysis, and the
// explorer. Run after `npm run build`.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { pathToFileURL } from 'node:url';
import { existsSync } from 'node:fs';
if (existsSync('.env')) process.loadEnvFile('.env');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const port = 4193, base = process.env.NEXT_PUBLIC_BASE_PATH ?? '', origin = `http://127.0.0.1:${port}`, site = origin + base;
const prefKey = `chess-platform:${base || '/'}:preferences-v1`;
const server = spawn(process.execPath, ['scripts/serve-static.mjs'], { env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'inherit'] });
const delay = ms => new Promise(r => setTimeout(r, ms));
let browser;
try {
  let ready = false;
  for (let i = 0; i < 100; i++) { try { if ((await fetch(site + '/')).ok) { ready = true; break; } } catch {} await delay(100); }
  assert.ok(ready);
  browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
  await ctx.addInitScript(([key]) => { try { if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ boardView: '2d' })); } catch {} }, [prefKey]);
  const p = await ctx.newPage(); p.setDefaultTimeout(20000);
  const errors = [], failed = [];
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  p.on('response', r => { if (r.url().startsWith(origin) && r.status() >= 400) failed.push(`${r.status()} ${r.url()}`); });
  const detail = () => p.getByTestId('opening-detail');

  // ---- Browse by family ----------------------------------------------------------------------
  await p.goto(`${site}/learn/openings/`, { waitUntil: 'networkidle' });
  await p.getByRole('heading', { name: 'Opening library', level: 1 }).waitFor();
  assert.equal(await p.getByTestId('library-count').innerText(), '149 families · 3,865 openings');
  assert.equal(await p.locator('[data-family]').count(), 149);
  assert.equal(await p.getByRole('link', { name: 'Opening library' }).first().getAttribute('aria-current'), 'page');
  await p.locator('[data-family="sicilian-defence"]').click();
  assert.equal(await p.locator('[data-family="sicilian-defence"]').getAttribute('aria-expanded'), 'true');
  await p.locator('[data-opening="b90-sicilian-defence-najdorf-variation"]').click();
  await detail().filter({ hasText: 'Najdorf Variation' }).waitFor();
  assert.match(p.url(), /\?o=b90-sicilian-defence-najdorf-variation$/);
  assert.match(await detail().innerText(), /B90 · 10 MOVES/i);
  assert.equal(await p.getByTestId('library-board').getAttribute('data-orientation'), 'black', 'a defence opens from Black\'s side');
  const finalFen = await p.getByTestId('library-board').getAttribute('data-fen');
  await p.keyboard.press('ArrowLeft');
  assert.equal(await detail().locator('[aria-current="true"]').innerText(), '5.Nc3');
  await detail().getByRole('button', { name: 'Start', exact: true }).click();
  assert.match(await p.getByTestId('library-board').getAttribute('data-fen'), /^rnbqkbnr\/pppppppp/);
  await detail().getByRole('button', { name: 'Last move' }).click();
  assert.equal(await p.getByTestId('library-board').getAttribute('data-fen'), finalFen);
  console.log('PASS browse: 149 families, Najdorf detail from Black, stepping with keys and buttons');

  // ---- Search ------------------------------------------------------------------------------
  const search = p.getByLabel('Search', { exact: true });
  await search.fill('1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6');
  await p.getByTestId('library-results').locator('[data-opening]').first().filter({ hasText: 'Najdorf Variation' }).waitFor();
  await search.fill('C42');
  await p.getByTestId('library-results').waitFor();
  const ecos = await p.getByTestId('library-results').locator('[data-opening] span.w-10').allInnerTexts();
  assert.ok(ecos.length > 5 && ecos.every(e => e === 'C42'), ecos.join());
  await search.fill('grunfeld defense');
  await p.getByTestId('library-results').locator('[data-opening]').first().filter({ hasText: 'Grünfeld Defence' }).waitFor();
  await search.fill('');
  await p.getByRole('button', { name: '1.d4', exact: true }).click();
  assert.match(await p.getByTestId('library-count').innerText(), /^[\d,]+ openings$/);
  await p.getByRole('button', { name: 'All', exact: true }).click();
  console.log('PASS search by moves, ECO code and accent/spelling-insensitive name; first-move filter');

  // ---- Practise a line in the Opening trainer ---------------------------------------------------
  await p.goto(`${site}/learn/openings/?o=b90-sicilian-defence-najdorf-variation`, { waitUntil: 'networkidle' });
  await detail().getByRole('button', { name: 'Practise as Black' }).click();
  await p.waitForURL(/\/train\/openings\/\?line=lib-b90-sicilian-defence-najdorf-variation-b$/);
  await p.getByRole('heading', { name: 'Sicilian Defence: Najdorf Variation', level: 2 }).waitFor();
  await p.getByText('You play Black · Learn').waitFor();
  const lib = p.getByTestId('library-lines');
  await lib.getByRole('button', { name: /^Sicilian Defence: Najdorf Variation/ }).waitFor();
  // Play the line from the arrows: after 1.e4 (played for you), ...c5.
  const board = p.getByTestId('opening-board');
  await board.waitFor();
  await p.waitForFunction(() => document.querySelector('[data-testid="opening-board"]')?.getAttribute('data-fen')?.includes(' b '));
  await board.scrollIntoViewIfNeeded();
  const bb = await board.boundingBox();
  const sq = s => ({ x: bb.x + (7 - (s.charCodeAt(0) - 97) + 0.5) * bb.width / 8, y: bb.y + (Number(s[1]) - 0.5) * bb.height / 8 });
  for (const s of ['c7', 'c5']) { const c = sq(s); await p.mouse.click(c.x, c.y); }
  await p.getByText('c5 — correct.').waitFor();
  await lib.getByRole('button', { name: /Remove Sicilian Defence: Najdorf Variation/ }).click();
  await lib.waitFor({ state: 'detached' });
  console.log('PASS practise: the line joins your trainer lines, plays from Black, and can be removed');

  // ---- Open in Analysis, copy moves ---------------------------------------------------------------
  await p.goto(`${site}/learn/openings/?o=c42-petrovs-defence`, { waitUntil: 'networkidle' });
  await detail().getByRole('button', { name: 'Copy moves' }).click();
  assert.equal(await p.evaluate(() => navigator.clipboard.readText()), '1. e4 e5 2. Nf3 Nf6');
  await detail().getByRole('button', { name: 'Open in Analysis' }).click();
  await p.waitForURL(/\/analysis\/$/);
  await p.locator('[data-ply="4"]').first().waitFor();
  console.log('PASS copy moves and open in Analysis');

  // ---- Explorer --------------------------------------------------------------------------------
  await p.goto(`${site}/learn/openings/`, { waitUntil: 'networkidle' });
  await p.getByRole('button', { name: 'Explorer', exact: true }).click();
  assert.equal(await p.getByTestId('explorer-name').innerText(), 'Play a move to begin');
  assert.equal(await p.locator('[data-testid="explorer-moves"] [data-move]').first().getAttribute('data-move'), 'e2e4');
  for (const m of ['e2e4', 'c7c5']) await p.locator(`[data-move="${m}"]`).click();
  assert.equal(await p.getByTestId('explorer-name').innerText(), 'Sicilian Defence');
  // A move on the board, out of the book.
  const eb = await p.getByTestId('explorer-board').boundingBox();
  const at = s => ({ x: eb.x + (s.charCodeAt(0) - 96.5) * eb.width / 8, y: eb.y + (8.5 - Number(s[1])) * eb.height / 8 });
  for (const s of ['h2', 'h3']) { const c = at(s); await p.mouse.click(c.x, c.y); }
  await p.getByTestId('explorer-status').filter({ hasText: 'Out of the book' }).waitFor();
  assert.equal(await p.getByTestId('explorer-name').innerText(), 'Sicilian Defence', 'the last named position is kept');
  await p.getByText('No named line continues from this position.', { exact: false }).waitFor();
  assert.match(p.url(), /\?view=explore&m=e2e4\.c7c5\.h2h3$/);
  await p.reload({ waitUntil: 'networkidle' });
  assert.equal(await p.getByTestId('explorer-name').innerText(), 'Sicilian Defence', 'the link restores the moves');
  await p.getByRole('button', { name: 'Back one move' }).click();
  await p.getByRole('button', { name: 'Open in the library' }).click();
  await detail().filter({ hasText: 'Sicilian Defence' }).waitFor();
  console.log('PASS explorer: book moves, names, off-book moves, shareable link, back to the library');

  // ---- Phone layout ------------------------------------------------------------------------------
  const m = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const mp = await m.newPage(); mp.on('pageerror', e => errors.push(e.message));
  for (const url of ['/learn/openings/?o=b90-sicilian-defence-najdorf-variation', '/learn/openings/?view=explore&m=e2e4.e7e5']) {
    await mp.goto(site + url, { waitUntil: 'networkidle' });
    await mp.waitForTimeout(300);
    assert.deepEqual(await mp.evaluate(() => [document.documentElement.scrollWidth, innerWidth]), [390, 390], url);
  }
  await m.close();

  assert.deepEqual(errors, []);
  assert.deepEqual(failed, []);
  console.log('PASS phone layouts fit; no page errors or failed requests');
} finally {
  await browser?.close();
  server.kill();
  await once(server, 'exit').catch(() => {});
}
