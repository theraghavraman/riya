// Moves in words, for screen-reader announcements and the optional "Speak moves" setting.
const PIECE: Record<string, string> = { K: "king", Q: "queen", R: "rook", B: "bishop", N: "knight" };

/** "Nxe5+" → "knight takes e5, check"; "O-O" → "castles kingside"; "e8=Q#" → "e8, promotes to queen, checkmate". */
export function sanToWords(san: string): string {
  const suffix = san.endsWith("#") ? ", checkmate" : san.endsWith("+") ? ", check" : "";
  const s = san.replace(/[+#!?]+$/, "");
  if (s === "O-O") return `castles kingside${suffix}`;
  if (s === "O-O-O") return `castles queenside${suffix}`;
  const m = /^([KQRBN])?([a-h])?([1-8])?(x)?([a-h][1-8])(?:=([QRBN]))?$/.exec(s);
  if (!m) return san;
  const [, piece, fromFile, fromRank, capture, to, promo] = m;
  const who = piece ? PIECE[piece] : capture && fromFile ? `${fromFile} pawn` : "pawn";
  const from = piece && (fromFile || fromRank) ? ` from ${fromFile ?? ""}${fromRank ?? ""}` : "";
  const words = `${who}${from} ${capture ? "takes" : "to"} ${to}${promo ? `, promotes to ${PIECE[promo]}` : ""}`;
  return `${words}${suffix}`;
}

/** Speaks text with the browser's voice; silently does nothing where speech isn't available. */
export function speak(text: string) {
  try {
    const synth = window.speechSynthesis;
    if (!synth) return;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 1.05;
    // Prefer a voice that runs on the device, so the text isn't sent to an online speech service.
    const lang = (document.documentElement.lang || "en").slice(0, 2).toLowerCase();
    const voices = synth.getVoices?.() ?? [];
    const local = voices.find(v => v.localService && v.lang.toLowerCase().startsWith(lang)) ?? voices.find(v => v.localService);
    if (local) { u.voice = local; u.lang = local.lang; }
    synth.speak(u);
  } catch { /* speech unavailable */ }
}
