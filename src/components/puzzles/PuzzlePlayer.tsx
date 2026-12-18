"use client";

import { Chess } from "chess.js";
import { useCallback, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Board } from "@/components/board/Board";
import { BulbIcon, EyeIcon, FlipIcon, RetryIcon } from "@/components/game/icons";
import { TypedMoveInput } from "@/components/game/TypedMove";
import type { PuzzleCallbacks, PuzzlePlayMode, PuzzleState } from "@/game/PuzzleController";
import type { PuzzleData } from "@/game/puzzle";
import { usePuzzle } from "@/hooks/usePuzzle";

interface Props extends PuzzleCallbacks {
  puzzle: PuzzleData;
  mode: PuzzlePlayMode;
  /** Shown above the controls in the side panel (rating, result, next button…). */
  children?: ReactNode;
  /** Replaces the side panel's heading line. */
  heading?: ReactNode;
  /** Shown above the board (sprint timer and score). */
  topBar?: ReactNode;
}

function checkSquare(fen: string, inCheck: boolean): string | null {
  if (!inCheck) return null;
  const chess = new Chess(fen);
  const turn = chess.turn();
  for (const row of chess.board()) for (const sq of row) if (sq?.type === "k" && sq.color === turn) return sq.square;
  return null;
}

function statusText(s: PuzzleState, color: string): { text: string; tone: "plain" | "good" | "bad" } {
  switch (s.status) {
    case "intro":
    case "opponent":
      return { text: s.found === 0 ? "Watch the opponent's move." : "Good. The opponent replies…", tone: "plain" };
    case "solving":
      return s.found === 0
        ? { text: `Find the best move for ${color}.`, tone: "plain" }
        : { text: "Correct. Keep going.", tone: "good" };
    case "wrong":
      return { text: "That's not the move. Try again.", tone: "bad" };
    case "failed":
      return { text: "Missed.", tone: "bad" };
    case "solved":
      // Describes the current try. The first-attempt result and the rating stay with the first try.
      if (s.assisted) return { text: "Solved, with some help.", tone: "good" };
      return s.tries > 1 ? { text: "Solved on retry", tone: "good" } : { text: "Solved!", tone: "good" };
    case "revealing":
      return { text: "Showing the solution…", tone: "plain" };
    case "revealed":
      return { text: "That was the solution.", tone: "plain" };
  }
}

/**
 * Keeps the whole board on screen on tablets and desktops. Whatever sits above
 * the board (page title, sprint status) varies by page, so measure it rather
 * than guess: otherwise the bottom ranks fall below the fold and moves there
 * need scrolling, which is worst in a timed sprint.
 */
