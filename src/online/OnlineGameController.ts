// Runs one table (a room shared by two friends) over any message channel.
//
// Neither browser is a server. The player who created the invite ("host") only
// decides the seats and starts each game; after that both sides are equal: each
// checks every move itself, keeps its own clock, and the two copies of the game
// are compared every few seconds and merged (see mergeGames) so they converge
// after lost messages, reloads or a dropped connection.

import type { Move } from "chess.js";
import type { TimeControl } from "@/lib/timeControls";
import { playSound } from "@/lib/sounds";
import type { Side } from "@/game/rules";
import {
  PROTOCOL_VERSION, applyMove, automaticResult, bankedClocks, clockRunning, colorOf, createGame, mergeGames, movesAgree, other, parseGame,
  parseResult, replay, sanitizeName, sideToMove, timeoutResult, verboseHistory, winResult,
  type OnlineGame, type OnlineResult,
} from "./game";

// ---- channel to the other browser ----

export type RoomProblem =
  | { kind: "full" }
  | { kind: "relays"; message: string }
  | { kind: "relays-ok" }
  | { kind: "direct-failed"; turnConfigured: boolean }
  | { kind: "other"; message: string };

export interface PeerChannel {
  /** This browser's stable user id. */
  readonly selfId: string;
  /** Sends to everyone at the table, or to one user. */
  send(message: WireMessage, toUserId?: string): void;
  onMessage(handler: (message: unknown, fromUserId: string) => void): void;
  onJoin(handler: (userId: string) => void): void;
  onLeave(handler: (userId: string) => void): void;
  onProblem(handler: (problem: RoomProblem) => void): void;
  close(): void;
}

export type WireMessage =
  | { t: "sync"; v: number; host: boolean; name: string; game: OnlineGame | null }
  | { t: "move"; v: number; gameId: string; ply: number; uci: string; clock: number | null }
  | { t: "end"; v: number; gameId: string; result: OnlineResult }
  | { t: "draw"; v: number; gameId: string; ply: number; action: "offer" | "accept" | "decline" }
  | { t: "rematch"; v: number; gameId: string; want: boolean }
  | { t: "beat"; v: number; gameId: string | null; plies: number; ended: boolean };

// ---- what each browser stores about a table ----

export interface TableRecord {
  roomId: string;
  key: string;
  role: "host" | "guest";
  /** Host only: the colour the host wanted, used when the first game is created. */
  hostColor: Side | "random";
  /** Host only: the clock for new games at this table. */
  tc: TimeControl | null;
  name: string;
  game: OnlineGame | null;
  /** Wall-clock time (ms) when the current turn began on this device. */
  turnStartedAt: number | null;
  /** Draw offers this player made, as "gameId:ply", so an acceptance that arrives late still counts. */
  drawOffers?: string[];
  updatedAt: number;
}

export interface TableStore {
  save(record: TableRecord): void;
}

export type ClaimKind = "flag" | "abandon";

export interface OnlineState {
  connection: "connecting" | "ready" | "problem";
  problem: RoomProblem | null;
  selfId: string | null;
  opponentId: string | null;
  opponentOnline: boolean;
  /** When the opponent was last seen leaving (ms), for the "left" notice and the abandon claim. */
  opponentLeftAt: number | null;
  /** Someone else is already playing at this table. */
  excluded: boolean;
  game: OnlineGame | null;
  myColor: Side | null;
  history: Move[];
  drawOffer: { by: "me" | "them"; ply: number } | null;
  rematch: { me: boolean; them: boolean };
  claim: ClaimKind | null;
  /** Last notice for the player, e.g. a declined draw offer. */
  notice: { text: string; id: number } | null;
}

export interface ClockSnapshot { w: number; b: number; running: Side | null }

export const BEAT_MS = 4_000;
export const FLAG_GRACE_MS = 3_000;
export const ABANDON_MS = 60_000;
/** How much more time than this device measured the opponent may report, to allow for network delay. */
export const CLOCK_SLACK_MS = 1_500;

