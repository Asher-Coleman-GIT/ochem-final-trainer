import { describe, it, expect } from 'vitest';
import { getRDKit } from './rdkit';
import { parseMapped } from './molgraph';

describe('parseMapped', () => {
  it('throws on unmapped heavy atom', async () => {
    const rd = await getRDKit();
    expect(() => parseMapped(rd, '[CH3:1]C')).toThrow(/unmapped heavy atom/);
  });
  it('throws on unmapped explicit H', async () => {
    const rd = await getRDKit();
    expect(() => parseMapped(rd, '[CH2:1][H]')).toThrow(/unmapped/);
  });
  it('throws on duplicate map', async () => {
    const rd = await getRDKit();
    expect(() => parseMapped(rd, '[CH3:1][CH3:1]')).toThrow('duplicate map 1');
  });
  it('kekulizes benzene to alternating 1/2', async () => {
    const rd = await getRDKit();
    const g = parseMapped(rd, '[cH:1]1[cH:2][cH:3][cH:4][cH:5][cH:6]1');
    const orders = [...g.bonds.values()].sort();
    expect(orders).toEqual([1, 1, 1, 2, 2, 2]);
    expect(g.bonds.get('1-2')).not.toBe(g.bonds.get('2-3'));
  });
  it('records charge, implicitH, explicit H atoms, dummy', async () => {
    const rd = await getRDKit();
    const g = parseMapped(rd, '[CH2:1]([H:4])[CH+:2][CH3:3].[*-:901]');
    expect(g.atoms.get(1)).toEqual({ map: 1, symbol: 'C', charge: 0, implicitH: 2 });
    expect(g.atoms.get(2)!.charge).toBe(1);
    expect(g.atoms.get(4)!.symbol).toBe('H');
    expect(g.atoms.get(901)!.symbol).toBe('*');
    expect(g.bonds.get('1-4')).toBe(1);
  });
});

describe('isotopes', () => {
  it('parses deuterium and diffGraphs sees it', async () => {
    const rd = await getRDKit();
    const { diffGraphs } = await import('./molgraph');
    const d = parseMapped(rd, '[2H:1][CH3:2]');
    expect(d.atoms.get(1)!.isotope).toBe(2);
    const diff = diffGraphs(d, parseMapped(rd, '[H:1][CH3:2]'));
    expect(diff).toContain('atom 1 isotope: expected 0, got 2');
  });
});
