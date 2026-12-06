import { Chess } from "chess.js";
import { BRAND } from "@/config/brand";
import type { GameOutcome } from "@/game/rules";

export interface PgnHeaders {
  event: string;
  white: string;
  black: string;
  whiteElo?: number;
  blackElo?: number;
  timeControl: string;
  outcome: GameOutcome | null;
  date?: Date;
}

function pgnDate(d: Date) {
  const p = (n: number) => n.toString().padStart(2, "0");
  return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())}`;
}

/** Builds a PGN from a game that started at the standard position. */
export function buildPgn(sanMoves: string[], h: PgnHeaders): string {
  const chess = new Chess();
  for (const san of sanMoves) chess.move(san);
  chess.setHeader("Event", h.event);
  chess.setHeader("Site", BRAND.siteUrl);
  chess.setHeader("Date", pgnDate(h.date ?? new Date()));
  chess.setHeader("Round", "-");
  chess.setHeader("White", h.white);
  chess.setHeader("Black", h.black);
  chess.setHeader("Result", h.outcome?.result ?? "*");
  if (h.whiteElo) chess.setHeader("WhiteElo", String(h.whiteElo));
  if (h.blackElo) chess.setHeader("BlackElo", String(h.blackElo));
  chess.setHeader("TimeControl", h.timeControl);
  if (h.outcome) {
    const forfeit = h.outcome.termination === "timeout" || h.outcome.termination === "timeout-insufficient";
    chess.setHeader("Termination", forfeit ? "Time forfeit" : "Normal");
  }
  return chess.pgn({ maxWidth: 80 }) + "\n";
}

export function downloadPgn(pgn: string, filename: string) {
  const blob = new Blob([pgn], { type: "application/x-chess-pgn" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename.endsWith(".pgn") ? filename : `${filename}.pgn`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
