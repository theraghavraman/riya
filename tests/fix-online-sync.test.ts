// Fixes to online play: a peer can't rewrite a finished game, overwrite this
// player's recorded times, report more time than it could have, or take moves
// back by sending a contradicting move list.
import { test } from "node:test";
import assert from "node:assert/strict";
import { OnlineGameController, worthAnswering, type PeerChannel, type RoomProblem, type TableRecord, type WireMessage } from "../src/online/OnlineGameController";
import { applyMove, createGame, mergeGames, parseGame, type OnlineGame } from "../src/online/game";

class Net {
  ends = new Map<string, Endpoint>();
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
      if (id === from || (to && id !== to)) continue;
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
  const c = new OnlineGameController(record, { save: () => {} }, { beatMs: 40, ...opts });
  c.attach(net.connect(id));
  return c;
}
const plies = (c: OnlineGameController) => c.getState().game?.moves.length ?? -1;
const sync = (game: OnlineGame, host = false): WireMessage => ({ t: "sync", v: 1, host, name: host ? "Asha" : "Ben", game });

function play(moves: [string, "w" | "b", number | null][], tc: OnlineGame["tc"] = null): OnlineGame {
  let g = createGame({ white: "a", black: "b", tc });
  for (const [uci, side, clock] of moves) g = applyMove(g, uci, side, clock)!;
  return g;
}

test("1: once the game is over here, the other side can't replace the ending with an earlier one", async () => {
  const net = new Net();
  const host = player(net, "host", table("host"));
  const guest = player(net, "guest", table("guest"));
  await until(() => !!guest.getState().game);
  host.move("e2", "e4"); await until(() => plies(guest) === 1);
  guest.resign();
  await until(() => host.getState().game?.result?.termination === "resign");
  const finished = host.getState().game!;
  const cheat = net.ends.get("guest")!;
  for (const [termination, plies] of [["timeout", 0], ["abandoned", 1], ["resign", 0]] as const) {
    cheat.send(sync({ ...finished, result: { result: "0-1", winner: "b", termination, plies } }));
  }
  cheat.send({ t: "end", v: 1, gameId: finished.id, result: { result: "0-1", winner: "b", termination: "timeout", plies: 1 } });
  await sleep(150);
  assert.deepEqual(host.getState().game?.result, { result: "1-0", winner: "w", termination: "resign", plies: 1 });
  assert.equal(plies(host), 1);
  host.detach(); guest.detach();
});

test("1: a position ending must match the position: result, winner and reason", async () => {
  const net = new Net();
  const host = player(net, "host", table("host"));
  const guest = player(net, "guest", table("guest"));
  await until(() => !!guest.getState().game);
  host.move("f2", "f3"); await until(() => plies(guest) === 1);
  guest.move("e7", "e5"); await until(() => plies(host) === 2);
  host.move("g2", "g4"); await until(() => plies(guest) === 3);
  // White's browser sends a copy where Black has mated, but calls it a White win.
  const game = guest.getState().game!;
  const cheat = net.ends.get("host")!;
  cheat.send(sync({ ...game, moves: [...game.moves, "d8h4"], clocks: [...game.clocks, 0], result: { result: "1-0", winner: "w", termination: "checkmate", plies: 4 } }, true));
  await sleep(150);
  assert.deepEqual(guest.getState().game?.result, { result: "0-1", winner: "b", termination: "checkmate", plies: 4 }, "the position's own result stands");
  host.detach(); guest.detach();
});

test("1: a stalemate claim on a position that isn't over is ignored", async () => {
  const net = new Net();
  const host = player(net, "host", table("host"));
  const guest = player(net, "guest", table("guest"));
  await until(() => !!guest.getState().game);
  host.move("e2", "e4"); await until(() => plies(guest) === 1);
  const game = host.getState().game!;
  net.ends.get("guest")!.send(sync({ ...game, result: { result: "1/2-1/2", winner: null, termination: "stalemate", plies: 1 } }));
  await sleep(150);
  assert.equal(host.getState().game?.result ?? null, null);
  host.detach(); guest.detach();
});

test("2: merging keeps this browser's recorded times for moves it already has", () => {
  const tc = { initialSec: 60, incrementSec: 0 };
  const local = play([["e2e4", "w", 60_000], ["e7e5", "b", 60_000], ["g1f3", "w", 50_000]], tc);
  const theirs = applyMove({ ...local, clocks: [0, 0, 0] }, "b8c6", "b", 45_000)!;
  const merged = mergeGames(local, theirs)!;
  assert.deepEqual(merged.moves, ["e2e4", "e7e5", "g1f3", "b8c6"]);
  assert.deepEqual(merged.clocks, [60_000, 60_000, 50_000, 45_000], "own entries kept, the new move's entry taken");
  // No entry can be more than that side could have had.
  const inflated = parseGame({ ...local, clocks: [60_000, 999_000, 900_000] })!;
  assert.deepEqual(inflated.clocks, [60_000, 60_000, 60_000]);
});

