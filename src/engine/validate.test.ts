import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { getRDKit } from './rdkit';
import { validateProblem, validateBank } from './validate';
import type { Problem, MechanismProblem, PickProductProblem } from './types';

const demo = (): MechanismProblem =>
  (JSON.parse(readFileSync('content/demo.json', 'utf8')) as Problem[])[0] as MechanismProblem;

describe('validateProblem', () => {
  it('accepts the demo SN2', async () => {
    const rd = await getRDKit();
    expect(validateProblem(rd, demo())).toEqual([]);
  });
  it('reports wrong charge at step 1', async () => {
    const rd = await getRDKit();
    const p = demo();
    p.steps[1].smiles = '[OH:1][CH3:3].[Br:4]';
    const errs = validateProblem(rd, p);
    expect(errs.some((e) => /step 1/.test(e))).toBe(true);
  });
  it('reports connectivity mismatch with step index', async () => {
    const rd = await getRDKit();
    const p = demo();
    p.steps[1].smiles = '[OH-:1].[CH3:3][Br:4]';
    expect(validateProblem(rd, p).some((e) => /step 0→1/.test(e))).toBe(true);
  });
  it('reports a product mismatch', async () => {
    const rd = await getRDKit();
    const p = demo();
    p.product = 'CCO';
    expect(validateProblem(rd, p).some((e) => /product/.test(e))).toBe(true);
  });
  it('reports last step with arrows', async () => {
    const rd = await getRDKit();
    const p = demo();
    p.steps[1].arrows = [p.steps[0].arrows[0]];
    expect(validateProblem(rd, p).some((e) => /last step/.test(e))).toBe(true);
  });
  it('reports a bad alternate', async () => {
    const rd = await getRDKit();
    const p = demo();
    p.steps[0].alternates = [[p.steps[0].arrows[0]]];
    expect(validateProblem(rd, p).some((e) => /alternate/.test(e))).toBe(true);
  });
  it('reports an unparseable SMILES', async () => {
    const rd = await getRDKit();
    const p = demo();
    p.product = 'C(C';
    expect(validateProblem(rd, p).length).toBeGreaterThan(0);
  });
  it('reports correct pointing to a missing option', async () => {
    const rd = await getRDKit();
    const p: PickProductProblem = {
      ...demo(), type: 'pick_product', reactant: 'CBr', reagents: 'NaOH',
      options: [{ id: 'a', smiles: 'CO' }, { id: 'b', smiles: 'CCO' }, { id: 'c', smiles: 'CN' }, { id: 'd', smiles: 'CC' }],
      correct: 'z',
    } as unknown as PickProductProblem;
    delete (p as unknown as Record<string, unknown>).steps;
    expect(validateProblem(rd, p).some((e) => /correct/.test(e))).toBe(true);
    p.correct = 'a';
    expect(validateProblem(rd, p)).toEqual([]);
  });
  it('chair: chairB must be ringFlip(chairA) and labels must be listed substituents', async () => {
    const rd = await getRDKit();
    const { steps: _s, product: _p, ...rest } = demo();
    const p = { ...rest, type: 'chair', smiles: 'CC1CCCCC1', substituents: ['CH3'],
      chairA: { '1ax': 'CH3' }, chairB: { '1eq': 'CH3' }, moreStable: 'B' } as unknown as Problem;
    expect(validateProblem(rd, p)).toEqual([]);
    const bad = { ...p, chairB: { '1ax': 'CH3' } } as Problem;
    expect(validateProblem(rd, bad).some((e) => /ringFlip/.test(e))).toBe(true);
    const badLabel = { ...p, chairA: { '1ax': 'Me' }, chairB: { '1eq': 'Me' } } as Problem;
    expect(validateProblem(rd, badLabel).some((e) => /substituents/.test(e))).toBe(true);
  });
  it('spectro: every candidate text must carry every hLabel (labels must not leak the answer)', async () => {
    const rd = await getRDKit();
    const { steps: _s, product: _p, ...rest } = demo();
    const p = { ...rest, type: 'spectro', formula: 'C3H6O', h1: [{ shift: '9.8', mult: 't', integ: '1H' }, { shift: '1.1', mult: 't', integ: '3H' }],
      candidates: [{ id: 'x', smiles: 'CC(C)=O', text: 'Ha = CH3, Hb = CH3' }, { id: 'y', smiles: 'CCC=O', text: 'Ha = CHO, Hb = CH3' }],
      correct: 'y', hLabels: ['Ha', 'Hb'], signalToLabel: ['Ha', 'Hb'] } as unknown as Problem;
    expect(validateProblem(rd, p)).toEqual([]);
    const leak = { ...p, candidates: [{ id: 'x', smiles: 'CC(C)=O' }, { id: 'y', smiles: 'CCC=O', text: 'Ha = CHO, Hb = CH3' }] } as Problem;
    expect(validateProblem(rd, leak).some((e) => /hLabel/.test(e))).toBe(true);
    const partial = { ...p, candidates: [{ id: 'x', smiles: 'CC(C)=O', text: 'Hab' }, { id: 'y', smiles: 'CCC=O', text: 'Ha = CHO, Hb = CH3' }] } as Problem;
    expect(validateProblem(rd, partial).some((e) => /hLabel/.test(e))).toBe(true);
  });
  it('reports bad base fields', async () => {
    const rd = await getRDKit();
    const p = { ...demo(), difficulty: 5 } as unknown as Problem;
    expect(validateProblem(rd, p).some((e) => /difficulty/.test(e))).toBe(true);
  });
});

describe('validateBank', () => {
  it('reports duplicate ids, prefixed with the id', async () => {
    const rd = await getRDKit();
    const errs = validateBank(rd, [demo(), demo()]);
    expect(errs.some((e) => /duplicate id/.test(e) && e.startsWith('demo-sn2-ch3br-oh'))).toBe(true);
  });
  it('is clean for a valid bank', async () => {
    const rd = await getRDKit();
    expect(validateBank(rd, [demo()])).toEqual([]);
  });
});
