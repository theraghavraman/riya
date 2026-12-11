# Riya v0.11.0 — Phase 11: Coach, rating, insights and sharing

**Status:** Source implementation delivered and verified locally (§6). Builds on v0.10.0.

This phase does two things:
- **Closes the gaps with chess.com's game loop:** help while you play, a report as soon as the game ends, a rating, insights over many games, arrows on the board and share links.
- **Fixes what a full audit found:** accessibility, layout shift, sound warnings and font loading.

Everything still runs on your device. Nothing needs an account or a server.

## 1. While you play a bot

**Coach row** (under the typed-move box):

| Button | What it does |
|---|---|
| **Hint** | Draws the engine's best move as a purple arrow and names it ("Hint: Nf3 (knight to f3)"). |
| **Threat** | Shows what the bot would play if it could move again, as a red arrow. Mate threats are called out. It is off while you're in check. |
| **Eval bar** | Shows a live evaluation bar beside the board, updated on each of your moves. |

Each button marks the game as **assisted**. A takeback does the same. Assisted games are saved and reviewed as usual, but they don't change your rating. The game report says "Unrated (help used)".

**Drawing on the board** works on every board, 2D and 3D:

| Action | Result |
|---|---|
| Right-drag | Draws an arrow |
| Right-click | Draws a ring |
| Hold Shift / Ctrl (⌘) / Alt while drawing | Red / blue / orange instead of green |
| Draw the same mark again | Removes it |
| Draw it in a different colour | Recolours it |
| Left click, or any move | Clears all marks |

`src/components/board/annotations.ts` holds the logic, and `Board.tsx` / `SpatialBoard.tsx` render the marks.

**Moves out loud.** Every move is announced to screen readers ("Fennick played knight takes e5, check"). The new **Speak moves** setting also reads moves aloud. It prefers a voice that runs on your device (`src/lib/speech.ts`).

## 2. When the game ends

The game-over dialog now includes a **game report** (`src/components/game/GameReport.tsx`):
- **Quick review.** As soon as the game ends, the idle game engine reviews it at depth 12 (MultiPV 2, at most 350 ms per position). The report shows accuracy for you and the bot, and counts of brilliant, great, best, inaccuracy, mistake, miss and blunder moves for each side. It also names the opening. A progress bar shows while it runs, and leaving the page cancels it.
- **Your rating and its change**, for example "1240 (+14)". It reads "Unrated (help used)" for assisted games.
- **Game Review** opens the full, deeper review as before. If you close the dialog, the report stays in the side panel.

Each review, quick or full, saves a short summary for that game (`src/lib/reviewSummaries.ts`): accuracy and per-phase accuracy for each side, move counts and the opening. My games and the Profile use these summaries, so the engine never has to run again. A full Game Review replaces the quick summary when it finishes, as long as the game came from My games or straight from the game you just played.

## 3. Rating, insights and the archive

**Bot rating** (`src/lib/botRating.ts`):
- Uses Glicko-2 over your unassisted bot games, in date order. Each bot counts at its listed strength with RD 60, and you start at 1200.
- Your first games move the number a lot. It is marked provisional ("?") until it settles.
- **Bot setup** shows your rating, marks the closest fair match among the bots and offers to pick it for you.

**Profile → Insights** (`src/lib/insights.ts`, `src/components/train/Insights.tsx`):
- New tiles: **Bot rating** and **Avg accuracy** (last 10 reviewed games).
- **Rating line** and **accuracy trend** charts. The accuracy chart compares your last 5 games with the 5 before.
- **Accuracy by phase:** opening, middlegame and endgame, averaged over your reviewed games.
- **Blunders, mistakes and misses per game.**
- **Results by opening**, split by the colour you played: games, W–D–L, score and accuracy. Openings are found from the move list, using the 110-line opening book.
- **A focus tip**, one sentence on the most useful thing to work on. It picks the most pressing of: frequent blunders, a weak phase, or a losing opening. It points to the trainer that helps.

**My games** now has:
- Filters by result, your colour, opponent and opening name.
- A live count of matching games.
- **Opening** and **Accuracy** columns, with the accuracy chip coloured by band.

## 4. Sharing

Both actions sit under the board on the Analysis page:
- **Copy share link** puts the game in the link itself: `…/analysis/#g=z…`. The PGN is deflated (`CompressionStream`) and base64url-encoded, so a 40-move game fits in about 250–400 characters. The game rides in the `#fragment`, which browsers never send to a server, so only the people you give the link to can see it. Opening the link loads the game, ready to review. `src/lib/shareLink.ts` rejects damaged links and anything that expands beyond 240 kB.
- **Save image** downloads an 800 × 844 PNG of the position you're looking at. It uses your board colours and piece set, highlights the last move and shows coordinates. A caption reads "White vs Black · after 23. Nxe5". The picture is drawn in the browser (`src/components/board/boardImage.tsx`): the pieces are rendered once off-screen, composed into one SVG and rasterised on a canvas.

## 5. Audit fixes

