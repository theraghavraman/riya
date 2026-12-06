"use client";

import type { BotGameController } from "@/game/BotGameController";
import type { Side } from "@/game/rules";
import { useClock } from "@/hooks/useBotGame";
import { formatClock } from "@/lib/timeControls";

/** The running clock is lit in brass, like the pressed side of a mechanical chess clock. */
export function Clock({ controller, side, label }: { controller: BotGameController; side: Side; label: string }) {
  const snap = useClock(controller);
  if (!snap) return null;
  const ms = snap[side];
  const running = snap.running === side;
  const low = ms < 20_000;
  const tone = running
    ? low
      ? "bg-danger text-white"
      : "bg-brass text-on-brass"
    : low
      ? "bg-surface-2 text-danger"
      : "bg-surface-2 text-muted";
  return (
    <div
      role="timer"
      aria-label={`${label} clock`}
      className={`type-clock min-w-[5.5rem] rounded-md px-3 py-1 text-right text-[1.65rem] leading-tight shadow-[inset_0_-2px_0_rgba(0,0,0,0.16)] ${tone}`}
    >
      {formatClock(ms)}
    </div>
  );
}
