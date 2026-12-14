import { describe, it, expect } from 'vitest';
import { grade, ringFlip } from './grade';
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

  it('mechanism passes score through', () => {
    const m = { ...base, type: 'mechanism', steps: [], product: '' } as unknown as Problem;
    expect(grade(m, { type: 'mechanism', score: 1 }).correct).toBe(true);
    expect(grade(m, { type: 'mechanism', score: 0.5 }).correct).toBe(false);
  });

  it('chair: 0.4 chairA + 0.4 chairB + 0.2 moreStable, all-or-nothing per part', () => {
    const p: Problem = { ...base, type: 'chair', smiles: 'CC1CCCCC1O', substituents: ['CH3', 'OH'],
      chairA: { '1ax': 'CH3', '2eq': 'OH' }, chairB: { '1eq': 'CH3', '2ax': 'OH' }, moreStable: 'B' };
    expect(grade(p, { type: 'chair', chairA: { '1ax': 'CH3', '2eq': 'OH' }, chairB: { '1eq': 'CH3', '2ax': 'OH' }, moreStable: 'B' }))
      .toMatchObject({ score: 1, correct: true });
    // chairA right, chairB one substituent wrong, stability right -> 0.6
    const r = grade(p, { type: 'chair', chairA: { '1ax': 'CH3', '2eq': 'OH' }, chairB: { '1eq': 'CH3', '2eq': 'OH' }, moreStable: 'B' });
    expect(r.score).toBeCloseTo(0.6);
    expect(r.correct).toBe(false);
    // extra placement makes a chair wrong
    expect(grade(p, { type: 'chair', chairA: { '1ax': 'CH3', '2eq': 'OH', '4ax': 'OH' }, chairB: { '1eq': 'CH3', '2ax': 'OH' }, moreStable: 'A' }).score).toBeCloseTo(0.4);
    expect(grade(p, { type: 'chair', chairA: {}, chairB: {}, moreStable: 'equal' }).score).toBe(0);
  });

  it('ringFlip swaps ax/eq on the same carbon', () => {
    expect(ringFlip({ '1ax': 'CH3', '2eq': 'OH', '4ax': 'Cl' })).toEqual({ '1eq': 'CH3', '2ax': 'OH', '4eq': 'Cl' });
    expect(ringFlip({})).toEqual({});
    const x = { '3eq': 'Br', '6ax': 'H' } as const;
    expect(ringFlip(ringFlip(x))).toEqual(x);
  });

  it('newman: pick 1/0, feedback hides ids', () => {
    const p: Problem = { ...base, type: 'newman', correct: 'b', options: [
      { id: 'a', front: ['H', 'H', 'CH3'], back: ['H', 'H', 'CH3'], dihedralOffset: 0 },
      { id: 'b', front: ['H', 'H', 'CH3'], back: ['H', 'H', 'CH3'], dihedralOffset: 60 },
    ] };
    expect(grade(p, { type: 'newman', optionId: 'b' })).toMatchObject({ score: 1, correct: true });
    const r = grade(p, { type: 'newman', optionId: 'a' });
    expect(r).toMatchObject({ score: 0, correct: false });
    expect(r.feedback.join(' ')).not.toMatch(/\bb\b/);
  });

  it('spectro: 0.5 structure + 0.5 x fraction of signals', () => {
    const p: Problem = { ...base, type: 'spectro', formula: 'C3H6O', h1: [
      { shift: '2.1', mult: 's', integ: '3H' }, { shift: '1.1', mult: 't', integ: '3H' }, { shift: '2.4', mult: 'q', integ: '2H' }, { shift: '9.8', mult: 's', integ: '1H' },
    ], candidates: [{ id: 'x', smiles: 'CC(C)=O' }, { id: 'y', smiles: 'CCC=O' }], correct: 'y', hLabels: ['Ha', 'Hb', 'Hc', 'Hd'], signalToLabel: ['Ha', 'Hb', 'Hc', 'Hd'] };
    expect(grade(p, { type: 'spectro', structureId: 'y', signalToLabel: ['Ha', 'Hb', 'Hc', 'Hd'] })).toMatchObject({ score: 1, correct: true });
    expect(grade(p, { type: 'spectro', structureId: 'y', signalToLabel: ['Ha', 'Hb', 'Hd', 'Hc'] }).score).toBeCloseTo(0.75);
    expect(grade(p, { type: 'spectro', structureId: 'x', signalToLabel: ['Ha', 'Hb', 'Hc', 'Hd'] }).score).toBeCloseTo(0.5);
    expect(grade(p, { type: 'spectro', structureId: 'x', signalToLabel: [] }).score).toBe(0);
    expect(grade(p, { type: 'spectro', structureId: 'x', signalToLabel: [] }).feedback.join(' ')).not.toMatch(/\by\b/);
  });

  it('rejects mismatched answer type', () => {
    const p: Problem = { ...base, type: 'explain', keyAnswer: 'k', rubric: ['a'] };
    expect(() => grade(p, { type: 'pick', optionId: 'a' })).toThrow(/mismatch/);
  });
});
