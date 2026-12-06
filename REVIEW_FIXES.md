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
