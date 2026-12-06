// Central product identity. The old local-storage namespace is kept for continuity.
export const BRAND = {
  name: "Riya",
  description: "Play, practice and explore new ways to move. Original chess, puzzles, variants and a personal study studio.",
  siteUrl: process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
} as const;
