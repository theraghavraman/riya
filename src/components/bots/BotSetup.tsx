"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePieceSet } from "@/components/board/pieceSets";
import { BOTS, getBot, type Bot } from "@/lib/bots";
import { storageKey } from "@/lib/sitePaths";
import { BOT_TIME_CONTROLS } from "@/lib/timeControls";
import { BotAvatar } from "./BotAvatar";
import { computeBotRating, loadAssisted, suggestedBot, type BotRating } from "@/lib/botRating";
import { loadLocalGames } from "@/lib/localGames";

export type ColorChoice = "w" | "random" | "b";

export interface SetupChoice {
  bot: Bot;
  color: ColorChoice;
  timeControlId: string;
}

const PREFS_KEY = storageKey("bot-setup");

interface Props {
  initialBotId?: string;
  onStart: (choice: SetupChoice) => void;
}

export function BotSetup({ initialBotId, onStart }: Props) {
  const SLATE_PIECES = usePieceSet();
  const [botId, setBotId] = useState(getBot(initialBotId)?.id ?? "fennick");
  const [color, setColor] = useState<ColorChoice>("random");
  const [tcId, setTcId] = useState("none");
  const [rating, setRating] = useState<BotRating | null>(null);
  useEffect(() => { try { setRating(computeBotRating(loadLocalGames(), loadAssisted())); } catch { /* no rating shown */ } }, []);
  const suggested = rating && rating.games ? suggestedBot(rating.rating, BOTS) : null;

  // Restore the last settings (the bot from the URL, if any, wins).
  useEffect(() => {
    const fromUrl = getBot(initialBotId);
    if (fromUrl) setBotId(fromUrl.id);
    try {
      const saved = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "null") as Partial<{ botId: string; color: ColorChoice; tcId: string }> | null;
      if (!saved) return;
      if (!fromUrl && getBot(saved.botId)) setBotId(saved.botId!);
      if (saved.color && ["w", "b", "random"].includes(saved.color)) setColor(saved.color);
      if (saved.tcId && BOT_TIME_CONTROLS.some((t) => t.id === saved.tcId)) setTcId(saved.tcId);
    } catch {
      // Ignore unreadable preferences.
    }
  }, [initialBotId]);

  const bot = getBot(botId) ?? BOTS[0];

  function start() {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify({ botId, color, tcId }));
    } catch {
      // Preferences are a convenience only.
    }
    onStart({ bot, color, timeControlId: tcId });
  }

  return (
    <div className="pt-6 lg:pt-10">
      <h1 className="type-display text-[clamp(2rem,4.5vw,3rem)]">Choose your opponent</h1>
      <p className="mt-2 max-w-prose text-muted">Ten bots, from someone who just learned the moves to the engine at full strength. Or <Link href="/play/online/" prefetch={false} className="font-semibold text-brass underline underline-offset-2">play a friend online</Link>.</p>

      <p className="mt-3 min-h-6 text-sm" data-testid="bot-rating-line">
        {rating && rating.games > 0 ? (
          <>Your bot rating: <strong className="tabular-nums">{rating.rating}{rating.provisional ? "?" : ""}</strong> <span className="text-muted">from {rating.games} unassisted game{rating.games === 1 ? "" : "s"}.</span>
            {suggested && suggested !== bot.id && <> <button type="button" className="font-semibold text-brass underline underline-offset-2" onClick={() => setBotId(suggested)}>Pick a fair match: {getBot(suggested)?.name}</button></>}</>
        ) : rating ? <span className="text-muted">Win, lose or draw against any bot without help to get a bot rating.</span> : null}
      </p>

      <div className="mt-5 grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div role="radiogroup" aria-label="Bot" className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
          {BOTS.map((b) => {
            const selected = b.id === bot.id;
            return (
              <button
                key={b.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => setBotId(b.id)}
                onDoubleClick={start}
                className={`flex w-full items-center gap-4 border-l-4 px-4 py-3 text-left ${
                  selected ? "border-l-brass bg-surface-2" : "border-l-transparent hover:bg-surface-2/60"
                }`}
              >
                <span className="w-5 text-right text-sm tabular-nums text-muted">{b.level}</span>
                <BotAvatar bot={b} />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{b.name}{b.id === suggested && <span className="ml-2 rounded bg-brass/15 px-1.5 py-0.5 text-[11px] font-semibold text-brass">Fair match</span>}</span>
                  <span className="block truncate text-sm text-muted">{b.tagline}</span>
                </span>
                <span className="type-clock text-lg text-muted">~{b.rating}</span>
              </button>
            );
          })}
        </div>

        <div className="lg:sticky lg:top-6 lg:self-start">
          <div className="flex items-center gap-4">
            <BotAvatar bot={bot} size="lg" />
            <div>
              <h2 className="type-wide text-2xl">{bot.name}</h2>
              <p className="text-muted">
                Level {bot.level}, rated about {bot.rating}
              </p>
            </div>
          </div>
          <p className="mt-4 text-[0.95rem] leading-relaxed">{bot.bio}</p>

          <fieldset className="mt-6">
            <legend className="mb-2 font-semibold">Play as</legend>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: "w", label: "White" },
                  { id: "random", label: "Random" },
                  { id: "b", label: "Black" },
                ] as const
              ).map((c) => (
                <label
                  key={c.id}
                  className={`flex cursor-pointer flex-col items-center gap-1 rounded-lg border px-2 py-2 text-sm font-medium has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brass ${
                    color === c.id ? "border-brass bg-brass/15" : "border-line hover:bg-surface-2"
                  }`}
                >
                  <input type="radio" name="color" value={c.id} checked={color === c.id} onChange={() => setColor(c.id)} className="sr-only" />
                  <span className="relative size-9" aria-hidden>
                    {c.id === "random" ? (
                      <>
                        <span className="absolute inset-0 [clip-path:inset(0_50%_0_0)]">{SLATE_PIECES.wK()}</span>
                        <span className="absolute inset-0 [clip-path:inset(0_0_0_50%)]">{SLATE_PIECES.bK()}</span>
                      </>
                    ) : (
                      SLATE_PIECES[`${c.id}K`]()
                    )}
                  </span>
                  {c.label}
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="mt-5">
            <legend className="mb-2 font-semibold">Clock</legend>
            <div className="flex flex-wrap gap-2">
              {BOT_TIME_CONTROLS.map((t) => (
                <label
                  key={t.id}
                  className={`cursor-pointer rounded-full border px-3.5 py-1.5 text-sm font-medium has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brass ${
                    tcId === t.id ? "border-brass bg-brass/15" : "border-line hover:bg-surface-2"
                  }`}
                >
                  <input type="radio" name="clock" value={t.id} checked={tcId === t.id} onChange={() => setTcId(t.id)} className="sr-only" />
                  {t.label}
                </label>
              ))}
            </div>
          </fieldset>

          <button
            type="button"
            onClick={start}
            className="type-wide mt-6 hidden min-h-12 w-full rounded-lg bg-brass px-4 text-lg text-on-brass shadow-[inset_0_-3px_0_rgba(0,0,0,0.18)] hover:bg-brass-hover lg:block"
          >
            Play {bot.name}
          </button>
        </div>
      </div>

      {/* On phones the bot list is long, so the start button stays pinned to the bottom. */}
      <div className="sticky bottom-0 -mx-4 mt-6 border-t border-line bg-bg/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur lg:hidden">
        <button
          type="button"
          onClick={start}
          className="type-wide min-h-12 w-full rounded-lg bg-brass px-4 text-lg text-on-brass shadow-[inset_0_-3px_0_rgba(0,0,0,0.18)] hover:bg-brass-hover"
        >
          Play {bot.name}
        </button>
      </div>
    </div>
  );
}
