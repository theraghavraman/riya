"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { HERE } from "@/lib/appShell";
import { answer, bestScore, COORD_ROUND_MS, loadCoordRecords, newRound, remainingMs, saveCoordRecord, tickRound, type CoordMode, type CoordRecord, type CoordRound, type CoordSide } from "@/lib/coordinates";
import { playSound } from "@/lib/sounds";
import { FlatBoard, type FlatMark } from "./FlatBoard";
import { TrainHeading, TrainNav } from "./TrainNav";

const MODES: { id: CoordMode; title: string; desc: string }[] = [
  { id: "find", title: "Find the square", desc: "A square is called out. Click it on the board." },
  { id: "name", title: "Name the square", desc: "A square is marked. Pick its name, or type it." },
];

export function CoordinateTrainer() {
  const [mode, setMode] = useState<CoordMode>("find");
  const [side, setSide] = useState<CoordSide>("w");
  const [round, setRound] = useState<CoordRound | null>(null);
  const [now, setNow] = useState(0);
  const [flash, setFlash] = useState<{ square: string; mark: FlatMark; key: number } | null>(null);
  const [records, setRecords] = useState<CoordRecord[]>([]);
  const [typed, setTyped] = useState("");
  const [newBest, setNewBest] = useState(false);
  const saved = useRef<CoordRound | null>(null);

  useEffect(() => { setRecords(loadCoordRecords()); }, []);

  // Clock: tick while a round runs; save the result once when it ends.
  useEffect(() => {
    if (!round || round.finished) return;
    const id = setInterval(() => {
      const t = Date.now();
      setNow(t);
      setRound(r => (r ? tickRound(r, t) : r));
    }, 100);
    return () => clearInterval(id);
  }, [round]);

  useEffect(() => {
    if (!round?.finished || saved.current === round) return;
    saved.current = round;
    const previousBest = bestScore(loadCoordRecords(), round.mode, round.side);
    setNewBest(round.score > 0 && round.score > previousBest);
    setRecords(saveCoordRecord({ mode: round.mode, side: round.side, score: round.score, misses: round.misses, at: new Date().toISOString() }));
    playSound("end", 0.6);
  }, [round]);

  const start = () => {
    const t = Date.now();
    saved.current = null;
    setNewBest(false);
    setTyped("");
    setFlash(null);
    setNow(t);
    setRound(newRound(mode, side, t));
    playSound("start", 0.6);
  };

  const submit = useCallback((square: string) => {
    if (!round || round.finished) return;
    const result = answer(round, square, Date.now());
    // In "find" mode the clicked square flashes; in "name" mode the marked one does.
    const shown = round.mode === "find" ? square : round.target;
    setFlash(f => ({ square: shown, mark: result.correct ? "good" : "bad", key: (f?.key ?? 0) + 1 }));
    setRound(result.round);
    setTyped("");
    playSound(result.correct ? "move" : "wrong", result.correct ? 0.35 : 0.5);
  }, [round]);

  // Keyboard: type a square ("e4"), or 1-4 for the choices in "name" mode.
  useEffect(() => {
    if (!round || round.finished) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (round.mode === "name" && /^[1-4]$/.test(k) && !typed) { e.preventDefault(); submit(round.choices[Number(k) - 1]); return; }
      if (/^[a-h]$/.test(k)) { e.preventDefault(); setTyped(k); return; }
      if (/^[1-8]$/.test(k) && typed) { e.preventDefault(); submit(typed + k); return; }
      if (k === "escape" || k === "backspace") setTyped("");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [round, typed, submit]);

  const running = !!round && !round.finished;
  const left = round ? remainingMs(round, now) : COORD_ROUND_MS;
  const orientation = (round?.side ?? side) === "w" ? "white" : "black";
  const marks: Record<string, FlatMark> = {};
  if (running && round.mode === "name") marks[round.target] = "target";
  if (flash && round) marks[flash.square] = flash.mark;
  const best = bestScore(records, mode, side);
  const accuracy = round && round.score + round.misses ? Math.round((round.score / (round.score + round.misses)) * 100) : 0;

  return (
    <section className="pt-5 lg:pt-8">
      <TrainNav />
      <TrainHeading eyebrow="Train · board vision" title="Coordinates">
        How fast can you see the board? Thirty seconds, as many squares as you can. Knowing coordinates by heart makes reading games, puzzles and notation effortless.
      </TrainHeading>
      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,34rem)_minmax(0,1fr)]">
        <div>
          <div className="mb-3 flex items-end justify-between gap-3">
            <div aria-live="polite">
              {running && round.mode === "find"
                ? <p className="text-sm text-muted">Click <strong className="type-clock text-2xl text-ink">{round.target}</strong></p>
                : running ? <p className="text-sm text-muted">Name the marked square {typed && <span className="type-clock ml-1 text-ink">{typed}_</span>}</p>
                : <p className="text-sm text-muted">{round ? "Round over" : "Ready when you are"}</p>}
            </div>
            <p className="type-clock text-right text-3xl" aria-label={`Score ${round?.score ?? 0}`}>{round?.score ?? 0}</p>
          </div>
          <div className="riya-timer mb-3" role="progressbar" aria-label="Time left" aria-valuemin={0} aria-valuemax={30} aria-valuenow={Math.ceil(left / 1000)}>
            <span style={{ width: `${(left / COORD_ROUND_MS) * 100}%` }} />
          </div>
          <div className="relative">
            <FlatBoard orientation={orientation} marks={marks} markKey={flash?.key} onSquare={running && round.mode === "find" ? submit : undefined}
              announceSquares={false} label="Coordinate training board" disabled={!running || round.mode !== "find"} />
            {running && round.mode === "find" && (
              <span key={round.target} aria-hidden="true" className="riya-pop pointer-events-none absolute inset-0 grid place-items-center type-display text-[clamp(4rem,16vw,9rem)] text-white/80 [text-shadow:0_4px_24px_rgba(30,10,60,.6)]">
                {round.target}
              </span>
            )}
            {!running && (
              <div className="absolute inset-0 grid place-items-center rounded-xl bg-[rgba(28,25,39,.45)] p-6 backdrop-blur-[2px]">
                <div className="riya-card riya-pop max-w-xs text-center shadow-xl">
                  {round ? (
                    <>
                      <p className="riya-eyebrow">{newBest ? "New personal best!" : "Time!"}</p>
                      <p className="type-display mt-1 text-6xl">{round.score}</p>
                      <p className="mt-1 text-sm text-muted">{round.misses} miss{round.misses === 1 ? "" : "es"} · {accuracy}% accuracy · best streak {round.bestStreak}</p>
                    </>
                  ) : (
                    <>
                      <p className="riya-eyebrow">{MODES.find(m => m.id === mode)!.title}</p>
                      <p className="mt-2 text-sm text-muted">{MODES.find(m => m.id === mode)!.desc} You can also type squares on the keyboard.</p>
                    </>
                  )}
                  <button type="button" className="riya-primary mt-4 w-full" onClick={start} autoFocus={!!round}>{round ? "Play again" : "Start"}</button>
                </div>
              </div>
            )}
          </div>
          {running && round.mode === "name" && (
            <div className="mt-3 grid grid-cols-4 gap-2" role="group" aria-label="Choose the square">
              {round.choices.map((c, i) => (
                <button key={`${round.target}-${c}`} type="button" className="riya-button type-clock text-xl" onClick={() => submit(c)}>
                  <span className="mr-1 text-xs text-muted">{i + 1}</span>{c}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="space-y-4">
          <div className="riya-card">
            <h2 className="type-wide text-lg">Round setup</h2>
            <p className="mt-3 text-sm font-semibold">Mode</p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {MODES.map(m => (
                <button key={m.id} type="button" className="riya-button !justify-start text-left" aria-pressed={mode === m.id} disabled={running} onClick={() => setMode(m.id)}>
                  <span><strong className="block">{m.title}</strong><span className="block text-xs font-normal text-muted">{m.desc}</span></span>
                </button>
              ))}
            </div>
            <p className="mt-4 text-sm font-semibold">See the board as</p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button type="button" className="riya-button" aria-pressed={side === "w"} disabled={running} onClick={() => setSide("w")}>White</button>
              <button type="button" className="riya-button" aria-pressed={side === "b"} disabled={running} onClick={() => setSide("b")}>Black</button>
            </div>
            <p className="mt-4 text-sm text-muted">Personal best for this setup: <strong className="type-clock text-ink">{best}</strong></p>
          </div>
          <div className="riya-card">
            <h2 className="type-wide text-lg">Recent rounds</h2>
            {records.length === 0 ? <p className="mt-2 text-sm text-muted">Your rounds are saved {HERE}.</p> : (
              <ol className="mt-3 divide-y divide-line text-sm">
                {records.slice(0, 8).map(r => (
                  <li key={r.at} className="flex items-center justify-between gap-3 py-2">
                    <span>{r.mode === "find" ? "Find" : "Name"} · as {r.side === "w" ? "White" : "Black"}</span>
                    <span className="text-muted">{new Date(r.at).toLocaleDateString()}</span>
                    <span className="type-clock text-base">{r.score}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>
          <div className="riya-card text-sm text-muted">
            <h2 className="type-wide text-lg text-ink">Tip</h2>
            <p className="mt-2">Learn the board in pieces: the long diagonals (a1–h8, h1–a8), the centre squares d4, d5, e4, e5, and the squares where kings castle. Then practise from Black&rsquo;s side — it&rsquo;s where most people slow down.</p>
          </div>
        </div>
      </div>
    </section>
  );
}
