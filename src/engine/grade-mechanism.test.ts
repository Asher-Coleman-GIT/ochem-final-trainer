import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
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

// C1: a correct answer drawn on a symmetry-equivalent atom (or a mirror-image depiction that
// gives the same next species) must be accepted; a genuinely wrong set must still be rejected.
describe('gradeStep with symmetry-equivalent atoms (next-step isomorphism)', () => {
  const bank = JSON.parse(readFileSync(resolve(__dirname, '../../content/final-alkenes.json'), 'utf8')) as {
    id: string; steps: Step[];
  }[];
  const remap = (arrows: Arrow[], swap: Record<number, number>): Arrow[] => {
    const sw = (n: number) => swap[n] ?? n;
    return arrows.map((a) => JSON.parse(JSON.stringify(a), (k, v) => (k === 'atom' ? sw(v) : k === 'atoms' ? v.map(sw) : v)));
  };
  const setup = async (id: string, i = 0) => {
    const rd = await getRDKit();
    const steps = bank.find((p) => p.id === id)!.steps;
    return { rd, st: steps[i], next: steps[i + 1].smiles, gg: parseMapped(rd, steps[i].smiles) };
  };

  it('Br2: swapping Br10/Br11 is accepted', async () => {
    const { rd, st, next, gg } = await setup('final-alkenes-br2-cis-mech');
    const user = remap(st.arrows, { 10: 11, 11: 10 });
    expect(gradeStep(user, st, gg).correct).toBe(false); // literal comparison alone cannot see it
    expect(gradeStep(user, st, gg, { rd, next })).toMatchObject({ correct: true, feedback: [] });
  });

  it('OsO4: mirror depiction (pi electrons to the other O) is accepted', async () => {
    const { rd, st, next, gg } = await setup('final-alkenes-oso4-cis-mech');
    const user: Arrow[] = [
      { from: { kind: 'bond', atoms: [2, 3] }, to: { kind: 'new_bond', atoms: [2, 20] } },
      { from: { kind: 'bond', atoms: [20, 21] }, to: { kind: 'atom', atom: 21 } },
      { from: { kind: 'bond', atoms: [21, 22] }, to: { kind: 'new_bond', atoms: [22, 3] } },
    ];
    expect(gradeStep(user, st, gg).correct).toBe(false);
    expect(gradeStep(user, st, gg, { rd, next }).correct).toBe(true);
  });

  it('OsO4: using O23/O24 instead of O20/O22 is accepted', async () => {
    const { rd, st, next, gg } = await setup('final-alkenes-oso4-cis-mech');
    const user = remap(st.arrows, { 20: 23, 22: 24 });
    expect(gradeStep(user, st, gg, { rd, next }).correct).toBe(true);
  });

  it('a genuinely wrong arrow set is still rejected, with the usual feedback', async () => {
    const { rd, st, next, gg } = await setup('final-alkenes-br2-cis-mech');
    // Br–Br bond breaks toward the wrong Br (the one forming the bromonium).
    const wrong: Arrow[] = [st.arrows[0], st.arrows[1], { from: { kind: 'bond', atoms: [10, 11] }, to: { kind: 'atom', atom: 10 } }];
    const r = gradeStep(wrong, st, gg, { rd, next });
    expect(r.correct).toBe(false);
    expect(r.feedback.length).toBeGreaterThan(0);
    // Bromide opening at C2 instead of C3: same constitution, different (non-equivalent) atom -> still rejected.
    const s2 = await setup('final-alkenes-br2-cis-mech', 1);
    const atC2: Arrow[] = [
      { from: { kind: 'lone_pair', atom: 11 }, to: { kind: 'new_bond', atoms: [11, 2] } },
      { from: { kind: 'bond', atoms: [2, 10] }, to: { kind: 'atom', atom: 10 } },
    ];
    expect(gradeStep(atC2, s2.st, s2.gg, { rd: s2.rd, next: s2.next }).correct).toBe(false);
    // Arrows that fail to replay (source bond does not exist) are wrong, not a crash.
    const bogus: Arrow[] = [{ from: { kind: 'bond', atoms: [1, 11] }, to: { kind: 'atom', atom: 11 } }, st.arrows[1], st.arrows[2]];
    expect(gradeStep(bogus, st, gg, { rd, next }).correct).toBe(false);
  });

  it('extra canceling arrows are not accepted just because the outcome matches', async () => {
    const { rd, st, next, gg } = await setup('final-alkenes-br2-cis-mech');
    const there: Arrow = { from: { kind: 'lone_pair', atom: 11 }, to: { kind: 'new_bond', atoms: [11, 1] } };
    const back: Arrow = { from: { kind: 'bond', atoms: [11, 1] }, to: { kind: 'atom', atom: 11 } };
    expect(gradeStep([...st.arrows, there, back], st, gg, { rd, next }).correct).toBe(false);
  });
});

