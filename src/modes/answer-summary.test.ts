import { describe, expect, it } from 'vitest';
import { answerSummary } from './answer-summary';
import type { Problem } from '../engine/types';
import { seededShuffle } from '../engine/shuffle';

const base = { exam: 3, topic: ['t'], points: 4, source: 'generated', explanation: '', difficulty: 1, prompt: '' };

describe('answerSummary (exam results: what the student answered)', () => {
  it('pick: names the chosen option by its display letter (same seeded order as the question) and text', () => {
    const p = { ...base, id: 'p', type: 'pick_faster', correct: 'a', options: [{ id: 'a', text: 'Reaction A (SN2, DMSO)' }, { id: 'b', smiles: 'CCBr' }] } as Problem;
    const letter = (id: string) => String.fromCharCode(65 + seededShuffle((p as { options: { id: string }[] }).options, 'p').findIndex((o) => o.id === id));
    expect(answerSummary(p, { type: 'pick', optionId: 'a' })).toBe(`You chose option ${letter('a')}: Reaction A (SN2, DMSO)`);
    expect(answerSummary(p, { type: 'pick', optionId: 'b' })).toBe(`You chose option ${letter('b')}`);
  });
  it('equilibrium, classify, rank, explain, mechanism', () => {
    const eq = { ...base, id: 'e', type: 'equilibrium', reaction: 'A>>B', pKaLeft: 4, pKaRight: 10, correctSide: 'right', correctLogK: 6 } as Problem;
    expect(answerSummary(eq, { type: 'equilibrium', side: 'left', logK: -2 })).toBe('You chose: favors left, log K = −2');
    expect(answerSummary(eq, { type: 'equilibrium', side: 'right', logK: NaN })).toBe('You chose: favors right, log K = (none)');
    const cl = { ...base, id: 'c', type: 'classify', items: [{ id: 'x', label: 'C2', choices: ['R', 'S'], correct: 'R' }, { id: 'y', label: 'C3', choices: ['R', 'S'], correct: 'S' }] } as Problem;
    expect(answerSummary(cl, { type: 'classify', choices: { x: 'S' } })).toBe('You chose: C2 → S; C3 → (blank)');
    const rk = { ...base, id: 'r', type: 'rank', direction: 'most acidic first', correctOrder: ['a', 'b'], items: [{ id: 'a', text: 'phenol' }, { id: 'b', smiles: 'CCO' }] } as Problem;
    expect(answerSummary(rk, { type: 'rank', order: ['b', 'a'] })).toBe('Your order (most acidic first): CCO > phenol');
    const ex = { ...base, id: 'x', type: 'explain', keyAnswer: 'k', rubric: ['1', '2', '3'] } as Problem;
    expect(answerSummary(ex, { type: 'explain', checked: [true, false, true] })).toBe('Self-graded: 2 of 3 rubric items checked');
    const me = { ...base, id: 'm', type: 'mechanism', steps: [], product: 'C' } as unknown as Problem;
    expect(answerSummary(me, { type: 'mechanism', score: 0.5 })).toBe('Step credit: 50%');
  });
  it('no answer', () => {
    const p = { ...base, id: 'p', type: 'pick_faster', correct: 'a', options: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }] } as Problem;
    expect(answerSummary(p, undefined)).toBe('No answer.');
  });
});