export class OnlineGameController {
  private record: TableRecord;
  private channel: PeerChannel | null = null;
  private state: OnlineState;
  private listeners = new Set<() => void>();
  private clockListeners = new Set<() => void>();
  private clockSnap: ClockSnapshot | null = null;
  private timers: ReturnType<typeof setInterval>[] = [];
  private online = new Set<string>();
  private wants = { me: false, them: false, gameId: "" };
  private noticeId = 0;
  private lastSyncSent = "";
  private lastReplyAt = new Map<string, number>();

  private readonly now: () => number;
  private readonly beatMs: number;

  constructor(record: TableRecord, private readonly store: TableStore, options: { now?: () => number; beatMs?: number } = {}) {
    this.now = options.now ?? (() => Date.now());
    this.beatMs = options.beatMs ?? BEAT_MS;
    this.record = { ...record, game: record.game ? parseGame(record.game) : null };
    this.state = {
      connection: "connecting", problem: null, selfId: null, opponentId: null, opponentOnline: false, opponentLeftAt: null,
      excluded: false, game: null, myColor: null, history: [], drawOffer: null, rematch: { me: false, them: false }, claim: null, notice: null,
    };
    this.refresh();
  }

  // ---- external store plumbing (useSyncExternalStore) ----

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  getState = () => this.state;
  subscribeClock = (fn: () => void) => { this.clockListeners.add(fn); return () => { this.clockListeners.delete(fn); }; };
  getClock = () => this.clockSnap;
  getRecord = () => this.record;

  // ---- lifecycle ----

  attach(channel: PeerChannel) {
    this.channel = channel;
    channel.onMessage((msg, from) => this.receive(msg, from));
    channel.onJoin((id) => this.joined(id));
    channel.onLeave((id) => this.left(id));
    channel.onProblem((problem) => this.problem(problem));
    this.set({ connection: "ready", selfId: channel.selfId, problem: null });
    this.refresh();
    this.timers.push(setInterval(() => this.heartbeat(), this.beatMs));
    this.timers.push(setInterval(() => this.tick(), 100));
  }

  detach() {
    for (const t of this.timers) clearInterval(t);
    this.timers = [];
    this.channel?.close();
    this.channel = null;
  }

  // ---- player actions ----

  canMove(): boolean {
    const { game, myColor } = this.state;
    return !!game && !!myColor && !game.result && sideToMove(game) === myColor && !this.state.excluded;
  }

  move(from: string, to: string, promotion?: string): boolean {
    const game = this.record.game;
    const me = this.state.myColor;
    if (!game || !me || !this.canMove()) return false;
    if (this.checkOwnFlag()) return false;
    const { chess } = replay(game.moves);
    const candidate = chess.moves({ square: from as never, verbose: true }).find((m) => m.to === to && (!m.promotion || m.promotion === (promotion ?? "q")));
    if (!candidate) return false;
    const uci = `${candidate.from}${candidate.to}${candidate.promotion ?? ""}`;
    const clock = game.tc ? this.ownRemainingAfterMove(game) : null;
    const next = applyMove(game, uci, me, clock);
    if (!next) return false;
    this.send({ t: "move", v: PROTOCOL_VERSION, gameId: game.id, ply: game.moves.length, uci, clock });
    this.adopt(next, true);
    return true;
  }

  resign() {
    const { game, myColor } = this.state;
    if (!game || !myColor || game.result) return;
    this.end(winResult(other(myColor), "resign", game.moves.length));
  }

  /** Before both players have moved, a game can be called off with no result. */
  canAbort(): boolean {
    const game = this.state.game;
    return !!game && !game.result && game.moves.length < 2 && !!this.state.myColor;
  }

  abort() {
    const game = this.state.game;
    if (!game || !this.canAbort()) return;
    this.end({ result: "*", winner: null, termination: "aborted", plies: game.moves.length });
  }

