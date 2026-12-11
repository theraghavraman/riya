// Learn: short interactive lessons that take a new player from the board to tactics.
// Each lesson is a list of steps: explanations, square-finding, star drills, moves to find
// and quick questions. Every position and answer is checked in tests/lessons.test.ts.
import { Chess } from "chess.js";
import { logActivity } from "./activity";
import { storageKey } from "./sitePaths";
import { isCount, isIsoDate, isRecord, readJson, writeJson } from "./trainingStore";
import type { StorageAccess } from "./localStorageStore";

export type PieceCode = "wP" | "wN" | "wB" | "wR" | "wQ" | "wK" | "bP" | "bN" | "bB" | "bR" | "bQ" | "bK";
export type StepMark = "hint" | "good" | "bad" | "star";
export interface LessonArrow { from: string; to: string; color?: string }
export type Position = { fen: string } | { moves: string[] };
export interface LessonLink { href: string; label: string }

export interface InfoStep { kind: "info"; text: string; position?: Position; arrows?: LessonArrow[]; marks?: Record<string, StepMark>; lastMove?: { from: string; to: string }; links?: LessonLink[] }
export interface FindStep { kind: "find"; text: string; prompts: { square: string; prompt: string }[] }
/**
 * A lone white piece collects stars and captures `enemies`. `walls` are your own pieces (they
 * block). `guards` are black pieces that don't need capturing but attack squares: landing on any
 * square a black piece attacks loses the piece, so the move is refused.
 */
export interface StarsStep { kind: "stars"; text: string; piece: PieceCode; from: string; stars: string[]; enemies?: Record<string, PieceCode>; walls?: Record<string, PieceCode>; guards?: Record<string, PieceCode> }
export interface Ply { accept?: string[]; mate?: boolean; reply?: string }
export interface MoveStep { kind: "move"; text: string; position: Position; line: Ply[]; hint: string; success: string; wrong?: Record<string, string>; arrows?: LessonArrow[]; lastMove?: { from: string; to: string } }
export interface QuizStep { kind: "quiz"; text: string; position?: Position; arrows?: LessonArrow[]; marks?: Record<string, StepMark>; choices: { label: string; correct?: boolean; why: string }[] }
/** Finish a position against the engine at full strength: deliver mate, or promote a pawn and keep the win. */
export interface PlayStep { kind: "play"; text: string; position: Position; goal: "mate" | "promote"; /** Your moves for a perfect run. */ par: number; /** Your moves before the attempt fails. */ limit: number; tip: string }
export type Step = InfoStep | FindStep | StarsStep | MoveStep | QuizStep | PlayStep;

export interface Lesson { id: string; unit: string; title: string; summary: string; icon: PieceCode; steps: Step[]; /** Where to practise next. */ practice?: LessonLink[] }
export interface Unit { id: string; title: string; blurb: string }

const RED = "#d64545", GREEN = "#3e9a52", BLUE = "#3f7fd6";
const EMPTY = "8/8/8/8/8/8/8/8 w - - 0 1";
const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

export const UNITS: Unit[] = [
  { id: "basics", title: "First steps", blurb: "The board and how every piece moves." },
  { id: "rules", title: "Rules of the game", blurb: "Captures, check, checkmate and the special moves." },
  { id: "tactics", title: "Winning tricks", blurb: "Safe squares, forks, pins, discoveries and the classic mates." },
  { id: "endgames", title: "Endgames", blurb: "Finish the job: basic mates and pawn endings against the engine." },
  { id: "playing", title: "Openings and beyond", blurb: "Opening habits, first openings, traps, and how to get the most from Riya." },
];

