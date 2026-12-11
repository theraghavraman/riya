"use client";
// The Opening library: every named opening (3,865 lines, ECO A00–E99) to search, browse by
// family, step through and practise, plus an explorer that names each position as you play.
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Chess } from "chess.js";
import { Board } from "@/components/board/Board";
import type { MoveTarget } from "@/game/BotGameController";
import {
  continuations, fenAfter, isBookKey, movesText, nameAlong, naturalSide, openingById, openingFamilies, openings,
  sanLineOf, searchOpenings, type Family, type OpeningEntry,
} from "@/analysis/openingCatalog";
import { addToRepertoire, learnerMoveCount } from "@/lib/openings";
import { BASE_PATH, storageKey } from "@/lib/sitePaths";
import { playSound } from "@/lib/sounds";
import { LearnNav } from "./LearnNav";

const FIRST_MOVES = [["", "All"], ["e2e4", "1.e4"], ["d2d4", "1.d4"], ["c2c4", "1.c4"], ["g1f3", "1.Nf3"], ["other", "Others"]] as const;
const VOLUMES = [["", "All ECO"], ["A", "A · Flank"], ["B", "B · Semi-open"], ["C", "C · Open games, French"], ["D", "D · Closed, QG"], ["E", "E · Indian"]] as const;
const PAGE = 60;
const uciMove = (m: string) => ({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });
const sanCache = new Map<string, string[]>();
/** Short lines in full; long ones as the first two moves and the last three, where lines that share a name differ. */
function preview(san: string[]): string {
  if (san.length <= 10) return movesText(san);
  const start = san.length - 6;
  const tail = san.slice(start).map((s, j) => { const i = start + j; return i % 2 === 0 ? `${i / 2 + 1}. ${s}` : j === 0 ? `${Math.floor(i / 2) + 1}... ${s}` : s; });
  return `${movesText(san.slice(0, 4))} … ${tail.join(" ")}`;
}
const sanOf = (e: OpeningEntry) => sanCache.get(e.id) ?? (sanCache.set(e.id, sanLineOf(e.uci)), sanCache.get(e.id)!);

type View = { kind: "browse"; id: string | null } | { kind: "explore"; moves: string[] };

function readUrl(): View {
  const q = new URLSearchParams(window.location.search);
  if (q.get("view") === "explore") {
    const moves = (q.get("m") ?? "").split(".").filter(m => /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m));
    // Keep only the legal prefix of a hand-edited link.
    const c = new Chess(), ok: string[] = [];
    for (const m of moves.slice(0, 60)) { try { c.move(uciMove(m)); ok.push(m); } catch { break; } }
    return { kind: "explore", moves: ok };
  }
  return { kind: "browse", id: openingById(q.get("o")) ? q.get("o") : null };
}
function writeUrl(v: View) {
  const q = v.kind === "explore" ? `?view=explore${v.moves.length ? `&m=${v.moves.join(".")}` : ""}` : v.id ? `?o=${v.id}` : "";
  try { window.history.replaceState(null, "", `${BASE_PATH}/learn/openings/${q}`); } catch { /* history unavailable */ }
}

export function OpeningLibrary() {
  const [view, setView] = useState<View>({ kind: "browse", id: null });
  useEffect(() => { setView(readUrl()); }, []);
  useEffect(() => { writeUrl(view); }, [view]);
  const total = openings().length, familyCount = openingFamilies().length;
  const onSelect = useCallback((id: string | null) => setView({ kind: "browse", id }), []);
  const onExplore = useCallback((moves: string[]) => setView({ kind: "explore", moves }), []);
  return (
    <section className="pt-5 lg:pt-8">
      <LearnNav />
      <header className="mt-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="riya-eyebrow">Learn · openings</p>
          <h1 className="type-display mt-2 text-[clamp(2rem,4.5vw,3rem)]">Opening library</h1>
          <p className="mt-2 max-w-3xl text-muted">Every named opening, {total.toLocaleString("en-GB")} lines in {familyCount} families from ECO A00 to E99. Search by name, ECO code or moves, step through any line, practise it in the Opening trainer, or play moves in the explorer to see what each position is called.</p>
        </div>
        <div className="flex gap-2" role="group" aria-label="Library view">
          <button type="button" className="riya-button" aria-pressed={view.kind === "browse"} onClick={() => setView({ kind: "browse", id: null })}>Browse</button>
          <button type="button" className="riya-button" aria-pressed={view.kind === "explore"} onClick={() => setView({ kind: "explore", moves: [] })}>Explorer</button>
        </div>
      </header>
      {view.kind === "browse"
        ? <Browse selected={view.id} onSelect={onSelect} onExplore={onExplore} />
        : <Explorer initial={view.moves} onMoves={onExplore} onShow={onSelect} />}
      <p className="mt-10 text-xs text-muted">Opening names and lines: the Lichess <span className="font-semibold">chess-openings</span> data set, dedicated to the public domain (CC0). Spelled the British way here (Defence, Centre).</p>
    </section>
  );
}

