"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { BotAvatar } from "@/components/bots/BotAvatar";
import { HERE } from "@/lib/appShell";
import { computeAchievements, computeStats, type Achievement, type ProfileInput } from "@/lib/achievements";
import { createBackup, parseBackup, restoreBackup, type Backup } from "@/lib/backup";
import { getBot } from "@/lib/bots";
import { loadCoordRecords } from "@/lib/coordinates";
import { loadEndgameProgress } from "@/lib/endgames";
import { loadFriendGames } from "@/lib/friendGames";
import { loadLocalGames, type LocalGame } from "@/lib/localGames";
import { loadOpeningProgress } from "@/lib/openings";
import { readProgress } from "@/lib/puzzleProgress";
import { TRAINING_EVENT } from "@/lib/trainingStore";
import { loadActivity, summarizeActivity } from "@/lib/activity";
import { TrainNav } from "./TrainNav";
import { Insights } from "./Insights";
import { computeBotRating, loadAssisted, suggestedBot } from "@/lib/botRating";
import { loadReviewSummaries } from "@/lib/reviewSummaries";
import { accuracyTrend, focusTip, mistakeTotals, openingRecords, phaseInsights } from "@/lib/insights";
import { BOTS } from "@/lib/bots";
import { loadLessonProgress } from "@/lib/lessons";

function readInput() {
  let warning = "";
  let games: LocalGame[] = [];
  try { games = loadLocalGames(); } catch (e) { warning = e instanceof Error ? e.message : "Saved games could not be read."; }
  let friendGames = 0;
  try { friendGames = loadFriendGames().length; } catch { /* counted as none */ }
  const p = readProgress();
  const puzzles = p.totals.attempts || p.runs.length || p.dailyDays.length
    ? { rating: p.rating.rating, peakRating: p.peakRating, solved: p.totals.solved, attempts: p.totals.attempts, dailyDays: p.dailyDays.length, bestSprint: p.runs.reduce((m, r) => Math.max(m, r.score), 0) }
    : null;
  const bestStreak = summarizeActivity(loadActivity(), [...games.map(g => g.createdAt), ...p.attempts.map(a => a.at)], new Date()).best;
  let assisted = new Set<string>(), summaries = {} as ReturnType<typeof loadReviewSummaries>;
  try { assisted = loadAssisted(); summaries = loadReviewSummaries(); } catch { /* shown as no data */ }
  const rating = computeBotRating(games, assisted);
  const openingsPlayed = openingRecords(games, summaries), trend = accuracyTrend(games, summaries);
  const phases = phaseInsights(games, summaries), totals = mistakeTotals(games, summaries);
  const insights = { rating, trend, openings: openingsPlayed, phases, totals, tip: focusTip(phases, totals, openingsPlayed) };
  const lessons = Object.keys(loadLessonProgress()).length;
  return { input: { games, friendGames, puzzles, coordinates: loadCoordRecords(), openings: loadOpeningProgress(), endgames: loadEndgameProgress(), bestStreak, lessons }, warning, insights };
}

function Tile({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <div className="rounded-xl bg-surface-2 p-4">
      <p className="text-xs text-muted">{label}</p>
      <p className="type-clock mt-1 text-2xl">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-muted">{sub}</p>}
    </div>
  );
}

function Badge({ a }: { a: Achievement }) {
  const pct = Math.round((a.value / a.target) * 100);
  return (
    <li className={`flex gap-3 rounded-xl border p-3 ${a.earned ? "border-brass/60 bg-brass/5" : "border-line"}`}>
      <span aria-hidden="true" className={`grid size-10 shrink-0 place-items-center rounded-full text-lg ${a.earned ? "bg-brass text-on-brass" : "bg-surface-2 text-muted"}`}>
        {a.earned ? "★" : "☆"}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{a.title}<span className="sr-only">{a.earned ? " (earned)" : " (not yet earned)"}</span></span>
        <span className="block text-xs text-muted">{a.detail}</span>
        {!a.earned && a.target > 1 && (
          <span className="mt-1.5 flex items-center gap-2">
            <span className="riya-timer h-1.5 flex-1"><span style={{ width: `${pct}%` }} /></span>
            <span className="type-clock text-xs text-muted">{a.value}/{a.target}</span>
          </span>
        )}
      </span>
    </li>
  );
}

