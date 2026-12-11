// Learn: every lesson position is valid, every answer is legal and does what the lesson says,
// every star drill can be finished, and progress is stored safely.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Chess } from "chess.js";
import {
  attackerOf, clearResume, completeLesson, drillDone, drillFen, drillMove, drillPar, drillTargets, fenOf, guardedSquares, LESSON_PROGRESS_KEY, lessonById, LESSONS, lessonsInUnit,
  loadLessonProgress, loadResume, mateFeedback, meetsPly, nextLesson, pieceTargets, saveResume, starsFor, startDrill, suggestedLesson, totalStars, uciOf, UNITS, type MoveStep, type PlayStep, type StarsStep,
} from "../src/lib/lessons";
import { computeAchievements } from "../src/lib/achievements";

function memory() { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } }; }
const SQUARE = /^[a-h][1-8]$/;
const hasKings = (fen: string) => /K/.test(fen.split(" ")[0]) && /k/.test(fen.split(" ")[0]);
function placementOk(fen: string) {
  const rows = fen.split(" ")[0].split("/");
  assert.equal(rows.length, 8, fen);
  for (const r of rows) assert.equal([...r].reduce((n, ch) => n + (/\d/.test(ch) ? Number(ch) : /[pnbrqkPNBRQK]/.test(ch) ? 1 : NaN), 0), 8, fen);
}
const play = (c: Chess, uci: string) => c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });

test("structure: unique ids, every unit has lessons, steps are well formed", () => {
  assert.equal(LESSONS.length, 24);
  assert.deepEqual(UNITS.map(u => u.id), ["basics", "rules", "tactics", "endgames", "playing"]);
  // Lessons run unit by unit, so "next lesson" follows the course.
  assert.deepEqual(LESSONS.map(l => l.unit), UNITS.flatMap(u => lessonsInUnit(u.id).map(l => l.unit)));
  for (const l of LESSONS) for (const link of l.practice ?? []) assert.match(link.href, /^\/(puzzles\/themes\/\?theme=[a-zA-Z0-9]+|train\/[a-z]+\/(\?drill=[a-z-]+)?|learn\/openings\/)$/, link.href);
  assert.equal(new Set(LESSONS.map(l => l.id)).size, LESSONS.length);
  for (const u of UNITS) assert.ok(lessonsInUnit(u.id).length >= 2, u.id);
  for (const l of LESSONS) {
    assert.ok(UNITS.some(u => u.id === l.unit), l.id);
    assert.ok(l.steps.length >= 3, `${l.id} has enough steps`);
    assert.ok(l.steps.some(s => s.kind !== "info") || l.id === "tour", `${l.id} has something to do`);
    for (const s of l.steps) {
      assert.ok(s.text.length > 10, `${l.id}: text`);
      assert.equal((s.text.match(/\*\*/g) ?? []).length % 2, 0, `${l.id}: balanced bold markers`);
    }
  }
  assert.equal(nextLesson("board")?.id, "rook");
  assert.equal(nextLesson(LESSONS[LESSONS.length - 1].id), undefined);
  assert.equal(lessonById("nope"), undefined);
});

test("every position is valid; positions with both kings pass chess.js", () => {
  for (const l of LESSONS) for (const s of l.steps) {
    if (!("position" in s) || !s.position) continue;
    const fen = fenOf(s.position);
    placementOk(fen);
    if (hasKings(fen)) assert.doesNotThrow(() => new Chess(fen), `${l.id}: ${fen}`);
    for (const a of ("arrows" in s ? s.arrows ?? [] : [])) { assert.match(a.from, SQUARE); assert.match(a.to, SQUARE); }
    for (const sq of Object.keys(("marks" in s ? s.marks : undefined) ?? {})) assert.match(sq, SQUARE);
  }
});