  offerDraw() {
    const game = this.state.game;
    if (!game || game.result || !this.state.myColor || this.state.drawOffer?.by === "me") return;
    if (this.state.drawOffer?.by === "them") { this.acceptDraw(); return; }
    this.set({ drawOffer: { by: "me", ply: game.moves.length } });
    this.record = { ...this.record, drawOffers: [...(this.record.drawOffers ?? []).slice(-20), `${game.id}:${game.moves.length}`] };
    this.persist();
    this.send({ t: "draw", v: PROTOCOL_VERSION, gameId: game.id, ply: game.moves.length, action: "offer" });
  }

  acceptDraw() {
    const game = this.state.game;
    if (!game || game.result || this.state.drawOffer?.by !== "them") return;
    this.send({ t: "draw", v: PROTOCOL_VERSION, gameId: game.id, ply: game.moves.length, action: "accept" });
    this.end({ result: "1/2-1/2", winner: null, termination: "agreement", plies: game.moves.length });
  }

  declineDraw() {
    const game = this.state.game;
    if (!game || this.state.drawOffer?.by !== "them") return;
    this.send({ t: "draw", v: PROTOCOL_VERSION, gameId: game.id, ply: game.moves.length, action: "decline" });
    this.set({ drawOffer: null });
  }

  claimWin() {
    const { game, myColor, claim } = this.state;
    if (!game || !myColor || game.result || !claim) return;
    if (claim === "flag") this.end(timeoutResult(game, other(myColor)));
    else this.end(winResult(myColor, "abandoned", game.moves.length));
  }

  requestRematch() {
    const game = this.state.game;
    if (!game || !game.result || this.state.excluded) return;
    this.setWants(game.id, { me: true });
    this.send({ t: "rematch", v: PROTOCOL_VERSION, gameId: game.id, want: true });
    this.maybeStartRematch();
  }

  setName(name: string) {
    const clean = sanitizeName(name);
    this.record = { ...this.record, name: clean };
    const game = this.record.game;
    const self = this.state.selfId;
    if (game && self && colorOf(game, self)) {
      const names = { ...game.names };
      if (clean) names[self] = clean; else delete names[self];
      this.adopt({ ...game, names }, false);
    } else this.persist();
    this.sendSync();
  }

  /** Time this side has left right now, from this device's point of view. */
  remaining(side: Side, at = this.now()): number {
    const game = this.record.game;
    if (!game?.tc) return Infinity;
    const banked = bankedClocks(game)[side];
    if (!clockRunning(game) || sideToMove(game) !== side || this.record.turnStartedAt === null) return banked;
    return banked - Math.max(0, at - this.record.turnStartedAt);
  }

  // ---- incoming ----

  private receive(raw: unknown, from: string) {
    if (!raw || typeof raw !== "object" || from === this.channel?.selfId) return;
    const msg = raw as WireMessage;
    if (msg.v !== PROTOCOL_VERSION) return;
    switch (msg.t) {
      case "sync": return this.receiveSync(msg, from);
      case "move": return this.receiveMove(msg, from);
      case "end": return this.receiveEnd(msg, from);
      case "draw": return this.receiveDraw(msg, from);
      case "rematch": return this.receiveRematch(msg, from);
      case "beat": return this.receiveBeat(msg, from);
    }
  }

