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

// M1: extra content guards.
describe('validator guards (M1)', () => {
  const base = { exam: 3, topic: ['t'], points: 1, source: 'generated', explanation: 'x', difficulty: 1, prompt: 'p' };
  const errsOf = async (p: object) => validateProblem(await getRDKit(), p as Problem);
  const pick = (opts: { id: string; smiles?: string; text?: string }[]) =>
    ({ ...base, id: 'pp', type: 'pick_product', reactant: 'C=C', reagents: 'HBr', options: opts, correct: 'a' });

  it('rejects duplicate pick options (same canonical SMILES or same text)', async () => {
    const ok = pick([{ id: 'a', smiles: 'CCBr' }, { id: 'b', smiles: 'CC' }, { id: 'c', smiles: 'CCO' }, { id: 'd', smiles: 'BrCCBr' }]);
    expect(await errsOf(ok)).toEqual([]);
    const dupSmiles = pick([{ id: 'a', smiles: 'CCBr' }, { id: 'b', smiles: 'BrCC' }, { id: 'c', smiles: 'CCO' }, { id: 'd', smiles: 'CC' }]);
    expect((await errsOf(dupSmiles)).some((e) => /duplicate option/.test(e) && /"a"/.test(e) && /"b"/.test(e))).toBe(true);
    const dupText = pick([{ id: 'a', text: 'SN2' }, { id: 'b', text: ' sn2 ' }, { id: 'c', text: 'E2' }, { id: 'd', text: 'E1' }]);
    expect((await errsOf(dupText)).some((e) => /duplicate option/.test(e))).toBe(true);
    // same structure with different text labels is fine (e.g. reaction options told apart by conditions)
    const sameSmilesDiffText = pick([{ id: 'a', smiles: 'CCBr', text: 'in DMSO' }, { id: 'b', smiles: 'CCBr', text: 'in water' }, { id: 'c', smiles: 'CC' }, { id: 'd', smiles: 'CCO' }]);
    expect(await errsOf(sameSmilesDiffText)).toEqual([]);
  });

  it('checks equilibrium correctSide / correctLogK against pKaRight − pKaLeft', async () => {
    const eq = (o: object) => ({ ...base, id: 'eq', type: 'equilibrium', reaction: 'CC(=O)O.[OH-]>>CC(=O)[O-].O', pKaLeft: 4.8, pKaRight: 15.7, correctSide: 'right', correctLogK: 10.9, ...o });
    expect(await errsOf(eq({}))).toEqual([]);
    expect((await errsOf(eq({ correctSide: 'left' }))).some((e) => /correctSide/.test(e))).toBe(true);
    expect((await errsOf(eq({ correctLogK: -10.9 }))).some((e) => /correctLogK/.test(e))).toBe(true);
    expect(await errsOf(eq({ correctLogK: 11 }))).toEqual([]); // key rounding within 0.5 is allowed
  });

  it('click_atom.mode must be any or all', async () => {
    const c = (mode: string) => ({ ...base, id: 'ca', type: 'click_atom', smiles: '[CH3:1][OH:2]', correct: [2], mode });
    expect(await errsOf(c('any'))).toEqual([]);
    expect((await errsOf(c('some'))).some((e) => /mode/.test(e))).toBe(true);
  });

  it('newman dihedralOffset must be 0 or 60', async () => {
    const n = (d: number) => ({ ...base, id: 'nw', type: 'newman', correct: 'a', options: [
      { id: 'a', front: ['H', 'H', 'H'], back: ['H', 'H', 'H'], dihedralOffset: 60 },
      { id: 'b', front: ['H', 'H', 'H'], back: ['H', 'H', 'CH3'], dihedralOffset: d },
    ] });
    expect(await errsOf(n(0))).toEqual([]);
    expect((await errsOf(n(30))).some((e) => /dihedralOffset/.test(e))).toBe(true);
  });

  it('classify item ids must be unique', async () => {
    const c = (ids: string[]) => ({ ...base, id: 'cl', type: 'classify', items: ids.map((id) => ({ id, label: id, choices: ['R', 'S'], correct: 'R' })) });
    expect(await errsOf(c(['x', 'y']))).toEqual([]);
    expect((await errsOf(c(['x', 'x']))).some((e) => /duplicate item id/.test(e))).toBe(true);
  });
});