test("move tasks: answers are legal, replies are legal, wrong-move notes are for real wrong moves", () => {
  let tasks = 0;
  for (const l of LESSONS) for (const s of l.steps) {
    if (s.kind !== "move") continue;
    tasks++;
    const step = s as MoveStep;
    const start = new Chess(fenOf(step.position));
    assert.ok(!start.isGameOver(), `${l.id}: playable`);
    // Walk every accepted branch.
    const walk = (c: Chess, i: number) => {
      if (i >= step.line.length) return;
      const ply = step.line[i];
      const legal = c.moves({ verbose: true }).map(uciOf);
      let candidates: string[];
      if (ply.mate) {
        candidates = legal.filter(u => { const x = new Chess(c.fen()); play(x, u); return x.isCheckmate(); });
        assert.ok(candidates.length >= 1, `${l.id}: a mate exists`);
      } else {
        candidates = ply.accept ?? [];
        assert.ok(candidates.length >= 1, `${l.id}: has answers`);
        for (const u of candidates) assert.ok(legal.includes(u), `${l.id}: ${u} is legal in ${c.fen()}`);
      }
      for (const u of candidates) {
        const x = new Chess(c.fen()); play(x, u);
        assert.ok(meetsPly(ply, u, x), `${l.id}: ${u} meets the goal`);
        if (ply.reply) {
          assert.ok(i < step.line.length - 1, `${l.id}: a reply needs a following move`);
          assert.ok(x.moves({ verbose: true }).map(uciOf).includes(ply.reply), `${l.id}: reply ${ply.reply} legal after ${u}`);
          play(x, ply.reply);
          walk(x, i + 1);
        } else assert.equal(i, step.line.length - 1, `${l.id}: only the last ply has no reply`);
      }
    };
    walk(new Chess(start.fen()), 0);
    for (const u of Object.keys(step.wrong ?? {})) {
      assert.ok(start.moves({ verbose: true }).map(uciOf).includes(u), `${l.id}: wrong note for legal ${u}`);
      const x = new Chess(start.fen()); play(x, u);
      assert.ok(!meetsPly(step.line[0], u, x), `${l.id}: ${u} is really wrong`);
    }
    assert.ok(step.hint && step.success, `${l.id}: hint and success text`);
  }
  assert.ok(tasks >= 30, `${tasks} move tasks`);
});

test("the chess in the lessons says what it claims", () => {
  const pos = (id: string, i: number) => new Chess(fenOf((lessonById(id)!.steps[i] as { position: { fen: string } }).position));
  // Check: the three escapes each have exactly the intended answers.
  const check = lessonById("check")!.steps;
  for (const i of [1, 2, 3]) {
    const c = pos("check", i);
    assert.ok(c.inCheck(), `check step ${i} starts in check`);
    assert.deepEqual(c.moves({ verbose: true }).map(uciOf).sort(), [...(check[i] as MoveStep).line[0].accept!].sort(), `check step ${i}: the answers are exactly the legal moves`);
  }
  // Checkmate and stalemate examples.
  assert.ok(pos("mate", 0).isCheckmate());
  assert.ok(pos("mate", 2).isStalemate());
  assert.ok(pos("mate", 3).isStalemate());
  assert.ok(pos("mate", 4).isCheckmate());
  // Values: the a6 bishop really is unprotected, the d7 knight protected.
  const v = pos("values", 2);
  const attackers = (c: Chess, sq: string, by: "w" | "b") => c.attackers(sq as never, by);
  assert.equal(attackers(v, "a6", "b").length, 0);
  assert.ok(attackers(v, "d7", "b").length > 0);
  // Pins: after Bb5 the c6 knight can't move.
  const p = pos("pins", 1); p.move("Bb5");
  assert.equal(p.moves({ square: "c6" as never }).length, 0);
  // Forks: after Nc7+ the knight attacks the king and the rook.
  const f = pos("forks", 1); f.move("Nc7+");
  assert.ok(f.inCheck()); assert.ok(attackers(f, "a8", "w").length > 0);
  // Pawn fork attacks both pieces.
  const pf = pos("forks", 2); pf.move("d5");
  assert.ok(attackers(pf, "c6", "w").length && attackers(pf, "e6", "w").length);
  // En passant is available.
  assert.ok(pos("special", 5).moves({ verbose: true }).some(m => m.flags.includes("e") && m.to === "d6"));
  // Discovered attack and double check.
  const dc = pos("discovered", 3); dc.move("Nf7+");
  assert.equal(dc.attackers("h8" as never, "w").length, 2, "double check");
  assert.deepEqual(dc.moves(), ["Kg8"], "only the king can move");
  assert.ok(pos("discovered", 2).inCheck(), "the double-check picture is check");
  // Removing the defender: the bishop has exactly one defender, the knight.
  assert.deepEqual(pos("defender", 1).attackers("d5" as never, "b"), ["f6"]);
  // Safe squares: the d5 knight is defended, the g4 bishop isn't.
  const sf = pos("safe", 2);
  assert.ok(sf.attackers("d5" as never, "b").length > 0); assert.equal(sf.attackers("g4" as never, "b").length, 0);
  // Endgame pictures.
  assert.ok(new Chess(fenOf((lessonById("endgame-queen")!.steps[1] as { position: { fen: string } }).position)).isCheckmate());
  // Opening traps: every accepted defence stops the mate; the wrong knight move allows it.
  const scholar = lessonById("traps")!.steps[2] as MoveStep;
  const mateIn1 = (c: Chess) => c.moves().some(m => { const x = new Chess(c.fen()); x.move(m); return x.isCheckmate(); });
  for (const u of scholar.line[0].accept!) { const c = new Chess(fenOf(scholar.position)); play(c, u); assert.ok(!mateIn1(c), `${u} stops Qxf7#`); }
  const bad = new Chess(fenOf(scholar.position)); play(bad, "g8f6"); assert.ok(mateIn1(bad));
  // Mate feedback distinguishes stalemate and plain checks.
  const st = new Chess("7k/Q7/6K1/8/8/8/8/8 w - - 0 1"); st.move("Qf7");
  assert.match(mateFeedback(st), /Stalemate/);
  const ch = new Chess("7k/Q7/6K1/8/8/8/8/8 w - - 0 1"); ch.move("Qa1+");
  assert.match(mateFeedback(ch), /check, but/);
});

