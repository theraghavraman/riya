// Puzzle themes we offer for practice. The ids are the tags used in the
// puzzle database (generic chess terms); labels and descriptions are ours.

export interface PuzzleTheme {
  id: string;
  label: string;
  description: string;
  group: ThemeGroup;
}

export type ThemeGroup = "Checkmates" | "Tactics" | "Endgames" | "Game phase";

export const THEME_GROUPS: ThemeGroup[] = ["Checkmates", "Tactics", "Endgames", "Game phase"];

export const PUZZLE_THEMES: PuzzleTheme[] = [
  { id: "mateIn1", label: "Mate in 1", description: "Find the move that ends the game at once.", group: "Checkmates" },
  { id: "mateIn2", label: "Mate in 2", description: "Force checkmate in two moves.", group: "Checkmates" },
  { id: "mateIn3", label: "Mate in 3", description: "Force checkmate in three moves.", group: "Checkmates" },
  { id: "mateIn4", label: "Mate in 4", description: "Long forcing sequences that end in mate.", group: "Checkmates" },
  { id: "mateIn5", label: "Mate in 5 or more", description: "Calculate a longer forced checkmate.", group: "Checkmates" },
  { id: "backRankMate", label: "Back-rank mate", description: "The king is trapped behind its own pawns.", group: "Checkmates" },
  { id: "smotheredMate", label: "Smothered mate", description: "A knight mates a king boxed in by its own pieces.", group: "Checkmates" },

  { id: "fork", label: "Fork", description: "One piece attacks two targets at the same time.", group: "Tactics" },
  { id: "pin", label: "Pin", description: "A piece can't move without exposing something more valuable.", group: "Tactics" },
  { id: "skewer", label: "Skewer", description: "Attack a valuable piece so the one behind it falls.", group: "Tactics" },
  { id: "discoveredAttack", label: "Discovered attack", description: "Move one piece to unleash an attack by another.", group: "Tactics" },
  { id: "doubleCheck", label: "Double check", description: "Check with two pieces at once; only the king can move.", group: "Tactics" },
  { id: "sacrifice", label: "Sacrifice", description: "Give up material for something bigger.", group: "Tactics" },
  { id: "deflection", label: "Deflection", description: "Pull a defender away from its duty.", group: "Tactics" },
  { id: "attraction", label: "Attraction", description: "Lure a piece onto a square where it can be hit.", group: "Tactics" },
  { id: "hangingPiece", label: "Hanging piece", description: "Spot an undefended piece and take it.", group: "Tactics" },
  { id: "trappedPiece", label: "Trapped piece", description: "Attack a piece that has nowhere to go.", group: "Tactics" },
  { id: "capturingDefender", label: "Remove the defender", description: "Capture the piece holding the position together.", group: "Tactics" },
  { id: "intermezzo", label: "In-between move", description: "Insert a stronger move before the expected one.", group: "Tactics" },
  { id: "quietMove", label: "Quiet move", description: "No check, no capture, yet decisive.", group: "Tactics" },
  { id: "defensiveMove", label: "Defence", description: "Find the move that saves the position.", group: "Tactics" },
  { id: "kingsideAttack", label: "Kingside attack", description: "Break through towards a castled king.", group: "Tactics" },

  { id: "endgame", label: "Any endgame", description: "Technique with few pieces left.", group: "Endgames" },
  { id: "pawnEndgame", label: "Pawn endgames", description: "Kings and pawns only.", group: "Endgames" },
  { id: "rookEndgame", label: "Rook endgames", description: "The most common endgame in practice.", group: "Endgames" },
  { id: "promotion", label: "Promotion", description: "Push a pawn all the way.", group: "Endgames" },
  { id: "zugzwang", label: "Zugzwang", description: "Make the opponent move into trouble.", group: "Endgames" },

  { id: "opening", label: "Opening", description: "Tactics in the first moves of the game.", group: "Game phase" },
  { id: "middlegame", label: "Middlegame", description: "Tactics with most pieces still on the board.", group: "Game phase" },
  { id: "oneMove", label: "One-movers", description: "The whole solution is a single move.", group: "Game phase" },
  { id: "long", label: "Three-move puzzles", description: "Find a three-move solution.", group: "Game phase" },
  { id: "veryLong", label: "Long puzzles", description: "Calculate a longer solution.", group: "Game phase" },
];

export const THEME_BY_ID = new Map(PUZZLE_THEMES.map((t) => [t.id, t]));

export function themeLabel(id: string): string {
  return THEME_BY_ID.get(id)?.label ?? id.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase());
}

/**
 * The main motif of a puzzle, used by the importer to spread its picks evenly
 * across ideas. Checked in priority order; the first match wins.
 */
const MOTIF_PRIORITY = [
  "mateIn1", "mateIn2", "mateIn3", "mateIn4", "mateIn5",
  "smotheredMate", "backRankMate",
  "doubleCheck", "skewer", "pin", "fork", "discoveredAttack",
  "deflection", "attraction", "capturingDefender", "intermezzo", "trappedPiece",
  "sacrifice", "quietMove", "defensiveMove", "zugzwang", "promotion",
  "hangingPiece", "pawnEndgame", "rookEndgame", "endgame", "kingsideAttack",
];

export function motifOf(themes: string[]): string {
  const set = new Set(themes);
  return MOTIF_PRIORITY.find((t) => set.has(t)) ?? "other";
}
