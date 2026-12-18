"use client";

import { useEffect, useState } from "react";
import { StockfishClient, chooseEngineFlavor, workerTransport } from "./StockfishClient";

/**
 * Creates the engine worker when the page mounts and shuts it down when it unmounts.
 * With `singleThreaded`, the single-threaded build is always used: steadier in every
 * browser, and strong enough for anything but deep analysis.
 */
export function useStockfish(options: { singleThreaded?: boolean } = {}): StockfishClient {
  const single = options.singleThreaded === true;
  const [engine] = useState(() => new StockfishClient(() => workerTransport(chooseEngineFlavor({ singleThreaded: single }))));
  useEffect(() => {
    // Start loading early (e.g. while the player is choosing a bot).
    engine.init().catch(() => {
      // Errors surface in the game screen, which retries init().
    });
    return () => engine.terminate();
  }, [engine]);
  return engine;
}
