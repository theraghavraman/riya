# Review fixes (v0.7.0 → v0.7.1)

This release was installed, type-checked, built and browser-tested end to end
for the first time during this review. Before the fixes below, the GitHub
Actions deploy gate could not pass: the bot-game browser suite failed every
run, the puzzle browser suite failed most runs, and the variant, settings and
four-player suites failed.

## Results after the fixes

| Check | Result |
| --- | --- |
| `npm ci` (with the corrected lockfile) and `npm run audit:production` | Pass, 0 vulnerabilities |
| `npm run typecheck` (full TypeScript check) | Pass, 0 errors |
| All Node/tsx test suites, including the real Stockfish engine | Pass |
| `npm run verify:phase7` (the workflow's main gate) with `NEXT_PUBLIC_BASE_PATH=/chess-platform` | Pass |
| `test:browser`, `test:puzzle-browser`, `test:variant-browser`, `test:phase5-browser`, `test:phase6-browser`, `test:phase7-browser` | All pass, both at `/` and at `/chess-platform` |

The puzzle checks that need 100,000 imported puzzles were run against a
temporary catalogue generated from the legal fixture positions, because the
upstream download host was not reachable from the review machine. That
catalogue is not included; the first real import happens in the workflow.
The browser tests ran with Playwright 1.63; the workflow pins 1.58.2.

## Bugs fixed

1. **Eight variants could not start** (`public/variant-engine/variant-worker.js`).
   Chess960, Three-Check, King of the Hill, Crazyhouse, Atomic, Antichess, Horde
   and Racing Kings all failed with "Variant unavailable in installed rules
   library". ffish-es6 0.7.10 returns an empty `variants()` list even though all
   of these variants work, so the list is now only trusted when it is non-empty.

2. **Puzzle boards did not fit on common laptop screens**
   (`src/components/puzzles/PuzzlePlayer.tsx`, `LocalSprint.tsx`). At 1280×920
   and 1440×800 the bottom rank of rated and daily puzzles was below the fold,
   and in Timed Puzzle Sprint about two ranks were (182 px); on phones the
   sprint board was cut off by 59 px. Players had to scroll mid-puzzle, and this
   was the real cause of the intermittent sprint test failure. The board now
   measures what sits above it and sizes itself to fit; the sprint hides its
   intro paragraph during a run; and on phones it scrolls the timer and board
   into view when a run starts.

3. **Quick clicks right after a move were ignored** (`src/components/board/Board.tsx`).
   While a move animates (200 ms) the board library still reports the previous
   position, and the click handler used it. The board now reads the piece from
   the game's own position. Dragging a piece that is itself still moving is
   still ignored by the library; this rarely affects people, so the bot browser
   test now waits 300 ms after a takeback before dragging.

4. **Two four-seat dropdowns had muddled accessible names**
   (`src/components/multiplayer/FourPlayerPlay.tsx`, `ModeBoard.tsx`). Screen
   readers announced "Format" and "Time control" together with the option text.
   Each `select` now has a plain `aria-label`.

5. **Lockfile entry without a checksum** (`package-lock.json`). The `ffish-es6`
   entry had been added by hand without an `integrity` hash, so npm installed it
   unverified. The hash from the registry has been added; nothing else changed.

## Test-only changes


- `tests/browser.test.mjs`: waits 300 ms after a takeback before the drag (see 3).
- `tests/variant-browser.test.mjs`, `tests/phase5-browser.test.mjs`: after a
  reload, wait until the saved board finish and settings have been applied
  (they load from browser storage after the prerendered page appears) instead
  of reading them immediately.
- `tests/phase6-browser.test.mjs`: waits for the four-player page to finish
  loading before choosing the free-for-all format. A choice made in the instant
  before the page becomes interactive is reset to the default; people are very
  unlikely to be that fast, but the test was.

Every browser suite was then run twice more on a clean install of this exact
copy, under `/chess-platform`, and passed each time (the four-player suite
three times in a row).

## Still to do before and after going live

- Add the Actions variables `ENGINE_SOURCE_URL` and `VARIANT_SOURCE_URL`, then
  run the workflow; its first run performs the real 100,000-puzzle import.
- Consider running a formatter (for example Prettier) over `src/`: many files
  are written as very long single lines, which makes changes hard to review.
- Phase 3 and everything that needs a server (accounts, online play, global
  ratings and leaderboards, trusted scores, chat, fair-play review, admin and
  rate limiting) are not part of this static site and need a real host.

# Engine speed, recovery and move review (after v0.7.1)

## Engine time lag

1. **Bots at levels 5–9 searched for nothing** (`src/engine/botMove.ts`). With
   `UCI_LimitStrength`, Stockfish 19 picks its handicapped move when the search
   reaches depth 1 + skill level (`Skill::time_to_pick` in Stockfish's
   `src/search.h`) and plays that move however long it keeps searching. The bots
   still ran for their full 0.7–1.3 s movetime. They now stop at
   `max(pick depth, 8)`; movetime stays as a ceiling for slow devices. Measured
   with the installed engine: about 20 ms per move instead of 700–1300 ms, with the
   same move-choice rule.
2. **Shorter "human" pause** (`src/lib/bots.ts`). Every bot reply waited a random
   0.3–1.8 s even when the engine answered in milliseconds. The ranges are now
   about half (0.15–0.8 s). The search runs during the pause, so this is the
   minimum reply time. In a browser, Kestrel went from about 0.9 s to 0.35 s per
   reply and Tumble from about 0.8 s to 0.5 s. Zenith (level 10, full strength)
   still thinks for 1.6 s by design.
3. **Variant bot delay** (`src/components/variants/VariantPlay.tsx`): 220 ms → 60 ms
   before asking the variant bot to move.
4. **Analysis page** (`src/components/analysis/AnalysisStudio.tsx`) starts loading
   the engine when the page opens instead of on the first Analyze click.

## Engine errors

5. **Time limits no longer fire while the page is asleep**
   (`src/engine/StockfishClient.ts`, `pageAwareTimeout`). When a phone locks or
   the tab is in the background, the browser freezes the page and the engine
   together; on return an overdue timer could run first and kill a healthy engine
   with "engine search timed out". Deadlines now wait while the page is hidden,
   for 5 s after it becomes visible, and when the timer itself fires late.
6. **Automatic recovery** (`src/game/BotGameController.ts`). If the engine fails
   while starting or during the bot's move, a fresh worker is started and the same
   position is asked again once before any error is shown.
7. **Restart engine button** (`src/components/game/BotGame.tsx`). If it still
   fails, the error box offers "Restart engine", which continues the same game
   (moves and clocks kept) instead of requiring a page reload.

## Move review arrows

8. **Bot games** (`src/components/game/MoveNav.tsx`, `BotGame.tsx`, `MoveList.tsx`,
   `Board.tsx`). On phones the first / previous / next / latest arrows now sit
   directly under the board with the shown move ("12… Nf6"); on large screens they
   stay under the move list. Arrow keys, Home and End also work.
9. **Variant games** (`VariantPlay.tsx`) had no way to look back. They now keep a
   snapshot after every move and use the same arrows, keyboard keys, clickable
   move list (shown in numbered pairs) and "Back to the game" link. Fog of War
   review shows only what you could see at the time. The file was reformatted from
   a few very long lines while making this change.

## Tests

- `tests/engine.test.ts`: pick-depth mapping and the exact `go` command for every
  bot, engine restart, and a late (frozen-page) deadline not failing.
- `tests/controller.test.ts`: a worker crash mid-game is recovered automatically;
  repeated failure shows the error and Restart continues the same game.
- All existing unit suites, the real-engine test and the bot, variant, phase 5,
  phase 6 and phase 7 browser suites pass on this copy.

# Multi-threaded engine on free static hosting

The multi-threaded Stockfish build needs a cross-origin isolated page
(`SharedArrayBuffer`), which normally requires the server to send
`Cross-Origin-Opener-Policy` and `Cross-Origin-Embedder-Policy` headers. GitHub
Pages can't, so the site now does it without a server:

1. **Service worker adds the headers** (`scripts/sw-template.js`, `isolate()`).
   Pages and files the worker serves get `COOP: same-origin`,
   `COEP: require-corp` and `CORP: same-origin`. Every resource the site loads is
   same-origin, so nothing is blocked. The first visit isn't isolated yet (the
   worker doesn't control that page); every later page load is. No page reloads
   itself to get there.
2. **Both engine builds are installed** (`scripts/copy-engine.mjs`,
   `src/data/engine-release.json`): `stockfish-19-lite-single.js` and
   `stockfish-19-lite.js` (multi-threaded), each with its WASM file and hashes in
   `engine/manifest.json`. A visitor downloads only the one their browser uses.
3. **Build choice and fallback** (`src/engine/StockfishClient.ts`,
   `chooseEngineFlavor`). The multi-threaded build is used when the page is
   isolated and the device has at least three cores. It runs on all cores but one
   (at most 8), so the board stays responsive, with a 64 MB hash table when the
   browser reports 4 GB or more memory and 32 MB otherwise. If it fails to start or
   crashes, it is retired for the session and the single-threaded build takes
   over through the existing automatic restart.
4. **Who benefits**: Zenith (level 10) and the Analysis page search more deeply in
   the same time. Bots at levels 1–9 already answer in milliseconds. The Analysis
   page shows how many processor cores the engine is using.

Verified in Chromium at `/` and at `/chess-platform`: first visit not isolated,
next page isolated, the multi-threaded build loads (and the single-threaded one on
a single-core device), and bot games, analysis, all variants, Bughouse,
Four-Player, puzzles, settings and About run with no errors or failed requests.
All browser suites pass with isolation active. Safari and Firefox were not tested;
if either doesn't honour headers added by a service worker, it simply keeps the
single-threaded engine.

Tests added: build selection and fallback (`tests/engine.test.ts`), the installed
multi-threaded engine playing legal moves with two threads
(`tests/real-engine.test.ts`), isolation headers from the service worker
(`tests/phase7-unit.test.mjs`) and packaging of both builds
(`tests/packaging.test.mjs`).

# Online play with a friend, without a server

New page `/play/online/` (also linked from the home page and the bot page).

1. **Invite link:** the host picks name, colour and clock, then shares a link of
   the form `/play/online/#<room>.<secret>`. The guest opens it and taps
   "Join game".
2. **Connection:** Trystero 0.27.0 (MIT) introduces the browsers through eight
   public Nostr relays (`src/config/online.json`). The room `password` is the
   link's secret, so the introduction is encrypted and outsiders can't join, and
   `maxUsers: 2` keeps a third browser out. Moves then go directly over WebRTC.
   `scripts/prepare-launch.mjs` adds exactly those relay hosts to the CSP
   `connect-src`; nothing else is opened up.
3. **Game logic** (`src/online/game.ts`, `src/online/OnlineGameController.ts`):
   - **Move checks:** every move is validated by both browsers.
   - **Seating:** the host only seats players and starts games.
   - **Merging:** copies are compared every 4 s and merged deterministically.
     A rematch's higher game number wins, the longer legal move list wins, and
     the earliest ending wins and drops later moves.
   - **Clocks:** each player's own device runs their clock, so network delay
     isn't charged to them. The clock starts after both first moves.
   - **Forged results:** endings sent by the other browser are only accepted if
     they make sense on this side. Nobody can resign for you, claim you
     abandoned while you're present, or claim your flag fell while your own
     clock has time.
4. **Recovery:**
   - Reloading, losing the connection or switching devices resumes the game
     from the same link.
   - A host whose site data was cleared continues from the guest's copy.
   - A friend gone for a minute, or whose clock ran out, can be claimed against.
5. **Feedback:** the page warns when no relay can be reached, for example on a
   blocked network, and clears the warning when one recovers. It also shows when
   the friend is disconnected and offers the link again.
6. **History:** finished games are saved under "Games with friends" in My
   games (`src/lib/friendGames.ts`), with Analyze and PGN.
7. **Optional TURN relay:** build-time variables `NEXT_PUBLIC_TURN_*`, wired to
   repository variables in the workflow.
8. **Privacy:** the Privacy and About pages explain what is shared.

**Tests:**
- `tests/online.test.ts` (13 tests, part of `npm test`) runs two controllers
  over a simulated network. It covers lost messages, reloads, disconnects,
  rematch, draws, clocks, abandonment, seat takeover, the host losing its copy,
  a third browser, and a lying peer. The forged-result test was checked to fail
  when the protection is removed.
- `tests/online-browser.test.mjs` runs two real browsers through the UI over
  real WebRTC, with a local relay. It covers the join, real-time moves both
  ways, a third browser kept out, reload resume, review arrows, the draw offer,
  resignation, rematch, My games and the disconnect notice. It passes at `/`
  and `/chess-platform`. A separate check confirmed touch play on the default
  3D board across two phones.
- **Not tested here:** the public Nostr relays themselves, because this sandbox
  can't reach them. The production build tries all eight and shows the "can't
  reach relays" warning when blocked. Test once on the live site with two real
  devices.
