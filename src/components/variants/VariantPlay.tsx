"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { publicAsset } from "@/lib/sitePaths";
import { usePreferences } from "@/hooks/usePreferences";
import { usePieceSet } from "@/components/board/pieceSets";
import { textureCss } from "@/lib/boardThemes";
import { BoardAppearance, useBoardTheme } from "@/components/board/BoardAppearance";
import { SpatialBoard, cellsFromPieces, type Cell3D } from "@/components/board/SpatialBoard";
import { MoveList } from "@/components/game/MoveList";
import { MoveNav } from "@/components/game/MoveNav";
import type { Variant } from "@/lib/variants";

type Side = "w" | "b";
type Move = { uci: string; from: string; to: string; promotion: string | null; capture: boolean };
type State = {
  cells: Record<string, string>;
  pocket: string;
  turn: Side;
  stage: string;
  legal: Move[];
  result: string;
  history: string[];
  last: { from: string | null; to: string } | null;
  visible: string[] | null;
  check: string[];
  fen: string | null;
  initialFen: string | null;
  checks: string | null;
  canUndo: boolean;
};
/** What the board looked like after a given number of moves, for reviewing earlier positions. */
type Snapshot = Pick<State, "cells" | "pocket" | "last" | "check" | "visible">;

const files = "abcdefgh",
  squares = Array.from({ length: 64 }, (_, i) => files[i % 8] + (8 - Math.floor(i / 8)));
const names: Record<string, string> = { p: "pawn", r: "rook", n: "knight", b: "bishop", q: "queen", k: "king", "*": "duck" };
const color = (p: string) => (p === p.toUpperCase() ? "w" : "b");
/** Short pause before asking the bot, so the player's own move is drawn first. */
const BOT_REPLY_DELAY_MS = 60;

function Piece({ piece }: { piece: string }) {
  const pieces = usePieceSet();
  return piece === "*" ? (
    <svg viewBox="0 0 64 64" width="88%" aria-hidden="true">
      <ellipse cx="30" cy="43" rx="22" ry="12" fill="#f7c964" stroke="#735034" strokeWidth="2" />
      <circle cx="43" cy="27" r="12" fill="#ffe29a" stroke="#735034" strokeWidth="2" />
      <path d="M52 28l11 4-11 4" fill="#e88e42" stroke="#735034" />
      <circle cx="47" cy="24" r="2" fill="#292338" />
      <path d="M15 42q10 12 22 0" fill="none" stroke="#cc9148" strokeWidth="2" />
    </svg>
  ) : (
    pieces[`${color(piece)}${piece.toUpperCase()}`]?.() ?? null
  );
}

