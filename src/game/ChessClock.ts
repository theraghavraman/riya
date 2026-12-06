import type { TimeControl } from "@/lib/timeControls";
import type { Side } from "./rules";

/**
 * Client-side clock for games against bots. (Online games in Phase 3 use
 * server-authoritative clocks.) Time is measured with performance.now().
 */
export interface ClockReading { w: number; b: number; running: Side | null }

export class ChessClock {
  private remaining: Record<Side, number>;
  private running: Side | null = null;
  private since = 0;
  readonly incrementMs: number;

  constructor(tc: TimeControl) {
    const base = tc.initialSec * 1000;
    this.remaining = { w: base, b: base };
    this.incrementMs = tc.incrementSec * 1000;
  }

  get active(): Side | null {
    return this.running;
  }

  read(side: Side, now = performance.now()): number {
    return this.remaining[side] - (this.running === side ? now - this.since : 0);
  }

  snapshot() {
    const now = performance.now();
    return { w: Math.max(0, this.read("w", now)), b: Math.max(0, this.read("b", now)), running: this.running };
  }

  /** `side` has just moved: charge its thinking time, add increment, start the opponent. */
  press(side: Side) {
    const now = performance.now();
    if (this.running === side) {
      this.remaining[side] = this.remaining[side] - (now - this.since) + this.incrementMs;
    }
    this.running = side === "w" ? "b" : "w";
    this.since = now;
  }

  pause() {
    if (this.running) {
      const now = performance.now();
      this.remaining[this.running] -= now - this.since;
      this.running = null;
    }
  }

  /** Start (or switch) the running side without charging anyone, e.g. after a takeback. */
  resume(side: Side | null) {
    this.pause();
    this.running = side;
    this.since = performance.now();
  }

  /** Restore a saved pre-move clock, removing increments from undone moves. */
  restore(reading: ClockReading) {
    this.remaining = { w: Math.max(0, reading.w), b: Math.max(0, reading.b) };
    this.running = reading.running;
    this.since = performance.now();
  }

  /** The side whose flag has fallen, if any. */
  flagged(): Side | null {
    return this.running && this.read(this.running) <= 0 ? this.running : null;
  }
}
