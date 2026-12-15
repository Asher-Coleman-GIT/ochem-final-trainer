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

const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

/**
 * Deep check of a parsed value: the top level must be a version-1 object with the right container types
 * (otherwise null → reset). Individual malformed entries (e.g. review {"a": null}, an attempt without a
 * numeric score, an unknown flag value) are dropped rather than trusted, so no consumer can crash on them.
 */
export function sanitizeState(x: unknown): AppState | null {
  if (!isObj(x) || x.version !== 1 || !Array.isArray(x.attempts) || !isObj(x.review) || !isObj(x.flags)) return null;
  const attempts = x.attempts.filter((a): a is AppState['attempts'][number] =>
    isObj(a) && typeof a.id === 'string' && num(a.score) && num(a.at)).map((a) => ({ id: a.id, score: a.score, at: a.at }));
  const review: AppState['review'] = {};
  for (const [id, r] of Object.entries(x.review)) if (isObj(r) && num(r.box) && num(r.due)) review[id] = { box: r.box, due: r.due };
  const flags: AppState['flags'] = {};
  for (const [id, f] of Object.entries(x.flags)) if (f === 'approved' || f === 'flagged') flags[id] = f;
  return { version: 1, attempts, review, flags };
}

function storage(): Storage | null {
  try { return (globalThis as { localStorage?: Storage }).localStorage ?? null; } catch { return null; }
}

/**
 * Missing, unparseable or wrong-version state → default (written back). Malformed entries inside valid
 * version-1 state are dropped (and the cleaned state written back). Never throws.
 */
export function loadState(): AppState {
  const ls = storage();
  let raw: string | null = null;
  try { raw = ls?.getItem(STORAGE_KEY) ?? null; } catch { raw = null; }
  if (raw !== null) {
    try {
      const clean = sanitizeState(JSON.parse(raw));
      if (clean) {
        if (JSON.stringify(clean) !== raw) saveState(clean);
        return clean;
      }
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

/**
 * Exam/Review eligibility: every problem except one still marked needs_review in content.
 * (The Audit tab and its approve/flag buttons were retired once every key was verified; any flags
 * left in saved state are ignored.)
 */
export function isEligible(p: Problem): boolean {
  return !p.needs_review;
}

/**
 * Practice records only the first graded attempt of each problem view: after the key has been shown,
 * "Try again" is for practice and must not count as a (full-credit) attempt or promote the Leitner box.
 * Returns a gate: call it with a key that changes on every navigation (e.g. `${id}@${viewNo}`).
 */
export function firstAttemptRecorder(): (viewKey: string) => boolean {
  let last: string | null = null;
  return (viewKey) => {
    if (viewKey === last) return false;
    last = viewKey;
    return true;
  };
}
