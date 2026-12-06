# Riya v0.5.0 — Phase 5 detailed guide

## Scope and decisions

This is the continuation of the Phase 4 source snapshot, not a verified live deployment. The project retains the GPL-3.0-only public-source option, Next.js App Router static export, browser-side Stockfish WASM, original Riya branding, the three board finishes, all ten standard bots, puzzle importer, and the ten variant screens. Phase 3 was skipped. No runtime dependency was added; the existing dependency lock is preserved with the application version updated to 0.5.0. No account service, database, Redis, paid membership, remote game service or WebSocket backend has been introduced.

The following design decisions are intentional for the GitHub Pages launch:

- Match Analysis supports standard chess only. Variant histories remain separate because the standard engine cannot evaluate variant rules reliably.
- An explicit Analyze button starts a bounded Stockfish search rather than running perpetual engine searches on a user's device. Each position uses the requested target depth and a 1.8-second search budget. Actual depth is shown for each engine line. Full-game grading uses one PV to reduce cost. Position analysis supports 1–5 PVs.
- Study state and scores are session/in-memory; PGN is exportable. The original game is preserved in saved game history. Report branches do not modify finished games.
- Puzzle Duel is a real-time race between tabs of the same browser profile, not internet multiplayer. Tournament tools pair and score manually entered local games. Neither is rated or protected against tampering.
- Notification records are device-local, capped at 100, and can be disabled. No remote push, email, scheduled or background notifications.
- One local event is saved at a time. Finished events may be inspected until replaced; export the standings manually if you want to retain them before starting another event.

## User walkthroughs

### Match Analysis

1. Finish a standard bot game. Select Match Analysis in the result dialog or open My games and select Analyze for a saved game. If no games exist, open Analysis and paste a PGN. An imported PGN can include a custom starting FEN. Standard games only, maximum 60,000 characters and 500 half-moves.
2. Choose a target depth (8, 12, 16, 20). On mobile, start with 8 or 12. Select Analyze full game. The report is progressively updated for each completed position and can be stopped.
3. Browse the move list, use the first/previous/next/last controls or arrow keys. The evaluation timeline is from White's perspective. White advantage is above the zero line; Black advantage is below. Graph scale is capped at ten pawns either way; checkmate is shown at the edge and explicitly labeled. The actual score remains visible.
4. The report shows accuracy and counts for both White and Black. Select a graded move for its estimate before and after the move and its suggested better move. Show better move displays the preceding position and draws an original violet arrow. Retry this position opens a separate branch without showing the answer. Play a legal move; the app indicates whether you found the suggested move. Return to original report restores the original analysis.
5. In Free analysis, play either side, browse and branch from earlier positions. Choose 1–5 position lines and Analyze position. Select a continuation to display its first move arrow. Import FEN or PGN, view the current FEN, flip the board or export PGN. Invalid imports leave the existing study intact.

### Original scoring methodology

The UCI engine's scores are from the side to move. Normalize to White's perspective, retaining mate scores. Use the full starting FEN and UCI move history in each engine request to preserve repetition context. For non-mate scores `c` in centipawns, estimated White advantage is `100 / (1 + exp(-0.00368208 * clamp(c, -2000, 2000)))`. Mate is assigned 100 or 0 for the winning/losing side; terminal draw uses 50. This is a bounded heuristic, not a calibrated probability model. The change is computed for the side that moved, not White regardless of mover. Advantage improvements have no penalty. Exact engine choice has no penalty. The estimated chance loss is measured in percentage points:

| Quality | Original symbol | Estimated loss |
| --- | --- | --- |
| Best | ✦ | Engine choice or <=1 |
| Good | ● | >1 and <=5 |
| Inaccuracy | ≈ | >5 and <=12 |
| Mistake | ◇ | >12 and <=25 |
| Blunder | × | >25 |

