"use client";
// The Learn section: the lesson list, and the lesson player (chosen with ?lesson=<id>).
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { pieceSet } from "@/components/board/pieceSets";
import { Board, type BoardProps } from "@/components/board/Board";
import { usePreferences } from "@/hooks/usePreferences";
import {
  clearResume, completeLesson, lessonById, LESSONS, lessonsInUnit, loadLessonProgress, loadResume, nextLesson, saveResume, starsFor,
  suggestedLesson, totalStars, UNITS, type Lesson, type LessonProgress, type LessonResume,
} from "@/lib/lessons";
import { OPENING_TOTAL } from "@/data/openingCount";
import { notify } from "@/lib/notifications";
import { BASE_PATH } from "@/lib/sitePaths";
import { TRAINING_EVENT } from "@/lib/trainingStore";
import { LearnNav } from "./LearnNav";
import { BoardSlotContext, FindView, InfoView, MoveView, PlayView, QuizView, StarsView, stepHasBoard, type BoardSlot, type FrameProps, type Tracker } from "./LessonSteps";

const EMPTY_FEN = "8/8/8/8/8/8/8/8 w - - 0 1";
const lessonHref = (id: string | null) => `${BASE_PATH}/learn/${id ? `?lesson=${id}` : ""}`;
const MAX_STARS = LESSONS.length * 3;

function PieceIcon({ code, className = "size-10" }: { code: string; className?: string }) {
  const prefs = usePreferences();
  const render = pieceSet(prefs.pieces)[code];
  return <span aria-hidden="true" className={`block shrink-0 ${className}`}>{render?.()}</span>;
}

export function Stars({ n, className = "" }: { n: number; className?: string }) {
  return (
    <span className={`inline-flex gap-0.5 ${className}`} role="img" aria-label={`${n} of 3 stars`}>
      {[1, 2, 3].map(i => <span key={i} aria-hidden="true" className={i <= n ? "text-brass" : "text-line"}>★</span>)}
    </span>
  );
}

export function Learn() {
  const [lessonId, setLessonId] = useState<string | null>(null);
  const [progress, setProgress] = useState<LessonProgress | null>(null);
  const [resume, setResume] = useState<LessonResume | null>(null);

  useEffect(() => {
    const sync = () => { const id = new URLSearchParams(window.location.search).get("lesson"); setLessonId(lessonById(id) ? id : null); };
    const refresh = () => { setProgress(loadLessonProgress()); setResume(loadResume()); };
    sync(); refresh();
    window.addEventListener("popstate", sync);
    window.addEventListener(TRAINING_EVENT, refresh);
    return () => { window.removeEventListener("popstate", sync); window.removeEventListener(TRAINING_EVENT, refresh); };
  }, []);

  const open = useCallback((id: string | null) => {
    try { window.history.pushState(null, "", lessonHref(id)); } catch { /* history unavailable */ }
    setLessonId(id);
    window.scrollTo({ top: 0 });
  }, []);

  const lesson = lessonById(lessonId);
  if (lesson) return <LessonPlayer key={lesson.id} lesson={lesson} progress={progress ?? {}} resume={resume?.id === lesson.id ? resume : null} onOpen={open} onProgress={setProgress} />;
  return <LearnHub progress={progress} resume={resume} onOpen={open} />;
}

