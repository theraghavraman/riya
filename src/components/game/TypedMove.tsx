"use client";
import { useState } from "react";
import { parseTypedMove } from "@/game/typedMove";

/** Type a move instead of clicking: SAN ("Nf3", "O-O") or coordinates ("g1f3"). */
export function TypedMoveInput({ fen, enabled, onMove, blindfold, onBlindfold }: {
  fen: string;
  enabled: boolean;
  onMove: (from: string, to: string, promotion?: string) => boolean;
  blindfold: boolean;
  onBlindfold: (on: boolean) => void;
}) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    // The field stays focusable (read-only) during the bot's turn, so submits are ignored here.
    if (!enabled || !text.trim()) return;
    const r = parseTypedMove(fen, text);
    if (!r.ok) { setError(r.error); return; }
    if (!onMove(r.from, r.to, r.promotion)) { setError("That move can't be played right now."); return; }
    setText(""); setError("");
  };
  return (
    <div className="rounded-lg bg-surface-2 p-2">
      <form onSubmit={submit} className="flex gap-2">
        <label htmlFor="typed-move" className="sr-only">Type a move</label>
        <input id="typed-move" value={text} onChange={e => { setText(e.target.value); setError(""); }} readOnly={!enabled} aria-disabled={!enabled}
          autoComplete="off" autoCapitalize="off" spellCheck={false} placeholder={enabled ? "Type a move: e4, Nf3, O-O…" : "Wait for your turn"}
          aria-invalid={!!error} aria-describedby={error ? "typed-move-error" : undefined}
          className="min-h-10 min-w-0 flex-1 rounded-md border border-line bg-surface px-3 font-mono text-sm aria-disabled:opacity-60" />
        <button type="submit" aria-disabled={!enabled || !text.trim()} className="riya-button !min-h-10 shrink-0 aria-disabled:cursor-not-allowed aria-disabled:opacity-40">Play</button>
        <button type="button" aria-pressed={blindfold} onClick={() => onBlindfold(!blindfold)} title="Blindfold: hide the pieces"
          className="riya-button !min-h-10 shrink-0">{blindfold ? "Show pieces" : "Blindfold"}</button>
      </form>
      {error && <p id="typed-move-error" role="alert" className="mt-1.5 px-1 text-xs text-danger">{error}</p>}
      {blindfold && !error && <p className="mt-1.5 px-1 text-xs text-muted">Blindfold on: the board is empty, but the moves are listed. Type moves, or click squares from memory.</p>}
    </div>
  );
}
