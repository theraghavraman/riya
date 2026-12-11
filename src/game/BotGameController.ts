import { Chess, DEFAULT_POSITION, type Move } from "chess.js";
import { chooseBotMove } from "@/engine/botMove";
import type { StockfishClient } from "@/engine/StockfishClient";
import { pickLine, type Bot } from "@/lib/bots";
import { buildPgn } from "@/lib/pgn";
import { saveLocalGame } from "@/lib/localGames";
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
  | { state: "error"; error: string };

export interface BotGameState {
  fen: string;
  history: Move[];
  turn: Side;
  inCheck: boolean;
  status: "playing" | "over";
  outcome: GameOutcome | null;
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
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class BotGameController {
  readonly bot: Bot;
  readonly playerColor: Side;
  readonly botColor: Side;
  readonly timeControl: TimeControl | null;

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
  private clientGameId = crypto.randomUUID();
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
    this.clock = config.timeControl ? new ChessClock(config.timeControl) : null;
    this.clockSnap = this.clock ? this.clock.snapshot() : null;
    this.state = {
      fen: this.chess.fen(),
      history: [],
      turn: "w",
      inCheck: false,
      status: "playing",
      outcome: null,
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
    this.clock?.resume(this.chess.turn());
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

  canOfferDraw(): boolean {
    return this.state.status === "playing" && this.state.engine.status === "ready" && this.state.history.length >= this.state.drawOfferAvailableAtPly;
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

  resign() {
    if (this.state.status !== "playing") return;
    this.finish(win(this.botColor, "resign"));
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

  private async requestBotMove() {
    if (!this.attached || this.state.status !== "playing" || this.state.engine.status !== "ready" || this.chess.turn() !== this.botColor) return;
    if (this.state.botThinking) this.engine.cancelAll();
    const gen = ++this.gen;
    this.set({ botThinking: true });

    const [lo, hi] = this.bot.thinkMs;
    const clockMs = this.clock ? this.clock.read(this.botColor) : null;
    let pause = lo + Math.random() * (hi - lo);
    if (clockMs !== null) pause = Math.min(pause, clockMs / 60);
    const started = performance.now();

    const ask = () =>
      chooseBotMove(this.engine, this.bot, {
        startFen: DEFAULT_POSITION,
        moves: this.chess.history({ verbose: true }).map(toUci),
        legalMoves: this.chess.moves({ verbose: true }).map(toUci),
        clockMs: this.clock ? this.clock.read(this.botColor) : null,
        incrementMs: this.clock?.incrementMs ?? 0,
      });

    try {
      let choice: Awaited<ReturnType<typeof ask>>;
      try {
        choice = await ask();
      } catch (firstError) {
        // One automatic recovery: a stalled or crashed worker is replaced and the
        // same position is asked again, so a hiccup doesn't end the game.
        if (gen !== this.gen) return;
        try {
          await this.engine.restart();
          await this.engine.newGame();
        } catch {
          throw firstError;
        }
        if (gen !== this.gen) return;
        choice = await ask();
      }
      const wait = pause - (performance.now() - started);
      if (wait > 0) await sleep(wait);
      if (gen !== this.gen || this.state.status !== "playing") return;
      if (this.checkFlag()) return;
      if (!choice) throw new Error("The engine didn't return a move.");
      const move = this.chess.move(fromUci(choice.uci));
      if (choice.evalCp !== null) this.lastBotEvalCp = choice.evalCp;
      this.afterMove(move, "bot", { botThinking: false });
    } catch (err) {
      if (gen !== this.gen) return;
      this.clock?.pause();
      this.publishClock();
      this.set({ botThinking: false, engine: { status: "error", error: errorText(err) } });
    }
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

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
