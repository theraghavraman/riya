// Right-click drawing on any board: arrows (drag) and circles (click), in four colours.
export interface DrawnArrow { from: string; to: string; color: string }
export interface DrawnCircle { square: string; color: string }
export interface Annotations { arrows: DrawnArrow[]; circles: DrawnCircle[] }
export const EMPTY_ANNOTATIONS: Annotations = { arrows: [], circles: [] };

export const DRAW_COLORS = { green: "#3e9a52", red: "#d64545", blue: "#3f7fd6", orange: "#e08a1e" } as const;

/** Shift = red, Ctrl/⌘ = blue, Alt = orange, otherwise green. */
export function drawColor(mods: { shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean }): string {
  if (mods.shiftKey) return DRAW_COLORS.red;
  if (mods.ctrlKey || mods.metaKey) return DRAW_COLORS.blue;
  if (mods.altKey) return DRAW_COLORS.orange;
  return DRAW_COLORS.green;
}

/** Toggles an arrow (from ≠ to) or a circle (from = to). Same mark in a new colour recolours it. */
export function toggleAnnotation(a: Annotations, from: string, to: string, color: string): Annotations {
  if (from === to) {
    const existing = a.circles.find(c => c.square === from);
    const rest = a.circles.filter(c => c.square !== from);
    return { ...a, circles: existing && existing.color === color ? rest : [...rest, { square: from, color }] };
  }
  const existing = a.arrows.find(x => x.from === from && x.to === to);
  const rest = a.arrows.filter(x => !(x.from === from && x.to === to));
  return { ...a, arrows: existing && existing.color === color ? rest : [...rest, { from, to, color }] };
}