Per-move accuracy is `100 - loss` bounded to [0,100]; player accuracy is the arithmetic mean of graded moves. No moves means no accuracy value, not 100%. The scores can vary with depth, time budget and hardware. Do not compare them directly to other products' metrics. Engine lines show SAN for up to 12 moves, actual depth and side-to-move scores; the graph is always White perspective. Exact mate/draw endpoints are handled without engine search.

### Opening explorer

Open the explorer at any position. The application reads standard PGNs from Riya's browser-local game store, normalizes each FEN to the first four fields (board, side to move, castling, en passant), finds matching positions, counts the first following move per game and aggregates White wins/draws/Black wins. This supports transpositions where position keys are equal. No external opening database or master-game statistics are used. The result is your own sample; it may be small or empty. In free analysis, select a listed move to play it; in match mode, select a move to see its arrow.

### Puzzle Duel

1. In Puzzles > Puzzle Duel, create a room. Copy the displayed room code.
2. Open the same route in another tab/window of the **same browser profile**, with the same catalogue version, and join the room using the code. Both tabs load up to 24 distinct deterministic puzzle positions, preferring rating bands 1200–1900. The same sequence is used by both players. A smaller catalogue uses its available positions.
3. When both are ready, the host selects Start duel. A shared timestamp starts a three-second countdown and then a three-minute race. Solve as many positions as possible, with each wrong solution counting as a miss. The app advances to the next puzzle after each attempt.
4. Scores update via BroadcastChannel, with a heartbeat. Most solved wins; fewer mistakes then shorter elapsed finish time break ties. Results freeze after the deadline or final position. Closing/leaving a tab can end the race; start a new room if that happens. Results are local/unrated and cannot be used as evidence of competitive performance. No other device can join over the internet.

### Riya competitions

Choose **Riya Orchid Open** (Swiss-style) or **Riya Twilight Arena** (Arena-style). Enter 2–32 unique participant names. Set rounds (1–12) or duration (1–180 minutes). The app preserves the current event in local storage. Play the games separately (the free analysis board can be used for same-device standard play); manually enter 1–0, 0–1 or a draw. No automatic results from bot games.

- Swiss: each round pairs players by existing score, with preference for avoiding repeat opponents and balancing colours. Odd player counts receive a rotating bye, chosen among lower-ranked players with fewest byes; a bye is one point. All pending results must be entered before pairing again. Greedy pairing is not certified and may produce rematches where globally optimized pairing would not.
- Arena: pair two available players repeatedly while the event timer remains open. Prefer fewer games, fewer previous meetings and nearby score. No player may be in two pending games. No new pairings after the deadline; results for existing games may be entered. The organizer can finish the event once pending results are cleared. No streak bonuses, berserk mode or official federation rules.
- Standings: one point for win, half for draw, zero for loss. Tie-break: total opponent points (Buchholz), wins, then alphabetical name. A bye is excluded from opponent sum and played games.

### Preferences and notifications

The settings page previews Meridian (sculpted) and Onyx (geometric), both original SVGs. Board finish (Orchid Dusk, Silver Tide, Rose Canyon), light/dark and sound are stored under the existing per-site namespace. Both piece sets are applied to standard, puzzle, study and variant boards; the variant duck keeps its original neutral art. Auto-queen bypasses selection when queen promotion is available; turn it off to play underpromotion puzzles. Premoves are available for standard bot games only: queue one move during the bot turn, see the queued squares, cancel if desired. Geometric suggestions are speculative; the real controller checks legality after the bot moves. Confirm resignation applies to standard bot and variant games. Gameplay defaults can be restored without deleting game history or puzzle progress.

The bell indicates unread local activity. The inbox records standard game finishes, successful full-match analysis, completed two-player duels and finished local events. Mark all read or clear the inbox. This is not push notification support or cross-device synchronization.

## Source map

