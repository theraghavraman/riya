# Riya v0.8.0 — Phase 8: Train

**Status:** Source implementation delivered and verified locally (see §5). Builds on v0.7.1; every earlier game mode, the local storage namespace, CSP/PWA launch gates and the GPL-3.0-only licence are unchanged.

## 1. What's new

### Train section (`/train/`, new **Train** item in the main menu)

| Route | Feature |
|---|---|
| `/train/` | Hub with a **practice streak** (current/best run of days, 14-day activity bars) and the best score from each drill. |
| `/train/coordinates/` | **Coordinate trainer.** 30-second rounds. *Find the square* (click it) or *Name the square* (pick from four close look-alikes, including the square mirrored across the board). Play from White's or Black's side; type squares on the keyboard (`e`, `4`) or press `1`–`4` for choices. Personal bests and recent rounds are saved. |
| `/train/knight/` | **Knight routes.** Ten routes per round that get longer (2 → 5 hops). Scores shortest routes and time; optional "show possible hops" for beginners. |
| `/train/openings/` | **Opening trainer.** 13 main lines (6 as White, 7 as Black): Italian, Ruy Lopez, Scotch, QGD, London, English, Najdorf, French Advance, Caro-Kann, Scandinavian, King's Indian, Nimzo-Indian, Slav. *Learn* mode shows arrows; *Practice* is from memory with a two-step hint (piece, then move). Runs feed a **Leitner spaced-repetition schedule** (review after 0/1/3/7/14/30 days); "Review due" picks the most overdue line. Works on 2D and 3D boards. |
| `/train/endgames/` | **Endgame drills** against Stockfish at full strength: K+Q, K+R, two rooks, two bishops and B+N mates; three king-and-pawn endings (including a defence); Lucena and Philidor. Goals are *checkmate*, *promote and stay winning* (engine-verified) or *hold the draw for N moves* (engine-verified). Stalemate, repetition and the move limit are caught. Hint (engine arrow), takeback, restart, technique tips and 1–3 stars per drill against par. `?drill=<id>` opens a drill; `?fen=<FEN>` plays any legal position. |
| `/train/editor/` | **Board editor.** Piece palette, eraser, side to move, castling rights (only those the pieces allow), start/kings-only/flip/swap colours, FEN in and out, plain-language legality checks (king count, pawns on back ranks, adjacent kings, side not to move in check, piece and pawn limits). Hands off to **Analyse** (`/analysis/?fen=`) or **Play vs engine**. |
| `/profile/` | **Profile.** Bot-game record (W/D/L, score, streaks, strongest bot beaten, fastest mate, record per bot, White vs Black), puzzle summary and **22 achievements** across games, puzzles and training — all recomputed from existing local records. **Full backup and restore** of everything Riya keeps in this browser as one JSON file (invite secrets of online tables and live duel state are excluded). |

### Playing against bots

- **Typed moves.** A move box under the status line accepts SAN (`Nf3`, `exd5`, `O-O`/`0-0`, `e8=Q`, `e8` → queen), coordinates (`g1f3`, `e2-e4`, `e7e8n`) and forgiving lower case (`nf3`; `bxc3` is the b-pawn, as in standard notation). Ambiguous input gets a specific prompt (`Nd2 is ambiguous: Nbd2 or Nfd2?`).
- **Blindfold.** Hides the pieces on the 2D or 3D board while the game runs; the move list stays. Combine with typed moves for real blindfold practice. Pieces come back automatically when the game ends.

### Smaller changes

- `/analysis/?fen=<FEN>` opens a position directly.
- Shared `Board` accepts `hidePieces`.
- Home page gains Train and Profile cards; footer links "Profile and backup"; My games links to the profile; About and Privacy pages describe training data and backups.

## 2. Data

All new data is local, under the existing `chess-platform:<base>:` namespace, validated on read (invalid entries are dropped, never thrown):

| Key | Contents |
|---|---|
| `coordinate-records-v1` | Last 100 coordinate rounds |
| `knight-routes-v1` | Last 50 knight rounds |
| `opening-progress-v1` | Leitner box, reps, clean runs, last/next review per line |
| `endgame-progress-v1` | Best stars, fewest moves, solves per drill |
| `activity-v1` | Practice sessions per local day (last 400 days) |

No earlier key changed shape. Backups contain these plus games, puzzle progress, settings, events and notices.

## 3. New code

- Logic (pure, unit-tested): `src/lib/coordinates.ts`, `knightRoutes.ts`, `openings.ts`, `endgames.ts`, `positionEditor.ts`, `achievements.ts`, `activity.ts`, `backup.ts`, `trainingStore.ts`, `src/game/typedMove.ts`.
- UI: `src/components/train/*` (FlatBoard, TrainNav, TrainHub, CoordinateTrainer, KnightRoutes, OpeningTrainer, EndgameTrainer, PositionEditor, Profile), `src/components/game/TypedMove.tsx`.
- Routes: `src/app/train/**`, `src/app/profile/` (`profile/` is a private, noindex route like `games/`).

## 4. Tests

| Command | What it covers |
|---|---|
| `npm run test:training` (also part of `npm test`) | 14 tests: coordinate rounds/choices/records, all opening lines legal, drill flow and Leitner schedule, endgame status (mate, stalemate, promotion, move limit, verification), stars, editor FEN round-trip and legality, profile stats and achievements, typed-move parsing, streaks, knight distances. |
| `npm run test:engine` | Adds `tests/endgame-engine.test.ts`: the installed Stockfish confirms every winning drill is winning and every drawing drill is level. |
| `npm run test:train-browser` | Real browser, production build: coordinates (controlled clock), knight routes (all ten shortest), opening line with a rejected move, endgames vs the real engine (move, takeback, hint, custom mate-in-one, bad link), editor → analysis hand-off, profile backup download + restore, typed moves and blindfold in a bot game, 360 px layouts. |

`scripts/check-launch.mjs` and `check-export.mjs` now include the 7 new routes (37 route documents). The Pages workflow runs `test:train-browser` after the Phase 7 suite.

## 5. Verification in this environment

Passed: `typecheck`, `npm test` (52 tests), `test:storage`, `test:packaging`, `test:pages`, `test:engine`, `test:puzzles` (sample data), `test:phase5/6/7-unit`, `test:variant-unit`, `build`, `test:export`, `test:launch-export`, `audit:production`, and the browser suites `test:browser`, `test:phase5-browser`, `test:phase6-browser`, `test:phase7-browser`, `test:variant-browser`, `test:online-browser` (built with the test relay) and the new `test:train-browser`.

Not run here: `puzzles:verify` and `test:puzzle-browser` require the full 100,000-puzzle import (network access to the puzzle source); the CI workflow runs both. `test:phase5-browser` timed out once on the lazy 2D board and passed on rerun.
