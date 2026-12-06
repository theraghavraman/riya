"use client";

import { useEffect, useRef } from "react";
import { usePreferences } from "@/hooks/usePreferences";
import { ONYX_PIECES } from "./OnyxPieces";
import { SLATE_PIECES } from "@/components/board/SlatePieces";

const CHOICES = [
  { piece: "q", label: "Queen" },
  { piece: "n", label: "Knight" },
  { piece: "r", label: "Rook" },
  { piece: "b", label: "Bishop" },
] as const;

interface Props {
  color: "w" | "b";
  spatial?: boolean;
  square: string;
  orientation: "white" | "black";
  onPick: (piece: string) => void;
  onCancel: () => void;
}

/** Overlay that drops down (or up) from the promotion square, like a real piece tray. */
export function PromotionPicker({ color, square, orientation, onPick, onCancel, spatial }: Props) {
  const pieces=usePreferences().pieces==="onyx"?ONYX_PIECES:SLATE_PIECES;
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => first.current?.focus(), []);

  const fileIndex = "abcdefgh".indexOf(square[0]);
  const column = orientation === "white" ? fileIndex : 7 - fileIndex;
  const fromTop = (orientation === "white") === (square[1] === "8");

  return (
    <div className="absolute inset-0 z-20 rounded-[6px] bg-black/45" onClick={onCancel} role="presentation">
      <div
        role="dialog"
        aria-label="Choose a piece to promote to"
        className={spatial?"absolute flex w-[70%] left-[15%] top-[35%] rounded-xl overflow-hidden":`absolute flex w-[12.5%] ${fromTop ? "top-0 flex-col" : "bottom-0 flex-col-reverse"}`}
        style={spatial?undefined:{ left: `${column * 12.5}%` }}
        onClick={(e) => e.stopPropagation()}
      >
        {CHOICES.map(({ piece, label }, i) => {
          const render = pieces[`${color}${piece.toUpperCase()}`];
          return (
            <button
              key={piece}
              ref={i === 0 ? first : undefined}
              type="button"
              aria-label={label}
              title={label}
              onClick={() => onPick(piece)}
              className="aspect-square w-full bg-surface p-[6%] shadow-[inset_0_0_0_1px_var(--line)] hover:bg-brass focus-visible:bg-brass"
            >
              {render?.()}
            </button>
          );
        })}
      </div>
    </div>
  );
}