function LearnHub({ progress, resume, onOpen }: { progress: LessonProgress | null; resume: LessonResume | null; onOpen: (id: string) => void }) {
  const done = progress ? LESSONS.filter(l => progress[l.id]).length : 0;
  const stars = progress ? totalStars(progress) : 0;
  const resumeLesson = lessonById(resume?.id);
  const next = resumeLesson ?? suggestedLesson(progress ?? {});
  const all = done === LESSONS.length;
  const go = (id: string) => (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault(); onOpen(id);
  };
  return (
    <section className="pt-5 lg:pt-8">
      <LearnNav />
      <header className="mt-6 flex flex-wrap items-end justify-between gap-6">
        <div>
          <p className="riya-eyebrow">Learn</p>
          <h1 className="type-display mt-2 text-[clamp(2rem,4.5vw,3rem)]">Learn chess</h1>
          <p className="mt-2 max-w-2xl text-muted">{LESSONS.length} short, hands-on lessons in {UNITS.length} units: from how the pieces move to tactics, endgames against the engine and your first openings. You learn by playing the moves yourself, and earn up to three stars a lesson.</p>
        </div>
        <div className="riya-card w-full max-w-xs !py-4" data-testid="learn-progress">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-sm text-muted"><span className="type-clock text-2xl text-brass">{progress ? done : "–"}</span> / {LESSONS.length} lessons</p>
            <p className="text-sm text-muted" data-testid="learn-stars"><span className="text-brass">★</span> {stars} / {MAX_STARS}</p>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-2" aria-hidden="true"><div className="h-full rounded-full bg-brass transition-[width] duration-500" style={{ width: `${(done / LESSONS.length) * 100}%` }} /></div>
          <a href={lessonHref(next.id)} onClick={go(next.id)} className="riya-primary mt-3 w-full" data-testid="learn-continue">
            {resumeLesson ? `Resume: ${resumeLesson.title} (step ${resume!.step + 1})` : all ? "Start again" : done ? `Continue: ${next.title}` : "Start the first lesson"}
          </a>
        </div>
      </header>

      <div className="mt-8 space-y-8">
        {UNITS.map((u, ui) => {
          const lessons = lessonsInUnit(u.id);
          const unitDone = progress ? lessons.filter(l => progress[l.id]).length : 0;
          return (
            <section key={u.id} aria-labelledby={`unit-${u.id}`}>
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-2">
                <h2 id={`unit-${u.id}`} className="type-wide text-xl"><span className="text-muted">{ui + 1}.</span> {u.title}{unitDone === lessons.length && <span className="ml-2 text-sm text-ok">✓ complete</span>}</h2>
                <p className="text-sm text-muted">{u.blurb} · {unitDone}/{lessons.length}</p>
              </div>
              <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {lessons.map(l => {
                  const rec = progress?.[l.id];
                  const upNext = l.id === next.id && !all;
                  return (
                    <li key={l.id}>
                      <a href={lessonHref(l.id)} onClick={go(l.id)} data-lesson={l.id}
                        className={`flex h-full items-center gap-3 rounded-xl border p-3 transition-colors hover:border-brass ${rec ? "border-ok/50 bg-ok/5" : upNext ? "border-brass/60 bg-brass/5" : "border-line bg-surface"}`}>
                        <span className="grid size-12 shrink-0 place-items-center rounded-lg bg-surface-2"><PieceIcon code={l.icon} /></span>
                        <span className="min-w-0 flex-1">
                          <span className="block font-semibold">{l.title}</span>
                          <span className="block text-sm text-muted">{l.summary}</span>
                          <span className="mt-1 flex items-center gap-2 text-xs text-muted">
                            {l.steps.length} steps{l.steps.some(s => s.kind === "play") ? " · vs engine" : ""}{upNext ? (resume?.id === l.id ? " · in progress" : " · up next") : ""}
                            {rec && rec.stars > 0 && <Stars n={rec.stars} />}
                          </span>
                        </span>
                        <span className={`grid size-7 shrink-0 place-items-center rounded-full text-sm font-bold ${rec ? "bg-ok text-white" : "border border-line text-muted"}`}>
                          {rec ? "✓" : "›"}<span className="sr-only">{rec ? " (completed)" : " (not completed)"}</span>
                        </span>
                      </a>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>

      <Link href="/learn/openings/" prefetch={false} className="riya-card mt-10 flex flex-wrap items-center justify-between gap-4 transition-colors hover:border-brass" data-testid="library-promo">
        <span>
          <span className="riya-eyebrow">Opening library</span>
          <span className="type-wide mt-1 block text-xl">Every named opening, {OPENING_TOTAL.toLocaleString("en-GB")} lines</span>
          <span className="mt-1 block text-sm text-muted">Search by name, ECO or moves, step through any line, practise it, or explore positions move by move.</span>
        </span>
        <span className="text-sm font-bold text-brass">Open the library →</span>
      </Link>
      <p className="mt-6 text-sm text-muted">Finished the lessons? Keep going with <Link href="/puzzles/" prefetch={false} className="font-semibold text-brass underline">puzzles</Link>, the <Link href="/train/" prefetch={false} className="font-semibold text-brass underline">Train section</Link>, or a game against a <Link href="/play/bot/" prefetch={false} className="font-semibold text-brass underline">friendly bot</Link>.</p>
    </section>
  );
}

function LessonPlayer({ lesson, progress, resume, onOpen, onProgress }: {
  lesson: Lesson; progress: LessonProgress; resume: LessonResume | null; onOpen: (id: string | null) => void; onProgress: (p: LessonProgress) => void;
}) {
  // Pick up where you left off: earlier steps of a resumed lesson count as done.
  const [resumedAt] = useState(() => resume?.step ?? 0);
  const [index, setIndex] = useState(resumedAt);
  const [solved, setSolved] = useState<Set<number>>(() => new Set(Array.from({ length: resume?.step ?? 0 }, (_, i) => i)));
  const [mistakes, setMistakes] = useState(resume?.mistakes ?? 0);
  const [hints, setHints] = useState(resume?.hints ?? 0);
  const [finished, setFinished] = useState<{ stars: number; best: boolean } | null>(null);
  const [restarted, setRestarted] = useState(false);
  const [slot, setSlot] = useState<BoardSlot>(null);
  // The last position shown, kept on a hidden board during steps without one, so the board is
  // already loaded (and responds at once) when the next step needs it.
  const [shown, setShown] = useState<Omit<BoardProps, "id">>({ fen: EMPTY_FEN, orientation: "white" });
  useEffect(() => { if (slot?.kind === "board") setShown(slot.props); }, [slot]);
  const step = lesson.steps[index];
  const unitTitle = UNITS.find(u => u.id === lesson.unit)?.title ?? "";
  const isSolved = step.kind === "info" || solved.has(index);
  const markSolved = useCallback(() => setSolved(s => (s.has(index) ? s : new Set(s).add(index))), [index]);
  const track = useMemo<Tracker>(() => ({ mistake: () => setMistakes(n => n + 1), hint: () => setHints(n => n + 1) }), []);

  // Remember the step (and the run's mistakes and hints) so the lesson can be resumed later.
  useEffect(() => {
    if (finished) return;
    try { if (index > 0) saveResume({ id: lesson.id, step: index, mistakes, hints }); } catch { /* storage unavailable */ }
  }, [lesson.id, index, mistakes, hints, finished]);

  const next = useCallback(() => {
    if (!isSolved) return;
    if (index < lesson.steps.length - 1) { setIndex(index + 1); window.scrollTo({ top: 0 }); return; }
    const stars = starsFor(mistakes, hints);
    const prev = progress[lesson.id];
    let all = progress;
    try { all = completeLesson(lesson.id, stars); onProgress(all); } catch { /* storage unavailable: the lesson still finishes */ }
    if (!prev && LESSONS.every(l => l.id === lesson.id || progress[l.id])) notify("Every lesson complete", "You've finished all of Riya's lessons.");
    setFinished({ stars, best: !!prev && stars > prev.stars });
    window.scrollTo({ top: 0 });
  }, [isSolved, index, lesson, mistakes, hints, progress, onProgress]);
  const back = useCallback(() => setIndex(i => Math.max(0, i - 1)), []);

  // Arrow keys: → continues once the step is done, ← goes back. Typing and boards keep their keys.
  const keyState = useRef({ next, back, finished });
  keyState.current = { next, back, finished };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // A piece being moved by keyboard on the lesson board claims the arrow keys: the board's
      // drag handler (on the document) has already called preventDefault() by the time this runs.
      // The focused piece is marked aria-pressed while it is being dragged.
      const dragging = e.target instanceof Element && !!e.target.closest('.riya-board-shell [aria-pressed="true"]');
      if (e.defaultPrevented || dragging || keyState.current.finished || e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement)?.closest("input,textarea,select,[contenteditable],[role=dialog]")) return;
      if (e.key === "ArrowRight") { e.preventDefault(); keyState.current.next(); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); keyState.current.back(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function restartLesson() {
    try { clearResume(); } catch { /* storage unavailable */ }
    setIndex(0); setSolved(new Set()); setMistakes(0); setHints(0); setFinished(null); setRestarted(true); window.scrollTo({ top: 0 });
  }

  if (finished) {
    const after = nextLesson(lesson.id);
    const count = LESSONS.filter(l => progress[l.id] || l.id === lesson.id).length;
    return (
      <section className="mx-auto max-w-xl pt-10 text-center" data-testid="lesson-complete" data-stars={finished.stars}>
        <div className="bubble-in riya-card">
          <Stars n={finished.stars} className="text-4xl" />
          <h1 className="type-display mt-3 text-3xl">Lesson complete</h1>
          <p className="mt-2 text-muted">You finished <strong className="text-ink">{lesson.title}</strong>. That&rsquo;s {count} of {LESSONS.length} lessons.</p>
          <p className="mt-1 text-sm text-muted" data-testid="lesson-score">
            {mistakes === 0 && hints === 0 ? "No mistakes and no hints: three stars!" : `${mistakes} mistake${mistakes === 1 ? "" : "s"} and ${hints} hint${hints === 1 ? "" : "s"}.`}
            {finished.best ? " A new best for this lesson." : ""}
          </p>
          <div className="mt-6 grid gap-2">
            {after ? <button type="button" className="riya-primary" onClick={() => onOpen(after.id)}>Next lesson: {after.title}</button>
              : <Link href="/play/bot/" prefetch={false} className="riya-primary">Play a game</Link>}
            {finished.stars < 3 && <button type="button" className="riya-button" onClick={restartLesson}>Try again for three stars</button>}
            <button type="button" className="riya-button" onClick={() => onOpen(null)}>All lessons</button>
          </div>
          {!!lesson.practice?.length && (
            <div className="mt-6 border-t border-line pt-4 text-left" data-testid="lesson-practice">
              <p className="text-sm font-semibold">Practise what you learned</p>
              <ul className="mt-2 flex flex-wrap gap-2">
                {lesson.practice.map(p => <li key={p.href}><Link href={p.href} prefetch={false} className="riya-button !min-h-9 text-sm">{p.label} →</Link></li>)}
              </ul>
            </div>
          )}
        </div>
      </section>
    );
  }

  const frame: FrameProps = { lesson, unitTitle, index, solved: isSolved, onBack: back, onNext: next, onExit: () => onOpen(null) };
  const key = `${lesson.id}-${index}`;
  const hasBoard = stepHasBoard(step);
  return (
    <BoardSlotContext.Provider value={setSlot}>
      <section className="pt-4 lg:pt-6" data-lesson-step={key} data-kind={step.kind} data-mistakes={mistakes} data-hints={hints}>
        {resumedAt > 0 && index === resumedAt && !restarted && (
          <p className="mb-2 text-sm text-muted" data-testid="resumed">Picked up where you left off. <button type="button" className="font-semibold text-brass underline" onClick={restartLesson}>Start over</button></p>
        )}
        <div className={hasBoard ? "mt-4 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-8" : "mx-auto mt-4 max-w-2xl"}>
          <div className={hasBoard ? "mx-auto w-full max-w-[min(100%,calc(100dvh-11rem))]" : "hidden"}>
            <div className={slot?.kind === "board" ? "" : "hidden"}>
              <Board id="lesson-board" {...(slot?.kind === "board" ? slot.props : { ...shown, interactive: false })} />
            </div>
            {slot?.kind === "flat" && slot.node}
          </div>
          <div className={hasBoard ? "lg:sticky lg:top-6 lg:self-start" : ""}>
            {step.kind === "info" && <InfoView key={key} step={step} frame={frame} />}
            {step.kind === "find" && <FindView key={key} step={step} frame={frame} onSolved={markSolved} track={track} />}
            {step.kind === "stars" && <StarsView key={key} step={step} frame={frame} onSolved={markSolved} track={track} />}
            {step.kind === "move" && <MoveView key={key} step={step} frame={frame} onSolved={markSolved} track={track} />}
            {step.kind === "quiz" && <QuizView key={key} step={step} frame={frame} onSolved={markSolved} track={track} />}
            {step.kind === "play" && <PlayView key={key} step={step} frame={frame} onSolved={markSolved} track={track} />}
          </div>
        </div>
      </section>
    </BoardSlotContext.Provider>
  );
}
