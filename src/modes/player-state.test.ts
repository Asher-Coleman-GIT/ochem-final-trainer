import { describe, it, expect } from 'vitest';
import { shouldReportDone } from './player-state';

describe('shouldReportDone', () => {
  it('reports once when the current problem finishes', () => {
    expect(shouldReportDone({ finished: true, runFor: 'p1', problemId: 'p1', sentFor: null })).toBe(true);
    expect(shouldReportDone({ finished: true, runFor: 'p1', problemId: 'p1', sentFor: 'p1' })).toBe(false);
  });
  it('never reports a stale finished state from the previous problem', () => {
    expect(shouldReportDone({ finished: true, runFor: 'p1', problemId: 'p2', sentFor: 'p1' })).toBe(false);
    expect(shouldReportDone({ finished: true, runFor: 'p1', problemId: 'p2', sentFor: null })).toBe(false);
  });
  it('does not report before finishing', () => {
    expect(shouldReportDone({ finished: false, runFor: 'p2', problemId: 'p2', sentFor: 'p1' })).toBe(false);
  });
});

import { partialMechanismScore } from './player-state';
describe('partialMechanismScore', () => {
  const ok = { correct: true, hintsUsed: 0, revealed: false };
  const bad = { correct: false, hintsUsed: 0, revealed: false };
  it('credits completed steps and counts remaining steps as 0', () => {
    expect(partialMechanismScore([ok], 3)).toBeCloseTo(1 / 3);
    expect(partialMechanismScore([ok, bad], 4)).toBeCloseTo(1 / 4);
    expect(partialMechanismScore([ok, ok], 2)).toBe(1);
  });
  it('is 0 with no completed steps, and never exceeds the full-run score', () => {
    expect(partialMechanismScore([], 3)).toBe(0);
    expect(partialMechanismScore([ok, ok, ok], 2)).toBe(1);   // extra results are ignored
    expect(partialMechanismScore([{ correct: true, hintsUsed: 1, revealed: false }], 1)).toBeCloseTo(0.75);
  });
});