export const LESSONS: Lesson[] = [
  // ---- First steps -------------------------------------------------------------------------
  {
    id: "board", unit: "basics", icon: "wK", title: "Meet the board", summary: "Files, ranks, square names and the starting position.",
    steps: [
      { kind: "info", position: { fen: START }, text: "A chessboard has 64 squares: 8 columns called **files**, lettered a to h, and 8 rows called **ranks**, numbered 1 to 8. White starts on ranks 1 and 2, Black on ranks 7 and 8. White always moves first." },
      { kind: "info", position: { fen: EMPTY }, marks: { e4: "hint" }, arrows: [{ from: "a1", to: "h8", color: BLUE }], text: "Every square is named by its file, then its rank. The ringed square is **e4**: file e, rank 4. The slanted lines of same-coloured squares, like the blue one, are **diagonals**." },
      { kind: "find", text: "Find the squares. The letters and numbers along the edge help.", prompts: [{ square: "e4", prompt: "Click e4." }, { square: "a8", prompt: "Click a8, the top-left corner." }, { square: "h1", prompt: "Click h1." }, { square: "d5", prompt: "Click d5." }] },
      { kind: "info", position: { fen: START }, marks: { d1: "hint", d8: "hint" }, text: "Setting up: each player has a **light square in the bottom-right corner**. The queen goes on her own colour (the white queen on light d1, the black queen on dark d8), and the two kings face each other on the e-file." },
      { kind: "quiz", position: { fen: START }, text: "Which square does the white king start on?", choices: [
        { label: "e1", correct: true, why: "Right: the kings start on the e-file, White's on e1 and Black's on e8." },
        { label: "d1", why: "That's the queen's square: she starts on her own colour." },
        { label: "e8", why: "That's where the black king starts." },
      ] },
    ],
  },
  {
    id: "rook", unit: "basics", icon: "wR", title: "The rook", summary: "Straight lines along files and ranks.",
    steps: [
      { kind: "info", position: { fen: "8/8/8/8/3R4/8/8/8 w - - 0 1" }, arrows: [{ from: "d4", to: "d8" }, { from: "d4", to: "d1" }, { from: "d4", to: "a4" }, { from: "d4", to: "h4" }], text: "The **rook** moves in straight lines along files and ranks, as far as it likes. It can't jump over pieces." },
      { kind: "stars", piece: "wR", from: "a1", stars: ["a5", "e5", "e8"], text: "Collect every star. Click the rook, then the square to move to. Try to use as few moves as you can." },
      { kind: "stars", piece: "wR", from: "h1", stars: ["b8"], enemies: { h6: "bP", c6: "bN", c2: "bB" }, text: "A piece **captures** by landing on an enemy piece, which is removed. Capture all three black pieces and collect the star." },
    ],
  },
  {
    id: "bishop", unit: "basics", icon: "wB", title: "The bishop", summary: "Diagonals, and why each side has two.",
    steps: [
      { kind: "info", position: { fen: "8/8/8/8/3B4/8/8/8 w - - 0 1" }, arrows: [{ from: "d4", to: "h8" }, { from: "d4", to: "a7" }, { from: "d4", to: "a1" }, { from: "d4", to: "g1" }], text: "The **bishop** moves diagonally, as far as it likes. It stays on squares of one colour all game, so each side has a light-squared and a dark-squared bishop." },
      { kind: "stars", piece: "wB", from: "c1", stars: ["e3", "g5", "d8"], text: "Collect every star with the bishop." },
      { kind: "stars", piece: "wB", from: "f1", stars: [], enemies: { b5: "bP", e8: "bN", h5: "bR" }, text: "Capture all three black pieces. Notice they're all on light squares, like your bishop." },
    ],
  },
  {
    id: "queen", unit: "basics", icon: "wQ", title: "The queen", summary: "A rook and a bishop in one piece.",
    steps: [
      { kind: "info", position: { fen: "8/8/8/8/3Q4/8/8/8 w - - 0 1" }, arrows: [{ from: "d4", to: "d8" }, { from: "d4", to: "h4" }, { from: "d4", to: "h8" }, { from: "d4", to: "a7" }, { from: "d4", to: "a1" }, { from: "d4", to: "g1" }, { from: "d4", to: "d1" }, { from: "d4", to: "a4" }], text: "The **queen** moves like a rook and a bishop together: any distance along a file, a rank or a diagonal. She is the strongest piece on the board." },
      { kind: "stars", piece: "wQ", from: "d1", stars: ["h5", "e8", "a4", "a1"], text: "Collect every star with the queen." },
      { kind: "stars", piece: "wQ", from: "a1", stars: [], enemies: { h8: "bR", h1: "bN", e4: "bB" }, text: "Capture all three pieces." },
    ],
  },
  {
    id: "king", unit: "basics", icon: "wK", title: "The king", summary: "One step at a time, and never into danger.",
    steps: [
      { kind: "info", position: { fen: "8/8/8/8/3K4/8/8/8 w - - 0 1" }, marks: { c3: "hint", c4: "hint", c5: "hint", d3: "hint", d5: "hint", e3: "hint", e4: "hint", e5: "hint" }, text: "The **king** moves one square in any direction. It's the piece you must protect: if your king is trapped, you lose the game." },
      { kind: "stars", piece: "wK", from: "d1", stars: ["d3", "f4", "e6"], text: "Walk the king to every star. Kings are slow, so plan your route." },
      { kind: "info", position: { fen: "8/8/8/3k4/8/3K4/8/8 w - - 0 1" }, marks: { c4: "bad", d4: "bad", e4: "bad" }, text: "A king may never move onto a square the other side attacks. That's why the two kings can never stand next to each other: the red squares are off limits to both." },
    ],
  },
  {
    id: "knight", unit: "basics", icon: "wN", title: "The knight", summary: "The L-shaped jump over other pieces.",
    steps: [
      { kind: "info", position: { fen: "8/8/8/8/3N4/8/8/8 w - - 0 1" }, marks: { b3: "hint", b5: "hint", c2: "hint", c6: "hint", e2: "hint", e6: "hint", f3: "hint", f5: "hint" }, text: "The **knight** moves in an L: two squares in a straight line, then one to the side. It's the only piece that can **jump over** others." },
      { kind: "stars", piece: "wN", from: "b1", stars: ["c3", "d5", "f6"], walls: { a2: "wP", b2: "wP", c2: "wP", d2: "wP" }, text: "Collect the stars. Your own pawns can't stop a knight: it jumps." },
      { kind: "stars", piece: "wN", from: "g1", stars: [], enemies: { e2: "bP", c3: "bB", d5: "bR" }, text: "Capture all three black pieces." },
    ],
  },
  {
    id: "pawn", unit: "basics", icon: "wP", title: "The pawn", summary: "Forward to move, diagonal to capture.",
    steps: [
      { kind: "info", position: { fen: "8/8/8/8/8/8/4P3/8 w - - 0 1" }, arrows: [{ from: "e2", to: "e3" }, { from: "e2", to: "e4" }], text: "**Pawns** move straight forward one square. On its first move a pawn may move two. They never move backwards." },
      { kind: "info", position: { fen: "8/8/8/3n1b2/4P3/8/8/8 w - - 0 1" }, arrows: [{ from: "e4", to: "d5", color: RED }, { from: "e4", to: "f5", color: RED }], text: "Pawns **capture** differently: one square diagonally forward. A pawn can't capture straight ahead, and a piece in front of it blocks it." },
      { kind: "stars", piece: "wP", from: "e2", stars: ["e4", "e5", "d7"], enemies: { d6: "bN" }, text: "Collect the stars and capture the knight on the way." },
      { kind: "info", position: { fen: "8/4P3/8/8/8/8/8/8 w - - 0 1" }, arrows: [{ from: "e7", to: "e8", color: GREEN }], text: "**Promotion:** a pawn that reaches the last rank becomes a queen, rook, bishop or knight. You'll almost always choose a queen." },
    ],
  },
  // ---- Rules of the game ---------------------------------------------------------------------
  {
    id: "values", unit: "rules", icon: "wQ", title: "Capturing and piece values", summary: "What each piece is worth, and free captures.",
    steps: [
      { kind: "info", position: { fen: "8/8/8/8/PNBRQK2/8/8/8 w - - 0 1" }, text: "Pieces have rough values, counted in pawns: **pawn 1, knight 3, bishop 3, rook 5, queen 9**. The king can't be captured, only trapped. Use the values to judge a trade." },
      { kind: "move", position: { fen: "6k1/8/2p1r3/5b2/3N4/8/8/6K1 w - - 0 1" }, line: [{ accept: ["d4e6"] }], text: "Your knight can capture three pieces. Take the most valuable one.", hint: "The rook is worth 5.", success: "Rook captured: that's 5 points.", wrong: { d4c6: "That's only a pawn (1). Something is worth more.", d4f5: "A bishop is worth 3. Something is worth more." } },
      { kind: "move", position: { fen: "3r2k1/3n1ppp/b7/8/8/8/5PPP/R2R2K1 w - - 0 1" }, line: [{ accept: ["a1a6"] }], text: "One black piece is **unprotected**. Capture it for free.", hint: "Look at the bishop on a6. Does anything defend it?", success: "A free bishop: nothing can take back.", wrong: { d1d7: "The knight is protected by the rook on d8. After Rxd7 Rxd7 you've swapped a rook (5) for a knight (3)." } },
      { kind: "quiz", text: "Which is worth more: a rook, or a bishop and a pawn together?", choices: [
        { label: "The rook", correct: true, why: "Yes: a rook is 5, a bishop and a pawn are 3 + 1 = 4." },
        { label: "The bishop and pawn", why: "Add them up: 3 + 1 = 4, less than the rook's 5." },
        { label: "They're equal", why: "Close, but 3 + 1 = 4 and a rook is 5." },
      ] },
    ],
  },
  {
    id: "check", unit: "rules", icon: "wK", title: "Check", summary: "Three ways to get out of check.",
    steps: [
      { kind: "info", position: { fen: "6k1/8/8/8/8/8/5PPP/4r1K1 w - - 0 1" }, arrows: [{ from: "e1", to: "g1", color: RED }], text: "A king that is attacked is **in check**. You must get out of check at once, in one of three ways: **capture** the attacker, **block** the attack, or **move** the king." },
      { kind: "move", position: { fen: "6k1/5ppp/8/8/8/8/3Q1PPP/4r1K1 w - - 0 1" }, line: [{ accept: ["d2e1"] }], text: "Your king is in check from the rook. **Capture** it.", hint: "Your queen can reach e1.", success: "The checking rook is gone." },
      { kind: "move", position: { fen: "6k1/5ppp/8/8/8/3B4/5PPP/4r1K1 w - - 0 1" }, line: [{ accept: ["d3f1"] }], text: "This time, **block** the check by putting a piece in the way.", hint: "Which square is between the rook and your king?", success: "Blocked: the bishop shields the king." },
      { kind: "move", position: { fen: "7k/8/8/8/8/8/7P/r2K4 w - - 0 1" }, line: [{ accept: ["d1c2", "d1d2", "d1e2"] }], text: "Nothing can capture or block. **Move** the king out of check.", hint: "The rook controls the whole first rank. Step off it.", success: "The king is safe." },
      { kind: "quiz", text: "Which of these is NOT allowed when you're in check?", choices: [
        { label: "Castling", correct: true, why: "Right: you can never castle out of check (or through or into it)." },
        { label: "Capturing the checking piece", why: "That's allowed: it's one of the three ways out." },
        { label: "Blocking with another piece", why: "That's allowed, unless the attacker is a knight or right next to your king." },
        { label: "Moving the king", why: "That's allowed, as long as the new square isn't attacked." },
      ] },
    ],
  },
  {
    id: "mate", unit: "rules", icon: "bK", title: "Checkmate and stalemate", summary: "How games are won, and the draw to avoid.",
    steps: [
      { kind: "info", position: { fen: "3R2k1/5ppp/8/8/8/8/5PPP/6K1 b - - 1 1" }, arrows: [{ from: "d8", to: "g8", color: RED }], text: "**Checkmate** is a check with no way out. It ends the game, and the side that gives it wins. Here the black king is stuck behind its own pawns." },
      { kind: "move", position: { fen: "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1" }, line: [{ mate: true }], text: "Mate in one: give the same back-rank checkmate.", hint: "Check the king along the eighth rank.", success: "Checkmate!" },
      { kind: "info", position: { fen: "7k/5Q2/6K1/8/8/8/8/8 b - - 0 1" }, marks: { h8: "hint" }, text: "**Stalemate** is different: the side to move is not in check, but has no legal move. The game is a **draw**. When you're winning, always leave the enemy king a square to move to, until you can mate." },
      { kind: "quiz", position: { fen: "k7/8/1QK5/8/8/8/8/8 b - - 0 1" }, text: "Black to move. Which is it?", choices: [
        { label: "Checkmate", why: "The black king isn't attacked, so it can't be checkmate." },
        { label: "Stalemate", correct: true, why: "Right: Black isn't in check but every square is covered. It's a draw." },
        { label: "Neither: Black can still move", why: "Look again: a7, b7 and b8 are all covered." },
      ] },
      { kind: "quiz", position: { fen: "k7/1Q6/1K6/8/8/8/8/8 b - - 0 1" }, text: "And this one? Black to move.", choices: [
        { label: "Checkmate", correct: true, why: "Yes: the queen checks, every escape is covered, and the king guards the queen." },
        { label: "Stalemate", why: "The black king is attacked by the queen: that's check, not stalemate." },
        { label: "Neither: Black can take the queen", why: "The white king protects the queen, so the black king can't take it." },
      ] },
      { kind: "move", position: { fen: "7k/Q7/6K1/8/8/8/8/8 w - - 0 1" }, line: [{ mate: true }], text: "Your turn: checkmate with the queen. Your king can help.", hint: "A queen next to the enemy king, protected by your king, is often mate.", success: "Checkmate with king and queen!" },
    ],
  },
  {
    id: "special", unit: "rules", icon: "wR", title: "Special moves", summary: "Castling, promotion and en passant.",
    steps: [
      { kind: "info", position: { fen: "4k3/8/8/8/8/8/PPP2PPP/R3K2R w KQ - 0 1" }, arrows: [{ from: "e1", to: "g1", color: GREEN }, { from: "h1", to: "f1", color: BLUE }], text: "**Castling** tucks your king away and brings a rook into play in one move: the king moves two squares toward a rook, and the rook jumps to the square on the king's other side." },
      { kind: "info", position: { fen: "4k3/8/8/8/8/8/PPP2PPP/R3K2R w KQ - 0 1" }, marks: { f1: "hint", g1: "hint" }, text: "You may castle only if the king and that rook haven't moved yet, the squares between them are empty, and the king is not in check, doesn't cross an attacked square, and doesn't land on one." },
      { kind: "move", position: { fen: "4k3/8/8/8/8/8/PPP2PPP/R3K2R w KQ - 0 1" }, line: [{ accept: ["e1g1"] }], text: "Castle kingside: move your king two squares toward the h1 rook.", hint: "Click the king, then g1.", success: "Castled: king on g1, rook on f1.", wrong: { e1c1: "That's castling queenside, which is also legal here. This time, go kingside." } },
      { kind: "move", position: { fen: "k7/4P3/8/8/8/8/8/6K1 w - - 0 1" }, line: [{ accept: ["e7e8q"] }], text: "Push the pawn to the last rank and **promote** it to a queen.", hint: "Move the pawn to e8 and choose the queen.", success: "A new queen, and it gives check too.", wrong: { e7e8r: "A rook works, but a queen is stronger.", e7e8b: "A queen is stronger than a bishop.", e7e8n: "A queen is stronger than a knight here." } },
      { kind: "info", position: { fen: "rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3" }, lastMove: { from: "d7", to: "d5" }, arrows: [{ from: "e5", to: "d6", color: GREEN }], text: "**En passant:** when a pawn moves two squares and lands right beside an enemy pawn, that pawn may capture it as if it had moved only one. It's allowed only on the very next move." },
      { kind: "move", position: { fen: "rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3" }, lastMove: { from: "d7", to: "d5" }, line: [{ accept: ["e5d6"] }], text: "Black just played d7–d5. Capture the pawn **en passant**.", hint: "Your e5 pawn captures diagonally onto d6, behind the black pawn.", success: "En passant: the d5 pawn is gone." },
    ],
  },
  // ---- Winning tricks -------------------------------------------------------------------------
  {
    id: "safe", unit: "tactics", icon: "wR", title: "Safe squares", summary: "Never put a piece where it can be taken for free.",
    steps: [
      { kind: "info", position: { fen: "8/8/2n5/8/8/4b3/8/R7 w - - 0 1" }, marks: { a5: "bad", a7: "bad", b4: "bad", b6: "bad", b8: "bad", c1: "bad", c5: "bad", d2: "bad", d4: "bad", d8: "bad", e5: "bad", e7: "bad", f2: "bad", f4: "bad", g1: "bad", g5: "bad", h6: "bad" }, text: "Most games between beginners are decided by **pieces left where they can be taken**. The red squares are attacked by the black knight and bishop: a white piece that stops on one can be captured." },
      { kind: "stars", piece: "wR", from: "a1", stars: ["g7"], guards: { c6: "bN", e3: "bB" }, text: "Collect the star, but never stop on a red square: the knight or bishop would take your rook. The quickest route is attacked, so find a safe one." },
      { kind: "move", position: { fen: "6k1/5ppp/4p3/3n4/6b1/8/5PPP/3Q2K1 w - - 0 1" }, line: [{ accept: ["d1g4"] }], text: "Your queen can capture the knight or the bishop. Only one capture is **safe**.", hint: "Which black piece has no defender?", success: "A free bishop, and the queen is safe on g4.", wrong: { d1d5: "The e6 pawn takes back: you've swapped your queen (9) for a knight (3)." } },
      { kind: "quiz", text: "Before every move, what is the one question to ask?", choices: [
        { label: "Can my piece be captured where it lands?", correct: true, why: "Yes. Then also ask: what does my opponent's last move attack?" },
        { label: "Which of my pieces is worth the most?", why: "Useful to know, but it won't stop you leaving a piece en prise." },
        { label: "How many squares can my piece reach?", why: "Activity matters, but safety comes first." },
      ] },
    ],
  },
  {
    id: "forks", unit: "tactics", icon: "wN", title: "Forks", summary: "One piece, two targets.",
    steps: [
      { kind: "info", position: { fen: "r3k3/2N5/8/8/8/8/8/6K1 b - - 0 1" }, arrows: [{ from: "c7", to: "a8", color: RED }, { from: "c7", to: "e8", color: RED }], text: "A **fork** is one piece attacking two at once. Your opponent can save only one. Knight forks are the most common, because a knight attacks in so many directions." },
      { kind: "move", position: { fen: "r3k3/8/8/3N4/8/8/8/6K1 w - - 0 1" }, line: [{ accept: ["d5c7"], reply: "e8e7" }, { accept: ["c7a8"] }], text: "Fork the king and rook with your knight, then collect the rook.", hint: "Find a knight check that also attacks a8.", success: "Fork, then the rook falls." },
      { kind: "move", position: { fen: "6k1/8/2n1b3/8/2PP4/8/8/6K1 w - - 0 1" }, line: [{ accept: ["d4d5"] }], text: "Pawns fork too. Attack both black pieces with one pawn move.", hint: "Which pawn move attacks c6 and e6 at once?", success: "Both pieces are attacked. One of them will fall." },
      { kind: "move", position: { fen: "r5k1/6pp/8/8/8/8/5PPP/3Q2K1 w - - 0 1" }, line: [{ accept: ["d1d5"], reply: "g8h8" }, { accept: ["d5a8"] }], text: "The queen forks along diagonals. Find a check that also attacks the rook, then take it.", hint: "From d5 the queen sees both g8 and a8.", success: "Queen fork: the rook is yours." },
    ],
  },
  {
    id: "pins", unit: "tactics", icon: "wB", title: "Pins and skewers", summary: "Attacks through one piece to another.",
    steps: [
      { kind: "info", position: { fen: "4k3/8/2n5/1B6/8/8/8/6K1 b - - 0 1" }, arrows: [{ from: "b5", to: "e8", color: RED }], text: "In a **pin**, a piece can't safely move because a more valuable piece stands behind it. Here the knight can't move at all: it would expose its own king, which is illegal." },
      { kind: "move", position: { fen: "4k3/ppp2ppp/2n5/8/8/8/5PPP/5BK1 w - - 0 1" }, line: [{ accept: ["f1b5"] }], text: "Pin the knight to the black king.", hint: "Your bishop can line up with the knight and the king.", success: "Pinned: the knight can't move." },
      { kind: "info", position: { fen: "3q4/8/8/3k4/8/8/8/3R2K1 b - - 0 1" }, arrows: [{ from: "d1", to: "d8", color: RED }], text: "A **skewer** is a pin in reverse: you attack the more valuable piece first. When it steps aside, you capture the piece behind it." },
      { kind: "move", position: { fen: "3q4/8/8/3k4/8/8/8/R5K1 w - - 0 1" }, line: [{ accept: ["a1d1"], reply: "d5e4" }, { accept: ["d1d8"] }], text: "Skewer the king and queen with your rook, then win the queen.", hint: "Check the king along the d-file.", success: "Skewered: the queen is lost." },
    ],
  },
  {
    id: "discovered", unit: "tactics", icon: "wB", title: "Discovered attacks", summary: "Move one piece, attack with another, and double check.",
    steps: [
      { kind: "info", position: { fen: "6k1/3q1ppp/8/8/8/3B4/5PPP/3R2K1 w - - 0 1" }, arrows: [{ from: "d1", to: "d7", color: RED }], text: "In a **discovered attack**, one piece moves out of the way and uncovers an attack by the piece behind it. If the moving piece also threatens something, your opponent faces two threats at once. Here the bishop hides the rook's attack on the queen." },
      { kind: "move", position: { fen: "6k1/3q1ppp/8/8/8/3B4/5PPP/3R2K1 w - - 0 1" }, line: [{ accept: ["d3h7"], reply: "g8h7" }, { accept: ["d1d7"] }], text: "Move the bishop **with check**, so Black has no time to save the queen. Then take the queen.", hint: "The bishop can capture on h7 with check.", success: "Discovered attack: the queen falls.", wrong: { d3f5: "The queen simply takes your bishop on f5." } },
      { kind: "info", position: { fen: "3q3k/pp3N1p/8/8/8/8/1B6/6K1 b - - 0 1" }, arrows: [{ from: "b2", to: "h8", color: RED }, { from: "f7", to: "h8", color: RED }], text: "In a **double check**, the moving piece and the uncovered piece both give check. No single move can block or capture both, so the king must move." },
      { kind: "move", position: { fen: "3q3k/pp5p/8/4N3/8/8/1B6/6K1 w - - 0 1" }, line: [{ accept: ["e5f7"], reply: "h8g8" }, { accept: ["f7d8"] }], text: "Give double check with the knight, then win the queen.", hint: "From f7 the knight checks the king and attacks the queen; the bishop checks too.", success: "Double check, then the queen." },
      { kind: "quiz", text: "Your king is in double check. What must you do?", choices: [
        { label: "Move the king", correct: true, why: "Right: it's the only way to escape two checks at once." },
        { label: "Block one of the checks", why: "The other check would still be there." },
        { label: "Capture one checking piece with another piece", why: "The second check remains. Only the king can escape both." },
      ] },
    ],
  },
  {
    id: "defender", unit: "tactics", icon: "wN", title: "Removing the defender", summary: "Take away a piece's only protection.",
    steps: [
      { kind: "info", position: { fen: "6k1/5ppp/5n2/3b2B1/8/8/5PPP/3R2K1 w - - 0 1" }, arrows: [{ from: "f6", to: "d5", color: BLUE }, { from: "d1", to: "d5", color: RED }], text: "The bishop on d5 has just one defender: the knight on f6. **Remove the defender** by capturing it, chasing it away or luring it elsewhere, and the bishop falls." },
      { kind: "move", position: { fen: "6k1/5ppp/5n2/3b2B1/8/8/5PPP/3R2K1 w - - 0 1" }, line: [{ accept: ["g5f6"], reply: "g7f6" }, { accept: ["d1d5"] }], text: "Win the bishop: deal with its defender first.", hint: "Capture the knight that guards d5.", success: "The defender is gone, and so is the bishop.", wrong: { d1d5: "The knight takes back on d5: you've given a rook (5) for a bishop (3). Remove the defender first." } },
      { kind: "info", text: "Removing the defender is the idea behind many puzzles. Count the attackers and defenders of a piece. When you have more attackers, or you can take a defender away, the piece is yours." },
    ],
  },
  {
    id: "mates", unit: "tactics", icon: "bK", title: "Checkmate patterns", summary: "The ladder, the kiss of death and the smothered mate.",
    steps: [
      { kind: "info", text: "Most checkmates repeat a few patterns. Learn their shapes and you'll start seeing mates in your own games." },
      { kind: "move", position: { fen: "4k3/1R6/8/8/8/8/8/R5K1 w - - 0 1" }, line: [{ mate: true }], text: "**The ladder:** one rook cuts the king off along a rank, the other gives mate on the next.", hint: "The b7 rook already guards the seventh rank.", success: "Ladder mate!" },
      { kind: "move", position: { fen: "6k1/5p1p/5P2/8/6Q1/8/8/6K1 w - - 0 1" }, line: [{ mate: true }], text: "**Kiss of death:** the queen mates right next to the king, protected by a friend.", hint: "The f6 pawn protects g7.", success: "Kiss of death!" },
      { kind: "move", position: { fen: "6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1" }, line: [{ mate: true }], text: "**Smothered mate:** the king is boxed in by its own pieces, and a knight gives the final check.", hint: "A knight on f7 would attack h8.", success: "Smothered mate!" },
      { kind: "info", text: "Ready for more? The Endgame trainer drills mating with king and queen, and king and rook, against Riya's engine.", links: [{ href: "/train/endgames/", label: "Endgame trainer" }, { href: "/puzzles/", label: "Puzzles" }] },
    ],
  },
  // ---- Endgames ---------------------------------------------------------------------------
  {
    id: "endgame-queen", unit: "endgames", icon: "wQ", title: "Mate with king and queen", summary: "Box the king in, then finish it off.",
    steps: [
      { kind: "info", position: { fen: "8/8/8/4k3/8/8/8/3QK3 w - - 0 1" }, text: "King and queen always beat a lone king. Use the queen to **shrink the king's box**, keeping a knight's move away from it, then walk your own king up to help." },
      { kind: "info", position: { fen: "4k3/4Q3/4K3/8/8/8/8/8 b - - 0 1" }, text: "The finish: the enemy king on the edge, your king close by, and the queen gives mate right next to the king, protected by your king. Careful: if the enemy king has no move and is **not** in check, it's stalemate, a draw." },
      { kind: "move", position: { fen: "4k3/8/4K3/8/8/8/8/Q7 w - - 0 1" }, line: [{ mate: true }], text: "Mate in one: your king already guards the seventh rank.", hint: "Check along the eighth rank.", success: "Checkmate!" },
      { kind: "play", position: { fen: "8/8/8/4k3/8/8/8/3QK3 w - - 0 1" }, goal: "mate", par: 10, limit: 25, text: "Now mate the engine's king from the start. It defends as well as it can.", tip: "Shrink the box with the queen, a knight's move from the king. When the king is on the edge, bring your king up and mate." },
    ],
  },
  {
    id: "endgame-rook", unit: "endgames", icon: "wR", title: "Mate with rooks", summary: "The ladder, then king and one rook.",
    steps: [
      { kind: "info", position: { fen: "8/8/3k4/8/8/8/8/R3K2R w - - 0 1" }, arrows: [{ from: "h1", to: "h5", color: GREEN }, { from: "a1", to: "a6", color: BLUE }], text: "With **two rooks**, take turns: one rook guards a rank, the other checks on the next one, and the king is pushed to the edge rank by rank, like climbing a ladder." },
      { kind: "play", position: { fen: "8/8/3k4/8/8/8/8/R3K2R w - - 0 1" }, goal: "mate", par: 7, limit: 15, text: "Mate with two rooks against the engine.", tip: "If the king comes near a rook, move that rook to the far side of the board, then carry on." },
      { kind: "info", position: { fen: "8/8/8/4k3/8/8/8/R3K3 w - - 0 1" }, text: "With **one rook** you need your king too. Cut the enemy king off along a rank or file, bring your king up, and check when the two kings face each other. Each check pushes the king back one line." },
      { kind: "play", position: { fen: "8/8/8/4k3/8/8/8/R3K3 w - - 0 1" }, goal: "mate", par: 17, limit: 35, text: "Mate with king and rook against the engine. Take your time.", tip: "Keep the rook far from the enemy king. Bring your king toward it and give check only when the kings are face to face." },
    ],
  },
  {
    id: "endgame-pawn", unit: "endgames", icon: "wP", title: "King and pawn", summary: "The square of the pawn, and the opposition.",
    steps: [
      { kind: "info", position: { fen: "8/8/8/1P4k1/8/8/8/6K1 b - - 0 1" }, marks: { b5: "hint", b8: "hint", e8: "hint", e5: "hint" }, text: "**The square of the pawn:** imagine a square from the pawn to its promotion square (here b5 to e8). If the defending king can step into that square on its move, it catches the pawn. If not, the pawn queens on its own." },
      { kind: "quiz", position: { fen: "8/8/8/1P4k1/8/8/8/6K1 b - - 0 1" }, text: "Black to move. Can the black king catch the pawn?", choices: [
        { label: "No: the pawn queens", correct: true, why: "Right: from g5 the king can't reach the square (files b to e) in one move." },
        { label: "Yes: the king catches it", why: "The square runs from b5 to e8. The king on g5 can only reach f6, f5 or f4, which are all outside it." },
      ] },
      { kind: "info", position: { fen: "4k3/8/4K3/4P3/8/8/8/8 b - - 0 1" }, marks: { e7: "hint" }, text: "**The opposition:** when the kings stand face to face with one square between them, the side that has to move must give way. With your king in front of your pawn, use the opposition to walk around the enemy king and escort the pawn home." },
      { kind: "play", position: { fen: "4k3/8/4K3/4P3/8/8/8/8 w - - 0 1" }, goal: "promote", par: 5, limit: 12, text: "Promote the pawn against the engine, and keep the win.", tip: "Step your king to the side (Kf6 or Kd6) to take the key squares, then push the pawn when it can't be stopped." },
    ],
  },
  // ---- Openings and beyond -------------------------------------------------------------------
  {
    id: "opening", unit: "playing", icon: "wP", title: "Opening principles", summary: "Centre, development and king safety.",
    steps: [
      { kind: "info", position: { fen: START }, marks: { e4: "hint", d4: "hint", e5: "hint", d5: "hint" }, text: "Good openings follow four habits: **fight for the centre** (the ringed squares), **develop** knights and bishops early, **castle** to keep your king safe, and don't bring the queen out too soon or move one piece again and again." },
      { kind: "move", position: { fen: START }, line: [{ accept: ["e2e4", "d2d4", "c2c4", "g1f3", "b1c3"] }], text: "Play a good first move: take space in the centre or develop a knight.", hint: "e4 and d4 are the most popular first moves.", success: "A fine start." },
      { kind: "move", position: { moves: ["e4", "e5"] }, line: [{ accept: ["g1f3", "b1c3", "f1c4", "f1b5"] }], text: "After 1.e4 e5, bring out a knight or bishop toward the centre.", hint: "Nf3 develops and attacks the e5 pawn.", success: "Developed toward the centre.", wrong: { d1h5: "Bringing the queen out this early lets Black chase her and gain time.", d1f3: "Bringing the queen out this early lets Black chase her and gain time." } },
      { kind: "move", position: { moves: ["e4", "e5", "Nf3", "Nc6", "Bc4", "Bc5"] }, line: [{ accept: ["e1g1"] }], text: "Your knight and bishop are out. Now make your king safe.", hint: "Castle kingside: king from e1 to g1.", success: "Castled: king safe, rook ready." },
      { kind: "quiz", position: { moves: ["e4", "e5"] }, text: "After 1.e4 e5, which move goes against the opening habits?", choices: [
        { label: "Nf3", why: "A model move: it develops toward the centre and attacks e5." },
        { label: "Bc4", why: "A good move: the bishop develops and aims at f7." },
        { label: "Qh5", correct: true, why: "Right: the queen comes out early and Black can develop while chasing her." },
        { label: "Nc3", why: "A sound move: it develops a knight toward the centre." },
      ] },
    ],
  },
  {
    id: "first-openings", unit: "playing", icon: "wB", title: "Your first openings", summary: "One opening as White, and answers to 1.e4 and 1.d4.",
    steps: [
      { kind: "info", position: { fen: START }, text: "You don't need much theory to start. Learn **one opening as White**, and **one answer to 1.e4 and to 1.d4** as Black. Here are four popular, principled choices." },
      { kind: "move", position: { fen: START }, line: [{ accept: ["e2e4"], reply: "e7e5" }, { accept: ["g1f3"], reply: "b8c6" }, { accept: ["f1c4"] }], text: "Play the **Italian Game**: 1.e4, then Nf3, then Bc4, aiming at Black's weak f7 square.", hint: "Start with the king's pawn two squares forward.", success: "The Italian Game: quick development and pressure on f7." },
      { kind: "move", position: { fen: START }, line: [{ accept: ["d2d4"], reply: "d7d5" }, { accept: ["c2c4"] }], text: "Play the **Queen's Gambit**: 1.d4 d5 2.c4, offering a pawn to pull Black's d-pawn away from the centre.", hint: "Begin with the queen's pawn two squares forward.", success: "The Queen's Gambit: if Black takes, you win the centre back." },
      { kind: "move", position: { moves: ["e4"] }, line: [{ accept: ["c7c5"], reply: "g1f3" }, { accept: ["d7d6", "b8c6", "e7e6"] }], text: "As Black, answer 1.e4 with the **Sicilian Defence**: ...c5 fights for d4 from the side. After Nf3, carry on developing.", hint: "Push the c-pawn two squares.", success: "The Sicilian: the most popular answer to 1.e4." },
      { kind: "move", position: { moves: ["d4"] }, line: [{ accept: ["d7d5", "g8f6"] }], text: "As Black, answer 1.d4: contest the centre with ...d5 or ...Nf6.", hint: "Put a pawn on d5, or a knight on f6.", success: "A sound answer to 1.d4." },
      { kind: "info", text: "These are four of **3,865 named openings**. Browse them all in the Opening library, step through any line, and drill your favourites in the Opening trainer.", links: [{ href: "/learn/openings/", label: "Opening library" }, { href: "/train/openings/", label: "Opening trainer" }] },
    ],
  },
  {
    id: "traps", unit: "playing", icon: "bQ", title: "Opening traps", summary: "Scholar's Mate, Fool's Mate, and how not to fall for them.",
    steps: [
      { kind: "info", position: { moves: ["e4", "e5", "Bc4", "Nc6", "Qh5"] }, arrows: [{ from: "h5", to: "f7", color: RED }, { from: "c4", to: "f7", color: RED }], text: "Traps catch careless moves. In **Scholar's Mate**, White's queen and bishop both aim at f7, which only Black's king defends. Learn the trap so you can spot it, and never fall for it." },
      { kind: "move", position: { moves: ["e4", "e5", "Bc4", "Nc6", "Qh5", "Nf6"] }, line: [{ mate: true }], text: "Black has just attacked your queen with 3...Nf6?? and forgotten about f7. Punish it with mate in one.", hint: "f7 is defended only by the king, and your bishop supports the queen.", success: "Scholar's Mate!" },
      { kind: "move", position: { moves: ["e4", "e5", "Bc4", "Nc6", "Qh5"] }, line: [{ accept: ["g7g6", "d8e7", "d8f6"] }], text: "Now you're Black, and White threatens Qxf7#. Defend f7 or chase the queen away.", hint: "...g6 attacks the queen; ...Qe7 or ...Qf6 defends f7.", success: "Trap avoided.", wrong: { g8f6: "Qxf7 is checkmate! The knight doesn't defend f7." } },
      { kind: "move", position: { moves: ["f3", "e5", "g4"] }, line: [{ mate: true }], text: "**Fool's Mate**: White has opened the diagonal to the king with f3 and g4. Mate in one as Black.", hint: "Your queen can reach h4.", success: "Fool's Mate: the fastest checkmate there is." },
      { kind: "info", text: "Traps only work against careless moves, so don't build your play on them. The real lesson: after every move your opponent makes, ask **what does it attack?**" },
    ],
  },
  {
    id: "tour", unit: "playing", icon: "wQ", title: "Getting the most from Riya", summary: "Play, review, practise and track your progress.",
    steps: [
      { kind: "info", text: "**Play:** choose one of ten bots, from someone who just learned the moves to the full engine. While you learn, use **Hint**, **Threat** and the **Eval bar**. Games where you use help don't change your rating.", links: [{ href: "/play/bot/", label: "Play a bot" }] },
      { kind: "info", text: "**Review:** after every game you get a quick report. **Game Review** explains each move (brilliant, mistake or blunder) and lets you retry the moments that mattered.", links: [{ href: "/games/", label: "My games" }, { href: "/analysis/", label: "Analysis" }] },
      { kind: "info", text: "**Practise:** puzzles sharpen your tactics, and the Train section drills coordinates, knight moves, openings and endgames. The **Opening library** has every named opening to browse and practise.", links: [{ href: "/puzzles/", label: "Puzzles" }, { href: "/train/", label: "Train" }, { href: "/learn/openings/", label: "Opening library" }] },
      { kind: "info", text: "**Track:** your profile shows your rating, accuracy trend and which openings work for you. Everything is stored on this device, so download a backup now and then.", links: [{ href: "/profile/", label: "Profile" }] },
      { kind: "info", position: { fen: START }, arrows: [{ from: "e2", to: "e4", color: GREEN }, { from: "g1", to: "f3", color: BLUE }], text: "**Tip:** right-drag on any board to draw arrows like these, and right-click to ring a square. Hold Shift, Ctrl or Alt for other colours. In a game, press F to flip the board." },
    ],
  },
];

