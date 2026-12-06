import type { Metadata } from "next";
import Link from "next/link";
import { BotAvatar } from "@/components/bots/BotAvatar";
import { TERMINATION_TEXT, type Termination } from "@/game/rules";
import { getBot } from "@/lib/bots";
import { getDb } from "@/lib/db";
import { readGuestId } from "@/lib/guest";

export const metadata: Metadata = { title: "My games" };
export const dynamic = "force-dynamic";

type Row = {
  id: string;
  botId: string | null;
  playerColor: string | null;
  timeControl: string | null;
  result: string;
  termination: string;
  plyCount: number;
  createdAt: Date;
};

async function loadGames(): Promise<{ rows: Row[] } | { error: string }> {
  const db = getDb();
  if (!db) return { error: "No database is configured. Set DATABASE_URL in .env and run the migrations (see README)." };
  const guestId = await readGuestId();
  if (!guestId) return { rows: [] };
  try {
    const rows = await db.game.findMany({
      where: { guestId },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: { id: true, botId: true, playerColor: true, timeControl: true, result: true, termination: true, plyCount: true, createdAt: true },
    });
    return { rows };
  } catch (err) {
    console.error("[games] load failed", err);
    return { error: "Can't reach the database. Check that Postgres is running and DATABASE_URL is correct." };
  }
}

function outcomeFor(row: Row): { label: string; tone: string } {
  if (row.result === "1/2-1/2") return { label: "Draw", tone: "text-muted" };
  const won = (row.result === "1-0") === (row.playerColor === "w");
  return won ? { label: "Won", tone: "text-ok" } : { label: "Lost", tone: "text-danger" };
}

function clockLabel(tc: string | null) {
  if (!tc) return "No clock";
  const [initial, inc] = tc.split("+").map(Number);
  return `${Math.round(initial / 60)} + ${inc}`;
}

export default async function GamesPage() {
  const data = await loadGames();

  return (
    <div className="pt-6 lg:pt-10">
      <h1 className="type-display text-[clamp(2rem,4.5vw,3rem)]">My games</h1>
      <p className="mt-2 text-muted">Games you finish against bots in this browser. Accounts arrive later and will keep them across devices.</p>

      {"error" in data ? (
        <p role="alert" className="mt-8 rounded-lg border border-danger/40 bg-danger/10 p-4 text-sm">
          {data.error}
        </p>
      ) : data.rows.length === 0 ? (
        <div className="mt-8 rounded-xl border border-dashed border-line p-8 text-center">
          <p className="font-medium">No saved games yet.</p>
          <p className="mt-1 text-sm text-muted">Finish a game against any bot and it appears here.</p>
          <Link href="/play/bot" className="mt-4 inline-flex min-h-11 items-center rounded-md bg-brass px-5 font-semibold text-on-brass hover:bg-brass-hover">
            Play a bot
          </Link>
        </div>
      ) : (
        <div className="mt-8 overflow-x-auto rounded-xl border border-line bg-surface">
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
                      <span className="text-muted">{TERMINATION_TEXT[row.termination as Termination] ?? ""}</span>
                    </td>
                    <td className="px-4 py-3 tabular-nums">{Math.ceil(row.plyCount / 2)}</td>
                    <td className="px-4 py-3">{clockLabel(row.timeControl)}</td>
                    <td className="px-4 py-3 text-muted">
                      {row.createdAt.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <a href={`/api/games/${row.id}/pgn`} className="font-semibold text-ink underline underline-offset-2 hover:text-brass">
                        PGN
                      </a>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
