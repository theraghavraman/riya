# Riya — Phase 7 Launch Ready (GitHub Pages)

Original GPL-3.0-only chess platform, version 0.7.0. Phase 1 bot play is retained.
Phase 2 adds tactical practice with a build-time 100,000-puzzle importer. This
is a free, non-commercial static launch edition; there is no production database
or server. Phase 3 (accounts and online multiplayer) was intentionally skipped. Phase 4 adds local variants. Phase 5 adds the study studio, local competition tools and settings. Phase 6 adds the original projected 3D table, Bughouse and Four-Player Chess. Phase 7 adds production SEO, security hardening, mobile navigation, installable PWA assets and release gates. **Source implementation complete; production build, browser acceptance and live deployment are pending.** Read `PHASE7_GUIDE.md` and `PHASE7_TEST_LOG.txt`.

**Verification status:** offline tests and synthetic scale tests have passed.
The actual upstream download, complete npm install, live Stockfish and ffish
WASM, Next.js build and real browser tests require a network-enabled environment. The ZIP is source code,
not a finished public deployment. See VERIFICATION.md for the exact limits.

## Riya design and variants

Riya uses the original Spatial Table (3D geometric pieces and projected board) and Orchid Dusk board by default. Switch between 52° Table, 68° Overhead and classic 2D in the board controls or Settings. In 2D, Meridian and Onyx remain available. Silver
Tide and Rose Canyon are alternate board finishes. The selected board finish and
light/dark preference are stored per browser and apply to bots, puzzles and variants.
The historical local-storage namespace remains unchanged so existing games and
puzzle records on the same host and repository path are retained.

The `/variants/` hub links to twelve statically exported rules/play pages. Chess960,
Three-Check, King of the Hill, Crazyhouse, Atomic, Antichess, Horde and Racing Kings
use ffish-es6 0.7.10 WASM for move generation, SAN, checks and game termination in a
module Web Worker. The variant opponent is a bounded original search over legal
moves, not full native Fairy-Stockfish search. Standard bots still use Stockfish 19.
Duck Chess and Fog of War have experimental local house-rule implementations;
Fog is bot-only, not a secure online hidden-information system. Duck/Fog are not
claimed to be fully standards-conformant. The original ten variant games are unrated, untimed and in-memory. The two new four-seat modes support local clocks and JSON match export, but no remote play or global ratings. Standard game history and puzzle progress remain intact.

## Features

- Phase 1: responsive custom board and pieces, click/drag, legal targets,
  highlights, promotion, board flip, SAN history, original sounds and themes.
  Ten original bots powered by browser-side Stockfish 19.0.1 WASM; clocks,
  resignation/draw/takeback; local finished games and PGN downloads.
- Rated puzzles: first attempt only, Glicko-2 rating/deviation/volatility,
  positions near the local rating, automated opponent moves, hint, reveal,
  retry and next. Hints and wrong answers count as first-try misses.
- Puzzle of the Day: deterministic UTC-date choice for a given catalogue version.
  Themed practice and daily puzzles are unrated.
- Timed Puzzle Sprint: 3 minutes, 5 minutes and survival (three lives),
  non-repeating puzzles in a run, local personal leaderboard, no rating changes.
- Puzzle statistics: lifetime first-try totals, rating chart, recent history
  (last 1,000 attempts retained; latest 100 displayed), browser-local storage.
- CC0 dataset source attribution and original interface, GPL licence and source
  publication links. No third-party product branding in the interface.

## Online play with a friend (no server)

`/play/online/` lets two people play in real time from an invite link, with no
server of our own:

- **Introduction:** public Nostr relays (listed in `src/config/online.json`, and
  the only extra hosts the security policy allows) introduce the two browsers.
  The introduction is encrypted with the secret after `#` in the link, which
  browsers never send to any server. This uses Trystero 0.27.0 (MIT).
- **Play:** moves then travel directly between the browsers over WebRTC. Each
  browser checks every move, keeps its own clock and a full copy of the game,
  and the copies are compared every few seconds and merged
  (`src/online/game.ts`, `OnlineGameController.ts`). A reload, a dropped
  connection or switching devices resumes the game from the same link.
