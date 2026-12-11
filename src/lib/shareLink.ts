// Share a game as a link: the PGN is compressed into the URL's #fragment, which browsers never
// send to a server, so a shared game stays between you and whoever opens the link.
import { BASE_PATH } from "./sitePaths";

const MAX_TEXT = 60_000;

function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function fromBase64Url(s: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) throw new Error("This share link is damaged.");
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  return Uint8Array.from(bin, c => c.charCodeAt(0));
}

async function pipe(bytes: Uint8Array, stream: GenericTransformStream, limit = Infinity): Promise<Uint8Array> {
  const reader = new Blob([bytes as BlobPart]).stream().pipeThrough(stream as unknown as ReadableWritablePair<Uint8Array, Uint8Array>).getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) { await reader.cancel(); throw new Error("This shared game is too large."); }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}

const canCompress = () => typeof CompressionStream === "function" && typeof DecompressionStream === "function";

/** Short token for a PGN: "z" + deflated bytes where supported, otherwise "t" + plain UTF-8. */
export async function encodeGame(pgn: string): Promise<string> {
  // Comments and blank tags add bulk without changing the game.
  const text = pgn.replace(/\{[^}]*\}/g, "").replace(/\[(\w+) "(\?|-|)"\]\s*/g, "").replace(/[ \t]+\n/g, "\n").trim();
  if (text.length > MAX_TEXT) throw new Error("This game is too long to share as a link. Download the PGN instead.");
  const raw = new TextEncoder().encode(text);
  if (canCompress()) {
    try { return `z${toBase64Url(await pipe(raw, new CompressionStream("deflate-raw")))}`; } catch { /* fall back to plain */ }
  }
  return `t${toBase64Url(raw)}`;
}

export async function decodeGame(token: string): Promise<string> {
  const kind = token[0], body = token.slice(1);
  const bytes = fromBase64Url(body);
  let raw: Uint8Array;
  if (kind === "t") raw = bytes;
  else if (kind === "z") {
    if (!canCompress()) throw new Error("This browser can't open compressed share links. Update it, or ask for the PGN.");
    try { raw = await pipe(bytes, new DecompressionStream("deflate-raw"), MAX_TEXT * 4); }
    catch (e) { throw e instanceof Error && /too large/.test(e.message) ? e : new Error("This share link is damaged."); }
  } else throw new Error("This share link isn't one Riya recognises.");
  const text = new TextDecoder("utf-8", { fatal: false }).decode(raw);
  if (text.length > MAX_TEXT) throw new Error("This shared game is too large.");
  return text;
}

export const SHARE_PARAM = "g";
export function shareUrl(origin: string, token: string): string {
  return `${origin}${BASE_PATH}/analysis/#${SHARE_PARAM}=${token}`;
}
/** The token in a location hash like "#g=z…", or null. */
export function tokenFromHash(hash: string): string | null {
  const m = new RegExp(`^#?${SHARE_PARAM}=([tz][A-Za-z0-9_-]{0,200000})$`).exec(hash);
  return m ? m[1] : null;
}