test("quizzes have exactly one right answer", () => {
  for (const l of LESSONS) for (const s of l.steps) if (s.kind === "quiz") {
    assert.equal(s.choices.filter(c => c.correct).length, 1, l.id);
    assert.equal(new Set(s.choices.map(c => c.label)).size, s.choices.length, l.id);
    for (const c of s.choices) assert.ok(c.why.length > 5, l.id);
  }
});

test("find steps name real squares", () => {
  for (const l of LESSONS) for (const s of l.steps) if (s.kind === "find") for (const p of s.prompts) { assert.match(p.square, SQUARE); assert.ok(p.prompt.includes(p.square), p.prompt); }
});

test("piece movement for drills", () => {
  const t = (p: Parameters<typeof pieceTargets>[0], from: string, board = {}) => pieceTargets(p, from, board).map(x => x.square).sort();
  assert.equal(t("wR", "a1").length, 14);
  assert.equal(t("wB", "d4").length, 13);
  assert.equal(t("wQ", "d4").length, 27);
  assert.equal(t("wK", "a1").length, 3);
  assert.deepEqual(t("wN", "b1"), ["a3", "c3", "d2"]);
  assert.deepEqual(t("wP", "e2"), ["e3", "e4"]);
  assert.deepEqual(t("wP", "e3"), ["e4"]);
  assert.deepEqual(t("wP", "e2", { e3: "bN" }), []);
  assert.deepEqual(t("wP", "e2", { d3: "bN", f3: "wP" }), ["d3", "e3", "e4"]);
  // Sliders stop at pieces: capture enemies, not friends.
  assert.deepEqual(t("wR", "a1", { a3: "bP", c1: "wP" }), ["a2", "a3", "b1"]);
  // Knights jump.
  assert.deepEqual(t("wN", "b1", { a2: "wP", b2: "wP", c2: "wP", d2: "wP" }), ["a3", "c3"]);
});

test("every star drill can be finished, and the par is right", () => {
  let drills = 0;
  for (const l of LESSONS) for (const s of l.steps) {
    if (s.kind !== "stars") continue;
    drills++;
    const step = s as StarsStep;
    const occupied = new Set([...Object.keys(step.walls ?? {}), ...Object.keys(step.enemies ?? {}), step.from]);
    for (const st of step.stars) assert.ok(!occupied.has(st), `${l.id}: star ${st} on an empty square`);
    assert.ok(step.stars.length + Object.keys(step.enemies ?? {}).length > 0, l.id);
    for (const e of Object.values(step.enemies ?? {})) assert.equal(e[0], "b");
    for (const w of Object.values(step.walls ?? {})) assert.equal(w[0], "w");
    const par = drillPar(step);
    assert.ok(par && par.moves >= 1 && par.moves <= 8, `${l.id}: par ${par?.moves}`);
    for (const g of Object.values(step.guards ?? {})) assert.equal(g[0], "b");
    // Follow the hint route to the end: it finishes in exactly par moves.
    let d = startDrill(step);
    for (let i = 0; i < par!.moves; i++) { const h = drillPar(step, d)!; d = drillMove(step, d, h.next!)!; assert.ok(d); }
    assert.ok(drillDone(d), `${l.id}: hint route completes`);
    placementOk(drillFen(step, startDrill(step)));
  }
  assert.ok(drills >= 11, `${drills} drills`);
  // Illegal drill moves are refused; captures remove the enemy; stars are collected.
  const rook = lessonById("rook")!.steps[2] as StarsStep;
  let d = startDrill(rook);
  assert.equal(drillMove(rook, d, "g2"), null);
  assert.equal(drillTargets(rook, d).some(t => t.square === "h7"), false, "can't pass through h6");
  d = drillMove(rook, d, "h6")!;
  assert.equal(d.enemies.h6, undefined); assert.equal(d.moves, 1);
  assert.equal(drillFen(rook, startDrill(rook)).split(" ")[0], "8/8/2n4p/8/8/8/2b5/7R");
});

