/** Next Link adds basePath itself; use this only for public assets and storage keys. */
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
export function publicAsset(path: string): string {
  if (!path.startsWith("/") || path.startsWith("//")) throw new Error("Expected a site-relative asset path");
  return `${BASE_PATH}${path}`;
}
export function storageKey(name: string): string {
  return `chess-platform:${BASE_PATH || "/"}:${name}`;
}
