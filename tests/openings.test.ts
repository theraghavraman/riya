// The opening catalogue: generated data is current, every line is legal, the fast position
// index matches chess.js exactly, and names, book depth, search and the explorer work.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Chess } from "chess.js";
import { applyUci, fenKey, keyOf, startPosition } from "../src/analysis/fastPosition";
import { continuations, movesText, nameAlong, naturalSide, normalize, openingById, openingFamilies, openingIndex, openings, parseMoveQuery, sanLineOf, searchOpenings } from "../src/analysis/openingCatalog";
import { bookInfo, isBookPosition, openingNameAt } from "../src/analysis/openingBook";
import { OPENING_TOTAL } from "../src/data/openingCount";
import { LESSONS } from "../src/lib/lessons";
// @ts-expect-error: plain JavaScript build script
import { buildCatalog, render, britishName } from "../scripts/build-openings.mjs";

const fensOf = (moves: string) => { const c = new Chess(); const f = [c.fen()]; for (const m of moves.split(" ")) { c.move(m); f.push(c.fen()); } return f; };

test("the generated catalogue matches the vendored Lichess data", () => {
  assert.equal(readFileSync("src/data/openingCatalog.generated.ts", "utf8"), render(buildCatalog()), "run npm run openings:build");
  assert.equal(britishName("Sicilian Defense: Center Variation"), "Sicilian Defence: Centre Variation");
  const all = openings();
  assert.equal(all.length, 3865);
  assert.equal(OPENING_TOTAL, all.length, "src/data/openingCount.ts matches the data");
  for (const l of LESSONS) for (const st of l.steps) if (st.text.includes("named openings")) assert.ok(st.text.includes(all.length.toLocaleString("en-GB")), l.id);
  assert.equal(new Set(all.map(e => e.id)).size, all.length, "ids are unique");
  for (const e of all) {
    assert.match(e.eco, /^[A-E]\d\d$/);
    assert.match(e.id, /^[a-e]\d\d-[a-z0-9-]+$/);
    assert.ok(!/Defense|Center/.test(e.name), e.name);
    assert.equal(e.family, e.name.split(":")[0]);
  }
  assert.equal(openingFamilies().reduce((n, f) => n + f.entries.length, 0), all.length);
  assert.ok(openingFamilies().length >= 140);
});

test("fast position keys equal chess.js on every ply of every line", () => {
  let plies = 0;
  for (const e of openings()) {
    const c = new Chess(), p = startPosition();
    for (const m of e.uci) {
      const mv = c.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });
      assert.ok(mv, `${e.name}: ${m}`);
      applyUci(p, m);
      assert.equal(keyOf(p), fenKey(c.fen()), `${e.name} after ${m}`);
      plies++;
    }
  }
  assert.ok(plies > 30000);
  // Castling, en passant and promotion, which the catalogue rarely reaches, are exact too.
  const c = new Chess("r3k2r/1P6/8/3pP3/8/8/8/R3K2R w KQkq d6 0 1"), p = { board: [...("r...k..r" + ".P......" + "........" + "...pP..." + "........".repeat(3) + "R...K..R")], turn: "w" as "w" | "b", castling: "KQkq" };
  assert.equal(keyOf(p), fenKey(c.fen()));
  for (const m of ["e5d6", "e8g8", "b7b8q", "f8b8", "h1h7", "b8b1", "a1b1"]) {
    c.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] }); applyUci(p, m);
    assert.equal(keyOf(p), fenKey(c.fen()), `after ${m}`);
  }
});

