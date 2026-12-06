"use client";

import { useEffect, useState } from "react";
import { StockfishClient } from "./StockfishClient";

/** Creates the engine worker when the page mounts and shuts it down when it unmounts. */
export function useStockfish(): StockfishClient {
  const [engine] = useState(() => new StockfishClient());
  useEffect(() => {
    // Start loading early (e.g. while the player is choosing a bot).
    engine.init().catch(() => {
      // Errors surface in the game screen, which retries init().
    });
    return () => engine.terminate();
  }, [engine]);
  return engine;
}
