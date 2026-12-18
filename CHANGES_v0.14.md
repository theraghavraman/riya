# Riya v0.14.2: home page and theme polish

- The home page buttons wrap cleanly on phones, with even spacing and no stray
  indent on the second row.
- The nine "More from Riya" cards sit in a tidy three-by-three grid on wide
  screens, line up their "Explore" links, and lift slightly on hover.
- Headings and paragraphs wrap in balanced lines, and selected text uses the
  palette's accent.
- The mobile Menu closes when you tap outside it, and its arrow flips while open.
- Switching between light and dark fades instead of snapping, and the browser's
  address bar and phone status bar now follow the chosen theme and palette.
- Fixed a backup test that only failed under the website's /riya path, which
  stopped the v0.14 deploy.

# Riya v0.14.1: bot games no longer go idle

Bot games could sit still mid-game, with the bot "thinking" and never moving. The
engine worker can stall or be stopped by the browser without any error (most
often the multi-threaded build, or a phone freezing a background tab). The game
then waited up to 30 seconds, tried one restart, and stopped with the error panel.

- A watchdog now checks every bot move. If no move arrives within the bot's own
  search time plus 8 seconds, or the engine fails, the engine is replaced and the
  same position asked again, up to three times per move, before the Restart
  engine panel shows. The bot's clock is paused meanwhile, and the screen says
  "Restarting the engine…" instead of nothing.
- The watchdog doesn't count time while the page is hidden, so leaving the app
  for a while doesn't trigger a needless restart.
- Bot games always use the single-threaded engine. The bots play limited-strength
  moves that don't need extra threads, and this build is the steadiest in every
  browser. Analysis still uses the multi-threaded build where it works.
- When the multi-threaded build breaks or stalls, the device remembers it for a
  week, so a reload doesn't run into the same stall again.
- A search with a broken time limit (not a number) no longer crashes the engine.
- A search cut short is retried instead of ending the game with an error.

New tests: tests/fix-bot-watchdog.test.ts (a silently stalled engine, every engine
stalling, Restart after the panel, a takeback during a stall, broken limits, the
engine choice).

# Riya v0.14.0: fixes and polish

A full review of v0.13.0 found about 35 bugs. This release fixes them. Every fix has a unit test where the logic allows it (`tests/fix-*.test.ts`, now part of `npm test`).

## Playing bots
- The game-over dialog no longer keeps pulling focus back to "Play again".
- You can premove a recapture (a move onto a square your own piece holds now).
- Leaving or reloading during a game asks first, and "Reload page" on an engine error asks too.
- Resigning before two moves aborts the game: it isn't saved or rated, and the button says "Abort". Resigning while the engine is broken is unrated.
- You can't offer a draw while the bot is thinking (it used to judge the offer on its old evaluation).
- Coach searches (eval bar, hint, threat) no longer hold up the bot's reply and eat its clock.
- No clock runs before the first move.
- A stalled engine no longer costs the bot clock time while it restarts; each search has its own timeout.
- Typing moves keeps focus between turns, and the 3D board's squares stay focusable.
- Keyboard shortcuts don't fire behind the game-over dialog; the premove hint isn't re-read by screen readers every turn.
- One unreadable saved game no longer blocks every future save (it is skipped and backed up).
- The bot page works over plain http (UUID fallback).

## Puzzles, training and lessons
- Bad saved puzzle data no longer crashes Stats, Sprint, Train and Profile.
- Puzzle of the Day follows your local date and moves on when an open tab is shown the next day.
- Rated puzzles can't be skipped by reloading (an undecided one counts as a miss), and puzzles you have already seen aren't served as rated.
- Puzzles always show the promotion picker, even with Auto-queen on, so underpromotion puzzles can be solved.
- Puzzles accept typed moves.
- Opening reviews only move up a box when they are due, and come due at the start of the day.
- "Sharp eye" and "Book learner" badges are kept after a setback (peak rating, best box).
- The Train page counts due lines from the Opening library and shows the real lesson count (24).
- Clicking the same wrong quiz answer twice no longer counts two mistakes.
- Arrow keys in lessons don't change step while you move a piece with the keyboard.
- "Solved" counts are labelled "first try", which is what they count.

## Online play
- An opponent can no longer rewrite a finished game's result, claim a false checkmate, overwrite your clock times, claim more time than they had, or undo moves with a conflicting sync.

## Analysis and backups
- The eval bar number is readable when the board is flipped.
- Playing a move on an imported game keeps the player names and event.
- A Chess960 PGN gets the friendly "standard chess only" message; a file with several games loads the first one and says so.
- Arrow keys keep working after you click a move or the navigation buttons.
- Move numbers are right for games that start from a FEN.
- The "double-check" pass of Game Review never replaces a deeper first result with a shallower one.
- Backups move between the website and the Android/desktop apps.
- A restore that runs out of storage puts everything back instead of leaving half-restored data.

## Copy
- Home, Learn and Train pages say 24 lessons (was 16); the Auto-queen setting describes the new puzzle behaviour.

## Checks run
`npm run typecheck`, `npm test`, the storage, packaging, pages, phase 5–7, variant, puzzle, engine (real Stockfish) and bot suites, `npm run build` at `/` and at `/riya`, and the export and launch checks all pass. The Playwright browser suites were not run (no browser was available), so the UI changes are checked by typecheck and unit tests only; the workflow will run the browser suites before deploying.
