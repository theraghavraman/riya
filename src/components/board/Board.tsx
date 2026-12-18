"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import dynamic from "next/dynamic";
import type { PieceDropHandlerArgs, PieceHandlerArgs, SquareHandlerArgs } from "react-chessboard";
const Chessboard = dynamic(() => import("react-chessboard").then(m => m.Chessboard), { ssr: false, loading: () => <div className="aspect-square rounded-xl bg-surface-2" role="status" aria-label="Loading 2D board"/> });
import type { MoveTarget } from "@/game/BotGameController";
import { textureCss, type BoardTheme } from "@/lib/boardThemes";
import { usePreferences } from "@/hooks/usePreferences";
import { pieceSet, type PieceMap } from "./pieceSets";
import {SpatialBoard, standardCells, type BoardBadge, type Cell3D} from "./SpatialBoard";
import {parseFenPieces} from "@/spatial/geometry";
import { PromotionPicker } from "./PromotionPicker";
import { BoardAppearance, useBoardTheme } from "./BoardAppearance";
import { drawColor, EMPTY_ANNOTATIONS, toggleAnnotation, type Annotations } from "./annotations";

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
  arrows?: {from:string;to:string;color?:string}[];
  queued?: {from:string;to:string}|null;
  /** Extra square marks: a hint ring, or green/red feedback after a move. */
  marks?: Record<string, "hint" | "good" | "bad" | "star">;
  /** Shown directly under the board, above the appearance controls (memoize it to keep the board memoized). */
  below?: ReactNode;
  /** Blindfold: draw an empty board. Moves still work by clicking squares, from the real position. */
  hidePieces?: boolean;
  /** A move-classification badge on one square (Game Review). */
  badge?: BoardBadge | null;
  /** Shown beside the board at the same height, e.g. an evaluation bar. */
  aside?: ReactNode;
  /** Show a new position at once instead of animating to it (e.g. a new lesson step). */
  instant?: boolean;
  /** Whether the auto-queen setting may skip the promotion picker. Puzzles turn it off: an underpromotion can be the solution. */
  allowAutoQueen?: boolean;
}

