# Riya v0.10.0 — Phase 10: Smooth, steady and personal

**Status:** Source implementation delivered and verified locally (§5). Builds on v0.9.0 (Game Review). There are three themes:
- **Steady accuracy:** review results no longer jump between speeds.
- **Smooth play everywhere:** pieces glide, drags follow the pointer, and the engine streams results.
- **Many more looks:** board finishes, tile textures, piece sets, 3D materials and interface themes.

## 1. Steadier accuracy and move labels

Three sources of noise are removed in `src/analysis/review.ts`:

| Problem | Fix |
|---|---|
| Each position is searched separately, so search noise looked like lost points | **Same-search comparison.** When the move played is one of the engine's candidate lines (the review asks for two), it is judged against the best line from that same search. |
| The position after the move sometimes scored *better* than the engine's own best move, which inflated the opponent's previous loss or hid a tactic it allowed | **Consistent values.** Each position is worth at least the move actually played from it. The values are corrected backwards through the game (`consistentValues`). |
| Labels on key moments hinged on one shallow search | **Double-check pass** (`refineReview`). The 8 most important moves (blunders, misses, brilliant and great moves, mistakes) get their positions re-searched 4 plies deeper with more time, and the game is reviewed again. The screen shows "Double-checking key moments…" and only reveals the summary once that's done, so the numbers don't jump. |

A candidate that the same search scores level with the top move (within 0.004 EP) is labelled **Best** as well.

Per-move work is cached between progress updates (`moveFacts`), so redrawing a review that is still running doesn't redo the board work.

The double-check scales with the chosen speed:
- **Fast:** 4 moves, 1.2 s per position
- **Standard:** 6 moves, 2 s per position
- **Deep:** 8 moves, 3.5 s per position

In the Node benchmark below, a Fast review of an 80-ply game took about 10 s instead of 5 s, and a Standard one about 33 s instead of 20 s.

**What helped:** the double-check is what steadies accuracy. Without it, drift stayed at 2.08 / 11.92 pts, although labels still improved slightly (73.5 % / 69.3 %).

**What didn't move much:** labels on moves near a threshold stay sensitive to depth; that is true of any engine-based review, where a deeper search can change a move's label.

**Measured** with `npm run review:stability`. It plays six games between Riya's own bots (`tests/fixtures/review-games.json`), reviews each at depths 12, 14 and 16, and compares the faster reviews with the deepest:

| | Before | After |
|---|---|---|
| Mean accuracy drift vs depth 16 | 2.02 pts | **1.37 pts** |
| Worst accuracy drift | 13.21 pts | **3.98 pts** |
| Move labels agreeing | 71.0 % | 72.7 % |
| Inaccuracy/Mistake/Miss/Blunder calls agreeing | 67.7 % | 68.8 % |

## 2. Smooth play across the whole app

The 3D board (`SpatialBoard`) is rewritten in readable form. It's shared by bot games, puzzles, training, analysis and online play, and the variants, Bughouse and Four-Player boards use it in 3D too.

- **Gliding moves.** A moved piece travels to its new square along a small arc instead of jumping. This covers castling (king and rook together), captures and promotion (the new piece glides from the pawn's square). A whole-board change, such as a new game or a jump through the history, still switches instantly.
- **Drag that follows you.** In 3D the piece now lifts and follows the pointer or finger, its home square dims, and the legal square under it is outlined. Click-to-move still works exactly as before.
- **Movement setting:** Smooth (230 ms), Fast (120 ms) or Instant. It applies to 2D and 3D, and the system's reduced-motion setting always wins.
- **Live engine streams.** On the analysis board the eval bar and candidate lines update about every 100 ms as the search deepens, instead of once after 1.8 s (`SearchRequest.onInfo`).
- **Evaluation graph:** drawn on a winning-chance scale with a smooth monotone curve that never overshoots. Hovering shows the move, the evaluation and the label.
- **Small touches:** accuracy figures count up, and switching light/dark or colour theme fades instead of snapping.

## 3. Themes, tiles and pieces

| | Before | Now |
|---|---|---|
| Board finishes | 3 | **19**, in four groups: Riya, Natural, Calm and Bold |
| Tile textures | — | **Wood** (Walnut, Maple), **marble** (Carrara, Emerald), **stone** (Sandstone, Slate), **linen** (Linen, Graphite) and **felt** (Tournament felt). Drawn as CSS gradients in 2D and SVG patterns in 3D, so there are no image files. |
| 2D piece sets | 2 | **7**: Meridian, Onyx, **Regent** (classic tournament), **Glyph** (lettered, clearest), **Neon** (glow), **Pixel** (8-bit) and **Bubble** (friendly faces). All are original SVG. |
| 3D piece materials | 1 | **6**: Ivory & plum, Marble, Maple & walnut, Jade & onyx, Gold & silver, Frost & ink |
| Interface colour themes | 1 | **6**: Orchid, Ocean, Forest, Ember, Rose and Graphite, each in light and dark. Applied before first paint, so there's no flash. |

- **Settings** has galleries for each of these with live previews.
- **Under every board**, the finish strip now scrolls and shows each texture.
- **One registry for pieces.** Every piece display (boards, promotion picker, captured pieces, bot setup, variants, multiplayer, training, editor) now reads the chosen set from `src/components/board/pieceSets.tsx`.

## 4. Tests

- `npm test` adds `tests/appearance.test.ts`, covering:
  - theme validity, and that every texture renders;
  - all seven sets drawing all twelve pieces;
  - 3D material recolouring;
  - move matching for animation (castling, capture, promotion, nearest knight).

  `tests/review.test.ts` gains tests for consistent values, same-search comparison and the smooth-graph path.
- `npm run test:appearance-browser` (new, also in CI): settings persistence and the theme applied before paint, 2D/3D textures and pieces, the 3D glide, a 3D drag showing the piece under the pointer and dropping it, the Instant setting, and 360 px layouts.
- `npm run review:stability` is the measurement above. It isn't part of CI, since it takes several minutes.

## 5. Verification in this environment

Passed:
- **Checks and builds:** `typecheck`, `npm test` (52 + 14), `test:engine`, `test:storage`, `test:packaging`, `test:pages`, `test:puzzles` (sample data), `test:phase5/6/7-unit`, `test:variant-unit`, `build`, `test:export`, `test:launch-export`, `audit:production`.
- **Browser suites:** `test:browser`, `test:phase5-browser`, `test:phase6-browser`, `test:phase7-browser`, `test:variant-browser`, `test:train-browser`, `test:review-browser`, the new `test:appearance-browser`, and `test:online-browser` (built with the test relay).

As before, `puzzles:verify` and `test:puzzle-browser` need the full 100,000-puzzle import, which CI runs.
