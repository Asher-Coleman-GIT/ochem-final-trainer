import { describe, expect, it } from 'vitest';
import { finalizeExamScores } from './exam-scoring';
import type { Problem } from '../engine/types';
import type { Answer } from '../engine/grade';

const base = { exam: 3, topic: ['t'], source: 'generated', explanation: '', difficulty: 1, prompt: '', points: 5 };
const mc = { ...base, id: 'mc', type: 'pick_product', reactant: 'C', reagents: '', options: [{ id: 'a', text: 'a' }, { id: 'b', text: 'b' }], correct: 'a' } as unknown as Problem;
const mc2 = { ...mc, id: 'mc2' } as Problem;
const mech = { ...base, id: 'm', type: 'mechanism', steps: [], product: 'C' } as unknown as Problem;
const none = { ...mc, id: 'none' } as Problem;

describe('finalizeExamScores', () => {
  it('uses checked scores first, then grades drafts as submitted, else 0', () => {
    const drafts: Record<string, Answer> = {
      mc: { type: 'pick', optionId: 'b' },          // overridden by the checked score
      mc2: { type: 'pick', optionId: 'a' },         // picked but never checked → graded
      m: { type: 'mechanism', score: 0.5 },          // partial mechanism progress
    };
    const out = finalizeExamScores([mc, mc2, mech, none], { mc: 1 }, drafts);
    expect(out).toEqual({
      mc: { score: 1, from: 'checked' },
      mc2: { score: 1, from: 'draft' },
      m: { score: 0.5, from: 'draft' },
      none: { score: 0, from: 'none' },
    });
  });
  it('a draft that does not fit the problem type scores 0 instead of throwing', () => {
    const out = finalizeExamScores([mc], {}, { mc: { type: 'rank', order: [] } });
    expect(out.mc).toEqual({ score: 0, from: 'none' });
  });
});
