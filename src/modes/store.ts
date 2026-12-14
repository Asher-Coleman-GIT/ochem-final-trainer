import type { Problem } from '../engine/types';

export type Flag = 'approved' | 'flagged';
export interface AppState {
  version: 1;
  attempts: { id: string; score: number; at: number }[];
  review: Record<string, { box: number; due: number }>;
  flags: Record<string, Flag>;
}

export const STORAGE_KEY = 'ochem-final-trainer/state';
const MIN = 60_000;
const DAY = 86_400_000;
/** Days until the next review for Leitner boxes 1..4 (box 4+ stays at 21 days). */
export const INTERVAL_DAYS = [1, 3, 7, 21];

export const defaultState = (): AppState => ({ version: 1, attempts: [], review: {}, flags: {} });

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

function valid(x: unknown): x is AppState {
  return isObj(x) && x.version === 1 && Array.isArray(x.attempts) && isObj(x.review) && isObj(x.flags);
}

function storage(): Storage | null {
  try { return (globalThis as { localStorage?: Storage }).localStorage ?? null; } catch { return null; }
}

/** Missing, unparseable, wrong-version or malformed state → default (written back). Never throws. */
export function loadState(): AppState {
  const ls = storage();
  let raw: string | null = null;
  try { raw = ls?.getItem(STORAGE_KEY) ?? null; } catch { raw = null; }
  if (raw !== null) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (valid(parsed)) return parsed;
    } catch { /* fall through to reset */ }
  }
  const d = defaultState();
  saveState(d);
  return d;
}

export function saveState(s: AppState): void {
  try { storage()?.setItem(STORAGE_KEY, JSON.stringify(s)); } catch { /* quota / private mode: ignore */ }
}

/** Leitner: score < 1 → box 0, due in 10 min; else box+1, due in 1/3/7/21 days (capped at 21). Pure. */
export function recordAttempt(s: AppState, id: string, score: number, now: number): AppState {
  const prev = s.review[id];
  let entry: { box: number; due: number };
  if (score < 1) entry = { box: 0, due: now + 10 * MIN };
  else {
    const box = Math.min((prev?.box ?? 0) + 1, INTERVAL_DAYS.length);
    entry = { box, due: now + INTERVAL_DAYS[box - 1] * DAY };
  }
  return { ...s, attempts: [...s.attempts, { id, score, at: now }], review: { ...s.review, [id]: entry } };
}

/** Ids due at or before `now`, earliest due first. */
export function dueForReview(s: AppState, now: number): string[] {
  return Object.entries(s.review)
    .filter(([, r]) => r.due <= now)
    .sort((a, b) => a[1].due - b[1].due || (a[0] < b[0] ? -1 : 1))
    .map(([id]) => id);
}

/** Mean score per topic tag over all recorded attempts (attempts for unknown ids are skipped). */
export function topicAccuracy(s: AppState, problems: Problem[]): Record<string, { n: number; mean: number }> {
  const byId = new Map(problems.map((p) => [p.id, p]));
  const acc: Record<string, { n: number; sum: number }> = {};
  for (const a of s.attempts) {
    const p = byId.get(a.id);
    if (!p) continue;
    for (const t of p.topic) {
      const e = (acc[t] ??= { n: 0, sum: 0 });
      e.n++;
      e.sum += a.score;
    }
  }
  return Object.fromEntries(Object.entries(acc).map(([t, e]) => [t, { n: e.n, mean: e.sum / e.n }]));
}

/** Exam/Review eligibility: not flagged, and not needs_review unless approved in Audit. */
export function isEligible(p: Problem, flags: Record<string, Flag>): boolean {
  const f = flags[p.id];
  if (f === 'flagged') return false;
  return !p.needs_review || f === 'approved';
}