- **Features:** clocks start after both first moves, plus draw offers, resignation,
  abort before two moves, claiming a win when the friend's clock runs out or
  they've been gone a minute, rematch with colours swapped, move review arrows,
  and finished games under "Games with friends" in My games.
- **Limits:**
  - The friend's browser can see your IP address.
  - Some school, office and mobile networks block the direct connection.
  - Relay operators can see that a connection is being made.
  - Results are not trusted ratings.

**Strict networks (optional):** add a TURN relay as repository Actions
variables `TURN_URLS` (comma-separated), `TURN_USERNAME` and
`TURN_CREDENTIAL`. Metered's Open Relay has a free tier, but the values become
public in the site's code, so use a capped free account.

**Tests:**
- `npm test` includes the simulated-network suite (`tests/online.test.ts`).
- The real two-browser test uses a local relay and its own build. Never deploy
  that build:

```sh
NEXT_PUBLIC_P2P_TEST_RELAY=ws://127.0.0.1:4310 npm run build
PLAYWRIGHT_MODULE=... npm run test:online-browser
npm run build   # rebuild normally afterwards
```

## Deploy to GitHub Pages

1. Create or reuse a **public** GitHub repository (e.g. `chess-platform`).
   Use `main` as the default branch. Extract the ZIP and copy the contents of
   its inner `chess-platform` folder into the repository root, including hidden
   `.github/` and `.gitignore`. Do not put a ZIP or nested folder in the repo.
2. For a new repository, use the commands below. For an existing Phase 1 repo,
   clone or pull it first, back up your custom changes, copy the new files into
   the root, review the diff, then commit and push. Keep your existing `.git`.
3. The lockfile is included and unchanged in dependencies; no lockfile regeneration is needed.
   Open **Settings >
   Pages > Build and deployment > Source > GitHub Actions**.
4. Under **Settings > Secrets and variables > Actions > Variables**, add or
   retain `ENGINE_SOURCE_URL` and `VARIANT_SOURCE_URL`, public HTTPS URLs of the complete matching
   engine and variant rules source archives (see SOURCE_PUBLICATION.md). The application source
   link is generated for the exact commit. Do not use a binary URL or generic
   project homepage for the source archive.
5. Open **Actions > Verify and deploy Riya Phase 7 > Run workflow** (main), or push to
   main. The workflow installs locked dependencies, downloads the public puzzle
   archive, imports exactly 100,000 eligible legal puzzles, verifies their
   manifest and checksums, runs the logic suite and actual Stockfish, exports
   the site, runs desktop/mobile browser acceptance for bot play, puzzles, variants, analysis, settings, local events, 3D input and both four-seat modes, and checks
   licence/source availability. Failed checks prevent deployment.
6. After a successful deployment, use the Pages URL in the workflow or
   Settings > Pages. A project Pages URL is typically
   `https://YOUR_USERNAME.github.io/YOUR_REPOSITORY/`.

The first import downloads a large compressed dataset. Subsequent builds use
GitHub's cached source snapshot while the cache is available. To refresh the
upstream data deliberately, change the repository Actions variable
`PUZZLE_DATA_VERSION` (e.g. `2026-12-v2`). If the cache is evicted, a fresh source
will be downloaded. A changed source catalogue can change the daily selection.
No generated dataset needs to be committed; the CI runner publishes the static
shards. Both source variables are required.

New repository example:

```sh
cd chess-platform
git init
git branch -M main
git add .
git commit -m "Riya Phase 7 launch readiness"
git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPOSITORY.git
git push -u origin main
```

For an existing repo, do not create a new repository or force-push; update the
existing checkout instead. Keep the host and repo path the same to preserve
local Phase 1 game history.

## Local development (Node 22.15+)

```sh
npm ci
cp .env.example .env
npm run puzzles:sample
npm run dev
```

Open http://localhost:3000. A 60-position development fixture from the supplied
project archive is included; `puzzles:sample` checks move legality and writes
only valid fixtures. These are not 100,000 imported puzzles and their ratings are
estimates. The UI labels the sample. Production CI rejects this catalogue.

To import the real catalogue locally:

```sh
npm run puzzles:import
npm run puzzles:verify
npm run verify:phase7
npm start
```