test("play steps start from a legal position with the learner to move and a sensible limit", () => {
  let n = 0;
  for (const l of LESSONS) for (const s of l.steps) if (s.kind === "play") {
    n++;
    const p = s as PlayStep, c = new Chess(fenOf(p.position));
    assert.ok(!c.isGameOver() && !c.inCheck(), l.id);
    assert.ok(p.par >= 1 && p.limit > p.par, l.id);
    assert.ok(p.tip.length > 10, l.id);
    if (p.goal === "promote") assert.ok(c.board().flat().some(x => x?.type === "p" && x.color === c.turn()), `${l.id}: a pawn to promote`);
  }
  assert.ok(n >= 4, `${n} play steps`);
});

test("guarded drills: attacked squares are refused, the safe route is longer, stars are safe", () => {
  const safe = lessonById("safe")!.steps[1] as StarsStep;
  const d = startDrill(safe);
  const danger = guardedSquares(safe, d);
  for (const st of safe.stars) assert.ok(!danger.includes(st), "stars are on safe squares");
  assert.equal(attackerOf(safe, d, "g1"), "e3", "the bishop guards g1");
  assert.equal(drillMove(safe, d, "g1"), null, "stopping on an attacked square is refused");
  assert.ok(drillTargets(safe, d).some(t => t.square === "g1"), "but the rook could geometrically go there");
  const par = drillPar(safe)!.moves;
  const blocking = drillPar({ ...safe, guards: undefined, walls: { c6: "wP", e3: "wP" } })!.moves;
  assert.ok(par > blocking, `safety costs a move: ${par} vs ${blocking}`);
  // The danger squares drawn in the explanation are the drill's danger squares.
  const info = lessonById("safe")!.steps[0];
  assert.deepEqual(Object.keys((info as { marks: Record<string, string> }).marks).sort(), [...danger].sort());
});

test("progress: saved once, validated, and drives the next suggestion and achievements", () => {
  const s = memory();
  assert.deepEqual(loadLessonProgress(s), {});
  assert.equal(suggestedLesson({}).id, "board");
  const first = completeLesson("board", 2, new Date("2026-12-01T10:00:00Z"), s);
  assert.deepEqual(first.board, { at: "2026-12-01T10:00:00.000Z", stars: 2 });
  completeLesson("board", 1, new Date("2026-12-05T10:00:00Z"), s);
  assert.deepEqual(loadLessonProgress(s).board, { at: "2026-12-01T10:00:00.000Z", stars: 2 }, "first date and best stars kept");
  completeLesson("board", 3, new Date("2026-12-06T10:00:00Z"), s);
  assert.equal(loadLessonProgress(s).board.stars, 3);
  completeLesson("not-a-lesson", 3, new Date(), s);
  assert.deepEqual(Object.keys(loadLessonProgress(s)), ["board"]);
  assert.equal(suggestedLesson(loadLessonProgress(s)).id, "rook");
  // The first format (a date per lesson) still loads, as finished without stars.
  s.setItem(LESSON_PROGRESS_KEY, JSON.stringify({ rook: "2026-12-02T00:00:00Z", fake: "2026-12-02T00:00:00Z", queen: "yesterday", bishop: { at: "2026-12-02T00:00:00Z", stars: 9 } }));
  assert.deepEqual(loadLessonProgress(s), { rook: { at: "2026-12-02T00:00:00Z", stars: 0 } });
  assert.equal(totalStars({ a: { at: "x", stars: 3 }, b: { at: "x", stars: 1 } }), 4);
  assert.equal(starsFor(0, 0), 3); assert.equal(starsFor(1, 1), 2); assert.equal(starsFor(2, 1), 1);
  // Resume where you left off; finishing clears it.
  saveResume({ id: "queen", step: 2, mistakes: 1, hints: 0 }, s);
  assert.deepEqual(loadResume(s), { id: "queen", step: 2, mistakes: 1, hints: 0 });
  saveResume({ id: "queen", step: 99, mistakes: 0, hints: 0 }, s);
  assert.equal(loadResume(s), null, "a step past the end is ignored");
  saveResume({ id: "queen", step: 1, mistakes: 0, hints: 0 }, s);
  completeLesson("queen", 3, new Date(), s);
  assert.equal(loadResume(s), null);
  clearResume(s);
  const all = Object.fromEntries(LESSONS.map(l => [l.id, { at: "2026-12-02T00:00:00Z", stars: 3 }]));
  assert.equal(suggestedLesson(all).id, "board");
  const base = { games: [], friendGames: 0, puzzles: null, coordinates: [], openings: {}, endgames: {} };
  const ach = (n: number) => computeAchievements({ ...base, lessons: n });
  assert.equal(ach(0).find(a => a.id === "lesson-1")!.earned, false);
  assert.equal(ach(1).find(a => a.id === "lesson-1")!.earned, true);
  assert.equal(ach(LESSONS.length - 1).find(a => a.id === "lessons-all")!.earned, false);
  assert.equal(ach(LESSONS.length).find(a => a.id === "lessons-all")!.earned, true);
});
