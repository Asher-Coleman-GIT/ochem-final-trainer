import { describe, it, expect } from 'vitest';
import { grade } from './grade';
import type { Problem } from './types';

const base = { id: 'x', exam: 1 as const, topic: [], points: 5, source: 'generated', explanation: '', difficulty: 1 as const, prompt: '' };

describe('grade', () => {
  it('pick_faster / pick_product / pick_reagents', () => {
    const p: Problem = { ...base, type: 'pick_faster', options: [{ id: 'A', text: 'a' }, { id: 'B', text: 'b' }], correct: 'B' };
    expect(grade(p, { type: 'pick', optionId: 'B' }).score).toBe(1);
    const r = grade(p, { type: 'pick', optionId: 'A' });
    expect(r.score).toBe(0);
    expect(r.correct).toBe(false);
    expect(r.feedback.join(' ')).not.toMatch(/\bB\b/);
    const q: Problem = { ...base, type: 'pick_product', reactant: 'C', reagents: 'x', options: [{ id: 'a', text: '1' }, { id: 'b', text: '2' }], correct: 'a' };
    expect(grade(q, { type: 'pick', optionId: 'a' }).correct).toBe(true);
    const s: Problem = { ...base, type: 'pick_reagents', start: 'C', target: 'CC', options: [{ id: 'a', text: '1' }, { id: 'b', text: '2' }], correct: 'b' };
    expect(grade(s, { type: 'pick', optionId: 'a' }).correct).toBe(false);
  });

  it('click_atom any / all', () => {
    const any: Problem = { ...base, type: 'click_atom', smiles: 'CC', correct: [1, 2], mode: 'any' };
    expect(grade(any, { type: 'click', maps: [2] }).score).toBe(1);
    expect(grade(any, { type: 'click', maps: [2, 3] }).score).toBe(0);
    expect(grade(any, { type: 'click', maps: [] }).score).toBe(0);
    const all: Problem = { ...base, type: 'click_atom', smiles: 'CC', correct: [1, 2], mode: 'all' };
    expect(grade(all, { type: 'click', maps: [2, 1] }).score).toBe(1);
    expect(grade(all, { type: 'click', maps: [1] }).score).toBe(0);
    expect(grade(all, { type: 'click', maps: [1, 2, 3] }).score).toBe(0);
  });

  it('rank: all-pairs partial credit', () => {
    const p: Problem = { ...base, type: 'rank', items: [], correctOrder: ['a', 'b', 'c'], direction: '' };
    expect(grade(p, { type: 'rank', order: ['a', 'b', 'c'] })).toMatchObject({ score: 1, correct: true });
    const r = grade(p, { type: 'rank', order: ['b', 'a', 'c'] });
    expect(r.correct).toBe(false);
    expect(r.score).toBeCloseTo(2 / 3);
    expect(grade(p, { type: 'rank', order: ['c', 'b', 'a'] }).score).toBe(0);
  });

  it('classify per-item fraction', () => {
    const p: Problem = { ...base, type: 'classify', items: [
      { id: 'i1', label: '', choices: ['x', 'y'], correct: 'x' },
      { id: 'i2', label: '', choices: ['x', 'y'], correct: 'y' },
    ] };
    expect(grade(p, { type: 'classify', choices: { i1: 'x', i2: 'y' } }).correct).toBe(true);
    const r = grade(p, { type: 'classify', choices: { i1: 'x', i2: 'x' } });
    expect(r.score).toBe(0.5);
    expect(r.correct).toBe(false);
    expect(grade(p, { type: 'classify', choices: {} }).score).toBe(0);
  });

  it('equilibrium', () => {
    const p: Problem = { ...base, type: 'equilibrium', reaction: 'C>>C', pKaLeft: 10, pKaRight: 15, correctSide: 'right', correctLogK: 5 };
    expect(grade(p, { type: 'equilibrium', side: 'right', logK: 5.4 }).score).toBe(1);
    expect(grade(p, { type: 'equilibrium', side: 'right', logK: 5.6 }).score).toBe(0.5);
    expect(grade(p, { type: 'equilibrium', side: 'left', logK: 5 }).score).toBe(0);
    expect(grade(p, { type: 'equilibrium', side: 'right', logK: 5.6 }).feedback.join(' ')).toMatch(/off by 0\.6/);
  });

  it('explain: checked / rubric length', () => {
    const p: Problem = { ...base, type: 'explain', keyAnswer: 'k', rubric: ['a', 'b', 'c', 'd'] };
    expect(grade(p, { type: 'explain', checked: [true, true, true, true] })).toMatchObject({ score: 1, correct: true });
    expect(grade(p, { type: 'explain', checked: [true, false, true, false] }).score).toBe(0.5);
    expect(grade(p, { type: 'explain', checked: [false, false, false, false] }).correct).toBe(false);
  });

  it('mechanism passes score through; others throw until Task 7', () => {
    const m = { ...base, type: 'mechanism', steps: [], product: '' } as unknown as Problem;
    expect(grade(m, { type: 'mechanism', score: 1 }).correct).toBe(true);
    expect(grade(m, { type: 'mechanism', score: 0.5 }).correct).toBe(false);
    const n: Problem = { ...base, type: 'newman', options: [], correct: 'a' };
    expect(() => grade(n, { type: 'newman', optionId: 'a' })).toThrow(/not implemented/);
  });

  it('rejects mismatched answer type', () => {
    const p: Problem = { ...base, type: 'explain', keyAnswer: 'k', rubric: ['a'] };
    expect(() => grade(p, { type: 'pick', optionId: 'a' })).toThrow(/mismatch/);
  });
});