Use `npm run puzzles:import -- --file /path/to/puzzles.csv.zst` for an existing
snapshot (also accepts uncompressed `.csv`), or `--refresh` for a fresh download
of the default upstream source. `--limit 1000` can be used for a smaller local
import; `puzzles:verify` and the production workflow intentionally require
100,000. The importer never silently lowers its quality thresholds. A failed
import prints the reason. Do not publish a development sample.

To test a repository prefix:

```sh
NEXT_PUBLIC_BASE_PATH=/chess-platform npm run verify:phase7
NEXT_PUBLIC_BASE_PATH=/chess-platform npm start
```

Open `http://localhost:3000/chess-platform/`. The path is baked into the build.
The included workflow configures the prefix automatically.

Full browser acceptance (after building the full catalogue):

```sh
TOOLS_DIR=$(mktemp -d)
npm install --prefix "$TOOLS_DIR" --no-save --package-lock=false playwright@1.63.0
"$TOOLS_DIR/node_modules/.bin/playwright" install chromium
PLAYWRIGHT_MODULE="$TOOLS_DIR/node_modules/playwright/index.mjs" npm run test:browser
PLAYWRIGHT_MODULE="$TOOLS_DIR/node_modules/playwright/index.mjs" npm run test:puzzle-browser
```

Linux users may need `playwright install --with-deps chromium`. Use the same
`NEXT_PUBLIC_BASE_PATH` for build, preview and acceptance tests.

## Puzzle data design

The public CC0 dataset is streamed twice: first to count eligible unique IDs
by 100-point band and a priority tactical motif, second to keep the best
candidates for each quota using bounded heaps. Fixed filters: popularity >=80,
plays >=500, rating 400–3000 (inclusive). Sparse bands/motifs redistribute quotas
rather than relaxing the quality requirements. Among each group's candidates,
prefer higher popularity, then more plays, then stable ID order. All selected
lines must replay legally using chess.js. If an invalid candidate leaves a
quota underfilled, the import fails rather than publishing a short catalogue.
The resulting exact selection has a manifest containing source SHA-256,
version, counts by band/theme and file SHA-256 hashes. JSON shards contain at
most 400 puzzles and are loaded on demand with a bounded cache. The FEN is the
position before the opponent's first move; that move auto-plays. The source's
opening tags, rating deviation, popularity and play counts are retained.

The SQL migration and combined Prisma schema for future database hosting are
in `backend-reference/prisma/`. After a real 100,000-puzzle import, run
`npm run puzzles:sql` to generate a transaction in `data/puzzles.sql` for a
PostgreSQL database with the migration applied. This command does not connect
to a database or mutate it. Database integration is deferred, not live.

## Structure

```text
.github/workflows/pages.yml      # Verified static Pages deployment
src/app/puzzles/                 # Rated, daily, themes, sprint, stats pages
src/components/puzzles/          # Puzzle board, controls, timer, stats UI
src/game/PuzzleController.ts     # First move, replies, feedback and retries
src/game/puzzle.ts               # UCI solution validation
src/lib/puzzleCatalog.ts         # Lazy shards, rating/theme/daily selection
src/lib/glicko2.ts               # Glicko-2 rating algorithm
src/lib/puzzleProgress.ts        # Local ratings, attempts and personal records
src/lib/sprint.ts                # Sprint time and survival rules
scripts/import-puzzles.mjs       # Download/import and full verification
scripts/puzzle-data.mjs          # Streaming selection, quotas and manifests
scripts/export-puzzle-sql.mjs    # Optional future database load transaction
fixtures/sample-puzzles.json     # Development-only source fixtures
public/puzzle-data/              # Generated static puzzle catalogue
src/engine/                      # Phase 1 browser engine
src/config/brand.ts              # Final product name placeholder
backend-reference/               # Non-deployed original DB code and schema
tests/                           # Offline, scale, real chess and browser checks
```

## Static launch limitations

Local records are scoped to the host and repository path. Clearing browser data
or changing devices can remove access to them. Ratings and leaderboard scores
are browser-controlled, editable and non-authoritative. There is no account
sync, global leaderboard, trusted score submission or fair-play protection.
Puzzle answers are publicly downloadable as static data. Phase 3 will need an
actual backend; these features cannot safely be added using static hosting
alone. GitHub Pages is not intended for commercial SaaS or online business;
move to suitable hosting before introducing paid features.

