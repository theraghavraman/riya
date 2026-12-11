"use client";
// All 2D piece sets in one registry. Every set is drawn for Riya as inline SVG
// (64×64 viewBox), so nothing is downloaded and every set works offline.
import type { CSSProperties, JSX } from "react";
import { usePreferences } from "@/hooks/usePreferences";
import { ONYX_PIECES } from "./OnyxPieces";
import { SLATE_PIECES } from "./SlatePieces";

type Kind = "P" | "N" | "B" | "R" | "Q" | "K";
type Props = { svgStyle?: CSSProperties };
export type PieceRenderer = (props?: Props) => JSX.Element;
export type PieceMap = Record<string, PieceRenderer>;
const KINDS: Kind[] = ["P", "N", "B", "R", "Q", "K"];
const build = (draw: (kind: Kind, dark: boolean, props?: Props) => JSX.Element): PieceMap =>
  Object.fromEntries((["w", "b"] as const).flatMap(c => KINDS.map(k => [`${c}${k}`, (p?: Props) => draw(k, c === "b", p)] as const)));

// ---- Regent: classic tournament silhouettes, crisp outline -------------------------------
const REGENT: Record<Kind, JSX.Element> = {
  P: <><circle cx="32" cy="19" r="8" /><path d="M25 29h14l-2 4c4 4 7 10 8 16H19c1-6 4-12 8-16z" /></>,
  R: <path d="M18 11h7v5h4v-5h6v5h4v-5h7v12l-5 4v14l4 5H19l4-5V27l-5-4z" />,
  B: <><circle cx="32" cy="10" r="3.5" /><path d="M32 14c8 6 12 13 12 19 0 6-4 9-8 10l3 6H25l3-6c-4-1-8-4-8-10 0-6 4-13 12-19z" /><path d="M36 21l-7 9" fill="none" /></>,
  N: <><path d="M21 49c0-9 3-14 9-19-5 1-9 3-12 1-2-2-2-5 0-7l9-9c2-4 5-7 9-8l1-4 3 5c7 3 11 11 11 22l-1 19z" /><circle cx="29" cy="19" r="1.8" fill="currentColor" stroke="none" /></>,
  Q: <><circle cx="15" cy="19" r="3" /><circle cx="24" cy="14" r="3" /><circle cx="32" cy="12" r="3" /><circle cx="40" cy="14" r="3" /><circle cx="49" cy="19" r="3" /><path d="M15 22l7 15 2-20 8 18 8-18 2 20 7-15-4 27H19z" /></>,
  K: <><path d="M30 5h4v4h4v4h-4v5h-4v-5h-4V9h4z" /><path d="M20 30c0-6 5-11 12-11s12 5 12 11c0 6-4 10-6 14l2 5H24l2-5c-2-4-6-8-6-14z" /></>,
};
function Regent(kind: Kind, dark: boolean, p?: Props) {
  const fill = dark ? "#2f2a3b" : "#fbf7ee", edge = dark ? "#0f0c16" : "#3a3346", accent = dark ? "#cdbfe6" : "#3a3346";
  return <svg viewBox="0 0 64 64" width="100%" height="100%" style={p?.svgStyle} aria-hidden="true" className="riya-piece">
    <ellipse cx="32" cy="58" rx="20" ry="3" fill="#171525" opacity=".15" />
    <g fill={fill} stroke={edge} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" color={accent}>
      {REGENT[kind]}<rect x="17" y="48" width="30" height="5" rx="1.5" /><rect x="14" y="53" width="36" height="5" rx="2" />
    </g>
    {kind === "B" && <path d="M36 21l-7 9" stroke={accent} strokeWidth="2" strokeLinecap="round" />}
  </svg>;
}

// ---- Neon: glowing outlines that pop on dark boards ---------------------------------------
function Neon(kind: Kind, dark: boolean, p?: Props) {
  const glow = dark ? "#ff5fb4" : "#5ff2ff";
  return <svg viewBox="0 0 64 64" width="100%" height="100%" style={{ ...p?.svgStyle, filter: `drop-shadow(0 0 2.5px ${glow})` }} aria-hidden="true" className="riya-piece">
    <g fill={dark ? "#1b0f2acc" : "#0f2430cc"} stroke={glow} strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round" color={glow}>
      {REGENT[kind]}<rect x="17" y="48" width="30" height="5" rx="1.5" /><rect x="14" y="53" width="36" height="5" rx="2" />
    </g>
  </svg>;
}

