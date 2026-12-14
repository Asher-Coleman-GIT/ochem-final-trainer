import { describe, it, expect } from 'vitest';
import { getRDKit } from './rdkit';
import { parseMapped } from './molgraph';
import type { Arrow, Step } from './types';
import { arrowKey, gradeStep, scoreMechanism, nextHint } from './grade-mechanism';

// SN2: HO- (1,2) attacks CH3 (3) displacing Br (4); H atoms 5,6,7 on C3. Here O has explicit H? use [OH-:1]
const SMI = '[OH-:1].[CH3:3][Br:4]';
const a1: Arrow = { from: { kind: 'lone_pair', atom: 1 }, to: { kind: 'new_bond', atoms: [1, 3] } };
const a2: Arrow = { from: { kind: 'bond', atoms: [3, 4] }, to: { kind: 'atom', atom: 4 } };
const step: Step = { smiles: SMI, arrows: [a1, a2] };
const g = async () => parseMapped(await getRDKit(), SMI);

describe('arrowKey', () => {
  it('normalizes bond atom order but keeps direction', () => {
    expect(arrowKey({ from: a1.from, to: { kind: 'new_bond', atoms: [3, 1] } })).toBe(arrowKey(a1));
    expect(arrowKey({ from: { kind: 'bond', atoms: [4, 3] }, to: a2.to })).toBe(arrowKey(a2));
    expect(arrowKey({ from: { kind: 'lone_pair', atom: 3 }, to: { kind: 'atom', atom: 1 } }))
      .not.toBe(arrowKey({ from: { kind: 'lone_pair', atom: 1 }, to: { kind: 'atom', atom: 3 } }));
  });
});

describe('gradeStep', () => {
  it('exact set, any order', async () => {
    const r = gradeStep([a2, a1], step, await g());
    expect(r).toEqual({ correct: true, feedback: [], missing: 0, extra: 0 });
  });
  it('accepts an alternate', async () => {
    const alt: Arrow = { from: { kind: 'lone_pair', atom: 1 }, to: { kind: 'atom', atom: 3 } };
    const s = { ...step, alternates: [[alt, a2]] };
    expect(gradeStep([alt, a2], s, await g()).correct).toBe(true);
  });
  it('key + duplicate is incorrect', async () => {
    expect(gradeStep([a1, a2, a2], step, await g()).correct).toBe(false);
  });
  it('key + one extra is incorrect with extra=1', async () => {
    const extra: Arrow = { from: { kind: 'lone_pair', atom: 4 }, to: { kind: 'new_bond', atoms: [4, 1] } };
    const r = gradeStep([a1, a2, extra], step, await g());
    expect(r.correct).toBe(false);
    expect(r.extra).toBe(1);
    expect(r.missing).toBe(0);
    expect(r.feedback).toContain('Not quite — 0 arrow(s) missing, 1 extra.');
  });
  it('generic wrong message', async () => {
    const r = gradeStep([a1], step, await g());
    expect(r).toMatchObject({ correct: false, missing: 1, extra: 0 });
    expect(r.feedback).toEqual(['Not quite — 1 arrow(s) missing, 0 extra.']);
  });
  it('arrow from atom without lone pair', async () => {
    const bad: Arrow = { from: { kind: 'lone_pair', atom: 3 }, to: { kind: 'new_bond', atoms: [3, 1] } };
    const r = gradeStep([bad, a2], step, await g());
    expect(r.correct).toBe(false);
    expect(r.feedback).toContain('Arrows start at electrons — a lone pair or a bond — not at an atom.');
  });
  it('reversed arrow', async () => {
    const rev: Arrow = { from: { kind: 'lone_pair', atom: 3 }, to: { kind: 'new_bond', atoms: [3, 1] } };
    // make atom 3 have a lone pair so only the reversed rule applies: use carbanion-like key
    const smi = '[CH2-:3][CH2:5][Br:4].[H:9][OH:1]';
    const gg = parseMapped(await getRDKit(), smi);
    const key: Arrow = { from: { kind: 'lone_pair', atom: 3 }, to: { kind: 'new_bond', atoms: [3, 5] } };
    const wrong: Arrow = { from: { kind: 'lone_pair', atom: 5 }, to: { kind: 'new_bond', atoms: [5, 3] } };
    void rev;
    const r = gradeStep([wrong], { smiles: smi, arrows: [key] }, gg);
    expect(r.feedback).toContain('This arrow points backwards: electrons flow from the nucleophile (electron-rich) to the electrophile.');
  });
  it('reversed arrow with electronless start gives backwards message', async () => {
    const wrong: Arrow = { from: { kind: 'lone_pair', atom: 3 }, to: { kind: 'new_bond', atoms: [3, 1] } };
    const r = gradeStep([wrong, a2], step, await g());
    expect(r.feedback).toContain('This arrow points backwards: electrons flow from the nucleophile (electron-rich) to the electrophile.');
  });
  it('missing proton-transfer arrow', async () => {
    const smi = '[OH-:1].[H:2][Br:3]';
    const gg = parseMapped(await getRDKit(), smi);
    const k1: Arrow = { from: { kind: 'lone_pair', atom: 1 }, to: { kind: 'new_bond', atoms: [1, 2] } };
    const k2: Arrow = { from: { kind: 'bond', atoms: [2, 3] }, to: { kind: 'atom', atom: 3 } };
    const r = gradeStep([k1], { smiles: smi, arrows: [k1, k2] }, gg);
    expect(r.feedback).toContain('Missing the proton-transfer arrow: show the bond to H breaking / forming.');
    expect(r.feedback).not.toContain('Not quite — 1 arrow(s) missing, 0 extra.');
  });
});

describe('scoreMechanism', () => {
  it('averages', () => {
    expect(scoreMechanism([{ correct: true, hintsUsed: 1, revealed: false }, { correct: false, hintsUsed: 0, revealed: true }])).toBe(0.375);
  });
  it('floors hint penalty at 0.25; incorrect unrevealed = 0; empty = 0', () => {
    expect(scoreMechanism([{ correct: true, hintsUsed: 9, revealed: false }])).toBe(0.25);
    expect(scoreMechanism([{ correct: false, hintsUsed: 0, revealed: false }])).toBe(0);
    expect(scoreMechanism([])).toBe(0);
  });
});

describe('nextHint', () => {
  it('first key arrow not drawn', () => {
    expect(nextHint([a1], step)).toEqual(a2);
    expect(nextHint([], step)).toEqual(a1);
    expect(nextHint([a1, a2], step)).toBeNull();
  });
});