```
src/analysis/
  game.ts                 PGN/FEN import, legal replay, engine requests, reports, opening aggregation
  scoring.ts              score perspective, mate/draw, original move grades, accuracy
src/components/analysis/
  AnalysisStudio.tsx      graph, replay, position lines, retry and import UI
src/components/board/
  Board.tsx               arrow overlay, queued squares, preferences, auto-queen
  OnyxPieces.tsx          second original SVG piece set
src/game/premoves.ts      speculative geometric targets
src/lib/
  preferences.ts         persistent local gameplay preferences
  notifications.ts       bounded local inbox and events
  localDuel.ts            deterministic selection, timing and ranking rules
  tournaments.ts         local Swiss/Arena pairing, standings and validation
src/components/extras/
  Duel.tsx               two-tab room and race UI
  Tournaments.tsx        organizer and result entry UI
  Settings.tsx           preview and gameplay controls
  Notifications.tsx      unread indicator and inbox
src/app/
  analysis/page.tsx
  competitions/page.tsx
  puzzles/duel/page.tsx
  notifications/page.tsx
  settings/page.tsx
 tests/
  phase5-unit.test.ts    dependency-free scoring, local competition, preferences/inbox
  analysis-game.test.ts  actual chess.js replay, mocked engine reports, premove geometry
  phase5-browser.test.mjs  real production export and live Stockfish / browser acceptance
```

## Run and deploy

Use Node 22.15+ and npm. Extract the inner `chess-platform` folder, not the ZIP itself, into your repository. Back up your own changes. Do not delete `.git`. No dependency version changes were made for Phase 5, so use the shipped lockfile.

```sh
npm ci
npm run puzzles:sample
npm run dev
```

Open `http://localhost:3000/analysis/` to test the study studio. Samples are clearly labeled and not production data. For a full local production verification, replace samples with the full import, then run:

```sh
npm run puzzles:import
npm run verify:phase5
```

Browser acceptance needs Playwright and Chromium. The included GitHub Actions workflow installs these in an isolated tool directory and runs all four browser suites before publishing. For manual browser verification, install the tools separately as in `.github/workflows/pages.yml` and set `PLAYWRIGHT_MODULE` as documented there.

```sh
npm run test:browser
npm run test:puzzle-browser
npm run test:variant-browser
npm run test:phase5-browser
```

To deploy, push the extracted source to the same public GitHub repository used for prior phases, keeping its repository name and host stable to preserve local records. Settings > Pages > Source = GitHub Actions. Retain `ENGINE_SOURCE_URL` and `VARIANT_SOURCE_URL` variables, containing public downloadable complete corresponding source for the exact distributed engines (see SOURCE_PUBLICATION.md). Actions > Verify and deploy Riya Phase 5. The workflow builds and tests the complete site; any failed check blocks deployment. It does not auto-publish a failing build or an incomplete puzzle catalogue.

## Acceptance and unresolved work

- Offline tests cover score perspective, thresholds, bounded mate scores, deterministic puzzle sequences, clock and tie-break, Swiss byes/rematches, Arena pairing/deadline, corrupted event records, preferences and notification lifecycle.
- Full chess.js test suite, live Stockfish and ffish workers, 100,000 genuine puzzle import, complete semantic TypeScript check, Next.js build and browser acceptance need network-enabled verification. Do not claim a tested launch until CI passes. See VERIFICATION.md and the execution log.
- Verify PGN import for custom starting positions; replay and branch; exact mate and draw; legal promotion and auto-queen; mobile board size; expected engine depth and cancellation; exported PGN; original report restoration; empty and populated local opening explorer; same-tab preference updates; premoves discarded if illegal; both duel tabs synchronized; manual event pairing results and inbox activity. Clear only Riya test records in a dedicated browser profile, not an existing user's data.
- Phase 3 online accounts, global ratings, server authority, remote Duel and online tournament automation remain deferred. Full Fairy-Stockfish variant search, exact Duck/Fog conformance and genuine puzzle dataset import remain prior-phase limitations. Phase 6 and 7 not started.
