"use client";
// Presentational pieces of Game Review: classification icons, the evaluation bar,
// the evaluation graph, the summary table and the move list.
import type { PositionScore } from "@/analysis/game";
import { CLASS_INFO, CLASS_ORDER, gradeFor, type MoveClass, type Review, type ReviewedMove } from "@/analysis/review";
import { displayEval, whiteChance, type Evaluation } from "@/analysis/scoring";
import type { Move } from "chess.js";
import { useEffect, useRef, useState } from "react";

export function ClassIcon({ cls, size = "md" }: { cls: MoveClass; size?: "sm" | "md" | "lg" }) {
  const info = CLASS_INFO[cls];
  const dims = size === "sm" ? "size-[18px] text-[9px]" : size === "lg" ? "size-9 text-sm" : "size-6 text-[11px]";
  return (
    <span title={info.label} className={`inline-grid shrink-0 place-items-center rounded-full font-extrabold leading-none text-white ${dims}`} style={{ background: info.color }}>
      <span aria-hidden="true">{info.symbol}</span><span className="sr-only">{info.label}</span>
    </span>
  );
}

/** Vertical evaluation bar: White's share grows from the bottom (or the top when the board is flipped). */
export function EvalBar({ evaluation, orientation }: { evaluation: Evaluation | null; orientation: "white" | "black" }) {
  const white = evaluation ? whiteChance(evaluation) : 50;
  const text = evaluation ? displayEval(evaluation).replace(/^\+/, "") : "—";
  const whiteLeads = white >= 50;
  const short = evaluation?.terminal ? (evaluation.terminal === "draw" ? "½" : "#") : evaluation?.mate != null ? `M${Math.abs(evaluation.mate)}` : text.replace(/^[−-]/, "");
  const flip = orientation === "black";
  // The label sits at the leading side's end of the bar (which end depends on the
  // orientation), coloured to contrast with that side's fill.
  return (
    <div data-testid="eval-bar" data-white={white.toFixed(1)} role="meter" aria-label="Evaluation" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(white)} aria-valuetext={evaluation ? displayEval(evaluation) : "not analysed"}
      className={`relative flex w-5 shrink-0 overflow-hidden rounded-md bg-[#2b2638] sm:w-7 ${flip ? "flex-col" : "flex-col-reverse"}`}>
      <div className="bg-[#f4efe6] transition-[height] duration-500 ease-out" style={{ height: `${white}%` }} />
      <span className={`absolute inset-x-0 text-center text-[9px] font-bold sm:text-[11px] ${whiteLeads !== flip ? "bottom-1" : "top-1"} ${whiteLeads ? "text-[#2b2638]" : "text-[#f4efe6]"}`}>{short}</span>
    </div>
  );
}

