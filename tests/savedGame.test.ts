import { test } from "node:test";
import assert from "node:assert/strict";
import { validateFinishedGame, type FinishedGameInput } from "../src/game/validateSavedGame";
import { buildPgn } from "../src/lib/pgn";
import { Chess } from "chess.js";
import { hasMatingMaterial, win, draw } from "../src/game/rules";
const common = { event: "Test", white: "Guest", black: "Bot", timeControl: "-" };
const mate: FinishedGameInput = { pgn: buildPgn(["e4", "e5", "Bc4", "Nc6", "Qh5", "Nf6", "Qxf7#"], { ...common, outcome: win("w", "checkmate") }), playerColor: "w", timeControl: null, result: "1-0", termination: "checkmate" };
test("valid checkmate accepted and inconsistent result rejected", () => {
  assert.equal(validateFinishedGame(mate).history().length, 7);
  assert.throws(() => validateFinishedGame({...mate, result: "0-1"}));
  assert.throws(() => validateFinishedGame({...mate, termination: "agreement"}));
});
test("standard untimed resignation must be a bot win", () => {
  const input: FinishedGameInput = { ...mate, pgn: buildPgn(["e4"], { ...common, outcome: win("b", "resign") }), result: "0-1", termination: "resign" };
  assert.equal(validateFinishedGame(input).history().length, 1);
  assert.throws(() => validateFinishedGame({...input, playerColor: "b"}));
  assert.throws(() => validateFinishedGame({...input, termination: "timeout"}));
});
test("agreed draw accepted only with draw result", () => {
  const input: FinishedGameInput = { ...mate, pgn: buildPgn(["e4", "e5"], { ...common, outcome: draw("agreement") }), result: "1/2-1/2", termination: "agreement" };
  assert.equal(validateFinishedGame(input).history().length, 2);
});
test("custom starting position not accepted", () => {
  const pgn = '[SetUp "1"]\n[FEN "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1"]\n[Result "0-1"]\n[TimeControl "-"]\n\n1. e4 0-1';
  assert.throws(() => validateFinishedGame({...mate, pgn, result: "0-1", termination: "resign"}));
});
test("possible mating material covers lone kings and two knights", () => {
  const bare = new Chess("4k3/8/8/8/8/8/8/4K3 w - - 0 1");
  assert.equal(hasMatingMaterial(bare, "w"), false);
  const two = new Chess("4k3/8/8/8/8/8/8/1N2K1N1 w - - 0 1");
  assert.equal(hasMatingMaterial(two, "w"), true);
  assert.equal(hasMatingMaterial(two, "b"), false);
});
