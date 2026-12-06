import { getDb } from "@/lib/db";
import { readGuestId } from "@/lib/guest";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = getDb();
  if (!db) return new Response("No database is configured.", { status: 503 });

  const guestId = await readGuestId();
  try {
    const game = await db.game.findUnique({ where: { id }, select: { pgn: true, guestId: true, createdAt: true, botId: true } });
    // Until accounts exist, a game is only downloadable by the browser that played it.
    if (!game || !guestId || game.guestId !== guestId) return new Response("Game not found.", { status: 404 });
    const name = `${game.botId ?? "game"}-${game.createdAt.toISOString().slice(0, 10)}-${id.slice(-6)}.pgn`;
    return new Response(game.pgn, {
      headers: {
        "Content-Type": "application/x-chess-pgn; charset=utf-8",
        "Content-Disposition": `attachment; filename="${name}"`,
      },
    });
  } catch (err) {
    console.error("[api/games/pgn] read failed", err);
    return new Response("The database is unavailable right now.", { status: 503 });
  }
}