test("2: a peer can't make this player flag by zeroing their recorded times", async () => {
  let now = 1_000_000;
  const net = new Net();
  const host = player(net, "host", table("host", { tc: { initialSec: 60, incrementSec: 0 } }), { now: () => now });
  const guest = player(net, "guest", table("guest"), { now: () => now });
  await until(() => !!guest.getState().game);
  host.move("e2", "e4"); await until(() => plies(guest) === 1);
  guest.move("e7", "e5"); await until(() => plies(host) === 2);
  now += 5_000;
  host.move("g1", "f3"); await until(() => plies(guest) === 3);
  const game = guest.getState().game!;
  net.ends.get("guest")!.send(sync({ ...game, clocks: game.clocks.map(() => 0) }));
  await sleep(150);
  assert.equal(host.getState().game?.result ?? null, null, "no flag");
  assert.equal(host.remaining("w"), 55_000);
  host.detach(); guest.detach();
});

test("3: the opponent's reported time is capped to what this device measured, plus slack", async () => {
  let now = 2_000_000;
  const net = new Net();
  const host = player(net, "host", table("host", { tc: { initialSec: 60, incrementSec: 2 } }), { now: () => now });
  const guest = player(net, "guest", table("guest"), { now: () => now });
  await until(() => !!guest.getState().game);
  host.move("e2", "e4"); await until(() => plies(guest) === 1);
  guest.move("e7", "e5"); await until(() => plies(host) === 2);
  host.move("g1", "f3"); await until(() => plies(guest) === 3);
  now += 10_000;
  const g = host.getState().game!;
  net.ends.get("guest")!.send({ t: "move", v: 1, gameId: g.id, ply: 3, uci: "b8c6", clock: 600_000 });
  await until(() => plies(host) === 4, 3000, "move applied");
  assert.equal(host.getState().game!.clocks[3], 60_000 - 10_000 + 2_000 + 1_500);
  host.detach(); guest.detach();
});

test("3: an honest report within the slack is kept as sent", async () => {
  let now = 3_000_000;
  const net = new Net();
  const host = player(net, "host", table("host", { tc: { initialSec: 60, incrementSec: 0 } }), { now: () => now });
  const guest = player(net, "guest", table("guest"), { now: () => now });
  await until(() => !!guest.getState().game);
  host.move("e2", "e4"); await until(() => plies(guest) === 1);
  guest.move("e7", "e5"); await until(() => plies(host) === 2);
  host.move("g1", "f3"); await until(() => plies(guest) === 3);
  now += 4_000;
  guest.move("b8", "c6"); await until(() => plies(host) === 4);
  assert.equal(host.getState().game!.clocks[3], 56_000);
  assert.equal(guest.getState().game!.clocks[3], 56_000);
  host.detach(); guest.detach();
});

test("4: a copy whose moves contradict the local ones is ignored and answered with the local copy", async () => {
  const net = new Net();
  const host = player(net, "host", table("host"));
  const guest = player(net, "guest", table("guest"));
  await until(() => !!guest.getState().game);
  host.move("e2", "e4"); await until(() => plies(guest) === 1);
  guest.move("e7", "e5"); await until(() => plies(host) === 2);
  host.move("g1", "f3"); await until(() => plies(guest) === 3);
  const before = host.getState().game!;
  const cheat = net.ends.get("guest")!;
  const replies: OnlineGame[] = [];
  cheat.onMessage((m) => { const w = m as WireMessage; if (w.t === "sync" && w.game) replies.push(w.game); });
  await sleep(600); // replies to one browser are limited to two a second
  replies.length = 0;
  cheat.send(sync({ ...before, moves: ["e2e4", "c7c5"], clocks: [0, 0] }));
  await until(() => replies.length > 0, 3000, "reply with own copy");
  assert.deepEqual(host.getState().game!.moves, ["e2e4", "e7e5", "g1f3"], "no unauthorised takeback");
  assert.deepEqual(replies.at(-1)!.moves, ["e2e4", "e7e5", "g1f3"]);
  host.detach(); guest.detach();
});

test("4: mergeGames ignores a contradicting copy but still extends a matching one", () => {
  const local = play([["e2e4", "w", null], ["e7e5", "b", null], ["g1f3", "w", null]]);
  const fork = play([["e2e4", "w", null], ["c7c5", "b", null]]);
  assert.deepEqual(mergeGames(local, { ...fork, id: local.id })!.moves, local.moves);
  const ahead = applyMove(local, "b8c6", "b", null)!;
  assert.deepEqual(mergeGames(local, ahead)!.moves, ahead.moves);
});

test("copies that differ only where neither side would take the other's version need no answer", () => {
  const tc = { initialSec: 60, incrementSec: 0 };
  const a = play([["e2e4", "w", 60_000], ["e7e5", "b", 60_000], ["g1f3", "w", 50_000]], tc);
  assert.equal(worthAnswering(a, { ...a, clocks: [60_000, 60_000, 51_000] }), false, "clock entries only");
  assert.equal(worthAnswering(a, applyMove(a, "b8c6", "b", 50_000)), true, "they have a move this side lacks");
  assert.equal(worthAnswering(a, { ...a, moves: a.moves.slice(0, 2), clocks: a.clocks.slice(0, 2) }), true, "this side has a move they lack");
  const resign = { ...a, result: { result: "1-0" as const, winner: "w" as const, termination: "resign" as const, plies: 3 } };
  const abandoned = { ...a, result: { result: "1-0" as const, winner: "w" as const, termination: "abandoned" as const, plies: 3 } };
  assert.equal(worthAnswering(resign, abandoned), false, "both finished");
  assert.equal(worthAnswering(resign, a), true, "they haven't seen the ending");
});