test("opening names, book depth and transpositions", () => {
  assert.equal(bookInfo(fensOf("d4 Nf6 c4 e6 Nc3 Bb4")).name, "Nimzo-Indian Defence");
  assert.equal(bookInfo(fensOf("c4 e6 d4 Nf6 Nc3 Bb4")).name, "Nimzo-Indian Defence", "a transposition is recognised");
  const b = bookInfo(fensOf("e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5"));
  assert.equal(b.name, "Italian Game: Blackburne-Kostić Gambit"); assert.equal(b.eco, "C50"); assert.equal(b.namedAt, 6);
  assert.equal(b.bookPlies, 6, "Nxe5 is not in the book");
  assert.equal(bookInfo(fensOf("e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5")).name?.startsWith("Sicilian Defence: Najdorf Variation"), true);
  assert.deepEqual(bookInfo(["8/8/8/4k3/8/8/8/4K3 w - - 0 1"]), { bookPlies: 0, name: null, namedAt: 0 });
  // The trainer's longer main lines stay in the book.
  const kid = fensOf("d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6 d5 Ne7");
  assert.ok(isBookPosition(kid[kid.length - 1]));
  assert.equal(openingNameAt(fensOf("e4 c6")[2]), "Caro-Kann Defence");
  assert.equal(nameAlong(["e2e4", "e7e5", "g1f3", "b8c6", "f1b5"])?.name, "Ruy Lopez");
});

test("search by name, ECO and moves; filters", () => {
  assert.equal(searchOpenings("najdorf")[0].name, "Sicilian Defence: Najdorf Variation");
  assert.ok(searchOpenings("sicilian defense").length > 300, "either spelling matches");
  assert.equal(searchOpenings("reti")[0].family, "Réti Opening");
  assert.equal(searchOpenings("grunfeld")[0].family, "Grünfeld Defence");
  assert.ok(searchOpenings("B90").every(e => e.eco === "B90"));
  assert.ok(searchOpenings("b9").every(e => e.eco.startsWith("B9")));
  const najdorf = searchOpenings("1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6");
  assert.equal(najdorf[0].name, "Sicilian Defence: Najdorf Variation");
  assert.ok(najdorf.length > 10 && najdorf.every(e => e.uci.length >= 10), "every line continues from that position");
  assert.deepEqual(parseMoveQuery("e4 e5 nf3"), ["e2e4", "e7e5", "g1f3"]);
  assert.equal(parseMoveQuery("e4 e4"), null);
  assert.equal(parseMoveQuery("caro kann"), null);
  assert.ok(searchOpenings("", { first: "d2d4" }).every(e => e.uci[0] === "d2d4"));
  assert.ok(searchOpenings("", { first: "other" }).every(e => !["e2e4", "d2d4", "c2c4", "g1f3"].includes(e.uci[0])));
  assert.ok(searchOpenings("gambit", { volume: "C" }).every(e => e.eco[0] === "C" && /gambit/i.test(e.name)));
  assert.equal(normalize("Grünfeld Defense, Center!"), "grunfeld defence centre");
});

test("explorer continuations, SAN, sides and ids", () => {
  const start = continuations(new Chess().fen());
  assert.equal(start[0].uci, "e2e4");
  assert.equal(start[0].named?.name, "King's Pawn Game");
  assert.ok(start.length >= 15, "most first moves have a name");
  const afterE4 = continuations(fensOf("e4")[1]);
  assert.ok(afterE4.some(c => c.uci === "c7c5" && c.named?.name === "Sicilian Defence"));
  const e = searchOpenings("Najdorf Variation, English Attack")[0];
  assert.equal(openingById(e.id), e);
  assert.equal(movesText(sanLineOf(e.uci)).slice(0, 18), "1. e4 c5 2. Nf3 d6");
  assert.equal(naturalSide(e), "w", "the English Attack is White's choice");
  assert.equal(naturalSide(searchOpenings("Sicilian Defence: Najdorf Variation")[0]), "b");
  assert.equal(naturalSide(searchOpenings("Ruy Lopez: Berlin Defence")[0]), "b");
  assert.equal(naturalSide(searchOpenings("Italian Game: Evans Gambit")[0]), "w");
  assert.equal(naturalSide(searchOpenings("Queen's Gambit Declined")[0]), "b");
  assert.equal(naturalSide(searchOpenings("Albin Countergambit")[0]), "b");
  assert.ok(openingIndex().book.size > 7000);
});
