// Real-browser acceptance for the Train section: coordinates, openings, endgames
// (real engine), the board editor and the profile backup. Run after `npm run build`.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { pathToFileURL } from 'node:url';
import { existsSync, readFileSync } from 'node:fs';
if (existsSync('.env')) process.loadEnvFile('.env');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const port = 4181, base = process.env.NEXT_PUBLIC_BASE_PATH ?? '', site = `http://127.0.0.1:${port}${base}`;
const server = spawn(process.execPath, ['scripts/serve-static.mjs'], { env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'inherit'] });
const delay = ms => new Promise(r => setTimeout(r, ms));
const prefix = `chess-platform:${base || '/'}:`;
let browser;
try {
  let ready = false;
  for (let i = 0; i < 100; i++) { try { if ((await fetch(site + '/')).ok) { ready = true; break; } } catch {} await delay(100); }
  assert.ok(ready, 'static server did not start');
  browser = await chromium.launch();
  const errors = [];

  // ---- Coordinates, with a controlled clock so the 30-second round ends at once.
  {
    const ctx = await browser.newContext({ viewport: { width: 1300, height: 950 } });
    await ctx.clock.install();
    const p = await ctx.newPage(); p.setDefaultTimeout(30000); p.on('pageerror', e => errors.push(e.message));
    await p.goto(site + '/train/coordinates/', { waitUntil: 'networkidle' });
    assert.equal(await p.locator('[role=gridcell]').count(), 64);
    await p.getByRole('button', { name: 'Start', exact: true }).click();
    for (let i = 0; i < 5; i++) {
      const target = (await p.locator('[aria-live=polite] strong').textContent()).trim();
      await p.locator(`[data-square="${target}"]`).click();
    }
    const target = (await p.locator('[aria-live=polite] strong').textContent()).trim();
    await p.locator(`[data-square="${target === 'a1' ? 'h8' : 'a1'}"]`).click();
    assert.equal((await p.locator('[aria-live=polite] strong').textContent()).trim(), target, 'a miss keeps the same target');
    await p.keyboard.type(target);
    await p.getByLabel('Score 6').waitFor();
    await ctx.clock.fastForward(31_000);
    await p.getByRole('button', { name: 'Play again', exact: true }).waitFor();
    await p.getByText('New personal best!').waitFor();
    const rec = JSON.parse(await p.evaluate(k => localStorage.getItem(k), prefix + 'coordinate-records-v1'));
    assert.deepEqual([rec[0].mode, rec[0].score, rec[0].misses], ['find', 6, 1]);
    // "Name the square": pick the marked square from the choices.
    await p.getByRole('button', { name: /Name the square/ }).click();
    await p.getByRole('button', { name: 'Play again', exact: true }).click();
    for (let i = 0; i < 3; i++) {
      const marked = await p.locator('[role=gridcell]:has(span.rounded-full)').getAttribute('data-square');
      await p.getByRole('group', { name: 'Choose the square' }).getByRole('button', { name: new RegExp(`${marked}$`) }).click();
    }
    await p.getByLabel('Score 3').waitFor();
    console.log('PASS coordinates: find + name rounds, keyboard entry, timer, records');
    await ctx.close();
  }

  const ctx = await browser.newContext({ viewport: { width: 1400, height: 1000 }, acceptDownloads: true });
  const p = await ctx.newPage(); p.setDefaultTimeout(40000); p.on('pageerror', e => errors.push(e.message));
  const sq = (b, s) => b.locator(`[data-square="${s}"]`);
  async function keyboardMove(b, from, to) { await sq(b, from).focus(); await sq(b, from).press('Enter'); await sq(b, to).focus(); await sq(b, to).press('Enter'); }
  const fenOf = b => b.getAttribute('data-fen');

  // ---- Opening trainer: a wrong move is rejected, then the Italian is played through.
  {
    await p.goto(site + '/train/openings/', { waitUntil: 'networkidle' });
    const board = p.getByTestId('opening-board');
    await board.getByTestId('spatial-board').waitFor();
    await p.getByRole('button', { name: 'Practice', exact: true }).click();
    await keyboardMove(board, 'd2', 'd4');
    await p.getByText("That's not the book move. Try again.").waitFor();
    assert.match(await fenOf(board), /^rnbqkbnr\/pppppppp\/8\/8\/8\/8\/PPPPPPPP/);
    const mine = ['e2e4', 'g1f3', 'f1c4', 'c2c3', 'd2d3', 'e1g1', 'f1e1', 'c4b3'];
    for (const [i, m] of mine.entries()) {
      const before = await fenOf(board);
      await keyboardMove(board, m.slice(0, 2), m.slice(2));
      await p.waitForFunction(([id, f]) => document.querySelector(`[data-testid="${id}"]`)?.getAttribute('data-fen') !== f, ['opening-board', before]);
      // Wait for the book reply before the next move.
      const after = await fenOf(board);
      if (i < mine.length - 1) await p.waitForFunction(([id, f]) => document.querySelector(`[data-testid="${id}"]`)?.getAttribute('data-fen') !== f, ['opening-board', after]);
    }
    await p.getByText(/Complete with 1 mistake/).waitFor();
    const prog = JSON.parse(await p.evaluate(k => localStorage.getItem(k), prefix + 'opening-progress-v1'));
    assert.deepEqual([prog.italian.box, prog.italian.reps, prog.italian.perfect], [0, 1, 0]);
    console.log('PASS opening trainer: wrong move rejected, full line, spaced-repetition record');
  }

  // ---- Endgame drills against the real engine.
  {
    await p.goto(site + '/train/endgames/?drill=kq-k', { waitUntil: 'networkidle' });
    const board = p.getByTestId('endgame-board');
    await board.getByTestId('spatial-board').waitFor();
    await p.getByText('Your move.').waitFor();
    await keyboardMove(board, 'd1', 'd3');
    await p.getByText('Your move.').waitFor({ timeout: 60000 });
    assert.equal((await p.getByText(/^\d+ \/ 10$/).textContent()).trim(), '1 / 10');
    await p.getByRole('button', { name: 'Take back', exact: true }).click();
    assert.equal((await p.getByText(/^\d+ \/ 10$/).textContent()).trim(), '0 / 10');
    assert.equal(await fenOf(board), '8/8/8/4k3/8/8/8/3QK3 w - - 0 1');
    await p.getByRole('button', { name: 'Hint', exact: true }).click();
    await p.getByText('Your move.').waitFor({ timeout: 60000 });
    // A position from the editor: mate in one.
    await p.goto(site + '/train/endgames/?fen=' + encodeURIComponent('k7/8/1K6/8/8/8/7Q/8 w - - 0 1'), { waitUntil: 'networkidle' });
    await p.getByRole('heading', { name: 'Your position' }).waitFor();
    await keyboardMove(p.getByTestId('endgame-board'), 'h2', 'h8');
    await p.getByText('Checkmate!').waitFor();
    await p.goto(site + '/train/endgames/?fen=' + encodeURIComponent('8/8/8/8/8/8/8/4K3 w - - 0 1'), { waitUntil: 'networkidle' });
    await p.getByRole('alert').filter({ hasText: "can't be played" }).waitFor();
    console.log('PASS endgame drills: engine replies, takeback, hint, custom position mate, bad link');
  }

  // ---- Board editor and the hand-off to analysis.
  {
    await p.goto(site + '/train/editor/', { waitUntil: 'networkidle' });
    await p.getByRole('button', { name: 'Kings only', exact: true }).click();
    await p.getByRole('button', { name: 'Place white queen', exact: true }).click();
    await p.locator('[data-square="d1"]').click();
    const fen = '4k3/8/8/8/8/8/8/3QK3 w - - 0 1';
    await p.waitForFunction(v => document.getElementById('editor-fen')?.value === v, fen);
    await p.getByText('Legal position').waitFor();
    await p.getByRole('button', { name: 'Place black pawn', exact: true }).click();
    await p.locator('[data-square="a1"]').click();
    await p.getByText("Pawns can't stand on the first or last rank.").waitFor();
    await p.locator('[data-square="a1"]').click();
    await p.getByText('Legal position').waitFor();
    assert.equal(await p.getByRole('link', { name: 'Play vs engine' }).getAttribute('href'), `${base}/train/endgames/?fen=${encodeURIComponent(fen)}`);
    await p.getByLabel('FEN', { exact: true }).fill('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1');
    await p.getByRole('button', { name: 'Load', exact: true }).click();
    await p.getByRole('link', { name: 'Analyse' }).click();
    await p.waitForURL(/\/analysis\/\?fen=/);
    await p.waitForFunction(() => document.querySelector('[data-testid="analysis-board"]')?.getAttribute('data-fen')?.startsWith('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b'));
    console.log('PASS board editor: placement, legality messages, play link, analysis hand-off');
  }

  // ---- Profile: achievements from training data, and a backup round trip.
  {
    await p.goto(site + '/profile/', { waitUntil: 'networkidle' });
    await p.getByRole('heading', { name: 'Record by bot' }).waitFor();
    const [download] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Download backup', exact: true }).click()]);
    const file = await download.path();
    const backup = JSON.parse(readFileSync(file, 'utf8'));
    assert.equal(backup.format, 'riya-backup');
    assert.ok(backup.data[prefix + 'opening-progress-v1'], 'backup includes training data');
    await p.evaluate(k => localStorage.removeItem(k), prefix + 'opening-progress-v1');
    await p.locator('input[type=file]').setInputFiles(file);
    await p.getByRole('button', { name: 'Restore', exact: true }).click();
    await p.waitForEvent('load');
    assert.ok(await p.evaluate(k => localStorage.getItem(k), prefix + 'opening-progress-v1'), 'restored');
    console.log('PASS profile: statistics page, backup download and restore');
  }

  // ---- Knight routes: solve all ten with shortest paths.
  {
    const jumps = sq => [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]].map(([a, b]) => [sq.charCodeAt(0) - 97 + a, Number(sq[1]) - 1 + b]).filter(([x, y]) => x >= 0 && x < 8 && y >= 0 && y < 8).map(([x, y]) => String.fromCharCode(97 + x) + (y + 1));
    const path = (from, to) => { const prev = new Map([[from, null]]); const q = [from]; while (q.length) { const c = q.shift(); if (c === to) break; for (const n of jumps(c)) if (!prev.has(n)) { prev.set(n, c); q.push(n); } } const out = []; for (let c = to; c !== from; c = prev.get(c)) out.unshift(c); return out; };
    await p.goto(site + '/train/knight/', { waitUntil: 'networkidle' });
    await p.getByRole('button', { name: 'Start', exact: true }).click();
    for (let i = 0; i < 10; i++) {
      await p.getByText(`of 10`, { exact: false }).filter({ hasText: `Route ${i + 1}` }).waitFor();
      const from = await p.locator('[role=gridcell][aria-label$="White knight"]').getAttribute('data-square');
      const to = await p.locator('[role=gridcell]:has(span.rounded-full)').getAttribute('data-square');
      for (const sqr of path(from, to)) await p.locator(`[data-square="${sqr}"]`).click();
    }
    await p.getByText('Flawless!').waitFor();
    const rec = JSON.parse(await p.evaluate(k => localStorage.getItem(k), prefix + 'knight-routes-v1'));
    assert.deepEqual([rec[0].perfect, rec[0].extra], [10, 0]);
    console.log('PASS knight routes: ten shortest routes, record saved');
  }

  // ---- Bot game: typed moves and blindfold.
  {
    await p.goto(site + '/play/bot/?bot=tumble', { waitUntil: 'networkidle' });
    await p.waitForFunction(() => document.querySelector('[role="radio"][aria-checked="true"]')?.textContent.includes('Tumble'));
    await p.getByText('White', { exact: true }).click();
    await p.getByText('No clock', { exact: true }).click();
    await p.getByRole('button', { name: 'Play Tumble', exact: true }).filter({ visible: true }).click();
    const board = p.getByTestId('bot-game');
    await p.getByText('Your move.', { exact: true }).waitFor();
    const input = p.getByLabel('Type a move', { exact: true });
    await input.fill('Ke2'); await input.press('Enter');
    await p.getByRole('alert').filter({ hasText: "isn't a legal move" }).waitFor();
    await input.fill('e4'); await input.press('Enter');
    await p.locator('[data-ply="2"]').waitFor();
    assert.equal(await p.locator('[data-ply="1"]').innerText(), 'e4');
    await p.getByText('Your move.', { exact: true }).waitFor();
    const pieces = () => board.locator('[data-piece-square]').count();
    assert.ok(await pieces() > 20);
    await p.getByRole('button', { name: 'Blindfold', exact: true }).click();
    await p.waitForFunction(() => document.querySelectorAll('[data-testid="bot-game"] [data-piece-square]').length === 0);
    assert.match(await board.getAttribute('data-fen'), /4P3/, 'the real position is kept');
    await input.fill('nf3'); await input.press('Enter');
    await p.locator('[data-ply="4"]').waitFor();
    assert.equal(await p.locator('[data-ply="3"]').innerText(), 'Nf3');
    await p.getByRole('button', { name: 'Show pieces', exact: true }).click();
    await p.waitForFunction(() => document.querySelectorAll('[data-testid="bot-game"] [data-piece-square]').length > 20);
    console.log('PASS bot game: typed SAN moves, error message, blindfold on and off');
  }

  // ---- Small screens: no horizontal scrolling.
  const mobile = await browser.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true });
  const mp = await mobile.newPage(); mp.on('pageerror', e => errors.push(e.message));
  for (const route of ['train/', 'train/coordinates/', 'train/knight/', 'train/openings/', 'train/endgames/', 'train/editor/', 'profile/']) {
    await mp.goto(site + '/' + route, { waitUntil: 'networkidle' });
    assert.ok(await mp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2), `overflow on ${route}`);
  }
  console.log('PASS 360px layouts for every Train route');
  assert.deepEqual(errors, []);
} finally {
  if (browser) await browser.close();
  server.kill();
  if (server.exitCode === null && server.signalCode === null) await once(server, 'exit').catch(() => {});
}
