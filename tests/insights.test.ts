// v0.11: drawing on the board, spoken moves, bot rating, review summaries, insights and share links.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Chess } from "chess.js";
import { drawColor, toggleAnnotation, DRAW_COLORS } from "../src/components/board/annotations";
import { sanToWords } from "../src/lib/speech";
import { ASSISTED_KEY, computeBotRating, loadAssisted, markAssisted, suggestedBot, type RatedGame } from "../src/lib/botRating";
import { loadReviewSummaries, saveReviewSummary, summarize, REVIEW_SUMMARIES_KEY } from "../src/lib/reviewSummaries";
import { accuracyTrend, filterGames, focusTip, mistakeTotals, NO_FILTERS, openingFamily, openingOfPgn, openingRecords, outcomeFor, phaseInsights, type InsightGame } from "../src/lib/insights";
import { decodeGame, encodeGame, shareUrl, tokenFromHash } from "../src/lib/shareLink";
import { BASE_PATH } from "../src/lib/sitePaths";
import { passTurn } from "../src/components/game/CoachTools";
import { BOTS } from "../src/lib/bots";
import type { Review } from "../src/analysis/review";

function memory() { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); }, m }; }
const EMPTY = { arrows: [], circles: [] };

test("annotations: right-drag draws arrows, right-click rings squares, same colour toggles off", () => {
  assert.equal(drawColor({}), DRAW_COLORS.green);
  assert.equal(drawColor({ shiftKey: true }), DRAW_COLORS.red);
  assert.equal(drawColor({ ctrlKey: true }), DRAW_COLORS.blue);
  assert.equal(drawColor({ metaKey: true }), DRAW_COLORS.blue);
  assert.equal(drawColor({ altKey: true }), DRAW_COLORS.orange);
  let a = toggleAnnotation(EMPTY, "e2", "e4", DRAW_COLORS.green);
  assert.deepEqual(a.arrows, [{ from: "e2", to: "e4", color: DRAW_COLORS.green }]);
  a = toggleAnnotation(a, "e4", "e4", DRAW_COLORS.red);
  assert.deepEqual(a.circles, [{ square: "e4", color: DRAW_COLORS.red }]);
  a = toggleAnnotation(a, "e2", "e4", DRAW_COLORS.blue); // a different colour recolours
  assert.equal(a.arrows.length, 1); assert.equal(a.arrows[0].color, DRAW_COLORS.blue);
  a = toggleAnnotation(a, "e2", "e4", DRAW_COLORS.blue); // the same colour removes it
  assert.equal(a.arrows.length, 0);
  a = toggleAnnotation(a, "e4", "e4", DRAW_COLORS.red);
  assert.equal(a.circles.length, 0);
});

test("moves in words", () => {
  assert.equal(sanToWords("e4"), "pawn to e4");
  assert.equal(sanToWords("Nxe5+"), "knight takes e5, check");
  assert.equal(sanToWords("exd5"), "e pawn takes d5");
  assert.equal(sanToWords("O-O"), "castles kingside");
  assert.equal(sanToWords("O-O-O#"), "castles queenside, checkmate");
  assert.equal(sanToWords("e8=Q+"), "pawn to e8, promotes to queen, check");
  assert.equal(sanToWords("Rad1"), "rook from a to d1");
  assert.equal(sanToWords("Qh4xe1#"), "queen from h4 takes e1, checkmate");
});

const g = (id: string, botId: string, result: RatedGame["result"], playerColor: RatedGame["playerColor"], day: number): RatedGame =>
  ({ id, botId, result, playerColor, createdAt: new Date(Date.UTC(2026, 0, day)).toISOString() });

test("bot rating: Glicko-2 from 1200, wins against strong bots raise it, assisted games don't count", () => {
  const empty = computeBotRating([]);
  assert.equal(empty.rating, 1200); assert.equal(empty.games, 0); assert.ok(empty.provisional);
  const strong = BOTS[BOTS.length - 1], weak = BOTS[0];
  const wins = computeBotRating([g("a", strong.id, "1-0", "w", 1), g("b", strong.id, "0-1", "b", 2)]);
  assert.ok(wins.rating > 1500, `rating ${wins.rating}`);
  assert.equal(wins.history.length, 2);
  const losses = computeBotRating([g("a", weak.id, "0-1", "w", 1), g("b", weak.id, "1-0", "b", 2)]);
  assert.ok(losses.rating < 900, `rating ${losses.rating}`);
  const assisted = computeBotRating([g("a", strong.id, "1-0", "w", 1), g("b", weak.id, "0-1", "w", 2)], new Set(["a"]));
  assert.equal(assisted.games, 1); assert.ok(assisted.rating < 1200);
  // Order is by date, not by array position.
  const shuffled = computeBotRating([g("b", weak.id, "0-1", "w", 2), g("a", strong.id, "1-0", "w", 1)]);
  assert.deepEqual(shuffled.history.map(h => h.at.slice(8, 10)), ["01", "02"]);
  assert.equal(computeBotRating([g("x", "no-such-bot", "1-0", "w", 1)]).games, 0);
});

