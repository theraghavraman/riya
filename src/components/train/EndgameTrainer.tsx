"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Chess } from "chess.js";
import { Board } from "@/components/board/Board";
import type { MoveTarget } from "@/game/BotGameController";
import { useStockfish } from "@/engine/useStockfish";
import { HERE } from "@/lib/appShell";
import { customDrill, drillStatus, ENDGAME_DRILLS, getDrill, loadEndgameProgress, saveEndgameSolve, starsFor, verifyResult, type DrillStatus, type EndgameDrill, type EndgameProgress } from "@/lib/endgames";
import { notify } from "@/lib/notifications";
import { logActivity } from "@/lib/activity";
import { checkPosition } from "@/lib/positionEditor";
import { playSound } from "@/lib/sounds";
import { TrainHeading, TrainNav } from "./TrainNav";

const ENGINE_OPTIONS = { "Skill Level": 20, UCI_LimitStrength: false, MultiPV: 1 };
const uciOf = (m: { from: string; to: string; promotion?: string }) => m.from + m.to + (m.promotion ?? "");
const moveOf = (u: string) => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });

function Stars({ n, size = "text-base" }: { n: number; size?: string }) {
  return <span className={`${size} tracking-tight`} aria-label={`${n} of 3 stars`}>{[1, 2, 3].map(i => <span key={i} className={i <= n ? "text-brass" : "text-line"}>★</span>)}</span>;
}

function replay(fen: string, moves: string[]): Chess {
  const c = new Chess(fen);
  for (const u of moves) c.move(moveOf(u));
  return c;
}