function useFitBoardToViewport() {
  const boardRef = useRef<HTMLDivElement>(null);
  const [maxWidth, setMaxWidth] = useState<number | null>(null);
  useLayoutEffect(() => {
    const measure = () => {
      const el = boardRef.current;
      if (!el || window.innerWidth < 640) return setMaxWidth(null); // phones: full width, page scrolls
      const top = el.getBoundingClientRect().top + window.scrollY;
      setMaxWidth(Math.max(288, Math.floor(window.innerHeight - top - 16)));
    };
    measure();
    void document.fonts?.ready.then(measure);
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  return { boardRef, sectionStyle: maxWidth ? { maxWidth: `min(100%, ${maxWidth}px)` } : undefined };
}

export function PuzzlePlayer({ puzzle, mode, onFirstTry, onDone, children, heading, topBar }: Props) {
  const { controller, state } = usePuzzle(puzzle, mode, { onFirstTry, onDone });
  const { boardRef, sectionStyle } = useFitBoardToViewport();
  const [flipped, setFlipped] = useState(false);
  const [blindfold, setBlindfold] = useState(false);
  const colorName = controller.color === "w" ? "White" : "Black";
  const orientation = (controller.color === "w") !== flipped ? "white" : "black";

  const onMove = useCallback((from: string, to: string, promo?: string) => controller.playerMove(from, to, promo), [controller]);
  const getTargets = useCallback((sq: string) => controller.targetsFrom(sq), [controller]);
  const needsPromotion = useCallback((from: string, to: string) => controller.needsPromotion(from, to), [controller]);

  const marks = useMemo(() => {
    const m: Record<string, "hint" | "good" | "bad"> = {};
    if (state.hintSquare) m[state.hintSquare] = "hint";
    if (state.feedback) m[state.feedback.square] = state.feedback.kind;
    return m;
  }, [state.hintSquare, state.feedback]);
  const check = useMemo(() => checkSquare(state.fen, state.inCheck), [state.fen, state.inCheck]);
  const status = statusText(state, colorName);
  const over = state.status === "solved" || state.status === "revealed" || state.status === "failed";

  return (
    <div className="pt-4 lg:grid lg:grid-cols-[minmax(0,1fr)_21rem] lg:gap-8 lg:pt-6">
      <section aria-label="Puzzle board" style={sectionStyle} className="mx-auto w-full max-w-[min(100%,calc(100dvh-11rem))] lg:max-w-[min(100%,calc(100dvh-11.5rem))]">
        {topBar}
        <div ref={boardRef} className="-mx-4 sm:mx-0">
          <Board
            id={`puzzle-${puzzle.id}`}
            fen={state.fen}
            orientation={orientation}
            interactive={state.status === "solving"}
            movableColor={controller.color}
            lastMove={state.lastMove}
            checkSquare={check}
            getTargets={getTargets}
            needsPromotion={needsPromotion}
            onMove={onMove}
            marks={marks}
            hidePieces={blindfold}
            // Puzzles may need an underpromotion, so the auto-queen setting never picks for the solver here.
            allowAutoQueen={false}
          />
        </div>
      </section>

      <aside aria-label="Puzzle panel" className="mt-3 flex flex-col gap-4 lg:mt-0">
        <div className="flex items-center gap-3">
          <span
            aria-hidden
            className={`size-5 shrink-0 rounded-full border border-line ${controller.color === "w" ? "bg-[#f4f1ea]" : "bg-[#1e2330]"}`}
          />
          <div className="min-w-0">{heading ?? <p className="font-semibold">You play {colorName}</p>}</div>
        </div>

        <div className="rounded-xl border border-line bg-surface p-4">
          <p
            aria-live="polite"
            className={`type-wide text-lg ${status.tone === "good" ? "text-ok" : status.tone === "bad" ? "text-danger" : "text-ink"}`}
          >
            {status.text}
          </p>
          {state.total > 1 && (
            <div className="mt-3 flex items-center gap-1.5" role="img" aria-label={`${state.found} of ${state.total} moves found`}>
              {Array.from({ length: state.total }, (_, i) => (
                <span key={i} className={`h-1.5 flex-1 rounded-full ${i < state.found ? "bg-ok" : "bg-surface-2"}`} />
              ))}
            </div>
          )}
        </div>

        <TypedMoveInput fen={state.fen} enabled={state.status === "solving"} onMove={onMove} blindfold={blindfold} onBlindfold={setBlindfold} />

        {children}

        {mode === "train" && (
          <div className="grid grid-cols-3 gap-2">
            <ControlButton onClick={() => controller.hint()} disabled={state.status !== "solving" || state.hintSquare !== null} title="Highlights the piece to move. Counts as a miss for your rating.">
              <BulbIcon className="size-5" /> Hint
            </ControlButton>
            <ControlButton onClick={() => controller.showSolution()} disabled={over || state.status === "revealing" || state.status === "intro"} title="Plays out the solution. Counts as a miss for your rating.">
              <EyeIcon className="size-5" /> Solution
            </ControlButton>
            <ControlButton onClick={() => controller.retry()} disabled={!over} title="Try this puzzle again from the start.">
              <RetryIcon className="size-5" /> Retry
            </ControlButton>
          </div>
        )}
        <div className="flex">
          <ControlButton onClick={() => setFlipped((f) => !f)} title="Flip the board">
            <FlipIcon className="size-5" /> Flip board
          </ControlButton>
        </div>
      </aside>
    </div>
  );
}

function ControlButton({ children, onClick, disabled, title }: { children: ReactNode; onClick: () => void; disabled?: boolean; title?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-md bg-surface-2 px-3 text-sm font-medium text-ink hover:bg-line disabled:opacity-40 disabled:hover:bg-surface-2"
    >
      {children}
    </button>
  );
}
