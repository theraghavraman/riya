"use client";
import { HERE } from "@/lib/appShell";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { BotAvatar } from "@/components/bots/BotAvatar";
import { TERMINATION_TEXT } from "@/game/rules";
import { BOTS, getBot } from "@/lib/bots";
import { filterGames, NO_FILTERS, openingOfPgn, type GameFilters } from "@/lib/insights";
import { loadReviewSummaries, REVIEW_SUMMARIES_KEY, type ReviewSummary } from "@/lib/reviewSummaries";
import { downloadPgn } from "@/lib/pgn";
import { loadLocalGames, LOCAL_GAMES_KEY, type LocalGame as Row } from "@/lib/localGames";
import { FRIEND_GAMES_KEY, loadFriendGames, type FriendGame } from "@/lib/friendGames";
import { TERMINATION_TEXT as ONLINE_TERMINATION_TEXT } from "@/online/game";
import { storageKey } from "@/lib/sitePaths";
import { useRouter } from "next/navigation";

function outcomeFor(row: Pick<Row, "result" | "playerColor">): { label: string; tone: string } {
  if (row.result === "1/2-1/2") return { label: "Draw", tone: "text-muted" };
  const won = (row.result === "1-0") === (row.playerColor === "w");
  return won ? { label: "Won", tone: "text-ok" } : { label: "Lost", tone: "text-danger" };
}

function clockLabel(tc: string | null) {
  if (!tc) return "No clock";
  const [initial, inc] = tc.split("+").map(Number);
  return `${Math.round(initial / 60)} + ${inc}`;
}

