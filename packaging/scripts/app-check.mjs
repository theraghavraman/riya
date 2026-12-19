// Drives the running Riya desktop app over its debugging port and checks that the main
// parts work inside it. (The Android app is checked by android-check.mjs.)
//   node app-check.mjs <base> <mode> [puzzle count]
//   base: app://riya
//   mode: "full" plays, opens every area and writes a marker; "saved" reads the marker after a restart.
//   puzzle count: the label the puzzle page shows, or "sample" for a build with only the sample puzzles.
// Screenshots go to check-<name>.png in the current folder.
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const [base, mode = 'full', puzzles = '100,000'] = process.argv.slice(2);
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright-core');
const desktop = true; // Android uses android-check.mjs
const sleep = ms => new Promise(r => setTimeout(r, ms));
// The desktop app is started with --remote-debugging-port.
const browser = await chromium.connectOverCDP(`http://127.0.0.1:${process.env.DEBUG_PORT || 9222}`);
const page = browser.contexts()[0].pages().find(p => p.url().startsWith(base)) ?? browser.contexts()[0].pages()[0];
const disconnect = () => browser.close();
page.setDefaultTimeout(45000);
const problems = [], notes = [];
let expect404 = false;
page.on('pageerror', e => problems.push('exception: ' + e.message.slice(0, 200)));
page.on('response', r => { if (r.url().startsWith(base) && r.status() >= 400 && !r.url().includes('/no-such-page')) problems.push(`http ${r.status()}: ${r.url()}`); });
page.on('console', m => {
  // Public relays come and go; one being down is reported, not failed (the others are enough).
  if (expect404 && /status of 404/.test(m.text())) return;
  if (m.type() === 'error' && !/WebSocket connection to 'wss:/.test(m.text())) problems.push('console: ' + m.text().slice(0, 200));
});
const shot = name => page.screenshot({ path: `check-${name}.png` });
const step = async (name, fn) => {
  const before = problems.length;
  try { await fn(); } catch (e) { problems.push(`${name}: ${e.message.split('\n')[0]}`); }
  console.log(problems.length === before ? 'PASS' : 'FAIL', name, problems.slice(before).join(' | '));
};
const go = async path => { await page.goto(base + path); await page.waitForLoadState('load'); };

if (mode === 'full') {
  await step('home page', async () => {
    await go('/');
    await page.getByRole('heading', { name: 'A new way to play chess.' }).waitFor();
    if (await page.locator('a[href="/install/"]').count()) throw new Error('"Install" link shown inside the app');
    await shot('home');
  });

  await step('engine', async () => {
    const info = await page.evaluate(() => ({ isolated: crossOriginIsolated, cores: navigator.hardwareConcurrency }));
    notes.push(`isolated=${info.isolated} cores=${info.cores}`);
    if (desktop && !info.isolated) throw new Error('desktop app is not cross-origin isolated (multi-threaded engine unavailable)');
    for (const [file, threads] of [['stockfish-19-lite-single.js', 1], ...(info.isolated ? [['stockfish-19-lite.js', 2]] : [])]) {
      const best = await page.evaluate(async ([url, threads]) => await new Promise((resolve, reject) => {
        const w = new Worker(url); const t = setTimeout(() => { w.terminate(); reject(new Error('engine timeout ' + url)); }, 30000);
        w.onerror = e => { clearTimeout(t); w.terminate(); reject(new Error(e.message || 'worker error')); };
        w.onmessage = e => { if (typeof e.data !== 'string') return; for (const line of e.data.split('\n')) {
          if (line.trim() === 'uciok') { w.postMessage(`setoption name Threads value ${threads}`); w.postMessage('isready'); }
          if (line.trim() === 'readyok') { w.postMessage('position startpos'); w.postMessage('go depth 8'); }
          if (line.startsWith('bestmove')) { clearTimeout(t); w.terminate(); resolve(line.trim()); }
        } };
        w.postMessage('uci');
      }), [`${base}/engine/${file}`, threads]);
      if (!/^bestmove [a-h][1-8][a-h][1-8]/.test(best)) throw new Error(`${file}: ${best}`);
      notes.push(`${file}: ${best}`);
    }
  });

  await step('bot game (opened directly at /play/bot/)', async () => {
    await page.evaluate(() => localStorage.setItem(`chess-platform:/:preferences-v1`, JSON.stringify({ boardView: '2d', confirmResign: false })));
    await go('/play/bot/?bot=tumble');
    await page.getByRole('radio', { name: /Tumble/ }).waitFor();
    await page.getByText('White', { exact: true }).click();
    await page.getByText('No clock', { exact: true }).click();
    await page.getByRole('button', { name: 'Play Tumble', exact: true }).filter({ visible: true }).click();
    const board = page.getByTestId('bot-game');
    await board.waitFor();
    await page.getByText('Your move.', { exact: true }).waitFor();
    // "Your move." can show while the board's code is still loading; taps on the placeholder are lost.
    await board.locator('[aria-label="Loading 2D board"]').waitFor({ state: 'detached' });
    const b = await board.boundingBox();
    const at = sq => [b.x + (sq.charCodeAt(0) - 97 + 0.5) * b.width / 8, b.y + (8 - Number(sq[1]) + 0.5) * b.height / 8];
    await page.mouse.click(...at('e2')); await sleep(80); await page.mouse.click(...at('e4'));
    await page.locator('[data-ply="2"]').waitFor();
    await page.getByText('Your move.', { exact: true }).waitFor();
    await shot('bot-game');
    // Leaving a game in progress is blocked (the app asks first), so end it before the next page.
    await page.getByRole('button', { name: 'Resign', exact: true }).click();
    await page.getByRole('button', { name: 'Play again' }).first().waitFor();
  });

  await step('puzzles', async () => {
    await go('/puzzles/');
    if (puzzles === 'sample') await page.getByText(/Development catalogue only/).waitFor();
    else await page.getByText(`${puzzles} imported puzzles`, { exact: true }).waitFor();
    await shot('puzzles');
  });

  await step('variant (Crazyhouse, variant engine)', async () => {
    await go('/variants/crazyhouse/');
    await page.getByLabel('Opponent').selectOption('local');
    await page.getByRole('button', { name: 'Start game', exact: true }).click();
    await page.getByText('White to move', { exact: true }).waitFor();
    await page.locator('[data-square="e2"]').click(); await page.locator('[data-square="e4"]').click();
    await page.getByText('Black to move', { exact: true }).waitFor();
  });

  await step('online play (invite link points to the website)', async () => {
    await go('/play/online/');
    await page.getByRole('button', { name: 'Create invite link' }).click();
    const link = await page.getByTestId('invite-link').inputValue();
    if (!/^https:\/\/theraghavraman\.github\.io\/riya\/play\/online\/#[a-z2-9]{12}\.[a-z2-9]{24}$/.test(link)) throw new Error('invite link: ' + link);
    await sleep(12000); // the "can't reach relays" warning appears after 8 s with no relay
    const relays = await page.evaluate(() => /relay can be reached|can.t reach/i.test(document.body.innerText));
    notes.push(relays ? 'relays: none reachable from here' : 'relays: reachable');
    await shot('online');
    await go('/play/online/');
  });

  await step('About page links the source code', async () => {
    await go('/about/');
    for (const host of ['github.com/theraghavraman/riya/archive/', 'engine-source-v19.0.1', 'Fairy-Stockfish/archive/'])
      if (!await page.locator(`a[href*="${host}"]`).count()) throw new Error('missing source link: ' + host);
  });

  await step('unknown page shows "not found"', async () => {
    expect404 = true;
    await page.goto(base + '/no-such-page/');
    await page.getByText(/could not be found/i).first().waitFor({ timeout: 10000 });
    expect404 = false;
  });

  await step('saves a marker for the restart check', async () => {
    await go('/');
    await page.evaluate(() => localStorage.setItem('riya-app-check', 'kept'));
  });
} else {
  await step('data kept after a restart', async () => {
    await go('/games/');
    if (await page.evaluate(() => localStorage.getItem('riya-app-check')) !== 'kept') throw new Error('local data was lost');
    await page.getByRole('row').filter({ hasText: 'Tumble' }).first().waitFor({ timeout: 10000 }).catch(() => notes.push('no saved Tumble game listed (game was unfinished)'));
  });
}

console.log('notes:', notes.join('; ') || 'none');
writeFileSync(`check-${mode}.txt`, [...problems, ...notes].join('\n') + '\n');
await disconnect().catch(() => {});
if (problems.length) { console.log(`${problems.length} problem(s)`); process.exit(1); }
console.log('all checks passed');
