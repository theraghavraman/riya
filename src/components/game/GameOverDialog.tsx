"use client";

import Link from "next/link";
import { useEffect, useRef, type ReactNode } from "react";
import { BotAvatar } from "@/components/bots/BotAvatar";
import type { SaveState } from "@/game/BotGameController";
import { TERMINATION_TEXT, type GameOutcome, type Side } from "@/game/rules";
import type { Bot } from "@/lib/bots";

interface Props {
  bot: Bot;
  playerColor: Side;
  outcome: GameOutcome;
  botLine: string;
  save: SaveState;
  onRetrySave: () => void;
  onPlayAgain: () => void;
  onChangeBot: () => void;
  onDownload: () => void;
  onAnalyze:()=>void;
  onClose: () => void;
  report?: ReactNode;
}

export function resultHeadline(outcome: GameOutcome, playerColor: Side, botName: string) {
  const how = TERMINATION_TEXT[outcome.termination];
  if (outcome.winner === null) return { title: "Draw", sentence: `Draw ${how}.` };
  if (outcome.winner === playerColor) return { title: "You won", sentence: `You won ${how}.` };
  return { title: `${botName} won`, sentence: `${botName} won ${how}.` };
}

export function GameOverDialog({ bot, playerColor, outcome, botLine, save, onRetrySave, onPlayAgain, onChangeBot, onDownload, onAnalyze, onClose, report }: Props) {
  const primary = useRef<HTMLButtonElement>(null);
  const { title, sentence } = resultHeadline(outcome, playerColor, bot.name);

  // The latest onClose, so the Escape listener needn't be re-added (and focus moved) on every render.
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; }, [onClose]);

  // Focus "Play again" once, when the dialog opens.
  useEffect(() => {
    primary.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") closeRef.current(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="fixed inset-0 z-50 grid place-items-end bg-black/50 p-3 sm:place-items-center" onClick={onClose} role="presentation">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="game-over-title"
        onClick={(e) => e.stopPropagation()}
        className="bubble-in max-h-[calc(100dvh-1.5rem)] w-full max-w-sm overflow-y-auto rounded-xl bg-surface p-5 shadow-2xl ring-1 ring-line"
      >
        <h2 id="game-over-title" className="type-display text-[2rem]">
          {title}
        </h2>
        <p className="mt-1 text-muted">{sentence}</p>

        <div className="mt-4 flex items-start gap-3">
          <BotAvatar bot={bot} size="sm" />
          <p className="rounded-lg rounded-tl-sm bg-surface-2 px-3 py-1.5 text-sm">{botLine}</p>
        </div>

        <p className="mt-4 text-sm" aria-live="polite">
          {save.state === "saving" && <span className="text-muted">Saving to your games…</span>}
          {save.state === "saved" && (
            <span className="text-ok">
              Saved on this device in{" "}
              <Link href="/games" className="underline underline-offset-2">
                My games
              </Link>
              .
            </span>
          )}
          {save.state === "skipped" && <span className="text-muted">{save.reason}</span>}
          {save.state === "error" && (
            <span className="text-danger">
              Not saved: {save.error}{" "}
              <button type="button" onClick={onRetrySave} className="font-semibold underline underline-offset-2">
                Try again
              </button>
            </span>
          )}
        </p>

        {report}

        <div className="mt-5 grid gap-2">
          <button type="button" className="riya-primary" onClick={onAnalyze}>Game Review</button>
          <button ref={primary} type="button" onClick={onPlayAgain} className="min-h-11 rounded-md bg-brass px-4 font-semibold text-on-brass hover:bg-brass-hover">
            Play {bot.name} again
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={onChangeBot} className="min-h-11 rounded-md bg-surface-2 px-3 text-sm font-medium hover:bg-line">
              Choose another bot
            </button>
            <button type="button" onClick={onDownload} className="min-h-11 rounded-md bg-surface-2 px-3 text-sm font-medium hover:bg-line">
              Download PGN
            </button>
          </div>
          <button type="button" onClick={onClose} className="min-h-10 rounded-md px-3 text-sm font-medium text-muted hover:text-ink">
            Review the moves
          </button>
        </div>
      </div>
    </div>
  );
}