test("bot rating: assisted ids persist, suggested bot is the closest fair match", () => {
  const s = memory();
  markAssisted("x", s); markAssisted("x", s); markAssisted("y", s);
  assert.deepEqual([...loadAssisted(s)], ["x", "y"]);
  s.setItem(ASSISTED_KEY, "{not json");
  assert.equal(loadAssisted(s).size, 0);
  const bots = [{ id: "a", rating: 400 }, { id: "b", rating: 1000 }, { id: "c", rating: 1600 }];
  assert.equal(suggestedBot(980, bots), "b");
  assert.equal(suggestedBot(1100, bots), "c");
  assert.equal(suggestedBot(300, bots), "a");
  assert.equal(suggestedBot(2500, bots), "c");
});

function fakeReview(w: number, b: number, opening: string | null): Review {
  const counts = { brilliant: 0, great: 1, best: 10, excellent: 5, good: 3, book: 4, inaccuracy: 2, mistake: 1, miss: 0, blunder: 1 };
  const side = (acc: number) => ({ accuracy: acc, rating: 1200, counts, phases: { opening: { accuracy: acc + 5, moves: 8 }, middlegame: { accuracy: acc, moves: 15 }, endgame: { accuracy: acc - 10, moves: 6 } } });
  return { moves: [], sides: { w: side(w), b: side(b) }, opening: opening ? { name: opening, ply: 4 } : null, bookPlies: 4, keyPlies: [], complete: true };
}

test("review summaries: saved, validated, capped", () => {
  const s = memory();
  const sum = summarize(fakeReview(81.2, 64.5, "Sicilian Defence: Najdorf Variation"));
  assert.equal(sum.w, 81.2); assert.equal(sum.counts.b.blunder, 1); assert.equal(sum.phases?.w.endgame, 71.2);
  saveReviewSummary("g1", fakeReview(81.2, 64.5, null), s);
  assert.equal(loadReviewSummaries(s).g1.w, 81.2);
  // Malformed records are dropped, good ones kept.
  const raw = JSON.parse(s.getItem(REVIEW_SUMMARIES_KEY)!);
  raw.bad = { at: "x", w: "high", b: null, counts: {} };
  s.setItem(REVIEW_SUMMARIES_KEY, JSON.stringify(raw));
  assert.deepEqual(Object.keys(loadReviewSummaries(s)), ["g1"]);
  for (let i = 0; i < 510; i++) saveReviewSummary(`k${i}`, fakeReview(50, 50, null), s);
  assert.equal(Object.keys(loadReviewSummaries(s)).length, 500);
});

function pgnOf(sans: string[]) { const c = new Chess(); for (const s of sans) c.move(s); return c.pgn(); }
const SICILIAN = pgnOf(["e4", "c5", "Nf3", "d6", "d4", "cxd4", "Nxd4", "Nf6", "Nc3", "a6"]);
const ITALIAN = pgnOf(["e4", "e5", "Nf3", "Nc6", "Bc4", "Bc5"]);

