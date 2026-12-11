"use client";
// A flat, label-free board for drills that need every square to be clickable
// (coordinate training and the board editor). Uses the player's board finish and pieces.
import { useBoardTheme } from "@/components/board/BoardAppearance";
import { textureCss } from "@/lib/boardThemes";
import { pieceSet } from "@/components/board/pieceSets";
import { usePreferences } from "@/hooks/usePreferences";
import { PIECE_NAMES, type Placement } from "@/lib/positionEditor";

export type FlatMark = "good" | "bad" | "target" | "selected";

const COLOR_NAMES: Record<string, string> = { w: "White", b: "Black" };

export function FlatBoard({ orientation, placement = {}, marks = {}, onSquare, showCoordinates = false, announceSquares = true, label, disabled = false, markKey = 0 }: {
  orientation: "white" | "black";
  placement?: Placement;
  marks?: Record<string, FlatMark>;
  onSquare?: (square: string) => void;
  /** Rank and file letters along the edge. Off in the coordinate trainer. */
  showCoordinates?: boolean;
  /** Square names for assistive technology. Off when the name is the answer. */
  announceSquares?: boolean;
  label: string;
  disabled?: boolean;
  /** Change to replay the flash on a square that is marked again. */
  markKey?: number;
}) {
  const theme = useBoardTheme();
  const prefs = usePreferences();
  const set = pieceSet(prefs.pieces);
  const ranks = orientation === "white" ? [8, 7, 6, 5, 4, 3, 2, 1] : [1, 2, 3, 4, 5, 6, 7, 8];
  const files = orientation === "white" ? [..."abcdefgh"] : [..."hgfedcba"];
  return (
    <div className="relative">
      <div role="grid" aria-label={label} className="grid aspect-square w-full touch-manipulation select-none grid-cols-8 grid-rows-8 overflow-hidden rounded-xl shadow-[0_18px_40px_-24px_rgba(40,25,70,.55)]">
        {ranks.map(rank => (
          <div key={rank} role="row" className="contents">
            {files.map(file => {
              const sq = `${file}${rank}`;
              const dark = (file.charCodeAt(0) - 97 + rank) % 2 === 1;
              const piece = placement[sq];
              const mark = marks[sq];
              const name = piece ? `${COLOR_NAMES[piece[0]]} ${PIECE_NAMES[piece[1]]}` : "empty";
              return (
                <button key={sq} type="button" role="gridcell" data-square={sq} disabled={disabled}
                  aria-label={announceSquares ? `${sq}, ${name}` : piece ? name : "Square"}
                  onClick={() => onSquare?.(sq)}
                  className="relative grid min-h-0 min-w-0 place-items-center outline-none focus-visible:z-10 focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-[var(--brass)] disabled:cursor-default"
                  style={{ backgroundColor: dark ? theme.dark : theme.light, backgroundImage: textureCss(theme.texture, dark) }}>
                  {mark === "good" && <span key={`g${markKey}`} aria-hidden="true" className="absolute inset-0 bg-[rgba(47,138,92,.6)] riya-flash" />}
                  {mark === "bad" && <span key={`b${markKey}`} aria-hidden="true" className="absolute inset-0 bg-[rgba(200,62,44,.6)] riya-flash" />}
                  {mark === "selected" && <span aria-hidden="true" className="absolute inset-0" style={{ background: theme.selected }} />}
                  {mark === "target" && <span aria-hidden="true" className="absolute inset-[8%] rounded-full border-[5px] border-[rgba(138,72,220,.95)] shadow-[0_0_0_3px_rgba(255,255,255,.5)]" />}
                  {piece && set[piece] && <span aria-hidden="true" className="pointer-events-none relative block size-[86%]">{set[piece]()}</span>}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      {/* Coordinates sit in a separate, hidden layer so they never clash with square names. */}
      {showCoordinates && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 grid grid-cols-8 grid-rows-8">
          {ranks.flatMap((rank, r) => files.map((file, f) => {
            const dark = (file.charCodeAt(0) - 97 + rank) % 2 === 1, color = dark ? theme.light : theme.dark;
            return <span key={`${file}${rank}`} className="relative">
              {f === 0 && <span className="absolute left-[3px] top-[1px] text-[clamp(8px,1.5vw,11px)] font-bold" style={{ color }}>{rank}</span>}
              {r === 7 && <span className="absolute bottom-[1px] right-[4px] text-[clamp(8px,1.5vw,11px)] font-bold" style={{ color }}>{file}</span>}
            </span>;
          }))}
        </div>
      )}
    </div>
  );
}
