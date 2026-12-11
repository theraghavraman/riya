// Interface colour themes. Applied as data-accent on <html> before first paint (see layout.tsx).
import { storageKey } from "./sitePaths";

export const ACCENT_KEY = storageKey("accent");
export const ACCENTS = [
  { id: "orchid", name: "Orchid", swatch: ["#7650a8", "#f5f1f7"] },
  { id: "ocean", name: "Ocean", swatch: ["#2f6fa8", "#eff5f9"] },
  { id: "forest", name: "Forest", swatch: ["#2f7d58", "#f0f6f1"] },
  { id: "ember", name: "Ember", swatch: ["#c25a22", "#faf3ee"] },
  { id: "rose", name: "Rose", swatch: ["#b8456f", "#faf1f4"] },
  { id: "graphite", name: "Graphite", swatch: ["#4a4f5c", "#f3f3f4"] },
] as const;
export type AccentId = (typeof ACCENTS)[number]["id"];

export function getAccent(): AccentId {
  try { const v = localStorage.getItem(ACCENT_KEY); return (ACCENTS.some(a => a.id === v) ? v : "orchid") as AccentId; } catch { return "orchid"; }
}
export function setAccent(id: AccentId) {
  if (id === "orchid") document.documentElement.removeAttribute("data-accent");
  else document.documentElement.setAttribute("data-accent", id);
  try { localStorage.setItem(ACCENT_KEY, id); } catch { /* storage unavailable */ }
  window.dispatchEvent(new Event("riya-accent"));
}
