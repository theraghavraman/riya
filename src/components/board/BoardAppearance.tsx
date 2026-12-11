"use client";
import { useSyncExternalStore } from "react";
import { BOARD_THEMES, DEFAULT_BOARD_THEME, getBoardTheme, textureCss, type BoardTheme } from "@/lib/boardThemes";
import { usePreferences } from "@/hooks/usePreferences";
import { setPreferences } from "@/lib/preferences";
import { storageKey } from "@/lib/sitePaths";

const key = storageKey("board-theme");
let memory = DEFAULT_BOARD_THEME.id;
const listeners = new Set<() => void>();
function subscribe(fn: () => void) { listeners.add(fn); window.addEventListener("storage", fn); return () => { listeners.delete(fn); window.removeEventListener("storage", fn); }; }
function snapshot() { try { return localStorage.getItem(key) ?? memory; } catch { return memory; } }

export function useBoardTheme(): BoardTheme {
  const id = useSyncExternalStore(subscribe, snapshot, () => DEFAULT_BOARD_THEME.id);
  return getBoardTheme(id);
}
export function setBoardTheme(id: string) {
  memory = id;
  try { localStorage.setItem(key, id); } catch { /* storage unavailable */ }
  listeners.forEach(f => f());
}

/** A two-tone tile preview of a board finish, texture included. */
export function ThemeSwatch({ theme, size = "md" }: { theme: BoardTheme; size?: "md" | "lg" }) {
  const cell = (dark: boolean) => ({ backgroundColor: dark ? theme.dark : theme.light, backgroundImage: textureCss(theme.texture, dark) });
  return (
    <span aria-hidden="true" className={`grid shrink-0 grid-cols-2 overflow-hidden rounded-md ${size === "lg" ? "size-12" : "size-full"}`}>
      <span style={cell(false)} /><span style={cell(true)} /><span style={cell(true)} /><span style={cell(false)} />
    </span>
  );
}

export function BoardAppearance() {
  const theme = useBoardTheme();
  const prefs = usePreferences();
  return <>
    <div className="riya-board-appearance" aria-label="Board appearance">
      <span>Board finish</span>
      <div className="riya-swatch-strip" role="group" aria-label="Board finish">
        {BOARD_THEMES.map(t => (
          <button type="button" key={t.id} aria-label={t.name} aria-pressed={t.id === theme.id} title={t.name} className="riya-swatch !p-0" onClick={() => setBoardTheme(t.id)}>
            <ThemeSwatch theme={t} />
          </button>
        ))}
      </div>
    </div>
    <div className="riya-board-appearance flex-wrap" aria-label="Board dimension">
      <span>Board view</span>
      <div className="flex flex-wrap gap-1">
        <button type="button" className="riya-view" aria-pressed={prefs.boardView === "2d"} onClick={() => setPreferences({ boardView: "2d" })}>2D</button>
        <button type="button" className="riya-view" aria-pressed={prefs.boardView === "3d"} onClick={() => setPreferences({ boardView: "3d" })}>3D</button>
        {prefs.boardView === "3d" && <>
          <button type="button" className="riya-view" aria-pressed={prefs.boardTilt === "low"} onClick={() => setPreferences({ boardTilt: "low" })}>Table</button>
          <button type="button" className="riya-view" aria-pressed={prefs.boardTilt === "high"} onClick={() => setPreferences({ boardTilt: "high" })}>Overhead</button>
        </>}
      </div>
    </div>
  </>;
}
