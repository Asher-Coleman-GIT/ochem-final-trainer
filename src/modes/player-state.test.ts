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
