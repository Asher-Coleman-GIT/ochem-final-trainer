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

import { pathSteps } from './player-state';
import type { Step } from '../engine/types';
describe('pathSteps (mechanism branches)', () => {
  const s = (smiles: string, extra: Partial<Step> = {}): Step => ({ smiles, arrows: [], ...extra });
  const branchSteps = [s('B2'), s('B3')];
  const main: Step[] = [s('M0'), s('M1', { branches: [{ arrows: [], steps: branchSteps }] }), s('M2'), s('M3')];
  it('is the main path when no branch was taken', () => {
    expect(pathSteps(main, null)).toBe(main);
  });
  it('switches to the branch after the branching step, keeping the same length', () => {
    const p = pathSteps(main, { at: 1, branch: 0 });
    expect(p.map((x) => x.smiles)).toEqual(['M0', 'M1', 'B2', 'B3']);
    expect(p.length).toBe(main.length);
  });
  it('falls back to the main path for a path that does not exist', () => {
    expect(pathSteps(main, { at: 0, branch: 0 })).toBe(main);
    expect(pathSteps(main, { at: 1, branch: 3 })).toBe(main);
  });
});
