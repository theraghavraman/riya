// Drives Riya inside the Android app's web view over the debugging port that
// android-check.sh forwards (adb forward tcp:9222 localabstract:webview_devtools_remote_<pid>).
//   node android-check.mjs full    plays, opens every area and writes a marker
//   node android-check.mjs saved   reads the marker after the app was restarted
// Screenshots go to check-android-<name>.png.
import { writeFileSync } from 'node:fs';

const mode = process.argv[2] || 'full';
const puzzles = process.env.PUZZLES || '100,000';
const base = process.env.APP_BASE || 'https://localhost'; // APP_BASE only for trying the check on a computer
const sleep = ms => new Promise(r => setTimeout(r, ms));
const targets = await (await fetch('http://127.0.0.1:9222/json')).json();
const target = targets.find(t => t.type === 'page' && t.url.startsWith(base)) ?? targets.find(t => t.type === 'page');
if (!target) { console.log('no web view page to check'); process.exit(1); }
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });

const pending = new Map(), problems = [], notes = [];
let nextId = 1;
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.id) { pending.get(m.id)?.(m); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') problems.push('exception: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).slice(0, 200));
};
const send = (method, params = {}) => new Promise(ok => { const id = nextId++; pending.set(id, ok); ws.send(JSON.stringify({ id, method, params })); });
const ev = async expr => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.result?.exceptionDetails) throw new Error((r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text).split('\n')[0]);
  return r.result?.result?.value;
};
const until = async (expr, ms, what) => {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(250)) if (await ev(expr).catch(() => false)) return;
  throw new Error('timed out waiting for ' + what);
};
const open = async path => {
  await send('Page.navigate', { url: base + path });
  await sleep(500);
  await until(`document.readyState === 'complete'`, 30000, 'page load');
  await sleep(800);
};
const shot = async name => writeFileSync(`check-android-${name}.png`, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'));
const text = `document.body.innerText`;
const byText = (selector, label) => `[...document.querySelectorAll(${JSON.stringify(selector)})].find(e => e.offsetParent !== null && e.textContent.trim() === ${JSON.stringify(label)})`;
const click = async (selector, label) => {
  const found = await ev(`(() => { const e = ${byText(selector, label)}; if (!e) return false; e.scrollIntoView({block: 'center'}); e.click(); return true; })()`);
  if (!found) throw new Error(`no visible "${label}"`);
  await sleep(400);
};
// A real finger tap at the middle of an element (the board listens to pointer events).
const tap = async expr => {
  const p = await ev(`(() => { const e = ${expr}; e.scrollIntoView({block: 'center'}); const q = e.getBoundingClientRect(); return [q.left + q.width / 2, q.top + q.height / 2]; })()`);
  await send('Input.synthesizeTapGesture', { x: p[0], y: p[1], duration: 60 });
  await sleep(300);
};
const step = async (name, fn) => {
  const before = problems.length;
  try { await fn(); } catch (e) { problems.push(`${name}: ${e.message}`); }
  console.log(problems.length === before ? 'PASS' : 'FAIL', name, problems.slice(before).join(' | '));
};

await send('Runtime.enable');
await send('Page.enable');

if (mode === 'full') {
  await step('home page', async () => {
    await open('/');
    await until(`${text}.includes('A new way to play')`, 30000, 'home heading');
    if (await ev(`!!document.querySelector('a[href="/install/"]')`)) throw new Error('"Install" link shown inside the app');
    notes.push(`width=${await ev('innerWidth')} sideways scroll=${await ev('document.documentElement.scrollWidth - innerWidth')}`);
    await shot('home');
  });

  await step('engine', async () => {
    const best = await ev(`new Promise((resolve, reject) => {
      const w = new Worker('/engine/stockfish-19-lite-single.js'); const t = setTimeout(() => { w.terminate(); reject(new Error('engine timeout')); }, 30000);
      w.onerror = e => { clearTimeout(t); reject(new Error(e.message || 'worker error')); };
      w.onmessage = e => { if (typeof e.data !== 'string') return; for (const line of e.data.split('\\n')) {
        if (line.trim() === 'uciok') w.postMessage('isready');
        if (line.trim() === 'readyok') { w.postMessage('position startpos'); w.postMessage('go depth 8'); }
        if (line.startsWith('bestmove')) { clearTimeout(t); w.terminate(); resolve(line.trim()); }
      } };
      w.postMessage('uci');
    })`);
    if (!/^bestmove [a-h][1-8][a-h][1-8]/.test(best)) throw new Error(best);
    notes.push('engine ' + best);
  });

  await step('bot game, opened directly at /play/bot/, moves by tapping', async () => {
    await ev(`localStorage.setItem('chess-platform:/:preferences-v1', JSON.stringify({ boardView: '2d', confirmResign: false }))`);
    await open('/play/bot/?bot=tumble');
    await until(`${text}.includes('Tumble')`, 30000, 'bot list');
    await click('label, button, [role="radio"]', 'White');
    await click('label, button, [role="radio"]', 'No clock');
    await click('button', 'Play Tumble');
    await until(`${text}.includes('Your move.')`, 30000, '"Your move."');
    // "Your move." can show while the board's code is still loading; taps on the placeholder are lost.
    await until(`!!document.querySelector('[data-testid="bot-game"]') && !document.querySelector('[data-testid="bot-game"] [aria-label="Loading 2D board"]')`, 30000, 'the board to load');
    const square = sq => `(() => { const b = document.querySelector('[data-testid="bot-game"]').getBoundingClientRect(); return { getBoundingClientRect: () => ({ left: b.left + (${sq.charCodeAt(0) - 97}) * b.width / 8, top: b.top + (${8 - Number(sq[1])}) * b.height / 8, width: b.width / 8, height: b.height / 8 }), scrollIntoView() {} }; })()`;
    await ev(`document.querySelector('[data-testid="bot-game"]').scrollIntoView({block: 'center'})`);
    await sleep(400);
    await tap(square('e2')); await tap(square('e4'));
    await until(`!!document.querySelector('[data-ply="2"]')`, 30000, 'the bot to reply');
    await shot('bot-game');
    // Leaving a game in progress is blocked (the app asks first), so end it before the next page.
    await click('button', 'Resign');
    await until(`${text}.includes('Play again')`, 30000, 'the game to end');
  });

  await step('puzzles', async () => {
    await open('/puzzles/');
    await until(puzzles === 'sample' ? `${text}.includes('Development catalogue only')` : `${text}.includes('${puzzles} imported puzzles')`, 45000, `${puzzles} puzzles`);
    await shot('puzzles');
  });

  await step('variant (Crazyhouse, variant engine)', async () => {
    await open('/variants/crazyhouse/');
    await until(`!!document.querySelector('select')`, 30000, 'opponent menu');
    await ev(`(() => { const s = [...document.querySelectorAll('select')].find(s => [...s.options].some(o => o.value === 'local'));
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'local');
      s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await sleep(300);
    await click('button', 'Start game');
    await until(`${text}.includes('White to move')`, 30000, '"White to move"');
    await tap(`document.querySelector('[data-square="e2"]')`); await tap(`document.querySelector('[data-square="e4"]')`);
    await until(`${text}.includes('Black to move')`, 30000, '"Black to move"');
    await shot('variant');
  });

  await step('online play (invite link points to the website)', async () => {
    await open('/play/online/');
    await click('button', 'Create invite link');
    await until(`!!document.querySelector('[data-testid="invite-link"]')`, 20000, 'invite link');
    const link = await ev(`document.querySelector('[data-testid="invite-link"]').value`);
    if (!/^https:\/\/theraghavraman\.github\.io\/riya\/play\/online\/#[a-z2-9]{12}\.[a-z2-9]{24}$/.test(link)) throw new Error('invite link: ' + link);
    await sleep(12000);
    notes.push(await ev(`/relay can be reached|can.t reach/i.test(${text})`) ? 'relays: none reachable' : 'relays: reachable');
    await shot('online');
  });

  await step('About page links the source code', async () => {
    await open('/about/');
    for (const part of ['github.com/theraghavraman/riya/archive/', 'engine-source-v19.0.1', 'Fairy-Stockfish/archive/'])
      if (!await ev(`!!document.querySelector('a[href*="${part}"]')`)) throw new Error('missing source link: ' + part);
  });

  await step('saves a marker for the restart check', async () => {
    await open('/');
    await ev(`localStorage.setItem('riya-app-check', 'kept')`);
  });
} else {
  await step('data kept after a restart', async () => {
    await until(`document.readyState === 'complete'`, 30000, 'page load');
    if (await ev(`localStorage.getItem('riya-app-check')`) !== 'kept') throw new Error('local data was lost');
  });
}

console.log('notes:', notes.join('; ') || 'none');
writeFileSync(`check-android-${mode}.txt`, [...problems, ...notes].join('\n') + '\n');
ws.close();
if (problems.length) { console.log(`${problems.length} problem(s)`); process.exit(1); }
console.log('all checks passed');
