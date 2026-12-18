"use client";
// The five kinds of lesson step. Each renders its board and its side panel through LessonFrame
// and reports when it is solved.
import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Chess } from "chess.js";
import type { BoardProps } from "@/components/board/Board";
import { FlatBoard, type FlatMark } from "@/components/train/FlatBoard";
import type { MoveTarget } from "@/game/BotGameController";
import {
  attackerOf, drillDone, drillFen, drillMove, drillPar, drillTargets, fenOf, guardedSquares, mateFeedback, meetsPly, startDrill, uciOf,
  type FindStep, type InfoStep, type Lesson, type LessonArrow, type MoveStep, type PieceCode, type PlayStep, type QuizStep, type StarsStep, type StepMark,
} from "@/lib/lessons";
import { drillStatus, verifyResult, type DrillStatus, type EndgameDrill } from "@/lib/endgames";
import { useStockfish } from "@/engine/useStockfish";
import { playSound } from "@/lib/sounds";
import { speak } from "@/lib/speech";

/** Turns **bold** in lesson text into <strong>. */
export function Rich({ text }: { text: string }) {
  return <>{text.split(/\*\*(.+?)\*\*/g).map((part, i) => (i % 2 ? <strong key={i} className="font-semibold text-ink">{part}</strong> : part))}</>;
}

export interface FrameProps {
  lesson: Lesson; unitTitle: string; index: number; solved: boolean;
  onBack: () => void; onNext: () => void; onExit: () => void;
}
/** Counts toward the lesson's stars: mistakes and hints both cost. */
export interface Tracker { mistake: () => void; hint: () => void }
const PIECE_WORD: Record<string, string> = { P: "pawn", N: "knight", B: "bishop", R: "rook", Q: "queen", K: "king" };

function StepDots({ total, index }: { total: number; index: number }) {
  return (
    <div className="mt-3 flex gap-1" role="img" aria-label={`Step ${index + 1} of ${total}`}>
      {Array.from({ length: total }, (_, i) => <span key={i} className={`h-1.5 flex-1 rounded-full ${i < index ? "bg-brass" : i === index ? "bg-brass/60" : "bg-line"}`} />)}
    </div>
  );
}

/**
 * The board is owned by the lesson player and stays mounted from step to step (remounting the
 * 2D board costs a quarter of a second and a flash). Each step hands it what to show.
 */
export type BoardSlot = { kind: "board"; props: Omit<BoardProps, "id"> } | { kind: "flat"; node: ReactNode } | null;
export const BoardSlotContext = createContext<(slot: BoardSlot) => void>(() => {});
function useBoardSlot(slot: BoardSlot) {
  const set = useContext(BoardSlotContext);
  useLayoutEffect(() => { set(slot); }, [set, slot]);
}
/** Whether a step shows a board (known before the step renders, so the layout doesn't jump). */
export const stepHasBoard = (s: Lesson["steps"][number]) => s.kind === "find" || s.kind === "stars" || s.kind === "move" || (("position" in s) && !!s.position);

/** The lesson panel: title, step progress, the step's text and controls, and Back/Continue. */
export function LessonFrame({ lesson, unitTitle, index, solved, onBack, onNext, onExit, text, children }: FrameProps & { text: string; children?: ReactNode }) {
  const total = lesson.steps.length, last = index === total - 1;
  const textRef = useRef<HTMLDivElement>(null);
  // Move reading focus to each new step, so keyboard and screen-reader users start at its text.
  useEffect(() => { if (index > 0) textRef.current?.focus({ preventScroll: true }); }, [index]);
  return (
    <div className="riya-card" data-testid="lesson-panel">
      <div className="flex items-center justify-between gap-2 text-sm">
        <button type="button" onClick={onExit} className="font-semibold text-brass underline underline-offset-2">← All lessons</button>
        <span className="text-muted">{unitTitle}</span>
      </div>
      <h1 className="type-wide mt-3 text-2xl">{lesson.title}</h1>
      <StepDots total={total} index={index} />
      <div className="mt-1 flex items-center justify-between gap-2">
        <p className="text-xs text-muted" data-testid="step-count">Step {index + 1} of {total}</p>
        <button type="button" className="text-xs font-semibold text-brass underline underline-offset-2" onClick={() => speak(text.replace(/\*\*/g, ""))} aria-label="Listen to this step">Listen</button>
      </div>
      <div ref={textRef} tabIndex={-1} className="mt-3 leading-relaxed text-muted outline-none" data-testid="step-text"><Rich text={text} /></div>
      {children}
      <div className="mt-6 flex items-center justify-between gap-2">
        <button type="button" className="riya-button" onClick={onBack} disabled={index === 0} aria-keyshortcuts="ArrowLeft">Back</button>
        <button type="button" className="riya-primary min-w-32" onClick={onNext} disabled={!solved} data-testid="lesson-next" aria-keyshortcuts="ArrowRight">{last ? "Finish lesson" : "Continue"}</button>
      </div>
    </div>
  );
}

