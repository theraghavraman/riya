"use client";
import { usePreferences } from "@/hooks/usePreferences";
import { ONYX_PIECES } from "@/components/board/OnyxPieces";
import type { ReactNode } from "react";
import { SLATE_PIECES } from "@/components/board/SlatePieces";
import type { Side } from "@/game/rules";

interface Props {
  name: string;
  detail?: string;
  avatar: ReactNode;
  /** Piece letters this player has captured (they belong to the other colour). */
  captured: string[];
  capturedColor: Side;
  advantage: number;
  clock?: ReactNode;
  thinking?: boolean;
  active?: boolean;
}

export function PlayerBar({ name, detail, avatar, captured, capturedColor, advantage, clock, thinking, active }: Props) {
  const pieces=usePreferences().pieces==="onyx"?ONYX_PIECES:SLATE_PIECES;
  return (
    <div className="flex items-center gap-3 py-2">
      {avatar}
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className={`truncate font-semibold ${active ? "text-ink" : "text-ink/85"}`}>{name}</span>
          {detail && <span className="shrink-0 text-sm text-muted">{detail}</span>}
          {thinking && (
            <span className="flex gap-0.5 text-brass" aria-label="Thinking">
              <span className="thinking-dot">●</span>
              <span className="thinking-dot">●</span>
              <span className="thinking-dot">●</span>
            </span>
          )}
        </div>
        <div className="flex h-5 items-center">
          {captured.map((p, i) => {
            const render = pieces[`${capturedColor}${p.toUpperCase()}`];
            return (
              <span key={i} className={`size-[18px] ${i > 0 && captured[i - 1] === p ? "-ml-2.5" : ""}`}>
                {render?.()}
              </span>
            );
          })}
          {advantage > 0 && <span className="ml-1 text-xs font-semibold text-muted">+{advantage}</span>}
        </div>
      </div>
      {clock}
    </div>
  );
}