const EMPTY_BOARD = "8/8/8/8/8/8/8/8 w - - 0 1";
/** A gold star drawn on a square (lesson drills). */
const STAR_IMAGE = `url("data:image/svg+xml,${encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><path d='M50.0 22.0 L57.6 41.5 L78.5 42.7 L62.4 56.0 L67.6 76.3 L50.0 65.0 L32.4 76.3 L37.6 56.0 L21.5 42.7 L42.4 41.5Z' fill='#f2c94c' stroke='#9a6b12' stroke-width='3.5' stroke-linejoin='round'/></svg>")}")`;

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
  marks, arrows, queued, below, hidePieces = false, badge = null, aside, instant = false, allowAutoQueen = true,
}: BoardProps) {
  const displayFen = hidePieces ? EMPTY_BOARD : fen;
  // Right-click drawings belong to one position: a move or a normal click clears them.
  const [drawn, setDrawn] = useState<{ fen: string; marks: Annotations }>({ fen, marks: EMPTY_ANNOTATIONS });
  const marksNow = drawn.fen === fen ? drawn.marks : EMPTY_ANNOTATIONS;
  const annotate = useCallback((from: string, to: string, mods: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean; altKey: boolean }) =>
    setDrawn(d => ({ fen, marks: toggleAnnotation(d.fen === fen ? d.marks : EMPTY_ANNOTATIONS, from, to, drawColor(mods)) })), [fen]);
  const clearDrawn = useCallback(() => setDrawn(d => (d.marks.arrows.length || d.marks.circles.length ? { fen, marks: EMPTY_ANNOTATIONS } : d)), [fen]);
  const rightDown = useRef<string | null>(null);
  const prefs=usePreferences();
  const pieces=useMemo(()=>labelPieces(pieceSet(prefs.pieces)),[prefs.pieces]);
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
        if(prefs.autoQueen&&allowAutoQueen)return onMove(from,to,"q");
        setPromotion({ from, to, fen });
        return false;
      }
      return onMove(from, to);
    },
    [fen, interactive, needsPromotion, onMove,prefs.autoQueen,allowAutoQueen],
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
  const onSquareClick = useCallback(({square}:SquareHandlerArgs)=>{clearDrawn();clickSquare(square,pieceAt(fen,square));},[clickSquare,fen,clearDrawn]);
  const onSquareMouseDown = useCallback(({square}:SquareHandlerArgs,e:React.MouseEvent)=>{if(e.button===2)rightDown.current=square;},[]);
  const onSquareMouseUp = useCallback(({square}:SquareHandlerArgs,e:React.MouseEvent)=>{if(e.button!==2||!rightDown.current)return;const from=rightDown.current;rightDown.current=null;annotate(from,square,e);},[annotate]);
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
      else if (kind === "star") add(sq, STAR_IMAGE);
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
    for (const [sq, l] of Object.entries(layers)) {
      // Keep the tile texture under any highlight on this square.
      const tex = textureCss(theme.texture, (sq.charCodeAt(0) - 97 + Number(sq[1])) % 2 === 1);
      styles[sq] = { backgroundImage: [...l, ...(tex ? [tex] : [])].join(", ") };
    }
    return styles;
  }, [selected, lastMove, checkSquare, theme, marks,queued]);

  const options = useMemo(
    () => ({
      id,
      pieces,
      position: displayFen,
      boardOrientation: orientation,
      allowDragging: interactive,
      canDragPiece,
      onPieceDrag,
      onPieceDrop,
      onSquareClick,
      onSquareMouseDown,
      onSquareMouseUp,
      allowDrawingArrows: false,
      squareStyles,
      animationDurationInMs: prefs.animation === "fast" ? 120 : 220,
      showAnimations: !instant && !reducedMotion && prefs.animation !== "off",
      boardStyle: { borderRadius: "12px", overflow: "hidden" } as CSSProperties,
      lightSquareStyle: { backgroundColor: theme.light, backgroundImage: textureCss(theme.texture, false) },
      darkSquareStyle: { backgroundColor: theme.dark, backgroundImage: textureCss(theme.texture, true) },
      lightSquareNotationStyle: { color: theme.dark, fontWeight: 650 },
      darkSquareNotationStyle: { color: theme.light, fontWeight: 650 },
      alphaNotationStyle: { fontSize: "clamp(9px, 1.6vw, 12px)", position: "absolute", bottom: 1, right: 4, userSelect: "none" } as CSSProperties,
      numericNotationStyle: { fontSize: "clamp(9px, 1.6vw, 12px)", position: "absolute", top: 2, left: 3, userSelect: "none" } as CSSProperties,
      dropSquareStyle: { boxShadow: "inset 0 0 0 3px var(--brass)" },
    }),
    [id, displayFen, orientation, interactive, canDragPiece, onPieceDrag, onPieceDrop, onSquareClick, onSquareMouseDown, onSquareMouseUp, squareStyles, reducedMotion, theme,pieces,prefs.animation,instant],
  );

  const spatialCells=useMemo(()=>{
    const extra: Record<string,Partial<Cell3D>>={};const add=(sq:string,p:Partial<Cell3D>)=>{extra[sq]={...extra[sq],...p}};
    if(lastMove){add(lastMove.from,{last:true});add(lastMove.to,{last:true});}
    if(queued){add(queued.from,{queued:true});add(queued.to,{queued:true});}
    if(checkSquare)add(checkSquare,{check:true});
    if(selected){add(selected.square,{selected:true});for(const t of selected.targets)add(t.square,{target:true,capture:t.capture});}
    for(const [sq,mark] of Object.entries(marks??{}))add(sq,{mark});
    return standardCells(displayFen,orientation,extra);
  },[displayFen,orientation,lastMove,queued,checkSquare,selected,marks]);
  const fenPieces = useMemo(() => parseFenPieces(fen), [fen]);
  const spatialClick=(sq:string)=>{clearDrawn();const p=fenPieces[sq];clickSquare(sq,p?`${p===p.toUpperCase()?"w":"b"}${p.toUpperCase()}`:undefined);};
  return (
    <div className="riya-board-shell">
    <div className={aside ? "flex items-stretch gap-2" : "contents"}>
    {aside}
    <div className={aside ? "min-w-0 flex-1" : "contents"}>
    <div data-testid={id} data-fen={fen} data-orientation={orientation} onContextMenu={e => e.preventDefault()} className={`relative w-full select-none ${interactive ? "touch-none" : "touch-auto"}`}>
      {prefs.boardView==="3d"?<SpatialBoard cells={spatialCells} size={8} tilt={prefs.boardTilt} theme={theme} interactive={interactive} onSquare={spatialClick} onDrag={(from,to)=>{if(getTargets?.(from).some(t=>t.square===to))attemptMove(from,to);else setSelection(null);}} arrows={arrows} badge={badge} drawnArrows={marksNow.arrows} circles={marksNow.circles} onAnnotate={annotate} instant={instant}/>:<Chessboard options={options} />}
      {prefs.boardView==="2d" && badge && (()=>{const f=badge.square.charCodeAt(0)-97,r=Number(badge.square[1]);const col=orientation==="white"?f:7-f,row=orientation==="white"?8-r:r-1;return <span data-testid="move-badge" data-label={badge.label} aria-hidden="true" className="pointer-events-none absolute z-20 grid size-[5.2%] min-h-5 min-w-5 place-items-center rounded-full border-2 border-white text-[clamp(9px,1.6vw,13px)] font-extrabold leading-none text-white shadow-md" style={{background:badge.color,left:`${(col+1)*12.5}%`,top:`${row*12.5}%`,transform:"translate(-70%,-30%)"}}>{badge.symbol}</span>;})()}
      {prefs.boardView==="2d" && (marksNow.arrows.length>0||marksNow.circles.length>0) && <DrawnLayer marks={marksNow} orientation={orientation}/>}
      {prefs.boardView==="2d" && !!arrows?.length && <svg className="pointer-events-none absolute inset-0 z-10 h-full w-full" viewBox="0 0 800 800" aria-hidden="true" data-testid="analysis-arrows">{arrows.map((a,i)=>{const xy=(sq:string)=>{const f=sq.charCodeAt(0)-97,r=8-Number(sq[1]);return orientation==='white'?[50+f*100,50+r*100]:[750-f*100,750-r*100]};const [x,y]=xy(a.from),[tx,ty]=xy(a.to);const dx=tx-x,dy=ty-y,len=Math.hypot(dx,dy);if(!len)return null;const ux=dx/len,uy=dy/len;const ex=tx-ux*26,ey=ty-uy*26,bx=ex-ux*44,by=ey-uy*44;return <g key={i} opacity=".82" fill={a.color ?? "#7542b2"} stroke="#fff4dc" strokeWidth="2"><path d={`M${x-uy*12} ${y+ux*12} L${bx-uy*12} ${by+ux*12} L${bx-uy*30} ${by+ux*30} L${ex} ${ey} L${bx+uy*30} ${by-ux*30} L${bx+uy*12} ${by-ux*12} L${x+uy*12} ${y-ux*12} Z`}/></g>})}</svg>}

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
    </div>
    </div>
    {below}
    {getTargets && <BoardAppearance />}
    </div>
  );
}

