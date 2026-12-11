// A compact record of each reviewed game (accuracy and key counts), kept so My games and the
// profile can show accuracy without re-running the engine.
import { storageKey } from "./sitePaths";
import { isRecord, readJson, writeJson } from "./trainingStore";
import type { StorageAccess } from "./localStorageStore";
import type { Review } from "../analysis/review";

export const REVIEW_SUMMARIES_KEY = storageKey("review-summaries-v1");
export interface SideCounts { brilliant: number; great: number; inaccuracy: number; mistake: number; miss: number; blunder: number }
export type PhaseAccuracy = { opening: number | null; middlegame: number | null; endgame: number | null };
export interface ReviewSummary { at: string; w: number | null; b: number | null; counts: { w: SideCounts; b: SideCounts }; opening: string | null; ratingW: number | null; ratingB: number | null; phases?: { w: PhaseAccuracy; b: PhaseAccuracy } }

const phases = (p: Review["sides"]["w"]["phases"]): PhaseAccuracy => ({ opening: p.opening.accuracy, middlegame: p.middlegame.accuracy, endgame: p.endgame.accuracy });
const pick = (c: Record<string, number>): SideCounts => ({ brilliant: c.brilliant ?? 0, great: c.great ?? 0, inaccuracy: c.inaccuracy ?? 0, mistake: c.mistake ?? 0, miss: c.miss ?? 0, blunder: c.blunder ?? 0 });
export function summarize(review: Review, now = new Date()): ReviewSummary {
  return {
    at: now.toISOString(), w: review.sides.w.accuracy, b: review.sides.b.accuracy,
    counts: { w: pick(review.sides.w.counts), b: pick(review.sides.b.counts) },
    opening: review.opening?.name ?? null, ratingW: review.sides.w.rating, ratingB: review.sides.b.rating,
    phases: { w: phases(review.sides.w.phases), b: phases(review.sides.b.phases) },
  };
}

function parse(v: unknown): Record<string, ReviewSummary> | null {
  if (!isRecord(v)) return null;
  const out: Record<string, ReviewSummary> = {};
  const num = (x: unknown) => x === null || (typeof x === "number" && Number.isFinite(x));
  const counts = (c: unknown) => isRecord(c) && ["brilliant", "great", "inaccuracy", "mistake", "miss", "blunder"].every(k => typeof c[k] === "number");
  for (const [id, s] of Object.entries(v)) {
    if (!isRecord(s) || typeof s.at !== "string" || !num(s.w) || !num(s.b) || !isRecord(s.counts) || !counts(s.counts.w) || !counts(s.counts.b)) continue;
    out[id] = s as unknown as ReviewSummary;
  }
  return out;
}
export const loadReviewSummaries = (storage?: StorageAccess | null) => readJson(REVIEW_SUMMARIES_KEY, parse, {}, storage);
export function saveReviewSummary(id: string, review: Review, storage?: StorageAccess | null) {
  const all = loadReviewSummaries(storage);
  all[id] = summarize(review);
  // Keep the 500 most recent.
  const keep = Object.entries(all).sort((a, b) => b[1].at.localeCompare(a[1].at)).slice(0, 500);
  writeJson(REVIEW_SUMMARIES_KEY, Object.fromEntries(keep), storage);
}
