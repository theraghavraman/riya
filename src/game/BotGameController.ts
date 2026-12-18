import { Chess, DEFAULT_POSITION, type Move } from "chess.js";
import { botSearchBudgetMs, chooseBotMove, SEARCH_GRACE_MS } from "@/engine/botMove";
import { pageAwareTimeout, type StockfishClient } from "@/engine/StockfishClient";
import { pickLine, type Bot } from "@/lib/bots";
import { buildPgn } from "@/lib/pgn";
import { saveLocalGame } from "@/lib/localGames";
import { markAssisted } from "@/lib/botRating";
import { playSound } from "@/lib/sounds";
import { toPgnTimeControl, type TimeControl } from "@/lib/timeControls";
import { ChessClock } from "./ChessClock";
import {
  draw,
  fromUci,
  other,
  positionOutcome,
  timeoutOutcome,
  toUci,
  win,
  type GameOutcome,
  type Side,
} from "./rules";

export interface BotGameConfig {
  bot: Bot;
  playerColor: Side;
  timeControl: TimeControl | null;
  /** Override for how long the bot may go without moving before its engine is replaced (tests). */
  botMoveWatchdogMs?: number;
}

export interface ClockSnapshot {
  w: number;
  b: number;
  running: Side | null;
}

export interface MoveTarget {
  square: string;
  capture: boolean;
}

export type SaveState =
  | { state: "idle" }
  | { state: "saving" }
  | { state: "saved"; id: string }
  /** The game was too short to keep: it isn't saved or rated. */
  | { state: "skipped"; reason: string }
  | { state: "error"; error: string };

/** Games shorter than this (in plies) are neither saved nor rated. */
export const MIN_SAVED_PLIES = 2;

export interface BotGameState {
  fen: string;
  history: Move[];
  turn: Side;
  inCheck: boolean;
  status: "playing" | "over";
  outcome: GameOutcome | null;
  /** The game was abandoned before both sides moved: it has no result and isn't saved. */
  aborted: boolean;
  botThinking: boolean;
  /** `restarting` is set while a failed engine is being replaced mid-game. */
  engine: { status: "loading" | "ready" | "error"; error?: string; restarting?: boolean };
  botLine: { text: string; id: number };
  /** Draw offers are possible again once the game reaches this many plies. */
  drawOfferAvailableAtPly: number;
  pgn: string | null;
  save: SaveState;
  takebacks: number;
}

const LOW_TIME_MS = 10_000;
/**
 * How often, per bot move, a stalled or crashed engine is replaced automatically
 * before the game stops and shows the Restart engine panel.
 */