function BackupCard() {
  const [message, setMessage] = useState<{ text: string; tone: "ok" | "bad" } | null>(null);
  const [pending, setPending] = useState<Backup | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const download = () => {
    try {
      const b = createBackup(localStorage);
      const blob = new Blob([JSON.stringify(b, null, 1)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = `riya-backup-${b.exportedAt.slice(0, 10)}.json`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage({ text: `Backup saved with ${Object.keys(b.data).length} items.`, tone: "ok" });
    } catch { setMessage({ text: "Browser storage is unavailable.", tone: "bad" }); }
  };
  const choose = async (f: File | undefined) => {
    setPending(null);
    if (!f) return;
    try { setPending(parseBackup(await f.text())); setMessage(null); }
    catch (e) { setMessage({ text: e instanceof Error ? e.message : "This file could not be read.", tone: "bad" }); }
    if (file.current) file.current.value = "";
  };
  const restore = () => {
    if (!pending) return;
    try {
      const n = restoreBackup(localStorage, pending);
      setPending(null);
      setMessage({ text: `Restored ${n} items. Reloading…`, tone: "ok" });
      setTimeout(() => window.location.reload(), 600);
    } catch (e) { setMessage({ text: e instanceof Error ? e.message : "Restore failed.", tone: "bad" }); }
  };
  return (
    <div className="riya-card">
      <h2 className="type-wide text-lg">Back up your progress</h2>
      <p className="mt-2 text-sm text-muted">Everything Riya knows about you lives {HERE}. Save a backup file to keep it safe, or to move your games, puzzle rating, training and settings to another device.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="riya-primary" onClick={download}>Download backup</button>
        <button type="button" className="riya-button" onClick={() => file.current?.click()}>Restore from file…</button>
        <input ref={file} type="file" accept="application/json,.json" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={e => choose(e.target.files?.[0])} />
      </div>
      {pending && (
        <div className="mt-3 rounded-lg border border-brass/50 bg-brass/5 p-3 text-sm" role="alert">
          <p>Restore {Object.keys(pending.data).length} items{pending.exportedAt ? ` from a backup made ${new Date(pending.exportedAt).toLocaleString()}` : ""}? Matching data in this browser will be replaced.</p>
          <div className="mt-2 flex gap-2"><button type="button" className="riya-primary" onClick={restore}>Restore</button><button type="button" className="riya-button" onClick={() => setPending(null)}>Cancel</button></div>
        </div>
      )}
      {message && <p role="status" className={`mt-3 text-sm ${message.tone === "ok" ? "text-ok" : "text-danger"}`}>{message.text}</p>}
    </div>
  );
}

export function Profile() {
  const [data, setData] = useState<ReturnType<typeof readInput> | null>(null);
  useEffect(() => {
    const refresh = () => setData(readInput());
    refresh();
    window.addEventListener("storage", refresh);
    window.addEventListener(TRAINING_EVENT, refresh);
    window.addEventListener("pageshow", refresh);
    return () => { window.removeEventListener("storage", refresh); window.removeEventListener(TRAINING_EVENT, refresh); window.removeEventListener("pageshow", refresh); };
  }, []);

  if (!data) return <section className="pt-5 lg:pt-8"><TrainNav /><p role="status" className="mt-8 text-muted">Loading your profile…</p></section>;
  const s = computeStats(data.input.games);
  const achievements = computeAchievements(data.input);
  const earned = achievements.filter(a => a.earned).length;
  const strongest = s.strongestWin ? getBot(s.strongestWin.botId) : undefined;
  const streak = s.currentStreak ? `${s.currentStreak.length} ${s.currentStreak.kind === "win" ? "win" : s.currentStreak.kind === "draw" ? "draw" : "loss"}${s.currentStreak.length === 1 ? "" : s.currentStreak.kind === "loss" ? "es" : "s"}` : "—";
  const p = data.input.puzzles;
  const r = data.insights.rating;
  const next = r.games ? getBot(suggestedBot(r.rating, BOTS) ?? "") : undefined;
  const avgAcc = data.insights.trend.length ? data.insights.trend.slice(-10).reduce((n, x) => n + x.accuracy, 0) / Math.min(10, data.insights.trend.length) : null;

  return (
    <section className="pt-5 lg:pt-8">
      <TrainNav />
      <header className="mt-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="riya-eyebrow">Your chess, at a glance</p>
          <h1 className="type-display mt-2 text-[clamp(2rem,4.5vw,3rem)]">Profile</h1>
          <p className="mt-2 max-w-2xl text-muted">Statistics and achievements are worked out from the games, puzzles and drills saved {HERE}.</p>
        </div>
        <p className="riya-card !py-3 text-sm"><span className="type-clock text-2xl text-brass">{earned}</span> <span className="text-muted">/ {achievements.length} achievements</span></p>
      </header>
      {data.warning && <p role="alert" className="mt-4 rounded-lg border border-danger/40 bg-danger/10 p-3 text-sm">{data.warning}</p>}

      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Tile label="Bot rating" value={r.games ? `${r.rating}${r.provisional ? "?" : ""}` : "—"} sub={r.games ? `${r.games} rated game${r.games === 1 ? "" : "s"}${r.provisional ? " · provisional" : ` · ±${r.rd * 2}`}` : "play a bot game"} />
        <Tile label="Avg accuracy" value={avgAcc === null ? "—" : avgAcc.toFixed(1)} sub={avgAcc === null ? "finish a game to review" : "last 10 reviewed"} />
        <Tile label="Bot games" value={s.games} sub={`${s.wins}W · ${s.draws}D · ${s.losses}L`} />
        <Tile label="Score" value={s.games ? `${s.score}%` : "—"} sub="wins + half draws" />
        <Tile label="Current streak" value={streak} sub={`best win streak ${s.bestWinStreak}`} />
        <Tile label="Strongest win" value={strongest ? strongest.name : "—"} sub={strongest ? `rated ~${strongest.rating}` : "beat a bot to set it"} />
        <Tile label="Puzzle rating" value={p ? Math.round(p.rating) : "—"} sub={p ? `${p.solved} solved first try` : "no puzzles yet"} />
        <Tile label="Fastest mate" value={s.fastestMate ?? "—"} sub={s.fastestMate ? "moves" : "checkmate a bot"} />
      </div>

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,24rem)]">
        <div className="space-y-6">
          <Insights {...data.insights} />
          {next && <p className="text-sm text-muted">Suggested next opponent: <Link href="/play/bot/" className="font-semibold text-brass underline">{next.name}</Link> (~{next.rating}), the closest match to your {r.rating}{r.provisional ? " (provisional)" : ""} rating.</p>}
          {(["Games", "Puzzles", "Training"] as const).map(g => (
            <div key={g}>
              <h2 className="type-wide text-lg">{g}</h2>
              <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                {achievements.filter(a => a.group === g).map(a => <Badge key={a.id} a={a} />)}
              </ul>
            </div>
          ))}
        </div>
        <div className="space-y-4">
          <div className="riya-card">
            <h2 className="type-wide text-lg">Record by bot</h2>
            {s.byBot.length === 0 ? (
              <p className="mt-2 text-sm text-muted">No bot games yet. <Link href="/play/bot/" className="font-semibold text-brass underline">Play one</Link>.</p>
            ) : (
              <ul className="mt-3 space-y-3">
                {s.byBot.map(r => {
                  const bot = getBot(r.botId);
                  const n = r.win + r.draw + r.loss;
                  return (
                    <li key={r.botId} className="flex items-center gap-3">
                      {bot && <BotAvatar bot={bot} size="sm" />}
                      <span className="min-w-0 flex-1">
                        <span className="flex justify-between text-sm"><span className="font-semibold">{bot?.name ?? "Bot"}</span><span className="type-clock text-xs text-muted">{r.win}–{r.draw}–{r.loss}</span></span>
                        <span className="mt-1 flex h-2 overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
                          <span className="bg-ok" style={{ width: `${(r.win / n) * 100}%` }} />
                          <span className="bg-muted/40" style={{ width: `${(r.draw / n) * 100}%` }} />
                          <span className="bg-danger/70" style={{ width: `${(r.loss / n) * 100}%` }} />
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
            {s.games > 0 && <p className="mt-3 text-xs text-muted">As White {s.asWhite.wins}/{s.asWhite.games} wins · as Black {s.asBlack.wins}/{s.asBlack.games}</p>}
          </div>
          <BackupCard />
        </div>
      </div>
    </section>
  );
}
