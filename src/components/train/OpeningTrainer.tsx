"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Chess } from "chess.js";
import { Board } from "@/components/board/Board";
import type { MoveTarget } from "@/game/BotGameController";
import { HERE } from "@/lib/appShell";
import { notify } from "@/lib/notifications";
import Link from "next/link";
import { OPENING_TOTAL } from "@/data/openingCount";
import { allLines, autoplay, BOX_DAYS, expectedMove, getLine, isDue, learnerToMove, lineMoves, loadOpeningProgress, MASTERED_BOX, nextDue, OPENING_LINES, removeFromRepertoire, saveOpeningRun, startDrill, tryMove, withHint, type Drill, type OpeningLine, type OpeningProgress } from "@/lib/openings";
import { playSound } from "@/lib/sounds";
import { TRAINING_EVENT } from "@/lib/trainingStore";
import { TrainHeading, TrainNav } from "./TrainNav";

type Mode = "learn" | "practice";

function Pips({ box }: { box: number }) {
  return (
    <span className="flex gap-0.5" aria-label={`Mastery ${box} of ${BOX_DAYS.length - 1}`}>
      {BOX_DAYS.slice(1).map((_, i) => <span key={i} className={`h-1.5 w-3 rounded-full ${i < box ? "bg-brass" : "bg-line"}`} />)}
    </span>
  );
}