const theme = (id: string, label: string): LessonLink => ({ href: `/puzzles/themes/?theme=${id}`, label });
const PRACTICE: Record<string, LessonLink[]> = {
  board: [{ href: "/train/coordinates/", label: "Coordinate trainer" }],
  knight: [{ href: "/train/knight/", label: "Knight routes" }],
  values: [theme("hangingPiece", "Hanging-piece puzzles")],
  safe: [theme("hangingPiece", "Hanging-piece puzzles")],
  mate: [theme("mateIn1", "Mate-in-one puzzles")],
  forks: [theme("fork", "Fork puzzles")],
  pins: [theme("pin", "Pin puzzles"), theme("skewer", "Skewer puzzles")],
  discovered: [theme("discoveredAttack", "Discovered-attack puzzles"), theme("doubleCheck", "Double-check puzzles")],
  defender: [theme("capturingDefender", "Remove-the-defender puzzles"), theme("deflection", "Deflection puzzles")],
  mates: [theme("backRankMate", "Back-rank mates"), theme("smotheredMate", "Smothered mates")],
  "endgame-queen": [{ href: "/train/endgames/?drill=kq-k", label: "Queen mate drill" }],
  "endgame-rook": [{ href: "/train/endgames/?drill=kr-k", label: "Rook mate drill" }],
  "endgame-pawn": [{ href: "/train/endgames/?drill=kp-outflank", label: "Pawn ending drills" }],
  opening: [{ href: "/learn/openings/", label: "Opening library" }],
  "first-openings": [{ href: "/learn/openings/", label: "Opening library" }, { href: "/train/openings/", label: "Opening trainer" }],
  traps: [{ href: "/learn/openings/", label: "Opening library" }],
};
for (const l of LESSONS) l.practice ??= PRACTICE[l.id];