export const Board = memo(BoardImpl);

/** Right-click drawings on the 2D board. */
function DrawnLayer({ marks, orientation }: { marks: Annotations; orientation: "white" | "black" }) {
  const xy = (sq: string) => { const f = sq.charCodeAt(0) - 97, r = 8 - Number(sq[1]); return orientation === "white" ? [50 + f * 100, 50 + r * 100] : [750 - f * 100, 750 - r * 100]; };
  return <svg className="pointer-events-none absolute inset-0 z-10 h-full w-full" viewBox="0 0 800 800" aria-hidden="true" data-testid="drawn-arrows">
    {marks.circles.map(c => { const [x, y] = xy(c.square); return <circle key={c.square} cx={x} cy={y} r="44" fill="none" stroke={c.color} strokeWidth="8" opacity=".85" />; })}
    {marks.arrows.map((a, i) => {
      const [x, y] = xy(a.from), [tx, ty] = xy(a.to); const dx = tx - x, dy = ty - y, len = Math.hypot(dx, dy); if (!len) return null;
      const ux = dx / len, uy = dy / len, ex = tx - ux * 22, ey = ty - uy * 22, bx = ex - ux * 40, by = ey - uy * 40;
      return <path key={i} opacity=".8" fill={a.color} d={`M${x - uy * 11} ${y + ux * 11} L${bx - uy * 11} ${by + ux * 11} L${bx - uy * 27} ${by + ux * 27} L${ex} ${ey} L${bx + uy * 27} ${by - ux * 27} L${bx + uy * 11} ${by - ux * 11} L${x + uy * 11} ${y - ux * 11} Z`} />;
    })}
  </svg>;
}

const PIECE_NAMES: Record<string, string> = { P: "pawn", N: "knight", B: "bishop", R: "rook", Q: "queen", K: "king" };
/** Gives each 2D piece an accessible name ("White knight on g1"), since the board makes pieces draggable buttons. */
function labelPieces(set: PieceMap): PieceMap {
  return Object.fromEntries(Object.entries(set).map(([k, render]) => [k, (p?: { square?: string; svgStyle?: CSSProperties }) => (
    <span role="img" aria-label={`${k[0] === "w" ? "White" : "Black"} ${PIECE_NAMES[k[1]] ?? "piece"}${p?.square ? ` on ${p.square}` : ""}`} style={{ display: "grid", placeItems: "center", width: "100%", height: "100%" }}>{render(p)}</span>
  )]));
}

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