  private receiveSync(msg: Extract<WireMessage, { t: "sync" }>, from: string) {
    this.online.add(from);
    const self = this.channel!.selfId;
    const theirName = sanitizeName(msg.name);
    const incoming = msg.game ? parseGame(msg.game) : null;
    let local = this.record.game;

    if (this.record.role === "host") {
      if (!local && incoming && colorOf(incoming, self) && colorOf(incoming, from)) {
        // This browser lost its copy (e.g. site data cleared); the friend's copy continues the game.
        local = null;
      } else if (!local) {
        // First friend to arrive takes the other seat.
        const hostWhite = this.record.hostColor === "random" ? crypto.getRandomValues(new Uint8Array(1))[0] % 2 === 0 : this.record.hostColor === "w";
        const names: Record<string, string> = {};
        if (this.record.name) names[self] = this.record.name;
        if (theirName) names[from] = theirName;
        local = createGame({ white: hostWhite ? self : from, black: hostWhite ? from : self, tc: this.record.tc, names });
        this.adopt(local, false);
        playSound("start");
      } else if (!colorOf(local, from)) {
        const seated = local.white === self ? local.black : local.white;
        if (this.online.has(seated) || local.result) return; // the seat is taken; Trystero's two-user cap normally stops this earlier
        // The friend came back from another device or browser: hand them the empty seat.
        const names = { ...local.names }; delete names[seated];
        if (theirName) names[from] = theirName;
        local = { ...local, white: local.white === seated ? from : local.white, black: local.black === seated ? from : local.black, names };
        this.adopt(local, false);
      }
    } else if (incoming && !colorOf(incoming, self)) {
      if (!local || !colorOf(local, self)) this.set({ excluded: true });
      return;
    }

    const conflicting = !!incoming && !!local && incoming.id === local.id && !movesAgree(local.moves, incoming.moves);
    if (incoming && (!local || colorOf(incoming, self)) && !conflicting) {
      const checked = this.checkIncomingResult(incoming, local);
      let merged = mergeGames(local, checked);
      if (merged) {
        if (theirName && colorOf(merged, from) && merged.names[from] !== theirName) merged = { ...merged, names: { ...merged.names, [from]: theirName } };
        this.adopt(merged, false);
      }
    } else if (local && theirName && colorOf(local, from) && local.names[from] !== theirName) {
      this.adopt({ ...local, names: { ...local.names, [from]: theirName } }, false);
    }
    this.set({ excluded: false });
    this.refresh();
    // Answer only when the other copy differs in a way the other browser would take
    // from this one, and not more than twice a second, so two browsers can never
    // echo each other endlessly. A copy whose moves contradict this one is answered
    // with this browser's own copy.
    if (conflicting || worthAnswering(this.record.game, incoming)) this.replySync(from);
  }

  private replySync(to: string) {
    const at = this.now();
    if (at - (this.lastReplyAt.get(to) ?? -Infinity) < 500) return;
    this.lastReplyAt.set(to, at);
    this.sendSync(to, true);
  }

  private receiveMove(msg: Extract<WireMessage, { t: "move" }>, from: string) {
    const game = this.record.game;
    if (!game || game.id !== msg.gameId || typeof msg.uci !== "string") return this.replySync(from);
    const by = colorOf(game, from);
    if (!by) return;
    if (msg.ply < game.moves.length) return; // already have it
    if (msg.ply > game.moves.length) return this.replySync(from); // missed something: compare copies
    const reported = typeof msg.clock === "number" && Number.isFinite(msg.clock) ? msg.clock : null;
    // The opponent reports its own time left; never believe more than this device
    // measured for them (plus the increment and some network delay).
    const inc = clockRunning(game) ? (game.tc?.incrementSec ?? 0) * 1000 : 0;
    const most = Math.max(0, this.remaining(by)) + inc + CLOCK_SLACK_MS;
    const clock = reported === null || !game.tc ? reported : Math.min(reported, most);
    const next = applyMove(game, msg.uci, by, clock);
    if (!next) return this.replySync(from);
    this.adopt(next, true);
  }

  private receiveEnd(msg: Extract<WireMessage, { t: "end" }>, from: string) {
    const game = this.record.game;
    if (!game || game.id !== msg.gameId || game.result || !colorOf(game, from)) return;
    // Same checks as a full game copy: a malformed ending is ignored, not stored.
    const result = parseResult(msg.result, game.moves.length);
    if (!result) return this.replySync(from);
    const checked = this.checkIncomingResult({ ...game, result }, game);
    if (!checked.result) return this.replySync(from);
    this.adopt(mergeGames(game, checked)!, false);
  }

