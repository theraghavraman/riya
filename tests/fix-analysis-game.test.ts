// Analysis fixes: a new line keeps the game's details, Chess960 and multi-game
// PGN files get a clear message, move numbers follow a FEN start, and the review's
// double-check pass is never the shallower search.
import { test } from "node:test";
import assert from "node:assert/strict";
import { appendMove, DEFAULT_MOVETIME, exportStudy, firstPgnGame, moveNumber, parseStudy } from "../src/analysis/game";
import { refineBudget } from "../src/analysis/review";

const pgn = '[Event "Club night"]\n[White "Asha"]\n[Black "Ben"]\n[Result "0-1"]\n[Termination "Normal"]\n\n1. f3 e5 2. g4 Qh4# 0-1';

test("8: a move played on the board keeps the headers, with an open result", () => {
  const s = parseStudy(pgn, "pgn");
  const alt = appendMove(s, 1, { from: "d7", to: "d5" });
  assert.equal(alt.headers.Event, "Club night");
  assert.equal(alt.headers.White, "Asha");
  assert.equal(alt.headers.Black, "Ben");
  assert.equal(alt.headers.Result, "*");
  assert.equal(alt.headers.Termination, undefined);
  assert.equal(s.headers.Result, "0-1", "the original is untouched");
  assert.match(exportStudy(alt), /\[White "Asha"\][\s\S]*1\. f3 d5 \*/);
});

test("8: a Chess960 PGN gets the friendly message, not the parser's", () => {
  const c960 = '[Variant "Chess960"]\n[SetUp "1"]\n[FEN "bqnb1rkr/pp3ppp/3ppn2/2p5/5P2/P2P4/NPP1P1PP/BQ1BNRKR w HFhf - 2 9"]\n\n9. g3 Nc4 10. O-O *';
  assert.throws(() => parseStudy(c960, "pgn"), { message: "Game Review currently supports standard chess only." });
  assert.equal(parseStudy('[Variant "Standard"]\n\n1. e4 *', "pgn").moves.length, 1);
});

test("8: a file with several games loads the first, with a note", () => {
  const multi = '[Event "One"]\n\n1. e4 { [%clk 0:03:00]\n[not a tag] } e5 1-0\n\n[Event "Two"]\n\n1. d4 d5 0-1\n';
  const s = parseStudy(multi, "pgn");
  assert.deepEqual(s.moves.map((m) => m.san), ["e4", "e5"]);
  assert.equal(s.headers.Event, "One");
  assert.match(s.note ?? "", /only the first/);
  assert.equal(parseStudy(pgn, "pgn").note, undefined);
  assert.deepEqual(firstPgnGame("1. e4 e5 *"), { pgn: "1. e4 e5 *", more: false });
});

test("10: move numbers follow the FEN's own move number and side", () => {
  const s = parseStudy("4k3/8/8/8/8/8/4P3/4K3 b - - 0 16", "fen");
  const a = appendMove(s, 0, { from: "e8", to: "d7" });
  const b = appendMove(a, 1, { from: "e2", to: "e4" });
  assert.equal(moveNumber(b.moves[0]), 16);
  assert.equal(b.moves[0].color, "b");
  assert.equal(moveNumber(b.moves[1]), 17);
  assert.equal(moveNumber(parseStudy(pgn, "pgn").moves[3]), 2);
});

test("11: the double check never has less time than the first pass", () => {
  for (const depth of [8, 12, 14, 18]) assert.ok(refineBudget(depth).movetime >= DEFAULT_MOVETIME, `depth ${depth}`);
});
