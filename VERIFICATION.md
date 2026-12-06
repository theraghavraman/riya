# v0.7.1 review (supersedes the "not verified" notes below)

The full install, TypeScript check, production export, real engine tests and
all six browser acceptance suites have now been run and pass, both at the site
root and under a GitHub Pages base path, after the fixes listed in
`REVIEW_FIXES.md`. The real upstream puzzle download has still not been run
outside GitHub Actions.

---

# Phase 7 verification addendum

The v0.7.0 source has been implemented. 109 dependency-independent automated checks passed (9 new launch checks, 38 JavaScript regression checks, 21 clock/UCI/storage checks, and 41 puzzle/study/3D/four-player checks). All 111 TypeScript/TSX source and test files were syntactically transpiled without errors; this is **not** a full typecheck. The new worker was exercised in a deterministic Node VM cache/fetch model.

Full npm installation was blocked by npm registry DNS (EAI_AGAIN); Chromium fixture navigation was blocked by an administrator policy (ERR_BLOCKED_BY_ADMINISTRATOR). The actual Next.js production export, production audit, real engine integration, mobile browser tests, native PWA install and live deployment have not been verified. Run the GitHub Actions gates and manual launch checklist. See `PHASE7_GUIDE.md` and `PHASE7_TEST_LOG.txt`. Historical Phase 6 evidence follows; it is not evidence of a Phase 7 build.

---

# Phase 2 — GitHub Pages verification

## Executed in this environment

- 9 importer fixture tests (CSV, quality thresholds, duplicate exclusion,
  quotas, ranking, legal-validation callback, manifest integrity, sample gate).
- 1 synthetic scale test: 110,000 generated structural rows in, 100,000 distinct
  IDs out, balanced across 26 bands, <=400 records per shard, checksum and
  count validation. These synthetic rows are not real puzzles and are discarded.
- 12 local puzzle tests: Glicko-2 reference calculation, first-attempt updates,
  duplicate protection, daily UTC, theme/rating selection, local storage,
  personal leaderboard, history retention, sprint timeout and survival.
- 21 previous mock engine/clock and generic storage tests.
- 11 previous engine packaging and Pages configuration/routing tests.
- 69 TypeScript source/test files parsed and transpiled without syntax errors.
  This is not semantic TypeScript checking or a production build.

Total: 54 offline tests, no failures. See the separate execution log.

## Not executed

Both registry.npmjs.org and the upstream puzzle download host failed DNS
resolution here. An offline npm installation also failed because required
packages are not cached. As a result, the real dataset has not been downloaded
or imported, legal replay of the sample and all production puzzles is not
verified, the actual Stockfish WASM engine has not been executed, full Next.js
semantic typecheck/build has not been run, and no actual browser acceptance
was possible. No live PostgreSQL database or GitHub repository has been used.

## Production acceptance gate

The included GitHub workflow fails on missing dependencies, an incomplete
catalogue, fewer/more than 100,000 eligible unique legal puzzles, invalid shard
hashes, failing chess logic/engine checks, failing Next.js build or failing
Playwright browser tests. It also verifies licence metadata and public source
links. Public corresponding-source completeness remains a manual GPL check.

After npm installation, `npm run verify:phase2` runs the full test suite,
legally replays the imported catalogue, checks TypeScript semantics, runs the
Phase 1 real engine tests, exports the site and checks its static assets.
`npm run test:browser` and `npm run test:puzzle-browser` run actual Chromium
acceptance for the bot game and puzzle flows. The workflow runs all three.

## Manual checks before marking Phase 2 complete

- Actual site loads at the correct repository prefix; browser console clean.
- Real Stockfish moves for all ten bots; Phase 1 regression accepted.
- Count says 100,000 imported puzzles, not development samples.
- Rated puzzles: wrong move reverts, correct line replies automatically, hint
  lowers rating only once, reveal/retry/next work, reload retains the history.
- Daily position is consistent for the same UTC date and catalogue version.
- Theme counts and selection match the manifest.
- 3/5 minute sprints expire at the right time; survival ends on third mistake;
  local records persist; abandoned/error runs do not count.
- Board promotion and orientation, mobile layout, theme switch and sounds.
- Public credits/source links and no forbidden third-party product branding.

Phase 2 implementation and offline verification prepared. Full dataset import,
real browser/engine runtime and public deployment still pending. Phase 3 not
started; global accounts, rankings and database persistence remain deferred.

# Phase 4 — Riya verification (version 0.4.0)

## Executed for this release

- 38 Node tests passed: 15 variant rule/position/search unit cases, 2 actual
  Node worker-thread protocol cases (Duck Chess and Fog of War), and 21 existing
  packaging, static Pages, puzzle importer, and synthetic scale cases.
- 33 existing TypeScript tests were freshly transpiled from this release and
  passed: engine mocks, clocks, local storage and puzzle rating/progress.
- All 75 TypeScript files were transpiled with zero syntax diagnostics. This is
  not a complete semantic TypeScript check.
- The design preview was rendered from the actual original Meridian SVG pieces
  and the new Riya board colours, then visually inspected. It is a design
  illustration, not a live application screenshot.

Total: 71 executed tests passed. A separate attempt at the PGN/local-games test
could not start because chess.js was not installed (MODULE_NOT_FOUND). It is
not included in the 71 tests. The other dependency-based tests remain pending.

## Runtime and release limitations