export function OpeningTrainer() {
  const [progress, setProgress] = useState<OpeningProgress>({});
  const [line, setLine] = useState<OpeningLine>(OPENING_LINES[0]);
  const [mode, setMode] = useState<Mode>("learn");
  const [drill, setDrill] = useState<Drill>(() => startDrill(OPENING_LINES[0]));
  const [feedback, setFeedback] = useState<{ text: string; tone: "ok" | "bad" | "muted" }>({ text: "Play the first move of the line.", tone: "muted" });
  const [wrong, setWrong] = useState<{ from: string; to: string } | null>(null);
  const [hintLevel, setHintLevel] = useState(0);
  const [recorded, setRecorded] = useState(false);
  const [now, setNow] = useState(() => new Date(0));
  const [lines, setLines] = useState<OpeningLine[]>(OPENING_LINES);

  useEffect(() => {
    const refresh = () => { setProgress(loadOpeningProgress()); setLines(allLines()); setNow(new Date()); };
    refresh();
    window.addEventListener(TRAINING_EVENT, refresh);
    return () => window.removeEventListener(TRAINING_EVENT, refresh);
  }, []);

  const moves = useMemo(() => lineMoves(line), [line]);
  const chess = useMemo(() => {
    const c = new Chess();
    for (const m of moves.slice(0, drill.ply)) c.move(m.san);
    return c;
  }, [moves, drill.ply]);
  const fen = chess.fen();
  const yourTurn = !drill.complete && learnerToMove(line, drill.ply);
  const expected = expectedMove(line, drill);

  const begin = useCallback((l: OpeningLine, m: Mode) => {
    setLine(l); setMode(m); setDrill(startDrill(l)); setWrong(null); setHintLevel(0); setRecorded(false);
    setFeedback({ text: m === "learn" ? "Follow the arrows to learn the line." : "From memory: play the book move.", tone: "muted" });
  }, []);

  // ?line=<id> opens a line, e.g. one just added from the Opening library.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("line");
    const l = getLine(id);
    if (l) begin(l, loadOpeningProgress()[l.id] ? "practice" : "learn");
  }, [begin]);

  // The opponent's book replies are played after a short pause.
  useEffect(() => {
    if (drill.complete || learnerToMove(line, drill.ply)) return;
    const id = setTimeout(() => {
      const next = autoplay(line, drill, 1);
      playSound(moves[drill.ply]?.captured ? "capture" : "move", 0.6);
      setDrill(next);
    }, 450);
    return () => clearTimeout(id);
  }, [drill, line, moves]);

  // Save a practice run once it is complete.
  useEffect(() => {
    if (!drill.complete || recorded) return;
    setRecorded(true);
    if (mode === "learn") { setFeedback({ text: "Line complete. Now try it from memory.", tone: "ok" }); return; }
    const clean = drill.mistakes === 0 && drill.hints === 0;
    const all = saveOpeningRun(line.id, drill);
    setProgress(all);
    playSound(clean ? "correct" : "end", 0.7);
    setFeedback({ text: clean ? "Perfect run! This line moves up a box." : `Complete with ${drill.mistakes} mistake${drill.mistakes === 1 ? "" : "s"}${drill.hints ? ` and ${drill.hints} hint${drill.hints === 1 ? "" : "s"}` : ""}. It will come back sooner.`, tone: clean ? "ok" : "muted" });
    if (all[line.id]?.box === MASTERED_BOX && clean) notify("Opening mastered", `${line.name} reached mastery box ${MASTERED_BOX}.`);
  }, [drill, recorded, mode, line]);

  const getTargets = useCallback((square: string): MoveTarget[] =>
    chess.moves({ square: square as never, verbose: true }).map(m => ({ square: m.to, capture: !!m.captured })), [chess]);
  const needsPromotion = useCallback((from: string, to: string) =>
    chess.moves({ square: from as never, verbose: true }).some(m => m.to === to && !!m.promotion), [chess]);

  const onMove = useCallback((from: string, to: string, promotion?: string) => {
    if (!yourTurn) return false;
    const r = tryMove(line, drill, { from, to, promotion });
    if (r.verdict === "wrong") {
      setDrill(r.drill); setWrong({ from, to });
      playSound("wrong", 0.5);
      setFeedback({ text: "That's not the book move. Try again.", tone: "bad" });
      return false;
    }
    const m = moves[drill.ply];
    playSound(m.captured ? "capture" : m.san.startsWith("O-") ? "castle" : "move");
    setWrong(null); setHintLevel(0);
    setFeedback({ text: `${m.san} — correct.`, tone: "ok" });
    setDrill(r.drill);
    return true;
  }, [yourTurn, line, drill, moves]);

  const hint = () => {
    if (!yourTurn) return;
    if (mode === "practice") setDrill(d => withHint(d));
    setHintLevel(h => Math.min(2, h + 1));
  };

  const showArrow = yourTurn && expected && (mode === "learn" || hintLevel >= 2);
  const marks: Record<string, "hint" | "good" | "bad"> = {};
  if (yourTurn && expected && mode === "practice" && hintLevel === 1) marks[expected.from] = "hint";
  if (wrong) { marks[wrong.from] = "bad"; marks[wrong.to] = "bad"; }
  const last = drill.ply ? moves[drill.ply - 1] : null;
  const check = chess.inCheck() ? chess.board().flat().find(p => p?.type === "k" && p.color === chess.turn())?.square ?? null : null;
  const due = nextDue(lines, progress, now);
  const dueCount = lines.filter(l => progress[l.id] && isDue(progress[l.id], now)).length;

  return (
    <section className="pt-5 lg:pt-8">
      <TrainNav />
      <TrainHeading eyebrow="Train · repertoire" title="Opening trainer">
        Learn a main line with arrows, then play it from memory. Clean runs push a line into a later review box, so you revisit what you&rsquo;re about to forget.
      </TrainHeading>
      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,24rem)]">
        <div className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="riya-eyebrow">{line.side === "w" ? "You play White" : "You play Black"} · {mode === "learn" ? "Learn" : "Practice"}</p>
              <h2 className="type-wide text-xl">{line.name}</h2>
            </div>
            <div className="flex gap-2">
              <button type="button" className="riya-button" aria-pressed={mode === "learn"} onClick={() => begin(line, "learn")}>Learn</button>
              <button type="button" className="riya-button" aria-pressed={mode === "practice"} onClick={() => begin(line, "practice")}>Practice</button>
            </div>
          </div>
          <div className="mx-auto max-w-[40rem]">
            <Board id="opening-board" fen={fen} orientation={line.side === "w" ? "white" : "black"} interactive={yourTurn} movableColor={line.side}
              getTargets={getTargets} needsPromotion={needsPromotion} onMove={onMove} lastMove={last ? { from: last.from, to: last.to } : null}
              checkSquare={check} marks={marks} arrows={showArrow ? [{ from: expected.from, to: expected.to }] : undefined} />
          </div>
        </div>
        <div className="space-y-4">
          <div className="riya-card">
            <p role="status" aria-live="polite" className={`min-h-12 rounded-lg px-3 py-2 text-sm font-semibold ${feedback.tone === "ok" ? "bg-ok/10 text-ok" : feedback.tone === "bad" ? "bg-danger/10 text-danger" : "bg-surface-2 text-muted"}`}>
              {feedback.text}
            </p>
            <ol className="mt-3 flex flex-wrap gap-x-2 gap-y-1 text-sm" aria-label="Moves of the line">
              {moves.map((m, i) => (
                <li key={i} className={i < drill.ply ? "text-ink" : "text-muted"}>
                  {i % 2 === 0 && <span className="mr-0.5 text-muted">{i / 2 + 1}.</span>}
                  {i < drill.ply || mode === "learn" ? m.san : "···"}
                </li>
              ))}
            </ol>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button type="button" className="riya-button" onClick={hint} disabled={!yourTurn || mode === "learn" || hintLevel >= 2}>{hintLevel === 0 ? "Hint" : "Show move"}</button>
              <button type="button" className="riya-button" onClick={() => begin(line, mode)}>Restart line</button>
            </div>
            {drill.complete && mode === "learn" && <button type="button" className="riya-primary mt-2 w-full" onClick={() => begin(line, "practice")}>Practice from memory</button>}
            {drill.complete && mode === "practice" && due && <button type="button" className="riya-primary mt-2 w-full" onClick={() => begin(due, progress[due.id] ? "practice" : "learn")}>Next: {due.name}</button>}
            <p className="mt-4 text-sm text-muted">{line.idea}</p>
          </div>
          <div className="riya-card">
            <div className="flex items-center justify-between gap-2">
              <h2 className="type-wide text-lg">Lines</h2>
              <button type="button" className="riya-button !min-h-9 text-xs" disabled={!due} onClick={() => due && begin(due, progress[due.id] ? "practice" : "learn")}>
                {dueCount ? `Review due (${dueCount})` : "Next new line"}
              </button>
            </div>
            {([["w", "As White", OPENING_LINES], ["b", "As Black", OPENING_LINES], ["all", "From your library", lines.filter(l => l.id.startsWith("lib-"))]] as const).map(([side, title, list]) => (side === "all" && !list.length ? null :
              <div key={side} className="mt-3" data-testid={side === "all" ? "library-lines" : undefined}>
                <p className="riya-eyebrow">{title}</p>
                <ul className="mt-1 divide-y divide-line">
                  {list.filter(l => side === "all" || l.side === side).map(l => {
                    const p = progress[l.id];
                    return (
                      <li key={l.id} className="flex items-center">
                        <button type="button" onClick={() => begin(l, p ? "practice" : "learn")} aria-current={l.id === line.id ? "true" : undefined}
                          className={`flex w-full items-center justify-between gap-3 rounded-md px-2 py-2 text-left text-sm hover:bg-surface-2 ${l.id === line.id ? "bg-surface-2 font-semibold" : ""}`}>
                          <span className="min-w-0">{l.name}{p && isDue(p, now) && <span className="ml-2 rounded bg-brass/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-brass">due</span>}</span>
                          <Pips box={p?.box ?? 0} />
                        </button>
                        {l.id.startsWith("lib-") && <button type="button" className="ml-2 text-xs font-semibold text-muted underline hover:text-danger" aria-label={`Remove ${l.name} from your lines`} onClick={() => { removeFromRepertoire(l.id); if (line.id === l.id) begin(OPENING_LINES[0], "learn"); }}>Remove</button>}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
            <p className="mt-3 text-xs text-muted">Progress is saved {HERE}. Three clean reviews in a row mark a line as mastered. Add any of {OPENING_TOTAL.toLocaleString("en-GB")} named openings from the <Link href="/learn/openings/" prefetch={false} className="font-semibold text-brass underline">Opening library</Link>.</p>
          </div>
        </div>
      </div>
    </section>
  );
}

