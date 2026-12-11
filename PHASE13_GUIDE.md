# Riya v0.13.0 — Phase 13: Every opening, and a better tutorial

**Status:** Source implementation delivered and verified locally (§6). Builds on v0.12.0.

## 1. Every named opening

Riya now knows **3,865 named openings** in 149 families, the full ECO range A00 to E99.

**Source and licence:**
- The data is the Lichess **chess-openings** data set, dedicated to the public domain (CC0).
- It is vendored unmodified in `vendor/chess-openings` (commit `48a8c0e`, 20 Nov 2026) with its licence and a `SOURCE.md`.
- The About page and `NOTICE.md` credit it.

**How the catalogue is built:**
- `npm run openings:build` (`scripts/build-openings.mjs`) converts the moves to UCI and writes `src/data/openingCatalog.generated.ts`.
- The file is 398 KB, or 53 KB gzipped. It is one shared chunk, loaded only by pages that use it.
- Names use Riya's British spelling ("Defence", "Centre"). Search accepts either spelling, and accents are optional ("grunfeld defense" finds "Grünfeld Defence").
- `npm test` fails if the generated file doesn't match the vendored data.

**Fast indexing (`src/analysis/fastPosition.ts`):**
- A small position tracker replays the catalogue without chess.js, about 35,000 moves.
- The index of 7,982 positions builds in about 100 ms, the first time it's needed.
- A test checks the tracker against chess.js on every move of every line, plus castling, en passant and promotion cases.

### Where the openings appear

| Place | What changed |
|---|---|
| **Game Review** | "Book" moves and opening names now come from all 3,865 lines, matched by position, so transpositions count. Example: 1.e4 e5 2.Nf3 Nc6 3.Bc4 Nd4 is named "Italian Game: Blackburne-Kostić Gambit". |
| **My games, Profile insights, game report** | Opening names and families use the full catalogue. |
| **Opening library** (`/learn/openings/`) | New; see below. |
| **Opening trainer** | Any library opening can be added to your lines and practised with spaced repetition. Open a line directly with `?line=<id>`. Library lines can be removed. |

**Traps are named, but not called Book.** The catalogue includes traps such as Fool's Mate and Scholar's Mate. A move only counts as Book while the line is still sound. The Book run ends at the first move that loses a mistake's worth (0.20 expected points) or more, allows mate, or is itself checkmate. So in Fool's Mate, 1.f3 e5 are Book, 2.g4 is a Blunder and 2...Qh4# is Best.

### The Opening library

**Browse:**
- All 149 families, each with its ECO range and number of lines; expand one to see its lines.
- **Search** by name, by ECO code ("C42", or "B9" for B90–B99), or by moves ("1. e4 c5 2. Nf3 d6", move numbers optional).
- Filter by first move (1.e4, 1.d4, 1.c4, 1.Nf3, others) and by ECO volume.
- Results come 60 at a time. Lines that share a name show their final moves, so you can tell them apart.

**An opening's page:**
- The board starts from the side that usually plays the opening (defences from Black), with a flip button.
- Step through the moves with clickable move numbers, the arrow buttons or the ← → keys.
- Actions: **Practise as White / Black**, **Explore from here**, **Open in Analysis**, **Copy moves**, and **All <family> lines**.
- The URL (`?o=<id>`) links straight to the opening.

**Explorer:**
- Play any move on the board, or pick a book move from the list.
- The list shows each book move with the opening it leads to, and a bar for how many named lines continue that way.
- The panel shows the name of the deepest named position so far, and whether you're still in the book.
- Back, forward, reset, flip, and ← → keys. The URL (`?view=explore&m=e2e4.c7c5`) restores the position.

## 2. A better tutorial

### More lessons: 24 in 5 units (was 16 in 4)

