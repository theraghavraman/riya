-- CreateEnum
CREATE TYPE "PuzzleMode" AS ENUM ('RATED', 'THEME', 'DAILY', 'SPRINT', 'REPLAY');

-- CreateEnum
CREATE TYPE "SprintMode" AS ENUM ('THREE_MIN', 'FIVE_MIN', 'SURVIVAL');

-- CreateTable
CREATE TABLE "puzzles" (
    "id" TEXT NOT NULL,
    "fen" TEXT NOT NULL,
    "moves" TEXT NOT NULL,
    "rating" INTEGER NOT NULL,
    "rating_dev" INTEGER NOT NULL,
    "popularity" INTEGER NOT NULL,
    "nb_plays" INTEGER NOT NULL,
    "themes" TEXT[],
    "opening_tags" TEXT[],
    "rand" DOUBLE PRECISION NOT NULL DEFAULT random(),
    "source" TEXT NOT NULL DEFAULT 'lichess',

    CONSTRAINT "puzzles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "puzzle_ratings" (
    "guest_id" TEXT NOT NULL,
    "rating" DOUBLE PRECISION NOT NULL DEFAULT 1500,
    "rd" DOUBLE PRECISION NOT NULL DEFAULT 350,
    "volatility" DOUBLE PRECISION NOT NULL DEFAULT 0.06,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "puzzle_ratings_pkey" PRIMARY KEY ("guest_id")
);

-- CreateTable
CREATE TABLE "puzzle_attempts" (
    "id" TEXT NOT NULL,
    "guest_id" TEXT NOT NULL,
    "puzzle_id" TEXT NOT NULL,
    "mode" "PuzzleMode" NOT NULL,
    "solved" BOOLEAN NOT NULL,
    "rated" BOOLEAN NOT NULL DEFAULT false,
    "rating_before" DOUBLE PRECISION,
    "rating_after" DOUBLE PRECISION,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "puzzle_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "daily_puzzles" (
    "day" DATE NOT NULL,
    "puzzle_id" TEXT NOT NULL,

    CONSTRAINT "daily_puzzles_pkey" PRIMARY KEY ("day")
);

-- CreateTable
CREATE TABLE "sprint_runs" (
    "id" TEXT NOT NULL,
    "guest_id" TEXT NOT NULL,
    "mode" "SprintMode" NOT NULL,
    "puzzle_ids" TEXT[],
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "duration_ms" INTEGER,
    "next_index" INTEGER NOT NULL DEFAULT 0,
    "score" INTEGER NOT NULL DEFAULT 0,
    "mistakes" INTEGER NOT NULL DEFAULT 0,
    "finished_at" TIMESTAMP(3),
    "player_name" TEXT,

    CONSTRAINT "sprint_runs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "puzzles_rating_rand_idx" ON "puzzles"("rating", "rand");

-- CreateIndex
CREATE INDEX "puzzles_themes_idx" ON "puzzles" USING GIN ("themes");

-- CreateIndex
CREATE INDEX "puzzle_attempts_guest_id_created_at_idx" ON "puzzle_attempts"("guest_id", "created_at");

-- CreateIndex
CREATE INDEX "puzzle_attempts_guest_id_puzzle_id_idx" ON "puzzle_attempts"("guest_id", "puzzle_id");

-- CreateIndex
CREATE INDEX "sprint_runs_mode_score_idx" ON "sprint_runs"("mode", "score");

-- CreateIndex
CREATE INDEX "sprint_runs_guest_id_started_at_idx" ON "sprint_runs"("guest_id", "started_at");

-- AddForeignKey
ALTER TABLE "puzzle_attempts" ADD CONSTRAINT "puzzle_attempts_puzzle_id_fkey" FOREIGN KEY ("puzzle_id") REFERENCES "puzzles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_puzzles" ADD CONSTRAINT "daily_puzzles_puzzle_id_fkey" FOREIGN KEY ("puzzle_id") REFERENCES "puzzles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
