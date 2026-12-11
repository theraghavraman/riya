"use client";
// The report inside the game-over dialog: a quick engine review (accuracy and key moves for both
// sides) plus your bot rating change. The full Game Review is one click away.
import { useEffect, useState } from "react";
import { evaluatePosition, parseStudy, type PositionScore } from "@/analysis/game";
import { reviewGame, type MoveClass, type Review } from "@/analysis/review";
import type { StockfishClient } from "@/engine/StockfishClient";
import type { Side } from "@/game/rules";
import { computeBotRating, loadAssisted, type BotRating } from "@/lib/botRating";
import { loadLocalGames } from "@/lib/localGames";
import { saveReviewSummary } from "@/lib/reviewSummaries";
import { ClassIcon } from "@/components/analysis/ReviewParts";

const QUICK_DEPTH = 12;
const QUICK_MOVETIME = 350;

export type QuickReport = { state: "running"; done: number; total: number } | { state: "ready"; review: Review } | { state: "failed" };

/** Reviews a finished game quickly on the (now idle) game engine. Stops when the component unmounts. */
export function useQuickReport(engine: StockfishClient, pgn: string | null, gameId: string): QuickReport | null {
  const [report, setReport] = useState<QuickReport | null>(null);
  useEffect(() => {
    if (!pgn) return;
    let cancelled = false, finished = false;
    (async () => {
      try {
        const study = parseStudy(pgn, "pgn");
        if (study.moves.length < 2) { setReport(null); return; }
        const total = study.moves.length + 1;
        setReport({ state: "running", done: 0, total });
        await engine.newGame();
        const scores: PositionScore[] = [];
        for (let ply = 0; ply < total; ply++) {
          if (cancelled) return;
          scores.push(await evaluatePosition(engine, study, ply, QUICK_DEPTH, 2, QUICK_MOVETIME));
          if (!cancelled) setReport({ state: "running", done: ply + 1, total });
        }
        if (cancelled) return;
        const review = reviewGame(study, scores);
        try { saveReviewSummary(gameId, review); } catch { /* storage full or blocked: the report still shows */ }
        setReport({ state: "ready", review });
      } catch {
        if (!cancelled) setReport({ state: "failed" });
      } finally { finished = true; }
    })();
    return () => { cancelled = true; if (!finished) engine.cancelAll(); };
  }, [engine, pgn, gameId]);
  return report;
}

/** Your bot rating before and after this game, or null while the game isn't saved yet. */
export function useRatingChange(gameId: string, saved: boolean): { before: BotRating; after: BotRating; counted: boolean } | null {
  const [value, setValue] = useState<{ before: BotRating; after: BotRating; counted: boolean } | null>(null);
  useEffect(() => {
    if (!saved) return;
    try {
      const games = loadLocalGames();
      const assisted = loadAssisted();
      const after = computeBotRating(games, assisted);
      const before = computeBotRating(games.filter(g => g.id !== gameId), assisted);
      setValue({ before, after, counted: games.some(g => g.id === gameId) && !assisted.has(gameId) });
    } catch { setValue(null); }
  }, [gameId, saved]);
  return value;
}

const SHOWN: MoveClass[] = ["brilliant", "great", "best", "inaccuracy", "mistake", "miss", "blunder"];

export function GameReportCard({ report, playerColor, botName, rating }: {
  report: QuickReport | null; playerColor: Side; botName: string;
  rating: { before: BotRating; after: BotRating; counted: boolean } | null;
}) {
  const you = playerColor, them: Side = playerColor === "w" ? "b" : "w";
  const delta = rating && rating.counted ? rating.after.rating - rating.before.rating : null;
  return (
    <section aria-label="Game report" className="mt-4 rounded-lg border border-line p-3" data-testid="game-report">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="font-semibold">Your rating</span>
        {rating === null ? <span className="text-muted">…</span>
          : !rating.counted ? <span className="text-muted" data-testid="rating-line">Unrated (help used)</span>
          : <span data-testid="rating-line"><strong className="tabular-nums">{rating.after.rating}{rating.after.provisional ? "?" : ""}</strong>{" "}
              <span className={`tabular-nums ${delta! > 0 ? "text-ok" : delta! < 0 ? "text-danger" : "text-muted"}`}>({delta! > 0 ? "+" : delta! < 0 ? "−" : "±"}{Math.abs(delta!)})</span></span>}
      </div>
      {report?.state === "running" && (
        <div className="mt-3">
          <p className="text-xs text-muted">Reviewing the game… {Math.round((report.done / report.total) * 100)}%</p>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-label="Quick review progress" aria-valuemin={0} aria-valuemax={report.total} aria-valuenow={report.done}>
            <div className="h-full bg-brass transition-[width] duration-300" style={{ width: `${(report.done / report.total) * 100}%` }} />
          </div>
        </div>
      )}
      {report?.state === "failed" && <p className="mt-2 text-xs text-muted">The quick review didn&apos;t finish. Open Game Review for the full analysis.</p>}
      {report?.state === "ready" && (
        <div className="mt-3" data-testid="quick-review">
          <div className="grid grid-cols-2 gap-2 text-center">
            {([[you, "You"], [them, botName]] as [Side, string][]).map(([s, name]) => (
              <div key={s} className="rounded-md bg-surface-2 py-2">
                <div className="text-xs text-muted">{name}</div>
                <div className="type-display text-2xl tabular-nums" data-testid={`quick-accuracy-${s === you ? "you" : "bot"}`} data-value={report.review.sides[s].accuracy ?? ""}>
                  {report.review.sides[s].accuracy === null ? "—" : report.review.sides[s].accuracy!.toFixed(1)}
                </div>
                <div className="text-[11px] text-muted">accuracy</div>
              </div>
            ))}
          </div>
          <ul className="mt-2 grid grid-cols-[1fr_auto_auto] items-center gap-x-3 gap-y-1 text-xs">
            {SHOWN.some(c => report.review.sides[you].counts[c] || report.review.sides[them].counts[c]) && (
              <li className="contents text-[10px] uppercase tracking-wide text-muted" aria-hidden="true"><span /><span className="w-6 text-right">You</span><span className="max-w-16 truncate text-right">{botName}</span></li>
            )}
            {SHOWN.filter(c => report.review.sides[you].counts[c] || report.review.sides[them].counts[c]).map(c => (
              <li key={c} className="contents">
                <span className="flex items-center gap-1.5"><ClassIcon cls={c} size="sm" />{c[0].toUpperCase() + c.slice(1)}</span>
                <span className="w-6 text-right tabular-nums" aria-label={`You: ${report.review.sides[you].counts[c]}`}>{report.review.sides[you].counts[c]}</span>
                <span className="w-6 text-right tabular-nums text-muted" aria-label={`${botName}: ${report.review.sides[them].counts[c]}`}>{report.review.sides[them].counts[c]}</span>
              </li>
            ))}
          </ul>
          {report.review.opening && <p className="mt-2 truncate text-xs text-muted">Opening: {report.review.opening.name}</p>}
        </div>
      )}
    </section>
  );
}
