// Real-browser acceptance for v0.11: coach help (hint, threat, eval bar), the game report with
// rating, move announcements and speech, right-click drawing (2D and 3D), My games filters and
// accuracy, profile insights, bot-rating suggestions, share links and position images.
// Run after `npm run build`.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { pathToFileURL } from 'node:url';
import { existsSync, readFileSync } from 'node:fs';
if (existsSync('.env')) process.loadEnvFile('.env');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const port = 4191, base = process.env.NEXT_PUBLIC_BASE_PATH ?? '', origin = `http://127.0.0.1:${port}`, site = origin + base;
const prefKey = `chess-platform:${base || '/'}:preferences-v1`;
const server = spawn(process.execPath, ['scripts/serve-static.mjs'], { env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'inherit'] });
const delay = ms => new Promise(r => setTimeout(r, ms));
let browser;
try {
  let ready = false;
  for (let i = 0; i < 100; i++) { try { if ((await fetch(site + '/')).ok) { ready = true; break; } } catch {} await delay(100); }
  assert.ok(ready);
  browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 1000 }, acceptDownloads: true });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
  await ctx.addInitScript(([key]) => {
    try { if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ boardView: '2d', speakMoves: true })); } catch {}
    // Record speech instead of talking.
    window.__spoken = [];
    try {
      Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { speak: u => window.__spoken.push(u.text), cancel() {}, getVoices: () => [] } });
      window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
    } catch {}
  }, [prefKey]);
  const p = await ctx.newPage(); p.setDefaultTimeout(60000);
  const errors = [], failed = [];
  p.on('pageerror', e => errors.push(e.message));
  p.on('response', r => { if (r.url().startsWith(origin) && r.status() >= 400) failed.push(`${r.status()} ${r.url()}`); });

  // ---- Game 1 against Tumble, with help -------------------------------------------------------
  async function startGame() {
    await p.goto(`${site}/play/bot/?bot=tumble`, { waitUntil: 'networkidle' });
    await p.waitForFunction(() => document.querySelector('[role="radio"][aria-checked="true"]')?.textContent.includes('Tumble'));
    await p.getByText('White', { exact: true }).click();
    await p.getByText('No clock', { exact: true }).click();
    await p.getByRole('button', { name: 'Play Tumble', exact: true }).filter({ visible: true }).click();
    await p.getByTestId('bot-game').waitFor();
    await p.getByText('Your move.', { exact: true }).waitFor();
  }
  const board = () => p.getByTestId('bot-game');
  const center = async (loc, sq, flipped = false) => { const b = await loc.boundingBox(); const f = sq.charCodeAt(0) - 97, r = Number(sq[1]); const col = flipped ? 7 - f : f, row = flipped ? r - 1 : 8 - r; return { x: b.x + (col + 0.5) * b.width / 8, y: b.y + (row + 0.5) * b.height / 8 }; };
  const click = async sq => { const c = await center(board(), sq); await p.mouse.click(c.x, c.y); };
  // Plays a move by clicking; tries once more if the first click landed before the board was ready.
  const play = async (from, to, ply) => {
    await click(from); await click(to);
    try { await p.locator(`[data-ply="${ply}"]`).waitFor({ timeout: 4000 }); return; } catch { /* retry by dragging */ }
    const a = await center(board(), from), b = await center(board(), to);
    await p.mouse.move(a.x, a.y); await p.mouse.down(); await p.mouse.move(b.x, b.y, { steps: 10 }); await p.mouse.up();
    await p.locator(`[data-ply="${ply}"]`).waitFor({ timeout: 10000 });
  };

  await startGame();
  await play('e2', 'e4', 1);
  await p.locator('[data-ply="2"]').waitFor();
  await p.getByText('Your move.', { exact: true }).waitFor();
  await p.waitForFunction(() => /^Tumble played .+\.$/.test(document.querySelector('[data-testid="move-announcer"]')?.textContent ?? ''));
  const spoken = await p.evaluate(() => window.__spoken);
  assert.equal(spoken[0], 'pawn to e4');
  assert.match(spoken[1], /^Tumble: /);
  console.log(`PASS move announcer and speech (${spoken.join(' | ')})`);

  // Right-click drawing on the 2D board: a green arrow, a red ring (shift), cleared by a left click.
  const e2 = await center(board(), 'e2'), e4 = await center(board(), 'e4'), d5 = await center(board(), 'd5');
  await p.mouse.move(e2.x, e2.y); await p.mouse.down({ button: 'right' }); await p.mouse.move(e4.x, e4.y, { steps: 6 }); await p.mouse.up({ button: 'right' });
  await p.locator('[data-testid="drawn-arrows"] path[fill="#3e9a52"]').waitFor();
  await p.keyboard.down('Shift'); await p.mouse.click(d5.x, d5.y, { button: 'right' }); await p.keyboard.up('Shift');
  await p.locator('[data-testid="drawn-arrows"] circle[stroke="#d64545"]').waitFor();
  await p.mouse.click(d5.x, d5.y);
  await p.locator('[data-testid="drawn-arrows"]').waitFor({ state: 'detached' });
  console.log('PASS right-click arrows and rings on the 2D board, cleared by a left click');

  // Coach: hint draws a purple arrow and names the move; threat shows the opponent's idea in red.
  await p.getByRole('button', { name: 'Hint', exact: true }).click();
  await p.getByText(/^Hint: \S+ \(.+\)\.$/).waitFor();
  await p.locator('[data-testid="analysis-arrows"] g[fill="#7542b2"]').waitFor();
  await p.getByRole('button', { name: 'Threat', exact: true }).click();
  await p.getByText(/threatens|No big threat/).waitFor();
  await p.locator('[data-testid="analysis-arrows"] g[fill="#d64545"]').waitFor();
  await p.getByRole('button', { name: 'Eval bar', exact: true }).click();
  assert.equal(await p.getByRole('button', { name: 'Eval bar', exact: true }).getAttribute('aria-pressed'), 'true');
  await p.waitForFunction(() => document.querySelector('[data-testid="eval-bar"]')?.getAttribute('aria-valuetext') !== 'not analysed');
  console.log('PASS coach hint, threat and live eval bar');

  await p.getByRole('button', { name: 'Resign', exact: true }).click();
  await p.getByRole('button', { name: 'Resign game', exact: true }).click();
  const dialog = p.getByRole('dialog');
  await dialog.getByTestId('rating-line').filter({ hasText: 'Unrated (help used)' }).waitFor();
  await dialog.getByTestId('quick-review').waitFor({ timeout: 90000 });
  const you = Number(await dialog.getByTestId('quick-accuracy-you').getAttribute('data-value'));
  assert.ok(you >= 0 && you <= 100, `accuracy ${you}`);
  console.log(`PASS game report: assisted game unrated, quick review accuracy ${you}`);

  // ---- Game 2, unassisted: it counts -------------------------------------------------------------
  await dialog.getByRole('button', { name: 'Play Tumble again' }).click();
  await p.getByText('Your move.', { exact: true }).waitFor();
  await play('d2', 'd4', 1);
  await p.locator('[data-ply="2"]').waitFor();
  await p.getByText('Your move.', { exact: true }).waitFor();
  await p.getByRole('button', { name: 'Resign', exact: true }).click();
  await p.getByRole('button', { name: 'Resign game', exact: true }).click();
  const line = await p.getByRole('dialog').getByTestId('rating-line').innerText();
  assert.match(line, /^\d{3,4}\? \(−\d+\)$/, line);
  await p.getByRole('dialog').getByTestId('quick-review').waitFor({ timeout: 90000 });
  // Closing the dialog keeps the report in the side panel.
  await p.getByRole('dialog').getByRole('button', { name: 'Review the moves' }).click();
  await p.getByRole('complementary', { name: 'Game panel' }).getByTestId('quick-review').waitFor();
  console.log(`PASS unassisted loss is rated: ${line}`);

  // ---- Bot setup suggests a fair match ------------------------------------------------------------
  await p.goto(`${site}/play/bot/`, { waitUntil: 'networkidle' });
  await p.getByTestId('bot-rating-line').filter({ hasText: /Your bot rating: \d+\?/ }).waitFor();
  console.log(`PASS bot setup: ${(await p.getByTestId('bot-rating-line').innerText()).trim()}`);

  // ---- My games: opening, accuracy, filters ---------------------------------------------------------
  await p.goto(`${site}/games/`, { waitUntil: 'networkidle' });
  const table = p.getByTestId('bot-games-table');
  await table.getByRole('row').filter({ hasText: 'Tumble' }).first().waitFor();
  assert.equal(await table.getByRole('row').filter({ hasText: 'Tumble' }).count(), 2);
  assert.equal(await table.getByTestId('accuracy-cell').filter({ hasText: /^\d+\.\d$/ }).count(), 2);
  await p.getByLabel('Your colour').selectOption('b');
  await p.getByText('No games match these filters.').waitFor();
  assert.equal(await p.getByTestId('games-count').innerText().then(t => t.replace(/\s+/g, ' ').trim()), '0 of 2 games Clear');
  await p.getByRole('button', { name: 'Clear', exact: true }).click();
  // Search by the first game's opening (the bots' replies vary, so read it from the table).
  const openings = await table.locator('tbody tr td:nth-child(3)').allInnerTexts();
  assert.equal(openings.length, 2);
  const query = openings[0].trim();
  assert.ok(query && query !== '—', `opening named: ${openings.join(' / ')}`);
  const expected = openings.filter(o => o.toLowerCase().includes(query.toLowerCase())).length;
  await p.getByLabel('Opening').fill(query.toUpperCase());
  await p.getByTestId('games-count').filter({ hasText: `${expected} of 2 games` }).waitFor();
  await p.getByLabel('Opening').fill('no such opening');
  await p.getByText('No games match these filters.').waitFor();
  await p.getByLabel('Opening').fill('');
  await p.getByLabel('Result').selectOption('loss');
  await p.getByTestId('games-count').filter({ hasText: '2 of 2 games' }).waitFor();
  console.log('PASS My games: opening and accuracy columns, colour/opening/result filters');

  // ---- Profile insights --------------------------------------------------------------------------
  await p.goto(`${site}/profile/`, { waitUntil: 'networkidle' });
  await p.getByTestId('insights').waitFor();
  assert.match(await p.getByText('Bot rating', { exact: true }).first().locator('..').innerText(), /\d{3,4}\?/);
  await p.getByTestId('accuracy-chart').waitFor();
  assert.ok(await p.getByTestId('opening-table').getByRole('row').count() >= 3);
  await p.getByText(/Suggested next opponent:/).waitFor();
  console.log('PASS profile: rating tile, accuracy trend, results by opening, suggested opponent');

  // ---- Share link and image from the analysis board --------------------------------------------------
  await p.goto(`${site}/games/`, { waitUntil: 'networkidle' });
  await p.getByRole('link', { name: 'Analyze' }).first().click();
  await p.getByTestId('analysis-board').waitFor();
  await p.locator('[data-ply="2"]').first().waitFor();
  await p.getByRole('button', { name: 'Copy share link' }).click();
  await p.getByText(/^Link copied/).waitFor();
  const url = await p.evaluate(() => navigator.clipboard.readText());
  assert.match(url, new RegExp(`^${site.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/analysis/#g=z[A-Za-z0-9_-]+$`));
  const [download] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Save image' }).click()]);
  assert.match(download.suggestedFilename(), /^riya-position-\d{4}-\d{2}-\d{2}\.png$/);
  const png = readFileSync(await download.path());
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal(png.readUInt32BE(16), 800); assert.equal(png.readUInt32BE(20), 844);
  // Opened fresh, the link loads the same game.
  const q = await ctx.newPage(); q.on('pageerror', e => errors.push(e.message));
  await q.goto(url, { waitUntil: 'networkidle' });
  await q.locator('[data-ply="2"]').first().waitFor();
  assert.equal(await q.locator('[data-ply="1"]').first().innerText(), await p.locator('[data-ply="1"]').first().innerText());
  await q.close();
  console.log(`PASS share link (${url.length} chars) opens the game; PNG image ${png.length} bytes, 800×844`);

  // ---- Right-click drawing on the 3D board -----------------------------------------------------------
  await p.evaluate(key => { const v = JSON.parse(localStorage.getItem(key) || '{}'); v.boardView = '3d'; localStorage.setItem(key, JSON.stringify(v)); }, prefKey);
  await p.goto(`${site}/analysis/`, { waitUntil: 'networkidle' });
  const sq = async name => { const b = await p.locator(`[data-testid="analysis-board"] [data-square="${name}"]`).first().boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  const g1 = await sq('g1'), f3 = await sq('f3');
  await p.mouse.move(g1.x, g1.y); await p.mouse.down({ button: 'right' }); await p.mouse.move(f3.x, f3.y, { steps: 6 }); await p.mouse.up({ button: 'right' });
  await p.locator('[data-testid="drawn-arrows"] [stroke="#3e9a52"], [data-testid="drawn-arrows"] [fill="#3e9a52"]').first().waitFor();
  const c4 = await sq('c4');
  await p.mouse.click(c4.x, c4.y, { button: 'right' });
  await p.locator('[data-testid="drawn-circles"] *').first().waitFor();
  console.log('PASS right-click arrows and rings on the 3D board');

  // ---- Settings exposes the speech toggle ----------------------------------------------------------
  await p.goto(`${site}/settings/`, { waitUntil: 'networkidle' });
  await p.getByText('Speak moves', { exact: true }).waitFor();

  assert.deepEqual(errors, []);
  assert.deepEqual(failed, []);
  console.log('PASS no page errors or failed requests');
} finally {
  await browser?.close();
  server.kill();
  await once(server, 'exit').catch(() => {});
}
