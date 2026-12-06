# Riya v0.6.0 — Phase 6 implementation guide

This source release retains the features and limitations of Phases 1, 2, 4 and 5, intentionally skips Phase 3, and adds a new original board renderer and two local four-seat modes. The initial deployment target remains a public GitHub Pages repository, GPL-3.0-only.

## 1. Spatial Table (3D)

The new default renderer projects original 3D vertices into SVG. Each sculpted piece is constructed from polygonal lathe surfaces, prisms or boxes. Face normals determine lighting and depth sorting establishes occlusion. The bishop's mitre and queen's crown differentiate their silhouettes; the king, rook, knight and duck have separate geometry. The board plane, thickness, shadows and square overlays are rendered independently. The 3D view does not load a mesh library, model pack or external texture.

Choose Table (52 degrees), Overhead (68 degrees) or 2D in Settings or the controls below an interactive board. Preferences persist under the same browser-local namespace. Switching modes does not change the chess position or orientation. The previous Meridian and Onyx sets remain selectable for 2D. Existing board finishes (Orchid Dusk, Silver Tide, Rose Canyon) apply in both dimensions. Four-player seats have their own four original colours.

Input: tap/select a piece then a legal destination, or drag from a piece to a target. For keyboard, focus the square and press Enter or Space. Move legality remains with the existing game controllers or new local mode engines. The 3D renderer supports last-move/selection/check indicators, hints, premoves and analysis arrows where the existing mode supplies these. Promotion remains controlled by the respective game, with the global auto-queen preference. Overhead and 2D offer more visible squares on a small screen. The 3D rendering is a fixed-angle orthographic mesh projection, not a free-orbit WebGL or animated physics scene.

## 2. Bughouse — /variants/bughouse/

Four human seats share a screen. Board A and Board B use standard chess movement. Orchid is A White + B Black; Ember is A Black + B White. Each board has an independent turn and clock. Start a no-clock match or select 3+0, 5+2, 10+0 or 15+5. Two current players' clocks run simultaneously, and increments apply once after legal moves. If both opposing teams expire at exactly the same instant the match draws. Both boards freeze at the first result.

A capture adds its piece type to the opposite-colour partner's reserve on the other board. A captured promoted piece becomes a pawn. Select a reserve piece and a legal empty square to drop it. The drop consumes the turn and one reserve piece, does not capture, and may not leave the player's king in check. Pawns cannot be dropped on ranks 1/8. A drop clears en-passant and preserves only existing castling rights. Ordinary castling, en passant and four promotion choices use chess.js. SAN is adjusted for available reserve defenses.

Riya's local Bughouse rules: immediate mate when the player has no ordinary legal move and no legal drop from their current reserve. Stalemate draws the match. No threefold or 50-move rule. Mate, resignation or timeout on either board determines the team result. This is not remote online Bughouse; both boards operate inside one browser session. The reserve panels, transfer activity, board flip, promotion choices and optional clocks are implemented. JSON export includes both final positions, clocks, pockets, promoted-piece tracking, result and move log. It is not standard single-board PGN and no reload/resume is promised.

## 3. Four-Player Chess — /variants/four-player/

A 14×14 cross-shaped board removes four 3×3 corners, leaving 160 playable squares. Four separate 16-piece armies total 64 pieces initially. Amber (south) moves first, then Teal (west), Pearl (north) and Violet (east). Rotate the board by 90 degrees without changing the underlying coordinates. Each player has a clock if enabled. Legal moves, check and last-move highlights use the same rendering layer.

**Teams (2 vs 2):** opposite seats Amber/Pearl and Teal/Violet are allies; allies block movement and cannot capture each other. A player cannot expose their own royal king. Checkmate is evaluated when the affected player's turn arrives, so an intervening ally may resolve the check. First opposing mate, resignation or flag wins the team match; stalemate draws.