export const lessonById = (id: string | null | undefined) => LESSONS.find(l => l.id === id);
export const lessonsInUnit = (unit: string) => LESSONS.filter(l => l.unit === unit);
export function nextLesson(id: string): Lesson | undefined {
  const i = LESSONS.findIndex(l => l.id === id);
  return i >= 0 ? LESSONS[i + 1] : undefined;
}

/** The FEN of a step's position. */
export function fenOf(p: Position): string {
  if ("fen" in p) return p.fen;
  const c = new Chess();
  for (const san of p.moves) c.move(san);
  return c.fen();
}

// ---- Star drills: one white piece on an otherwise empty board -------------------------------
const FILES = "abcdefgh";
const sq = (f: number, r: number) => `${FILES[f]}${r + 1}`;
const coords = (s: string): [number, number] => [s.charCodeAt(0) - 97, Number(s[1]) - 1];
const onBoard = (f: number, r: number) => f >= 0 && f < 8 && r >= 0 && r < 8;
const DIRS: Record<string, [number, number][]> = {
  R: [[1, 0], [-1, 0], [0, 1], [0, -1]],
  B: [[1, 1], [1, -1], [-1, 1], [-1, -1]],
  N: [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]],
};
DIRS.Q = [...DIRS.R, ...DIRS.B];
DIRS.K = DIRS.Q;

