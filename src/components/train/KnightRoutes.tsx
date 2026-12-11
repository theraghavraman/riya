"use client";
import { useEffect, useState } from "react";
import { HERE } from "@/lib/appShell";
import { bestKnightRecord, KNIGHT_ROUND, knightMoves, knightPuzzle, loadKnightRecords, saveKnightRecord, type KnightPuzzle, type KnightRecord } from "@/lib/knightRoutes";
import { playSound } from "@/lib/sounds";
import { FlatBoard, type FlatMark } from "./FlatBoard";
import { TrainHeading, TrainNav } from "./TrainNav";

interface Run { index: number; puzzle: KnightPuzzle; at: string; hops: number; totalHops: number; extra: number; perfect: number; startedAt: number; endedAt: number | null }

const seconds = (ms: number) => (ms / 1000).toFixed(1);

export function KnightRoutes() {
  const [run, setRun] = useState<Run | null>(null);
  const [now, setNow] = useState(0);
  const [records, setRecords] = useState<KnightRecord[]>([]);
  const [flash, setFlash] = useState<{ square: string; mark: FlatMark; key: number } | null>(null);
  const [showHops, setShowHops] = useState(false);

  useEffect(() => { setRecords(loadKnightRecords()); }, []);
  useEffect(() => {
    if (!run || run.endedAt) return;
    const id = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(id);
  }, [run]);

  const start = () => {
    const t = Date.now();
    const puzzle = knightPuzzle(0);
    setRun({ index: 0, puzzle, at: puzzle.start, hops: 0, totalHops: 0, extra: 0, perfect: 0, startedAt: t, endedAt: null });
    setNow(t); setFlash(null);
    playSound("start", 0.6);
  };

  const hop = (sq: string) => {
    if (!run || run.endedAt) return;
    if (!knightMoves(run.at).includes(sq)) {
      setFlash(f => ({ square: sq, mark: "bad", key: (f?.key ?? 0) + 1 }));
      playSound("wrong", 0.4);
      return;
    }
    const hops = run.hops + 1;
    if (sq !== run.puzzle.target) { setRun({ ...run, at: sq, hops }); playSound("move", 0.35); return; }
    const extra = run.extra + hops - run.puzzle.optimal;
    const perfect = run.perfect + Number(hops === run.puzzle.optimal);
    const totalHops = run.totalHops + hops;
    setFlash(f => ({ square: sq, mark: "good", key: (f?.key ?? 0) + 1 }));
    if (run.index + 1 >= KNIGHT_ROUND) {
      const end = Date.now();
      const rec = { perfect, hops: totalHops, extra, ms: end - run.startedAt, at: new Date(end).toISOString() };
      setRun({ ...run, at: sq, hops, totalHops, extra, perfect, endedAt: end });
      setRecords(saveKnightRecord(rec));
      playSound("end", 0.6);
      return;
    }
    const puzzle = knightPuzzle(run.index + 1);
    setRun({ ...run, index: run.index + 1, puzzle, at: puzzle.start, hops: 0, totalHops, extra, perfect });
    playSound(hops === run.puzzle.optimal ? "correct" : "move", 0.5);
  };

  const live = !!run && !run.endedAt;
  const elapsed = run ? (run.endedAt ?? now) - run.startedAt : 0;
  const marks: Record<string, FlatMark> = {};
  if (live && showHops) for (const s of knightMoves(run.at)) marks[s] = "selected";
  if (flash) marks[flash.square] = flash.mark;
  // The target ring always wins, even when a new route starts on the square just reached.
  if (run) marks[run.puzzle.target] = "target";
  const best = bestKnightRecord(records);

  return (
    <section className="pt-5 lg:pt-8">
      <TrainNav />
      <TrainHeading eyebrow="Train · board vision" title="Knight routes">
        Ten routes. Hop the knight to the ringed square in as few moves as you can. Seeing knight paths quickly is the secret behind forks and outposts.
      </TrainHeading>
      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,34rem)_minmax(0,1fr)]">
        <div>
          <div className="mb-3 flex items-end justify-between gap-3" aria-live="polite">
            <p className="text-sm text-muted">{live ? <>Route <strong className="text-ink">{run.index + 1}</strong> of {KNIGHT_ROUND} · reach <strong className="type-clock text-lg text-ink">{run.puzzle.target}</strong> in <strong className="text-ink">{run.puzzle.optimal}</strong> · hops {run.hops}</> : run ? "Round complete" : "Ready when you are"}</p>
            <p className="type-clock text-2xl" aria-label="Time">{seconds(elapsed)}s</p>
          </div>
          <div className="relative">
            <FlatBoard orientation="white" placement={run ? { [run.at]: "wN" } : { e4: "wN" }} marks={marks} markKey={flash?.key} onSquare={live ? hop : undefined} showCoordinates label="Knight routes board" disabled={!live} />
            {!live && (
              <div className="absolute inset-0 grid place-items-center rounded-xl bg-[rgba(28,25,39,.45)] p-6 backdrop-blur-[2px]">
                <div className="riya-card riya-pop max-w-xs text-center shadow-xl">
                  {run ? (
                    <>
                      <p className="riya-eyebrow">{run.perfect === KNIGHT_ROUND ? "Flawless!" : "Round complete"}</p>
                      <p className="type-display mt-1 text-5xl">{run.perfect}<span className="text-2xl text-muted">/{KNIGHT_ROUND}</span></p>
                      <p className="mt-1 text-sm text-muted">shortest routes · {seconds(elapsed)} s · {run.extra} extra hop{run.extra === 1 ? "" : "s"}</p>
                    </>
                  ) : <p className="text-sm text-muted">Click squares a knight&rsquo;s move away. Routes get longer as you go — the last ones need five hops.</p>}
                  <button type="button" className="riya-primary mt-4 w-full" onClick={start}>{run ? "Play again" : "Start"}</button>
                </div>
              </div>
            )}
          </div>
          <label className="mt-3 flex items-center gap-2 text-sm text-muted">
            <input type="checkbox" className="size-5 accent-[var(--brass)]" checked={showHops} onChange={e => setShowHops(e.target.checked)} /> Show the knight&rsquo;s possible hops (easier)
          </label>
        </div>
        <div className="space-y-4">
          <div className="riya-card">
            <h2 className="type-wide text-lg">Personal best</h2>
            {best ? <p className="mt-2"><span className="type-display text-3xl">{best.perfect}/{KNIGHT_ROUND}</span> <span className="text-muted">in {seconds(best.ms)} s</span></p>
              : <p className="mt-2 text-sm text-muted">Finish a round to set one. Results are saved {HERE}.</p>}
            {records.length > 0 && (
              <ol className="mt-3 divide-y divide-line text-sm">
                {records.slice(0, 6).map(r => (
                  <li key={r.at} className="flex justify-between py-2"><span>{new Date(r.at).toLocaleDateString()}</span><span className="type-clock">{r.perfect}/{KNIGHT_ROUND} · {seconds(r.ms)} s</span></li>
                ))}
              </ol>
            )}
          </div>
          <div className="riya-card text-sm text-muted">
            <h2 className="type-wide text-lg text-ink">Tip</h2>
            <p className="mt-2">A knight always lands on the opposite colour, so a target of the same colour needs an even number of hops. One square diagonally away takes two hops, two squares diagonally away takes four, and the square next to it on a file or rank takes three. Corners are slow: b2 to a1 needs four.</p>
          </div>
        </div>
      </div>
    </section>
  );
}