| Unit | New lessons |
|---|---|
| Winning tricks | **Safe squares** (the attacked-squares drill), **Discovered attacks** (including double check), **Removing the defender** |
| **Endgames** (new unit) | **Mate with king and queen**, **Mate with rooks** (the ladder, then king and rook), **King and pawn** (the square rule and the opposition) |
| Openings and beyond | **Your first openings** (Italian Game and Queen's Gambit as White; the Sicilian and ...d5/...Nf6 as Black), **Opening traps** (deliver and defend Scholar's Mate, deliver Fool's Mate) |

### New kinds of step

- **Guarded drills.** Black pieces attack squares, and the board shows those squares in red. Stopping on one is refused with a reason: "Not there: the bishop on e3 would capture your rook." The safe route costs an extra move, and the drill's best-possible count takes that into account.
- **Play it out against the engine.** In the endgame lessons you finish the position yourself against Stockfish at full strength: mate, or promote and keep the win.
  - The panel shows your move count, the limit and the par.
  - **Show me** draws the engine's best move for you, **Tip** explains the technique, and **Try again** restarts.
  - These games reuse the Endgame trainer's rules for wins, draws and checking a promotion.

### Better to use

- **Stars.** Each lesson earns up to three stars. Three means no mistakes and no hints; two means up to two. Mistakes are wrong moves, wrong answers, wrong squares, unsafe moves and lost games. The best result is kept.
  - The hub shows stars on each lesson and the total out of 72.
  - The completion screen shows your score and offers **Try again for three stars**.
- **Resume.** An unfinished lesson is saved at its step, with its mistakes and hints so far. The hub offers **Resume: The bishop (step 2)**, and the lesson reopens there with a **Start over** link.
- **Keyboard.** → continues once a step is done, and ← goes back.
- **Listen** reads the step aloud with your device's voice.
- **Practise what you learned.** Finished lessons link to matching practice: themed puzzles (fork, pin, discovered attack, remove the defender, back-rank mate…), the Endgame trainer's drills, the coordinate trainer, knight routes and the Opening library.
  - Themed puzzles now take `?theme=<id>` to preselect a theme.
- **Learn navigation** has two tabs: Lessons and Opening library.

## 3. Checked chess

**`tests/lessons.test.ts` (11 tests)** checks every lesson:
- every position is valid;
- every answer, and every scripted reply after each accepted answer, is legal;
- wrong-move notes belong to moves that really are wrong;
- every quiz has exactly one right answer;
- every drill can be finished in its stated best number of moves.

It also checks that the new lessons' chess says what the text claims:
- the double check gives check twice and leaves only a king move;
- the bishop in "Removing the defender" has exactly one defender;
- the unsafe capture in "Safe squares" really is defended;
- every accepted defence against Scholar's Mate stops mate in one, and the wrong knight move allows it;
- the red squares in the explanation are exactly the drill's attacked squares, and the safe route really is longer.

**`tests/lessons-engine.test.ts`** has Stockfish play both sides of every engine game. Each must be won within its limit, and the square-rule example must be a won race:

| Game | Moves to win | Par | Limit |
|---|---|---|---|
| King and queen mate | 7 | 10 | 25 |
| Two-rook ladder | 5 | 7 | 15 |
| King and rook mate | 15 | 17 | 35 |
| King and pawn (promote) | 5 | 5 | 12 |

**`tests/openings.test.ts`** checks:
- the generated data matches the vendored files;
- ids are unique;
- the fast tracker equals chess.js on every move;
- names, transpositions, Book depth, search, filters, the explorer's moves and the side each opening is studied from.

The Game Review tests now cover Fool's Mate: named, Book where sound, then Blunder and Best.

## 4. Fixes found while testing

- A lesson showed "Picked up where you left off" after you simply moved forward. It now appears only when a lesson really opens part-way through.
- "A new best" showed on a first completion; it now needs an earlier, lower score.
- The Listen button's accessible name didn't contain its visible text.
- Library IDs now drop apostrophes (`c42-petrovs-defence`, not `petrov-s`).
- Two engine-game pars were checked against real play, and the pawn ending's par was corrected from 4 to 5.

## 5. Size

| | v0.11.0 | v0.13.0 |
|---|---|---|
| Static JavaScript, gzipped | 598 KB | 718 KB |

Most of the increase is the opening catalogue chunk (53 KB). Pages that don't use openings don't load it. Analysis, Profile and My games do, and their largest-contentful-paint times stay at or under 0.35 s on the local server.

## 6. Verification

| Check | Result |
|---|---|
| `typecheck`; `npm test` (76 + 14 tests) | pass |
| `test:engine` (now includes the lesson games) | pass |
| `test:storage`, `packaging`, `pages`, `puzzles`, phase 5/6/7 and variant unit tests, `audit:production` | pass |
| `build` (39 routes), `test:export`, `test:launch-export` | pass |
| Browser: `browser`, `phase5/6/7`, `variant`, `train`, `review`, `appearance`, `v11`, `online` | pass |
| **New** `test:openings-browser` | pass |
| `test:learn-browser`, extended (stars, keys, Listen, safe squares, resume, an engine game won with Show me) | pass, several runs in a row |
| All 24 lessons played start to finish, including every engine game | 24/24 on desktop 2D and 24/24 on a phone with 3D, no errors or warnings |
| axe-core on every step of every lesson, mid-game and on completion | 0 violations once animations settle |
| Site audit: 44 URLs (including the library, its detail and explorer views, and lessons) × 3 modes, with 2D and 3D | 0 findings, no layout shift on Learn pages |

`test:openings-browser` covers:
- the 149 families and the Najdorf page from Black's side, stepped with keys and buttons;
- search by moves, by ECO code and by name in either spelling;
- the first-move filter;
- practising a line as Black in the trainer, then removing it;
- Copy moves and Open in Analysis;
- the explorer: book moves, names, an off-book move, a link that restores the position, and the way back to the library;
- phone layouts.
