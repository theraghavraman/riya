import { Chess, type Move } from "chess.js";
import { playSound } from "@/lib/sounds";
import type { MoveTarget } from "./BotGameController";
import { solutionLength, solverColor, type PuzzleData } from "./puzzle";
import { fromUci, type Side } from "./rules";

export type PuzzlePlayMode = "train" | "sprint";

export type PuzzleStatus =
  | "intro" // showing the starting position before the opponent moves
  | "solving" // the solver's turn
  | "opponent" // the opponent is replying
  | "wrong" // a wrong move is shown briefly before it is taken back (training)
  | "solved"
  | "failed" // a wrong move ended the puzzle (sprint)
  | "revealing" // the solution is being played out
  | "revealed";

export interface PuzzleState {
  fen: string;
  lastMove: { from: string; to: string } | null;
  inCheck: boolean;
  status: PuzzleStatus;
  /** Solver moves found in the current try. */
  found: number;
  total: number;
  /** How the first try went; null until known. Hints and the solution count as a miss. */
  firstTry: "solved" | "failed" | null;
  /** Which try this is: 1 for the first, 2 after the first Retry, and so on. */
  tries: number;
  /** Whether the current try used a hint or had a wrong move. Reset by Retry; the rating still follows firstTry. */
  assisted: boolean;
  hintSquare: string | null;
  feedback: { kind: "good" | "bad"; square: string; id: number } | null;
}

export interface PuzzleCallbacks {
  /** Called once per puzzle, as soon as the first try is decided. */
  onFirstTry?: (solved: boolean, solverMoves: string[]) => void;
  /** Called when the puzzle is over. */
  onDone?: (outcome: "solved" | "failed" | "revealed") => void;
}

export interface PuzzleTiming {
  introMs: number;
  replyMs: number;
  wrongMs: number;
  revealMs: number;
}

const DEFAULT_TIMING: PuzzleTiming = { introMs: 650, replyMs: 380, wrongMs: 750, revealMs: 700 };

export class PuzzleController {
  readonly color: Side;
  private chess: Chess;
  private ply = 0;
  private solverMoves: string[] = [];
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private listeners = new Set<() => void>();
  private feedbackId = 0;
  private state: PuzzleState;
  private readonly timing: PuzzleTiming;

  constructor(
    readonly puzzle: PuzzleData,
    readonly mode: PuzzlePlayMode,
    private callbacks: PuzzleCallbacks = {},
    timing: Partial<PuzzleTiming> = {},
  ) {
    this.color = solverColor(puzzle.fen);
    this.chess = new Chess(puzzle.fen);
    this.timing = { ...DEFAULT_TIMING, ...timing };
    this.state = this.initialState();
  }

  // ---- external store ----

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  getState = () => this.state;

  setCallbacks(callbacks: PuzzleCallbacks) {
    this.callbacks = callbacks;
  }

  private set(patch: Partial<PuzzleState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  }

  private initialState(): PuzzleState {
    return {
      fen: this.puzzle.fen,
      lastMove: null,
      inCheck: false,
      status: "intro",
      found: 0,
      total: solutionLength(this.puzzle),
      firstTry: null,
      tries: 1,
      assisted: false,
      hintSquare: null,
      feedback: null,
    };
  }

  // ---- lifecycle ----

  /** (Re)starts the puzzle from the beginning; safe to call twice. */
  start() {
    this.clearTimers();
    this.chess = new Chess(this.puzzle.fen);
    this.ply = 0;
    this.solverMoves = [];
    this.state = { ...this.initialState(), firstTry: this.state.firstTry, tries: this.state.tries };
    this.listeners.forEach((l) => l());
    this.later(this.timing.introMs, () => {
      this.playScripted();
      this.set({ status: "solving" });
    });
  }

  destroy() {
    this.clearTimers();
  }

  // ---- queries for the board ----

  canMove(): boolean {
    return this.state.status === "solving";
  }

  targetsFrom(square: string): MoveTarget[] {
    if (!this.canMove()) return [];
    const seen = new Set<string>();
    const out: MoveTarget[] = [];
    for (const m of this.chess.moves({ square: square as never, verbose: true })) {
      if (seen.has(m.to)) continue;
      seen.add(m.to);
      out.push({ square: m.to, capture: Boolean(m.captured) });
    }
    return out;
  }

  needsPromotion(from: string, to: string): boolean {
    return this.chess.moves({ square: from as never, verbose: true }).some((m) => m.to === to && Boolean(m.promotion));
  }

  // ---- solver actions ----

