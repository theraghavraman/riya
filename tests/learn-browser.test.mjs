// Real-browser acceptance for Learn: the lesson list, every kind of step (explanations,
// finding squares, star drills on 2D and 3D boards, moves with replies and promotion,
// questions), progress, the completion screen and achievements. Run after `npm run build`.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { pathToFileURL } from 'node:url';
import { existsSync } from 'node:fs';
if (existsSync('.env')) process.loadEnvFile('.env');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const port = 4192, base = process.env.NEXT_PUBLIC_BASE_PATH ?? '', origin = `http://127.0.0.1:${port}`, site = origin + base;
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
  await ctx.addInitScript(([key]) => {
    try { if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ boardView: '2d' })); } catch {}
    window.__spoken = [];
    try { Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { speak: u => window.__spoken.push(u.text), cancel() {}, getVoices: () => [] } }); window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } }; } catch {}
  }, [prefKey]);
  const p = await ctx.newPage(); p.setDefaultTimeout(20000);
  const errors = [], failed = [];
  p.on('pageerror', e => errors.push(e.message));
  p.on('response', r => { if (r.url().startsWith(origin) && r.status() >= 400) failed.push(`${r.status()} ${r.url()}`); });

  const next = () => p.getByTestId('lesson-next');
  const stepCount = () => p.getByTestId('step-count').innerText();
  const feedback = () => p.getByTestId('lesson-feedback');
  const board = () => p.getByTestId('lesson-board');
  const center = async sq => { const b = await board().boundingBox(); return { x: b.x + (sq.charCodeAt(0) - 96.5) * b.width / 8, y: b.y + (8.5 - Number(sq[1])) * b.height / 8 }; };
  const click = async sq => { const c = await center(sq); await p.mouse.click(c.x, c.y); };
  const move = async (from, to) => { await click(from); await click(to); };
  // In a drill, wait until each move lands (as a player watching the board would); retry once
  // if a click arrived while the previous move was still animating.
  const moves = () => p.getByTestId('drill-status').getAttribute('data-moves').then(Number);
  const drill = async (from, to) => {
    const before = await moves();
    for (let attempt = 0; attempt < 2; attempt++) {
      await click(from); await click(to);
      try { await p.waitForFunction(n => Number(document.querySelector('[data-testid="drill-status"]')?.getAttribute('data-moves')) > n, before, { timeout: 2000 }); return; } catch { await p.keyboard.press('Escape'); }
    }
    throw new Error(`drill move ${from}-${to} did not register`);
  };
  const open = async id => { await p.goto(`${site}/learn/?lesson=${id}`, { waitUntil: 'networkidle' }); await p.getByTestId('lesson-panel').waitFor(); };

  // ---- Hub ---------------------------------------------------------------------------------
  await p.goto(`${site}/learn/`, { waitUntil: 'networkidle' });
  await p.getByRole('heading', { name: 'Learn chess', level: 1 }).waitFor();
  assert.match(await p.getByTestId('learn-progress').innerText(), /0\s*\/ 24 lessons/);
  assert.equal(await p.getByTestId('learn-stars').innerText(), '★ 0 / 72');
  assert.equal(await p.locator('[data-lesson]').count(), 24);
  assert.equal(await p.locator('h2[id^="unit-"]').count(), 5);
  assert.equal(await p.getByRole('link', { name: 'Learn', exact: true }).first().getAttribute('aria-current'), 'page');
  console.log('PASS hub: 24 lessons in 5 units, stars, nav link active');

  // ---- Lesson 1: info, find squares, question, completion ------------------------------------
  await p.getByTestId('learn-continue').click();
  await p.getByRole('heading', { name: 'Meet the board', level: 1 }).waitFor();
  assert.match(p.url(), /\?lesson=board$/);
  assert.equal(await stepCount(), 'Step 1 of 5');
  await p.getByRole('button', { name: 'Listen to this step' }).click();
  assert.match((await p.evaluate(() => window.__spoken))[0], /^A chessboard has 64 squares/);
  // Arrow keys move between steps.
  await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight');
  assert.equal(await stepCount(), 'Step 3 of 5');
  await p.keyboard.press('ArrowRight');
  assert.equal(await stepCount(), 'Step 3 of 5', 'an unsolved exercise blocks the arrow key too');
  assert.equal(await next().isDisabled(), true, 'cannot skip an exercise');
  const flat = sq => p.getByRole('grid', { name: /click the square/ }).locator(`[data-square="${sq}"]`).click();
  await flat('e5');
  await feedback().filter({ hasText: "That's e5. Try again." }).waitFor();
  for (const sq of ['e4', 'a8', 'h1', 'd5']) await flat(sq);
  await feedback().filter({ hasText: 'All found' }).waitFor();
  await next().click(); await next().click();
  await p.locator('[data-choice="d1"]').click();
  assert.equal(await p.locator('[data-choice="d1"]').getAttribute('data-result'), 'wrong');
  await feedback().filter({ hasText: "That's the queen's square" }).waitFor();
  await p.locator('[data-choice="e1"]').click();
  assert.equal(await p.locator('[data-choice="e1"]').getAttribute('data-result'), 'right');
  await next().filter({ hasText: 'Finish lesson' }).click();
  await p.getByTestId('lesson-complete').waitFor();
  await p.getByText(/That’s 1 of 24 lessons/).waitFor();
  assert.equal(await p.getByTestId('lesson-complete').getAttribute('data-stars'), '2', 'two mistakes: two stars');
  assert.equal(await p.getByTestId('lesson-score').innerText(), '2 mistakes and 0 hints.');
  await p.getByRole('button', { name: 'Try again for three stars' }).waitFor();
  await p.getByTestId('lesson-practice').getByRole('link', { name: 'Coordinate trainer →' }).waitFor();
  console.log('PASS lesson 1: read aloud, arrow keys, square finding, question, completion with 2 stars and practice links');

  // ---- Lesson 2: star drill and capture drill on the 2D board -----------------------------------
  await p.getByRole('button', { name: 'Next lesson: The rook' }).click();
  await p.getByRole('heading', { name: 'The rook', level: 1 }).waitFor();
  await next().click();
  assert.equal(await p.locator('[data-testid="drill-status"]').getAttribute('data-left'), '3');
  await drill('a1', 'a5'); await drill('a5', 'e5'); await drill('e5', 'e8');
  await feedback().filter({ hasText: 'Perfect: 3 moves' }).waitFor();
  await next().click();
  // A wasted move first, then Hint shows the way.
  await drill('h1', 'h3');
  await p.getByRole('button', { name: 'Hint', exact: true }).click();
  await p.locator('[data-testid="analysis-arrows"] g[fill="#3e9a52"]').waitFor();
  for (const [a, b] of [['h3', 'h6'], ['h6', 'c6'], ['c6', 'c2'], ['c2', 'b2'], ['b2', 'b8']]) await drill(a, b);
  await feedback().filter({ hasText: 'Done in 6 moves. It can be done in 5' }).waitFor();
  await p.getByRole('button', { name: 'Restart' }).click();
  assert.equal(await p.locator('[data-testid="drill-status"]').getAttribute('data-moves'), '0');
  for (const [a, b] of [['h1', 'h6'], ['h6', 'c6'], ['c6', 'c2'], ['c2', 'b2'], ['b2', 'b8']]) await drill(a, b);
  await feedback().filter({ hasText: 'Perfect: 5 moves' }).waitFor();
  await next().click();
  await p.getByTestId('lesson-complete').waitFor();
  console.log('PASS rook: star drill, captures, hint arrow, restart and par');

  // ---- Moves: fork with a scripted reply ---------------------------------------------------------
  await open('forks');
  await next().click();
  await move('d5', 'b6');
  await feedback().filter({ hasText: 'Not quite' }).waitFor();
  await p.getByRole('button', { name: 'Hint', exact: true }).click();
  await p.getByTestId('move-hint').filter({ hasText: 'knight check' }).waitFor();
  await move('d5', 'c7');
  await feedback().filter({ hasText: 'The reply was Ke7' }).waitFor();
  await move('c7', 'a8');
  await feedback().filter({ hasText: 'Fork, then the rook falls.' }).waitFor();
  assert.equal(await next().isDisabled(), false);
  console.log('PASS fork: wrong move, hint, fork, scripted reply, capture');

  // ---- Mate task: feedback on a non-mating move ---------------------------------------------------
  await open('mate');
  await next().click();
  await move('d1', 'd7');
  await feedback().filter({ hasText: "That isn't check" }).waitFor();
  await move('d1', 'd8');
  await feedback().filter({ hasText: 'Checkmate!' }).waitFor();
  console.log('PASS mate in one with feedback');

  // ---- Promotion through the picker -----------------------------------------------------------
  await open('special');
  await next().click(); await next().click();
  await move('e1', 'g1');
  await feedback().filter({ hasText: 'Castled' }).waitFor();
  await next().click();
  assert.equal(await stepCount(), 'Step 4 of 6');
  await move('e7', 'e8');
  await p.getByRole('button', { name: 'Rook', exact: true }).click();
  await feedback().filter({ hasText: 'a queen is stronger' }).waitFor();
  await move('e7', 'e8');
  await p.getByRole('button', { name: 'Queen', exact: true }).click();
  await feedback().filter({ hasText: 'A new queen' }).waitFor();
  console.log('PASS castling, and promotion: wrong piece explained, queen accepted');

  // ---- Safe squares: an attacked square is refused --------------------------------------------------
  await open('safe');
  await next().click();
  assert.ok(await p.locator('[data-testid="lesson-board"] [data-square="g1"]').count() >= 0);
  await move('a1', 'g1');
  await feedback().filter({ hasText: 'Not there: the bishop on e3 would capture your rook.' }).waitFor();
  assert.equal(await p.locator('[data-testid="drill-status"]').getAttribute('data-moves'), '0');
  for (const [a, b] of [['a1', 'b1'], ['b1', 'b7'], ['b7', 'g7']]) await drill(a, b);
  await feedback().filter({ hasText: 'Perfect: 3 moves' }).waitFor();
  assert.equal(await p.locator('[data-lesson-step]').getAttribute('data-mistakes'), '1');
  console.log('PASS safe squares: attacked square refused and explained, safe route is perfect');

  // ---- Resume where you left off -----------------------------------------------------------------
  await open('bishop');
  await next().click();
  assert.equal(await stepCount(), 'Step 2 of 3');
  await p.goto(`${site}/learn/`, { waitUntil: 'networkidle' });
  assert.equal(await p.getByTestId('learn-continue').innerText(), 'Resume: The bishop (step 2)');
  await p.getByTestId('learn-continue').click();
  await p.getByTestId('resumed').waitFor();
  assert.equal(await stepCount(), 'Step 2 of 3');
  await p.getByTestId('resumed').getByRole('button', { name: 'Start over' }).click();
  assert.equal(await stepCount(), 'Step 1 of 3');
  console.log('PASS resume: the hub offers the unfinished lesson and it reopens at the right step');

  // ---- Play it out against the engine, with "Show me" -----------------------------------------------
  await open('endgame-pawn');
  for (let i = 0; i < 3; i++) {
    if (await p.locator('[data-choice="No: the pawn queens"]').count()) await p.locator('[data-choice="No: the pawn queens"]').click();
    await next().click();
  }
  assert.equal(await stepCount(), 'Step 4 of 4');
  const status = () => p.getByTestId('play-status');
  for (let i = 0; i < 14 && (await status().getAttribute('data-state')) === 'playing'; i++) {
    await feedback().filter({ hasText: 'Your move.' }).waitFor({ timeout: 30000 });
    await p.getByRole('button', { name: 'Show me' }).click();
    await p.getByTestId('play-hint').waitFor({ timeout: 30000 });
    const uci = await p.getByTestId('play-hint').getAttribute('data-move');
    const before = await status().getAttribute('data-moves');
    await move(uci.slice(0, 2), uci.slice(2, 4));
    if (uci.length > 4) await p.getByRole('button', { name: 'Queen', exact: true }).click();
    await p.waitForFunction(n => document.querySelector('[data-testid="play-status"]')?.getAttribute('data-moves') !== n, before);
    await p.waitForFunction(() => { const s = document.querySelector('[data-testid="play-status"]'); return s?.getAttribute('data-state') !== 'playing' || document.querySelector('[data-testid="lesson-feedback"]')?.textContent === 'Your move.'; }, null, { timeout: 30000 });
  }
  assert.equal(await status().getAttribute('data-state'), 'won');
  await feedback().filter({ hasText: 'Promoted' }).waitFor();
  assert.equal(await next().isDisabled(), false);
  console.log(`PASS played out king and pawn against the engine with hints (${await status().getAttribute('data-moves')} moves)`);

  // ---- 3D board: a star drill by keyboard -----------------------------------------------------------
  await p.evaluate(key => { const v = JSON.parse(localStorage.getItem(key) || '{}'); v.boardView = '3d'; localStorage.setItem(key, JSON.stringify(v)); }, prefKey);
  await open('knight');
  await next().click();
  assert.equal(await p.locator('[data-testid="lesson-board"] polygon[data-star]').count(), 3);
  const key3d = async sq => { const el = p.locator(`[data-testid="lesson-board"] [data-square="${sq}"]`).first(); await el.focus(); await p.keyboard.press('Enter'); };
  for (const [a, b] of [['b1', 'c3'], ['c3', 'd5'], ['d5', 'f6']]) { await key3d(a); await key3d(b); }
  await feedback().filter({ hasText: 'Perfect: 3 moves' }).waitFor();
  assert.equal(await p.locator('[data-testid="lesson-board"] polygon[data-star]').count(), 0);
  console.log('PASS knight drill on the 3D board, driven by the keyboard');

  // ---- Progress on the hub and the profile -------------------------------------------------------
  await p.goto(`${site}/learn/`, { waitUntil: 'networkidle' });
  assert.match(await p.getByTestId('learn-progress').innerText(), /2\s*\/ 24 lessons/);
  assert.match(await p.locator('[data-lesson="board"]').innerText(), /2 of 3 stars|\(completed\)/);
  assert.equal(await p.locator('[data-lesson="board"] [role="img"]').getAttribute('aria-label'), '2 of 3 stars');
  assert.equal(await p.getByTestId('learn-continue').innerText(), 'Resume: The knight (step 2)', 'the last unfinished lesson is offered');
  assert.match(await p.locator('[data-lesson="rook"]').innerText(), /\(completed\)/);
  await p.goto(`${site}/profile/`, { waitUntil: 'networkidle' });
  await p.getByText('Class is in (earned)').waitFor();
  console.log('PASS progress on the hub and the "Class is in" achievement');

  // ---- Mobile layout -------------------------------------------------------------------------
  const m = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const mp = await m.newPage(); mp.on('pageerror', e => errors.push(e.message));
  const narrow = () => mp.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  for (const view of ['3d', '2d']) {
    await mp.evaluate(([key, v]) => localStorage.setItem(key, JSON.stringify({ boardView: v })), [prefKey, view]).catch(() => {});
    await mp.goto(`${site}/learn/?lesson=queen`, { waitUntil: 'networkidle' });
    await mp.evaluate(([key, v, resumeKey]) => { localStorage.setItem(key, JSON.stringify({ boardView: v })); localStorage.removeItem(resumeKey); }, [prefKey, view, `chess-platform:${base || '/'}:lesson-resume-v1`]);
    await mp.reload({ waitUntil: 'networkidle' });
    await mp.getByTestId('lesson-panel').waitFor();
    assert.deepEqual(await narrow(), [390, 390], `${view} explanation step fits a phone`);
    await mp.getByTestId('lesson-next').click();
    await mp.getByTestId('drill-status').waitFor();
    assert.deepEqual(await narrow(), [390, 390], `${view} drill step fits a phone`);
  }
  await m.close();

  assert.deepEqual(errors, []);
  assert.deepEqual(failed, []);
  console.log('PASS phone layout (2D and 3D) fits 390 px; no page errors or failed requests');
} finally {
  await browser?.close();
  server.kill();
  await once(server, 'exit').catch(() => {});
}
