// Ten original bot characters. Ratings are approximate targets, not measured Elo.
//
// How strength is controlled:
//  - Levels 1–4 ("casual"): Stockfish "Skill Level", a shallow search depth, and our
//    own chance of picking a weaker candidate move or an outright random move.
//  - Levels 5–9 ("limited"): UCI_LimitStrength + UCI_Elo (Stockfish supports 1320+).
//  - Level 10 ("full"): no limits, longest think time.

export type BotStrategy =
  | {
      kind: "casual";
      skillLevel: number;
      depth: number;
      multiPv: number;
      /** Chance of playing a uniformly random legal move. */
      randomMoveChance: number;
      /** Chance of picking among the top candidates with a softmax instead of the engine's choice. */
      weakPickChance: number;
      /** Softmax temperature in centipawns; higher = more willing to choose worse moves. */
      temperatureCp: number;
    }
  | { kind: "limited"; elo: number; movetimeMs: number }
  | { kind: "full"; movetimeMs: number };

export interface BotLines {
  greet: string[];
  win: string[];
  lose: string[];
  draw: string[];
  acceptDraw: string[];
  declineDraw: string[];
}

export interface Bot {
  id: string;
  level: number;
  name: string;
  rating: number;
  /** Avatar disc colour (the character itself is drawn in components/bots/BotAvatar.tsx). */
  color: string;
  tagline: string;
  bio: string;
  strategy: BotStrategy;
  /**
   * Minimum and maximum "human" pause before a reply, in ms. The engine search runs
   * during the pause, so this is the shortest time a reply can take, not extra time.
   */
  thinkMs: [number, number];
  /** Accepts a draw offer when its own evaluation (centipawns, its point of view) is at or below this. */
  drawAcceptCp: number;
  lines: BotLines;
}