**Free-for-all:** kings remain royal. Mate, stalemate, timeout or resignation eliminates a seat and removes all of that seat's remaining pieces. Play skips eliminated seats, and the last active army wins. Capture-value totals are shown for interest, not used to declare the winner. A pawn advances toward the opposite edge from its own seat, may move two squares from its initial rank if unobstructed, captures diagonally, and promotes to queen, rook, bishop or knight on its 11th rank or beyond. No castling or en passant in this release. No automatic repetition, 50-move or material draws. All rules are described on the play page. This original local house-rules version is not claimed to reproduce any particular online platform's four-player rules.

## 4. Architecture

- `src/spatial/geometry.ts` — 3D models, projection, lighting, FEN and orientation mapping.
- `src/components/board/SpatialBoard.tsx` — generic SVG scene, pointer and keyboard input, highlights and arrows.
- `src/components/board/Board.tsx` / `src/components/variants/VariantPlay.tsx` — 2D/3D routing without replacing established rules.
- `src/multiplayer/bughouse.ts` — serializable linked-board state, chess.js ordinary move validation, reserve drop and transfer validation, clocks and results.
- `src/multiplayer/fourPlayer.ts` — pure four-seat cross-board rules, legal moves, check, elimination and clocks.
- `src/components/multiplayer/` — the mode interfaces and JSON export.
- `tests/phase6-unit.test.ts` — 16 dependency-free checks.
- `tests/bughouse.test.ts` — 8 chess.js-dependent integration cases.
- `tests/phase6-browser.test.mjs` — real static-export acceptance for 3D input, settings, live analysis arrows, Bughouse transfer/drop, four-player turns, rotation, FFA elimination, mobile layout and Duck Chess touch input.

## 5. Install and deploy

Extract the inner `chess-platform/` directory into the existing repository root. Preserve `.git`, your repository variables, and any user changes. Review the diff. The dependency graph is unchanged from Phase 5; package and lock versions are synchronized.

```bash
npm ci
npm run puzzles:sample
npm run dev
```

Local development serves sample puzzles only. For full production:

```bash
npm run puzzles:import
npm run verify:phase6
```

The GitHub workflow installs dependencies, imports and verifies exactly 100,000 eligible puzzles, runs the full regression suite and real engine tests, creates the static Next.js export, runs the previous browser suites and the new Phase 6 browser suite, and checks public source publication before deployment. Preserve the public complete matching source archives configured with the `ENGINE_SOURCE_URL` and `VARIANT_SOURCE_URL` Actions variables. Select GitHub Actions under Settings → Pages. Push to main or run **Verify and deploy Riya Phase 6**. The existing Pages URL does not change. The workflow must succeed before declaring the site live.

## 6. Acceptance checklist

1. Actual dependency installation and typecheck/build succeed.
2. Original 3D pieces are distinguishable at 52° and 68°; board flip and all three board themes remain usable; switch back to 2D mid-game.
3. Play standard bot chess with click, drag, promotion and takeback; puzzles and analysis arrows operate in 3D. Check mobile width and touch input.
4. Bughouse: both boards advance independently, a capture transfers only to the partner reserve, illegal occupied/pawn-rank/check drops fail, promoted capture returns a pawn, clocks freeze at first flag, both boards lock on mate/resign, JSON exports correctly.
5. Four-seat: all 160 playable cells render with no corner movement; all four orientations and promotion choices work; allies are protected, mate and stalemate adjudicate in teams, eliminated FFA seats are skipped, clock expiration and rotation work, JSON exports correctly.
6. Verify all earlier Phase 1/2/4/5 flows including full puzzle import and variant engines. Verify the source links manually before GPL distribution.

## 7. Verification status

100 offline checks passed; strict semantic check of geometry and four-player core passed. The full app could not be installed here because registry DNS and offline cache failed. Eight Bughouse cases, full app semantic checks, real engine/browser integration and production export were not run. GitHub Actions contains these gates but has not been executed in this environment. No release is certified as running or published. Phase 7 is intentionally not started.