  private receiveDraw(msg: Extract<WireMessage, { t: "draw" }>, from: string) {
    const game = this.record.game;
    if (!game || game.id !== msg.gameId || game.result || !colorOf(game, from)) return;
    if (msg.action === "offer" && msg.ply === game.moves.length) {
      if (this.state.drawOffer?.by === "me") { this.acceptDraw(); return; }
      this.set({ drawOffer: { by: "them", ply: msg.ply } });
    } else if (msg.action === "decline" && this.state.drawOffer?.by === "me") {
      this.set({ drawOffer: null, notice: { text: "Draw offer declined.", id: ++this.noticeId } });
    } else if (msg.action === "accept" && this.state.drawOffer?.by === "me") {
      this.end({ result: "1/2-1/2", winner: null, termination: "agreement", plies: game.moves.length });
    }
  }

  private receiveRematch(msg: Extract<WireMessage, { t: "rematch" }>, from: string) {
    const game = this.record.game;
    if (!game || game.id !== msg.gameId || !game.result || !colorOf(game, from)) return;
    this.setWants(game.id, { them: !!msg.want });
    this.maybeStartRematch();
  }

  private receiveBeat(msg: Extract<WireMessage, { t: "beat" }>, from: string) {
    this.markOnline(from);
    const game = this.record.game;
    if (!game || msg.gameId !== game.id || msg.plies !== game.moves.length || msg.ended !== !!game.result) this.replySync(from);
  }

  // ---- presence ----

  private joined(userId: string) {
    if (userId === this.channel?.selfId) return;
    this.markOnline(userId);
    this.sendSync(userId, true);
  }

  private left(userId: string) {
    this.online.delete(userId);
    if (userId === this.state.opponentId) this.set({ opponentOnline: false, opponentLeftAt: this.now() });
    this.refresh();
  }

  private markOnline(userId: string) {
    const known = this.online.has(userId);
    this.online.add(userId);
    if (!known) this.refresh();
  }

  private problem(problem: RoomProblem) {
    if (problem.kind === "relays-ok") {
      if (this.state.problem?.kind === "relays") this.set({ problem: null });
      return;
    }
    if (problem.kind === "full") {
      // Only meaningful if we have no seat at this table yet.
      if (!this.state.myColor) this.set({ excluded: true, problem });
      return;
    }
    this.set({ problem });
  }

  // ---- internals ----

  /** Results the other browser reports are accepted only if they make sense from this side. */
  private checkIncomingResult(incoming: OnlineGame, local: OnlineGame | null): OnlineGame {
    const r = incoming.result;
    const self = this.channel?.selfId;
    const me = self ? colorOf(incoming, self) : null;
    if (!r || !me) return incoming;
    const strip = { ...incoming, result: null };
    // Already finished here: the ending stands, and the other side can't replace it with a new claim.
    if (local?.result && local.id === incoming.id) return strip;
    const plies = r.plies;
    const atPosition = { ...incoming, moves: incoming.moves.slice(0, plies), result: null };
    switch (r.termination) {
      case "checkmate": case "stalemate": case "threefold": case "fifty-move": case "insufficient": {
        // Only the position decides these endings: its own result, winner and reason
        // stand, whatever was reported, and a position that isn't over has none.
        const auto = automaticResult(atPosition);
        return auto && auto.plies === plies ? { ...incoming, result: auto } : strip;
      }
      case "resign":
        return r.winner === me ? incoming : strip; // only the opponent can resign for themselves
      case "aborted":
        return plies < 2 ? incoming : strip;
      case "agreement":
        // Only a draw this player offered can be accepted by the other side.
        return r.result === "1/2-1/2" && (this.record.drawOffers ?? []).includes(`${incoming.id}:${plies}`) ? incoming : strip;
      case "abandoned":
        return r.winner === me ? incoming : strip; // nobody can claim this browser abandoned while it is here
      case "timeout": case "timeout-insufficient": {
        if (r.winner === me || r.result === "1/2-1/2" && sideToMove(atPosition) !== me) return incoming; // opponent reports their own flag
        // A claim that this side ran out of time: check this side's own clock.
        const myTime = local && local.id === incoming.id ? this.remaining(me) : 0;
        return myTime <= 1_000 ? incoming : strip;
      }
    }
    return strip;
  }

