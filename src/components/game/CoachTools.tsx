"use client";
// Optional help during a bot game: a hint, the opponent's threat, and a live evaluation bar.
// Any help marks the game as assisted, so it doesn't count toward your bot rating.
import { useEffect, useRef, useState } from "react";
import { Chess } from "chess.js";
import type { StockfishClient, PvLine } from "@/engine/StockfishClient";
import { whiteEvaluation, type Evaluation } from "@/analysis/scoring";
import { sanToWords } from "@/lib/speech";

export interface CoachArrow { from: string; to: string; color: string }
const OPTIONS = { "Skill Level": 20, UCI_LimitStrength: false, MultiPV: 1 };

async function best(engine: StockfishClient, fen: string, movetime: number): Promise<PvLine | null> {
  const r = await engine.search({ fen, moves: [], options: OPTIONS, go: { depth: 16, movetime } });
  return r.cancelled ? null : r.lines[0] ?? null;
}

/** The position with the other side to move (for "what does my opponent threaten?"). */
export function passTurn(fen: string): string | null {
  try { if (new Chess(fen).inCheck()) return null; } catch { return null; }
  const parts = fen.split(" ");
  parts[1] = parts[1] === "w" ? "b" : "w";
  parts[3] = "-";
  const flipped = parts.join(" ");
  try { return new Chess(flipped).inCheck() ? null : flipped; } catch { return null; }
}

export function CoachTools({ engine, fen, ready, botName, onArrow, onAssist, onEval, evalOn, onToggleEval }: {
  engine: StockfishClient; fen: string; ready: boolean; botName: string;
  onArrow: (a: CoachArrow | null) => void; onAssist: () => void;
  onEval: (e: Evaluation | null) => void; evalOn: boolean; onToggleEval: (on: boolean) => void;
}) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const live = useRef(fen);
  live.current = fen;
  useEffect(() => { setNote(""); onArrow(null); }, [fen, onArrow]);

  // Live evaluation of each position where it's your move.
  useEffect(() => {
    if (!evalOn || !ready) return;
    let cancelled = false;
    best(engine, fen, 700).then(l => { if (!cancelled && l && live.current === fen) onEval(whiteEvaluation(l, new Chess(fen).turn())); }).catch(() => {});
    return () => { cancelled = true; };
  }, [evalOn, ready, fen, engine, onEval]);

  async function hint() {
    setBusy(true); onAssist();
    try {
      const l = await best(engine, fen, 1200);
      if (l?.pv[0] && live.current === fen) {
        const san = new Chess(fen).move({ from: l.pv[0].slice(0, 2), to: l.pv[0].slice(2, 4), promotion: l.pv[0][4] }).san;
        onArrow({ from: l.pv[0].slice(0, 2), to: l.pv[0].slice(2, 4), color: "#7542b2" });
        setNote(`Hint: ${san} (${sanToWords(san)}).`);
      }
    } catch { setNote("The engine is busy. Try again in a moment."); }
    finally { setBusy(false); }
  }
  async function threat() {
    const passed = passTurn(fen);
    if (!passed) { setNote("You're in check: deal with that first."); return; }
    setBusy(true); onAssist();
    try {
      const l = await best(engine, passed, 1000);
      if (l?.pv[0] && live.current === fen) {
        const san = new Chess(passed).move({ from: l.pv[0].slice(0, 2), to: l.pv[0].slice(2, 4), promotion: l.pv[0][4] }).san;
        onArrow({ from: l.pv[0].slice(0, 2), to: l.pv[0].slice(2, 4), color: "#d64545" });
        const cp = l.mate !== null ? null : l.cp ?? 0;
        setNote(l.mate !== null && l.mate > 0 ? `${botName} threatens mate in ${l.mate}, starting with ${san}!` : cp !== null && cp > 150 ? `${botName} threatens ${san}. Watch out.` : `No big threat: ${botName}'s best idea is ${san}.`);
      }
    } catch { setNote("The engine is busy. Try again in a moment."); }
    finally { setBusy(false); }
  }
  return (
    <div className="rounded-lg border border-line p-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-muted">Coach</span>
        <button type="button" className="riya-button !min-h-9 text-xs" disabled={!ready || busy} onClick={hint}>Hint</button>
        <button type="button" className="riya-button !min-h-9 text-xs" disabled={!ready || busy} onClick={threat}>Threat</button>
        <button type="button" className="riya-button !min-h-9 text-xs" aria-pressed={evalOn} onClick={() => { if (!evalOn) onAssist(); onToggleEval(!evalOn); if (evalOn) onEval(null); }}>Eval bar</button>
      </div>
      <p className="mt-1.5 min-h-4 px-1 text-xs text-muted" aria-live="polite">{note || "Help is available any time; assisted games don't change your rating."}</p>
    </div>
  );
}
