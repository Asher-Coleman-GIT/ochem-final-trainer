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

describe('renderMol layout (I6: crowded mechanisms on phones)', () => {
  const CBD = '[CH3:1][CH2:2][CH2:3][CH2:4][CH2:5][c:6]1[cH:7][c:8]([OH:23])[c:10]([C@@H:13]2[CH:14]=[C:15]([CH3:16])[CH2:17][CH2:18][C@H:19]2[C:20](=[CH2:21])[CH3:22])[c:11]([O:24][H:41])[cH:12]1.[H:901][*:902]';
  const closest = (r: Awaited<ReturnType<typeof renderMol>>) => {
    const bonded = new Set(r.bonds.flatMap((b) => [`${b.a},${b.b}`, `${b.b},${b.a}`]));
    const L = r.bonds.reduce((s, b) => {
      const p = r.atoms.find((a) => a.map === b.a)!;
      const q = r.atoms.find((a) => a.map === b.b)!;
      return s + Math.hypot(p.x - q.x, p.y - q.y);
    }, 0) / r.bonds.length;
    let min = Infinity;
    for (const a of r.atoms) for (const b of r.atoms) {
      if (a.map >= b.map || bonded.has(`${a.map},${b.map}`)) continue;
      min = Math.min(min, Math.hypot(a.x - b.x, a.y - b.y) / L);
    }
    return { min, L };
  };
  it('CBD: no two unbonded atoms drawn closer than 0.9 bond lengths (was 0.58: CH3 on the phenol OH)', async () => {
    const rd = await getRDKit();
    const r = renderMol(rd, CBD, { width: 360, height: 260, lonePairs: true });
    expect(closest(r).min).toBeGreaterThanOrEqual(0.9);
  });
  it('reagent fragments are not packed against the substrate', async () => {
    const rd = await getRDKit();
    const r = renderMol(rd, '[CH3:1]/[CH:2]=[CH:3]\\[CH2:4][CH3:5].[Br:10][Br:11]', { width: 360, height: 260, lonePairs: true });
    expect(closest(r).min).toBeGreaterThanOrEqual(1.4);
  });
  it('keeps the stereo of the input (wedges re-perceived from the new coordinates)', async () => {
    const rd = await getRDKit();
    const r = renderMol(rd, CBD, { width: 360, height: 260, lonePairs: false });
    expect(r.stereoKept).toBe(true);
  });
  it('autoSize grows the canvas for a large molecule so bonds are not shrunk below ~30 px', async () => {
    const rd = await getRDKit();
    const r = renderMol(rd, CBD, { width: 360, height: 260, lonePairs: false, autoSize: true });
    expect(r.width).toBeGreaterThan(360);
    expect(closest(r).L).toBeGreaterThanOrEqual(30);
    const small = renderMol(rd, '[OH-:1].[CH3:2][Br:3]', { width: 360, height: 260, lonePairs: false, autoSize: true });
    expect(small.width).toBe(360);
    expect(small.height).toBe(260);
  });
});