// ---- Glyph: lettered tokens, the clearest set at tiny sizes --------------------------------
function Glyph(kind: Kind, dark: boolean, p?: Props) {
  return <svg viewBox="0 0 64 64" width="100%" height="100%" style={p?.svgStyle} aria-hidden="true" className="riya-piece">
    <circle cx="32" cy="33" r="23" fill={dark ? "#2d2740" : "#fbf6ea"} stroke={dark ? "#0f0c16" : "#4a4058"} strokeWidth="3" />
    <circle cx="32" cy="33" r="18" fill="none" stroke={dark ? "#6d5f8e" : "#d8c9b0"} strokeWidth="1.6" />
    <text x="32" y="34" textAnchor="middle" dominantBaseline="central" fontFamily="ui-sans-serif, system-ui, sans-serif" fontWeight="800" fontSize="24" fill={dark ? "#f3eaff" : "#2d2740"}>{kind === "N" ? "N" : kind}</text>
  </svg>;
}

// ---- Pixel: 8-bit sprites on a 16×16 grid ------------------------------------------------
const SPRITES: Record<Kind, string[]> = {
  P: ["................", "................", "......xxxx......", ".....x####x.....", ".....x####x.....", ".....x####x.....", "......xxxx......", "......x##x......", ".....x####x.....", "......x##x......", ".....x####x.....", "....x######x....", "...x########x...", "...xxxxxxxxxx...", "..x##########x..", "..xxxxxxxxxxxx.."],
  R: ["................", "..xxx.xxxx.xxx..", "..x#x.x##x.x#x..", "..x#xxx##xxx#x..", "..x##########x..", "...xx######xx...", "....x######x....", "....x######x....", "....x######x....", "....x######x....", "....x######x....", "...xx######xx...", "..x##########x..", "..xxxxxxxxxxxx..", ".x############x.", ".xxxxxxxxxxxxxx."],
  N: ["................", ".......xx.......", "......x#x.......", ".....x###xx.....", "....x#x####x....", "...x########x...", "..x#########x...", "..x##xx#####x...", "...xx.x#####x...", ".....x######x...", "....x######x....", "...x#######x....", "...x########x...", "..x##########x..", ".x############x.", ".xxxxxxxxxxxxxx."],
  B: ["................", ".......xx.......", "......x##x......", ".......xx.......", "......x##x......", ".....x##x#x.....", "....x##x###x....", "....x#x####x....", "....x######x....", ".....x####x.....", "......x##x......", ".....x####x.....", "....x######x....", "...x########x...", "..x##########x..", "..xxxxxxxxxxxx.."],
  Q: ["................", "..x...x..x...x..", ".x#x.x#xx#x.x#x.", "..x#x.x##x.x#x..", "..x##x####x##x..", "..x##########x..", "...x########x...", "....x######x....", ".....x####x.....", ".....x####x.....", "....x######x....", "....xxxxxxxx....", "...x########x...", "..x##########x..", ".x############x.", ".xxxxxxxxxxxxxx."],
  K: [".......xx.......", "......x##x......", ".....xx##xx.....", ".....x####x.....", ".....xx##xx.....", "...xxxx##xxxx...", "..x##########x..", "..x##########x..", "...x########x...", "....x######x....", "....x######x....", "....xxxxxxxx....", "...x########x...", "..x##########x..", ".x############x.", ".xxxxxxxxxxxxxx."],
};
function Pixel(kind: Kind, dark: boolean, p?: Props) {
  const fill = dark ? "#43365f" : "#f8f1e0", line = dark ? "#0d0a15" : "#2b2238", shine = dark ? "#7d68a8" : "#ffffff";
  return <svg viewBox="0 0 64 64" width="100%" height="100%" style={p?.svgStyle} aria-hidden="true" className="riya-piece" shapeRendering="crispEdges">
    {SPRITES[kind].flatMap((row, y) => [...row].map((c, x) => c === "." ? null : <rect key={`${x}-${y}`} x={x * 4} y={y * 4} width="4.05" height="4.05" fill={c === "x" ? line : fill} />))}
    <rect x="20" y="52" width="4" height="4" fill={shine} opacity=".6" />
  </svg>;
}