const MAX_BOT_RECOVERIES = 3;
/** Extra time, past the search's own budget, before a silent engine counts as stalled. */
const WATCHDOG_SLACK_MS = SEARCH_GRACE_MS + 3_000;
/** A replacement engine gets this long to start. */
const RESTART_TIMEOUT_MS = 12_000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class BotGameController {
  readonly bot: Bot;
  readonly playerColor: Side;
  readonly botColor: Side;
  readonly timeControl: TimeControl | null;
  private readonly watchdogOverrideMs: number | undefined;

  private chess = new Chess();
  private clock: ChessClock | null;
  private state: BotGameState;
  private clockSnap: ClockSnapshot | null;
  private clockHistory: ClockSnapshot[] = [];
  private listeners = new Set<() => void>();
  private clockListeners = new Set<() => void>();
  private ticker: ReturnType<typeof setInterval> | null = null;
  private attached = false;
  private attachToken = 0;
  /** Bumped whenever a pending bot move must be ignored (takeback, game end, unmount). */
  private gen = 0;
  private lineId = 0;
  private lastBotEvalCp: number | null = null;
  private lowTimeWarned = false;
  private startedAt = new Date();
  private clientGameId = randomUuid();
  /** The id this game will be saved under in My games. */
  get gameId(): string { return this.clientGameId; }

  constructor(
    private readonly engine: StockfishClient,
    config: BotGameConfig,
  ) {
    this.bot = config.bot;
    this.playerColor = config.playerColor;
    this.botColor = other(config.playerColor);
    this.timeControl = config.timeControl;
    this.watchdogOverrideMs = config.botMoveWatchdogMs;
    this.clock = config.timeControl ? new ChessClock(config.timeControl) : null;
    this.clockSnap = this.clock ? this.clock.snapshot() : null;
    this.state = {
      fen: this.chess.fen(),
      history: [],
      turn: "w",
      inCheck: false,
      status: "playing",
      outcome: null,
      aborted: false,
      botThinking: false,
      engine: { status: "loading" },
      botLine: { text: pickLine(config.bot.lines.greet), id: 0 },
      drawOfferAvailableAtPly: 0,
      pgn: null,
      save: { state: "idle" },
      takebacks: 0,
    };
  }

  // ---- external store plumbing (useSyncExternalStore) ----

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  getState = () => this.state;

  subscribeClock = (listener: () => void) => {
    this.clockListeners.add(listener);
    return () => this.clockListeners.delete(listener);
  };
  getClock = () => this.clockSnap;

  private set(patch: Partial<BotGameState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  }

  private publishClock() {
    if (!this.clock) return;
    this.clockSnap = this.clock.snapshot();
    this.clockListeners.forEach((l) => l());
  }

  // ---- lifecycle ----

  attach() {
    if (this.attached) return;
    this.attached = true;
    this.startTicking();
    void this.startEngine(false);
  }

  /**
   * Gets the engine ready and resumes play. A failed start is retried once with a
   * fresh worker before the error is shown. With `fresh`, the current worker is
   * replaced first (used after a failure, or when the player presses Restart).
   */
  private async startEngine(fresh: boolean) {
    const token = ++this.attachToken;
    if (fresh) this.set({ engine: { status: "loading", restarting: true }, botThinking: false });
    let lastError: unknown = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        if (fresh || attempt > 0) await this.engine.restart();
        else await this.engine.init();
        await this.engine.newGame();
        lastError = null;
        break;
      } catch (err) {
        lastError = err;
        if (token !== this.attachToken) return;
      }
    }
    if (token !== this.attachToken || this.state.status !== "playing") return;
    if (lastError) {
      this.clock?.pause();
      this.publishClock();
      this.set({ engine: { status: "error", error: errorText(lastError) } });
      return;
    }
    this.resumeClock();
    this.publishClock();
    this.set({ engine: { status: "ready" } });
    void this.requestBotMove();
  }

  /** Replaces a stopped engine with a fresh one and carries on with the same game. */
  restartEngine() {
    if (!this.attached || this.state.status !== "playing" || this.state.engine.status === "loading") return;
    this.gen++;
    void this.startEngine(true);
  }

  /** Runs the side to move's clock, but only once the first move has been played. */
  private resumeClock() {
    this.clock?.resume(this.chess.history().length > 0 ? this.chess.turn() : null);
  }

  detach() {
    this.attached = false;
    this.attachToken++;
    this.gen++;
    this.engine.cancelAll();
    this.clock?.pause();
    this.stopTicking();
    if (this.state.botThinking) this.set({ botThinking: false });
  }

  private startTicking() {
    if (!this.clock || this.ticker || this.state.status !== "playing") return;
    this.ticker = setInterval(() => this.tick(), 100);
  }

  private stopTicking() {
    if (this.ticker) clearInterval(this.ticker);
    this.ticker = null;
  }

  private tick() {
    if (!this.clock || this.state.status !== "playing") return;
    if (this.checkFlag()) return;
    if (!this.lowTimeWarned && this.clock.active === this.playerColor) {
      const left = this.clock.read(this.playerColor);
      if (left < LOW_TIME_MS) {
        this.lowTimeWarned = true;
        playSound("lowtime");
      }
    }
    this.publishClock();
  }

  /** Ends the game if a flag has fallen. Returns true when it did. */
  private checkFlag(): boolean {
    const flagged = this.clock?.flagged();
    if (!flagged) return false;
    this.finish(timeoutOutcome(this.chess, flagged));
    return true;
  }

  // ---- queries used by the board ----

  canPlayerMove(): boolean {
    return this.state.status === "playing" && this.state.engine.status === "ready" && this.chess.turn() === this.playerColor && !this.state.botThinking;
  }

  targetsFrom(square: string): MoveTarget[] {
    if (!this.canPlayerMove()) return [];
    const moves = this.chess.moves({ square: square as never, verbose: true });
    const seen = new Set<string>();
    const out: MoveTarget[] = [];
    for (const m of moves) {
      if (seen.has(m.to)) continue; // four promotion moves share one square
      seen.add(m.to);
      out.push({ square: m.to, capture: Boolean(m.captured) });
    }
    return out;
  }

  needsPromotion(from: string, to: string): boolean {
    return this.chess
      .moves({ square: from as never, verbose: true })
      .some((m) => m.to === to && Boolean(m.promotion));
  }

  // ---- player actions ----

  playerMove(from: string, to: string, promotion?: string): boolean {
    if (!this.canPlayerMove() || this.checkFlag()) return false;
    let move: Move;
    try {
      move = this.chess.move({ from, to, promotion: promotion ?? (this.needsPromotion(from, to) ? "q" : undefined) });
    } catch {
      return false;
    }
    this.afterMove(move, "player");
    return true;
  }

  canTakeback(): boolean {
    return this.state.status === "playing" && this.state.engine.status === "ready" && this.state.history.some((m) => m.color === this.playerColor);
  }

  /** Undoes the player's last move and any bot reply to it. */
  takeback() {
    if (!this.canTakeback() || this.checkFlag()) return;
    this.gen++;
    this.engine.cancelAll();
    while (this.chess.history().length > 0) {
      const undone = this.chess.undo();
      if (!undone || undone.color === this.playerColor) break;
    }
    const ply = this.chess.history().length;
    const before = this.clockHistory[ply];
    if (before) this.clock?.restore(before);
    this.clockHistory.length = Math.min(this.clockHistory.length, ply);
    this.lastBotEvalCp = null;
    this.lowTimeWarned = false;
    this.publishClock();
    this.syncBoard({ botThinking: false, takebacks: this.state.takebacks + 1 });
  }

  /** Only on your own turn, so the bot judges the offer on its evaluation of the current position. */
  canOfferDraw(): boolean {
    return this.state.status === "playing" && this.state.engine.status === "ready" &&
      this.chess.turn() === this.playerColor && !this.state.botThinking &&
      this.state.history.length >= this.state.drawOfferAvailableAtPly;
  }

  offerDraw() {
    if (!this.canOfferDraw() || this.checkFlag()) return;
    const plies = this.state.history.length;
    const evalCp = this.lastBotEvalCp;
    const accepts = plies >= 20 && evalCp !== null && evalCp <= this.bot.drawAcceptCp;
    if (accepts) {
      this.finish(draw("agreement"), pickLine(this.bot.lines.acceptDraw));
      return;
    }
    this.set({
      botLine: { text: pickLine(this.bot.lines.declineDraw), id: ++this.lineId },
      drawOfferAvailableAtPly: plies + 6,
    });
  }

  /** True while resigning would only abort the game (too short to save or rate). */
  canAbort(): boolean {
    return this.state.status === "playing" && this.chess.history().length < MIN_SAVED_PLIES;
  }

  resign() {
    if (this.state.status !== "playing") return;
    if (this.canAbort()) {
      this.abort();
      return;
    }
    // With the engine stopped the bot can't play on, so a resignation then isn't a fair rated loss.
    if (this.state.engine.status === "error") this.markUnrated();
    this.finish(win(this.botColor, "resign"));
  }

  private markUnrated() {
    try { markAssisted(this.clientGameId); } catch { /* rating storage is optional */ }
  }

  /** Ends a game that has barely started, without a result, a save or a rating. */
  private abort() {
    if (this.state.status === "over") return;
    this.gen++;
    this.engine.cancelAll();
    this.clock?.pause();
    this.stopTicking();
    this.publishClock();
    this.set({
      status: "over",
      aborted: true,
      outcome: null,
      botThinking: false,
      pgn: null,
      save: { state: "skipped", reason: "Aborted games aren't saved or rated." },
    });
  }

  /** PGN of the game so far (Result "*" while it's still in progress). */
  currentPgn(): string {
    return this.state.pgn ?? this.buildPgn(null);
  }

  retrySave() {
    if (this.state.status === "over" && this.state.save.state === "error") void this.save();
  }

  // ---- internals ----

  private afterMove(move: Move, by: "player" | "bot", extra: Partial<BotGameState> = {}) {
    if (this.clock) this.clockHistory.push(this.clock.snapshot());
    this.clock?.press(move.color);
    const inCheck = this.chess.inCheck();
    const castle = move.flags.includes("k") || move.flags.includes("q");
    playSound(inCheck ? "check" : move.captured ? "capture" : castle ? "castle" : move.promotion ? "promote" : "move");
    this.publishClock();
    this.syncBoard(extra);
    const outcome = positionOutcome(this.chess);
    if (outcome) {
      this.finish(outcome);
      return;
    }
    if (by === "player") void this.requestBotMove();
  }

  private syncBoard(extra: Partial<BotGameState> = {}) {
    this.set({
      fen: this.chess.fen(),
      history: this.chess.history({ verbose: true }),
      turn: this.chess.turn(),
      inCheck: this.chess.inCheck(),
      ...extra,
    });
  }

  /**
   * Asks the engine for the bot's reply. A watchdog makes sure the game never just
   * sits there: if no move arrives in time (a worker that hangs, crashes silently, or
   * is killed by the browser), or the engine fails, it is replaced and the same
   * position is asked again, up to MAX_BOT_RECOVERIES times per move.
   */
  private async requestBotMove(recoveries = 0) {
    if (!this.attached || this.state.status !== "playing" || this.state.engine.status !== "ready" || this.chess.turn() !== this.botColor) return;
    // Coach searches (eval bar, hint, threat) may still be running or queued; they
    // must not hold up the bot's search while its clock runs.
    this.engine.cancelAll();
    const gen = ++this.gen;
    this.set({ botThinking: true });

    const [lo, hi] = this.bot.thinkMs;
    const clockMs = this.clock ? this.clock.read(this.botColor) : null;
    let pause = lo + Math.random() * (hi - lo);
    if (clockMs !== null) pause = Math.min(pause, clockMs / 60);
    const started = performance.now();

    // The watchdog doesn't count time while the page is hidden (the browser may
    // freeze the engine then), and gives the engine a moment after the page returns.
    let settled = false;
    const limitMs = this.watchdogOverrideMs ??
      Math.max(pause, botSearchBudgetMs(this.bot, clockMs, this.clock?.incrementMs ?? 0)) + WATCHDOG_SLACK_MS;
    const stopWatchdog = pageAwareTimeout(limitMs, () => {
      if (settled || gen !== this.gen) return;
      settled = true;
      void this.recoverBotMove(gen, recoveries, new Error("The engine stopped responding."));
    });

    try {
      const choice = await chooseBotMove(this.engine, this.bot, {
        startFen: DEFAULT_POSITION,
        moves: this.chess.history({ verbose: true }).map(toUci),
        legalMoves: this.chess.moves({ verbose: true }).map(toUci),
        clockMs: this.clock ? this.clock.read(this.botColor) : null,
        incrementMs: this.clock?.incrementMs ?? 0,
      });
      if (settled || gen !== this.gen) return;
      settled = true;
      stopWatchdog();
      // No move (a search cut short) is retried like a failure, not shown as one.
      if (!choice) throw new Error("The engine didn't return a move.");
      const wait = pause - (performance.now() - started);
      if (wait > 0) await sleep(wait);
      if (gen !== this.gen || this.state.status !== "playing") return;
      if (this.checkFlag()) return;
      const move = this.chess.move(fromUci(choice.uci));
      if (choice.evalCp !== null) this.lastBotEvalCp = choice.evalCp;
      this.afterMove(move, "bot", { botThinking: false });
    } catch (err) {
      stopWatchdog();
      if (gen !== this.gen) return;
      settled = true;
      void this.recoverBotMove(gen, recoveries, err);
    }
  }

  /** Replaces a failed or stalled engine and asks for the bot's move again, or shows the error once out of tries. */
  private async recoverBotMove(gen: number, recoveries: number, error: unknown) {
    if (gen !== this.gen || this.state.status !== "playing" || !this.attached) return;
    // Nothing from the old engine may land after this point.
    const token = ++this.gen;
    // The bot's clock doesn't run while its engine is being replaced.
    this.clock?.pause();
    this.publishClock();
    if (recoveries >= MAX_BOT_RECOVERIES) {
      this.engine.cancelAll();
      this.set({ botThinking: false, engine: { status: "error", error: errorText(error) } });
      return;
    }
    this.set({ botThinking: false, engine: { status: "loading", restarting: true } });
    try {
      await this.engine.restart(RESTART_TIMEOUT_MS);
      await this.engine.newGame();
    } catch (restartError) {
      if (token !== this.gen) return;
      void this.recoverBotMove(token, recoveries + 1, restartError);
      return;
    }
    if (token !== this.gen || this.state.status !== "playing" || !this.attached) return;
    this.resumeClock();
    this.publishClock();
    this.set({ engine: { status: "ready" } });
    void this.requestBotMove(recoveries + 1);
  }

  private finish(outcome: GameOutcome, line?: string) {
    if (this.state.status === "over") return;
    this.gen++;
    this.engine.cancelAll();
    this.clock?.pause();
    this.stopTicking();
    this.publishClock();
    playSound("end");
    const text =
      line ??
      pickLine(
        outcome.winner === null
          ? this.bot.lines.draw
          : outcome.winner === this.botColor
            ? this.bot.lines.win
            : this.bot.lines.lose,
      );
    this.set({
      status: "over",
      outcome,
      botThinking: false,
      pgn: this.buildPgn(outcome),
      botLine: { text, id: ++this.lineId },
    });
    void this.save();
  }

  private buildPgn(outcome: GameOutcome | null): string {
    const botName = `${this.bot.name} (level ${this.bot.level} bot)`;
    const white = this.playerColor === "w" ? "Guest" : botName;
    const black = this.playerColor === "b" ? "Guest" : botName;
    return buildPgn(this.chess.history(), {
      event: "Casual game against a bot",
      white,
      black,
      whiteElo: this.botColor === "w" ? this.bot.rating : undefined,
      blackElo: this.botColor === "b" ? this.bot.rating : undefined,
      timeControl: toPgnTimeControl(this.timeControl),
      outcome,
      date: this.startedAt,
    });
  }

  private async save() {
    const { pgn, outcome } = this.state;
    if (!pgn || !outcome) return;
    if (this.chess.history().length < MIN_SAVED_PLIES) {
      this.set({ save: { state: "skipped", reason: "Games shorter than two moves aren't saved or rated." } });
      return;
    }
    this.set({ save: { state: "saving" } });
    try {
      const data = saveLocalGame({
        pgn,
        clientGameId: this.clientGameId,
        botId: this.bot.id,
        playerColor: this.playerColor,
        timeControl: this.timeControl ? toPgnTimeControl(this.timeControl) : null,
        result: outcome.result,
        termination: outcome.termination,
      });
      this.set({ save: { state: "saved", id: data.id } });
    } catch (err) {
      this.set({ save: { state: "error", error: errorText(err) } });
    }
  }
}

/** A random version 4 UUID, also where crypto.randomUUID is missing (older browsers, plain http). */
export function randomUuid(): string {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (c && typeof c.randomUUID === "function") {
    try { return c.randomUUID(); } catch { /* fall through (insecure context) */ }
  }
  const bytes = new Uint8Array(16);
  if (c && typeof c.getRandomValues === "function") c.getRandomValues(bytes);
  else for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6] & 0x0f) | 0x40; // version 4
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // RFC 4122 variant
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