test("insights: opening detection, records, trend, phases, filters and a focus tip", () => {
  assert.match(openingOfPgn(SICILIAN) ?? "", /Sicilian/);
  assert.match(openingOfPgn(ITALIAN) ?? "", /Italian/);
  assert.equal(openingOfPgn("not a pgn"), null);
  assert.equal(openingFamily("Sicilian Defence: Najdorf Variation"), "Sicilian Defence");
  assert.equal(openingFamily(null), "Unnamed opening");

  const bot = BOTS[2].id;
  const games: InsightGame[] = [
    { id: "1", pgn: SICILIAN, playerColor: "b", result: "0-1", createdAt: "2026-01-01T00:00:00Z", botId: bot },
    { id: "2", pgn: SICILIAN, playerColor: "b", result: "1-0", createdAt: "2026-01-02T00:00:00Z", botId: bot },
    { id: "3", pgn: ITALIAN, playerColor: "w", result: "1/2-1/2", createdAt: "2026-01-03T00:00:00Z", botId: BOTS[3].id },
  ];
  assert.equal(outcomeFor(games[0]), "win"); assert.equal(outcomeFor(games[1]), "loss"); assert.equal(outcomeFor(games[2]), "draw");
  const summaries = { "1": summarize(fakeReview(40, 90, null)), "2": summarize(fakeReview(50, 70, null)) };
  const rec = openingRecords(games, summaries);
  const sic = rec.find(r => /Sicilian/.test(r.family))!;
  assert.equal(sic.games, 2); assert.equal(sic.color, "b"); assert.equal(sic.score, 50); assert.equal(sic.accuracy, 80);
  assert.equal(rec[0], sic);

  const trend = accuracyTrend(games, summaries);
  assert.deepEqual(trend.map(t => t.accuracy), [90, 70]);
  const phases = phaseInsights(games, summaries);
  assert.equal(phases.find(p => p.phase === "endgame")!.accuracy, 70);
  const totals = mistakeTotals(games, summaries);
  assert.equal(totals.games, 2); assert.equal(totals.blunders, 2);
  assert.match(focusTip(phases, totals, rec) ?? "", /endgame/i);
  assert.equal(focusTip([], { games: 0, blunders: 0, mistakes: 0, misses: 0, brilliant: 0, great: 0 }, []), null);
  assert.match(focusTip([], { games: 4, blunders: 8, mistakes: 0, misses: 0, brilliant: 0, great: 0 }, []) ?? "", /2\.0 blunders/);

  const name = (x: InsightGame) => openingOfPgn(x.pgn);
  assert.equal(filterGames(games, NO_FILTERS, name).length, 3);
  assert.deepEqual(filterGames(games, { ...NO_FILTERS, result: "win" }, name).map(x => x.id), ["1"]);
  assert.deepEqual(filterGames(games, { ...NO_FILTERS, color: "w" }, name).map(x => x.id), ["3"]);
  assert.deepEqual(filterGames(games, { ...NO_FILTERS, botId: BOTS[3].id }, name).map(x => x.id), ["3"]);
  assert.deepEqual(filterGames(games, { ...NO_FILTERS, query: "  sicil " }, name).map(x => x.id), ["1", "2"]);
});

test("share links: round-trip, compact, hostile input rejected", async () => {
  const pgn = `[Event "Casual"]\n[Site "?"]\n[White "Guest"]\n[Black "Fennick"]\n\n${SICILIAN.split("\n\n").pop()} {a comment}`;
  const token = await encodeGame(pgn);
  assert.match(token, /^[zt][A-Za-z0-9_-]+$/);
  const back = await decodeGame(token);
  assert.ok(!back.includes("Site"), "empty tags are dropped"); assert.ok(!back.includes("comment"));
  const c = new Chess(); c.loadPgn(back);
  assert.equal(c.history().length, 10); assert.equal(c.getHeaders().Black, "Fennick");
  // A long game compresses well.
  const long = new Chess(); const moves = ["Nf3", "Nf6", "Ng1", "Ng8"];
  for (let i = 0; i < 40; i++) long.move(moves[i % 4]);
  const longToken = await encodeGame(long.pgn());
  assert.ok(longToken.length < long.pgn().length * 0.8, `${longToken.length} vs ${long.pgn().length}`);
  // Plain tokens decode too.
  assert.equal(await decodeGame(`t${Buffer.from("1. e4 e5").toString("base64url")}`), "1. e4 e5");
  await assert.rejects(decodeGame("q123"), /recognises/);
  await assert.rejects(decodeGame("z!!!"), /damaged/);
  await assert.rejects(decodeGame("zAAAA"), /damaged/);
  // A decompression bomb is stopped.
  const { deflateRawSync } = await import("node:zlib");
  const bomb = deflateRawSync(Buffer.alloc(2_000_000, 97)).toString("base64url");
  await assert.rejects(decodeGame(`z${bomb}`), /too large/);
  assert.equal(tokenFromHash(`#g=${token}`), token);
  assert.equal(tokenFromHash("#g=bad token"), null);
  assert.equal(tokenFromHash("#other=z1"), null);
  // On GitHub Pages the site lives under a path prefix (/riya), set at build time.
  assert.equal(shareUrl("https://x.test", "zAB"), `https://x.test${BASE_PATH}/analysis/#g=zAB`);
});

test("coach threat: passing the move", () => {
  const start = new Chess().fen();
  assert.equal(passTurn(start)?.split(" ")[1], "b");
  // En passant square is cleared when the turn passes.
  const ep = new Chess(); ep.move("e4");
  assert.equal(passTurn(ep.fen())?.split(" ")[3], "-");
  // In check: no threat view.
  assert.equal(passTurn("4k3/8/8/8/8/8/4q3/4K3 w - - 0 1"), null);
  // Passing would leave the other king in check: refused.
  assert.equal(passTurn("4k3/4Q3/8/8/8/8/8/4K3 w - - 0 1"), null);
});
