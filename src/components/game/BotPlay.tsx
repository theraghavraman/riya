"use client";

import { useEffect, useState } from "react";
import { BotSetup, type SetupChoice } from "@/components/bots/BotSetup";
import { useStockfish } from "@/engine/useStockfish";
import type { BotGameConfig } from "@/game/BotGameController";
import { isMuted, preloadSounds } from "@/lib/sounds";
import { BOT_TIME_CONTROLS } from "@/lib/timeControls";
import { BotGame } from "./BotGame";

function toConfig(choice: SetupChoice): BotGameConfig {
  const playerColor = choice.color === "random" ? (Math.random() < 0.5 ? "w" : "b") : choice.color;
  const tc = BOT_TIME_CONTROLS.find((t) => t.id === choice.timeControlId)?.tc ?? null;
  return { bot: choice.bot, playerColor, timeControl: tc };
}

export function BotPlay() {
  const [initialBotId, setInitialBotId] = useState<string>();
  useEffect(() => {
    const sync = () => setInitialBotId(new URLSearchParams(window.location.search).get("bot") ?? undefined);
    sync();
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);
  // One engine worker for the whole page; it starts loading while the player chooses.
  // Bot games use the single-threaded engine: the bots play limited-strength moves that
  // don't need more threads, and the multi-threaded build can stall in some browsers.
  const engine = useStockfish({ singleThreaded: true });
  const [game, setGame] = useState<{ key: number; choice: SetupChoice; config: BotGameConfig } | null>(null);

  useEffect(() => {
    if (!isMuted()) void preloadSounds();
  }, []);

  function start(choice: SetupChoice) {
    setGame((g) => ({ key: (g?.key ?? 0) + 1, choice, config: toConfig(choice) }));
    window.scrollTo({ top: 0 });
  }

  if (!game) return <BotSetup initialBotId={initialBotId} onStart={start} />;

  return (
    <BotGame
      key={game.key}
      engine={engine}
      config={game.config}
      onPlayAgain={() => start(game.choice)}
      onChangeBot={() => setGame(null)}
    />
  );
}