function Feedback({ text, tone }: { text: string; tone: "ok" | "bad" | "muted" }) {
  return <p aria-live="polite" data-testid="lesson-feedback" data-tone={tone} className={`mt-3 min-h-6 text-sm font-medium ${tone === "ok" ? "text-ok" : tone === "bad" ? "text-danger" : "text-muted"}`}>{text}</p>;
}

const NO_MARKS: Record<string, StepMark> = {};

// ---- Info ------------------------------------------------------------------------------------
export function InfoView({ step, frame }: { step: InfoStep; frame: FrameProps }) {
  const slot = useMemo<BoardSlot>(() => step.position ? { kind: "board", props: { fen: fenOf(step.position), orientation: "white", arrows: step.arrows, marks: step.marks ?? NO_MARKS, lastMove: step.lastMove ?? null, instant: true } } : null, [step]);
  useBoardSlot(slot);
  return (
    <LessonFrame {...frame} text={step.text}>
      {!!step.links?.length && (
        <div className="mt-4 flex flex-wrap gap-2">
          {step.links.map(l => <Link key={l.href} href={l.href} prefetch={false} className="riya-button">{l.label} →</Link>)}
        </div>
      )}
    </LessonFrame>
  );
}

// ---- Find a square -----------------------------------------------------------------------------
export function FindView({ step, frame, onSolved, track }: { step: FindStep; frame: FrameProps; onSolved: () => void; track: Tracker }) {
  const [i, setI] = useState(0);
  const [marks, setMarks] = useState<Record<string, FlatMark>>({});
  const [flash, setFlash] = useState(0);
  const [msg, setMsg] = useState<{ text: string; tone: "ok" | "bad" | "muted" }>({ text: "", tone: "muted" });
  const done = i >= step.prompts.length;
  function click(sq: string) {
    if (done) return;
    const want = step.prompts[i].square;
    setFlash(f => f + 1);
    if (sq === want) {
      playSound("correct", 0.5);
      setMarks({ [sq]: "good" });
      const n = i + 1;
      setI(n);
      if (n >= step.prompts.length) { setMsg({ text: "All found. Well done!", tone: "ok" }); onSolved(); }
      else setMsg({ text: `Yes, that's ${want}.`, tone: "ok" });
    } else {
      playSound("wrong", 0.4);
      track.mistake();
      setMarks({ [sq]: "bad" });
      setMsg({ text: `That's ${sq}. Try again.`, tone: "bad" });
    }
  }
  const clickRef = useRef(click);
  clickRef.current = click;
  const slot = useMemo<BoardSlot>(() => ({ kind: "flat", node: <FlatBoard orientation="white" showCoordinates announceSquares={false} marks={marks} markKey={flash} onSquare={sq => clickRef.current(sq)} label="Board: click the square named in the lesson" disabled={done} /> }), [marks, flash, done]);
  useBoardSlot(slot);
  return (
    <LessonFrame {...frame} text={step.text}>
      <p className="mt-3 text-lg font-semibold text-ink" data-testid="find-prompt">{done ? "✓ Done" : step.prompts[i].prompt}</p>
      <Feedback {...msg} />
    </LessonFrame>
  );
}

