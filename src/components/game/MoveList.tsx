"use client";

import { useEffect, useRef } from "react";
import { FirstIcon, LastIcon, NextIcon, PrevIcon } from "./icons";

interface Props {
  sans: string[];
  /** Ply currently shown on the board (0 = start position). */
  shownPly: number;
  onSelect: (ply: number) => void;
}

export function MoveList({ sans, shownPly, onSelect }: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const live = sans.length;

  // Keep the highlighted move visible without scrolling the page itself.
  useEffect(() => {
    const box = scroller.current;
    const el = box?.querySelector<HTMLElement>(`[data-ply="${shownPly}"]`);
    if (!box) return;
    if (!el) {
      if (shownPly >= live) box.scrollTop = box.scrollHeight;
      return;
    }
    const top = el.offsetTop - box.offsetTop;
    if (top < box.scrollTop) box.scrollTop = top;
    else if (top + el.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = top + el.offsetHeight - box.clientHeight;
  }, [shownPly, live]);

  const rows = [];
  for (let i = 0; i < sans.length; i += 2) {
    rows.push(
      <li key={i} className="grid grid-cols-[2.5rem_1fr_1fr] items-center text-[0.95rem]">
        <span className="pl-3 text-sm tabular-nums text-muted">{i / 2 + 1}.</span>
        <MoveButton san={sans[i]} ply={i + 1} active={shownPly === i + 1} onSelect={onSelect} />
        {sans[i + 1] ? <MoveButton san={sans[i + 1]} ply={i + 2} active={shownPly === i + 2} onSelect={onSelect} /> : <span />}
      </li>,
    );
  }

  const nav = (label: string, Icon: typeof FirstIcon, ply: number, disabled: boolean) => (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={() => onSelect(ply)}
      className="grid h-9 flex-1 place-items-center rounded-md text-ink hover:bg-surface-2 disabled:opacity-35 disabled:hover:bg-transparent"
    >
      <Icon className="size-5" />
    </button>
  );

  return (
    <div className="flex min-h-0 flex-col rounded-lg border border-line bg-surface">
      <div ref={scroller} className="max-h-40 min-h-24 overflow-y-auto py-1 lg:max-h-none lg:min-h-0 lg:flex-1">
        {rows.length ? (
          <ol aria-label="Moves">{rows}</ol>
        ) : (
          <p className="px-3 py-2 text-sm text-muted">Moves will appear here.</p>
        )}
      </div>
      <div className="flex gap-1 border-t border-line p-1">
        {nav("First move", FirstIcon, 0, shownPly === 0)}
        {nav("Previous move", PrevIcon, Math.max(0, shownPly - 1), shownPly === 0)}
        {nav("Next move", NextIcon, Math.min(live, shownPly + 1), shownPly >= live)}
        {nav("Latest move", LastIcon, live, shownPly >= live)}
      </div>
    </div>
  );
}

function MoveButton({ san, ply, active, onSelect }: { san: string; ply: number; active: boolean; onSelect: (ply: number) => void }) {
  return (
    <button
      type="button"
      data-ply={ply}
      aria-current={active ? "step" : undefined}
      onClick={() => onSelect(ply)}
      className={`mx-0.5 rounded px-2 py-0.5 text-left font-medium ${active ? "bg-brass/30 text-ink" : "text-ink/90 hover:bg-surface-2"}`}
    >
      {san}
    </button>
  );
}
