"use client";
// Share the game being studied: a link with the game inside it, or a picture of the position.
import { useState } from "react";
import { boardPng, downloadBlob } from "@/components/board/boardImage";
import { useBoardTheme } from "@/components/board/BoardAppearance";
import { usePieceSet } from "@/components/board/pieceSets";
import { encodeGame, shareUrl } from "@/lib/shareLink";

export function ShareTools({ pgn, fen, orientation, lastMove, caption, hasMoves, className = "" }: {
  pgn: string; fen: string; orientation: "white" | "black"; lastMove: { from: string; to: string } | null; caption: string; hasMoves: boolean; className?: string;
}) {
  const theme = useBoardTheme();
  const pieces = usePieceSet();
  const [status, setStatus] = useState("");
  async function copyLink() {
    try {
      const url = shareUrl(window.location.origin, await encodeGame(pgn));
      try { await navigator.clipboard.writeText(url); setStatus("Link copied. Anyone who opens it sees this game; nothing is uploaded."); }
      catch { window.prompt("Copy this link:", url); setStatus(""); }
    } catch (e) { setStatus(e instanceof Error ? e.message : "The link could not be made."); }
  }
  async function image() {
    try {
      const blob = await boardPng({ fen, orientation, theme, pieces, lastMove, caption });
      downloadBlob(blob, `riya-position-${new Date().toISOString().slice(0, 10)}.png`);
      setStatus("Image saved.");
    } catch (e) { setStatus(e instanceof Error ? e.message : "The image could not be made."); }
  }
  return (
    <div className={className}>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="riya-button !min-h-9 text-xs" onClick={copyLink} disabled={!hasMoves}>Copy share link</button>
        <button type="button" className="riya-button !min-h-9 text-xs" onClick={image}>Save image</button>
      </div>
      <p className="mt-1 min-h-4 text-xs text-muted" role="status">{status}</p>
    </div>
  );
}
