# Riya v0.12.0 — Phase 12: Learn

**Status:** Source implementation delivered and verified locally (§5). Builds on v0.11.0.

A new **Learn** section (`/learn/`) teaches chess from zero in 16 short, hands-on lessons. You learn by doing: every lesson has squares to find, stars to collect, moves to find or questions to answer, with feedback and hints. It sits in the main menu between Play and Puzzles. There is also a card on the home page and the first card in Train.

## 1. The lessons

| Unit | Lessons |
|---|---|
| **1. First steps** | Meet the board · The rook · The bishop · The queen · The king · The knight · The pawn |
| **2. Rules of the game** | Capturing and piece values · Check · Checkmate and stalemate · Special moves (castling, promotion, en passant) |
| **3. Winning tricks** | Forks · Pins and skewers · Checkmate patterns (ladder, kiss of death, smothered mate) |
| **4. Playing well** | Opening principles · Getting the most from Riya (a tour of Play, Review, Practise and Track) |

Together they have 68 steps: 30 explanations, 21 moves to find, 10 star drills, 6 questions and 1 square-finding round. Each step is one of these five kinds:

| Kind | What you do |
|---|---|
| **Explanation** | Read a short text next to a board with arrows and ringed squares. |
| **Find the square** | Click squares by name on a board with coordinates. A wrong click tells you which square you hit. |
| **Star drill** | Move one piece to collect gold stars and capture black pieces. The panel shows your move count and the best possible count, worked out by a search. **Hint** draws the next move of a best route, **Restart** starts over, and "Perfect" means you matched the best possible count. Your own pieces block; the knight jumps them. |
| **Find the move** | Play the right move in a real position. Some tasks have several good answers, such as any good first move. Mate tasks accept any checkmate. Some continue with a scripted reply (fork, then win the rook). Wrong moves get specific feedback, e.g. "That's stalemate, a draw" or "the knight is protected by the rook on d8". **Hint** first gives a clue, then shows the move. |
| **Question** | Choose an answer. Each choice explains why it is right or wrong, and you can try again. |

Continue stays off until you've done the exercise, so you can't skip one. You can always go back. When you finish a lesson, a completion screen points to the next one. The hub shows your progress, ticks finished lessons and offers **Continue: <next lesson>**.

The lessons use your board finish, piece set and 2D or 3D view, and the board controls are right under the board. In 3D, every square can be reached and played with the keyboard. One board stays loaded for the whole lesson, so a new step appears at once and responds to the first click. Pieces snap to each new step's position and glide during your own moves.

Finishing a lesson records the day for your practice streak. There are two new achievements: **Class is in** (first lesson) and **Graduate** (all 16). Progress is stored on this device as `lessons-v1` and is included in the backup file.

## 2. Files

| File | Purpose |
|---|---|
| `src/lib/lessons.ts` | Lesson content (units, lessons, steps), star-drill movement and best-route search, answer checking, mate feedback and progress. |
| `src/components/learn/Learn.tsx` | The hub, the lesson player and the completion screen. The URL is `/learn/?lesson=<id>`, and Back/Forward work. |
| `src/components/learn/LessonSteps.tsx` | The five step views and the lesson panel. Steps hand their board to the player, which keeps one board mounted. |
| `src/app/learn/page.tsx` | The route. |
| `Board.tsx` / `SpatialBoard.tsx` | New `star` square mark (2D and 3D), and an `instant` option that shows a new position without animating to it. |
| `achievements.ts`, `Profile.tsx`, `NavLinks.tsx`, `TrainHub.tsx`, `app/page.tsx` | Achievements, the menu link and the entry cards. |

## 3. Checked chess

`tests/lessons.test.ts` (9 tests) checks every lesson:
- every position is valid;
- every accepted answer and scripted reply is legal;
- every move with its own wrong-move note really is wrong;
- every quiz has exactly one right answer.

It also checks that the chess says what the text claims:
- the "check" positions start in check, and their accepted answers are exactly the legal moves;
- the stalemate and checkmate examples really are stalemate and checkmate;
- the free bishop really is unprotected, and the defended knight really is defended;
- the pin really leaves the knight with no legal move;
- en passant is available where the lesson says.

Every star drill must be solvable. Following the hint route must finish in exactly the best possible number of moves (3–6 moves across the 10 drills).

## 4. Fixes found while testing

- **First click after a new step was lost in 2D.** Every step remounted the 2D board, which then ignored clicks for about 250 ms and flashed. The lesson player now keeps one board mounted for the whole lesson, hidden during steps without a board.
- **Pieces slid between unrelated positions.** With one board kept, pieces would have glided from one step's position to the next. A new `instant` board option makes them snap there instead.
- **The 3D board overflowed on phones.** Its width calculation widened the single-column layout. The column is now set explicitly.
- **Known, not new:** in a fast synthetic test, about 1 in 125 click pairs made within 50 ms of each other was lost while the previous move was still animating. This happens in the 2D board library and affects all boards. The browser test waits for each move to land, as a player would.

## 5. Verification

| Check | Result |
|---|---|
| `npm run typecheck`, `npm test` (now 69 + 14 tests) | pass |
| `test:engine`, `test:storage`, `test:packaging`, `test:pages`, `test:puzzles`, phase 5/6/7 and variant unit tests | pass |
| `build`, `test:export`, `test:launch-export` (now 38 routes), `audit:production` | pass |
| Browser: `browser`, `phase5/6/7`, `variant`, `train`, `review`, `appearance`, `v11`, `online` | pass |
| **New** `test:learn-browser` | pass, 5 runs in a row |
| Every lesson played start to finish by script, every step | 16/16 on desktop 2D and 16/16 on a phone with 3D, with no errors or warnings |
| axe-core on every step of every lesson (desktop light 2D, phone dark 3D) | 0 violations, no sideways scrolling |
| Site audit: 37 routes + the Learn hub and a lesson page, × desktop light, desktop dark and mobile, with 2D and with 3D | 0 findings; layout shift on Learn is 0 |

`test:learn-browser` covers:
- the hub, the menu link, and both reaching a lesson from the hub and opening one by its link;
- explanations, square finding with feedback, questions with wrong and right answers;
- star drills with captures, hint, restart and the best-move count;
- a fork with a scripted reply, mate feedback, castling, and promotion through the piece picker (a wrong piece is explained);
- a 3D drill played by keyboard;
- the completion screen, hub progress and the achievement;
- phone layouts in 2D and 3D.

The test runs in CI after `test:v11-browser`.
