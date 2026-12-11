// Real-browser acceptance for themes, tiles, piece sets and smooth movement. Run after `npm run build`.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { pathToFileURL } from 'node:url';
import { existsSync } from 'node:fs';
if (existsSync('.env')) process.loadEnvFile('.env');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const port = 4184, base = process.env.NEXT_PUBLIC_BASE_PATH ?? '', site = `http://127.0.0.1:${port}${base}`;
const server = spawn(process.execPath, ['scripts/serve-static.mjs'], { env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'inherit'] });
const delay = ms => new Promise(r => setTimeout(r, ms));
let browser;
try {
  let ready = false;
  for (let i = 0; i < 100; i++) { try { if ((await fetch(site + '/')).ok) { ready = true; break; } } catch {} await delay(100); }
  assert.ok(ready);
  browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1300, height: 950 } });
  const p = await ctx.newPage(); p.setDefaultTimeout(30000);
  const errors = []; p.on('pageerror', e => errors.push(e.message));

  // ---- Settings galleries change the whole app and persist.
  await p.goto(site + '/settings/', { waitUntil: 'networkidle' });
  await p.getByRole('button', { name: 'Walnut', exact: true }).click();
  await p.getByRole('button', { name: 'Pixel · 8-bit', exact: true }).click();
  await p.getByRole('button', { name: 'Gold & silver', exact: true }).click();
  await p.getByRole('button', { name: 'Ocean', exact: true }).click();
  assert.equal(await p.evaluate(() => document.documentElement.getAttribute('data-accent')), 'ocean');
  const brass = () => p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--brass').trim());
  assert.equal(await brass(), '#2f6fa8');
  await p.reload({ waitUntil: 'networkidle' });
  assert.equal(await brass(), '#2f6fa8', 'theme applied before paint after reload');
  for (const name of ['Walnut', 'Pixel · 8-bit', 'Gold & silver', 'Ocean']) assert.equal(await p.getByRole('button', { name, exact: true }).getAttribute('aria-pressed'), 'true', name);
  console.log('PASS settings: board finish, piece set, 3D material and colour theme persist');

  // ---- 3D: wood texture pattern and gold pieces are drawn.
  const settingsBoard = p.getByTestId('settings-board');
  assert.ok(await settingsBoard.locator('pattern').count() >= 1, 'tile texture pattern');
  assert.ok(await settingsBoard.locator('polygon[fill^="#"]').count() > 100);

  // ---- 2D: pixel pieces and the textured squares.
  await p.getByRole('button', { name: '2D', exact: true }).click();
  await p.waitForFunction(() => document.querySelectorAll('[data-testid="settings-board"] svg[shape-rendering="crispEdges"]').length >= 32);
  const bg = await p.evaluate(() => { const sq = document.querySelector('[data-testid="settings-board"] [data-square="e4"]'); return sq ? getComputedStyle(sq).backgroundImage : ''; });
  assert.match(bg, /repeating-linear-gradient/, 'wood grain on 2D squares');
  console.log('PASS textures and pieces render on 2D and 3D boards');

  // ---- Smooth 3D movement: a move glides, and dragging shows the piece under the pointer.
  await p.getByRole('button', { name: '3D', exact: true }).click();
  await p.getByRole('button', { name: 'Table', exact: true }).click();
  await p.goto(site + '/train/endgames/?fen=' + encodeURIComponent('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1'), { waitUntil: 'networkidle' });
  const board = p.getByTestId('endgame-board');
  await board.getByTestId('spatial-board').waitFor();
  await p.getByText('Your move.').waitFor({ timeout: 60000 });
  const sq = s => board.locator(`[data-square="${s}"]`);
  await sq('e2').focus(); await sq('e2').press('Enter'); await sq('e3').focus(); await sq('e3').press('Enter');
  await board.locator('svg[data-animating="true"]').waitFor({ timeout: 2000 });
  await board.locator('svg[data-animating="true"]').waitFor({ state: 'detached', timeout: 3000 });
  console.log('PASS 3D move glides and settles');
  await p.getByText('Your move.').waitFor({ timeout: 60000 });
  const piece = board.locator('[data-piece-square="e1"] use');
  const from = await piece.boundingBox(), to = await sq('d1').locator('rect').first().boundingBox();
  await p.mouse.move(from.x + from.width / 2, from.y + from.height * .7); await p.mouse.down();
  await p.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 10 });
  await board.getByTestId('drag-ghost').waitFor();
  await p.mouse.up();
  await board.getByTestId('drag-ghost').waitFor({ state: 'detached' });
  await p.waitForFunction(() => document.querySelector('[data-testid="endgame-board"]')?.getAttribute('data-fen')?.includes('3K4'));
  console.log('PASS 3D drag shows the piece under the pointer and drops it on the square');

  // ---- Instant movement turns the glide off.
  await p.goto(site + '/settings/', { waitUntil: 'networkidle' });
  await p.getByRole('button', { name: 'Instant', exact: true }).click();
  assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k => k.endsWith('preferences-v1')))).animation), 'off');

  const mobile = await browser.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true });
  const mp = await mobile.newPage(); mp.on('pageerror', e => errors.push(e.message));
  for (const route of ['settings/', 'play/bot/', 'train/openings/']) {
    await mp.goto(site + '/' + route, { waitUntil: 'networkidle' });
    assert.ok(await mp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2), `overflow on ${route}`);
  }
  console.log('PASS 360px layouts with the new galleries and swatch strip');
  assert.deepEqual(errors, []);
} finally {
  if (browser) await browser.close();
  server.kill();
  if (server.exitCode === null && server.signalCode === null) await once(server, 'exit').catch(() => {});
}