export const BOTS: Bot[] = [
  {
    id: "tumble",
    level: 1,
    name: "Tumble",
    rating: 400,
    color: "#f3d36b",
    tagline: "Just hatched, already playing.",
    bio: "Tumble knows how every piece moves, most of the time. Leaves things hanging and is delighted by any capture, theirs or yours.",
    strategy: { kind: "casual", skillLevel: 0, depth: 2, multiPv: 10, randomMoveChance: 0.4, weakPickChance: 0.5, temperatureCp: 450 },
    thinkMs: [300, 700],
    drawAcceptCp: 250,
    lines: {
      greet: ["Hi! I'm Tumble. Which one is the horsey again?", "Ooh, a game! I'll try my very best."],
      win: ["I won?! Wait till I tell everyone!", "Did I do that? I did that!"],
      lose: ["Good game! You're really good at this.", "That was fun. Again, again!"],
      draw: ["Nobody won? That's okay, everybody's happy."],
      acceptDraw: ["Sure! Sharing is nice."],
      declineDraw: ["No thanks, I'm having too much fun!"],
    },
  },
  {
    id: "mossy",
    level: 2,
    name: "Mossy",
    rating: 700,
    color: "#9cc58a",
    tagline: "Slow and steady. Mostly slow.",
    bio: "A patient tortoise who likes to push pawns and think about lunch. Spots one-move threats but rarely two.",
    strategy: { kind: "casual", skillLevel: 1, depth: 4, multiPv: 8, randomMoveChance: 0.2, weakPickChance: 0.5, temperatureCp: 260 },
    thinkMs: [350, 800],
    drawAcceptCp: 180,
    lines: {
      greet: ["Hello there. No rush. Take all the time you need.", "Let's have a nice, calm game."],
      win: ["Slow and steady, you see.", "Well, look at that."],
      lose: ["Ah. I was still thinking about move twelve.", "Well played. I'll get you next season."],
      draw: ["A peaceful result. I like peaceful results."],
      acceptDraw: ["A draw sounds lovely."],
      declineDraw: ["Let's keep going a while. I'm comfortable."],
    },
  },
  {
    id: "fennick",
    level: 3,
    name: "Fennick",
    rating: 1000,
    color: "#ef9a5b",
    tagline: "Sets traps, sometimes falls in them.",
    bio: "A sly fox who loves forks and quick checkmates. Grabs every pawn you offer, even the poisoned ones.",
    strategy: { kind: "casual", skillLevel: 3, depth: 5, multiPv: 6, randomMoveChance: 0.1, weakPickChance: 0.45, temperatureCp: 150 },
    thinkMs: [300, 700],
    drawAcceptCp: 100,
    lines: {
      greet: ["Watch your knights. I'm hungry.", "Let's see if you spot my little surprise."],
      win: ["Snap! The trap works every time.", "Too clever for you today."],
      lose: ["Hmph. I was setting up something clever.", "You saw through it. Nicely done."],
      draw: ["A draw. I'll take my tricks elsewhere."],
      acceptDraw: ["Fine, fine. Call it even."],
      declineDraw: ["A draw? But I've got plans!"],
    },
  },
  {
    id: "ottoline",
    level: 4,
    name: "Ottoline",
    rating: 1300,
    color: "#a88b74",
    tagline: "Knows her openings by heart.",
    bio: "A tidy otter with a well-organised repertoire. Very comfortable in the opening, less so when the board gets messy.",
    strategy: { kind: "casual", skillLevel: 6, depth: 7, multiPv: 4, randomMoveChance: 0.03, weakPickChance: 0.35, temperatureCp: 70 },
    thinkMs: [300, 650],
    drawAcceptCp: 40,
    lines: {
      greet: ["I've prepared for this. Let's begin.", "Good luck. Mind your development."],
      win: ["Everything in its proper place.", "A well-organised win, I think."],
      lose: ["My notes didn't cover that. Well played.", "I'll be revising that line tonight."],
      draw: ["Balanced, like a good opening."],
      acceptDraw: ["That seems fair to me."],
      declineDraw: ["I think there's still play in this position."],
    },
  },
  {
    id: "bastion",
    level: 5,
    name: "Bastion",
    rating: 1500,
    color: "#7d93b5",
    tagline: "Defends first, asks questions later.",
    bio: "A careful defender who keeps the king safe and the pawns connected. Hard to break, but slow to attack.",
    strategy: { kind: "limited", elo: 1500, movetimeMs: 700 },
    thinkMs: [300, 650],
    drawAcceptCp: 20,
    lines: {
      greet: ["My walls are ready. Show me what you've got.", "Let's see if you can get through."],
      win: ["The walls held.", "Defence wins games too."],
      lose: ["You found the crack. Respect.", "A breach! Well played."],
      draw: ["Neither side gave an inch."],
      acceptDraw: ["Agreed. A solid result."],
      declineDraw: ["Not yet. I'm still holding firm."],
    },
  },
  {
    id: "saffron",
    level: 6,
    name: "Saffron",
    rating: 1700,
    color: "#e0664e",
    tagline: "Gambits for breakfast.",
    bio: "Plays for the attack from move one. Sacrifices material for initiative and sometimes overcooks it.",
    strategy: { kind: "limited", elo: 1700, movetimeMs: 800 },
    thinkMs: [250, 600],
    drawAcceptCp: 0,
    lines: {
      greet: ["Hope you like it spicy.", "I'm coming for your king. Fair warning."],
      win: ["Too hot to handle!", "The attack lands. Delicious."],
      lose: ["Burned by my own fire. Good defence.", "Okay, that one cooled me down."],
      draw: ["All that heat and no result."],
      acceptDraw: ["Fine, we'll call it a tie."],
      declineDraw: ["Draw? I've barely started cooking."],
    },
  },
  {
    id: "kestrel",
    level: 7,
    name: "Kestrel",
    rating: 1900,
    color: "#c49a52",
    tagline: "Hovers, waits, strikes.",
    bio: "A sharp tactician who sees combinations a few moves deep. Patient until the moment it isn't.",
    strategy: { kind: "limited", elo: 1900, movetimeMs: 900 },
    thinkMs: [250, 550],
    drawAcceptCp: 0,
    lines: {
      greet: ["I see the whole board from up here.", "Let's play."],
      win: ["Spotted it from a mile away.", "One clean strike."],
      lose: ["You were quicker. Well flown.", "I missed that one. Impressive."],
      draw: ["We circled each other all game."],
      acceptDraw: ["A fair result. Agreed."],
      declineDraw: ["I'm still looking for an opening."],
    },
  },
  {
    id: "obsidian",
    level: 8,
    name: "Obsidian",
    rating: 2200,
    color: "#5b6170",
    tagline: "Cold, precise, unhurried.",
    bio: "Plays like a stone wall with a plan. Converts small advantages without fuss and rarely blunders.",
    strategy: { kind: "limited", elo: 2200, movetimeMs: 1100 },
    thinkMs: [200, 500],
    drawAcceptCp: -20,
    lines: {
      greet: ["Begin when ready.", "Precision decides. Let's see yours."],
      win: ["As calculated.", "Small advantages add up."],
      lose: ["An accurate game. You earned it.", "Noted. Well played."],
      draw: ["Equal. As the position demanded."],
      acceptDraw: ["The position is level. Agreed."],
      declineDraw: ["Declined. The position still holds chances."],
    },
  },
  {
    id: "vesper",
    level: 9,
    name: "Vesper",
    rating: 2500,
    color: "#6b5fa8",
    tagline: "Grinds endgames into the night.",
    bio: "A deep, patient player who is happiest with few pieces left on the board. Squeezes the life out of equal positions.",
    strategy: { kind: "limited", elo: 2500, movetimeMs: 1300 },
    thinkMs: [200, 450],
    drawAcceptCp: -40,
    lines: {
      greet: ["Long games are the best games.", "Shall we play into the evening?"],
      win: ["The endgame always tells the truth.", "Slowly, then all at once."],
      lose: ["A rare night. You played beautifully.", "Well done. Truly."],
      draw: ["A quiet ending under the stars."],
      acceptDraw: ["Yes, let's rest here."],
      declineDraw: ["The night is young. Let's play on."],
    },
  },
  {
    id: "zenith",
    level: 10,
    name: "Zenith",
    rating: 3000,
    color: "#2f6fb0",
    tagline: "The engine with the skill limiter off.",
    bio: "Unrestricted skill on the lightweight Stockfish build. Beating it is very hard; drawing it is an achievement.",
    strategy: { kind: "full", movetimeMs: 1600 },
    thinkMs: [150, 400],
    drawAcceptCp: -60,
    lines: {
      greet: ["Full strength. No handicap.", "Ready when you are."],
      win: ["Result as expected.", "Checkmate is a calculation."],
      lose: ["Remarkable. Please save this game.", "You beat full strength. That's rare."],
      draw: ["A draw against full strength is a fine result."],
      acceptDraw: ["The position is a draw. Accepted."],
      declineDraw: ["Declined. There is still play."],
    },
  },
];

export function getBot(id: string | null | undefined): Bot | undefined {
  return BOTS.find((b) => b.id === id);
}

export function pickLine(lines: string[]): string {
  return lines[Math.floor(Math.random() * lines.length)] ?? "";
}
