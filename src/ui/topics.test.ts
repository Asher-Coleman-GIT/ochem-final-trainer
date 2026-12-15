import { describe, expect, it } from 'vitest';
import { topicLabel, topicSymbol, accuracyTone, topicStats, coverage, TILE_BLOCKS, tileAriaLabel, missedInTopic } from './topics';
import type { Problem } from '../engine/types';
import { defaultState, type AppState } from '../modes/store';

const prob = (id: string, topic: string[], exam: Problem['exam'] = 3) =>
  ({ id, exam, topic, points: 2, source: 'generated', explanation: '', difficulty: 1, type: 'explain', prompt: '', keyAnswer: '', rubric: [] }) as unknown as Problem;

describe('topicLabel', () => {
  it('uses the explicit map', () => {
    expect(topicLabel('hydroboration-oxidation')).toBe('Hydroboration–oxidation');
    expect(topicLabel('sn1')).toBe('SN1');
    expect(topicLabel('ario')).toBe('ARIO (acidity)');
    expect(topicLabel('nabh4')).toBe('NaBH₄');
  });
  it('falls back to title case with hyphens as spaces', () => {
    expect(topicLabel('reaction-coordinate')).toBe('Reaction coordinate');
    expect(topicLabel('foo')).toBe('Foo');
  });
});

describe('topicSymbol', () => {
  it('uses the explicit map', () => {
    expect(topicSymbol('hydroboration-oxidation')).toBe('Hb');
    expect(topicSymbol('epoxides')).toBe('Ep');
    expect(topicSymbol('sn1')).toBe('S1');
  });
  it('falls back to the first two letters, capitalised', () => {
    expect(topicSymbol('zzz-top')).toBe('Zz');
    expect(topicSymbol('q')).toBe('Q');
  });
  it('gives every tile a unique 1–3 character symbol', () => {
    const syms = TILE_BLOCKS.flatMap((b) => b.topics).map(topicSymbol);
    expect(new Set(syms).size).toBe(syms.length);
    for (const s of syms) expect(s.length).toBeGreaterThanOrEqual(1), expect(s.length).toBeLessThanOrEqual(3);
  });
});

describe('accuracyTone', () => {
  it('maps accuracy bands', () => {
    expect(accuracyTone(undefined)).toBe('none');
    expect(accuracyTone(0.2)).toBe('weak');
    expect(accuracyTone(0.59)).toBe('weak');
    expect(accuracyTone(0.6)).toBe('mid');
    expect(accuracyTone(0.84)).toBe('mid');
    expect(accuracyTone(0.85)).toBe('strong');
    expect(accuracyTone(1)).toBe('strong');
  });
});

describe('topicStats / coverage', () => {
  const ps = [prob('a', ['sn1', 'e1']), prob('b', ['sn1']), prob('c', ['e2'])];
  const st: AppState = {
    ...defaultState(),
    attempts: [
      { id: 'a', score: 0, at: 1 },
      { id: 'a', score: 1, at: 2 },
      { id: 'b', score: 1, at: 3 },
      { id: 'gone', score: 1, at: 4 },
    ],
  };
  it('counts totals, distinct attempted problems and mean accuracy per topic', () => {
    const s = topicStats(st, ps);
    expect(s.sn1).toEqual({ total: 2, attempted: 2, mean: 2 / 3 });
    expect(s.e1).toEqual({ total: 1, attempted: 1, mean: 0.5 });
    expect(s.e2).toEqual({ total: 1, attempted: 0, mean: undefined });
  });
  it('computes coverage and first-try rate over known problems', () => {
    expect(coverage(st, ps)).toEqual({ covered: 2, total: 3, firstTry: 0.5 });
    expect(coverage(defaultState(), ps)).toEqual({ covered: 0, total: 3, firstTry: 0 });
  });
  it('builds a readable tile label', () => {
    expect(tileAriaLabel('hydroboration-oxidation', { total: 10, attempted: 4, mean: 0.75 }))
      .toBe('Hydroboration–oxidation: 4 of 10 attempted, 75% correct');
    expect(tileAriaLabel('sn1', { total: 3, attempted: 0, mean: undefined })).toBe('SN1: 0 of 3 attempted');
  });
});

describe('missedInTopic', () => {
  const ps = [prob('a', ['sn1']), prob('b', ['sn1']), prob('c', ['sn1']), prob('d', ['e2']), prob('u', ['sn1'])];
  (ps[4] as { needs_review?: boolean }).needs_review = true;
  const st: AppState = {
    ...defaultState(),
    attempts: [
      { id: 'a', score: 0, at: 1 }, { id: 'a', score: 1, at: 5 },   // fixed since
      { id: 'b', score: 1, at: 2 }, { id: 'b', score: 0.5, at: 6 }, // latest is a miss
      { id: 'd', score: 0, at: 3 },                                  // other topic
      { id: 'u', score: 0, at: 4 },                                  // unverified → not eligible
      { id: 'c', score: 0, at: 7 },
    ],
  };
  it('lists eligible problems in the topic whose latest attempt was not fully correct, most recent miss first', () => {
    expect(missedInTopic(st, ps, 'sn1')).toEqual(['c', 'b']);
    expect(missedInTopic(st, ps, 'e2')).toEqual(['d']);
    // Leftover flags in saved state (from the retired Audit tab) no longer hide problems.
    expect(missedInTopic({ ...st, flags: { d: 'flagged' } }, ps, 'e2')).toEqual(['d']);
  });
});
