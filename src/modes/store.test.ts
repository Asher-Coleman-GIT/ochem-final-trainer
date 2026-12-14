import { beforeEach, describe, expect, it } from 'vitest';
import { STORAGE_KEY, defaultState, dueForReview, loadState, recordAttempt, saveState, topicAccuracy, isEligible } from './store';
import { firstAttemptRecorder } from './store';
import type { Problem } from '../engine/types';

class MemStorage {
  data: Record<string, string> = {};
  getItem(k: string) { return k in this.data ? this.data[k] : null; }
  setItem(k: string, v: string) { this.data[k] = String(v); }
  removeItem(k: string) { delete this.data[k]; }
  clear() { this.data = {}; }
}
let mem: MemStorage;
beforeEach(() => {
  mem = new MemStorage();
  (globalThis as unknown as { localStorage: MemStorage }).localStorage = mem;
});

const MIN = 60_000;
const DAY = 86_400_000;

describe('loadState', () => {
  it('returns the default when nothing is stored', () => {
    expect(loadState()).toEqual(defaultState());
  });
  it('resets unparseable state without throwing and overwrites it', () => {
    mem.setItem(STORAGE_KEY, '{garbage');
    expect(() => loadState()).not.toThrow();
    expect(loadState()).toEqual(defaultState());
    expect(JSON.parse(mem.getItem(STORAGE_KEY)!)).toEqual(defaultState());
  });
  it('resets wrong-version state', () => {
    mem.setItem(STORAGE_KEY, '{"version":0}');
    expect(loadState()).toEqual(defaultState());
    expect(JSON.parse(mem.getItem(STORAGE_KEY)!)).toEqual(defaultState());
  });
  it('resets version-1 state with malformed fields', () => {
    mem.setItem(STORAGE_KEY, '{"version":1,"attempts":"x"}');
    expect(loadState()).toEqual(defaultState());
  });
  it('drops malformed entries inside version-1 state so dueForReview / topicAccuracy cannot crash', () => {
    mem.setItem(STORAGE_KEY, JSON.stringify({
      version: 1,
      attempts: [{ id: 'ok', score: 1, at: 5 }, null, { id: 3, score: 1, at: 1 }, { id: 'x', score: 'NaN', at: 1 }, { id: 'y', at: 1 }],
      review: { a: null, b: { box: 1 }, c: { box: '1', due: 2 }, good: { box: 2, due: 10 } },
      flags: { p: 'approved', q: 'maybe', r: null, s: 'flagged' },
    }));
    let s!: ReturnType<typeof loadState>;
    expect(() => { s = loadState(); }).not.toThrow();
    expect(s).toEqual({
      version: 1,
      attempts: [{ id: 'ok', score: 1, at: 5 }],
      review: { good: { box: 2, due: 10 } },
      flags: { p: 'approved', s: 'flagged' },
    });
    expect(() => dueForReview(s, 100)).not.toThrow();
    expect(dueForReview(s, 100)).toEqual(['good']);
    expect(JSON.parse(mem.getItem(STORAGE_KEY)!)).toEqual(s);   // cleaned state written back
  });
  it('round-trips through saveState', () => {
    const s = recordAttempt(defaultState(), 'p1', 1, 1000);
    saveState({ ...s, flags: { p2: 'flagged' } });
    expect(loadState()).toEqual({ ...s, flags: { p2: 'flagged' } });
  });
});

describe('recordAttempt (Leitner)', () => {
  it('score 1 then 0: box 1 due +1 day, then box 0 due +10 min', () => {
    const t0 = 1_000_000;
    const s1 = recordAttempt(defaultState(), 'p', 1, t0);
    expect(s1.review.p).toEqual({ box: 1, due: t0 + 1 * DAY });
    expect(s1.attempts).toEqual([{ id: 'p', score: 1, at: t0 }]);
    const t1 = t0 + 5 * DAY;
    const s2 = recordAttempt(s1, 'p', 0, t1);
    expect(s2.review.p).toEqual({ box: 0, due: t1 + 10 * MIN });
    expect(s2.attempts).toHaveLength(2);
  });
  it('steps through 1, 3, 7, 21 days and caps at 21', () => {
    let s = defaultState();
    const days: number[] = [];
    for (let i = 0; i < 6; i++) {
      s = recordAttempt(s, 'p', 1, 0);
      days.push(s.review.p.due / DAY);
    }
    expect(days).toEqual([1, 3, 7, 21, 21, 21]);
  });
  it('partial credit counts as a miss', () => {
    const s = recordAttempt(recordAttempt(defaultState(), 'p', 1, 0), 'p', 0.5, 0);
    expect(s.review.p.box).toBe(0);
  });
  it('does not mutate its input', () => {
    const s0 = defaultState();
    recordAttempt(s0, 'p', 1, 0);
    expect(s0).toEqual(defaultState());
  });
});

describe('dueForReview / topicAccuracy', () => {
  it('lists ids due at or before now, earliest first', () => {
    let s = recordAttempt(defaultState(), 'a', 0, 0);      // due 10 min
    s = recordAttempt(s, 'b', 1, 0);                        // due 1 day
    s = recordAttempt(s, 'c', 0, -5 * MIN);                 // due 5 min
    expect(dueForReview(s, 10 * MIN)).toEqual(['c', 'a']);
    expect(dueForReview(s, 2 * DAY)).toEqual(['c', 'a', 'b']);
  });
  it('averages scores per topic tag', () => {
    const probs = [
      { id: 'a', topic: ['sn2', 'mech'] },
      { id: 'b', topic: ['sn2'] },
    ] as unknown as Problem[];
    let s = recordAttempt(defaultState(), 'a', 1, 0);
    s = recordAttempt(s, 'b', 0, 0);
    s = recordAttempt(s, 'zzz-unknown', 1, 0);
    expect(topicAccuracy(s, probs)).toEqual({ sn2: { n: 2, mean: 0.5 }, mech: { n: 1, mean: 1 } });
  });
});

describe('isEligible', () => {
  const p = (x: Partial<Problem>) => ({ id: 'x', ...x }) as Problem;
  it('excludes flagged and unapproved needs_review; approval overrides needs_review', () => {
    expect(isEligible(p({}), {})).toBe(true);
    expect(isEligible(p({}), { x: 'flagged' })).toBe(false);
    expect(isEligible(p({ needs_review: true }), {})).toBe(false);
    expect(isEligible(p({ needs_review: true }), { x: 'approved' })).toBe(true);
  });
});

// I8: Practice "Try again" must not record a second (full-credit, key already seen) attempt.
describe('firstAttemptRecorder', () => {
  it('records only the first graded attempt per problem view', () => {
    const shouldRecord = firstAttemptRecorder();
    expect(shouldRecord('p1@1')).toBe(true);
    expect(shouldRecord('p1@1')).toBe(false); // Try again, same view
    expect(shouldRecord('p1@1')).toBe(false);
    expect(shouldRecord('p2@2')).toBe(true); // navigated to another problem
    expect(shouldRecord('p1@3')).toBe(true); // came back to p1: a new view
    expect(shouldRecord('p1@3')).toBe(false);
  });
});
