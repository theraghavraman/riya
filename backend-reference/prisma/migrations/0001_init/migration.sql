-- CreateEnum
CREATE TYPE "GameMode" AS ENUM ('BOT', 'ONLINE');

-- CreateTable
CREATE TABLE "games" (
    "id" TEXT NOT NULL,
    "mode" "GameMode" NOT NULL DEFAULT 'BOT',
    "guest_id" TEXT,
    "user_id" TEXT,
    "variant" TEXT NOT NULL DEFAULT 'standard',
    "bot_id" TEXT,
    "bot_level" INTEGER,
    "player_color" TEXT,
    "time_control" TEXT,
    "result" TEXT NOT NULL,
    "termination" TEXT NOT NULL,
    "pgn" TEXT NOT NULL,
    "final_fen" TEXT NOT NULL,
    "ply_count" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "games_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "games_guest_id_created_at_idx" ON "games"("guest_id", "created_at");

-- CreateIndex
CREATE INDEX "games_user_id_created_at_idx" ON "games"("user_id", "created_at");
