// Takes the store screenshots from the app build in out/ (made by build-app.sh).
// Run from the repository root:  node packaging/scripts/store-screenshots.mjs
//   packaging/store-screenshots/desktop-*.png  2560×1600, for the Snap Store listing
//   packaging/store-screenshots/phone-*.png    1170×2532, for sharing the Android app
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const port = 4190, site = `http://127.0.0.1:${port}`;
const outDir = 'packaging/store-screenshots';
mkdirSync(outDir, { recursive: true });
const server = spawn(process.execPath, ['scripts/serve-static.mjs'], { env: { ...process.env, PORT: String(port), NEXT_PUBLIC_BASE_PATH: '' }, stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const prefKey = 'chess-platform:/:preferences-v1';
let browser;
try {
  for (let i = 0; i < 100; i++) { try { if ((await fetch(site + '/')).ok) break; } catch {} await sleep(100); }
  browser = await chromium.launch({ headless: true });

  async function shoot(kind, viewport, scale) {
    const context = await browser.newContext({ viewport, deviceScaleFactor: scale, colorScheme: 'light', isMobile: kind === 'phone', hasTouch: kind === 'phone' });
    await context.addInitScript(k => { if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify({ boardView: '2d', confirmResign: false })); }, prefKey);
    const page = await context.newPage();
    page.setDefaultTimeout(45000);
    let n = 0;
    const snap = async name => { await sleep(700); await page.screenshot({ path: `${outDir}/${kind}-${++n}-${name}.png` }); console.log(`${kind}-${n}-${name}`); };
    const go = async path => { await page.goto(site + path, { waitUntil: 'networkidle' }); };

    // 1. Home
    await go('/');
    await page.getByRole('heading', { name: 'A new way to play chess.' }).waitFor();
    await snap('home');

    // 2. A bot game a few moves in, on the 3D table
    await go('/play/bot/?bot=tumble');
    await page.getByRole('radio', { name: /Tumble/ }).waitFor();
    await page.getByText('White', { exact: true }).click();
    await page.getByText('No clock', { exact: true }).click();
    await page.getByRole('button', { name: 'Play Tumble', exact: true }).filter({ visible: true }).click();
    const board = page.getByTestId('bot-game');
    await board.waitFor();
    for (const [i, [from, to]] of [['e2', 'e4'], ['g1', 'f3'], ['f1', 'c4'], ['b1', 'c3']].entries()) {
      await page.getByText('Your move.', { exact: true }).waitFor();
      await sleep(300);
      const b = await board.boundingBox();
      const at = sq => [b.x + (sq.charCodeAt(0) - 97 + 0.5) * b.width / 8, b.y + (8 - Number(sq[1]) + 0.5) * b.height / 8];
      await page.mouse.click(...at(from)); await sleep(80); await page.mouse.click(...at(to));
      await page.locator(`[data-ply="${2 * i + 2}"]`).waitFor().catch(() => {});
    }
    await page.getByText('Your move.', { exact: true }).waitFor();
    const threeD = page.getByRole('button', { name: '3D', exact: true }).first();
    if (await threeD.count()) { await threeD.click(); await sleep(800); }
    await page.evaluate(() => scrollTo(0, 0));
    await snap('bot-game');
    await page.evaluate(k => localStorage.setItem(k, JSON.stringify({ boardView: '2d', confirmResign: false })), prefKey);

    // 3. Rated puzzles
    await go('/puzzles/');
    await page.locator('[data-square], [data-testid*="board"]').first().waitFor();
    await sleep(1200);
    await snap('puzzles');

    // 4. Variants
    await go('/variants/');
    await snap('variants');

    // 5. Play a friend online
    await go('/play/online/');
    await page.getByRole('button', { name: 'Create invite link' }).waitFor();
    await snap('online');

    await context.close();
  }
  await shoot('desktop', { width: 1280, height: 800 }, 2);
  await shoot('phone', { width: 390, height: 844 }, 3);
} finally {
  await browser?.close();
  server.kill();
}
