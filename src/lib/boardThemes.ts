// Board finishes: square colours, highlight colours and an optional tile texture.
// Textures are drawn with CSS gradients in 2D and SVG patterns in 3D; no image files.
export type TileTexture = "none" | "wood" | "marble" | "stone" | "linen" | "felt";

export interface BoardTheme {
  id: string;
  name: string;
  light: string;
  dark: string;
  lastMove: string;
  selected: string;
  hint: string;
  texture?: TileTexture;
  group?: "Riya" | "Natural" | "Bold" | "Calm";
}

const t = (id: string, name: string, light: string, dark: string, group: BoardTheme["group"], texture: TileTexture = "none", warm = true): BoardTheme => ({
  id, name, light, dark, group, texture,
  lastMove: warm ? "rgba(255,206,110,.55)" : "rgba(150,220,255,.5)",
  selected: warm ? "rgba(255,206,110,.84)" : "rgba(150,220,255,.82)",
  hint: "rgba(30,24,50,.5)",
});

export const BOARD_THEMES: BoardTheme[] = [
  {id:"dusk",name:"Orchid dusk",light:"#f3e5d7",dark:"#9a86b3",lastMove:"rgba(255,204,120,.53)",selected:"rgba(255,204,120,.82)",hint:"rgba(40,30,64,.55)",group:"Riya",texture:"none"},
  {id:"tide",name:"Silver tide",light:"#e7ebee",dark:"#78939f",lastMove:"rgba(255,208,130,.55)",selected:"rgba(255,208,130,.82)",hint:"rgba(16,42,52,.55)",group:"Riya",texture:"none"},
  {id:"canyon",name:"Rose canyon",light:"#f6e6d3",dark:"#b77e83",lastMove:"rgba(255,217,135,.55)",selected:"rgba(255,217,135,.84)",hint:"rgba(77,35,48,.55)",group:"Riya",texture:"none"},
  t("walnut", "Walnut", "#efd3a8", "#a5683a", "Natural", "wood"),
  t("maple", "Maple", "#f6e4c4", "#c99a5f", "Natural", "wood"),
  t("marble", "Carrara marble", "#eeece6", "#8e9097", "Natural", "marble", false),
  t("emerald", "Emerald marble", "#e2eee5", "#3f8a6a", "Natural", "marble"),
  t("sandstone", "Sandstone", "#efe1c6", "#bf9967", "Natural", "stone"),
  t("slate", "Slate", "#c9ced6", "#5f6b7a", "Natural", "stone", false),
  t("meadow", "Meadow", "#ecebd3", "#6f9a59", "Calm"),
  t("glacier", "Glacier", "#e8eef9", "#7d93c6", "Calm", "none", false),
  t("lavender", "Lavender", "#f1ebfa", "#a88fd1", "Calm"),
  t("sakura", "Sakura", "#fbe9ee", "#d98aa3", "Calm"),
  t("linen", "Linen", "#f3ede3", "#b5a48c", "Calm", "linen"),
  t("ocean", "Deep ocean", "#d6e6f0", "#3f6f96", "Bold", "none", false),
  t("coral", "Coral", "#fde8d7", "#e0805f", "Bold"),
  t("midnight", "Midnight", "#a9b1c7", "#3a4361", "Bold", "none", false),
  t("tournament", "Tournament felt", "#e9e4cf", "#4f7d5c", "Bold", "felt"),
  t("graphite", "Graphite", "#d9d9d9", "#6b6b70", "Bold", "linen", false),
];
export const DEFAULT_BOARD_THEME = BOARD_THEMES[0];
export const getBoardTheme = (id: string | null | undefined) => BOARD_THEMES.find(b => b.id === id) ?? DEFAULT_BOARD_THEME;

/** CSS background layers that add the tile texture over a square of the given colour. */
export function textureCss(texture: TileTexture | undefined, dark: boolean): string | undefined {
  const a = dark ? 0.16 : 0.11;
  switch (texture) {
    case "wood": return `repeating-linear-gradient(${dark ? 93 : 87}deg, rgba(90,50,20,${a}) 0 2px, transparent 2px 7px, rgba(255,240,210,${a * 0.8}) 7px 8px, transparent 8px 13px), linear-gradient(180deg, rgba(255,255,255,${a * 0.6}), rgba(0,0,0,${a * 0.5}))`;
    case "marble": return `radial-gradient(ellipse at 20% 30%, rgba(255,255,255,${a * 2}) 0 18%, transparent 40%), linear-gradient(${dark ? 125 : 55}deg, transparent 42%, rgba(60,60,70,${a * 1.1}) 45%, transparent 48%, transparent 70%, rgba(60,60,70,${a * 0.7}) 72%, transparent 75%)`;
    case "stone": return `radial-gradient(circle at 25% 35%, rgba(0,0,0,${a * 0.7}) 0 1.5px, transparent 2px), radial-gradient(circle at 70% 60%, rgba(255,255,255,${a * 1.2}) 0 1.5px, transparent 2px), radial-gradient(circle at 45% 80%, rgba(0,0,0,${a * 0.6}) 0 1px, transparent 1.5px), linear-gradient(160deg, rgba(255,255,255,${a}), rgba(0,0,0,${a * 0.6}))`;
    case "linen": return `repeating-linear-gradient(0deg, rgba(0,0,0,${a * 0.5}) 0 1px, transparent 1px 4px), repeating-linear-gradient(90deg, rgba(0,0,0,${a * 0.4}) 0 1px, transparent 1px 4px)`;
    case "felt": return `radial-gradient(circle at 50% 50%, rgba(255,255,255,${a * 0.6}), transparent 70%), repeating-radial-gradient(circle at 30% 30%, rgba(0,0,0,${a * 0.35}) 0 1px, transparent 1px 3px)`;
    default: return undefined;
  }
}