// ---- Star drill ------------------------------------------------------------------------------
export function StarsView({ step, frame, onSolved, track }: { step: StarsStep; frame: FrameProps; onSolved: () => void; track: Tracker }) {
  const [state, setState] = useState(() => startDrill(step));
  const [hint, setHint] = useState<LessonArrow | null>(null);
  const [last, setLast] = useState<{ from: string; to: string } | null>(null);
  const par = useMemo(() => drillPar(step)?.moves ?? null, [step]);
  const done = drillDone(state);
  const fen = drillFen(step, state);
  const [warning, setWarning] = useState("");
  const danger = useMemo(() => guardedSquares(step, state), [step, state]);
  const marks = useMemo(() => ({ ...Object.fromEntries(danger.map(s => [s, "bad" as const])), ...Object.fromEntries(state.stars.map(s => [s, "star" as const])) }), [state.stars, danger]);
  const getTargets = useCallback((sq: string): MoveTarget[] => (done || sq !== state.at ? [] : drillTargets(step, state)), [done, state, step]);
  const onMove = useCallback((from: string, to: string) => {
    if (from !== state.at) return false;
    const attacker = attackerOf(step, state, to);
    if (attacker) {
      const piece = { ...state.guards, ...state.enemies }[attacker] as PieceCode;
      playSound("wrong", 0.5);
      track.mistake();
      setWarning(`Not there: the ${PIECE_WORD[piece[1]]} on ${attacker} would capture your ${PIECE_WORD[step.piece[1]]}.`);
      return false;
    }
    const next = drillMove(step, state, to);
    if (!next) return false;
    setWarning("");
    const captured = !!state.enemies[to], collected = state.stars.includes(to);
    playSound(captured ? "capture" : "move", collected ? 0.5 : 0.7);
    if (collected) playSound("correct", 0.35);
    setState(next); setLast({ from, to }); setHint(null);
    if (drillDone(next)) { playSound("end", 0.5); onSolved(); }
    return true;
  }, [state, step, onSolved, track]);
  const restart = () => { setState(startDrill(step)); setLast(null); setHint(null); setWarning(""); };
  const showHint = () => { const p = drillPar(step, state); if (p?.next) { track.hint(); setHint({ from: state.at, to: p.next, color: "#3e9a52" }); } };
  const left = state.stars.length + Object.keys(state.enemies).length;
  const result = done ? (par !== null && state.moves <= par ? `Perfect: ${state.moves} move${state.moves === 1 ? "" : "s"}, the fewest possible.` : `Done in ${state.moves} moves. It can be done in ${par}: try again for a perfect run?`) : null;
  const slot = useMemo<BoardSlot>(() => ({ kind: "board", props: { fen, orientation: "white", interactive: !done, movableColor: "w", getTargets, onMove, marks, lastMove: last, arrows: hint ? [hint] : undefined, instant: state.moves === 0 } }), [fen, done, getTargets, onMove, marks, last, hint, state.moves]);
  useBoardSlot(slot);
  return (
    <LessonFrame {...frame} text={step.text}>
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm" data-testid="drill-status" data-left={left} data-moves={state.moves}>
        <span>Moves: <strong className="tabular-nums text-ink">{state.moves}</strong></span>
        {par !== null && <span className="text-muted">Best possible: {par}</span>}
        <span className="text-muted">{left ? `${left} to go` : "All collected"}</span>
      </p>
      {step.guards && <p className="mt-2 flex items-center gap-2 text-xs text-muted"><span aria-hidden="true" className="inline-block size-3 rounded-sm bg-[rgba(200,62,44,.6)]" />Red squares are attacked by a black piece.</p>}
      <Feedback text={warning || result || (state.moves === 0 ? "Click your piece to see where it can go." : "")} tone={warning ? "bad" : result ? (par !== null && state.moves <= par ? "ok" : "muted") : "muted"} />
      <div className="mt-1 flex gap-2">
        <button type="button" className="riya-button !min-h-9 text-xs" onClick={showHint} disabled={done}>Hint</button>
        <button type="button" className="riya-button !min-h-9 text-xs" onClick={restart} disabled={state.moves === 0}>Restart</button>
      </div>
    </LessonFrame>
  );
}