/** Squares a lone white piece can move to, with `board` holding the other pieces. */
export function pieceTargets(piece: PieceCode, from: string, board: Record<string, PieceCode>): { square: string; capture: boolean }[] {
  const [f, r] = coords(from);
  const kind = piece[1];
  const out: { square: string; capture: boolean }[] = [];
  const at = (s: string) => board[s];
  if (kind === "P") {
    const one = sq(f, r + 1);
    if (onBoard(f, r + 1) && !at(one)) {
      out.push({ square: one, capture: false });
      const two = sq(f, r + 2);
      if (r === 1 && !at(two)) out.push({ square: two, capture: false });
    }
    for (const df of [-1, 1]) if (onBoard(f + df, r + 1) && at(sq(f + df, r + 1))?.[0] === "b") out.push({ square: sq(f + df, r + 1), capture: true });
    return out;
  }
  const slides = kind === "R" || kind === "B" || kind === "Q";
  for (const [df, dr] of DIRS[kind]) {
    let x = f + df, y = r + dr;
    while (onBoard(x, y)) {
      const s = sq(x, y), occ = at(s);
      if (occ) { if (occ[0] === "b") out.push({ square: s, capture: true }); break; }
      out.push({ square: s, capture: false });
      if (!slides) break;
      x += df; y += dr;
    }
  }
  return out;
}

