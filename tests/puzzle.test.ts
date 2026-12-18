// Puzzle logic tests: Glicko-2 against the published example, solution
// checking on real database puzzles (CC0), and the browser-side controller.
import { glicko2 } from "../src/lib/glicko2";
import { verifySolution, parseMoves, solverColor, type PuzzleData } from "../src/game/puzzle";
import { PuzzleController } from "../src/game/PuzzleController";

let failures = 0;
const check = (name: string, ok: boolean, info = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name} ${info}`);
  if (!ok) failures++;
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Real puzzles from the public CC0 puzzle database.
const MATE_IN_2: PuzzleData = { id: "000Zo", fen: "4r3/1k6/pp3r2/1b2P2p/3R1p2/P1R2P2/1P4PP/6K1 w - - 0 35", moves: parseMoves("e5f6 e8e1 g1f2 e1f1"), rating: 1311, themes: ["mateIn2"] };
const ONE_MOVE: PuzzleData = { id: "002E4", fen: "8/8/kpq5/p4pQp/P7/7P/3r2P1/4R2K b - - 10 48", moves: parseMoves("c6a4 g5d2"), rating: 974, themes: ["hangingPiece"] };
const MATE_IN_1: PuzzleData = { id: "00OPk", fen: "6rk/7p/R2N3P/1r6/1P5K/P7/8/8 b - - 4 50", moves: parseMoves("b5d5 d6f7"), rating: 700, themes: ["mateIn1"] };
const LONG: PuzzleData = { id: "0008Q", fen: "8/4R3/1p2P3/p4r2/P6p/1P3Pk1/4K3/8 w - - 1 64", moves: parseMoves("e7f7 f5e5 e2f1 e5e6"), rating: 1419, themes: ["rookEndgame"] };

async function main() {
  // Glicko-2 example from Glickman's paper: 1500/200/0.06 vs three opponents.
  const r = glicko2({ rating: 1500, rd: 200, volatility: 0.06 }, [
    { opponent: { rating: 1400, rd: 30 }, score: 1 },
    { opponent: { rating: 1550, rd: 100 }, score: 0 },
    { opponent: { rating: 1700, rd: 300 }, score: 0 },
  ], { tau: 0.5, minRd: 0 });
  check("glicko2 rating matches the paper", Math.abs(r.rating - 1464.06) < 0.1, r.rating.toFixed(2));
  check("glicko2 deviation matches the paper", Math.abs(r.rd - 151.52) < 0.1, r.rd.toFixed(2));
  check("glicko2 volatility matches the paper", Math.abs(r.volatility - 0.05999) < 0.0001, r.volatility.toFixed(5));
  const win = glicko2({ rating: 1500, rd: 350, volatility: 0.06 }, [{ opponent: { rating: 1500, rd: 75 }, score: 1 }]);
  check("solving an equal puzzle raises a new rating a lot", win.rating > 1600 && win.rating < 1800, win.rating.toFixed(0));

  // Solution checking (server side).
  check("solver colour", solverColor(MATE_IN_2.fen) === "b" && solverColor(ONE_MOVE.fen) === "w");
  check("full mate in 2 verifies", verifySolution(MATE_IN_2, ["e8e1", "e1f1"]));
  check("half a solution does not", !verifySolution(MATE_IN_2, ["e8e1"]));
  check("wrong move does not", !verifySolution(MATE_IN_2, ["f6f5"]));
  check("illegal move does not", !verifySolution(MATE_IN_2, ["e8e9"]));
  check("one-mover verifies", verifySolution(ONE_MOVE, ["g5d2"]));
  check("mate in 1 verifies", verifySolution(MATE_IN_1, ["d6f7"]));
  check("rook endgame line verifies", verifySolution(LONG, ["f5e5", "e5e6"]));

  // Controller: correct line, with the opponent's moves played automatically.
  const fast = { introMs: 1, replyMs: 1, wrongMs: 5, revealMs: 2 };
  let first: boolean | null = null;
  let done: string | null = null;
  let c = new PuzzleController(MATE_IN_2, "train", { onFirstTry: (s) => (first = s), onDone: (o) => (done = o) }, fast);
  c.start();
  await sleep(10);
  check("controller waits for the solver", c.getState().status === "solving");
  c.playerMove("e8", "e1");
  await sleep(10);
  c.playerMove("e1", "f1");
  check("controller solves mate in 2", c.getState().status === "solved" && first === true && done === "solved");

  // Wrong move in training: first try fails, the move is taken back, retry works.
  first = null;
  c = new PuzzleController(ONE_MOVE, "train", { onFirstTry: (s) => (first = s) }, fast);
  c.start();
  await sleep(10);
  c.playerMove("g5", "g6");
  check("wrong move marks a miss", first === false && c.getState().status === "wrong");
  await sleep(20);
  check("wrong move is taken back", c.getState().status === "solving");
  c.playerMove("g5", "d2");
  check("can still finish after a miss", c.getState().status === "solved" && c.getState().firstTry === "failed");

  // Hint counts as a miss and points at the right piece; solution plays out.
  c = new PuzzleController(LONG, "train", {}, fast);
  c.start();
  await sleep(10);
  c.hint();
  check("hint highlights the piece", c.getState().hintSquare === "f5" && c.getState().firstTry === "failed");
  c.showSolution();
  await sleep(40);
  check("solution plays to the end", c.getState().status === "revealed");

  // Retry after a hint and the solution: the board describes the clean retry, the first try stays a miss.
  let firstTries = 0;
  c = new PuzzleController(LONG, "train", { onFirstTry: () => firstTries++ }, fast);
  c.start();
  await sleep(10);
  check("clean first try starts unassisted", c.getState().tries === 1 && !c.getState().assisted);
  c.hint();
  check("hint marks the current try as assisted", c.getState().assisted && c.getState().firstTry === "failed");
  c.showSolution();
  await sleep(40);
  c.retry();
  check("retry resets the position", c.getState().fen === LONG.fen && c.getState().found === 0 && c.getState().hintSquare === null);
  await sleep(10);
  check("retry starts a clean second try", c.getState().status === "solving" && c.getState().tries === 2 && !c.getState().assisted);
  c.playerMove("f5", "e5");
  await sleep(10);
  c.playerMove("e5", "e6");
  check("clean retry is accepted and unassisted", c.getState().status === "solved" && !c.getState().assisted && c.getState().tries === 2);
  check("first try stays missed after a clean retry", c.getState().firstTry === "failed" && firstTries === 1);

  // Clean first solve and an assisted first solve keep their own descriptions.
  c = new PuzzleController(ONE_MOVE, "train", {}, fast);
  c.start();
  await sleep(10);
  c.playerMove("g5", "d2");
  check("clean first solve is unassisted", c.getState().status === "solved" && c.getState().firstTry === "solved" && c.getState().tries === 1 && !c.getState().assisted);
  c = new PuzzleController(ONE_MOVE, "train", {}, fast);
  c.start();
  await sleep(10);
  c.hint();
  c.playerMove("g5", "d2");
  check("solve after a hint on the first try is assisted", c.getState().status === "solved" && c.getState().firstTry === "failed" && c.getState().assisted);

  // Sprint: one wrong move ends the puzzle.
  let sprintDone: string | null = null;
  c = new PuzzleController(MATE_IN_1, "sprint", { onDone: (o) => (sprintDone = o) }, fast);
  c.start();
  await sleep(10);
  c.playerMove("d6", "e8");
  check("sprint miss ends the puzzle", sprintDone === "failed" && c.getState().status === "failed");

  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