export function VariantPlay({ variant }: { variant: Variant }) {
  const [mode, setMode] = useState<"bot" | "local">("bot"),
    [side, setSide] = useState<Side>("w"),
    [level, setLevel] = useState(2),
    [state, setState] = useState<State | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [selected, setSelected] = useState<string | null>(null),
    [promos, setPromos] = useState<Move[]>([]),
    [flipped, setFlipped] = useState(false),
    [started, setStarted] = useState(false),
    [snapshots, setSnapshots] = useState<Snapshot[]>([]),
    [viewPly, setViewPly] = useState<number | null>(null);
  const prefs = usePreferences();
  const worker = useRef<Worker | null>(null),
    seq = useRef(0),
    timeout = useRef<ReturnType<typeof setTimeout> | null>(null),
    pending = useRef(false);
  const theme = useBoardTheme();
  const fog = variant.id === "fog-of-war";

  const stop = useCallback(() => {
    worker.current?.terminate();
    worker.current = null;
    pending.current = false;
    if (timeout.current) clearTimeout(timeout.current);
  }, []);
  useEffect(() => () => stop(), [stop]);

  const send = useCallback(
    (action: string, extra: Record<string, unknown> = {}) => {
      if (!worker.current || pending.current) return;
      pending.current = true;
      setBusy(true);
      setError("");
      const id = ++seq.current;
      worker.current.postMessage({ id, action, ...extra });
      timeout.current = setTimeout(() => {
        stop();
        setBusy(false);
        setError("The local rules engine timed out. Start a new game to retry.");
      }, 30000);
    },
    [stop],
  );

  /** Keeps one snapshot per move played; a takeback drops the later ones. */
  function record(next: State) {
    const snap: Snapshot = { cells: next.cells, pocket: next.pocket, last: next.last, check: next.check, visible: next.visible };
    const ply = next.history.length;
    setSnapshots((prev) => {
      const out = prev.slice(0, ply);
      while (out.length < ply) out.push(out[out.length - 1] ?? snap);
      out[ply] = snap;
      return out;
    });
  }

  function start() {
    stop();
    setState(null);
    setSnapshots([]);
    setViewPly(null);
    setSelected(null);
    setPromos([]);
    setFlipped(false);
    setStarted(true);
    setError("");
    const w = new Worker(publicAsset("/variant-engine/variant-worker.js"), { type: "module" });
    worker.current = w;
    w.onmessage = ({ data }) => {
      if (data.id !== seq.current || worker.current !== w) return;
      if (timeout.current) clearTimeout(timeout.current);
      pending.current = false;
      setBusy(false);
      if (data.error) {
        setError(data.error);
        return;
      }
      setSelected(null);
      setPromos([]);
      setState(data.state);
      record(data.state);
    };
    w.onerror = () => {
      stop();
      setBusy(false);
      setError("Could not load the variant rules. Check your connection or rebuild the assets.");
    };
    send("start", { variant: variant.id, mode, player: side, level });
  }

  useEffect(() => {
    if (started && state && state.result === "*" && mode === "bot" && state.turn !== side && !busy && !error) {
      const t = setTimeout(() => send("bot"), BOT_REPLY_DELAY_MS);
      return () => clearTimeout(t);
    }
  }, [started, state, mode, side, busy, error, send]);

  // ---- reviewing earlier positions ----
  const livePly = state?.history.length ?? 0;
  const shownPly = viewPly === null ? livePly : Math.min(viewPly, livePly);
  const reviewing = Boolean(state) && shownPly < livePly;
  const shown: Snapshot | null = reviewing ? (snapshots[shownPly] ?? state) : state;
  const selectPly = useCallback(
    (ply: number) => {
      setSelected(null);
      setPromos([]);
      setViewPly(ply >= livePly ? null : Math.max(0, ply));
    },
    [livePly],
  );
  // A takeback can leave the review point at or past the end; return to the live position.
  useEffect(() => {
    if (viewPly !== null && viewPly >= livePly) setViewPly(null);
  }, [viewPly, livePly]);
  // Arrow keys browse moves (Home/End jump to the start/latest); F flips the board.
  useEffect(() => {
    if (!state) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.metaKey || e.ctrlKey || e.altKey || t?.closest("input, textarea, select, [contenteditable]")) return;
      if (e.key === "ArrowLeft") selectPly(Math.max(0, shownPly - 1));
      else if (e.key === "ArrowRight") selectPly(Math.min(livePly, shownPly + 1));
      else if (e.key === "Home") selectPly(0);
      else if (e.key === "End") selectPly(livePly);
      else if (e.key.toLowerCase() === "f") setFlipped((f) => !f);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [state, shownPly, livePly, selectPly]);

  const canMove = Boolean(state && state.result === "*" && !busy && !error && !reviewing && (mode === "local" || state.turn === side));
  const orient = (side === "b") !== flipped ? "black" : "white";
  const ordered = orient === "white" ? squares : [...squares].reverse();
  const active = reviewing ? null : state?.stage === "duck" ? "duck" : selected;
  const targets = state?.legal.filter((m) => m.from === active) ?? [];

  function choose(opts: Move[]) {
    if (opts.length === 1) {
      send("move", { move: opts[0].uci });
      return;
    }
    const q = opts.find((m) => m.promotion === "q");
    if (prefs.autoQueen && q) send("move", { move: q.uci });
    else setPromos(opts);
  }
  function click(s: string) {
    if (!canMove || !state) return;
    const opts = targets.filter((m) => m.to === s);
    if (opts.length) {
      choose(opts);
      return;
    }
    setSelected(state.legal.some((m) => m.from === s) ? (selected === s ? null : s) : null);
  }
  function drag(from: string, to: string) {
    if (!canMove) return;
    const opts = state?.legal.filter((m) => m.from === from && m.to === to) ?? [];
    if (opts.length) choose(opts);
  }

  const isHidden = (s: string) => shown?.visible != null && !shown.visible.includes(s);
  const spatialExtras: Record<string, Partial<Cell3D>> = {};
  for (const s of squares) {
    const t = targets.find((m) => m.to === s);
    spatialExtras[s] = {
      hidden: isHidden(s),
      selected: !reviewing && selected === s,
      target: !!t,
      capture: t?.capture,
      last: shown?.last?.from === s || shown?.last?.to === s,
      check: shown?.check.includes(s),
    };
  }

  const status = error
    ? "Game needs attention"
    : !state
      ? busy
        ? "Working…"
        : "Choose how to play"
      : reviewing
        ? shownPly === 0
          ? "Viewing the starting position"
          : `Viewing move ${Math.ceil(shownPly / 2)}${shownPly % 2 ? "" : "…"}`
        : busy
          ? "Working…"
          : state.result !== "*"
            ? state.result === "1/2-1/2"
              ? "Draw"
              : `${state.result === "1-0" ? "White" : "Black"} wins`
            : state.stage === "duck"
              ? "Place the duck on an empty square"
              : mode === "bot" && state.turn !== side
                ? "Bot is thinking…"
                : `${state.turn === "w" ? "White" : "Black"} to move`;

  const locked = busy || Boolean(started && state?.result === "*");

  return (
    <section className="pt-6 sm:pt-9">
      <Link href="/variants" className="text-sm text-muted hover:text-brass">
        ← All variants
      </Link>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="riya-eyebrow">{variant.tag}</p>
          <h1 className="type-display mt-1 text-3xl sm:text-4xl">{variant.name}</h1>
          <p className="mt-2 text-muted">{variant.description}</p>
        </div>
        <span className="rounded-full border border-line bg-surface px-3 py-1 text-xs text-muted">Unrated local play</span>
      </div>
      <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(280px,340px)]">
        <div className="mx-auto w-full max-w-[650px]">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <div className="flex flex-wrap items-baseline gap-x-3">
              <strong aria-live="polite">{status}</strong>
              {reviewing && (
                <button type="button" onClick={() => setViewPly(null)} className="text-sm font-semibold text-brass underline underline-offset-2">
                  Back to the game
                </button>
              )}
            </div>
            {state?.checks && <span className="text-xs text-muted">Checks remaining: {state.checks}</span>}
          </div>
          {prefs.boardView === "3d" ? (
            <div data-testid="variant-board" data-orientation={orient} data-turn={state?.turn ?? "w"} data-reviewing={reviewing || undefined}>
              <SpatialBoard
                cells={cellsFromPieces(shown?.cells ?? {}, orient, spatialExtras)}
                size={8}
                theme={theme}
                tilt={prefs.boardTilt}
                interactive={canMove}
                onSquare={click}
                onDrag={drag}
              />
            </div>
          ) : (
            <div className="relative">
            <div className="riya-board-grid" data-testid="variant-board" data-orientation={orient} data-turn={state?.turn ?? "w"} data-reviewing={reviewing || undefined}>
              {ordered.map((s) => {
                const p = shown?.cells[s],
                  hidden = isHidden(s),
                  target = targets.find((m) => m.to === s),
                  highlight = shown?.last && (shown.last.from === s || shown.last.to === s),
                  light = (files.indexOf(s[0]) + Number(s[1])) % 2 === 0;
                return (
                  <button
                    key={s}
                    type="button"
                    data-square={s}
                    aria-label={`${s}${hidden ? " hidden" : p ? ` ${p === "*" ? "neutral" : color(p) === "w" ? "white" : "black"} ${names[p.toLowerCase()]}` : " empty"}`}
                    aria-disabled={!canMove}
                    onClick={() => click(s)}
                    draggable={Boolean(canMove && p && state?.legal.some((m) => m.from === s))}
                    onDragStart={(e) => {
                      setSelected(s);
                      e.dataTransfer.setData("text/plain", s);
                    }}
                    onDragOver={(e) => {
                      if (canMove) e.preventDefault();
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      drag(e.dataTransfer.getData("text/plain"), s);
                    }}
                    className="riya-square"
                    style={{
                      backgroundColor: hidden ? "#51465f" : !reviewing && selected === s ? "#f4ce8d" : light ? theme.light : theme.dark,
                      backgroundImage: hidden ? undefined : textureCss(theme.texture, !light),
                      boxShadow: shown?.check.includes(s) ? "inset 0 0 22px #d94054" : highlight ? "inset 0 0 0 999px #ffd08b70" : undefined,
                    }}
                  >
                    {!hidden && p && <Piece piece={p} />}{" "}
                    {target && !hidden && (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 rounded-full"
                        style={
                          target.capture
                            ? { border: `clamp(3px,.7vw,7px) solid ${theme.hint}` }
                            : { background: `radial-gradient(circle,${theme.hint} 0 17%,transparent 18%)` }
                        }
                      />
                    )}
                  </button>
                );
              })}
            </div>
            {/* Coordinates sit in their own layer so each square's name stays just its square. */}
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 text-[10px] font-bold">
              {Array.from({ length: 8 }, (_, i) => {
                const rank = orient === "white" ? 8 - i : i + 1, file = orient === "white" ? files[i] : files[7 - i];
                const rankSq = `${orient === "white" ? "a" : "h"}${rank}`, fileSq = `${file}${orient === "white" ? 1 : 8}`;
                const tone = (sq: string) => (isHidden(sq) ? "#d9cfe4" : (files.indexOf(sq[0]) + Number(sq[1])) % 2 === 0 ? theme.dark : theme.light);
                return [
                  <span key={`r${i}`} className="absolute left-1" style={{ top: `calc(${i * 12.5}% + 2px)`, color: tone(rankSq) }}>{rank}</span>,
                  <span key={`f${i}`} className="absolute bottom-0.5" style={{ right: `calc(${(7 - i) * 12.5}% + 4px)`, color: tone(fileSq) }}>{file}</span>,
                ];
              })}
            </div>
            </div>
          )}
          {state && <MoveNav sans={state.history} shownPly={shownPly} onSelect={selectPly} standalone className="mt-2 lg:hidden" />}
          <BoardAppearance />
          {promos.length > 0 && (
            <div role="dialog" aria-label="Choose promotion" className="riya-card mt-3">
              <strong>Promote to</strong>
              <div className="mt-2 flex flex-wrap gap-2">
                {promos.map((m) => (
                  <button type="button" key={m.uci} className="size-14 rounded-lg bg-surface-2 p-1" aria-label={names[m.promotion ?? "q"]} onClick={() => send("move", { move: m.uci })}>
                    <Piece piece={state?.turn === "w" ? (m.promotion ?? "q").toUpperCase() : (m.promotion ?? "q")} />
                  </button>
                ))}
                <button type="button" className="px-3" onClick={() => setPromos([])}>
                  Cancel
                </button>
              </div>
            </div>
          )}
          {variant.id === "crazyhouse" && state && shown && (
            <div className="riya-card mt-3">
              <strong>Piece bank</strong>
              <div className="mt-2 flex flex-wrap gap-2">
                {(["w", "b"] as const).map((c) => (
                  <div key={c} className="flex flex-wrap gap-1">
                    <span className="self-center text-xs text-muted">{c === "w" ? "White" : "Black"}</span>
                    {[...new Set([...shown.pocket].filter((p) => color(p) === c))].map((p) => (
                      <button
                        key={p}
                        type="button"
                        aria-label={`Drop ${names[p.toLowerCase()]}`}
                        aria-pressed={selected === p.toUpperCase() + "@" && c === state.turn}
                        disabled={!canMove || c !== state.turn || !state.legal.some((m) => m.from === p.toUpperCase() + "@")}
                        onClick={() => setSelected(p.toUpperCase() + "@")}
                        className="flex h-11 items-center rounded-lg border border-line bg-surface-2 px-1 disabled:opacity-50"
                      >
                        <span className="size-8">
                          <Piece piece={p} />
                        </span>
                        <span className="pr-1 text-xs">×{[...shown.pocket].filter((q) => q === p).length}</span>
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
        <aside className="flex flex-col gap-4">
          <div className="riya-card">
            <h2 className="type-wide text-lg">Game setup</h2>
            <label className="mt-3 block text-sm">
              Opponent
              <select value={mode} disabled={locked} onChange={(e) => setMode(e.target.value as "bot" | "local")} className="mt-1 w-full rounded-lg border border-line bg-surface-2 p-2">
                <option value="bot">Local search bot</option>
                {!fog && <option value="local">Two players · same device</option>}
              </select>
            </label>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <label className="text-sm">
                Play as
                <select value={side} disabled={locked} onChange={(e) => setSide(e.target.value as Side)} className="mt-1 w-full rounded-lg border border-line bg-surface-2 p-2">
                  <option value="w">White</option>
                  <option value="b">Black</option>
                </select>
              </label>
              <label className="text-sm">
                Bot difficulty
                <select value={level} disabled={locked || mode === "local"} onChange={(e) => setLevel(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-line bg-surface-2 p-2">
                  <option value="1">Scout</option>
                  <option value="2">Sage</option>
                  <option value="3">Oracle</option>
                </select>
              </label>
            </div>
            <button type="button" onClick={start} disabled={busy} className="mt-4 min-h-12 w-full rounded-xl bg-brass font-bold text-on-brass disabled:opacity-50">
              {started ? "New game" : "Start game"}
            </button>
            {started && (
              <button
                type="button"
                onClick={() => {
                  stop();
                  setState(null);
                  setSnapshots([]);
                  setViewPly(null);
                  setStarted(false);
                  setBusy(false);
                  setError("");
                  setSelected(null);
                  setPromos([]);
                }}
                className="mt-2 w-full rounded-lg border border-line p-2 text-sm"
              >
                Change setup
              </button>
            )}
            {error && (
              <p role="alert" className="mt-3 text-sm text-danger">
                {error}
              </p>
            )}
            <p className="mt-3 text-xs text-muted">
              Variant bots use a lightweight local search, not calibrated Elo or the full Fairy-Stockfish search engine. Duck and Fog use experimental local rules.
            </p>
          </div>
          <div className="riya-card">
            <h2 className="type-wide">
              Moves <span className="text-muted">{state?.history.length ?? 0}</span>
            </h2>
            <div className="mt-2">
              <MoveList sans={state?.history ?? []} shownPly={shownPly} onSelect={selectPly} listClassName="max-h-44 min-h-24" navClassName={state ? "hidden lg:block" : "hidden"} />
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2">
              {[
                { label: "Flip board", action: () => setFlipped((f) => !f), disabled: false },
                { label: "Takeback", action: () => send("undo"), disabled: !state?.canUndo || busy || state.result !== "*" },
                {
                  label: "Resign",
                  action: () => {
                    if (!prefs.confirmResign || confirm("Resign this game?")) send("resign");
                  },
                  disabled: !state || busy || state.result !== "*",
                },
                {
                  label: "Draw",
                  action: () => {
                    if (confirm("Both players agree to a draw?")) send("draw");
                  },
                  disabled: mode !== "local" || !state || busy || state.result !== "*",
                },
              ].map((b) => (
                <button key={b.label} type="button" disabled={b.disabled} onClick={b.action} className="min-h-10 rounded-lg border border-line bg-surface-2 text-sm font-medium disabled:opacity-40">
                  {b.label}
                </button>
              ))}
            </div>
          </div>
          <div className="riya-card">
            <h2 className="type-wide">How to play</h2>
            <ul className="mt-3 list-disc space-y-2 pl-4 text-sm text-muted">
              {variant.rules.map((rule) => (
                <li key={rule}>{rule}</li>
              ))}
            </ul>
          </div>
        </aside>
      </div>
    </section>
  );
}
