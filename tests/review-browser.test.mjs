// Real-browser acceptance for Game Review (real engine): summary, classifications, coach,
// key moves, engine-line preview, retry with feedback, branching and 2D badge. Run after `npm run build`.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { pathToFileURL } from 'node:url';
import { existsSync } from 'node:fs';
if (existsSync('.env')) process.loadEnvFile('.env');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const port = 4183, base = process.env.NEXT_PUBLIC_BASE_PATH ?? '', site = `http://127.0.0.1:${port}${base}`;
const server = spawn(process.execPath, ['scripts/serve-static.mjs'], { env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'inherit'] });
const delay = ms => new Promise(r => setTimeout(r, ms));
const OPERA = '[White "Paul Morphy"]\n[Black "Duke Karl / Count Isouard"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0';
let browser;
try {
  let ready = false;
  for (let i = 0; i < 100; i++) { try { if ((await fetch(site + '/')).ok) { ready = true; break; } } catch {} await delay(100); }
  assert.ok(ready);
  browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
  const p = await ctx.newPage(); p.setDefaultTimeout(60000);
  const errors = []; p.on('pageerror', e => errors.push(e.message));
  const coach = () => p.getByTestId('coach');

  await p.goto(site + '/analysis/', { waitUntil: 'networkidle' });
  await p.getByLabel('Import PGN', { exact: true }).fill(OPERA);
  await p.getByRole('button', { name: 'Load PGN', exact: true }).click();
  await p.getByRole('heading', { name: 'Game Review', exact: true }).waitFor();
  await p.getByText('Paul Morphy vs Duke Karl / Count Isouard · 1-0').waitFor();
  await p.getByRole('radio', { name: /Standard/ }).click();
  await p.getByRole('button', { name: 'Start review', exact: true }).click();
  await p.getByText('Reviewing the game…').waitFor();
  await p.getByTestId('review-summary').waitFor({ timeout: 180000 });
  const acc = s => p.getByTestId(`accuracy-${s}`).getAttribute('data-value').then(Number);
  assert.ok(await acc('w') > await acc('b'), 'Morphy is more accurate');
  assert.match(await p.getByTestId('rating-w').innerText(), /^\d{3,4}$/);
  await p.getByText(/opened with the Philidor Defence/).waitFor();
  const counts = p.getByRole('list', { name: 'Move classifications' });
  assert.equal(await counts.locator('li').count(), 10);
  assert.equal((await counts.locator('li').first().innerText()).replace(/\s+/g, ' ').trim(), '!! Brilliant Brilliant 1 0');
  console.log('PASS summary: accuracy, rating, opening name and all ten classifications');

  // Step through key moments; the brilliant queen sacrifice is among them.
  const seen = [];
  for (let i = 0; i < 12; i++) {
    const next = p.getByRole('button', { name: 'Next key move ›', exact: true });
    if (!(await next.count())) break;
    await next.click();
    seen.push(await coach().getAttribute('data-class'));
  }
  assert.ok(seen.includes('brilliant') && seen.includes('mistake'), seen.join(','));
  await p.getByText('Qb8+ is brilliant!').waitFor();
  assert.equal(await p.getByTestId('move-badge').getAttribute('data-label'), 'Brilliant');
  assert.ok(Number(await p.getByTestId('eval-bar').getAttribute('data-white')) > 90);
  console.log(`PASS key moments (${seen.join(' → ')}), brilliant coach note, board badge, eval bar`);

  // A mistake: preview the engine line, then retry the position.
  await p.locator('[data-ply="18"]').click();
  await p.locator('[data-testid="coach"][data-class="mistake"]').waitFor();
  const before = await p.getByTestId('analysis-board').getAttribute('data-fen');
  await coach().locator('div:has-text("Engine line") > button').first().click();
  await p.getByText('Previewing engine line').waitFor();
  assert.notEqual(await p.getByTestId('analysis-board').getAttribute('data-fen'), before);
  await p.getByRole('button', { name: 'back to game' }).click();
  await p.getByRole('button', { name: 'Retry', exact: true }).click();
  await p.getByText('Find a better move for Black.', { exact: true }).waitFor();
  const board = p.getByTestId('analysis-board');
  const sq = s => board.locator(`[data-square="${s}"]`);
  await sq('h7').focus(); await sq('h7').press('Enter'); await sq('h6').focus(); await sq('h6').press('Enter');
  await p.getByText(/^h6 (isn't better|works too|is the best move)/).waitFor();
  await p.getByRole('button', { name: 'Show answer', exact: true }).click();
  await p.getByText(/^(The best move was|h6 is the best move)/).waitFor().catch(async () => { await p.getByText(/is the best move/).first().waitFor(); });
  await p.getByRole('button', { name: 'Back to review', exact: true }).click();
  await p.locator('[data-testid="coach"][data-class="mistake"]').waitFor();
  console.log('PASS engine-line preview and retry with engine feedback');

  // Exploring a side line keeps the review.
  await p.getByRole('button', { name: 'Analysis board', exact: true }).click();
  await sq('h2').focus(); await sq('h2').press('Enter'); await sq('h3').focus(); await sq('h3').press('Enter');
  await p.getByText('You are exploring a new line. The review is kept.').waitFor();
  await p.getByRole('button', { name: 'Back to review', exact: true }).click();
  await p.getByTestId('review-summary').waitFor();
  console.log('PASS side lines on the analysis board, then back to the review');

  // 2D board shows the badge too.
  await p.getByRole('button', { name: '2D', exact: true }).first().click();
  await p.locator('[data-ply="31"]').click();
  await p.locator('[data-testid="move-badge"][data-label="Brilliant"]').waitFor();
  console.log('PASS classification badge on the 2D board');

  const mobile = await browser.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true });
  const mp = await mobile.newPage(); mp.on('pageerror', e => errors.push(e.message));
  await mp.goto(site + '/analysis/', { waitUntil: 'networkidle' });
  await mp.getByLabel('Import PGN', { exact: true }).fill(OPERA);
  await mp.getByRole('button', { name: 'Load PGN', exact: true }).click();
  await mp.getByRole('radio', { name: /Fast/ }).click();
  await mp.getByRole('button', { name: 'Start review', exact: true }).click();
  await mp.getByTestId('review-summary').waitFor({ timeout: 180000 });
  assert.ok(await mp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2), 'no horizontal overflow at 360px');
  console.log('PASS 360px Game Review layout');
  assert.deepEqual(errors, []);
} finally {
  if (browser) await browser.close();
  server.kill();
  if (server.exitCode === null && server.signalCode === null) await once(server, 'exit').catch(() => {});
}