// ---- Bubble: friendly chunky pieces with faces --------------------------------------------
function Bubble(kind: Kind, dark: boolean, p?: Props) {
  const fill = dark ? "#4a3d66" : "#fff8ec", edge = dark ? "#19131f" : "#3b2f4a", eye = dark ? "#fff8ec" : "#2b2238", cheek = dark ? "#e78bb0" : "#f2a7a0";
  const hat: Record<Kind, JSX.Element | null> = {
    P: null,
    R: <path d="M20 17v-7h5v4h4v-4h6v4h4v-4h5v7z" />,
    B: <path d="M32 3c6 5 9 9 9 13H23c0-4 3-8 9-13z" />,
    N: <><path d="M21 18l2-12 7 8z" /><path d="M43 18l-2-12-7 8z" /><path d="M24 16c3-4 13-4 16 0" fill="none" /></>,
    Q: <path d="M21 17l1-9 5 5 5-7 5 7 5-5 1 9z" />,
    K: <><path d="M22 17l1-7 9 3 9-3 1 7z" /><path d="M30 1h4v3h3v4h-3v3h-4V8h-3V4h3z" /></>,
  };
  return <svg viewBox="0 0 64 64" width="100%" height="100%" style={p?.svgStyle} aria-hidden="true" className="riya-piece">
    <ellipse cx="32" cy="59" rx="18" ry="3" fill="#171525" opacity=".15" />
    <g fill={fill} stroke={edge} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round">
      <path d="M15 57c-2-11 4-21 17-21s19 10 17 21z" />
      {hat[kind]}
      <circle cx="32" cy="27" r={kind === "P" ? 12 : 11.5} />
      {kind === "N" && <ellipse cx="32" cy="33" rx="6" ry="4" />}
    </g>
    <circle cx="27.5" cy="26" r="1.9" fill={eye} /><circle cx="36.5" cy="26" r="1.9" fill={eye} />
    <circle cx="24.5" cy="30.5" r="1.8" fill={cheek} opacity=".7" /><circle cx="39.5" cy="30.5" r="1.8" fill={cheek} opacity=".7" />
    {kind === "N" ? <><circle cx="30" cy="33" r=".9" fill={eye} /><circle cx="34" cy="33" r=".9" fill={eye} /></> : <path d="M29.5 31c1.5 1.4 3.5 1.4 5 0" fill="none" stroke={eye} strokeWidth="1.4" strokeLinecap="round" />}
  </svg>;
}

import type { Material3dId, PieceSetId } from "@/lib/preferences";
export type { Material3dId, PieceSetId };
export const PIECE_SETS: { id: PieceSetId; name: string; note: string; pieces: PieceMap }[] = [
  { id: "meridian", name: "Meridian", note: "sculpted", pieces: SLATE_PIECES },
  { id: "onyx", name: "Onyx", note: "geometric", pieces: ONYX_PIECES },
  { id: "regent", name: "Regent", note: "classic tournament", pieces: build(Regent) },
  { id: "glyph", name: "Glyph", note: "lettered, clearest", pieces: build(Glyph) },
  { id: "neon", name: "Neon", note: "glow, for dark boards", pieces: build(Neon) },
  { id: "pixel", name: "Pixel", note: "8-bit", pieces: build(Pixel) },
  { id: "bubble", name: "Bubble", note: "friendly faces", pieces: build(Bubble) },
];
export const pieceSet = (id: string | undefined): PieceMap => (PIECE_SETS.find(s => s.id === id) ?? PIECE_SETS[0]).pieces;

/** The player's chosen 2D piece set. */
export function usePieceSet(): PieceMap {
  return pieceSet(usePreferences().pieces);
}

// ---- 3D piece materials ---------------------------------------------------------------------
export const MATERIALS_3D: { id: Material3dId; name: string; w: string; b: string }[] = [
  { id: "ivory", name: "Ivory & plum", w: "#efdbb7", b: "#57486b" },
  { id: "marble", name: "Marble", w: "#f1efea", b: "#3d414c" },
  { id: "wood", name: "Maple & walnut", w: "#e3bb82", b: "#6b4127" },
  { id: "jade", name: "Jade & onyx", w: "#cfe8d6", b: "#25453c" },
  { id: "royal", name: "Gold & silver", w: "#e6c35c", b: "#8f98ab" },
  { id: "glass", name: "Frost & ink", w: "#dcefff", b: "#2b3763" },
];
export const material3d = (id: string | undefined) => MATERIALS_3D.find(m => m.id === id) ?? MATERIALS_3D[0];