export interface DrillState { at: string; stars: string[]; enemies: Record<string, PieceCode>; guards: Record<string, PieceCode>; moves: number }
export const startDrill = (s: StarsStep): DrillState => ({ at: s.from, stars: [...s.stars], enemies: { ...(s.enemies ?? {}) }, guards: { ...(s.guards ?? {}) }, moves: 0 });
export const drillBoard = (s: StarsStep, d: DrillState): Record<string, PieceCode> => ({ ...(s.walls ?? {}), ...d.guards, ...d.enemies });
export const drillDone = (d: DrillState) => d.stars.length === 0 && Object.keys(d.enemies).length === 0;
export function drillTargets(s: StarsStep, d: DrillState) { return pieceTargets(s.piece, d.at, drillBoard(s, d)); }

/** Squares a black piece attacks, with `occupied` holding every occupied square. */
export function blackAttacks(piece: PieceCode, from: string, occupied: Set<string>): string[] {
  const [f, r] = coords(from);
  const kind = piece[1];
  if (kind === "P") return [[-1, -1], [1, -1]].filter(([df, dr]) => onBoard(f + df, r + dr)).map(([df, dr]) => sq(f + df, r + dr));
  const slides = kind === "R" || kind === "B" || kind === "Q";
  const out: string[] = [];
  for (const [df, dr] of DIRS[kind]) {
    let x = f + df, y = r + dr;
    while (onBoard(x, y)) {
      const s = sq(x, y);
      out.push(s);
      if (!slides || occupied.has(s)) break;
      x += df; y += dr;
    }
  }
  return out;
}
/** In a guarded drill, the black piece that could capture yours on `to`, or null if the square is safe. */
export function attackerOf(s: StarsStep, d: DrillState, to: string): string | null {
  if (!s.guards) return null;
  const black: Record<string, PieceCode> = { ...d.guards, ...d.enemies };
  delete black[to];
  const occupied = new Set([...Object.keys(s.walls ?? {}), ...Object.keys(black), to]);
  for (const [from, piece] of Object.entries(black)) if (blackAttacks(piece, from, occupied).includes(to)) return from;
  return null;
}
export function drillMove(s: StarsStep, d: DrillState, to: string): DrillState | null {
  if (!drillTargets(s, d).some(t => t.square === to) || attackerOf(s, d, to)) return null;
  const enemies = { ...d.enemies }, guards = { ...d.guards };
  delete enemies[to]; delete guards[to];
  return { at: to, stars: d.stars.filter(x => x !== to), enemies, guards, moves: d.moves + 1 };
}
/** Every square the black pieces attack (to draw them for a guarded drill). */
export function guardedSquares(s: StarsStep, d: DrillState): string[] {
  if (!s.guards) return [];
  const black: Record<string, PieceCode> = { ...d.guards, ...d.enemies };
  const occupied = new Set([...Object.keys(s.walls ?? {}), ...Object.keys(black), d.at]);
  return [...new Set(Object.entries(black).flatMap(([from, piece]) => blackAttacks(piece, from, occupied)))].filter(x => !black[x]);
}
/** FEN of the drill board (no kings: only for drawing). */
export function drillFen(s: StarsStep, d: DrillState): string {
  const all: Record<string, string> = { ...drillBoard(s, d), [d.at]: s.piece };
  const rows: string[] = [];
  for (let r = 7; r >= 0; r--) {
    let row = "", empty = 0;
    for (let f = 0; f < 8; f++) {
      const p = all[sq(f, r)];
      if (!p) { empty++; continue; }
      if (empty) { row += empty; empty = 0; }
      row += p[0] === "w" ? p[1] : p[1].toLowerCase();
    }
    rows.push(row + (empty ? empty : ""));
  }
  return `${rows.join("/")} w - - 0 1`;
}
/** Fewest moves to collect every star and capture every enemy, with the first move of one best route. */
export function drillPar(s: StarsStep, d: DrillState = startDrill(s)): { moves: number; next: string | null } | null {
  const key = (x: DrillState) => `${x.at}|${x.stars.slice().sort().join(",")}|${Object.keys(x.enemies).sort().join(",")}|${Object.keys(x.guards).sort().join(",")}`;
  const seen = new Set([key(d)]);
  let frontier: { state: DrillState; first: string | null }[] = [{ state: d, first: null }];
  for (let depth = 0; depth <= 40; depth++) {
    const next: typeof frontier = [];
    for (const { state, first } of frontier) {
      if (drillDone(state)) return { moves: depth, next: first };
      for (const t of drillTargets(s, state)) {
        const n = drillMove(s, state, t.square);
        if (!n) continue;
        const k = key(n);
        if (seen.has(k)) continue;
        seen.add(k);
        next.push({ state: n, first: first ?? t.square });
      }
    }
    frontier = next;
    if (!frontier.length) return null;
  }
  return null;
}

