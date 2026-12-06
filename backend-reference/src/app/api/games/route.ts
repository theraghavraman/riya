import { NextResponse } from "next/server";
import { z } from "zod";
import { TERMINATIONS } from "@/game/rules";
import { validateFinishedGame } from "@/game/validateSavedGame";
import { getBot } from "@/lib/bots";
import { getDb } from "@/lib/db";
import { ensureGuestId } from "@/lib/guest";

const SaveGameBody = z.object({
  clientGameId: z.uuid(),
  pgn: z.string().min(1).max(60_000),
  botId: z.string().max(40),
  playerColor: z.enum(["w", "b"]),
  timeControl: z.string().regex(/^\d{1,5}\+\d{1,3}$/).nullable(),
  result: z.enum(["1-0", "0-1", "1/2-1/2"]),
  termination: z.enum(TERMINATIONS),
});

export async function POST(request: Request) {
  const parsed = SaveGameBody.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "The game data was incomplete or malformed." }, { status: 400 });
  }
  const body = parsed.data;
  const bot = getBot(body.botId);
  if (!bot) return NextResponse.json({ error: "Unknown bot." }, { status: 400 });

  let chess;
  try {
    chess = validateFinishedGame(body);
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Invalid game." }, { status: 400 });
  }

  const db = getDb();
  if (!db) {
    return NextResponse.json({ error: "no database is configured (set DATABASE_URL)." }, { status: 503 });
  }

  try {
    const guestId = await ensureGuestId();
    const game = await db.game.upsert({
      where: { id: body.clientGameId, guestId },
      update: {},
      create: {
        id: body.clientGameId,
        mode: "BOT",
        guestId,
        botId: bot.id,
        botLevel: bot.level,
        playerColor: body.playerColor,
        timeControl: body.timeControl,
        result: body.result,
        termination: body.termination,
        // Store the PGN as re-serialised from the verified moves, not the raw upload.
        pgn: `${chess.pgn({ maxWidth: 80 })}\n`,
        finalFen: chess.fen(),
        plyCount: chess.history().length,
      },
      select: { id: true },
    });
    return NextResponse.json({ id: game.id }, { status: 201 });
  } catch (err) {
    console.error("[api/games] save failed", err);
    return NextResponse.json({ error: "the database is unavailable right now." }, { status: 503 });
  }
}