// Step branches: a step may accept a second, non-isomorphic arrow set that continues on its own path.
describe('step branches', () => {
  const bank = () => JSON.parse(readFileSync('content/final-alkenes.json', 'utf8')) as Problem[];
  const pentene = () => bank().find((p) => p.id === 'final-alkenes-ozonolysis-pentene-mech') as MechanismProblem;
  // Other split of the molozonide: carbonyl oxide on C2 (acetaldehyde O-oxide + propanal).
  const otherSplit = [
    { from: { kind: 'lone_pair', atom: 20 }, to: { kind: 'bond', atoms: [20, 2] } },
    { from: { kind: 'bond', atoms: [2, 3] }, to: { kind: 'bond', atoms: [3, 22] } },
    { from: { kind: 'bond', atoms: [22, 21] }, to: { kind: 'atom', atom: 21 } },
  ] as MechanismProblem['steps'][0]['arrows'];
  const branch = () => ({
    arrows: otherSplit,
    steps: [
      {
        smiles: '[CH3:1][CH:2]=[O+:20][O-:21].[CH3:5][CH2:4][CH:3]=[O:22]',
        arrows: [
          { from: { kind: 'lone_pair', atom: 21 }, to: { kind: 'new_bond', atoms: [21, 3] } },
          { from: { kind: 'bond', atoms: [3, 22] }, to: { kind: 'new_bond', atoms: [22, 2] } },
          { from: { kind: 'bond', atoms: [2, 20] }, to: { kind: 'atom', atom: 20 } },
        ],
      },
      { smiles: '[CH3:1][CH:2]1[O:22][CH:3]([CH2:4][CH3:5])[O:21][O:20]1', arrows: [] },
    ],
  }) as NonNullable<MechanismProblem['steps'][0]['branches']>[0];
  const withBranch = (b = branch()) => {
    const p = pentene();
    p.steps[1].branches = [b];
    return p;
  };
  const errs = async (p: MechanismProblem) => validateProblem(await getRDKit(), p);

  it('the bank item carries the other-split branch, and it validates', async () => {
    const p = pentene();
    expect(p.steps[1].branches?.length).toBe(1);
    expect(await errs(p)).toEqual([]);
  });
  it('accepts a valid branch', async () => {
    expect(await errs(withBranch())).toEqual([]);
  });
  it('rejects a branch whose arrows do not replay to its first step', async () => {
    const b = branch();
    b.arrows = pentene().steps[1].arrows; // key split -> carbonyl oxide on C3, not branch step 0
    const e = await errs(withBranch(b));
    expect(e.some((x) => /step 1 branch 0/.test(x) && /2/.test(x))).toBe(true);
  });
  it('rejects a branch step whose arrows do not replay', async () => {
    const b = branch();
    b.steps[0].arrows = b.steps[0].arrows.slice(0, 2);
    expect((await errs(withBranch(b))).some((x) => /step 1 branch 0/.test(x))).toBe(true);
  });
  it('rejects a branch with the wrong number of remaining steps', async () => {
    const b = branch();
    b.steps = [b.steps[1]];
    expect((await errs(withBranch(b))).some((x) => /step 1 branch 0/.test(x) && /steps/.test(x))).toBe(true);
  });
  it('rejects a branch whose terminal step has arrows or lacks the product', async () => {
    const b = branch();
    b.steps[1].arrows = [b.steps[0].arrows[0]];
    expect((await errs(withBranch(b))).some((x) => /step 1 branch 0/.test(x) && /terminal/.test(x))).toBe(true);
    const p = withBranch();
    p.product = 'CCC1OOC(CC)O1';
    expect((await errs(p)).some((x) => /step 1 branch 0/.test(x) && /product/.test(x))).toBe(true);
  });
  it('rejects nested branches', async () => {
    const b = branch();
    b.steps[0].branches = [branch()];
    expect((await errs(withBranch(b))).some((x) => /step 1 branch 0/.test(x) && /nested/.test(x))).toBe(true);
  });
});
