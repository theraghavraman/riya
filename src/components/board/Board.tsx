"use client";

import { memo, useCallback, useEffect, useMemo, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import dynamic from "next/dynamic";
import type { PieceDropHandlerArgs, PieceHandlerArgs, SquareHandlerArgs } from "react-chessboard";
const Chessboard = dynamic(() => import("react-chessboard").then(m => m.Chessboard), { ssr: false, loading: () => <div className="aspect-square rounded-xl bg-surface-2" role="status" aria-label="Loading 2D board"/> });
import type { MoveTarget } from "@/game/BotGameController";
import { type BoardTheme } from "@/lib/boardThemes";
import { usePreferences } from "@/hooks/usePreferences";
import { ONYX_PIECES } from "./OnyxPieces";
import { SLATE_PIECES } from "./SlatePieces";
import {SpatialBoard, standardCells, type Cell3D} from "./SpatialBoard";
import {parseFenPieces} from "@/spatial/geometry";
import { PromotionPicker } from "./PromotionPicker";
import { BoardAppearance, useBoardTheme } from "./BoardAppearance";

export interface BoardProps {
  id: string;
  fen: string;
  orientation: "white" | "black";
  /** Whether the player may move right now. */
  interactive?: boolean;
  /** Which colour the player controls. */
  movableColor?: "w" | "b";
  lastMove?: { from: string; to: string } | null;
  checkSquare?: string | null;
  getTargets?: (square: string) => MoveTarget[];
  needsPromotion?: (from: string, to: string) => boolean;
  onMove?: (from: string, to: string, promotion?: string) => boolean;
  theme?: BoardTheme;
  arrows?: {from:string;to:string}[];
  queued?: {from:string;to:string}|null;
  /** Extra square marks: a hint ring, or green/red feedback after a move. */
  marks?: Record<string, "hint" | "good" | "bad">;
  /** Shown directly under the board, above the appearance controls (memoize it to keep the board memoized). */
  below?: ReactNode;
}

function subscribeReducedMotion(cb: () => void) {
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}
const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function BoardImpl({
  id,
  fen,
  orientation,
  interactive = false,
  movableColor,
  lastMove,
  checkSquare,
  getTargets,
  needsPromotion,
  onMove,
  theme: suppliedTheme,
  marks, arrows, queued, below,
}: BoardProps) {
  const prefs=usePreferences();
  const pieces=prefs.pieces==="onyx"?ONYX_PIECES:SLATE_PIECES;
  const preferredTheme = useBoardTheme();
  const theme = suppliedTheme ?? preferredTheme;
  // Selection is tied to the position it was made in, so it clears itself when the board changes.
  const [selection, setSelection] = useState<{ square: string; fen: string; targets: MoveTarget[] } | null>(null);
  const [promotion, setPromotion] = useState<{ from: string; to: string; fen: string } | null>(null);
  const reducedMotion = useSyncExternalStore(subscribeReducedMotion, prefersReducedMotion, () => false);

  const selected = selection && selection.fen === fen && interactive ? selection : null;
  const pendingPromotion = promotion && promotion.fen === fen && interactive ? promotion : null;

  const select = useCallback(
    (square: string) => {
      const targets = getTargets?.(square) ?? [];
      setSelection(targets.length ? { square, fen, targets } : null);
    },
    [fen, getTargets],
  );

  const attemptMove = useCallback(
    (from: string, to: string): boolean => {
      setSelection(null);
      if (!interactive || !onMove) return false;
      if (needsPromotion?.(from, to)) {
        if(prefs.autoQueen)return onMove(from,to,"q");
        setPromotion({ from, to, fen });
        return false;
      }
      return onMove(from, to);
    },
    [fen, interactive, needsPromotion, onMove,prefs.autoQueen],
  );

  const ownPiece = useCallback(
    (pieceType: string | undefined) => Boolean(pieceType && movableColor && pieceType[0] === movableColor),
    [movableColor],
  );

  const clickSquare = useCallback(
    (square: string, pieceType?: string) => {
      if (!interactive) return;
      if (selected && selected.targets.some((t) => t.square === square)) {
        attemptMove(selected.square, square);
        return;
      }
      if (selected?.square === square) {
        setSelection(null);
        return;
      }
      if (ownPiece(pieceType)) select(square);
      else setSelection(null);
    },
    [attemptMove, interactive, ownPiece, select, selected],
  );

  // Read the piece from our own position, not the board library's: while a move
  // is still animating (about 200 ms) the library reports the previous position,
  // which made quick clicks and drags right after a move get ignored.
  const onSquareClick = useCallback(({square}:SquareHandlerArgs)=>clickSquare(square,pieceAt(fen,square)),[clickSquare,fen]);
  const onPieceDrag = useCallback(
    ({ square }: PieceHandlerArgs) => {
      if (square && interactive) select(square);
    },
    [interactive, select],
  );

  const onPieceDrop = useCallback(
    ({ sourceSquare, targetSquare }: PieceDropHandlerArgs) => {
      if (!targetSquare || targetSquare === sourceSquare) return false;
      return attemptMove(sourceSquare, targetSquare);
    },
    [attemptMove],
  );

  const canDragPiece = useCallback(
    ({ piece, square }: PieceHandlerArgs) => interactive && ownPiece(square ? pieceAt(fen, square) : piece.pieceType),
    [fen, interactive, ownPiece],
  );

  // Escape cancels a selection or an open promotion picker.
  useEffect(() => {
    if (!selected && !pendingPromotion) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelection(null);
        setPromotion(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected, pendingPromotion]);

  const squareStyles = useMemo(() => {
    const layers: Record<string, string[]> = {};
    const add = (sq: string, layer: string) => (layers[sq] ??= []).push(layer);
    const tint = (c: string) => `linear-gradient(${c}, ${c})`;

    if (selected) {
      for (const t of selected.targets) {
        add(
          t.square,
          t.capture
            ? `radial-gradient(circle, transparent 0 67%, ${theme.hint} 68% 83%, transparent 84%)`
            : `radial-gradient(circle, ${theme.hint} 0 17%, transparent 18%)`,
        );
      }
      add(selected.square, tint(theme.selected));
    }
    for (const [sq, kind] of Object.entries(marks ?? {})) {
      if (kind === "hint") add(sq, "radial-gradient(circle, transparent 0 58%, rgba(138,72,220,0.95) 60% 70%, transparent 72%)");
      else add(sq, tint(kind === "good" ? "rgba(47,138,92,0.55)" : "rgba(200,62,44,0.6)"));
    }
    if(queued){add(queued.from,tint("rgba(80,143,225,.55)"));add(queued.to,tint("rgba(80,143,225,.55)"));}
    if (lastMove) {
      add(lastMove.from, tint(theme.lastMove));
      add(lastMove.to, tint(theme.lastMove));
    }
    if (checkSquare) {
      add(checkSquare, "radial-gradient(circle, rgba(214,48,36,0.95) 0%, rgba(214,48,36,0.55) 32%, transparent 70%)");
    }
    const styles: Record<string, CSSProperties> = {};
    for (const [sq, l] of Object.entries(layers)) styles[sq] = { backgroundImage: l.join(", ") };
    return styles;
  }, [selected, lastMove, checkSquare, theme, marks,queued]);

  const options = useMemo(
    () => ({
      id,
      pieces,
      position: fen,
      boardOrientation: orientation,
      allowDragging: interactive,
      canDragPiece,
      onPieceDrag,
      onPieceDrop,
      onSquareClick,
      squareStyles,
      animationDurationInMs: 200,
      showAnimations: !reducedMotion,
      boardStyle: { borderRadius: "12px", overflow: "hidden" } as CSSProperties,
      lightSquareStyle: { backgroundColor: theme.light },
      darkSquareStyle: { backgroundColor: theme.dark },
      lightSquareNotationStyle: { color: theme.dark, fontWeight: 650 },
      darkSquareNotationStyle: { color: theme.light, fontWeight: 650 },
      alphaNotationStyle: { fontSize: "clamp(9px, 1.6vw, 12px)", position: "absolute", bottom: 1, right: 4, userSelect: "none" } as CSSProperties,
      numericNotationStyle: { fontSize: "clamp(9px, 1.6vw, 12px)", position: "absolute", top: 2, left: 3, userSelect: "none" } as CSSProperties,
      dropSquareStyle: { boxShadow: "inset 0 0 0 3px var(--brass)" },
    }),
    [id, fen, orientation, interactive, canDragPiece, onPieceDrag, onPieceDrop, onSquareClick, squareStyles, reducedMotion, theme,pieces],
  );

  const spatialCells=useMemo(()=>{
    const extra: Record<string,Partial<Cell3D>>={};const add=(sq:string,p:Partial<Cell3D>)=>{extra[sq]={...extra[sq],...p}};
    if(lastMove){add(lastMove.from,{last:true});add(lastMove.to,{last:true});}
    if(queued){add(queued.from,{queued:true});add(queued.to,{queued:true});}
    if(checkSquare)add(checkSquare,{check:true});
    if(selected){add(selected.square,{selected:true});for(const t of selected.targets)add(t.square,{target:true,capture:t.capture});}
    for(const [sq,mark] of Object.entries(marks??{}))add(sq,{mark});
    return standardCells(fen,orientation,extra);
  },[fen,orientation,lastMove,queued,checkSquare,selected,marks]);
  const fenPieces = useMemo(() => parseFenPieces(fen), [fen]);
  const spatialClick=(sq:string)=>{const p=fenPieces[sq];clickSquare(sq,p?`${p===p.toUpperCase()?"w":"b"}${p.toUpperCase()}`:undefined);};
  return (
    <div className="riya-board-shell">
    <div data-testid={id} data-fen={fen} data-orientation={orientation} className={`relative w-full select-none ${interactive ? "touch-none" : "touch-auto"}`}>
      {prefs.boardView==="3d"?<SpatialBoard cells={spatialCells} size={8} tilt={prefs.boardTilt} theme={theme} interactive={interactive} onSquare={spatialClick} onDrag={(from,to)=>{if(getTargets?.(from).some(t=>t.square===to))attemptMove(from,to);else setSelection(null);}} arrows={arrows}/>:<Chessboard options={options} />}
      {prefs.boardView==="2d" && !!arrows?.length && <svg className="pointer-events-none absolute inset-0 z-10 h-full w-full" viewBox="0 0 800 800" aria-hidden="true" data-testid="analysis-arrows">{arrows.map((a,i)=>{const xy=(sq:string)=>{const f=sq.charCodeAt(0)-97,r=8-Number(sq[1]);return orientation==='white'?[50+f*100,50+r*100]:[750-f*100,750-r*100]};const [x,y]=xy(a.from),[tx,ty]=xy(a.to);const dx=tx-x,dy=ty-y,len=Math.hypot(dx,dy);if(!len)return null;const ux=dx/len,uy=dy/len;const ex=tx-ux*26,ey=ty-uy*26,bx=ex-ux*44,by=ey-uy*44;return <g key={i} opacity=".82" fill="#7542b2" stroke="#fff4dc" strokeWidth="2"><path d={`M${x-uy*12} ${y+ux*12} L${bx-uy*12} ${by+ux*12} L${bx-uy*30} ${by+ux*30} L${ex} ${ey} L${bx+uy*30} ${by-ux*30} L${bx+uy*12} ${by-ux*12} L${x+uy*12} ${y-ux*12} Z`}/></g>})}</svg>}

      {pendingPromotion && movableColor && (
        <PromotionPicker
          spatial={prefs.boardView==="3d"}
          color={movableColor}
          square={pendingPromotion.to}
          orientation={orientation}
          onPick={(piece) => {
            setPromotion(null);
            onMove?.(pendingPromotion.from, pendingPromotion.to, piece);
          }}
          onCancel={() => setPromotion(null)}
        />
      )}
    </div>
    {below}
    {getTargets && <BoardAppearance />}
    </div>
  );
}

export const Board = memo(BoardImpl);

/** Piece code ("wP", "bK", ...) on a square of a FEN position, or undefined. */
function pieceAt(fen: string, square: string): string | undefined {
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]);
  const row = fen.split(" ")[0]?.split("/")[8 - rank];
  if (!row || file < 0 || file > 7) return undefined;
  let col = 0;
  for (const ch of row) {
    if (/\d/.test(ch)) col += Number(ch);
    else {
      if (col === file) return (ch === ch.toUpperCase() ? "w" : "b") + ch.toUpperCase();
      col++;
    }
    if (col > file) return undefined;
  }
  return undefined;
}
