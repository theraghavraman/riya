// Online play between two browsers, simulated in memory: delays, lost messages,
// disconnects, reloads (a new controller from the saved record), a lying peer,
// and a clock the test can move forward.
import { test } from "node:test";
import assert from "node:assert/strict";
import { OnlineGameController, sameGame, type PeerChannel, type RoomProblem, type TableRecord, type WireMessage } from "../src/online/OnlineGameController";
import { applyMove, createGame, mergeGames, parseGame, type OnlineGame } from "../src/online/game";

class Net {
  ends = new Map<string, Endpoint>();
  drop: (msg: WireMessage, from: string, to: string) => boolean = () => false;
  latency = 2;
  connect(userId: string): Endpoint {
    const ep = new Endpoint(this, userId);
    for (const other of this.ends.values()) { setTimeout(() => { other.joinHandlers.forEach(h => h(userId)); ep.joinHandlers.forEach(h => h(other.selfId)); }, this.latency); }
    this.ends.set(userId, ep);
    return ep;
  }
  disconnect(userId: string) {
    this.ends.delete(userId);
    for (const other of this.ends.values()) other.leaveHandlers.forEach(h => h(userId));
  }
  deliver(msg: WireMessage, from: string, to?: string) {
    const copy = JSON.parse(JSON.stringify(msg));
    for (const [id, ep] of this.ends) {
      if (id === from || (to && id !== to) || this.drop(copy, from, id)) continue;
      setTimeout(() => { if (this.ends.get(id) === ep) ep.msgHandlers.forEach(h => h(copy, from)); }, this.latency);
    }
  }
}
class Endpoint implements PeerChannel {
  msgHandlers: ((m: unknown, from: string) => void)[] = [];
  joinHandlers: ((id: string) => void)[] = [];
  leaveHandlers: ((id: string) => void)[] = [];
  problemHandlers: ((p: RoomProblem) => void)[] = [];
  constructor(private net: Net, readonly selfId: string) {}
  send(message: WireMessage, to?: string) { if (this.net.ends.get(this.selfId) === this) this.net.deliver(message, this.selfId, to); }
  onMessage(h: (m: unknown, from: string) => void) { this.msgHandlers.push(h); }
  onJoin(h: (id: string) => void) { this.joinHandlers.push(h); }
  onLeave(h: (id: string) => void) { this.leaveHandlers.push(h); }
  onProblem(h: (p: RoomProblem) => void) { this.problemHandlers.push(h); }
  close() { if (this.net.ends.get(this.selfId) === this) this.net.disconnect(this.selfId); }
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
async function until(fn: () => boolean, ms = 3000, what = "condition") {
  const t = Date.now();
  while (!fn()) { if (Date.now() - t > ms) throw new Error(`timed out waiting for ${what}`); await sleep(5); }
}
function table(role: "host" | "guest", extra: Partial<TableRecord> = {}): TableRecord {
  return { roomId: "room1", key: "k", role, hostColor: "w", tc: null, name: role === "host" ? "Asha" : "Ben", game: null, turnStartedAt: null, updatedAt: 0, ...extra };
}
function player(net: Net, id: string, record: TableRecord, opts: { now?: () => number } = {}) {
  const saved: { record: TableRecord | null } = { record: null };
  const c = new OnlineGameController(record, { save: r => { saved.record = JSON.parse(JSON.stringify(r)); } }, { beatMs: 40, ...opts });
  c.attach(net.connect(id));
  return { c, saved };
}
const plies = (c: OnlineGameController) => c.getState().game?.moves.length ?? -1;

test("a friend joins, gets the other seat, and both boards stay in step", async () => {
  const net = new Net();
  const host = player(net, "host", table("host"));
  const guest = player(net, "guest", table("guest"));
  await until(() => !!guest.c.getState().game, 3000, "seat");
  assert.equal(host.c.getState().myColor, "w");
  assert.equal(guest.c.getState().myColor, "b");
  await until(() => guest.c.getState().game?.names.host === "Asha" && host.c.getState().game?.names.guest === "Ben", 3000, "names");
  assert.equal(guest.c.move("e7", "e5"), false, "not Black's turn");
  assert.equal(host.c.move("e2", "e5"), false, "illegal move");
  assert.equal(host.c.move("e2", "e4"), true);
  await until(() => plies(guest.c) === 1);
  assert.equal(guest.c.move("e7", "e5"), true);
  await until(() => plies(host.c) === 2);
  assert.ok(sameGame(host.c.getState().game, guest.c.getState().game));
  assert.equal(guest.saved.record?.game?.moves.join(" "), "e2e4 e7e5", "each browser keeps its own copy");
  host.c.detach(); guest.c.detach();
});

test("a lost move message is recovered by the regular comparison of copies", async () => {
  const net = new Net();
  const host = player(net, "host", table("host"));
  const guest = player(net, "guest", table("guest"));
  await until(() => !!guest.c.getState().game);
  let dropped = 0;
  net.drop = (m) => m.t === "move" && dropped++ === 0;
  host.c.move("d2", "d4");
  await until(() => plies(guest.c) === 1, 3000, "resync after a dropped move");
  assert.equal(dropped >= 1, true);
  host.c.detach(); guest.c.detach();
});

test("a player who reloads or reconnects continues the same game", async () => {
  const net = new Net();
  const host = player(net, "host", table("host"));
  let guest = player(net, "guest", table("guest"));
  await until(() => !!guest.c.getState().game);
  host.c.move("e2", "e4");
  await until(() => plies(guest.c) === 1);
  guest.c.move("c7", "c5");
  await until(() => plies(host.c) === 2);
  guest.c.detach(); // closes the page
  await until(() => !host.c.getState().opponentOnline, 3000, "left");
  host.c.move("g1", "f3");
  const stored = guest.saved.record!;
  guest = player(net, "guest", stored); // reopens the link
  await until(() => plies(guest.c) === 3, 3000, "caught up after reconnecting");
  assert.equal(guest.c.getState().myColor, "b");
  assert.equal(host.c.getState().opponentOnline, true);
  host.c.detach(); guest.c.detach();
});

test("resignation, then a rematch with colours swapped", async () => {
  const net = new Net();
  const host = player(net, "host", table("host"));
  const guest = player(net, "guest", table("guest"));
  await until(() => !!guest.c.getState().game);
  host.c.move("e2", "e4");
  await until(() => plies(guest.c) === 1);
  guest.c.resign();
  await until(() => !!host.c.getState().game?.result);
  assert.deepEqual([host.c.getState().game!.result!.result, host.c.getState().game!.result!.termination], ["1-0", "resign"]);
  guest.c.requestRematch();
  await until(() => host.c.getState().rematch.them, 3000, "rematch request");
  host.c.requestRematch();
  await until(() => guest.c.getState().game?.number === 2, 3000, "rematch starts");
  assert.equal(guest.c.getState().myColor, "w");
  assert.equal(host.c.getState().myColor, "b");
  assert.equal(guest.c.getState().game!.moves.length, 0);
  host.c.detach(); guest.c.detach();
});

test("draw offers can be declined or accepted", async () => {
  const net = new Net();
  const host = player(net, "host", table("host"));
  const guest = player(net, "guest", table("guest"));
  await until(() => !!guest.c.getState().game);
  host.c.offerDraw();
  await until(() => guest.c.getState().drawOffer?.by === "them");
  guest.c.declineDraw();
  await until(() => host.c.getState().notice?.text === "Draw offer declined.");
  host.c.move("e2", "e4");
  await until(() => plies(guest.c) === 1);
  guest.c.offerDraw();
  await until(() => host.c.getState().drawOffer?.by === "them");
  host.c.acceptDraw();
  await until(() => guest.c.getState().game?.result?.termination === "agreement");
  assert.equal(host.c.getState().game?.result?.result, "1/2-1/2");
  host.c.detach(); guest.c.detach();
});

test("a lying peer can't declare a win it hasn't earned", async () => {
  const net = new Net();
  const host = player(net, "host", table("host"));
  const guest = player(net, "guest", table("guest"));
  await until(() => !!guest.c.getState().game);
  const game = host.c.getState().game!;
  const cheat = net.ends.get("guest")!;
  for (const [termination, winner] of [["resign", "b"], ["abandoned", "b"], ["agreement", null], ["timeout", "b"], ["checkmate", "b"]] as const) {
    cheat.send({ t: "end", v: 1, gameId: game.id, result: { result: winner ? "0-1" : "1/2-1/2", winner, termination, plies: 0 } });
  }
  cheat.send({ t: "sync", v: 1, host: false, name: "Ben", game: { ...game, result: { result: "0-1", winner: "b", termination: "resign", plies: 0 } } });
  await sleep(150);
  assert.equal(host.c.getState().game?.result, null, "no forged result is accepted");
  host.c.detach(); guest.c.detach();
});

test("a malformed game ending from the other browser is ignored, not stored", async () => {
  const net = new Net();
  const host = player(net, "host", table("host"));
  const guest = player(net, "guest", table("guest"));
  await until(() => !!guest.c.getState().game);
  assert.equal(host.c.move("e2", "e4"), true);
  await until(() => plies(guest.c) === 1);
  const game = host.c.getState().game!;
  const cheat = net.ends.get("guest")!;
  // Each would give the host the win if its shape weren't checked.
  const bad = [
    { result: "1-0", winner: "w", termination: "resign", plies: "1" },
    { result: "1-0", winner: "w", termination: "resign", plies: 99 },
    { result: "1-0", winner: "w", termination: "resign", plies: -1 },
    { result: "<b>won</b>", winner: "w", termination: "resign", plies: 1 },
    { result: "1-0", winner: "w", termination: "resign", plies: 1, extra: "x".repeat(100_000) },
    { result: "1-0", winner: "w", termination: "made-up", plies: 1 },
    { result: "1-0", winner: "white", termination: "resign", plies: 1 },
    null, "resign", 42,
  ];
  for (const result of bad) cheat.send({ t: "end", v: 1, gameId: game.id, result } as unknown as WireMessage);
  await sleep(150);
  const r = host.c.getState().game?.result;
  // Only the well-formed entry may count; the oversized field is dropped.
  if (r) assert.deepEqual(r, { result: "1-0", winner: "w", termination: "resign", plies: 1 });
  assert.ok(!JSON.stringify(host.saved.record).includes("xxxxxxxx"), "nothing extra is stored");
  assert.ok(!JSON.stringify(host.saved.record).includes("<b>"), "no made-up result text is stored");
  host.c.detach(); guest.c.detach();
});

test("clocks: a player who runs out of time loses, and the opponent's claim works if they vanish", async () => {
  let now = 1_000_000;
  const clock = () => now;
  const net = new Net();
  const host = player(net, "host", table("host", { tc: { initialSec: 60, incrementSec: 2 } }), { now: clock });
  const guest = player(net, "guest", table("guest"), { now: clock });
  await until(() => !!guest.c.getState().game);
  host.c.move("e2", "e4"); await until(() => plies(guest.c) === 1);
  now += 30_000; // first moves are untimed
  guest.c.move("e7", "e5"); await until(() => plies(host.c) === 2);
  assert.equal(host.c.remaining("w"), 60_000);
  now += 10_000;
  assert.equal(host.c.remaining("w"), 50_000);
  host.c.move("g1", "f3"); await until(() => plies(guest.c) === 3);
  assert.equal(guest.c.getState().game!.clocks[2], 52_000, "increment added after the clock started");
  // Black disappears and lets the clock run out.
  guest.c.detach();
  now += 61_000 + 3_500;
  await until(() => host.c.getState().claim === "flag", 3000, "flag claim offered");
  host.c.claimWin();
  assert.deepEqual([host.c.getState().game?.result?.result, host.c.getState().game?.result?.termination], ["1-0", "timeout"]);
  host.c.detach();
});

test("a player's own clock reaching zero ends the game for both", async () => {
  let now = 5_000_000;
  const net = new Net();
  const host = player(net, "host", table("host", { tc: { initialSec: 60, incrementSec: 0 } }), { now: () => now });
  const guest = player(net, "guest", table("guest"), { now: () => now });
  await until(() => !!guest.c.getState().game);
  host.c.move("e2", "e4"); await until(() => plies(guest.c) === 1);
  guest.c.move("e7", "e5"); await until(() => plies(host.c) === 2);
  now += 61_000; // White's turn, White's own device sees the flag fall
  await until(() => guest.c.getState().game?.result?.termination === "timeout", 3000, "timeout reported");
  assert.equal(guest.c.getState().game?.result?.result, "0-1");
  host.c.detach(); guest.c.detach();
});

test("a friend who left for a minute can be claimed against; before two moves the game can be aborted", async () => {
  let now = 9_000_000;
  const net = new Net();
  const host = player(net, "host", table("host"), { now: () => now });
  const guest = player(net, "guest", table("guest"), { now: () => now });
  await until(() => !!guest.c.getState().game);
  assert.equal(host.c.canAbort(), true);
  host.c.move("e2", "e4"); await until(() => plies(guest.c) === 1);
  guest.c.move("e7", "e5"); await until(() => plies(host.c) === 2);
  assert.equal(host.c.canAbort(), false);
  guest.c.detach();
  await until(() => !host.c.getState().opponentOnline);
  now += 59_000; await sleep(150);
  assert.equal(host.c.getState().claim, null, "not before a minute");
  now += 2_000;
  await until(() => host.c.getState().claim === "abandon");
  host.c.claimWin();
  assert.equal(host.c.getState().game?.result?.termination, "abandoned");
  host.c.detach();
});

test("the host can lose its copy and continue from the friend's; a third browser is kept out", async () => {
  const net = new Net();
  let host = player(net, "host", table("host"));
  const guest = player(net, "guest", table("guest"));
  await until(() => !!guest.c.getState().game);
  host.c.move("e2", "e4"); await until(() => plies(guest.c) === 1);
  host.c.detach();
  host = player(net, "host", table("host")); // site data cleared: no stored game
  await until(() => plies(host.c) === 1, 3000, "host restored from the guest's copy");
  assert.equal(host.c.getState().myColor, "w");
  const intruder = player(net, "intruder", table("guest"));
  await until(() => intruder.c.getState().excluded, 3000, "intruder excluded");
  assert.equal(intruder.c.getState().myColor, null);
  host.c.detach(); guest.c.detach(); intruder.c.detach();
});

test("a friend switching devices takes over their empty seat", async () => {
  const net = new Net();
  const host = player(net, "host", table("host"));
  const phone = player(net, "phone", table("guest"));
  await until(() => !!phone.c.getState().game);
  host.c.move("e2", "e4"); await until(() => plies(phone.c) === 1);
  phone.c.detach();
  await until(() => !host.c.getState().opponentOnline);
  const laptop = player(net, "laptop", table("guest"));
  await until(() => laptop.c.getState().myColor === "b" && plies(laptop.c) === 1, 3000, "seat handed over");
  host.c.detach(); laptop.c.detach();
});

test("merging copies is order-independent and the earliest ending wins", () => {
  let g: OnlineGame = createGame({ white: "a", black: "b", tc: null });
  for (const [uci, side] of [["e2e4", "w"], ["e7e5", "b"], ["g1f3", "w"]] as const) g = applyMove(g, uci, side, null)!;
  const short = { ...g, moves: g.moves.slice(0, 2), clocks: g.clocks.slice(0, 2) };
  const resigned = { ...short, result: { result: "1-0" as const, winner: "w" as const, termination: "resign" as const, plies: 2 } };
  assert.ok(sameGame(mergeGames(g, short), mergeGames(short, g)));
  assert.equal(mergeGames(short, g)!.moves.length, 3);
  const both = mergeGames(g, resigned)!;
  assert.ok(sameGame(both, mergeGames(resigned, g)));
  assert.equal(both.moves.length, 2, "moves after a resignation are dropped");
  const rematch = createGame({ white: "b", black: "a", tc: null, number: 2 });
  assert.equal(mergeGames(both, rematch)!.number, 2);
  assert.equal(mergeGames(rematch, both)!.number, 2);
});

test("records from the other browser are checked before use", () => {
  const g = createGame({ white: "a", black: "b", tc: { initialSec: 300, incrementSec: 0 } });
  assert.equal(parseGame({ ...g, moves: ["e2e4", "e2e4"] })!.moves.length, 1, "an illegal move and everything after it is dropped");
  assert.equal(parseGame({ ...g, white: "a", black: "a" }), null);
  assert.equal(parseGame({ ...g, tc: { initialSec: -1, incrementSec: 0 } }), null);
  assert.equal(parseGame({ ...g, names: { a: "  Asha\u0007  ", b: "x".repeat(80) } })!.names.a, "Asha");
  assert.equal(parseGame({ ...g, names: { b: "x".repeat(80) } })!.names.b.length, 24);
  assert.equal(parseGame("nonsense"), null);
});
