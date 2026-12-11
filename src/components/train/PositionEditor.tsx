"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { pieceSet } from "@/components/board/pieceSets";
import { usePreferences } from "@/hooks/usePreferences";
import { checkPosition, EMPTY_SETUP, fenFromSetup, flipPlacement, PIECE_CODES, PIECE_NAMES, placePiece, possibleCastling, setupFromFen, START_SETUP, type Setup } from "@/lib/positionEditor";
import { FlatBoard } from "./FlatBoard";
import { TrainHeading, TrainNav } from "./TrainNav";

type Tool = (typeof PIECE_CODES)[number] | "erase";

export function PositionEditor() {
  const prefs = usePreferences();
  const set = pieceSet(prefs.pieces);
  const [setup, setSetup] = useState<Setup>(START_SETUP);
  const [tool, setTool] = useState<Tool>("wQ");
  const [orientation, setOrientation] = useState<"white" | "black">("white");
  const [fenInput, setFenInput] = useState("");
  const [fenError, setFenError] = useState("");
  const [copied, setCopied] = useState(false);

  const fen = useMemo(() => fenFromSetup(setup), [setup]);
  const check = useMemo(() => checkPosition(fen), [fen]);
  const allowed = possibleCastling(setup.placement);
  const playable = check.ok && check.notes.length === 0;

  useEffect(() => {
    const incoming = new URLSearchParams(window.location.search).get("fen");
    if (incoming) { try { setSetup(setupFromFen(incoming)); } catch { setFenError("The position in the link could not be read."); } }
  }, []);
  useEffect(() => { setFenInput(fen); setCopied(false); }, [fen]);

  const onSquare = (sq: string) => setSetup(s => ({ ...s, placement: placePiece(s.placement, sq, tool === "erase" ? null : tool) }));
  const loadFen = () => {
    const text = fenInput.trim();
    const parts = text.split(/\s+/);
    if (!/^([pnbrqkPNBRQK1-8]{1,8}\/){7}[pnbrqkPNBRQK1-8]{1,8}$/.test(parts[0] ?? "")) { setFenError("Enter the board part of a FEN, e.g. 8/8/8/4k3/8/8/8/4K3 w - - 0 1"); return; }
    setFenError("");
    setSetup(setupFromFen(text));
  };
  const copy = async () => { try { await navigator.clipboard.writeText(fen); setCopied(true); } catch { setCopied(false); } };
  const q = encodeURIComponent(fen);

  return (
    <section className="pt-5 lg:pt-8">
      <TrainNav />
      <TrainHeading eyebrow="Train · set up" title="Board editor">
        Set up any position — from a book, a game or your imagination — then analyse it or play it out against the engine.
      </TrainHeading>
      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,34rem)_minmax(0,1fr)]">
        <div>
          <div role="toolbar" aria-label="Pieces" className="mb-3 grid grid-cols-7 gap-1.5 sm:grid-cols-13">
            {PIECE_CODES.map(code => (
              <button key={code} type="button" aria-pressed={tool === code} onClick={() => setTool(code)}
                aria-label={`Place ${code[0] === "w" ? "white" : "black"} ${PIECE_NAMES[code[1]]}`}
                className="riya-button !min-h-11 !p-1">
                <span className="block size-8">{set[code]()}</span>
              </button>
            ))}
            <button type="button" aria-pressed={tool === "erase"} onClick={() => setTool("erase")} aria-label="Erase pieces" className="riya-button !min-h-11 !p-1 text-lg" title="Erase">⌫</button>
          </div>
          <FlatBoard orientation={orientation} placement={setup.placement} onSquare={onSquare} showCoordinates label="Position editor board" />
          <p className="mt-2 text-xs text-muted">Click a square to place the selected piece. Click it again with the same piece to remove it.</p>
        </div>
        <div className="space-y-4">
          <div className="riya-card">
            <h2 className="type-wide text-lg">Position</h2>
            <p className="mt-3 text-sm font-semibold">Side to move</p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button type="button" className="riya-button" aria-pressed={setup.turn === "w"} onClick={() => setSetup(s => ({ ...s, turn: "w" }))}>White</button>
              <button type="button" className="riya-button" aria-pressed={setup.turn === "b"} onClick={() => setSetup(s => ({ ...s, turn: "b" }))}>Black</button>
            </div>
            <p className="mt-4 text-sm font-semibold">Castling rights</p>
            <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
              {([["K", "White O-O"], ["Q", "White O-O-O"], ["k", "Black O-O"], ["q", "Black O-O-O"]] as const).map(([k, label]) => (
                <label key={k} className={`flex items-center gap-2 ${allowed[k] ? "" : "opacity-45"}`}>
                  <input type="checkbox" className="size-5 accent-[var(--brass)]" disabled={!allowed[k]} checked={allowed[k] && setup.castling[k]}
                    onChange={e => setSetup(s => ({ ...s, castling: { ...s.castling, [k]: e.target.checked } }))} />
                  {label}
                </label>
              ))}
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <button type="button" className="riya-button" onClick={() => setSetup(START_SETUP())}>Start position</button>
              <button type="button" className="riya-button" onClick={() => setSetup(EMPTY_SETUP())}>Kings only</button>
              <button type="button" className="riya-button" onClick={() => setOrientation(o => (o === "white" ? "black" : "white"))}>Flip board</button>
              <button type="button" className="riya-button" onClick={() => setSetup(s => ({ ...s, placement: flipPlacement(s.placement), turn: s.turn === "w" ? "b" : "w", castling: { K: s.castling.k, Q: s.castling.q, k: s.castling.K, q: s.castling.Q } }))}>Swap colours</button>
            </div>
          </div>
          <div className="riya-card">
            <label htmlFor="editor-fen" className="text-sm font-semibold">FEN</label>
            <div className="mt-1 flex gap-2">
              <input id="editor-fen" className="riya-input !mt-0 font-mono text-xs" spellCheck={false} value={fenInput} onChange={e => setFenInput(e.target.value)} onKeyDown={e => { if (e.key === "Enter") loadFen(); }} />
              <button type="button" className="riya-button shrink-0" onClick={loadFen} disabled={fenInput.trim() === fen}>Load</button>
            </div>
            {fenError && <p role="alert" className="mt-2 text-sm text-danger">{fenError}</p>}
            <div role="status" aria-live="polite" className="mt-3 text-sm">
              {check.ok
                ? <p className="font-semibold text-ok">✓ Legal position{check.notes.length ? <span className="font-normal text-muted"> — {check.notes.join(" ")}</span> : null}</p>
                : <ul className="list-disc space-y-1 pl-5 text-danger">{check.errors.map(e => <li key={e}>{e}</li>)}</ul>}
            </div>
            <div className="mt-4 grid gap-2 sm:grid-cols-3">
              {check.ok
                ? <Link href={`/analysis/?fen=${q}`} prefetch={false} className="riya-primary">Analyse</Link>
                : <span className="riya-primary opacity-45" aria-disabled="true">Analyse</span>}
              {playable
                ? <Link href={`/train/endgames/?fen=${q}`} prefetch={false} className="riya-button">Play vs engine</Link>
                : <span className="riya-button opacity-45" aria-disabled="true">Play vs engine</span>}
              <button type="button" className="riya-button" onClick={copy}>{copied ? "Copied" : "Copy FEN"}</button>
            </div>
            <p className="mt-3 text-xs text-muted">&ldquo;Play vs engine&rdquo; plays from this position at full engine strength; you take the side to move.</p>
          </div>
        </div>
      </div>
    </section>
  );
}
