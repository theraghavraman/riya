# Riya

A chess site that runs entirely in the browser. You can play bots, solve puzzles, try variants, go over your games, or send a friend an invite link and play them directly. There's no server and no account. The engine runs on your machine and your progress stays in your browser.

Play: https://theraghavraman.github.io/riya/

## What's in it

- **Bots.** Ten opponents on Stockfish 19 (WebAssembly), with clocks, takebacks and draw offers. Finished games can be saved as PGN.
- **Puzzles.** 100,000 puzzles with a Glicko-2 rating that only counts your first try. There's also a puzzle of the day, themed sets, a timed sprint, a duel mode and a stats page.
- **Variants.** Chess960, Three-Check, King of the Hill, Crazyhouse, Atomic, Antichess, Horde and Racing Kings (rules from Fairy-Stockfish via ffish). Also Duck Chess and Fog of War (both experimental), plus Bughouse and four-player chess.
- **Analysis.** A study board where you can load a game and go through it with the engine, with move arrows.
- **Play a friend.** Peer-to-peer over WebRTC, using public Nostr relays to find each other (Trystero). Nothing passes through a server of mine.
- **Apps.** `packaging/` builds an Android APK and a Linux snap from the same site. Both work offline, except online play.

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