export function EndgameTrainer() {
  const engine = useStockfish();
  const [drill, setDrill] = useState<EndgameDrill>(ENDGAME_DRILLS[0]);
  const [moves, setMoves] = useState<string[]>([]);
  const [status, setStatus] = useState<DrillStatus>({ state: "playing" });
  const [thinking, setThinking] = useState(false);
  const [engineError, setEngineError] = useState("");
  const [help, setHelp] = useState(0);
  const [hintMove, setHintMove] = useState<string | null>(null);
  const [showTip, setShowTip] = useState(false);
  const [progress, setProgress] = useState<EndgameProgress>({});
  const [linkError, setLinkError] = useState("");
  const [result, setResult] = useState<{ stars: number; best: boolean } | null>(null);
  const epoch = useRef(0);

  const player = useMemo(() => new Chess(drill.fen).turn(), [drill]);
  const chess = useMemo(() => replay(drill.fen, moves), [drill, moves]);
  const fen = chess.fen();
  const playerMoves = useMemo(() => moves.filter((_, i) => i % 2 === 0).length, [moves]);

  const load = useCallback((d: EndgameDrill) => {
    epoch.current++;
    engine.cancelAll();
    setDrill(d); setMoves([]); setStatus({ state: "playing" }); setThinking(false); setHelp(0); setHintMove(null); setShowTip(false); setResult(null);
  }, [engine]);

  // ?drill=lucena opens a drill; ?fen=… plays any legal position (from the board editor).
  useEffect(() => {
    setProgress(loadEndgameProgress());
    const q = new URLSearchParams(window.location.search);
    const fenParam = q.get("fen"), id = q.get("drill");
    if (fenParam) {
      const check = checkPosition(fenParam);
      if (check.ok && !check.notes.length) load(customDrill(new Chess(fenParam).fen()));
      else setLinkError(`That position can't be played: ${[...check.errors, ...check.notes][0] ?? "unknown error"}`);
    } else if (getDrill(id)) load(getDrill(id)!);
  }, [load]);

  const finish = useCallback((s: DrillStatus, finalMoves: number) => {
    setStatus(s);
    setThinking(false);
    if (s.state === "won") {
      const stars = starsFor(drill, finalMoves, help);
      const prev = progress[drill.id];
      if (drill.id !== "custom") {
        setProgress(saveEndgameSolve(drill.id, stars, finalMoves));
        if (!prev) notify("Endgame solved", `${drill.title} — ${stars} star${stars === 1 ? "" : "s"}.`);
      }
      setResult({ stars, best: drill.id !== "custom" && (!prev || stars > prev.stars) });
      playSound("correct");
    } else if (s.state === "lost") {
      setResult(null);
      logActivity();
      playSound("end");
    }
  }, [drill, help, progress]);

  // Engine side: reply to the player's move, or check a promotion/holding claim.
  const respond = useCallback(async (line: string[], verify: boolean) => {
    const my = ++epoch.current;
    setThinking(true);
    setEngineError("");
    try {
      const r = await engine.search({ fen: drill.fen, moves: line, options: ENGINE_OPTIONS, go: verify ? { movetime: 900 } : { movetime: 450 } });
      if (my !== epoch.current || r.cancelled) return;
      const pm = line.filter((_, i) => i % 2 === 0).length;
      if (verify) {
        const top = r.lines[0];
        finish(verifyResult(drill, top?.cp ?? null, top?.mate ?? null), pm);
        return;
      }
      const c = replay(drill.fen, line);
      if (!r.bestmove || !c.moves({ verbose: true }).some(m => uciOf(m) === r.bestmove)) throw new Error("The engine did not return a legal move.");
      const m = c.move(moveOf(r.bestmove));
      const next = [...line, r.bestmove];
      playSound(c.isCheck() ? "check" : m.captured ? "capture" : m.promotion ? "promote" : "move", 0.8);
      setMoves(next);
      setThinking(false);
      const s = drillStatus(drill, c, player, pm);
      if (s.state === "won" || s.state === "lost") finish(s, pm);
      else if (s.state === "verify") void respond(next, true);
    } catch (e) {
      if (my !== epoch.current) return;
      setThinking(false);
      setEngineError(e instanceof Error ? e.message : "The engine stopped.");
    }
  }, [engine, drill, player, finish]);

  const playing = status.state === "playing";
  const yourTurn = playing && !thinking && chess.turn() === player && !chess.isGameOver();

  const getTargets = useCallback((square: string): MoveTarget[] =>
    chess.moves({ square: square as never, verbose: true }).map(m => ({ square: m.to, capture: !!m.captured })), [chess]);
  const needsPromotion = useCallback((from: string, to: string) =>
    chess.moves({ square: from as never, verbose: true }).some(m => m.to === to && !!m.promotion), [chess]);

  const onMove = useCallback((from: string, to: string, promotion?: string) => {
    if (!yourTurn) return false;
    const c = new Chess(fen);
    let m;
    try { m = c.move({ from, to, promotion }); } catch { return false; }
    const next = [...moves, uciOf(m)];
    setMoves(next);
    setHintMove(null);
    playSound(c.isCheck() ? "check" : m.captured ? "capture" : m.promotion ? "promote" : m.san.startsWith("O-") ? "castle" : "move");
    const pm = playerMoves + 1;
    const s = drillStatus(drill, c, player, pm, !!m.promotion);
    if (s.state === "won" || s.state === "lost") finish(s, pm);
    else void respond(next, s.state === "verify");
    return true;
  }, [yourTurn, fen, moves, playerMoves, drill, player, finish, respond]);

  const hint = async () => {
    if (!yourTurn) return;
    const my = ++epoch.current;
    setThinking(true);
    try {
      const r = await engine.search({ fen: drill.fen, moves, options: ENGINE_OPTIONS, go: { movetime: 900 } });
      if (my !== epoch.current || r.cancelled) return;
      setHintMove(r.bestmove);
      setHelp(h => h + 1);
    } catch (e) {
      if (my === epoch.current) setEngineError(e instanceof Error ? e.message : "The engine stopped.");
    } finally {
      if (my === epoch.current) setThinking(false);
    }
  };

  const takeback = () => {
    if (!moves.length || thinking || status.state === "won") return;
    epoch.current++;
    engine.cancelAll();
    // Back to the player's previous turn: undo the engine reply (if any) and the player's move.
    const back = moves.length % 2 === 0 ? 2 : 1;
    setMoves(moves.slice(0, -back));
    setStatus({ state: "playing" });
    setResult(null);
    setHintMove(null);
    setHelp(h => h + 1);
  };

  const retryEngine = () => {
    setEngineError("");
    engine.restart().then(() => {
      if (chess.turn() !== player && playing) void respond(moves, false);
    }).catch(e => setEngineError(e instanceof Error ? e.message : "The engine could not start."));
  };

  const history = useMemo(() => { const c = new Chess(drill.fen); return moves.map(u => c.move(moveOf(u))); }, [drill, moves]);
  const last = history.at(-1);
  const check = chess.inCheck() ? chess.board().flat().find(p => p?.type === "k" && p.color === chess.turn())?.square ?? null : null;
  const goalText = drill.goal === "mate" ? `Checkmate within ${drill.limit} moves · par ${drill.par}`
    : drill.goal === "promote" ? `Promote and stay winning within ${drill.limit} moves · par ${drill.par}`
    : drill.goal === "draw" ? `Hold for ${drill.limit} moves` : "Free play against the engine";
  const counter = drill.goal === "draw" ? `${playerMoves} / ${drill.limit}` : drill.goal === "play" ? String(playerMoves) : `${playerMoves} / ${drill.par}`;
  const index = ENDGAME_DRILLS.findIndex(d => d.id === drill.id);
  const nextDrill = index >= 0 ? ENDGAME_DRILLS[index + 1] : undefined;
  const groups = [...new Set(ENDGAME_DRILLS.map(d => d.group))];
  const totalStars = Object.values(progress).reduce((s, r) => s + r.stars, 0);

  return (
    <section className="pt-5 lg:pt-8">
      <TrainNav />
      <TrainHeading eyebrow="Train · technique" title="Endgame drills">
        Textbook endings against the engine at full strength. It defends perfectly, so you need real technique — not tricks.
      </TrainHeading>
      {linkError && <p role="alert" className="mt-4 rounded-lg border border-danger/40 bg-danger/10 p-3 text-sm">{linkError} <Link href="/train/editor/" className="font-semibold underline">Open the board editor</Link></p>}
      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,24rem)]">
        <div className="min-w-0">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="riya-eyebrow">{drill.id === "custom" ? "Board editor" : drill.group} · you play {player === "w" ? "White" : "Black"}</p>
              <h2 className="type-wide text-xl">{drill.title}</h2>
              <p className="text-sm text-muted">{goalText}</p>
            </div>
            <div className="text-right">
              <p className="riya-eyebrow">{drill.goal === "draw" ? "Held" : "Your moves"}</p>
              <p className="type-clock text-2xl">{counter}</p>
            </div>
          </div>
          <div className="relative mx-auto max-w-[40rem]">
            <Board id="endgame-board" fen={fen} orientation={player === "w" ? "white" : "black"} interactive={yourTurn} movableColor={player}
              getTargets={getTargets} needsPromotion={needsPromotion} onMove={onMove}
              lastMove={last ? { from: last.from, to: last.to } : null} checkSquare={check}
              arrows={hintMove && yourTurn ? [{ from: hintMove.slice(0, 2), to: hintMove.slice(2, 4) }] : undefined} />
            {(status.state === "won" || status.state === "lost") && (
              <div className="absolute inset-x-0 top-1/2 z-20 mx-auto w-[min(22rem,90%)] -translate-y-1/2">
                <div className="riya-card riya-pop text-center shadow-2xl" role="status">
                  <p className="riya-eyebrow">{status.state === "won" ? (result?.best ? "New best!" : drill.goal === "play" ? "Game over" : "Solved") : "Not this time"}</p>
                  <p className="type-wide mt-1 text-lg">{status.reason}</p>
                  {status.state === "won" && drill.goal !== "play" && result && <p className="mt-2"><Stars n={result.stars} size="text-3xl" /></p>}
                  {status.state === "won" && drill.goal !== "play" && drill.goal !== "draw" && <p className="text-sm text-muted">{playerMoves} moves (par {drill.par}){help ? ` · ${help} hint${help === 1 ? "" : "s"}/takeback${help === 1 ? "" : "s"}` : ""}</p>}
                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                    <button type="button" className="riya-button" onClick={() => load(drill)}>Try again</button>
                    {status.state === "lost" && moves.length > 0 && <button type="button" className="riya-button" onClick={takeback}>Take back</button>}
                    {status.state === "won" && nextDrill && <button type="button" className="riya-primary" onClick={() => load(nextDrill)}>Next drill</button>}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
        <div className="space-y-4">
          <div className="riya-card">
            <p role="status" aria-live="polite" className="min-h-6 text-sm font-semibold">
              {engineError ? <span className="text-danger">{engineError}</span>
                : !playing ? <span className="text-muted">Drill finished.</span>
                : thinking ? <span className="text-muted">Engine is thinking<span className="thinking-dot">.</span><span className="thinking-dot">.</span><span className="thinking-dot">.</span></span>
                : yourTurn ? <span className="text-ok">Your move.</span> : <span className="text-muted">Waiting…</span>}
            </p>
            {engineError && <button type="button" className="riya-button mt-2" onClick={retryEngine}>Restart engine</button>}
            <p className="mt-3 text-sm">{drill.summary}</p>
            <div className="mt-4 grid grid-cols-3 gap-2">
              <button type="button" className="riya-button" onClick={hint} disabled={!yourTurn}>Hint</button>
              <button type="button" className="riya-button" onClick={takeback} disabled={!moves.length || thinking || status.state === "won"}>Take back</button>
              <button type="button" className="riya-button" onClick={() => load(drill)}>Restart</button>
            </div>
            <p className="mt-2 text-xs text-muted">Hints and takebacks cost a star.</p>
            {drill.id !== "custom" && (
              <details className="mt-3 text-sm" open={showTip} onToggle={e => setShowTip((e.target as HTMLDetailsElement).open)}>
                <summary className="cursor-pointer font-semibold text-brass">Technique tip</summary>
                <p className="mt-2 text-muted">{drill.tip}</p>
              </details>
            )}
          </div>
          <div className="riya-card">
            <div className="flex items-center justify-between">
              <h2 className="type-wide text-lg">Drills</h2>
              <span className="text-sm text-muted"><span className="text-brass">★</span> {totalStars} / {ENDGAME_DRILLS.length * 3}</span>
            </div>
            {groups.map(g => (
              <div key={g} className="mt-3">
                <p className="riya-eyebrow">{g}</p>
                <ul className="mt-1">
                  {ENDGAME_DRILLS.filter(d => d.group === g).map(d => (
                    <li key={d.id}>
                      <button type="button" onClick={() => load(d)} aria-current={d.id === drill.id ? "true" : undefined}
                        className={`flex w-full items-center justify-between gap-3 rounded-md px-2 py-2 text-left text-sm hover:bg-surface-2 ${d.id === drill.id ? "bg-surface-2 font-semibold" : ""}`}>
                        <span>{d.title}</span>
                        <Stars n={progress[d.id]?.stars ?? 0} />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            <p className="mt-3 text-xs text-muted">Stars are saved {HERE}. Want to try your own position? Build it in the <Link href="/train/editor/" className="underline">board editor</Link>.</p>
          </div>
        </div>
      </div>
    </section>
  );
}