// ---- Browse ----------------------------------------------------------------------------------
function Browse({ selected, onSelect, onExplore }: { selected: string | null; onSelect: (id: string | null) => void; onExplore: (moves: string[]) => void }) {
  const [query, setQuery] = useState("");
  const [first, setFirst] = useState("");
  const [volume, setVolume] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const filtering = !!(query.trim() || first || volume);
  const results = useMemo(() => (filtering ? searchOpenings(query, { first, volume }) : []), [filtering, query, first, volume]);
  useEffect(() => setLimit(PAGE), [query, first, volume]);
  const entry = openingById(selected);
  const detailRef = useRef<HTMLDivElement>(null);
  const select = (id: string) => { onSelect(id); if (window.matchMedia("(max-width: 1023px)").matches) requestAnimationFrame(() => detailRef.current?.scrollIntoView({ block: "start" })); };
  const toggle = (f: Family) => setOpen(s => { const n = new Set(s); if (n.has(f.name)) n.delete(f.name); else n.add(f.name); return n; });

  return (
    <div className="mt-6 grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,28rem)] lg:gap-8">
      <div className="min-w-0">
        <div className="riya-card" role="search" aria-label="Search openings">
          <label className="block text-sm font-semibold" htmlFor="opening-search">Search</label>
          <input id="opening-search" type="search" className="riya-input" placeholder="Najdorf, B90 or e4 c5 Nf3 d6" value={query} onChange={e => setQuery(e.target.value)} autoComplete="off" />
          <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="First move">
            {FIRST_MOVES.map(([v, label]) => <button key={v} type="button" className="riya-button !min-h-9 text-xs" aria-pressed={first === v} onClick={() => setFirst(v)}>{label}</button>)}
          </div>
          <label className="mt-3 block text-sm">ECO volume
            <select className="riya-input" value={volume} onChange={e => setVolume(e.target.value)}>
              {VOLUMES.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
            </select>
          </label>
          <p className="mt-3 text-sm text-muted" aria-live="polite" data-testid="library-count">
            {filtering ? `${results.length.toLocaleString("en-GB")} opening${results.length === 1 ? "" : "s"}` : `${openingFamilies().length} families · ${openings().length.toLocaleString("en-GB")} openings`}
          </p>
        </div>

        {filtering ? (
          <ul className="mt-4 divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface" data-testid="library-results">
            {results.length === 0 && <li className="p-4 text-sm text-muted">No openings match. Try fewer words, an ECO code like C42, or moves like e4 e5 Nf3.</li>}
            {results.slice(0, limit).map(e => <EntryRow key={e.id} e={e} active={e.id === selected} onSelect={select} />)}
            {results.length > limit && <li className="p-3 text-center"><button type="button" className="riya-button" onClick={() => setLimit(l => l + PAGE)}>Show {Math.min(PAGE, results.length - limit)} more</button></li>}
          </ul>
        ) : (
          <ul className="mt-4 space-y-2" data-testid="library-families">
            {openingFamilies().map(f => {
              const isOpen = open.has(f.name);
              return (
                <li key={f.name} className="overflow-hidden rounded-xl border border-line bg-surface">
                  <button type="button" onClick={() => toggle(f)} aria-expanded={isOpen} data-family={f.slug}
                    className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-surface-2">
                    <span className="w-16 shrink-0 text-xs font-semibold tabular-nums text-muted">{f.ecoFrom === f.ecoTo ? f.ecoFrom : `${f.ecoFrom}–${f.ecoTo}`}</span>
                    <span className="min-w-0 flex-1 font-semibold">{f.name}</span>
                    <span className="shrink-0 text-xs text-muted">{f.entries.length} {f.entries.length === 1 ? "line" : "lines"}</span>
                    <span aria-hidden="true" className={`shrink-0 text-muted transition-transform ${isOpen ? "rotate-90" : ""}`}>›</span>
                  </button>
                  {isOpen && <ul className="divide-y divide-line border-t border-line">{f.entries.map(e => <EntryRow key={e.id} e={e} active={e.id === selected} onSelect={select} />)}</ul>}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div ref={detailRef} className="order-first scroll-mt-4 lg:order-none lg:sticky lg:top-6">
        {entry ? <Detail key={entry.id} entry={entry} onClose={() => onSelect(null)} onExplore={onExplore} onFamily={f => { setQuery(f); setFirst(""); setVolume(""); }} />
          : <div className="riya-card hidden lg:block"><h2 className="type-wide text-lg">Pick an opening</h2><p className="mt-2 text-sm text-muted">Choose a line to see it on the board, step through its moves and practise it. Or switch to the Explorer and play moves to find out what they're called.</p></div>}
      </div>
    </div>
  );
}

function EntryRow({ e, active, onSelect }: { e: OpeningEntry; active: boolean; onSelect: (id: string) => void }) {
  const san = sanOf(e);
  return (
    <li>
      <button type="button" onClick={() => onSelect(e.id)} aria-current={active ? "true" : undefined} data-opening={e.id}
        className={`flex w-full items-start gap-3 px-4 py-2.5 text-left hover:bg-surface-2 ${active ? "bg-brass/10" : ""}`}>
        <span className="mt-0.5 w-10 shrink-0 rounded bg-surface-2 px-1 text-center text-xs font-bold tabular-nums">{e.eco}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">{e.variation ?? e.name}</span>
          {e.variation && <span className="block text-xs text-muted">{e.family}</span>}
          <span className="mt-0.5 block truncate font-mono text-xs text-muted">{preview(san)}</span>
        </span>
      </button>
    </li>
  );
}

function Detail({ entry, onClose, onExplore, onFamily }: { entry: OpeningEntry; onClose: () => void; onExplore: (moves: string[]) => void; onFamily: (family: string) => void }) {
  const router = useRouter();
  const san = sanOf(entry);
  const [ply, setPly] = useState(entry.uci.length);
  const [animate, setAnimate] = useState(false);
  const [flipped, setFlipped] = useState(naturalSide(entry) === "b");
  const [msg, setMsg] = useState("");
  const fen = useMemo(() => fenAfter(entry.uci, ply), [entry, ply]);
  const last = ply ? { from: entry.uci[ply - 1].slice(0, 2), to: entry.uci[ply - 1].slice(2, 4) } : null;
  const go = useCallback((n: number) => { setAnimate(true); setPly(Math.max(0, Math.min(entry.uci.length, n))); }, [entry]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest("input,textarea,select,[contenteditable]")) return;
      if (e.key === "ArrowLeft") { e.preventDefault(); go(ply - 1); } else if (e.key === "ArrowRight") { e.preventDefault(); go(ply + 1); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, ply]);
  const sides = (["w", "b"] as const).map(side => ({ side, possible: learnerMoveCount({ id: "", name: "", idea: "", side, moves: san }) > 0 }));
  function practise(side: "w" | "b") {
    try {
      const line = addToRepertoire({ libraryId: entry.id, name: entry.name, eco: entry.eco, moves: san, side });
      router.push(`/train/openings/?line=${line.id}`);
    } catch (e) { setMsg(e instanceof Error ? e.message : "This line could not be added."); }
  }
  function analyse() {
    const c = new Chess();
    for (const m of san) c.move(m);
    c.setHeader("Event", "Opening library"); c.setHeader("Opening", entry.name); c.setHeader("ECO", entry.eco);
    try { sessionStorage.setItem(storageKey("analysis-import"), c.pgn()); } catch { /* storage blocked */ }
    router.push("/analysis/");
  }
  async function copy() {
    try { await navigator.clipboard.writeText(movesText(san)); setMsg("Moves copied."); } catch { setMsg(movesText(san)); }
  }
  const natural = naturalSide(entry);
  return (
    <div className="riya-card" data-testid="opening-detail" data-opening={entry.id}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="riya-eyebrow"><span className="tabular-nums">{entry.eco}</span> · {entry.uci.length} {entry.uci.length === 1 ? "move" : "moves"}</p>
          <h2 className="type-wide mt-1 text-xl">{entry.family}</h2>
          {entry.variation && <p className="font-semibold text-muted">{entry.variation}</p>}
        </div>
        <button type="button" onClick={onClose} className="riya-button !min-h-9 shrink-0 text-xs" aria-label="Close this opening">✕</button>
      </div>
      <div className="mt-3">
        <Board id="library-board" fen={fen} orientation={flipped ? "black" : "white"} lastMove={last} instant={!animate} />
      </div>
      <ol className="mt-3 flex flex-wrap gap-x-1.5 gap-y-1 text-sm" aria-label="Moves">
        <li><button type="button" onClick={() => go(0)} aria-current={ply === 0 ? "true" : undefined} className={`rounded px-1.5 py-0.5 ${ply === 0 ? "bg-brass text-on-brass" : "hover:bg-surface-2"}`}>Start</button></li>
        {san.map((s, i) => (
          <li key={i}>
            <button type="button" onClick={() => go(i + 1)} aria-current={ply === i + 1 ? "true" : undefined} data-ply={i + 1}
              className={`rounded px-1.5 py-0.5 font-mono ${ply === i + 1 ? "bg-brass text-on-brass" : "hover:bg-surface-2"}`}>{i % 2 === 0 ? `${i / 2 + 1}.` : ""}{s}</button>
          </li>
        ))}
      </ol>
      <div className="mt-3 grid grid-cols-5 gap-1.5">
        <button type="button" className="riya-button !min-h-9 !px-1" aria-label="First move" onClick={() => go(0)}>|‹</button>
        <button type="button" className="riya-button !min-h-9 !px-1" aria-label="Previous move" onClick={() => go(ply - 1)}>‹</button>
        <button type="button" className="riya-button !min-h-9 !px-1" aria-label="Next move" onClick={() => go(ply + 1)}>›</button>
        <button type="button" className="riya-button !min-h-9 !px-1" aria-label="Last move" onClick={() => go(entry.uci.length)}>›|</button>
        <button type="button" className="riya-button !min-h-9 !px-1" aria-label="Flip board" onClick={() => setFlipped(f => !f)}>⇅</button>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2">
        {sides.map(({ side, possible }) => (
          <button key={side} type="button" disabled={!possible} onClick={() => practise(side)} className={side === natural ? "riya-primary" : "riya-button"}>
            Practise as {side === "w" ? "White" : "Black"}
          </button>
        ))}
        <button type="button" className="riya-button" onClick={() => onExplore(entry.uci.slice(0, ply))}>Explore from here</button>
        <button type="button" className="riya-button" onClick={analyse}>Open in Analysis</button>
        <button type="button" className="riya-button" onClick={copy}>Copy moves</button>
        <button type="button" className="riya-button" onClick={() => onFamily(entry.family)}>All {entry.family} lines</button>
      </div>
      <p className="mt-2 min-h-5 text-xs text-muted" role="status">{msg}</p>
    </div>
  );
}

// ---- Explorer --------------------------------------------------------------------------------
function Explorer({ initial, onMoves, onShow }: { initial: string[]; onMoves: (moves: string[]) => void; onShow: (id: string) => void }) {
  const [history, setHistory] = useState<string[]>(initial);
  const [cursor, setCursor] = useState(initial.length);
  const [flipped, setFlipped] = useState(false);
  const moves = useMemo(() => history.slice(0, cursor), [history, cursor]);
  const report = useRef(onMoves);
  report.current = onMoves;
  useEffect(() => { report.current(moves); }, [moves]);
  const chess = useMemo(() => { const c = new Chess(); for (const m of moves) c.move(uciMove(m)); return c; }, [moves]);
  const fen = chess.fen();
  const sanHistory = useMemo(() => { const c = new Chess(); return history.map(m => c.move(uciMove(m)).san); }, [history]);
  const named = useMemo(() => nameAlong(moves), [moves]);
  const inBook = isBookKey(fen);
  const conts = useMemo(() => continuations(fen).map(c => ({ ...c, san: new Chess(fen).move(uciMove(c.uci)).san })), [fen]);
  const maxLines = conts[0]?.lines ?? 1;

  const play = useCallback((uci: string) => {
    let m;
    try { m = new Chess(fen).move(uciMove(uci)); } catch { return false; }
    playSound(m.captured ? "capture" : m.san.startsWith("O-") ? "castle" : "move", 0.6);
    setHistory(h => (h[cursor] === uci ? h : [...h.slice(0, cursor), uci]));
    setCursor(c => c + 1);
    return true;
  }, [fen, cursor]);
  const getTargets = useCallback((sq: string): MoveTarget[] => chess.moves({ square: sq as never, verbose: true }).map(m => ({ square: m.to, capture: !!m.captured })), [chess]);
  const needsPromotion = useCallback((from: string, to: string) => chess.moves({ square: from as never, verbose: true }).some(m => m.to === to && !!m.promotion), [chess]);
  const onMove = useCallback((from: string, to: string, promotion?: string) => play(`${from}${to}${promotion ?? ""}`), [play]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest("input,textarea,select,[contenteditable]")) return;
      if (e.key === "ArrowLeft") { e.preventDefault(); setCursor(c => Math.max(0, c - 1)); }
      else if (e.key === "ArrowRight") { e.preventDefault(); setCursor(c => Math.min(history.length, c + 1)); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [history.length]);
  const last = cursor ? { from: history[cursor - 1].slice(0, 2), to: history[cursor - 1].slice(2, 4) } : null;

  return (
    <div className="mt-6 grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,26rem)] lg:gap-8">
      <div className="mx-auto w-full max-w-[min(100%,calc(100dvh-12rem))]">
        <Board id="explorer-board" fen={fen} orientation={flipped ? "black" : "white"} interactive movableColor={chess.turn()} getTargets={getTargets} needsPromotion={needsPromotion} onMove={onMove} lastMove={last} />
      </div>
      <div className="space-y-4 lg:sticky lg:top-6">
        <div className="riya-card" data-testid="explorer-panel">
          <p className="riya-eyebrow" data-testid="explorer-status">{cursor === 0 ? "Starting position" : inBook ? "In the book" : "Out of the book"}</p>
          <h2 className="type-wide mt-1 text-xl" data-testid="explorer-name">{named ? named.name : cursor === 0 ? "Play a move to begin" : "Unnamed position"}</h2>
          {named && <p className="text-sm text-muted"><span className="tabular-nums">{named.eco}</span> · <button type="button" className="font-semibold text-brass underline" onClick={() => onShow(named.id)}>Open in the library</button></p>}
          <ol className="mt-3 flex min-h-7 flex-wrap gap-x-1.5 gap-y-1 text-sm" aria-label="Moves played">
            {sanHistory.map((s, i) => (
              <li key={i}><button type="button" onClick={() => setCursor(i + 1)} aria-current={cursor === i + 1 ? "true" : undefined}
                className={`rounded px-1.5 py-0.5 font-mono ${cursor === i + 1 ? "bg-brass text-on-brass" : i >= cursor ? "text-muted hover:bg-surface-2" : "hover:bg-surface-2"}`}>{i % 2 === 0 ? `${i / 2 + 1}.` : ""}{s}</button></li>
            ))}
          </ol>
          <div className="mt-3 grid grid-cols-4 gap-1.5">
            <button type="button" className="riya-button !min-h-9 !px-1" onClick={() => setCursor(0)} disabled={!cursor}>Reset</button>
            <button type="button" className="riya-button !min-h-9 !px-1" aria-label="Back one move" onClick={() => setCursor(c => Math.max(0, c - 1))} disabled={!cursor}>‹</button>
            <button type="button" className="riya-button !min-h-9 !px-1" aria-label="Forward one move" onClick={() => setCursor(c => Math.min(history.length, c + 1))} disabled={cursor >= history.length}>›</button>
            <button type="button" className="riya-button !min-h-9 !px-1" aria-label="Flip board" onClick={() => setFlipped(f => !f)}>⇅</button>
          </div>
        </div>
        <div className="riya-card">
          <h3 className="type-wide text-lg">Book moves from here</h3>
          {conts.length === 0 ? <p className="mt-2 text-sm text-muted">No named line continues from this position. Step back, or keep playing your own moves.</p> : (
            <ul className="mt-2 max-h-[26rem] space-y-1 overflow-y-auto pr-1" data-testid="explorer-moves" tabIndex={0} aria-label="Book moves from this position">
              {conts.map(c => (
                <li key={c.uci}>
                  <button type="button" onClick={() => play(c.uci)} data-move={c.uci} className="grid w-full grid-cols-[3.5rem_minmax(0,1fr)_3rem] items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-surface-2">
                    <span className="font-mono font-bold">{c.san}</span>
                    <span className="min-w-0 truncate text-xs text-muted">{c.named?.name ?? ""}</span>
                    <span className="relative h-1.5 rounded-full bg-surface-2" title={`${c.lines} named line${c.lines === 1 ? "" : "s"}`}>
                      <span className="absolute inset-y-0 left-0 rounded-full bg-brass" style={{ width: `${Math.max(6, (c.lines / maxLines) * 100)}%` }} />
                      <span className="sr-only">{c.lines} named lines</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-xs text-muted">The bar shows how many named lines continue with each move: a rough guide to how much theory there is.</p>
        </div>
      </div>
    </div>
  );
}