// ---- Move tasks ---------------------------------------------------------------------------
export const uciOf = (m: { from: string; to: string; promotion?: string }) => `${m.from}${m.to}${m.promotion ?? ""}`;
/** Whether a learner move meets a ply's goal. `after` is the position after the move. */
export function meetsPly(ply: Ply, uci: string, after: Chess): boolean {
  if (ply.mate) return after.isCheckmate();
  return !!ply.accept?.includes(uci);
}
/** A short reason a move doesn't do the job, for mate tasks. */
export function mateFeedback(after: Chess): string {
  if (after.isStalemate()) return "Stalemate! Black has no move but isn't in check, so that's a draw. Try again.";
  if (after.inCheck()) return "That's check, but the king can escape. Look for a check that covers every square.";
  return "That isn't check. Mate needs a check with no way out.";
}

// ---- Progress -------------------------------------------------------------------------------
export const LESSON_PROGRESS_KEY = storageKey("lessons-v1");
/** When a lesson was first finished, and its best star rating (0 = finished before stars existed). */
export interface LessonRecord { at: string; stars: number }
export type LessonProgress = Record<string, LessonRecord>;
function parseProgress(v: unknown): LessonProgress | null {
  if (!isRecord(v)) return null;
  const out: LessonProgress = {};
  for (const [id, r] of Object.entries(v)) {
    if (!lessonById(id)) continue;
    if (isIsoDate(r)) out[id] = { at: r as string, stars: 0 }; // the first format kept only the date
    else if (isRecord(r) && isIsoDate(r.at) && isCount(r.stars, 3)) out[id] = { at: r.at, stars: r.stars };
  }
  return out;
}
export const loadLessonProgress = (storage?: StorageAccess | null) => readJson(LESSON_PROGRESS_KEY, parseProgress, {}, storage);
/** Stars for a run: 3 with no mistakes or hints, 2 with up to two, otherwise 1. */
export const starsFor = (mistakes: number, hints: number): 1 | 2 | 3 => (mistakes + hints === 0 ? 3 : mistakes + hints <= 2 ? 2 : 1);
export function completeLesson(id: string, stars: number = 1, now = new Date(), storage?: StorageAccess | null): LessonProgress {
  const all = loadLessonProgress(storage);
  if (!lessonById(id)) return all;
  const prev = all[id];
  all[id] = { at: prev?.at ?? now.toISOString(), stars: Math.max(prev?.stars ?? 0, Math.min(3, Math.max(1, Math.round(stars)))) };
  writeJson(LESSON_PROGRESS_KEY, all, storage);
  clearResume(storage);
  logActivity(now, storage);
  return all;
}
export const totalStars = (p: LessonProgress) => Object.values(p).reduce((n, r) => n + r.stars, 0);

/** Where you left off in an unfinished lesson. */
export const LESSON_RESUME_KEY = storageKey("lesson-resume-v1");
export interface LessonResume { id: string; step: number; mistakes: number; hints: number }
function parseResume(v: unknown): LessonResume | null {
  if (!isRecord(v) || typeof v.id !== "string" || !isCount(v.step, 50) || !isCount(v.mistakes, 1000) || !isCount(v.hints, 1000)) return null;
  const l = lessonById(v.id);
  return l && v.step < l.steps.length ? { id: v.id, step: v.step, mistakes: v.mistakes, hints: v.hints } : null;
}
export const loadResume = (storage?: StorageAccess | null) => readJson<LessonResume | null>(LESSON_RESUME_KEY, parseResume, null, storage);
export const saveResume = (r: LessonResume, storage?: StorageAccess | null) => writeJson(LESSON_RESUME_KEY, r, storage);
export const clearResume = (storage?: StorageAccess | null) => writeJson(LESSON_RESUME_KEY, null, storage);
/** The first lesson not yet completed (or the first lesson when all are done). */
export function suggestedLesson(progress: LessonProgress): Lesson {
  return LESSONS.find(l => !progress[l.id]) ?? LESSONS[0];
}
