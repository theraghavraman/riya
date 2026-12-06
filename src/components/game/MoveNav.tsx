"use client";

import type { ComponentType, SVGProps } from "react";
import { FirstIcon, LastIcon, NextIcon, PrevIcon } from "./icons";

interface Props {
  /** Move texts in playing order (SAN or the variant's own notation). */
  sans: string[];
  /** Ply currently shown on the board (0 = starting position). */
  shownPly: number;
  onSelect: (ply: number) => void;
  /** Extra classes, e.g. to show the bar only on small screens. */
  className?: string;
  /** Draw the bar as a free-standing row (under the board) rather than inside the move list card. */
  standalone?: boolean;
}

/** "12. Nf3" for White's move, "12… Nc6" for Black's. */
export function moveLabel(sans: string[], ply: number): string {
  if (ply <= 0) return "Start";
  const number = Math.ceil(ply / 2);
  return `${number}${ply % 2 ? "." : "…"} ${sans[ply - 1] ?? ""}`.trim();
}

/** First / previous / next / latest buttons for stepping through a game's earlier positions. */
export function MoveNav({ sans, shownPly, onSelect, className = "", standalone = false }: Props) {
  const live = sans.length;
  const reviewing = shownPly < live;

  const button = (label: string, Icon: ComponentType<SVGProps<SVGSVGElement>>, ply: number, disabled: boolean) => (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={() => onSelect(ply)}
      className={`grid min-h-11 min-w-11 flex-1 place-items-center rounded-md text-ink hover:bg-line disabled:opacity-35 disabled:hover:bg-transparent ${
        standalone ? "bg-surface-2 disabled:hover:bg-surface-2" : ""
      }`}
    >
      <Icon className="size-5" />
    </button>
  );

  return (
    <nav
      aria-label="Move history"
      className={`flex items-center gap-1 ${standalone ? "" : "border-t border-line p-1"} ${className}`}
    >
      {button("First move", FirstIcon, 0, shownPly === 0)}
      {button("Previous move", PrevIcon, Math.max(0, shownPly - 1), shownPly === 0)}
      <span
        className={`min-w-0 flex-[1.4] truncate px-1 text-center text-sm tabular-nums ${reviewing ? "font-semibold text-brass" : "text-muted"}`}
      >
        <span className="sr-only">{reviewing ? "Showing " : "Latest: "}</span>
        {moveLabel(sans, shownPly)}
      </span>
      {button("Next move", NextIcon, Math.min(live, shownPly + 1), shownPly >= live)}
      {button("Latest move", LastIcon, live, shownPly >= live)}
    </nav>
  );
}
