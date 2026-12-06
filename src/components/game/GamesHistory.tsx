"use client";
import { HERE } from "@/lib/appShell";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BotAvatar } from "@/components/bots/BotAvatar";
import { TERMINATION_TEXT } from "@/game/rules";
import { getBot } from "@/lib/bots";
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
  useEffect(() => {
    const refresh = () => {
      try { setData({ rows: loadLocalGames() }); }
      catch (err) { setData({ error: err instanceof Error ? err.message : "Unable to read game history." }); }
      try { setFriends(loadFriendGames()); } catch { setFriends([]); }
    };
    refresh();
    const onStorage = (e: StorageEvent) => { if (e.key === LOCAL_GAMES_KEY || e.key === FRIEND_GAMES_KEY || e.key === null) refresh(); };
    window.addEventListener("storage", onStorage);
    window.addEventListener("pageshow", refresh);
    return () => { window.removeEventListener("storage", onStorage); window.removeEventListener("pageshow", refresh); };
  }, []);

  return (
    <div className="pt-6 lg:pt-10">
      <h1 className="type-display text-[clamp(2rem,4.5vw,3rem)]">My games</h1>
      <p className="mt-2 text-muted">Games are stored only {HERE} and are not synced. Download your PGNs to keep a backup; clearing site data can delete your history.</p>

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
        {data.rows.length > 0 && <div className="mt-8 overflow-x-auto rounded-xl border border-line bg-surface">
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
              {data.rows.map((row) => {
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
      <div className="mt-3 overflow-x-auto rounded-xl border border-line bg-surface">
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
