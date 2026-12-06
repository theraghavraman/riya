"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { PuzzleController, type PuzzleCallbacks, type PuzzlePlayMode } from "@/game/PuzzleController";
import type { PuzzleData } from "@/game/puzzle";

/** One controller per puzzle; give the component a new `key` for the next puzzle. */
export function usePuzzle(puzzle: PuzzleData, mode: PuzzlePlayMode, callbacks: PuzzleCallbacks) {
  // Keep the latest callbacks without recreating the controller.
  const latest = useRef(callbacks);
  useEffect(() => {
    latest.current = callbacks;
  });
  const [controller] = useState(
    () =>
      new PuzzleController(puzzle, mode, {
        onFirstTry: (solved, moves) => latest.current.onFirstTry?.(solved, moves),
        onDone: (outcome) => latest.current.onDone?.(outcome),
      }),
  );
  useEffect(() => {
    controller.start();
    return () => controller.destroy();
  }, [controller]);
  const state = useSyncExternalStore(controller.subscribe, controller.getState, controller.getState);
  return { controller, state };
}
