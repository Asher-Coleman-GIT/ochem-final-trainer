import { describe, it, expect } from 'vitest';
import { getRDKit } from '../engine/rdkit';
import { renderMol, hitTest } from './molsvg';

const W = 360;
const H = 240;

describe('renderMol', () => {
  it('returns 3 atoms with distinct coordinates inside the viewBox, lone pairs and the C–Br bond midpoint', async () => {
    const rd = await getRDKit();
    const r = renderMol(rd, '[OH-:1].[CH3:2][Br:3]', { width: W, height: H, lonePairs: true });
    expect(r.atoms).toHaveLength(3);
    const keys = new Set(r.atoms.map((a) => `${a.x.toFixed(1)},${a.y.toFixed(1)}`));
    expect(keys.size).toBe(3);
    for (const a of r.atoms) {
      expect(a.x).toBeGreaterThanOrEqual(0);
      expect(a.x).toBeLessThanOrEqual(W);
      expect(a.y).toBeGreaterThanOrEqual(0);
      expect(a.y).toBeLessThanOrEqual(H);
    }
    const byMap = new Map(r.atoms.map((a) => [a.map, a]));
    expect(byMap.get(1)!.symbol).toBe('O');
    expect(byMap.get(1)!.lonePairs).toBe(3);
    expect(byMap.get(3)!.symbol).toBe('Br');
    expect(byMap.get(3)!.lonePairs).toBe(3);
    expect(byMap.get(2)!.lonePairs).toBe(0);

    const b = r.bonds.find((x) => (x.a === 2 && x.b === 3) || (x.a === 3 && x.b === 2));
    expect(b).toBeDefined();
    const c = byMap.get(2)!;
    const br = byMap.get(3)!;
    expect(Math.abs(b!.x - (c.x + br.x) / 2)).toBeLessThanOrEqual(1);
    expect(Math.abs(b!.y - (c.y + br.y) / 2)).toBeLessThanOrEqual(1);
  });

  it('does not draw atom-map numbers and labels dummies B / A', async () => {
    const rd = await getRDKit();
    const r = renderMol(rd, '[OH-:1].[CH3:2][Br:3]', { width: W, height: H, lonePairs: false });
    expect(r.svg).toContain('<svg');
    // RDKit draws map numbers as ":n" glyph paths; when hidden, no atom has more than its own label.
    // Compare against an unmapped drawing: identical number of atom label glyph paths.
    const plain = renderMol(rd, '[OH-:1]', { width: W, height: H, lonePairs: false });
    const nGlyphs = (s: string) => (s.match(/<path class='atom-0'/g) ?? []).length;
    const unmapped = rd.get_mol('[OH-]')!;
    const ref = unmapped.get_svg(W, H);
    unmapped.delete();
    expect(nGlyphs(plain.svg)).toBe(nGlyphs(ref));

    const d = renderMol(rd, '[*-:900].[H:1][Cl:2].[*:901]', { width: W, height: H, lonePairs: true });
    const dm = new Map(d.atoms.map((a) => [a.map, a]));
    expect(dm.get(900)!.symbol).toBe('B');
    expect(dm.get(901)!.symbol).toBe('A');
    expect(dm.get(1)!.symbol).toBe('H'); // explicit mapped H is drawn and targetable
    expect(dm.get(2)!.lonePairs).toBe(3);
  });
});

describe('hitTest', () => {
  const atoms = [
    { map: 1, x: 100, y: 100 },
    { map: 2, x: 120, y: 100 },
  ];
  it('returns A when tapping 4 px from A', () => {
    expect(hitTest(atoms, 104, 100)).toBe(1);
  });
  it('returns A when tapping 9 px from A (just short of the midpoint)', () => {
    expect(hitTest(atoms, 109, 100)).toBe(1);
  });
  it('returns null 60 px from everything', () => {
    expect(hitTest(atoms, 170, 100)).toBeNull();
    expect(hitTest(atoms, 110, 160)).toBeNull();
  });
  it('uses half the nearest-neighbor distance when that exceeds 18 px', () => {
    const far = [
      { map: 1, x: 0, y: 0 },
      { map: 2, x: 100, y: 0 },
    ];
    expect(hitTest(far, 40, 0)).toBe(1);
    expect(hitTest(far, 60, 0)).toBe(2);
    expect(hitTest(far, 0, 30)).toBe(1); // still within max(18, 50)
  });
});
