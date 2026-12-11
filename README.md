# Riya

A chess site that runs entirely in the browser. You can play bots, solve puzzles, try variants, go over your games, or send a friend an invite link and play them directly. It's a static site with no accounts. The engine runs in your browser, and your progress is saved there too.

Play: https://theraghavraman.github.io/riya/

## What's in it

- Ten bots on Stockfish 19 (WebAssembly), with clocks, takebacks and draw offers. You can save finished games as PGN.
- 100,000 puzzles with a Glicko-2 rating that only counts your first try. There's also a puzzle of the day, themed sets, a timed sprint, a duel mode and a stats page.
- Variants: Chess960, Three-Check, King of the Hill, Crazyhouse, Atomic, Antichess, Horde and Racing Kings, with the rules from Fairy-Stockfish (ffish). Duck Chess and Fog of War are there too but still experimental, plus Bughouse and four-player chess.
- Game Review: every move gets a label, with accuracy, key moments and a retry of your mistakes. There's also an analysis board with engine lines and arrows.
- Lessons from how the pieces move up to checkmates, and an opening library of 3,865 named openings (the CC0 chess-openings data set).
- Trainers for openings (with spaced repetition), endgames, board coordinates and knight routes, plus a position editor and a profile with insights over your games.
- Online play with a friend over WebRTC. The two browsers find each other through public Nostr relays, using Trystero.
- `packaging/` builds an Android APK and a Linux snap from the same site. Both work offline, apart from online play.

## Running it locally

Needs Node 22.15 or newer.

```bash
git clone https://github.com/theraghavraman/riya.git
cd riya
npm install
npm run puzzles:sample
npm run dev
```

`npm install` copies the engine files into `public/`. `puzzles:sample` loads a 60-puzzle sample. The full set comes from `npm run puzzles:import`, which is what the Pages build uses.

Checks:

```bash
npm run typecheck
npm test
npm run build
```

## License

GPL-3.0-only, because Stockfish and Fairy-Stockfish are GPL. The generated sounds are CC0. The puzzle data is CC0 too. Third-party notices and engine source links are in [NOTICE.md](NOTICE.md).
