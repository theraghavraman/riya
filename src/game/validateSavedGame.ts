import { Chess } from "chess.js";
import { BOT_TIME_CONTROLS, toPgnTimeControl } from "@/lib/timeControls";
import { hasMatingMaterial, other, positionOutcome, type GameResult, type Side, type Termination } from "./rules";

export interface FinishedGameInput {
  pgn: string;
  playerColor: Side;
  result: GameResult;
  termination: Termination;
  timeControl: string | null;
}

/** Position validation for unrated, client-played bot games. This cannot prove elapsed time or draw consent. */
export function validateFinishedGame(input: FinishedGameInput): Chess {
  const chess = new Chess();
  try { chess.loadPgn(input.pgn, { strict: true }); }
  catch { throw new Error("The PGN contains an invalid move or header."); }
  const headers = chess.getHeaders();
  if (headers.SetUp || headers.FEN || (headers.Variant && headers.Variant !== "Standard")) {
    throw new Error("Phase 1 only accepts standard starting positions.");
  }
  if (headers.Result !== input.result) throw new Error("PGN result does not match the game result.");
  if (!BOT_TIME_CONTROLS.some(({tc}) => (tc ? toPgnTimeControl(tc) : null) === input.timeControl) ||
      headers.TimeControl !== (input.timeControl ?? "-")) throw new Error("Invalid time control.");
  // Replay every main-line move from the actual starting position, disallowing play after an automatic game end.
  const verified = new Chess();
  for (const move of chess.history()) {
    if (positionOutcome(verified)) throw new Error("Moves continue after the game ended.");
    verified.move(move);
  }
  const forced = positionOutcome(verified);
  if (forced) {
    if (forced.result !== input.result || forced.termination !== input.termination) throw new Error("The result does not match the final position.");
  } else {
    const winner = other(input.playerColor);
    if (input.termination === "resign") {
      if (input.result !== (winner === "w" ? "1-0" : "0-1")) throw new Error("A player resignation must award the win to the bot.");
    } else if (input.termination === "agreement") {
      if (input.result !== "1/2-1/2") throw new Error("An agreed draw requires a drawn result.");
    } else if (input.termination === "timeout" || input.termination === "timeout-insufficient") {
      if (!input.timeControl) throw new Error("An untimed game cannot end on time.");
      const opponent = other(verified.turn());
      const canMate = hasMatingMaterial(verified, opponent);
      const expected = canMate ? (opponent === "w" ? "1-0" : "0-1") : "1/2-1/2";
      if (input.result !== expected || input.termination !== (canMate ? "timeout" : "timeout-insufficient")) throw new Error("The timeout result is inconsistent with the final position.");
    } else throw new Error("The claimed automatic result did not occur.");
  }
  return chess;
}