// ---- Find the move ----------------------------------------------------------------------------
function solutionMove(chess: Chess, ply: MoveStep["line"][number]): { from: string; to: string } | null {
  for (const m of chess.moves({ verbose: true })) {
    const uci = uciOf(m);
    if (ply.accept?.[0] === uci) return { from: m.from, to: m.to };
    if (ply.mate) { const c = new Chess(chess.fen()); c.move(m); if (c.isCheckmate()) return { from: m.from, to: m.to }; }
  }
  return null;
}

export function MoveView({ step, frame, onSolved, track }: { step: MoveStep; frame: FrameProps; onSolved: () => void; track: Tracker }) {
  const startFen = useMemo(() => fenOf(step.position), [step]);
  const learner = startFen.split(" ")[1] as "w" | "b";
  const [fen, setFen] = useState(startFen);
  const [ply, setPly] = useState(0);
  const [last, setLast] = useState<{ from: string; to: string } | null>(step.lastMove ?? null);
  const [wrong, setWrong] = useState<{ from: string; to: string } | null>(null);
  const [hintLevel, setHintLevel] = useState(0);
  const [msg, setMsg] = useState<{ text: string; tone: "ok" | "bad" | "muted" }>({ text: "", tone: "muted" });
  const replyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (replyTimer.current) clearTimeout(replyTimer.current); }, []);
  const done = ply >= step.line.length;
  const chess = useMemo(() => new Chess(fen), [fen]);
  const yourTurn = !done && chess.turn() === learner;

  const getTargets = useCallback((sq: string): MoveTarget[] =>
    yourTurn ? chess.moves({ square: sq as never, verbose: true }).map(m => ({ square: m.to, capture: !!m.captured })) : [], [chess, yourTurn]);
  const needsPromotion = useCallback((from: string, to: string) =>
    chess.moves({ square: from as never, verbose: true }).some(m => m.to === to && !!m.promotion), [chess]);

  const onMove = useCallback((from: string, to: string, promotion?: string) => {
    if (!yourTurn) return false;
    const c = new Chess(fen);
    let m;
    try { m = c.move({ from, to, promotion }); } catch { return false; }
    const uci = uciOf(m), goal = step.line[ply];
    if (!meetsPly(goal, uci, c)) {
      playSound("wrong", 0.5);
      track.mistake();
      setWrong({ from, to });
      setMsg({ text: step.wrong?.[uci] ?? (goal.mate ? mateFeedback(c) : "Not quite. Try again, or ask for a hint."), tone: "bad" });
      return false;
    }
    playSound(c.isCheckmate() ? "end" : m.captured ? "capture" : m.san.startsWith("O-") ? "castle" : "move");
    setWrong(null); setHintLevel(0);
    setFen(c.fen()); setLast({ from, to });
    const nextPly = ply + 1;
    if (goal.reply) {
      setMsg({ text: `${m.san}: good.`, tone: "ok" });
      const reply = goal.reply;
      replyTimer.current = setTimeout(() => {
        replyTimer.current = null;
        const r = new Chess(c.fen());
        const rm = r.move({ from: reply.slice(0, 2), to: reply.slice(2, 4), promotion: reply[4] });
        playSound(rm.captured ? "capture" : "move", 0.6);
        setFen(r.fen()); setLast({ from: rm.from, to: rm.to }); setPly(nextPly);
        setMsg({ text: `${m.san}: good. The reply was ${rm.san}. Now finish the job.`, tone: "ok" });
      }, 550);
    } else {
      setPly(nextPly);
      if (nextPly >= step.line.length) { setMsg({ text: step.success, tone: "ok" }); onSolved(); }
    }
    return true;
  }, [yourTurn, fen, step, ply, onSolved, track]);

  const goal = step.line[Math.min(ply, step.line.length - 1)];
  const sol = useMemo(() => (yourTurn ? solutionMove(chess, goal) : null), [chess, goal, yourTurn]);
  const marks = useMemo(() => {
    const m: Record<string, "hint" | "good" | "bad"> = {};
    if (hintLevel >= 1 && sol) m[sol.from] = "hint";
    if (wrong) { m[wrong.from] = "bad"; m[wrong.to] = "bad"; }
    return m;
  }, [hintLevel, sol, wrong]);
  const arrows = useMemo(() => { const a = [...(step.arrows ?? []), ...(hintLevel >= 2 && sol ? [{ ...sol, color: "#3e9a52" }] : [])]; return a.length ? a : undefined; }, [step, hintLevel, sol]);
  const check = useMemo(() => (chess.inCheck() ? chess.board().flat().find(p => p?.type === "k" && p.color === chess.turn())?.square ?? null : null), [chess]);
  const slot = useMemo<BoardSlot>(() => ({ kind: "board", props: { fen, orientation: learner === "w" ? "white" : "black", interactive: yourTurn, movableColor: learner, getTargets, needsPromotion, onMove, lastMove: last, checkSquare: check, marks, arrows, instant: fen === startFen } }), [fen, learner, yourTurn, getTargets, needsPromotion, onMove, last, check, marks, arrows, startFen]);
  useBoardSlot(slot);
  const reset = () => { if (replyTimer.current) { clearTimeout(replyTimer.current); replyTimer.current = null; } setFen(startFen); setPly(0); setLast(step.lastMove ?? null); setWrong(null); setHintLevel(0); setMsg({ text: "", tone: "muted" }); };

  return (
    <LessonFrame {...frame} text={step.text}>
      <p className="mt-3 text-sm text-muted">{learner === "w" ? "White" : "Black"} to move.</p>
      {hintLevel > 0 && !done && <p className="mt-1 text-sm" data-testid="move-hint">{hintLevel === 1 ? step.hint : "Follow the green arrow."}</p>}
      <Feedback {...msg} />
      <div className="mt-1 flex gap-2">
        <button type="button" className="riya-button !min-h-9 text-xs" onClick={() => { track.hint(); setHintLevel(h => Math.min(2, h + 1)); }} disabled={!yourTurn || hintLevel >= 2}>{hintLevel === 0 ? "Hint" : "Show me"}</button>
        <button type="button" className="riya-button !min-h-9 text-xs" onClick={reset} disabled={fen === startFen}>Reset</button>
      </div>
    </LessonFrame>
  );
}

