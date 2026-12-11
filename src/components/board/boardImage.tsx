"use client";
// Draws a position as a PNG image in your board theme and piece set, entirely in the browser.
import { Chess } from "chess.js";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import type { BoardTheme } from "@/lib/boardThemes";
import type { PieceMap } from "./pieceSets";

const KEYS = ["wP", "wN", "wB", "wR", "wQ", "wK", "bP", "bN", "bB", "bR", "bQ", "bK"];
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** Renders each piece once, off-screen, and returns it as an SVG element to clone. */
function pieceElements(pieces: PieceMap): Record<string, SVGSVGElement> {
  const host = document.createElement("div");
  const root = createRoot(host);
  flushSync(() => root.render(<>{KEYS.map(k => <div key={k} data-k={k}>{pieces[k]?.()}</div>)}</>));
  const out: Record<string, SVGSVGElement> = {};
  for (const k of KEYS) {
    const svg = host.querySelector(`[data-k="${k}"] svg`);
    if (svg) out[k] = svg.cloneNode(true) as SVGSVGElement;
  }
  root.unmount();
  return out;
}

export interface BoardImageOptions {
  fen: string;
  orientation: "white" | "black";
  theme: BoardTheme;
  pieces: PieceMap;
  lastMove?: { from: string; to: string } | null;
  caption?: string;
  size?: number;
}

/** The whole picture as an SVG document string (exported for tests). */
export function boardSvg({ fen, orientation, theme, pieces, lastMove, caption, size = 800 }: BoardImageOptions): string {
  const sq = size / 8, band = caption ? 44 : 0;
  const board = new Chess(fen).board();
  const els = pieceElements(pieces);
  const ser = new XMLSerializer();
  const parts: string[] = [];
  const pos = (file: number, rank: number) => (orientation === "white" ? [file * sq, (7 - rank) * sq] : [(7 - file) * sq, rank * sq]);
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
    const [x, y] = pos(f, r);
    const name = `${"abcdefgh"[f]}${r + 1}`;
    parts.push(`<rect x="${x}" y="${y}" width="${sq}" height="${sq}" fill="${esc((f + r) % 2 ? theme.light : theme.dark)}"/>`);
    if (lastMove && (lastMove.from === name || lastMove.to === name)) parts.push(`<rect x="${x}" y="${y}" width="${sq}" height="${sq}" fill="${esc(theme.lastMove)}"/>`);
  }
  // Coordinates on the bottom rank and left file, in the opposite square colour.
  for (let i = 0; i < 8; i++) {
    const file = orientation === "white" ? i : 7 - i, rank = orientation === "white" ? 7 - i : i;
    const fileColor = (file + (orientation === "white" ? 0 : 7)) % 2 ? theme.dark : theme.light;
    const rankColor = (rank + (orientation === "white" ? 0 : 7)) % 2 ? theme.dark : theme.light;
    parts.push(`<text x="${i * sq + sq - 6}" y="${size - 6}" text-anchor="end" font-size="${sq * 0.17}" font-weight="700" font-family="system-ui, sans-serif" fill="${esc(fileColor)}">${"abcdefgh"[file]}</text>`);
    parts.push(`<text x="6" y="${i * sq + sq * 0.22}" font-size="${sq * 0.17}" font-weight="700" font-family="system-ui, sans-serif" fill="${esc(rankColor)}">${rank + 1}</text>`);
  }
  board.forEach((row, ri) => row.forEach((p, fi) => {
    if (!p) return;
    const key = `${p.color}${p.type.toUpperCase()}`;
    const el = els[key];
    if (!el) return;
    const [x, y] = pos(fi, 7 - ri);
    const c = el.cloneNode(true) as SVGSVGElement;
    const pad = sq * 0.04;
    c.setAttribute("x", String(x + pad)); c.setAttribute("y", String(y + pad));
    c.setAttribute("width", String(sq - 2 * pad)); c.setAttribute("height", String(sq - 2 * pad));
    c.removeAttribute("class"); c.removeAttribute("aria-hidden");
    parts.push(ser.serializeToString(c));
  }));
  if (caption) parts.push(`<rect x="0" y="${size}" width="${size}" height="${band}" fill="#1d1a26"/><text x="16" y="${size + 28}" font-size="18" font-weight="600" font-family="system-ui, sans-serif" fill="#f4efe6">${esc(caption)}</text><text x="${size - 16}" y="${size + 28}" text-anchor="end" font-size="15" font-family="system-ui, sans-serif" fill="#b9b0c9">Riya Chess</text>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size + band}" viewBox="0 0 ${size} ${size + band}">${parts.join("")}</svg>`;
}

export async function boardPng(opts: BoardImageOptions): Promise<Blob> {
  const svg = boardSvg(opts);
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Images can't be drawn in this browser.");
    ctx.drawImage(img, 0, 0);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => (b ? resolve(b) : reject(new Error("The image could not be made."))), "image/png"));
  } finally { URL.revokeObjectURL(url); }
}

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