  private end(result: OnlineResult) {
    const game = this.record.game;
    if (!game || game.result) return;
    const finished = { ...game, moves: game.moves.slice(0, result.plies), clocks: game.clocks.slice(0, result.plies), result };
    this.send({ t: "end", v: PROTOCOL_VERSION, gameId: game.id, result });
    this.adopt(finished, false);
  }

  /** Makes `next` the current game, persists it and updates the view. */
  private adopt(next: OnlineGame, moved: boolean) {
    const prev = this.record.game;
    const newGame = !prev || prev.id !== next.id;
    const plyChanged = newGame || prev.moves.length !== next.moves.length;
    this.record = {
      ...this.record,
      game: next,
      turnStartedAt: plyChanged ? this.now() : this.record.turnStartedAt ?? this.now(),
      updatedAt: this.now(),
    };
    if (newGame) this.setWants(next.id, { me: false, them: false });
    this.persist();
    if (plyChanged && next.moves.length > (newGame ? 0 : prev!.moves.length)) {
      const last = verboseHistory(next).at(-1);
      if (last) {
        const castle = last.flags.includes("k") || last.flags.includes("q");
        playSound(last.san.includes("+") || last.san.includes("#") ? "check" : last.captured ? "capture" : castle ? "castle" : last.promotion ? "promote" : "move");
      }
    }
    if (next.result && (!prev || !prev.result || prev.id !== next.id)) playSound("end");
    const drawOffer = plyChanged || next.result ? null : this.state.drawOffer;
    this.set(newGame ? { drawOffer, notice: null } : { drawOffer });
    this.refresh();
  }

  private refresh() {
    const game = this.record.game;
    const self = this.channel?.selfId ?? this.state.selfId;
    const myColor = game && self ? colorOf(game, self) : null;
    const opponentId = game && self && myColor ? (myColor === "w" ? game.black : game.white) : [...this.online].find((id) => id !== self) ?? null;
    const opponentOnline = !!opponentId && this.online.has(opponentId);
    const gameChanged = game !== this.state.game;
    this.set({
      game,
      myColor,
      opponentId,
      opponentOnline,
      opponentLeftAt: opponentOnline ? null : this.state.opponentLeftAt ?? (opponentId ? this.now() : null),
      history: gameChanged ? (game ? verboseHistory(game) : []) : this.state.history,
      rematch: this.rematchView(game),
    });
    this.updateClock();
  }

  private rematchView(game: OnlineGame | null) {
    const me = !!game && this.wants.gameId === game.id && this.wants.me;
    const them = !!game && this.wants.gameId === game.id && this.wants.them;
    const cur = this.state.rematch;
    return cur.me === me && cur.them === them ? cur : { me, them };
  }

  private setWants(gameId: string, patch: Partial<{ me: boolean; them: boolean }>) {
    if (this.wants.gameId !== gameId) this.wants = { me: false, them: false, gameId };
    this.wants = { ...this.wants, ...patch };
    this.refresh();
  }

  private maybeStartRematch() {
    const game = this.record.game;
    const self = this.channel?.selfId;
    if (this.record.role !== "host" || !game || !self || !game.result || !this.wants.me || !this.wants.them) return;
    const next = createGame({ white: game.black, black: game.white, tc: this.record.tc ?? game.tc, number: game.number + 1, names: game.names });
    this.adopt(next, false);
    playSound("start");
    this.sendSync();
  }

  private ownRemainingAfterMove(game: OnlineGame): number {
    const me = this.state.myColor!;
    const inc = (game.tc?.incrementSec ?? 0) * 1000;
    const left = this.remaining(me);
    return clockRunning(game) ? Math.max(0, left) + inc : left;
  }

  /** This side ran out of time: report it. Returns true if the game just ended. */
  private checkOwnFlag(): boolean {
    const { game, myColor } = this.state;
    if (!game || !myColor || !clockRunning(game) || sideToMove(game) !== myColor) return false;
    if (this.remaining(myColor) > 0) return false;
    this.end(timeoutResult(game, myColor));
    return true;
  }