// ---- Question --------------------------------------------------------------------------------
export function QuizView({ step, frame, onSolved, track }: { step: QuizStep; frame: FrameProps; onSolved: () => void; track: Tracker }) {
  const [picked, setPicked] = useState<number | null>(null);
  const [right, setRight] = useState(false);
  // Answers already tried: picking the same wrong answer again shows its feedback but costs nothing more.
  const tried = useRef(new Set<number>());
  const slot = useMemo<BoardSlot>(() => step.position ? { kind: "board", props: { fen: fenOf(step.position), orientation: "white", arrows: step.arrows, marks: step.marks ?? NO_MARKS, instant: true } } : null, [step]);
  useBoardSlot(slot);
  function pick(i: number) {
    if (right) return;
    setPicked(i);
    if (step.choices[i].correct) { setRight(true); playSound("correct", 0.5); onSolved(); return; }
    if (tried.current.has(i)) return;
    tried.current.add(i);
    playSound("wrong", 0.4); track.mistake();
  }
  const choice = picked === null ? null : step.choices[picked];
  return (
    <LessonFrame {...frame} text={step.text}>
      <div className="mt-4 grid gap-2" role="group" aria-label="Answers">
        {step.choices.map((c, i) => {
          const state = picked === i ? (c.correct ? "right" : "wrong") : right && c.correct ? "right" : null;
          return (
            <button key={c.label} type="button" onClick={() => pick(i)} disabled={right} data-choice={c.label} data-result={state ?? undefined}
              className={`min-h-11 rounded-lg border px-3 py-2 text-left text-sm font-semibold ${state === "right" ? "border-ok bg-ok/10" : state === "wrong" ? "border-danger bg-danger/10" : "border-line bg-surface-2 hover:border-brass"}`}>
              {state === "right" ? "✓ " : state === "wrong" ? "✗ " : ""}{c.label}
            </button>
          );
        })}
      </div>
      <Feedback text={choice ? choice.why : ""} tone={choice ? (choice.correct ? "ok" : "bad") : "muted"} />
    </LessonFrame>
  );
}