// I7: a missing hydride arrow (H moves WITH the bonding pair) is not a proton transfer.
describe('missing hydride-transfer arrow', () => {
  const MSG_H = 'Missing the hydride-transfer arrow: show the C–H (or B–H/Al–H) bond moving to the electrophile.';
  const MSG_P = 'Missing the proton-transfer arrow: show the bond to H breaking / forming.';
  it('Al–H delivery to a carbonyl gives the hydride message, not the proton one', async () => {
    const smi = '[CH3:1][CH:2]=[O:3].[H:20][AlH3-:21]';
    const gg = parseMapped(await getRDKit(), smi);
    const k1: Arrow = { from: { kind: 'bond', atoms: [21, 20] }, to: { kind: 'new_bond', atoms: [20, 2] } };
    const k2: Arrow = { from: { kind: 'bond', atoms: [2, 3] }, to: { kind: 'atom', atom: 3 } };
    const r = gradeStep([k2], { smiles: smi, arrows: [k1, k2] }, gg);
    expect(r.feedback).toContain(MSG_H);
    expect(r.feedback).not.toContain(MSG_P);
  });
  it('1,2-hydride shift gives the hydride message', async () => {
    const smi = '[CH3:1][C:2]([CH3:5])([H:9])[CH+:3][CH3:4]';
    const gg = parseMapped(await getRDKit(), smi);
    const k: Arrow = { from: { kind: 'bond', atoms: [2, 9] }, to: { kind: 'new_bond', atoms: [9, 3] } };
    const r = gradeStep([], { smiles: smi, arrows: [k] }, gg);
    expect(r.feedback).toEqual([MSG_H]);
  });
  it('a missing deprotonation arrow still gives the proton message', async () => {
    const smi = '[CH3:1][CH+:2][CH2:3][H:9].[*-:901]';
    const gg = parseMapped(await getRDKit(), smi);
    const k1: Arrow = { from: { kind: 'lone_pair', atom: 901 }, to: { kind: 'new_bond', atoms: [901, 9] } };
    const k2: Arrow = { from: { kind: 'bond', atoms: [3, 9] }, to: { kind: 'bond', atoms: [3, 2] } };
    const r = gradeStep([k1], { smiles: smi, arrows: [k1, k2] }, gg);
    expect(r.feedback).toContain(MSG_P);
    expect(r.feedback).not.toContain(MSG_H);
  });
});

// Step branches: ozonolysis of an unsymmetrical alkene can fragment either way round.
describe('gradeStep with step branches', () => {
  const bank = JSON.parse(readFileSync(resolve(__dirname, '../../content/final-alkenes.json'), 'utf8')) as {
    id: string; steps: Step[];
  }[];
  const setup = async (id: string, i: number) => {
    const rd = await getRDKit();
    const steps = bank.find((p) => p.id === id)!.steps;
    return { rd, st: steps[i], next: steps[i + 1].smiles, gg: parseMapped(rd, steps[i].smiles) };
  };
  // Mirror split of the molozonide (C2–O20–O21–O22–C3): carbonyl oxide on the C that bears O20.
  const mirror = (cA: number, cB: number): Arrow[] => [
    { from: { kind: 'lone_pair', atom: 20 }, to: { kind: 'bond', atoms: [20, cA] } },
    { from: { kind: 'bond', atoms: [cA, cB] }, to: { kind: 'bond', atoms: [cB, 22] } },
    { from: { kind: 'bond', atoms: [22, 21] }, to: { kind: 'atom', atom: 21 } },
  ];

  it('pentene: the other split is accepted and reports branch 0', async () => {
    const { rd, st, next, gg } = await setup('final-alkenes-ozonolysis-pentene-mech', 1);
    const r = gradeStep(mirror(2, 3), st, gg, { rd, next });
    expect(r).toMatchObject({ correct: true, feedback: [], branch: 0 });
    // literal match needs no RDKit context
    expect(gradeStep(mirror(2, 3), st, gg)).toMatchObject({ correct: true, branch: 0 });
  });
  it('pentene: the key split is still accepted on the main path', async () => {
    const { rd, st, next, gg } = await setup('final-alkenes-ozonolysis-pentene-mech', 1);
    const r = gradeStep(st.arrows, st, gg, { rd, next });
    expect(r.correct).toBe(true);
    expect(r.branch).toBeUndefined();
  });
  it('pentene: a genuinely wrong arrow set is still rejected with feedback', async () => {
    const { rd, st, next, gg } = await setup('final-alkenes-ozonolysis-pentene-mech', 1);
    const wrong = [...mirror(2, 3).slice(0, 2), { from: { kind: 'bond', atoms: [22, 21] }, to: { kind: 'atom', atom: 22 } } as Arrow];
    const r = gradeStep(wrong, st, gg, { rd, next });
    expect(r.correct).toBe(false);
    expect(r.branch).toBeUndefined();
    expect(r.feedback.length).toBeGreaterThan(0);
    expect(gradeStep(mirror(2, 3).slice(0, 2), st, gg, { rd, next }).correct).toBe(false);
  });
  it('pentene: branch recombination is graded against the branch step', async () => {
    const rd = await getRDKit();
    const st = bank.find((p) => p.id === 'final-alkenes-ozonolysis-pentene-mech')!.steps[1];
    const b = st.branches![0];
    const gg = parseMapped(rd, b.steps[0].smiles);
    expect(gradeStep(b.steps[0].arrows, b.steps[0], gg, { rd, next: b.steps[1].smiles }).correct).toBe(true);
  });
  it('cyclohexene: the mirror split is accepted on the main path by symmetry (no branch needed)', async () => {
    const { rd, st, next, gg } = await setup('final-alkenes-ozonolysis-cyclohexene-mech', 1);
    expect(st.branches).toBeUndefined();
    expect(gradeStep(mirror(1, 2), st, gg).correct).toBe(false);
    const r = gradeStep(mirror(1, 2), st, gg, { rd, next });
    expect(r.correct).toBe(true);
    expect(r.branch).toBeUndefined();
  });
});