export function GamesHistory() {
  const [data, setData] = useState<{rows: Row[]} | {error: string} | null>(null);
  const [friends, setFriends] = useState<FriendGame[]>([]);
  const [summaries, setSummaries] = useState<Record<string, ReviewSummary>>({});
  const [filters, setFilters] = useState<GameFilters>(NO_FILTERS);
  useEffect(() => {
    const refresh = () => {
      try { setSummaries(loadReviewSummaries()); } catch { setSummaries({}); }
      try { setData({ rows: loadLocalGames() }); }
      catch (err) { setData({ error: err instanceof Error ? err.message : "Unable to read game history." }); }
      try { setFriends(loadFriendGames()); } catch { setFriends([]); }
    };
    refresh();
    const onStorage = (e: StorageEvent) => { if (e.key === LOCAL_GAMES_KEY || e.key === FRIEND_GAMES_KEY || e.key === REVIEW_SUMMARIES_KEY || e.key === null) refresh(); };
    window.addEventListener("storage", onStorage);
    window.addEventListener("pageshow", refresh);
    return () => { window.removeEventListener("storage", onStorage); window.removeEventListener("pageshow", refresh); };
  }, []);

  const rows = data && "rows" in data ? data.rows : null;
  const opening = useMemo(() => (row: Row) => summaries[row.id]?.opening ?? openingOfPgn(row.pgn), [summaries]);
  const shown = useMemo(() => (rows ? filterGames(rows, filters, opening) : []), [rows, filters, opening]);
  const botsPlayed = useMemo(() => BOTS.filter(b => rows?.some(r => r.botId === b.id)), [rows]);
  const filtered = filters.result !== "all" || filters.color !== "all" || filters.botId !== "all" || filters.query.trim() !== "";

  return (
    <div className="pt-6 lg:pt-10">
      <h1 className="type-display text-[clamp(2rem,4.5vw,3rem)]">My games</h1>
      <p className="mt-2 text-muted">Games are stored only {HERE} and are not synced. Download your PGNs to keep a backup; clearing site data can delete your history. See your statistics, achievements and a full backup on your <Link href="/profile/" className="font-semibold text-brass underline">profile</Link>.</p>

      {data === null ? (
        <p role="status" className="mt-8 text-muted">Loading your games...</p>
      ) : "error" in data ? (
        <p role="alert" className="mt-8 rounded-lg border border-danger/40 bg-danger/10 p-4 text-sm">
          {data.error}
        </p>
      ) : data.rows.length === 0 && friends.length === 0 ? (
        <div className="mt-8 rounded-xl border border-dashed border-line p-8 text-center">
          <p className="font-medium">No saved games yet.</p>
          <p className="mt-1 text-sm text-muted">Finish a game against a bot or a friend and it appears here.</p>
          <Link href="/play/bot" className="mt-4 inline-flex min-h-11 items-center rounded-md bg-brass px-5 font-semibold text-on-brass hover:bg-brass-hover">
            Play a bot
          </Link>
        </div>
      ) : (
        <>
        {data.rows.length > 0 && <div className="mt-8 flex flex-wrap items-end gap-3" role="search" aria-label="Filter your bot games">
          <label className="text-sm">Result
            <select className="riya-input mt-1 block !w-auto min-w-[8rem]" value={filters.result} onChange={e => setFilters(f => ({ ...f, result: e.target.value as GameFilters["result"] }))}>
              <option value="all">All</option><option value="win">Won</option><option value="draw">Drawn</option><option value="loss">Lost</option>
            </select>
          </label>
          <label className="text-sm">Your colour
            <select className="riya-input mt-1 block !w-auto min-w-[8rem]" value={filters.color} onChange={e => setFilters(f => ({ ...f, color: e.target.value as GameFilters["color"] }))}>
              <option value="all">Either</option><option value="w">White</option><option value="b">Black</option>
            </select>
          </label>
          <label className="text-sm">Opponent
            <select className="riya-input mt-1 block !w-auto min-w-[8rem]" value={filters.botId} onChange={e => setFilters(f => ({ ...f, botId: e.target.value }))}>
              <option value="all">Any bot</option>{botsPlayed.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </label>
          <label className="min-w-[12rem] flex-1 text-sm">Opening
            <input type="search" className="riya-input mt-1 block w-full" placeholder="e.g. Sicilian" value={filters.query} onChange={e => setFilters(f => ({ ...f, query: e.target.value }))} />
          </label>
          <p className="pb-2 text-sm text-muted" aria-live="polite" data-testid="games-count">{filtered ? `${shown.length} of ${data.rows.length} games` : `${data.rows.length} game${data.rows.length === 1 ? "" : "s"}`}
            {filtered && <>{" "}<button type="button" className="ml-1 font-semibold text-brass underline" onClick={() => setFilters(NO_FILTERS)}>Clear</button></>}</p>
        </div>}
        {data.rows.length > 0 && <div className="mt-3 overflow-x-auto rounded-xl border border-line bg-surface" tabIndex={0} role="region" aria-label="Bot games">
          <table className="w-full min-w-[48rem] text-left text-sm" data-testid="bot-games-table">
            <thead className="border-b border-line text-muted">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">Opponent</th>
                <th scope="col" className="px-4 py-3 font-medium">Result</th>
                <th scope="col" className="px-4 py-3 font-medium">Opening</th>
                <th scope="col" className="px-4 py-3 font-medium">Accuracy</th>
                <th scope="col" className="px-4 py-3 font-medium">Moves</th>
                <th scope="col" className="px-4 py-3 font-medium">Clock</th>
                <th scope="col" className="px-4 py-3 font-medium">Date</th>
                <th scope="col" className="px-4 py-3 font-medium"><span className="sr-only">Download</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {shown.length === 0 && <tr><td colSpan={8} className="px-4 py-6 text-center text-muted">No games match these filters.</td></tr>}
              {shown.map((row) => {
                const acc = summaries[row.id]?.[row.playerColor];
                const bot = getBot(row.botId);
                const o = outcomeFor(row);
                return (
                  <tr key={row.id}>
                    <td className="px-4 py-3">
                      <span className="flex items-center gap-3">
                        {bot && <BotAvatar bot={bot} size="sm" />}
                        <span>
                          <span className="block font-semibold">{bot?.name ?? "Bot"}</span>
                          <span className="block text-muted">You played {row.playerColor === "w" ? "White" : "Black"}</span>
                        </span>
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`font-semibold ${o.tone}`}>{o.label}</span>{" "}
                      <span className="text-muted">{TERMINATION_TEXT[row.termination] ?? ""}</span>
                    </td>
                    <td className="max-w-[14rem] truncate px-4 py-3" title={opening(row) ?? undefined}>{opening(row) ?? <span className="text-muted">—</span>}</td>
                    <td className="px-4 py-3 tabular-nums" data-testid="accuracy-cell">{typeof acc === "number" ? <span className={`rounded px-1.5 py-0.5 font-semibold ${acc >= 80 ? "bg-ok/15" : acc >= 60 ? "bg-surface-2" : "bg-danger/10"}`}>{acc.toFixed(1)}</span> : <span className="text-muted">—</span>}</td>
                    <td className="px-4 py-3 tabular-nums">{Math.ceil(row.plyCount / 2)}</td>
                    <td className="px-4 py-3">{clockLabel(row.timeControl)}</td>
                    <td className="px-4 py-3 text-muted">
                      {new Date(row.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link href={`/analysis/?game=${row.id}`} className="mr-3 font-semibold text-brass underline">Analyze</Link>
                      <button type="button" onClick={() => downloadPgn(row.pgn, `${row.botId}-${row.id}`)} className="font-semibold text-ink underline underline-offset-2 hover:text-brass">
                        PGN
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>}
        {friends.length > 0 && <FriendGamesTable rows={friends} />}
        </>
      )}
    </div>
  );
}

function FriendGamesTable({ rows }: { rows: FriendGame[] }) {
  const router = useRouter();
  function analyze(pgn: string) {
    try { sessionStorage.setItem(storageKey("analysis-import"), pgn); router.push("/analysis/"); } catch { /* storage blocked: PGN download still works */ }
  }
  return (
    <section aria-labelledby="friend-games" className="mt-10">
      <h2 id="friend-games" className="type-wide text-xl">Games with friends</h2>
      <div className="mt-3 overflow-x-auto rounded-xl border border-line bg-surface" tabIndex={0} role="region" aria-label="Games with friends">
        <table className="w-full min-w-[40rem] text-left text-sm">
          <thead className="border-b border-line text-muted">
            <tr>
              <th scope="col" className="px-4 py-3 font-medium">Opponent</th>
              <th scope="col" className="px-4 py-3 font-medium">Result</th>
              <th scope="col" className="px-4 py-3 font-medium">Moves</th>
              <th scope="col" className="px-4 py-3 font-medium">Clock</th>
              <th scope="col" className="px-4 py-3 font-medium">Date</th>
              <th scope="col" className="px-4 py-3 font-medium"><span className="sr-only">Download</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((row) => {
              const o = outcomeFor(row);
              return (
                <tr key={row.id}>
                  <td className="px-4 py-3">
                    <span className="block font-semibold">{row.opponent}</span>
                    <span className="block text-muted">You played {row.playerColor === "w" ? "White" : "Black"}</span>
                  </td>
                  <td className="px-4 py-3"><span className={`font-semibold ${o.tone}`}>{o.label}</span> <span className="text-muted">{ONLINE_TERMINATION_TEXT[row.termination] ?? ""}</span></td>
                  <td className="px-4 py-3 tabular-nums">{Math.ceil(row.plyCount / 2)}</td>
                  <td className="px-4 py-3">{clockLabel(row.timeControl)}</td>
                  <td className="px-4 py-3 text-muted">{new Date(row.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</td>
                  <td className="px-4 py-3 text-right">
                    <button type="button" onClick={() => analyze(row.pgn)} className="mr-3 font-semibold text-brass underline">Analyze</button>
                    <button type="button" onClick={() => downloadPgn(row.pgn, `friend-${row.id}`)} className="font-semibold text-ink underline underline-offset-2 hover:text-brass">PGN</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
