import { describe, it, expect } from 'vitest';
import { getRDKit } from './rdkit';
import { parseMapped, lonePairCount } from './molgraph';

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

describe('lonePairCount', () => {
  const lp = async (smi: string, map = 1) => lonePairCount(parseMapped(await getRDKit(), smi), map);
  it('counts lone pairs', async () => {
    expect(await lp('[OH-:1]')).toBe(3);
    expect(await lp('[OH2:1]')).toBe(2);
    expect(await lp('[CH2-:1]')).toBe(1);
    expect(await lp('[CH3+:1]')).toBe(0);
    expect(await lp('[CH4:1]')).toBe(0);
    expect(await lp('[Br-:1]')).toBe(4);
    expect(await lp('[NH3:1]')).toBe(1);
  });
  it('H is 0; dummy * is 1 only if negative', async () => {
    expect(await lp('[H:1][H:2]')).toBe(0);
    expect(await lp('[*-:900]', 900)).toBe(1);
    expect(await lp('[*:900]', 900)).toBe(0);
  });
});

describe('aluminum and chromium reagents', () => {
  it('parses LiAlH4-style hydride donor; Al has no lone pairs', async () => {
    const g = parseMapped(await getRDKit(), '[H:1][AlH3-:2]');
    expect(g.atoms.get(2)).toMatchObject({ symbol: 'Al', charge: -1, implicitH: 3 });
    expect(lonePairCount(g, 2)).toBe(0);
  });
  it('parses neutral AlH3 and CrO3', async () => {
    const rd = await getRDKit();
    expect(parseMapped(rd, '[AlH3:1]').atoms.get(1)?.symbol).toBe('Al');
    const cr = parseMapped(rd, '[O:1]=[Cr:2](=[O:3])=[O:4]');
    expect(cr.atoms.get(2)?.symbol).toBe('Cr');
    expect(lonePairCount(cr, 2)).toBe(0);
  });
});