A full audit covered every one of the 37 routes in three modes (desktop light, desktop dark and mobile), with axe-core accessibility rules, console warnings, failed requests, overflow, LCP and CLS. It ran with the 3D board, then again with the 2D board and saved games, review summaries and an assisted game loaded. It found:

| Finding | Fix |
|---|---|
| 48 × `aria-prohibited-attr`, 9 × required children/parent | The 3D board labels squares only when they can be pressed. Coordinates moved to a hidden layer. A read-only board is one image with a spoken summary of the position (`describePosition`). The Train board uses proper grid rows. |
| 30 × name/visible-text mismatch | Coordinates on the Train board and variant boards moved into their own hidden layer. Piece-set buttons are named by their visible text. Bughouse reserve buttons include their count. |
| 2D board pieces were unnamed buttons | Each piece is now named, for example "White knight on g1". |
| Colour contrast (3), scrollable regions that couldn't be focused | Contrast raised. Scrollable tables can be focused and are labelled. |
| No `<h1>` on the mobile game screen | Added a visually hidden heading. |
| 9 × "AudioContext was not allowed to start" | Sound starts only after your first tap or key press. |
| Layout shift 0.48 on Analysis | Was the web font swapping in and wrapping the header buttons. Fixed with a font preload in every page, a size-matched fallback font and a grid header. |
| Layout shift from the footer on pages that load saved data, and 0.061 on Train | The main area now has a minimum height, and the streak card always takes its space. |

**Result after the fixes:**
- Zero accessibility violations, console warnings, failed requests or overflow on all 37 routes × 3 modes, with both board views and with seeded data.
- The bot game screen and the game-over dialog are also clean on desktop and in mobile dark mode.
- Every layout-shift score is ≤ 0.031, and the largest LCP is under 0.45 s on the local server.

## 6. Verification

| Check | Result |
|---|---|
| `npm run typecheck` | pass |
| `npm test` (now includes `tests/insights.test.ts`, 8 tests) | 60 + 14 pass |
| `test:engine`, `test:storage`, `test:packaging`, `test:pages`, `test:puzzles`, `test:phase5/6/7-unit`, `test:variant-unit` | pass |
| `build`, `test:export`, `test:launch-export`, `audit:production` | pass |
| Browser: `browser`, `phase5/6/7`, `variant`, `train`, `review`, `appearance`, `online` (relay build) | pass |
| **New** `test:v11-browser` | pass |
| `test:puzzle-browser` | not run here: it needs the full 100,000-puzzle import, which CI downloads |

`test:v11-browser` covers:
- move announcements and speech;
- right-click arrows and rings in 2D and 3D;
- hint, threat and eval bar;
- an assisted game reported as unrated, then a rated loss with its rating change;
- the quick review, in the dialog and in the side panel;
- the bot-setup rating line;
- My games filters and accuracy;
- profile insights;
- a share link that reopens the game;
- a PNG that is checked by its signature and size;
- no page errors.

CI runs it after the appearance tests.

## 7. Compared with chess.com, honestly

**Where Riya is now level or ahead:**
- **Game Review has no limit.** On chess.com's free plan you get one full Game Review a day, and unlimited reviews need Premium ([chess.com plans](https://support.chess.com/en/articles/8562418-what-does-each-level-of-membership-get-me)). Riya reviews every game, on your device, with a deeper double-check of key moments.
- **Insights are free.** On chess.com, Insights are a Premium feature. Riya's are smaller in scope, but you get them with no account.
- **Privacy.** There is no account, no tracking and no ads. Share links never touch a server.
- **Coach help and drawing on the board** match chess.com's assisted bot play and analysis arrows.
- **Themes and pieces:** 19 board finishes, 7 piece sets, 6 3D materials and 6 accent colours, all available offline.
- **Variants:** twelve of them, including bughouse and four-player, all free.
- **Accessibility:** a typed-move box, blindfold mode, spoken moves and a 3D board you can drive with the keyboard.

**Where chess.com stays ahead, and why Riya can't simply copy it:**
- **A rated pool of real players and matchmaking.** That needs servers and an anti-cheat system. Riya's online play is friend-to-friend and unrated.
- **Master game databases and the opening explorer.** That data is licensed and served from servers. Riya's explorer uses only your own games.
- **Video lessons, a written course library, coaches and clubs.** These are content and community, not code.
- **Cloud engines and tablebases.** Riya's engine is as strong as your device. A phone reviews more slowly than a data centre.
- **Cross-device sync.** Riya uses a backup file instead.

So Riya can be better at everything that runs on your device. The network-dependent parts of chess.com are a different kind of product.

## 8. New storage keys

| Key | Holds |
|---|---|
| `review-summaries-v1` | Per-game accuracy, phases, counts and opening (keeps 500) |
| `assisted-games-v1` | IDs of games where help was used |
| `preferences-v1` | Gains `speakMoves` |

All of these are included in the profile backup file. `analysis-import-id` is a one-off session hand-over and isn't stored.
