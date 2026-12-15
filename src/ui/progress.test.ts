import { describe, expect, it } from 'vitest';
import { timerTone, formatClock, stepPips, feedbackTone, TIMER_PRESETS, scrollBehavior } from './progress';

describe('timerTone', () => {
  it('is normal at 10 min or more, warn under 10 min, danger under 2 min', () => {
    expect(timerTone(30 * 60_000)).toBe('normal');
    expect(timerTone(10 * 60_000)).toBe('normal');
    expect(timerTone(10 * 60_000 - 1)).toBe('warn');
    expect(timerTone(2 * 60_000)).toBe('warn');
    expect(timerTone(2 * 60_000 - 1)).toBe('danger');
    expect(timerTone(0)).toBe('danger');
    expect(timerTone(-5)).toBe('danger');
  });
});

describe('formatClock', () => {
  it('formats m:ss and h:mm:ss, rounding up and clamping at 0', () => {
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(-1000)).toBe('0:00');
    expect(formatClock(61_000)).toBe('1:01');
    expect(formatClock(60_500)).toBe('1:01');
    expect(formatClock(75 * 60_000)).toBe('1:15:00');
  });
});

describe('TIMER_PRESETS', () => {
  it('offers untimed, 50, 75 and 120 minutes', () => {
    expect(TIMER_PRESETS.map((p) => p.minutes)).toEqual([null, 50, 75, 120]);
  });
});

describe('stepPips', () => {
  const r = (correct: boolean, hintsUsed = 0, revealed = false) => ({ correct, hintsUsed, revealed });
  it('marks done steps by result, then the current step, then the rest', () => {
    expect(stepPips([r(true), r(true, 1), r(false, 0, true), r(false)], 4, 6, true))
      .toEqual(['good', 'hinted', 'revealed', 'missed', 'current', 'todo']);
  });
  it('hides results when feedback is off (exam)', () => {
    expect(stepPips([r(true), r(false)], 2, 3, false)).toEqual(['done', 'done', 'current']);
  });
  it('has no current pip when finished', () => {
    expect(stepPips([r(true), r(true)], 2, 2, true)).toEqual(['good', 'good']);
  });
});

describe('feedbackTone', () => {
  it('is correct / partial / incorrect', () => {
    expect(feedbackTone(true, 1)).toBe('correct');
    expect(feedbackTone(false, 0.5)).toBe('partial');
    expect(feedbackTone(false, 0)).toBe('incorrect');
  });
});

describe('scrollBehavior', () => {
  it('jumps instead of animating when reduced motion is preferred', () => {
    expect(scrollBehavior(true)).toBe('auto');
    expect(scrollBehavior(false)).toBe('smooth');
  });
});