  playerMove(from: string, to: string, promotion?: string): boolean {
    if (!this.canMove()) return false;
    const promo = promotion ?? (this.needsPromotion(from, to) ? "q" : undefined);
    let move: Move;
    try {
      move = this.chess.move({ from, to, promotion: promo });
    } catch {
      return false;
    }
    const uci = `${move.from}${move.to}${move.promotion ?? ""}`;
    const expected = this.puzzle.moves[this.ply];
    const mate = this.chess.isCheckmate();

    if (uci === expected || mate) {
      this.solverMoves.push(uci);
      this.ply++;
      const found = this.state.found + 1;
      const done = mate || this.ply >= this.puzzle.moves.length;
      this.sync(move, { found, hintSquare: null, feedback: this.feedback("good", to) }, done ? "correct" : undefined);
      if (done) {
        this.set({ status: "solved" });
        this.decideFirstTry(true);
        this.callbacks.onDone?.("solved");
      } else {
        this.set({ status: "opponent" });
        this.later(this.timing.replyMs, () => {
          this.playScripted();
          this.set({ status: "solving" });
        });
      }
      return true;
    }

    // Wrong move: show it, then take it back (training) or end the puzzle (sprint).
    this.decideFirstTry(false, [...this.solverMoves, uci]);
    this.sync(move, { assisted: true, hintSquare: null, feedback: this.feedback("bad", to) }, "wrong");
    if (this.mode === "sprint") {
      this.set({ status: "failed" });
      this.callbacks.onDone?.("failed");
    } else {
      this.set({ status: "wrong" });
      this.later(this.timing.wrongMs, () => {
        this.chess.undo();
        const prev = this.chess.history({ verbose: true }).at(-1);
        this.set({
          status: "solving",
          fen: this.chess.fen(),
          inCheck: this.chess.inCheck(),
          lastMove: prev ? { from: prev.from, to: prev.to } : null,
          feedback: null,
        });
      });
    }
    return true;
  }

  /** Highlights the piece to move. Counts as a miss for rating purposes. */
  hint() {
    if (this.state.status !== "solving") return;
    this.decideFirstTry(false);
    this.set({ assisted: true, hintSquare: this.puzzle.moves[this.ply]?.slice(0, 2) ?? null });
  }

  /** Plays the rest of the solution on the board. */
  showSolution() {
    const s = this.state.status;
    if (this.mode === "sprint" || !(s === "solving" || s === "wrong" || s === "opponent")) return;
    this.clearTimers();
    if (s === "wrong") this.chess.undo();
    this.decideFirstTry(false);
    this.set({ status: "revealing", hintSquare: null, feedback: null, fen: this.chess.fen() });
    const step = () => {
      if (this.ply >= this.puzzle.moves.length) {
        this.set({ status: "revealed" });
        this.callbacks.onDone?.("revealed");
        return;
      }
      this.playScripted();
      this.later(this.timing.revealMs, step);
    };
    this.later(this.timing.revealMs / 2, step);
  }

  /** Starts the same puzzle again (unrated: the first try is already decided). */
  retry() {
    if (this.mode === "sprint") return;
    this.state = { ...this.state, tries: this.state.tries + 1 };
    this.start();
  }

  // ---- internals ----

  private playScripted() {
    const uci = this.puzzle.moves[this.ply];
    if (!uci) return;
    const move = this.chess.move(fromUci(uci));
    this.ply++;
    this.sync(move, { feedback: null });
  }

  private sync(move: Move, extra: Partial<PuzzleState>, sound?: "correct" | "wrong") {
    const inCheck = this.chess.inCheck();
    const castle = move.flags.includes("k") || move.flags.includes("q");
    playSound(sound ?? (inCheck ? "check" : move.captured ? "capture" : castle ? "castle" : move.promotion ? "promote" : "move"));
    this.set({ fen: this.chess.fen(), lastMove: { from: move.from, to: move.to }, inCheck, ...extra });
  }

  private feedback(kind: "good" | "bad", square: string) {
    return { kind, square, id: ++this.feedbackId };
  }

  private decideFirstTry(solved: boolean, moves = this.solverMoves) {
    if (this.state.firstTry !== null) return;
    this.set({ firstTry: solved ? "solved" : "failed" });
    this.callbacks.onFirstTry?.(solved, [...moves]);
  }

  private later(ms: number, fn: () => void) {
    const t = setTimeout(() => {
      this.timers.delete(t);
      fn();
    }, ms);
    this.timers.add(t);
  }

  private clearTimers() {
    this.timers.forEach(clearTimeout);
    this.timers.clear();
  }
}