// ---- Play it out against the engine --------------------------------------------------------
const ENGINE_OPTIONS = { "Skill Level": 20, UCI_LimitStrength: false, MultiPV: 1 };
const asUci = (m: { from: string; to: string; promotion?: string }) => `${m.from}${m.to}${m.promotion ?? ""}`;
function replay(fen: string, moves: string[]): Chess {
  const c = new Chess(fen);
  for (const u of moves) c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
  return c;
}

export function PlayView({ step, frame, onSolved, track }: { step: PlayStep; frame: FrameProps; onSolved: () => void; track: Tracker }) {
  const engine = useStockfish();
  const startFen = useMemo(() => fenOf(step.position), [step]);
  const player = startFen.split(" ")[1] as "w" | "b";
  const drill = useMemo<EndgameDrill>(() => ({ id: "lesson", title: "", group: "Basic mates", fen: startFen, goal: step.goal, par: step.par, limit: step.limit, summary: "", tip: step.tip }), [step, startFen]);
  const [moves, setMoves] = useState<string[]>([]);
  const [status, setStatus] = useState<DrillStatus>({ state: "playing" });
  const [thinking, setThinking] = useState(false);
  const [hint, setHint] = useState<(LessonArrow & { uci: string }) | null>(null);
  const [error, setError] = useState("");
  const [showTip, setShowTip] = useState(false);
  const epoch = useRef(0);
  useEffect(() => () => { epoch.current++; }, []);
  const chess = useMemo(() => replay(startFen, moves), [startFen, moves]);
  const fen = chess.fen();
  const mine = moves.filter((_, i) => i % 2 === 0).length;
  const yourTurn = status.state === "playing" && !thinking && chess.turn() === player;

  const finish = useCallback((s: DrillStatus) => {
    setStatus(s); setThinking(false);
    if (s.state === "won") { playSound("correct"); onSolved(); }
    else if (s.state === "lost") { playSound("end", 0.6); track.mistake(); }
  }, [onSolved, track]);

  const respond = useCallback(async (line: string[], verify: boolean) => {
    const my = ++epoch.current;
    setThinking(true); setError("");
    try {
      const r = await engine.search({ fen: startFen, moves: line, options: ENGINE_OPTIONS, go: { movetime: verify ? 900 : 450 } });
      if (my !== epoch.current || r.cancelled) return;
      const playerMoves = line.filter((_, i) => i % 2 === 0).length;
      if (verify) { finish(verifyResult(drill, r.lines[0]?.cp ?? null, r.lines[0]?.mate ?? null)); return; }
      const c = replay(startFen, line);
      if (!r.bestmove || !c.moves({ verbose: true }).some(m => asUci(m) === r.bestmove)) throw new Error("The engine did not return a legal move.");
      const m = c.move({ from: r.bestmove.slice(0, 2), to: r.bestmove.slice(2, 4), promotion: r.bestmove[4] });
      playSound(c.isCheck() ? "check" : m.captured ? "capture" : "move", 0.7);
      const next = [...line, r.bestmove];
      setMoves(next); setThinking(false);
      const s = drillStatus(drill, c, player, playerMoves);
      if (s.state === "won" || s.state === "lost") finish(s);
    } catch (e) {
      if (my !== epoch.current) return;
      setThinking(false);
      setError(e instanceof Error ? e.message : "The engine stopped.");
    }
  }, [engine, startFen, drill, player, finish]);

  const getTargets = useCallback((sq: string): MoveTarget[] =>
    yourTurn ? chess.moves({ square: sq as never, verbose: true }).map(m => ({ square: m.to, capture: !!m.captured })) : [], [chess, yourTurn]);
  const needsPromotion = useCallback((from: string, to: string) => chess.moves({ square: from as never, verbose: true }).some(m => m.to === to && !!m.promotion), [chess]);
  const onMove = useCallback((from: string, to: string, promotion?: string) => {
    if (!yourTurn) return false;
    const c = new Chess(fen);
    let m;
    try { m = c.move({ from, to, promotion }); } catch { return false; }
    playSound(c.isCheckmate() ? "end" : c.isCheck() ? "check" : m.captured ? "capture" : "move");
    const line = [...moves, asUci(m)];
    setMoves(line); setHint(null);
    const s = drillStatus(drill, c, player, mine + 1, !!m.promotion);
    if (s.state === "won" || s.state === "lost") finish(s);
    else void respond(line, s.state === "verify");
    return true;
  }, [yourTurn, fen, moves, drill, player, mine, finish, respond]);

  async function showMe() {
    if (!yourTurn) return;
    const my = ++epoch.current;
    setThinking(true);
    try {
      const r = await engine.search({ fen: startFen, moves, options: ENGINE_OPTIONS, go: { movetime: 700 } });
      if (my !== epoch.current || r.cancelled || !r.bestmove) return;
      track.hint();
      setHint({ from: r.bestmove.slice(0, 2), to: r.bestmove.slice(2, 4), color: "#3e9a52", uci: r.bestmove });
    } catch (e) { setError(e instanceof Error ? e.message : "The engine stopped."); }
    finally { if (my === epoch.current) setThinking(false); }
  }
  function retry() {
    epoch.current++; engine.cancelAll();
    setMoves([]); setStatus({ state: "playing" }); setThinking(false); setHint(null); setError("");
  }

  const last = moves.length ? { from: moves[moves.length - 1].slice(0, 2), to: moves[moves.length - 1].slice(2, 4) } : null;
  const check = useMemo(() => (chess.inCheck() ? chess.board().flat().find(p => p?.type === "k" && p.color === chess.turn())?.square ?? null : null), [chess]);
  const arrows = useMemo(() => (hint ? [hint] : undefined), [hint]);
  const slot = useMemo<BoardSlot>(() => ({ kind: "board", props: { fen, orientation: player === "w" ? "white" : "black", interactive: yourTurn, movableColor: player, getTargets, needsPromotion, onMove, lastMove: last, checkSquare: check, arrows, instant: moves.length === 0 } }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fen, player, yourTurn, getTargets, needsPromotion, onMove, check, arrows, moves.length]);
  useBoardSlot(slot);

  const statusText = status.state === "won" ? `${status.reason} ${mine <= step.par ? `Perfect: ${mine} moves.` : `${mine} moves (par ${step.par}).`}`
    : status.state === "lost" ? `${status.reason} Try again.`
    : thinking ? "The engine is thinking…" : chess.turn() === player ? "Your move." : "";
  return (
    <LessonFrame {...frame} text={step.text}>
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm" data-testid="play-status" data-state={status.state} data-moves={mine}>
        <span>Your moves: <strong className="tabular-nums text-ink">{mine}</strong> / {step.limit}</span>
        <span className="text-muted">Par {step.par}</span>
      </p>
      <Feedback text={error ? `The engine couldn't continue: ${error}` : statusText} tone={error || status.state === "lost" ? "bad" : status.state === "won" ? "ok" : "muted"} />
      {hint && <p className="text-sm" data-testid="play-hint" data-move={hint.uci}>Follow the green arrow.</p>}
      <div className="mt-1 flex flex-wrap gap-2">
        <button type="button" className="riya-button !min-h-9 text-xs" onClick={showMe} disabled={!yourTurn}>Show me</button>
        <button type="button" className="riya-button !min-h-9 text-xs" onClick={retry} disabled={!moves.length && status.state === "playing"}>{status.state === "lost" ? "Try again" : "Restart"}</button>
        <button type="button" className="riya-button !min-h-9 text-xs" aria-expanded={showTip} onClick={() => setShowTip(t => !t)}>Tip</button>
      </div>
      {showTip && <p className="mt-2 rounded-lg bg-surface-2 p-3 text-sm">{step.tip}</p>}
    </LessonFrame>
  );
}
