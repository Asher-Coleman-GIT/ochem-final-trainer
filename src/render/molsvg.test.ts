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

describe('renderMol fragment row (SMILES order, left → right)', () => {
  const xs = (r: ReturnType<typeof renderMol>, maps: number[]) => r.atoms.filter((a) => maps.includes(a.map)).map((a) => a.x);
  const ys = (r: ReturnType<typeof renderMol>, maps: number[]) => r.atoms.filter((a) => maps.includes(a.map)).map((a) => a.y);
  it('CH3Li + H2O: the fragment written first is drawn on the left, both on one baseline', async () => {
    const rd = await getRDKit();
    for (const smi of ['[CH3:1][Li:2].[OH2:3]', '[OH2:3].[CH3:1][Li:2]']) {
      const r = renderMol(rd, smi, { width: 300, height: 170, lonePairs: false });
      const first = smi.startsWith('[OH2') ? [3] : [1, 2];
      const second = smi.startsWith('[OH2') ? [1, 2] : [3];
      expect(Math.max(...xs(r, first))).toBeLessThan(Math.min(...xs(r, second)));
      const cy = (m: number[]) => (Math.max(...ys(r, m)) + Math.min(...ys(r, m))) / 2;
      expect(Math.abs(cy(first) - cy(second))).toBeLessThan(1);
    }
  });
  it('three bases in a series keep their order and stereo is kept for a drawn racemate', async () => {
    const rd = await getRDKit();
    const r = renderMol(rd, '[cH:1]1[cH:2][cH:3][n:4][cH:5][cH:6]1.[CH2:7]1[CH2:8][CH2:9][NH:10][CH2:11][CH2:12]1.[cH:13]1[cH:14][cH:15][c:16]([NH2:19])[cH:17][cH:18]1', { width: 360, height: 260, lonePairs: false });
    const a = xs(r, [1, 2, 3, 4, 5, 6]);
    const b = xs(r, [7, 8, 9, 10, 11, 12]);
    const c = xs(r, [13, 14, 15, 16, 17, 18, 19]);
    expect(Math.max(...a)).toBeLessThan(Math.min(...b));
    expect(Math.max(...b)).toBeLessThan(Math.min(...c));
    const rac = renderMol(rd, '[CH3:1][C@@H:2]1[CH2:3][CH2:4][CH2:5][CH2:6][C@H:7]1[OH:8].[CH3:11][C@H:12]1[CH2:13][CH2:14][CH2:15][CH2:16][C@@H:17]1[OH:18]', { width: 220, height: 150, lonePairs: false });
    expect(rac.stereoKept).toBe(true);
  });
  it('mechanism step: substrate, B: and H–A in order; atom tap targets on a 390 px phone stay >= 36 CSS px', async () => {
    const rd = await getRDKit();
    const r = renderMol(rd, '[CH3:1][CH2:2][CH2:3][OH:4].[*-:900].[H:901][Br:902]', { width: 360, height: 260, lonePairs: true, autoSize: true });
    const sub = xs(r, [1, 2, 3, 4]);
    expect(Math.max(...sub)).toBeLessThan(Math.min(...xs(r, [900])));
    expect(Math.max(...xs(r, [900]))).toBeLessThan(Math.min(...xs(r, [901, 902])));
    // a 390 px phone shows the canvas ~360 px wide: scale = drawing px per CSS px; radius rule max(18*scale, nn/2)
    const scale = r.width / 360;
    for (const a of r.atoms) expect(hitTest(r.atoms, a.x + 17.5 * Math.max(1, scale), a.y, 18 * Math.max(1, scale))).toBe(a.map);
  });
  it('wraps a long row of reagents into two rows rather than shrinking bonds below ~30 px', async () => {
    const rd = await getRDKit();
    const big = 'CCCCCCC(=O)OCC.CCCCCCC(=O)OCC.CCCCCCC(=O)OCC';
    const { ensureMapped } = await import('../modes/questions/SmilesView');
    const r = renderMol(rd, ensureMapped(rd, big), { width: 360, height: 260, lonePairs: false, autoSize: true });
    const L = r.bonds.reduce((s, b) => {
      const p = r.atoms.find((a) => a.map === b.a)!;
      const q = r.atoms.find((a) => a.map === b.b)!;
      return s + Math.hypot(p.x - q.x, p.y - q.y);
    }, 0) / r.bonds.length;
    expect(L).toBeGreaterThanOrEqual(30);
  });
});

describe('renderMol maxRowWidth (narrow option cards)', () => {
  it('stacks a racemic pair (first enantiomer on top) when the row limit is 7 bond lengths, and keeps stereo', async () => {
    const rd = await getRDKit();
    const { ensureMapped } = await import('../modes/questions/SmilesView');
    const smi = ensureMapped(rd, 'CC[C@@H](Br)[C@@H](C)Br.CC[C@H](Br)[C@H](C)Br');
    const r = renderMol(rd, smi, { width: 220, height: 150, lonePairs: false, autoSize: true, maxRowWidth: 7 });
    expect(r.stereoKept).toBe(true);
    const first = r.atoms.filter((a) => a.map <= 7);
    const second = r.atoms.filter((a) => a.map > 7);
    expect(Math.max(...first.map((a) => a.y))).toBeLessThan(Math.min(...second.map((a) => a.y)));
    const wide = renderMol(rd, smi, { width: 220, height: 150, lonePairs: false, autoSize: true });
    expect(Math.max(...wide.atoms.filter((a) => a.map <= 7).map((a) => a.x))).toBeLessThan(Math.min(...wide.atoms.filter((a) => a.map > 7).map((a) => a.x)));
  });
});

describe('renderMol plus signs', () => {
  it("draws one '+' between each pair of neighbouring reactants, in the gap, only when asked", async () => {
    const rd = await getRDKit();
    const smi = '[OH:1][c:2]1[cH:3][cH:4][cH:5][cH:6][cH:7]1.[CH3:8][C:9](=[O:10])[O-:11]';
    const r = renderMol(rd, smi, { width: 300, height: 170, lonePairs: false, plus: true });
    const signs = [...r.svg.matchAll(/<text class='plus' x='([\d.]+)'/g)].map((m) => Number(m[1]));
    expect(signs).toHaveLength(1);
    const xs = (maps: number[]) => r.atoms.filter((a) => maps.includes(a.map)).map((a) => a.x);
    expect(signs[0]).toBeGreaterThan(Math.max(...xs([1, 2, 3, 4, 5, 6, 7])));
    expect(signs[0]).toBeLessThan(Math.min(...xs([8, 9, 10, 11])));
    expect(renderMol(rd, smi, { width: 300, height: 170, lonePairs: false }).svg).not.toContain("class='plus'");
  });
});

describe('ensureMapped', () => {
  it('keeps fragment order (no canonical reordering)', async () => {
    const rd = await getRDKit();
    const { ensureMapped } = await import('../modes/questions/SmilesView');
    expect(ensureMapped(rd, 'C[Li].O')).toMatch(/^\[CH3:\d+\]\[Li:\d+\]\.\[OH2:\d+\]$/);
    expect(ensureMapped(rd, 'Oc1ccccc1.CC(=O)[O-]').indexOf('[O-')).toBeGreaterThan(ensureMapped(rd, 'Oc1ccccc1.CC(=O)[O-]').indexOf('c'));
  });
});
