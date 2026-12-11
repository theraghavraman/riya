"use client";
// Profile insights: rating history, accuracy trend, results by opening and accuracy by phase.
import Link from "next/link";
import { smoothPath } from "@/components/analysis/ReviewParts";
import type { BotRating } from "@/lib/botRating";
import type { AccuracyPoint, MistakeTotals, OpeningRecord, PhaseInsight } from "@/lib/insights";

function LineChart({ points, min, max, label, testId, format = (v: number) => String(Math.round(v)) }: {
  points: number[]; min: number; max: number; label: string; testId: string; format?: (v: number) => string;
}) {
  const W = 320, H = 96, P = 6;
  const span = Math.max(1, max - min);
  const xy = points.map((v, i): [number, number] => [P + (points.length === 1 ? (W - 2 * P) / 2 : (i / (points.length - 1)) * (W - 2 * P)), P + (1 - (v - min) / span) * (H - 2 * P)]);
  const last = xy[xy.length - 1];
  return (
    <figure className="mt-2" data-testid={testId}>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-24 w-full" role="img" aria-label={`${label}: from ${format(points[0])} to ${format(points[points.length - 1])} over ${points.length} game${points.length === 1 ? "" : "s"}`}>
        {[0.25, 0.5, 0.75].map(f => <line key={f} x1={P} x2={W - P} y1={P + f * (H - 2 * P)} y2={P + f * (H - 2 * P)} stroke="var(--line)" strokeWidth="1" />)}
        {xy.length > 1 && <path d={`${smoothPath(xy)} L${last[0]} ${H - P} L${xy[0][0]} ${H - P} Z`} fill="var(--brass)" opacity=".12" />}
        {xy.length > 1 && <path d={smoothPath(xy)} fill="none" stroke="var(--brass)" strokeWidth="2.5" strokeLinejoin="round" />}
        <circle cx={last[0]} cy={last[1]} r="4" fill="var(--brass)" stroke="var(--surface)" strokeWidth="2" />
      </svg>
      <figcaption className="mt-1 flex justify-between text-[11px] text-muted"><span>{format(min)}</span><span>{label}</span><span>{format(max)}</span></figcaption>
    </figure>
  );
}

const PHASE_LABEL = { opening: "Opening", middlegame: "Middlegame", endgame: "Endgame" } as const;

export function Insights({ rating, trend, openings, phases, totals, tip }: {
  rating: BotRating; trend: AccuracyPoint[]; openings: OpeningRecord[]; phases: PhaseInsight[]; totals: MistakeTotals; tip: string | null;
}) {
  const ratings = rating.history.map(h => h.rating);
  const recent = trend.slice(-20);
  const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const last5 = recent.slice(-5).map(p => p.accuracy), prev5 = recent.slice(-10, -5).map(p => p.accuracy);
  const change = last5.length >= 3 && prev5.length >= 3 ? avg(last5) - avg(prev5) : null;
  return (
    <div className="riya-card" data-testid="insights">
      <h2 className="type-wide text-lg">Insights</h2>
      {tip && <p className="mt-2 rounded-lg bg-brass/10 p-3 text-sm" data-testid="focus-tip"><strong>Focus: </strong>{tip}</p>}

      <div className="mt-4 grid gap-5 sm:grid-cols-2">
        <div>
          <h3 className="text-sm font-semibold">Bot rating</h3>
          {ratings.length >= 2
            ? <LineChart points={ratings} min={Math.min(...ratings) - 20} max={Math.max(...ratings) + 20} label={`${rating.games} rated games`} testId="rating-chart" />
            : <p className="mt-2 text-sm text-muted">Play two unassisted bot games to see your rating line.</p>}
        </div>
        <div>
          <h3 className="text-sm font-semibold">Accuracy{change !== null && <span className={`ml-2 text-xs font-normal ${change >= 0 ? "text-ok" : "text-danger"}`}>{change >= 0 ? "▲" : "▼"} {Math.abs(change).toFixed(1)} over your last 5</span>}</h3>
          {recent.length >= 2
            ? <LineChart points={recent.map(p => p.accuracy)} min={Math.max(0, Math.min(...recent.map(p => p.accuracy)) - 5)} max={Math.min(100, Math.max(...recent.map(p => p.accuracy)) + 5)} label={`last ${recent.length} reviewed`} testId="accuracy-chart" format={v => `${Math.round(v)}%`} />
            : <p className="mt-2 text-sm text-muted">Finish two bot games (each gets a quick review) to see your accuracy trend.</p>}
        </div>
      </div>

      {phases.length > 0 && (
        <div className="mt-5">
          <h3 className="text-sm font-semibold">Accuracy by phase</h3>
          <ul className="mt-2 space-y-2">
            {phases.map(p => (
              <li key={p.phase} className="grid grid-cols-[6rem_1fr_3rem] items-center gap-2 text-sm">
                <span>{PHASE_LABEL[p.phase]}</span>
                <span className="h-2 overflow-hidden rounded-full bg-surface-2" aria-hidden="true"><span className="block h-full rounded-full bg-brass" style={{ width: `${p.accuracy}%` }} /></span>
                <span className="text-right tabular-nums">{p.accuracy.toFixed(0)}%</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {totals.games > 0 && (
        <p className="mt-4 text-sm text-muted">
          Per reviewed game: <strong className="text-ink">{(totals.blunders / totals.games).toFixed(1)}</strong> blunders, <strong className="text-ink">{(totals.mistakes / totals.games).toFixed(1)}</strong> mistakes, <strong className="text-ink">{(totals.misses / totals.games).toFixed(1)}</strong> misses
          {totals.brilliant + totals.great > 0 && <> · {totals.brilliant} brilliant and {totals.great} great moves in all</>}.
        </p>
      )}

      <div className="mt-5">
        <h3 className="text-sm font-semibold">Results by opening</h3>
        {openings.length === 0 ? <p className="mt-2 text-sm text-muted">No bot games yet. <Link href="/play/bot/" className="font-semibold text-brass underline">Play one</Link>.</p> : (
          <div className="mt-2 overflow-x-auto" tabIndex={0} role="region" aria-label="Results by opening">
            <table className="w-full text-left text-sm" data-testid="opening-table">
              <thead className="text-xs text-muted"><tr><th className="py-1 font-medium">Opening</th><th className="font-medium">As</th><th className="text-right font-medium">Games</th><th className="text-right font-medium">W–D–L</th><th className="text-right font-medium">Score</th><th className="text-right font-medium">Accuracy</th></tr></thead>
              <tbody>
                {openings.slice(0, 8).map(o => (
                  <tr key={`${o.color}${o.family}`} className="border-t border-line">
                    <td className="max-w-[12rem] truncate py-1.5 pr-2">{o.family}</td>
                    <td><span className={`inline-block size-3 rounded-sm border border-line align-middle ${o.color === "w" ? "bg-white" : "bg-neutral-800"}`} /><span className="sr-only">{o.color === "w" ? "White" : "Black"}</span></td>
                    <td className="text-right tabular-nums">{o.games}</td>
                    <td className="text-right tabular-nums">{o.win}–{o.draw}–{o.loss}</td>
                    <td className={`text-right tabular-nums ${o.score >= 55 ? "text-ok" : o.score < 45 ? "text-danger" : ""}`}>{o.score}%</td>
                    <td className="text-right tabular-nums">{o.accuracy === null ? "—" : o.accuracy.toFixed(0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
