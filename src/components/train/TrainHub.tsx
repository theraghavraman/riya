"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { bestScore, loadCoordRecords } from "@/lib/coordinates";
import { ENDGAME_DRILLS, loadEndgameProgress } from "@/lib/endgames";
import { allLines, isDue, loadOpeningProgress, MASTERED_BOX, OPENING_LINES } from "@/lib/openings";
import { LESSONS } from "@/lib/lessons";
import { TRAINING_EVENT } from "@/lib/trainingStore";
import { loadActivity, summarizeActivity, type ActivitySummary } from "@/lib/activity";
import { loadLocalGames } from "@/lib/localGames";
import { bestKnightRecord, KNIGHT_ROUND, loadKnightRecords } from "@/lib/knightRoutes";
import { readProgress } from "@/lib/puzzleProgress";
import { TrainNav } from "./TrainNav";

const EMPTY_ACTIVITY: ActivitySummary = { streak: 0, best: 0, activeToday: false, days: Array.from({ length: 14 }, (_, i) => ({ day: `d${i}`, count: 0 })) };

interface Summary { knight: string; coords: number; due: number; mastered: number; stars: number; activity: ActivitySummary }

function readSummary(): Summary {
  const now = new Date();
  const openings = loadOpeningProgress();
  const stamps: string[] = readProgress().attempts.map(a => a.at);
  try { stamps.push(...loadLocalGames().map(g => g.createdAt)); } catch { /* unreadable history counts as none */ }
  return {
    activity: summarizeActivity(loadActivity(), stamps, now),
    knight: (b => (b ? `${b.perfect}/${KNIGHT_ROUND}` : ""))(bestKnightRecord(loadKnightRecords())),
    coords: bestScore(loadCoordRecords()),
    due: allLines().filter(l => openings[l.id] && isDue(openings[l.id], now)).length,
    mastered: Object.values(openings).filter(p => p.box >= MASTERED_BOX).length,
    stars: Object.values(loadEndgameProgress()).reduce((s, r) => s + r.stars, 0),
  };
}

export function TrainHub() {
  const [s, setS] = useState<Summary | null>(null);
  useEffect(() => {
    const refresh = () => setS(readSummary());
    refresh();
    window.addEventListener(TRAINING_EVENT, refresh);
    window.addEventListener("pageshow", refresh);
    return () => { window.removeEventListener(TRAINING_EVENT, refresh); window.removeEventListener("pageshow", refresh); };
  }, []);
  const cards = [
    { href: "/learn/", tag: `${LESSONS.length} lessons`, title: "Learn chess", desc: "New to chess? Start here: how the pieces move, check, checkmate and your first tactics.", stat: "", icon: "♙" },
    { href: "/train/coordinates/", tag: "30-second rounds", title: "Coordinates", desc: "Find or name squares against the clock, from White's side or Black's.", stat: s ? `Best: ${s.coords}` : "", icon: "e4" },
    { href: "/train/knight/", tag: "10 routes", title: "Knight routes", desc: "Hop a knight to the target in the fewest moves. The pattern behind every fork.", stat: s?.knight ? `Best: ${s.knight}` : "", icon: "♘" },
    { href: "/train/openings/", tag: `${OPENING_LINES.length} main lines`, title: "Opening trainer", desc: "Learn lines with arrows, then recall them with spaced repetition.", stat: s ? (s.due ? `${s.due} due for review` : `${s.mastered} mastered`) : "", icon: "1." },
    { href: "/train/endgames/", tag: `${ENDGAME_DRILLS.length} drills`, title: "Endgame drills", desc: "Basic mates, pawn endings, Lucena and Philidor against a perfect defender.", stat: s ? `★ ${s.stars} / ${ENDGAME_DRILLS.length * 3}` : "", icon: "♔" },
    { href: "/train/editor/", tag: "Set up anything", title: "Board editor", desc: "Build a position, then analyse it or play it out against the engine.", stat: "", icon: "✎" },
    { href: "/profile/", tag: "Stats & badges", title: "Profile", desc: "Your record against each bot, streaks, achievements and a full backup.", stat: "", icon: "★" },
  ];
  return (
    <section className="pt-5 lg:pt-8">
      <TrainNav />
      <header className="mt-6">
        <p className="riya-eyebrow">Riya / Train</p>
        <h1 className="type-display mt-2 text-4xl sm:text-5xl">Practise with purpose.</h1>
        <p className="mt-3 max-w-2xl text-muted">Short, focused drills for the skills that decide games: seeing the board, knowing your openings and converting won endings.</p>
      </header>
      {/* Rendered from the start (empty until records load) so the cards below never jump. */}
      <Streak a={s?.activity ?? EMPTY_ACTIVITY} />
      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map(c => (
          <Link key={c.href} href={c.href} prefetch={false} className="riya-card group transition hover:-translate-y-0.5 hover:border-brass">
            <div className="flex items-center justify-between">
              <span aria-hidden="true" className="type-wide grid size-14 place-items-center rounded-2xl bg-surface-2 text-xl text-brass">{c.icon}</span>
              {c.stat && <span className="type-clock text-sm text-muted">{c.stat}</span>}
            </div>
            <p className="riya-eyebrow mt-5">{c.tag}</p>
            <h2 className="type-wide mt-1 text-xl">{c.title}</h2>
            <p className="mt-2 text-sm text-muted">{c.desc}</p>
            <span className="mt-4 block text-sm font-semibold text-brass">Start <span aria-hidden="true">→</span></span>
          </Link>
        ))}
      </div>
    </section>
  );
}

function Streak({ a }: { a: ActivitySummary }) {
  const max = Math.max(1, ...a.days.map(d => d.count));
  const label = (d: string) => (/^\d{4}-/.test(d) ? new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }) : "—");
  return (
    <div className="riya-card mt-6 flex flex-wrap items-center justify-between gap-4">
      <div>
        <p className="riya-eyebrow">Practice streak</p>
        <p className="mt-1"><span className="type-display text-4xl">{a.streak}</span> <span className="text-muted">day{a.streak === 1 ? "" : "s"}{a.best > a.streak ? ` · best ${a.best}` : ""}</span></p>
        <p className="text-sm text-muted">{a.activeToday ? "You've practised today. Nice." : a.streak ? "Practise today to keep it going." : "Play, solve or train today to start one."}</p>
      </div>
      <ol className="flex items-end gap-1" aria-label="Activity over the last 14 days">
        {a.days.map((d, i) => (
          <li key={d.day} title={`${label(d.day)}: ${d.count} session${d.count === 1 ? "" : "s"}`} className="flex flex-col items-center gap-1">
            <span className={`block w-4 rounded-sm sm:w-5 ${d.count ? "bg-brass" : "bg-surface-2"}`} style={{ height: 14 + Math.round((d.count / max) * 26), opacity: d.count ? 0.45 + 0.55 * (d.count / max) : 1 }} />
            <span className="sr-only">{label(d.day)}: {d.count}</span>
            {(i === 0 || i === a.days.length - 1) && <span aria-hidden="true" className="text-[10px] text-muted">{i === a.days.length - 1 ? "today" : "2 wk"}</span>}
          </li>
        ))}
      </ol>
    </div>
  );
}