/** Monotone cubic path through the points: smooth, and never overshoots between two evaluations. */
export function smoothPath(pts: [number, number][]): string {
  if (pts.length < 3) return pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(2)} ${p[1].toFixed(2)}`).join(" ");
  const n = pts.length, m: number[] = [], t: number[] = [];
  for (let i = 0; i < n - 1; i++) m[i] = (pts[i + 1][1] - pts[i][1]) / Math.max(1e-6, pts[i + 1][0] - pts[i][0]);
  t[0] = m[0]; t[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) { t[i] = 0; t[i + 1] = 0; continue; }
    const a = t[i] / m[i], b = t[i + 1] / m[i], s2 = a * a + b * b;
    if (s2 > 9) { const k = 3 / Math.sqrt(s2); t[i] = k * a * m[i]; t[i + 1] = k * b * m[i]; }
  }
  let d = `M${pts[0][0].toFixed(2)} ${pts[0][1].toFixed(2)}`;
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], h = (x1 - x0) / 3;
    d += ` C${(x0 + h).toFixed(2)} ${(y0 + t[i] * h).toFixed(2)} ${(x1 - h).toFixed(2)} ${(y1 - t[i + 1] * h).toFixed(2)} ${x1.toFixed(2)} ${y1.toFixed(2)}`;
  }
  return d;
}

export function EvalGraph({ scores, review, ply, total, onSelect }: { scores: PositionScore[]; review: Review | null; ply: number; total: number; onSelect: (n: number) => void }) {
  const w = 360, h = 96, mid = h / 2;
  const n = Math.max(1, total);
  const [hover, setHover] = useState<number | null>(null);
  const x = (i: number) => (i / n) * w;
  // Winning chances, not raw pawns: small edges stay visible and big ones level off smoothly.
  const y = (s: PositionScore) => h - (whiteChance(s.evaluation) / 100) * h;
  const pts = scores.map((s, i) => [x(i), y(s)] as [number, number]);
  const line = smoothPath(pts);
  const area = pts.length ? `${line} L${pts[pts.length - 1][0].toFixed(2)} ${h} L0 ${h} Z` : "";
  const dots = review?.moves.filter(m => m.key && m.cls !== "book") ?? [];
  const pick = (e: React.MouseEvent<SVGSVGElement>) => { const r = e.currentTarget.getBoundingClientRect(); return Math.max(0, Math.min(total, Math.round(((e.clientX - r.left) / r.width) * n))); };
  const tip = hover !== null && hover > 0 ? review?.moves[hover - 1] : null;
  return (
    <div className="riya-card !p-3">
      <div className="flex items-center justify-between text-sm"><strong>Evaluation</strong><span className="text-xs text-muted">White ↑ · Black ↓</span></div>
      <div className="relative mt-2">
        <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="block h-24 w-full cursor-pointer touch-none rounded-lg" role="img" aria-label="Evaluation graph from White's perspective"
          onPointerMove={e => setHover(pick(e))} onPointerLeave={() => setHover(null)} onClick={e => onSelect(pick(e))}>
          <rect width={w} height={h} fill="#2b2638" />
          {area && <path d={area} fill="#f4efe6" />}
          {line && <path d={line} fill="none" stroke="#b9a9d6" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />}
          <path d={`M0 ${mid}H${w}`} stroke="#8a7fa0" strokeWidth="1" strokeDasharray="3 3" opacity=".7" vectorEffect="non-scaling-stroke" />
          {hover !== null && <path d={`M${x(hover)} 0V${h}`} stroke="#8a7fa0" strokeWidth="1" vectorEffect="non-scaling-stroke" />}
          {ply <= total && <path d={`M${x(ply)} 0V${h}`} stroke="var(--brass)" strokeWidth="2" vectorEffect="non-scaling-stroke" />}
        </svg>
        {/* Dots sit in an HTML layer so they stay round however the graph is stretched. */}
        <div className="pointer-events-none absolute inset-0">
          {dots.map(m => scores[m.ply] && <span key={m.ply} className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white" style={{ left: `${(x(m.ply) / w) * 100}%`, top: `${(y(scores[m.ply]) / h) * 100}%`, background: CLASS_INFO[m.cls].color }} />)}
        </div>
        {tip && <div className="pointer-events-none absolute -top-2 z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-md bg-ink px-2 py-1 text-xs font-semibold text-bg shadow" style={{ left: `${Math.min(88, Math.max(12, (x(hover!) / w) * 100))}%` }}>
          {Math.ceil(tip.ply / 2)}{tip.side === "w" ? "." : "…"} {tip.san} · {displayEval(tip.after)} · {CLASS_INFO[tip.cls].label}
        </div>}
      </div>
      <input aria-label="Browse evaluation graph" className="mt-2 w-full accent-[var(--brass)]" type="range" min="0" max={total} value={Math.min(ply, total)} onChange={e => onSelect(Number(e.target.value))} />
      <p className="text-xs text-muted">Position {ply} · {displayEval(scores[ply]?.evaluation)}{scores.length > 0 && scores.length <= total ? ` · ${scores.length}/${total + 1} analysed` : ""}</p>
    </div>
  );
}

/** Counts up to a number once (instant when reduced motion is preferred). */
function useCountUp(target: number | null, ms = 700): number | null {
  const [value, setValue] = useState<number | null>(target);
  const shown = useRef<number | null>(null);
  useEffect(() => {
    if (target === null) { setValue(null); return; }
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const from = shown.current ?? 0;
    if (reduce || from === target) { shown.current = target; setValue(target); return; }
    const start = performance.now(); let frame = 0;
    const step = (t: number) => { const k = Math.min(1, (t - start) / ms), v = from + (target - from) * (1 - Math.pow(1 - k, 3)); shown.current = v; setValue(v); if (k < 1) frame = requestAnimationFrame(step); };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target, ms]);
  return value;
}
function Accuracy({ value, side }: { value: number | null; side: "w" | "b" }) {
  const shown = useCountUp(value);
  return <span className={`w-20 rounded-lg py-1.5 text-center text-xl font-extrabold tabular-nums ${side === "w" ? "bg-[#f4efe6] text-[#2b2638]" : "bg-[#2b2638] text-[#f4efe6]"}`} data-testid={`accuracy-${side}`} data-value={value?.toFixed(1)}>{shown === null ? "—" : shown.toFixed(1)}</span>;
}

export function SummaryCard({ review, names }: { review: Review; names: { w: string; b: string } }) {
  const sides = ["w", "b"] as const;
  return (
    <div className="riya-card" data-testid="review-summary">
      <div className="grid grid-cols-[1fr_auto_auto] items-end gap-x-4 gap-y-1">
        <span />
        {sides.map(s => <span key={s} className="w-20 truncate text-center text-xs font-semibold text-muted" title={names[s]}>{names[s]}</span>)}
        <span className="text-sm text-muted">Accuracy</span>
        {sides.map(s => <Accuracy key={s} value={review.sides[s].accuracy} side={s} />)}
      </div>
      <ul className="mt-4 space-y-1.5" aria-label="Move classifications">
        {CLASS_ORDER.map(c => (
          <li key={c} className="grid grid-cols-[1fr_auto_auto] items-center gap-x-4 text-sm">
            <span className="flex items-center gap-2" style={{ color: CLASS_INFO[c].color }}><ClassIcon cls={c} size="sm" /><span className="font-semibold">{CLASS_INFO[c].label}</span></span>
            {sides.map(s => <span key={s} className={`w-20 text-center font-bold ${review.sides[s].counts[c] ? "" : "text-muted/50"}`} style={review.sides[s].counts[c] ? { color: CLASS_INFO[c].color } : undefined}>{review.sides[s].counts[c]}</span>)}
          </li>
        ))}
      </ul>
      <div className="mt-4 grid grid-cols-[1fr_auto_auto] items-center gap-x-4 gap-y-2 border-t border-line pt-3 text-sm">
        <span className="text-muted">Game rating <span className="text-xs">(est.)</span></span>
        {sides.map(s => <span key={s} className="w-20 text-center text-lg font-extrabold" data-testid={`rating-${s}`}>{review.sides[s].rating ?? "—"}</span>)}
        {(["opening", "middlegame", "endgame"] as const).map(p => (
          <div key={p} className="contents">
            <span className="capitalize text-muted">{p}</span>
            {sides.map(s => { const g = gradeFor(review.sides[s].phases[p].accuracy); return <span key={s} className="grid w-20 place-items-center" title={g ? `${CLASS_INFO[g].label} · ${review.sides[s].phases[p].accuracy!.toFixed(0)}%` : "Not enough moves"}>{g ? <ClassIcon cls={g} size="sm" /> : <span className="text-muted/50">—</span>}</span>; })}
          </div>
        ))}
      </div>
      <details className="mt-3 text-xs text-muted">
        <summary className="cursor-pointer font-semibold">How moves are judged</summary>
        <p className="mt-2">Each move is compared with the engine&rsquo;s best move in expected points — your chance of scoring, from 0 to 1. Losing up to 0.02 is <b>Excellent</b>, 0.05 <b>Good</b>, 0.10 an <b>Inaccuracy</b>, 0.20 a <b>Mistake</b>, more a <b>Blunder</b>. <b>Book</b> moves follow Riya&rsquo;s opening book. <b>Great</b> is the only good move; <b>Brilliant</b> is a sound piece sacrifice; a <b>Miss</b> lets an opponent&rsquo;s error (or a forced mate) slip.</p>
        <p className="mt-1">Accuracy blends a volatility-weighted and a harmonic average of per-move accuracy. Game rating is a rough estimate from average centipawn loss in this game only, and phase icons grade accuracy in each phase. All of it is calculated on your device; it is a guide, not an official rating.</p>
      </details>
    </div>
  );
}

export function MoveTable({ moves, review, ply, onSelect }: { moves: Move[]; review: Review | null; ply: number; onSelect: (n: number) => void }) {
  const list = useRef<HTMLDivElement>(null);
  // Keep the current move in view inside the list (without scrolling the page).
  useEffect(() => {
    const box = list.current, el = box?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!box || !el) return;
    const top = el.offsetTop, bottom = top + el.offsetHeight; // the list is the offset parent
    if (top < box.scrollTop) box.scrollTop = top - 8;
    else if (bottom > box.scrollTop + box.clientHeight) box.scrollTop = bottom - box.clientHeight + 8;
  }, [ply]);
  const rows: number[] = [];
  const firstBlack = moves[0]?.color === "b";
  for (let i = firstBlack ? -1 : 0; i < moves.length; i += 2) rows.push(i);
  const cell = (i: number) => {
    if (i < 0 || i >= moves.length) return <span />;
    const r: ReviewedMove | undefined = review?.moves[i];
    const active = ply === i + 1;
    return (
      <button type="button" onClick={() => onSelect(i + 1)} aria-current={active ? "true" : undefined} data-ply={i + 1}
        className={`flex min-h-8 items-center gap-1.5 rounded-md px-2 text-left text-sm ${active ? "bg-brass text-on-brass" : "hover:bg-surface-2"}`}>
        {r && r.cls !== "best" && r.cls !== "excellent" && r.cls !== "good" && <ClassIcon cls={r.cls} size="sm" />}
        <span className="font-semibold">{moves[i].san}</span>
      </button>
    );
  };
  return (
    <div ref={list} className="relative max-h-72 overflow-y-auto pr-1" role="list" aria-label="Moves">
      {rows.map(i => (
        <div key={i} role="listitem" className="grid grid-cols-[2.2rem_1fr_1fr] items-center gap-1 even:bg-surface-2/40">
          <span className="pl-1 text-xs text-muted">{Number((i < 0 ? moves[0].before : moves[i].before).split(" ")[5])}.</span>
          {cell(i)}{cell(i + 1)}
        </div>
      ))}
      {!moves.length && <p className="text-sm text-muted">No moves yet. Make a move on the board or load a game.</p>}
    </div>
  );
}
