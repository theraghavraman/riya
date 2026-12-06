export interface TimeControl {
  initialSec: number;
  incrementSec: number;
}

export interface TimeControlOption {
  id: string;
  label: string;
  tc: TimeControl | null;
}

/** Clocks offered for games against bots. */
export const BOT_TIME_CONTROLS: TimeControlOption[] = [
  { id: "none", label: "No clock", tc: null },
  { id: "3+2", label: "3 + 2", tc: { initialSec: 180, incrementSec: 2 } },
  { id: "5+0", label: "5 + 0", tc: { initialSec: 300, incrementSec: 0 } },
  { id: "10+0", label: "10 + 0", tc: { initialSec: 600, incrementSec: 0 } },
  { id: "15+10", label: "15 + 10", tc: { initialSec: 900, incrementSec: 10 } },
  { id: "30+0", label: "30 + 0", tc: { initialSec: 1800, incrementSec: 0 } },
];

export type SpeedCategory = "bullet" | "blitz" | "rapid" | "classical";

/** Estimated game duration = initial + 40 × increment. */
export function speedOf(tc: TimeControl): SpeedCategory {
  const estimate = tc.initialSec + 40 * tc.incrementSec;
  if (estimate < 180) return "bullet";
  if (estimate < 480) return "blitz";
  if (estimate < 1500) return "rapid";
  return "classical";
}

/** PGN TimeControl tag, e.g. "300+2", or "-" for no clock. */
export function toPgnTimeControl(tc: TimeControl | null): string {
  return tc ? `${tc.initialSec}+${tc.incrementSec}` : "-";
}

export function formatClock(ms: number): string {
  const clamped = Math.max(0, ms);
  if (clamped < 10_000) {
    const tenths = Math.floor(clamped / 100);
    return `0:0${Math.floor(tenths / 10)}.${tenths % 10}`;
  }
  const totalSec = Math.ceil(clamped / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const ss = s.toString().padStart(2, "0");
  return h > 0 ? `${h}:${m.toString().padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}
