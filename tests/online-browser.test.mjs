// Two separate browsers play a friend game through the real UI over real WebRTC.
// Signalling uses a local relay instead of the public Nostr relays, so build first with:
//   NEXT_PUBLIC_P2P_TEST_RELAY=ws://127.0.0.1:4310 npm run build
// (never deploy that build: it only talks to the local test relay).
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
if (existsSync(".env")) process.loadEnvFile(".env");
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : "playwright");
const relayUrl = "ws://127.0.0.1:4310";
assert.ok(readFileSync("out/play/online/index.html", "utf8").includes(relayUrl), `Build with NEXT_PUBLIC_P2P_TEST_RELAY=${relayUrl} first`);
const port = 4174, base = process.env.NEXT_PUBLIC_BASE_PATH ?? "", site = `http://127.0.0.1:${port}${base}`;
const server = spawn(process.execPath, ["scripts/serve-static.mjs"], { env: { ...process.env, PORT: String(port) }, stdio: ["ignore", "pipe", "inherit"] });
const relay = spawn(process.execPath, ["scripts/test-relay.mjs"], { env: { ...process.env, RELAY_PORT: "4310" }, stdio: ["ignore", "pipe", "inherit"] });
const delay = ms => new Promise(r => setTimeout(r, ms));
let browser;
try {
  for (let i = 0; i < 100; i++) { try { if ((await fetch(`${site}/`)).ok) break; } catch {} await delay(100); }
  // Same-machine peers: expose host candidates instead of mDNS names.
  browser = await chromium.launch({ headless: true, args: ["--disable-features=WebRtcHideLocalIpsWithMdns"] });
  const errors = [];
  const key = `chess-platform:${base || "/"}:preferences-v1`;
  async function player(label, viewport) {
    const context = await browser.newContext({ viewport });
    await context.addInitScript(k => localStorage.setItem(k, JSON.stringify({ boardView: "2d", confirmResign: false })), key);
    const page = await context.newPage();
    page.on("pageerror", e => errors.push(`${label}: ${e.message}`));
    page.on("console", m => { if (m.type() === "error") errors.push(`${label}: ${m.text()}`); });
    page.setDefaultTimeout(20000);
    return { context, page };
  }
  const host = await player("host", { width: 1280, height: 900 });
  const guest = await player("guest", { width: 390, height: 844 });
  await host.page.goto(`${site}/play/online/`, { waitUntil: "networkidle" });
  await host.page.getByLabel("Your name").fill("Asha");
  await host.page.getByRole("button", { name: "White", exact: true }).click();
  await host.page.getByLabel("Clock").selectOption("3+2");
  await host.page.getByRole("button", { name: "Create invite link" }).click();
  const link = await host.page.getByTestId("invite-link").inputValue();
  assert.match(link, /\/play\/online\/#[a-z2-9]{12}\.[a-z2-9]{24}$/);
  await guest.page.goto(link, { waitUntil: "networkidle" });
  await guest.page.getByLabel("Your name").fill("Ben");
  await guest.page.getByRole("button", { name: "Join game" }).click();
  const hb = host.page.getByTestId("online-game"), gb = guest.page.getByTestId("online-game");
  await hb.waitFor(); await gb.waitFor();
  assert.equal(await gb.getAttribute("data-orientation"), "black");
  await host.page.getByTestId("online-connection").filter({ hasText: "Connected to Ben" }).waitFor();
  console.log("PASS invite link, join, seats and names");
  async function click(page, board, from, to) {
    const orient = await board.getAttribute("data-orientation");
    const xy = async sq => { const b = await board.boundingBox(); const f = sq.charCodeAt(0) - 97, r = Number(sq[1]); const [c, row] = orient === "white" ? [f, 8 - r] : [7 - f, r - 1]; return [b.x + (c + .5) * b.width / 8, b.y + (row + .5) * b.height / 8]; };
    await page.waitForTimeout(250);
    await page.mouse.click(...await xy(from)); await page.waitForTimeout(60); await page.mouse.click(...await xy(to));
  }
  const ply = (page, n) => page.locator(`[data-ply="${n}"]`).waitFor();
  const moves = [[host, hb, "e2", "e4", guest], [guest, gb, "e7", "e5", host], [host, hb, "g1", "f3", guest], [guest, gb, "b8", "c6", host]];
  for (const [i, [who, board, from, to, other]] of moves.entries()) { await click(who.page, board, from, to); await ply(other.page, i + 1); }
  assert.equal(await host.page.getByRole("timer").count(), 2);
  console.log("PASS real-time moves in both directions with clocks");
  const intruder = await player("intruder", { width: 1280, height: 900 });
  await intruder.page.goto(link, { waitUntil: "networkidle" });
  await intruder.page.getByRole("button", { name: "Join game" }).click();
  await intruder.page.getByRole("heading", { name: "This game already has two players" }).waitFor();
  await intruder.context.close();
  console.log("PASS a third browser with the link is kept out");
  await guest.page.reload({ waitUntil: "networkidle" });
  await ply(guest.page, 4);
  await host.page.getByTestId("online-connection").filter({ hasText: "Connected to Ben" }).waitFor();
  await click(host.page, hb, "f1", "b5"); await ply(guest.page, 5);
  assert.equal(await guest.page.locator('[data-ply="5"]').innerText(), "Bb5");
  console.log("PASS reload mid-game resumes the same game");
  await guest.page.getByRole("button", { name: "Previous move" }).click();
  assert.match(await guest.page.getByTestId("online-status").innerText(), /Viewing move/);
  await guest.page.getByRole("button", { name: "Latest move" }).click();
  await host.page.getByRole("button", { name: "Draw" }).click();
  await guest.page.getByRole("button", { name: "Decline" }).click();
  await host.page.getByText("Draw offer declined.").waitFor();
  await guest.page.getByRole("button", { name: "Resign" }).click();
  await host.page.getByTestId("online-result").filter({ hasText: "You won by resignation" }).waitFor();
  console.log("PASS move review arrows, draw offer, resignation");
  await guest.page.getByRole("button", { name: "Rematch" }).click();
  await host.page.getByRole("button", { name: "Accept rematch" }).click();
  await guest.page.waitForFunction(() => document.querySelector('[data-testid="online-game"]')?.getAttribute("data-orientation") === "white");
  assert.equal(await hb.getAttribute("data-orientation"), "black");
  assert.equal(await host.page.getByText("Draw offer declined.").count(), 0, "notices from the last game are cleared");
  await host.page.goto(`${site}/games/`, { waitUntil: "networkidle" });
  await host.page.getByRole("heading", { name: "Games with friends" }).waitFor();
  assert.equal(await host.page.getByRole("row").filter({ hasText: "Ben" }).count(), 1);
  console.log("PASS rematch with colours swapped; finished game listed in My games");
  await guest.page.getByTestId("online-connection").filter({ hasText: "is not connected" }).waitFor();
  console.log("PASS opponent leaving is shown");
  assert.deepEqual(errors, [], "Uncaught errors or CSP violations");
  console.log("PASS online play browser acceptance");
} finally {
  await browser?.close(); server.kill(); relay.kill();
}