The npm registry/dependency download remains blocked in this environment.
The pinned ffish-es6 0.7.10 release entry was added offline; its registry
integrity hash and actual WASM startup have not been verified. The eight modes
using this binding have implementation and CI coverage, not verified live
runtime. Full native Fairy-Stockfish search is not bundled: variant bots use
Riya's own bounded search over legal moves. Duck and Fog are experimental local
house rules; Fog is bot-only. The Chromium launch attempt was blocked by the
execution environment, so browser layout, drag/drop and hydration still need
acceptance. The upstream full puzzle dataset has not been imported here. No
actual GitHub deployment has been performed.

## Acceptance and deployment

Run `npm install --package-lock-only --ignore-scripts` with registry access,
review the lock and then `npm ci`. For a production catalogue run
`npm run puzzles:import`, then `npm run verify:phase4`. With Chromium and
Playwright installed as in the workflow, run `npm run test:browser`,
`npm run test:puzzle-browser` and `npm run test:variant-browser`. The variant
browser suite checks the real WASM adapter for eight modes, the two custom
worker modes, legal moves and undo, Crazyhouse pockets, theme persistence and
mobile interaction. The Pages workflow runs these gates before deployment.
For source publication configure both `ENGINE_SOURCE_URL` and
`VARIANT_SOURCE_URL` with verified complete corresponding source archives.

Phase 3 was intentionally skipped. Online variant matchmaking, global ratings,
accounts, database-backed game history, full Fairy-Stockfish variant search,
and Phase 5 analysis are not delivered in this release. Local variant games
are untimed, unrated and session-only. Standard bot and puzzle features from
prior releases are retained.

# Phase 5 — Riya v0.5.0 verification

## Executed in this environment

- 13 new Phase 5 offline tests, 13 passed. Scoring perspective, loss and accuracy bounds, deterministic shared puzzle list, timeout/final-score freeze and tie-break, Swiss byes and rematches, Arena scheduling/deadline, event validation, local preferences and notification lifecycle.
- 33 prior TypeScript regression tests (engine mock transport, clocks, generic local storage and puzzle progress), 33 passed.
- 38 prior/current JavaScript regression tests (packaging, static hosting, importer fixtures and synthetic 100,000-record scale test, local variant rules and worker threads), 38 passed. The workflow assertion was updated from Phase 4 to Phase 5 and additionally verifies the new browser acceptance gate.
- Total: 84 passing offline tests. All 95 TS/TSX source and test files were syntax-transpiled. Semantic typechecking of selected dependency-free scoring, notification, preference and tournament modules succeeded with the global TypeScript compiler. This is not a full dependency-resolved application typecheck.

## Not executed and why

The npm registry DNS probe failed with EAI_AGAIN. Dependencies and Stockfish/ffish binary assets are unavailable. Consequently the six new chess.js-dependent tests, live Stockfish search, full app typecheck, Next.js production export, actual 100,000-puzzle data import and Playwright browser test suites were not executed for this release. There is no live GitHub repository or deployment in this environment. No claim of fully completed runtime acceptance is made. Existing source-publication requirements still apply.

The new GitHub Actions workflow runs `npm run verify:phase5`, prior browser acceptance, and `npm run test:phase5-browser` (real engine, PGN analysis and retry, settings and promotion, local competition/inbox, two-tab duel and mobile route tests). All must pass before deployment. The actual complete corresponding engine source publication is also a manual GPL verification step.

See PHASE5_GUIDE.md for feature walkthroughs, scoring formula, deployment setup, local-only limitations and detailed acceptance checklist. Phase 3 skipped; Phase 6 not started.

# Phase 6 — Riya v0.6.0 verification

## Executed

- 16 new dependency-free tests passed: 3D vertex projection and depth sorting, all original piece/material/angle combinations, FEN positions, legacy preference migration, 160-cell board geometry, four movement directions, alliance restrictions, royal king safety, pawn attacks, promotion, corner geometry, mate/stalemate, resignation and clocks including background-tab expiry.
- 46 earlier TypeScript regression cases passed (33 earlier plus 13 Phase 5).
- 38 earlier JavaScript tests passed (packaging, Pages, puzzle imports, synthetic scale, variant rules and Node worker protocols).
- Total: 100 executed offline tests, 0 failures. 106 TS/TSX files syntax-transpiled. Strict semantic checks passed for dependency-free `src/spatial/geometry.ts` and `src/multiplayer/fourPlayer.ts`. Browser test scripts parsed.
- The included 3D preview was rendered from the current geometry and visually inspected. It is not a live application screenshot.

## Not executed

The npm registry DNS lookup failed, and offline npm installation failed with ENOTCACHED. Eight new `bughouse.test.ts` chess.js-dependent tests could not run. Full dependency-resolved TypeScript checking, actual Next.js export, the imported 100,000-puzzle catalogue, live Stockfish and ffish WASM, and desktop/mobile browser interaction remain unverified. No GitHub deployment was performed. The new workflow requires all of these automated gates; GPL complete corresponding source verification remains a manual release prerequisite.

## Deliberate scope differences

- Static hosting and skipped Phase 3 mean same-device local human play only; no remote matchmaking, accounts or ratings. Both new modes export local session JSON.
- The 3D renderer is an orthographic projection of original mesh geometry in SVG at two fixed angles. It supports legal moves, tap/drag and keyboard input by implementation; it is not a freely orbitable WebGL scene or a physics simulator. Actual pointer input still needs CI browser acceptance.
- Bughouse adopts immediate mate based on legal ordinary moves and current reserve, whole-match draw on stalemate, no 50-move/repetition claims.
- Riya Four-Player Chess is an explicit house rules implementation without castling or en passant; teams lose on mate/flag/resignation and draw on stalemate, free-for-all removes eliminated armies and last active army wins. This is not a federation-certified or externally standardized four-player rules engine.

Run `npm run verify:phase6` after full import, then `npm run test:phase6-browser` and previous browser suites. Phase 7 has not begun.
