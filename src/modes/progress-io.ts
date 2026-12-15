import { sanitizeState, type AppState } from './store';

export const EXPORT_APP = 'ochem-final-trainer';
export const EXPORT_VERSION = 1;

export interface ProgressFile {
  app: typeof EXPORT_APP;
  version: number;
  exportedAt: string;
  state: AppState;
}

export const exportEnvelope = (state: AppState, now: Date = new Date()): ProgressFile =>
  ({ app: EXPORT_APP, version: EXPORT_VERSION, exportedAt: now.toISOString(), state });

export const exportFilename = (now: Date = new Date()): string => {
  const p = (n: number) => String(n).padStart(2, '0');
  return `ochem-progress-${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}.json`;
};

export type ParseResult = { ok: true; state: AppState; exportedAt: string | null } | { ok: false; error: string };

/** Pure: never touches storage or app state. Every failure says what is wrong. */
export function parseProgressFile(text: string): ParseResult {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return { ok: false, error: 'This file is not valid JSON, so it is not a progress export.' }; }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { ok: false, error: 'This file is JSON but not a progress export.' };
  const f = raw as Record<string, unknown>;
  if (f.app !== EXPORT_APP) return { ok: false, error: `This file was not exported by OChem Final Trainer (expected app "${EXPORT_APP}").` };
  if (typeof f.version !== 'number' || !Number.isInteger(f.version) || f.version < 1) return { ok: false, error: 'This export has no valid version number.' };
  if (f.version > EXPORT_VERSION) return { ok: false, error: `This export is from a newer version of the app (file version ${f.version}, this app reads up to ${EXPORT_VERSION}).` };
  const state = sanitizeState(f.state);
  if (!state) return { ok: false, error: 'The progress data inside this file is damaged or has an unsupported format.' };
  return { ok: true, state, exportedAt: typeof f.exportedAt === 'string' ? f.exportedAt : null };
}

/** Distinct problem ids this state knows anything about (attempted or scheduled for review). */
export const problemIds = (s: AppState): Set<string> => new Set([...s.attempts.map((a) => a.id), ...Object.keys(s.review)]);
export const problemCount = (s: AppState): number => problemIds(s).size;

const lastAttemptAt = (s: AppState, id: string): number => s.attempts.reduce((m, a) => (a.id === id && a.at > m ? a.at : m), -Infinity);

/**
 * Merge two progress states (pure; inputs untouched). Rules:
 * - attempts: union, de-duplicated on (id, at, score) so re-importing the same export adds nothing; sorted by time.
 * - review (one Leitner entry per id): ids on one side only are kept as is; for ids on both, the entry from the side
 *   whose most recent attempt of that problem is later wins (the schedule that reflects the latest practice);
 *   on a tie, the higher box, then the later due date.
 * - flags (retired, ignored by the app): union, `current` winning conflicts.
 * Ids that no longer exist in content are kept; the app ignores them.
 */
export function mergeStates(current: AppState, incoming: AppState): AppState {
  const seen = new Set<string>();
  const attempts: AppState['attempts'] = [];
  for (const a of [...current.attempts, ...incoming.attempts]) {
    const k = `${a.id}\u0000${a.at}\u0000${a.score}`;
    if (seen.has(k)) continue;
    seen.add(k);
    attempts.push({ id: a.id, score: a.score, at: a.at });
  }
  attempts.sort((x, y) => x.at - y.at);

  const review: AppState['review'] = {};
  for (const id of new Set([...Object.keys(current.review), ...Object.keys(incoming.review)])) {
    const c = current.review[id];
    const i = incoming.review[id];
    if (!c || !i) { review[id] = { ...(c ?? i) }; continue; }
    const lc = lastAttemptAt(current, id);
    const li = lastAttemptAt(incoming, id);
    let pick = c;
    if (li > lc) pick = i;
    else if (li === lc) pick = i.box > c.box || (i.box === c.box && i.due > c.due) ? i : c;
    review[id] = { ...pick };
  }
  return { version: 1, attempts, review, flags: { ...incoming.flags, ...current.flags } };
}
