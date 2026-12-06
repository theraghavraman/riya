"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import type { StockfishClient } from "@/engine/StockfishClient";
import { BotGameController, type BotGameConfig } from "@/game/BotGameController";

/** One controller per game; remount the component (new `key`) to start a new game. */
export function useBotGame(engine: StockfishClient, config: BotGameConfig) {
  const [controller] = useState(() => new BotGameController(engine, config));

  useEffect(() => {
    controller.attach();
    return () => controller.detach();
  }, [controller]);

  const state = useSyncExternalStore(controller.subscribe, controller.getState, controller.getState);
  return { controller, state };
}

/** Clock values update ten times a second, so only clock components subscribe to them. */
export function useClock(controller: BotGameController) {
  return useSyncExternalStore(controller.subscribeClock, controller.getClock, controller.getClock);
}