  private tick() {
    this.checkOwnFlag();
    const { game, myColor, opponentOnline, opponentLeftAt } = this.state;
    let claim: ClaimKind | null = null;
    if (game && myColor && !game.result) {
      const them = other(myColor);
      if (clockRunning(game) && sideToMove(game) === them && this.remaining(them) <= -FLAG_GRACE_MS) claim = "flag";
      else if (!opponentOnline && opponentLeftAt !== null && this.now() - opponentLeftAt >= ABANDON_MS && game.moves.length >= 2) claim = "abandon";
    }
    if (claim !== this.state.claim) this.set({ claim });
    this.updateClock();
  }

  private updateClock() {
    const game = this.record.game;
    if (!game?.tc) { if (this.clockSnap) { this.clockSnap = null; this.clockListeners.forEach((l) => l()); } return; }
    const running = clockRunning(game) ? sideToMove(game) : null;
    const snap = { w: Math.max(0, this.remaining("w")), b: Math.max(0, this.remaining("b")), running };
    const prev = this.clockSnap;
    if (prev && Math.floor(prev.w / 100) === Math.floor(snap.w / 100) && Math.floor(prev.b / 100) === Math.floor(snap.b / 100) && prev.running === snap.running) return;
    this.clockSnap = snap;
    this.clockListeners.forEach((l) => l());
  }

  private heartbeat() {
    const game = this.record.game;
    if (!this.channel) return;
    this.send({ t: "beat", v: PROTOCOL_VERSION, gameId: game?.id ?? null, plies: game?.moves.length ?? 0, ended: !!game?.result });
  }

  private sendSync(to?: string, force = false) {
    const msg: WireMessage = { t: "sync", v: PROTOCOL_VERSION, host: this.record.role === "host", name: this.record.name, game: this.record.game };
    const key = JSON.stringify(msg) + (to ?? "");
    if (!force && key === this.lastSyncSent && !to) return;
    this.lastSyncSent = key;
    this.send(msg, to);
  }

  private send(msg: WireMessage, to?: string) {
    try { this.channel?.send(msg, to); } catch { /* the channel reports its own problems */ }
  }

  private persist() {
    try { this.store.save(this.record); } catch { /* storage full or unavailable: play continues */ }
  }

  private set(patch: Partial<OnlineState>) {
    let changed = false;
    for (const [k, v] of Object.entries(patch)) if ((this.state as unknown as Record<string, unknown>)[k] !== v) { changed = true; break; }
    if (!changed) return;
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  }
}

/**
 * Whether the other browser would take anything from this browser's copy, so a
 * reply is worth sending. Recorded times for moves both copies have, and the
 * ending once both are finished, are never taken from the other side (see
 * mergeGames and checkIncomingResult), so differences there are no reason to answer.
 */
export function worthAnswering(mine: OnlineGame | null, theirs: OnlineGame | null): boolean {
  if (!mine || !theirs || mine.id !== theirs.id) return !sameGame(mine, theirs);
  if (mine.result && theirs.result) return !sameGame({ ...mine, moves: [], clocks: [], result: null }, { ...theirs, moves: [], clocks: [], result: null });
  return !sameGame({ ...mine, clocks: [] }, { ...theirs, clocks: [] });
}

/** Compares the parts of two game copies that matter, independent of key order. */
export function sameGame(a: OnlineGame | null, b: OnlineGame | null): boolean {
  if (!a || !b) return a === b;
  const names = (g: OnlineGame) => [g.white, g.black].map((id) => g.names[id] ?? "").join("\u0000");
  const result = (g: OnlineGame) => (g.result ? `${g.result.result}|${g.result.termination}|${g.result.plies}|${g.result.winner}` : "");
  return a.id === b.id && a.number === b.number && a.white === b.white && a.black === b.black &&
    a.moves.join(" ") === b.moves.join(" ") && a.clocks.join(" ") === b.clocks.join(" ") && result(a) === result(b) && names(a) === names(b);
}
