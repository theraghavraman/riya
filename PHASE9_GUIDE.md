# Riya v0.9.0 — Phase 9: Game Review

**Status:** Source implementation delivered and verified locally (§6). Builds on v0.8.0 (Train). The analysis page at `/analysis/` is rebuilt around a guided **Game Review**, modelled on the guided game reviews common on large chess sites, with Riya's own design, wording, icons and maths. Everything still runs on the player's device.

## 1. Compared with a typical guided game review

| | Typical guided review | Riya before (v0.8) | Riya now (v0.9) |
|---|---|---|---|
| Move labels | 10: Brilliant, Great, Best, Excellent, Good, Book, Inaccuracy, Mistake, Miss, Blunder | 5: Best, Good, Inaccuracy, Mistake, Blunder | The same 10 |
| How moves are judged | Expected-points loss: Best 0, Excellent ≤ .02, Good ≤ .05, Inaccuracy ≤ .10, Mistake ≤ .20, Blunder > .20; rating-dependent | Win-chance loss, own cut-offs | Expected-points loss with the same thresholds (one curve for all levels) |
| Brilliant / Great / Miss | Sound piece sacrifice / critical or only move / failing to punish an error | — | Engine-checked sacrifice (≥ 2 points down after your follow-up, not already winning anyway) / only move (2nd-best ≥ 0.15 EP worse) / opponent erred and you gave it back, or a mate ≤ 4 slipped |
| Book moves and opening name | Master database | — | 110 named lines + the Train repertoire, matched by position (transpositions count) |
| Accuracy | CAPS2 (unpublished) | mean(100 − loss) | Per-move accuracy from the win-% drop; game accuracy = mean of a volatility-weighted and a harmonic average |
| Game rating | Estimate per game | — | Estimate from average centipawn loss (≥ 6 non-book moves) |
| Phase grades | Opening / Middlegame / Endgame | — | Same, with a grade icon per side |
| Coach | Text (and voice) per move; "Show fork / lost piece / checkmate" | — | Text per move from the engine lines: book/opening, sacrificed piece, "allows mate in N, starting with…", "After Nxb5 you lose a pawn on b5", "Bf4 would have won a piece", how the evaluation moved |
| Key moves + Next | Yes; filter by player | — | Yes; last book move, Brilliant, Great, Miss, Mistake, Blunder; filter for either player or both |
| Best move / follow-up | Best arrow, "Show" lines | "Show better move" arrow | Best-move arrow plus a clickable engine line that previews on the board |
| Retry | Find a better move; feedback | Exact engine-move check only | Retry with live engine feedback (best / also good / not better), Try again, Show answer |
| Eval bar, graph, labels on the board | Yes | Number and plain graph only | Eval bar beside the board, graph with coloured key moments, badge on the moved piece (2D and 3D) |
| Self analysis | Separate tool | Yes | "Analysis board" mode with a live engine (toggle), candidate lines, side lines that keep the review |
| Layout | Summary → coach → move list | Every control at once | Start card → coach → summary → move list; engine and import tucked away; phone order board → coach → moves |

**Not included:** a master-games database, rating-specific calibration, coach voice/avatars, courses and skills, and server-side "deep" analysis. Riya's labels will sometimes differ from other sites': it uses a different engine depth and its own rules.

## 2. Using it

1. Finish a game and choose **Game Review**, or open a saved game, or paste a PGN on `/analysis/`.
2. Pick **Fast / Standard / Deep** (engine depth 12 / 14 / 16; each position is capped at 1.8 s) and press **Start review**. You can browse moves while it runs.
3. The coach summarises the game. Press **Next key move ›** to jump between turning points. Each move shows its label, an explanation and the engine's line. **Show best move** draws the arrow, and clicking a move in the line previews it.
4. On inaccuracies, mistakes, misses and blunders, press **Retry** to look for a better move and get feedback.
5. Switch to **Analysis board** to try your own ideas. A banner then offers **Back to review**, and the review is kept.

## 3. Code

- `src/analysis/review.ts`: classification, coach notes, accuracy, rating estimate, phases and key moments. It is pure: it takes the engine scores and returns the review, and it works on partial results.
- `src/analysis/openingBook.ts`: named openings and book detection.
- `src/analysis/game.ts`: `analyzeGame(..., multiPV)` (review uses 2 lines for Great/Brilliant).
- `src/components/analysis/AnalysisStudio.tsx` (rewritten, readable), `ReviewParts.tsx` (eval bar, graph, summary, move list).
- `Board` gained `badge` (classification badge, 2D and 3D) and `aside` (eval bar at the board's height).
- "Match Analysis" is renamed **Game Review** in the bot game, the game-over dialog, the home page and the page metadata.

## 4. Tests

| Command | Covers |
|---|---|
| `npm test` (adds `tests/review.test.ts`, 7 tests) | Opening book legality and transpositions; thresholds; Brilliant/Great/Miss rules; sacrifice vs completed trade; a mate-allowing blunder with its coach text; book moves and the last-book key moment; accuracy, expected points and rating bounds. |
| `npm run test:engine` (adds `tests/review-engine.test.ts`) | With the installed Stockfish: Morphy's 16.Qb8+ in the Opera Game is Brilliant, 17.Rd8# gets the checkmate note, the opening is the Philidor Defence, and Morphy's accuracy and rating come out higher. In the Scholar's mate, 3…Nf6 is a Blunder that "allows mate in 1, starting with Qxf7#". |
| `npm run test:review-browser` (new) | Real browser and engine: the Opera Game summary (all 10 rows, accuracy, rating, opening), stepping through key moments, the board badge and eval bar, engine-line preview, retry with feedback and Show answer, side lines and back to the review, the 2D badge, and the layout at 360 px. |
| `npm run test:phase5-browser` (updated) | The original analysis checks, moved to the new flow (Start review, coach, Show best move, Retry, Back to review). |

The Pages workflow runs `test:review-browser` after `test:train-browser`.

## 5. Tuning notes

On the Opera Game, depth 10 put a false Blunder on Morphy, so Fast starts at depth 12, which matched depths 14–16 on that game. All thresholds sit in `THRESHOLDS` in `review.ts`.

## 6. Verification in this environment

Passed: `typecheck`, `npm test`, `test:engine`, `test:storage`, `test:packaging`, `test:pages`, `test:puzzles` (sample data), `test:phase5/6/7-unit`, `test:variant-unit`, `build`, `test:export`, `test:launch-export`, `audit:production`. The browser suites `test:browser`, `test:phase5-browser`, `test:phase6-browser`, `test:phase7-browser`, `test:variant-browser`, `test:train-browser` and `test:review-browser` also passed. As before, `puzzles:verify` and `test:puzzle-browser` need the full 100,000-puzzle import, which CI runs.
