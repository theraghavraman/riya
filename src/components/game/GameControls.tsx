"use client";

import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { usePreferences } from "@/hooks/usePreferences";
import { isMuted, onMuteChange, setMuted } from "@/lib/sounds";
import { DownloadIcon, FlagIcon, FlipIcon, HalfIcon, SoundOffIcon, SoundOnIcon, UndoIcon } from "./icons";

interface Props {
  playing: boolean;
  canTakeback: boolean;
  canOfferDraw: boolean;
  /** Too early for a result: the resign button aborts the game instead (not saved or rated). */
  abortable?: boolean;
  onTakeback: () => void;
  onOfferDraw: () => void;
  onResign: () => void;
  onFlip: () => void;
  onDownload: () => void;
}

function ToolButton({ label, onClick, disabled, children, tone = "default" }: { label: string; onClick: () => void; disabled?: boolean; children: ReactNode; tone?: "default" | "danger" }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      className={`flex min-h-11 flex-1 items-center justify-center gap-2 rounded-md px-3 text-sm font-medium disabled:opacity-40 ${
        tone === "danger" ? "bg-danger text-white hover:opacity-90" : "bg-surface-2 text-ink hover:bg-line disabled:hover:bg-surface-2"
      }`}
    >
      {children}
    </button>
  );
}

function useMuted() {
  return useSyncExternalStore(
    (cb) => onMuteChange(cb),
    isMuted,
    () => false,
  );
}

export function GameControls({ playing, canTakeback, canOfferDraw, abortable = false, onTakeback, onOfferDraw, onResign, onFlip, onDownload }: Props) {
  const [confirmResign, setConfirmResign] = useState(false);
  const muted = useMuted();
  const prefs=usePreferences();

  // The confirmation quietly expires so a stray tap later can't resign.
  useEffect(() => {
    if (!confirmResign) return;
    const t = setTimeout(() => setConfirmResign(false), 4000);
    return () => clearTimeout(t);
  }, [confirmResign]);

  return (
    <div className="flex flex-col gap-2">
      {playing && (
        <div className="flex gap-2">
          {confirmResign ? (
            <>
              <ToolButton label={abortable ? "Confirm abort" : "Confirm resignation"} tone="danger" onClick={() => { setConfirmResign(false); onResign(); }}>
                <FlagIcon className="size-5" /> {abortable ? "Abort game" : "Resign game"}
              </ToolButton>
              <ToolButton label="Keep playing" onClick={() => setConfirmResign(false)}>
                Keep playing
              </ToolButton>
            </>
          ) : (
            <>
              <ToolButton label="Take back your last move" onClick={onTakeback} disabled={!canTakeback}>
                <UndoIcon className="size-5" /> Takeback
              </ToolButton>
              <ToolButton label="Offer a draw" onClick={onOfferDraw} disabled={!canOfferDraw}>
                <HalfIcon className="size-5" /> Draw
              </ToolButton>
              <ToolButton label={abortable ? "Abort the game (not saved or rated)" : "Resign"} onClick={() => prefs.confirmResign?setConfirmResign(true):onResign()}>
                <FlagIcon className="size-5" /> {abortable ? "Abort" : "Resign"}
              </ToolButton>
            </>
          )}
        </div>
      )}
      <div className="flex gap-2">
        <ToolButton label="Flip board (F)" onClick={onFlip}>
          <FlipIcon className="size-5" /> Flip
        </ToolButton>
        <ToolButton label="Download PGN" onClick={onDownload}>
          <DownloadIcon className="size-5" /> PGN
        </ToolButton>
        <ToolButton label={muted ? "Turn sound on" : "Turn sound off"} onClick={() => setMuted(!muted)}>
          {muted ? <SoundOffIcon className="size-5" /> : <SoundOnIcon className="size-5" />}
          {muted ? "Muted" : "Sound"}
        </ToolButton>
      </div>
    </div>
  );
}
