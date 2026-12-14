import { describe, it, expect } from 'vitest';
import { getRDKit } from './rdkit';
import { parseMapped, diffGraphs, totalCharge } from './molgraph';
import { applyArrows } from './arrows';
import type { Arrow } from './types';

const lp = (atom: number, a: number, b: number): Arrow => ({
  from: { kind: 'lone_pair', atom },
  to: { kind: 'new_bond', atoms: [a, b] },
});

describe('applyArrows', () => {
  it('SN2', async () => {
    const rd = await getRDKit();
    const g = parseMapped(rd, '[OH-:1].[CH3:2][Br:3]');
    const out = applyArrows(g, [
      lp(1, 1, 2),
      { from: { kind: 'bond', atoms: [2, 3] }, to: { kind: 'atom', atom: 3 } },
    ]);
    expect(diffGraphs(out, parseMapped(rd, '[OH:1][CH3:2].[Br-:3]'))).toEqual([]);
    expect(totalCharge(out)).toBe(totalCharge(g));
  });

  const protonation: Arrow[] = [
    { from: { kind: 'bond', atoms: [1, 2] }, to: { kind: 'new_bond', atoms: [1, 4] } },
    { from: { kind: 'bond', atoms: [4, 5] }, to: { kind: 'atom', atom: 5 } },
  ];
  it('alkene protonation with explicit H', async () => {
    const rd = await getRDKit();
    const g = parseMapped(rd, '[CH2:1]=[CH:2][CH3:3].[H:4][Br:5]');
    const out = applyArrows(g, protonation);
    expect(diffGraphs(out, parseMapped(rd, '[CH2:1]([H:4])[CH+:2][CH3:3].[Br-:5]'))).toEqual([]);
    expect(totalCharge(out)).toBe(totalCharge(g));
  });
  it('flags implicit H mismatch', async () => {
    const rd = await getRDKit();
    const g = parseMapped(rd, '[CH2:1]=[CH:2][CH3:3].[H:4][Br:5]');
    const out = applyArrows(g, protonation);
    const d = diffGraphs(out, parseMapped(rd, '[CH3:1][CH+:2][CH3:3].[Br-:5]'));
    expect(d).toContain('implicit H count changed on atom map 1');
  });
  it('1,2-hydride shift', async () => {
    const rd = await getRDKit();
    const g = parseMapped(rd, '[CH3:1][C:2]([H:9])([CH3:3])[CH+:4][CH3:5]');
    const out = applyArrows(g, [
      { from: { kind: 'bond', atoms: [2, 9] }, to: { kind: 'new_bond', atoms: [9, 4] } },
    ]);
    expect(diffGraphs(out, parseMapped(rd, '[CH3:1][C+:2]([CH3:3])[CH:4]([H:9])[CH3:5]'))).toEqual([]);
    expect(totalCharge(out)).toBe(totalCharge(g));
  });
  it('throws on nonexistent bond', async () => {
    const rd = await getRDKit();
    const g = parseMapped(rd, '[CH3:1][Br:2]');
    expect(() =>
      applyArrows(g, [{ from: { kind: 'bond', atoms: [1, 3] }, to: { kind: 'atom', atom: 1 } }]),
    ).toThrow();
  });
  it('does not mutate input', async () => {
    const rd = await getRDKit();
    const g = parseMapped(rd, '[OH-:1].[CH3:2][Br:3]');
    applyArrows(g, [lp(1, 1, 2)]);
    expect(g.bonds.has('1-2')).toBe(false);
  });
  it('throws when bond->bond arrow shares no atom', async () => {
    const rd = await getRDKit();
    const g = parseMapped(rd, '[CH3:1][Br:2].[CH3:3][Cl:4]');
    expect(() =>
      applyArrows(g, [
        { from: { kind: 'bond', atoms: [1, 2] }, to: { kind: 'new_bond', atoms: [3, 4] } },
      ]),
    ).toThrow();
  });
});

describe('isotope preservation', () => {
  it('D transfer keeps isotope', async () => {
    const rd = await getRDKit();
    const { diffGraphs } = await import('./molgraph');
    const g = parseMapped(rd, '[CH2:1]=[CH:2][CH3:3].[2H:4][Br:5]');
    const out = applyArrows(g, [
      { from: { kind: 'bond', atoms: [1, 2] }, to: { kind: 'new_bond', atoms: [1, 4] } },
      { from: { kind: 'bond', atoms: [4, 5] }, to: { kind: 'atom', atom: 5 } },
    ]);
    expect(out.atoms.get(4)!.isotope).toBe(2);
    expect(diffGraphs(out, parseMapped(rd, '[CH2:1]([2H:4])[CH+:2][CH3:3].[Br-:5]'))).toEqual([]);
    expect(diffGraphs(out, parseMapped(rd, '[CH2:1]([H:4])[CH+:2][CH3:3].[Br-:5]')).length).toBeGreaterThan(0);
  });
});
