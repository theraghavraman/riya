import type { CSSProperties } from "react";

// Riya Meridian: original silhouettes and layered inlays, drawn for this project.
// The old export name remains to keep all board, promotion and captured-piece UIs in sync.
type Kind = "P" | "N" | "B" | "R" | "Q" | "K";
type Props = { svgStyle?: CSSProperties };
export function MeridianPiece({ kind, dark, svgStyle, material }: Props & { kind: Kind; dark: boolean; material?:string }) {
  const body = material ?? (dark ? "#34334e" : "#fff5df");
  const edge = dark ? "#17182a" : "#5f4d48";
  const shade = material ? "#21172f55" : dark ? "#202136" : "#e2c9a3";
  const light = material ? "#fffdf4aa" : dark ? "#8884a9" : "#fffdf4";
  const shapes = {
    P: <><path d="M25 29c1 7-2 13-7 19h28c-5-6-8-12-7-19Z"/><circle cx="32" cy="20" r="11"/><path d="M27 14c-4 2-5 6-4 9" fill="none" stroke={light}/><path d="M24 43h16" fill="none" stroke={shade}/></>,
    R: <><path d="M16 12h9v8h4v-8h6v8h4v-8h9v15l-8 6 3 15H21l3-15-8-6Z"/><path d="M19 25h26M25 34h14" stroke={shade} fill="none"/><path d="M20 15v8M28 22h12" stroke={light} fill="none"/></>,
    N: <><path d="M16 47h34l-2-17c-1-10-8-18-17-21l-3 8-7-4-2 10-8 12 7 6 13-7-7 13Z"/><path d="M32 15c9 5 13 12 14 23l-8-7-2-8Z" fill={shade} stroke="none"/><path d="M31 13c8 3 13 11 15 19" fill="none" stroke={light}/><circle cx="23.5" cy="25" r="2.3" fill={edge} stroke="none"/><path d="m16 34 5-2" fill="none"/></>,
    B: <><path d="M32 7c8 6 15 13 15 21 0 8-6 13-11 14l6 6H22l6-6c-6-1-11-6-11-14 0-8 7-15 15-21Z"/><path d="m37 15-10 14" fill="none" stroke={edge} strokeWidth="3.7"/><path d="M23 27c0 5 3 8 7 9" fill="none" stroke={light}/><path d="M24 39h16" stroke={shade} fill="none"/></>,
    Q: <><path d="m12 20 10 9 10-15 10 15 10-9-7 27H19Z"/><path d="m20 33 4 7h16l4-7" fill={shade} stroke="none"/><circle cx="11" cy="17" r="4.2"/><circle cx="32" cy="10" r="4.2"/><circle cx="53" cy="17" r="4.2"/><path d="M23 43h18M26 34l6-10 6 10" fill="none" stroke={light}/></>,
    K: <><path d="M29 5h6v7h7v6h-7v8h-6v-8h-7v-6h7Z"/><path d="M32 27c-9-10-22-7-20 5 1 6 7 10 9 15h22c2-5 8-9 9-15 2-12-11-15-20-5Z"/><path d="M32 29v14M19 30c0-4 5-5 8-2M24 45h16" fill="none" stroke={light}/></>,
  };
  return <svg viewBox="0 0 64 64" width="100%" height="100%" style={svgStyle} aria-hidden="true" className="riya-piece">
    <ellipse cx="32" cy="57" rx="22" ry="3" fill="#171525" opacity=".16"/>
    <g fill={body} stroke={edge} strokeWidth="2.1" strokeLinejoin="round" strokeLinecap="round">
      {shapes[kind]}
      <path d="M19 46h26l3 5H16Z"/><path d="M16 51h32l4 6H12Z"/><path d="M15 55h34" fill="none" stroke={shade}/><path d="M21 49h22" fill="none" stroke={light} strokeWidth="1.5"/>
    </g>
  </svg>;
}
export const SLATE_PIECES: Record<string, (props?: Props) => React.JSX.Element> = Object.fromEntries(
  (["w", "b"] as const).flatMap(color => (["P", "N", "B", "R", "Q", "K"] as const).map(kind => [
    `${color}${kind}`, (props?: Props) => <MeridianPiece kind={kind} dark={color === "b"} {...props} />,
  ] as const)),
);
