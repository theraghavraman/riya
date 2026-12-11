// Turns a typed move ("Nf3", "exd5", "O-O", "e8=Q", "g1f3", "nf3") into a legal move.
import { Chess, type Move } from "chess.js";

export type TypedMove = { ok: true; from: string; to: string; promotion?: string; san: string } | { ok: false; error: string };

const clean = (s: string) => s.trim().replace(/[!?+#]+$/g, "").replace(/0-0-0/g, "O-O-O").replace(/0-0/g, "O-O").replace(/\s+/g, "");

export function parseTypedMove(fen: string, text: string): TypedMove {
  const input = clean(text);
  if (!input) return { ok: false, error: "Type a move such as e4, Nf3 or O-O." };
  if (input.length > 12) return { ok: false, error: "That doesn't look like a move." };
  const chess = new Chess(fen);
  const legal = chess.moves({ verbose: true });
  const found = (m: Move): TypedMove => ({ ok: true, from: m.from, to: m.to, promotion: m.promotion, san: m.san });

  // Coordinate notation: e2e4, e7e8q, e2-e4.
  const uci = /^([a-h][1-8])-?([a-h][1-8])=?([qrbnQRBN])?$/.exec(input);
  if (uci) {
    const promo = uci[3]?.toLowerCase();
    const m = legal.find(x => x.from === uci[1] && x.to === uci[2] && (x.promotion ?? undefined) === (promo ?? (x.promotion ? "q" : undefined)));
    return m ? found(m) : { ok: false, error: `${uci[1]}–${uci[2]} isn't legal here.` };
  }

  const norm = (san: string) => san.replace(/[+#]$/, "").replace(/[=x]/g, "");
  // Exact SAN first. Lower-case k, q, r, n always mean pieces; a lower-case "b" means
  // the b-pawn when that reading is legal (as in standard notation), otherwise the bishop.
  const candidates = [input];
  if (/^[kqrn]/.test(input)) candidates.push(input[0].toUpperCase() + input.slice(1));
  if (/^b/.test(input)) candidates.push("B" + input.slice(1));
  if (/^o-o(-o)?$/i.test(input)) candidates.push(input.toUpperCase());
  for (const c of candidates) {
    const hit = legal.find(m => norm(m.san) === norm(c));
    if (hit) return found(hit);
    // A promotion typed without the piece ("e8", "dxe8") becomes a queen.
    const queen = legal.find(m => m.promotion === "q" && norm(m.san) === norm(c) + "Q");
    if (queen) return found(queen);
  }
  // Disambiguation help: "Nd2" when both knights can go there.
  const piece = /^([KQRBN])?x?([a-h][1-8])$/.exec(candidates[candidates.length - 1]);
  if (piece) {
    const options = legal.filter(m => m.to === piece[2] && m.piece === (piece[1] ?? "P").toLowerCase());
    if (options.length > 1) return { ok: false, error: `${input} is ambiguous: ${options.map(m => m.san.replace(/[+#]$/, "")).join(" or ")}?` };
  }
  return { ok: false, error: `${input} isn't a legal move here.` };
}