## Licence and credits

GPL-3.0-only for the application and original artwork; sounds CC0. Puzzle source
is the Lichess puzzle database (CC0 public domain), credited only for data
provenance; no branding is reused. Third-party libraries retain their own
licences. See LICENSE, NOTICE.md, SOURCE_PUBLICATION.md and About/Credits.

## Phase 5: Riya study studio and local extras

See [PHASE5_GUIDE.md](PHASE5_GUIDE.md) for the detailed feature design, route map, analysis algorithm, data model, implementation decisions, user walkthroughs and acceptance checklist.

- `/analysis/`: import standard PGN/FEN, load a locally saved game, replay the complete match, run Stockfish in a Web Worker for 1–5 candidate lines or analyze every position. Evaluation timeline, original quality symbols, separate White/Black accuracy, better-move arrows and retry branch with restoration. Opening explorer uses only Riya's local saved-game history.
- `/puzzles/duel/`: same-origin, same-browser two-tab race. Identical ordered puzzle list and shared 3-minute timer. No remote or globally rated play.
- `/competitions/`: local organizer for Orchid Open (Swiss-style) and Twilight Arena. Pairings, manual result entry, standings and local persistence. Not a remote tournament service; not federation-certified.
- `/settings/`: three board finishes, Meridian/Onyx pieces, theme, sound, auto-queen, standard-bot premoves, confirm resignation and local notifications.
- `/notifications/`: device-local event inbox; no remote push or email.

Full Phase 5 production acceptance: `npm run verify:phase5` then `npm run test:browser`, `npm run test:puzzle-browser`, `npm run test:variant-browser`, `npm run test:phase5-browser` against the built export. These run automatically on GitHub Actions; they need full dependency installation, real imported puzzle data and Chromium. No additional runtime packages were introduced.

Phase 3 remains skipped. The project retains the previous variant limitations and the production puzzle import/engine verification gates. The subsequent Phase 6 and Phase 7 implementations are described below.

## Phase 6: Spatial Table and four-seat modes

![Geometry render of Riya's original 3D sculptures](docs/spatial-preview.png)

- `/variants/bughouse/`: two linked boards, four local seats, cross-board capture transfers, legal drops, promoted-piece tracking, optional simultaneous clocks, team results and JSON match export.
- `/variants/four-player/`: 14×14 cross (160 playable squares), four 16-piece armies, opposite-seat teams or free-for-all, royal king safety, directional pawns, promotion, timed elimination, 90° board rotation and JSON match export. Riya's explicit local rules exclude castling and en passant in this mode; FFA winner is last active army, not capture points.
- Spatial Table defaults to 3D throughout the app. It uses original faceted 3D geometry projected into SVG, not an external WebGL library or rotatable mesh viewer. Two angles are selectable, with original 2D pieces retained. The preview above is a rendered design illustration, not a browser screenshot.
- All matches are same-device, session-local and unrated. They are not saved as standard PGN games. Remote play and accounts remain deferred.

Read `PHASE6_GUIDE.md` and `VERIFICATION.md` before deployment. Production acceptance: `npm run verify:phase6`, followed by all previous browser suites and `npm run test:phase6-browser`. GitHub Actions executes these gates automatically.


## Phase 7: Launch Ready

- SEO: route-specific titles, descriptions, canonical URLs, social preview image, indexability controls, generated sitemap and robots rules.
- PWA: scoped web manifest, standard and maskable icons, browser install flow, bounded offline cache, safe update lifecycle.
- Security: release-specific CSP hashes, no-referrer policy, production advisory gate, static preview headers, local-data disclosure.
- Mobile and performance: compact accessible menu, touch targets, lazy flat-board module, reduced route prefetching, scrollable read-only 3D previews and export size budgets.
- Deployment: `npm run verify:phase7`, `npm run test:phase7-browser` and existing engine, licensing and browser gates. See `PHASE7_GUIDE.md` for the required deployment and post-deploy checks.

The project remains a local-only application. Phase 3 is intentionally skipped. No online matchmaking, server account, cloud storage or app-store submission is added.
