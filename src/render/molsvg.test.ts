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
  // Phone tap-target sizes are checked content-wide in phone-targets.test.ts.
  it('mechanism step: substrate, B: and H–A in order', async () => {
    const rd = await getRDKit();
    const r = renderMol(rd, '[CH3:1][CH2:2][CH2:3][OH:4].[*-:900].[H:901][Br:902]', { width: 360, height: 260, lonePairs: true, autoSize: true });
    const sub = xs(r, [1, 2, 3, 4]);
    expect(Math.max(...sub)).toBeLessThan(Math.min(...xs(r, [900])));
    expect(Math.max(...xs(r, [900]))).toBeLessThan(Math.min(...xs(r, [901, 902])));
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

describe('renderMol drawing defects (drawfix)', () => {
  const opts = { width: 360, height: 260, lonePairs: true, autoSize: true };
  it('lone-pair dots clear the drawn label (Br⁻, OH, OsO₄, NH₂⁻, N–H) and every bond', async () => {
    const { drawingProblems } = await import('./drawcheck');
    const rd = await getRDKit();
    for (const smi of [
      '[CH3:21][CH2:20][Br:22].[NH2-:10]',
      '[Br-:1]',
      '[CH3:1][O:2][H:3]',
      '[O:20]=[Os:21](=[O:22])(=[O:23])=[O:24]',
      '[CH3:20][CH2:21][CH2:22][NH:23][H:24]',
    ]) {
      const r = renderMol(rd, smi, opts);
      const d = drawingProblems(r.svg, 1);
      expect(d.dotOnLabel, smi).toBe(0);
      expect(d.dotOnBond, smi).toBe(0);
    }
  });
  it('keeps the four pairs of a lone I⁻ well off its one-stroke glyph', async () => {
    const { glyphBoxes, lonePairDotsOf, rectDist } = await import('./drawcheck');
    const rd = await getRDKit();
    const r = renderMol(rd, '[I-:16]', opts);
    const glyphs = [...glyphBoxes(r.svg).values()].flat();
    const dots = lonePairDotsOf(r.svg);
    expect(dots).toHaveLength(8);
    const iGlyph = glyphs.reduce((a, b) => (b.y1 - b.y0 > a.y1 - a.y0 ? b : a));
    const h = iGlyph.y1 - iGlyph.y0;
    for (const d of dots) for (const g of glyphs) expect(rectDist(d.x, d.y, g)).toBeGreaterThan(d.r + 2);
    // pairs ring the symbol at >= ~0.6 of its height instead of hugging the stroke
    for (const p of r.atoms[0].lpPos) expect(Math.hypot(p.x - r.atoms[0].x, p.y - r.atoms[0].y)).toBeGreaterThanOrEqual(0.55 * h);
  });
  it('NaBH₄ final species: no stray "C" label on the ethyl CH₂ (chain not bent near-linear)', async () => {
    const { glyphBoxes } = await import('./drawcheck');
    const rd = await getRDKit();
    const r = renderMol(rd, '[CH3:1][CH2:2][C@:3]([H:20])([O:7][H:42])[CH:4]([CH3:5])[CH3:6].[BH3:21].[CH3:41][O-:40]', opts);
    const idx = r.atoms.findIndex((a) => a.map === 2);
    expect(glyphBoxes(r.svg).has(idx)).toBe(false);
  });
  it('α-pinene and its bromonium / bornyl products: CH₃ labels neither stacked nor on bonds (depiction templates)', async () => {
    const { drawingProblems } = await import('./drawcheck');
    const rd = await getRDKit();
    for (const smi of [
      '[CH3:8][C:2]1=[CH:3][CH2:4][CH:5]2[CH2:7][CH:1]1[C:6]2([CH3:9])[CH3:10].[Br:11][Br:12]',
      '[CH3:8][C:2]13[CH:3]([Br+:11]3)[CH2:4][CH:5]2[CH2:7][CH:1]1[C:6]2([CH3:9])[CH3:10].[Br-:12]',
      '[CH3:8][C:2]12[CH:3]([Br:11])[CH2:4][CH:5]([CH2:7][CH+:1]1)[C:6]2([CH3:9])[CH3:10].[Br-:12]',
      '[CH3:8][C:2]12[CH:3]([Br:11])[CH2:4][CH:5]([CH2:7][CH:1]1[Br:12])[C:6]2([CH3:9])[CH3:10]',
    ]) {
      const r = renderMol(rd, smi, opts);
      expect(r.stereoKept, smi).toBe(true);
      const lens = r.bonds.map((b) => { const p = r.atoms.find((a) => a.map === b.a)!; const q = r.atoms.find((a) => a.map === b.b)!; return Math.hypot(p.x - q.x, p.y - q.y); });
      const d = drawingProblems(r.svg, 0.5, lens.reduce((s, x) => s + x, 0) / lens.length, r.atoms);
      expect({ ...d, smi }).toMatchObject({ labelOnLabel: 0, labelOnBond: 0, labelCrowd: 0, dotOnLabel: 0 });
    }
  });
});

describe('renderMol drawing review fixes', () => {
  const opts = { width: 360, height: 260, lonePairs: true, autoSize: true };
  const pairsOf = (svg: string) => {
    const dots = [...svg.matchAll(/<circle class='lp' cx='([-\d.]+)' cy='([-\d.]+)' r='([-\d.]+)'/g)].map((m) => ({ x: +m[1], y: +m[2], r: +m[3] }));
    const pairs: { x: number; y: number; r: number }[][] = [];
    for (let i = 0; i < dots.length; i += 2) pairs.push([dots[i], dots[i + 1]]);
    return pairs;
  };
  it('an isolated ion with four pairs gets top/right/bottom/left slots, clearly separated pairs', async () => {
    const rd = await getRDKit();
    for (const smi of ['[I-:16]', '[Br-:1]', '[CH3:13][CH2:12][CH2:11][CH2:10][H:6].[I-:16]', '[Cl-:3].[Na+:4]']) {
      const r = renderMol(rd, smi, opts);
      const ion = r.atoms.find((a) => a.lonePairs === 4)!;
      const pairs = pairsOf(r.svg).slice(-4);
      expect(pairs, smi).toHaveLength(4);
      const centres = pairs.map(([a, b]) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }));
      const ang = centres.map((c) => Math.atan2(c.y - ion.y, c.x - ion.x)).sort((a, b) => a - b);
      for (let i = 0; i < 4; i++) {
        const d = ((ang[(i + 1) % 4] - ang[i] + 2 * Math.PI) % (2 * Math.PI)) * 180 / Math.PI;
        expect(d, smi).toBeCloseTo(90, 0);
      }
      const intra = Math.hypot(pairs[0][0].x - pairs[0][1].x, pairs[0][0].y - pairs[0][1].y);
      // dots of a pair do not touch, and neighbouring pairs are further apart than a pair's own dots (2 × dotSep)
      expect(intra, smi).toBeGreaterThan(2 * pairs[0][0].r + 0.5);
      for (let i = 0; i < 4; i++) {
        for (let j = i + 1; j < 4; j++) {
          const gap = Math.min(...pairs[i].flatMap((p) => pairs[j].map((q) => Math.hypot(p.x - q.x, p.y - q.y))));
          expect(gap, smi).toBeGreaterThanOrEqual(1.1 * intra - 0.2);
        }
      }
    }
  });
  it('2,6-dibromobornane: both Br hang down from their carbons, as on the Quiz 3 key', async () => {
    const rd = await getRDKit();
    const r = renderMol(rd, '[CH3:8][C:2]12[CH:3]([Br:11])[CH2:4][CH:5]([CH2:7][CH:1]1[Br:12])[C:6]2([CH3:9])[CH3:10]', opts);
    const at = (m: number) => r.atoms.find((a) => a.map === m)!;
    expect(at(11).y).toBeGreaterThan(at(3).y); // screen y grows downwards
    expect(at(12).y).toBeGreaterThan(at(1).y);
    expect(at(12).y).toBeGreaterThan(at(6).y); // C6-Br points away from the CMe2 bridge
    expect(at(11).y).toBeGreaterThan(at(6).y);
  });
  it('pinane: the CH2 bridge sits clearly apart from the folded CMe2 bridge (an obvious 4-membered ring)', async () => {
    const rd = await getRDKit();
    const r = renderMol(rd, '[CH3:8][C:2]1=[CH:3][CH2:4][CH:5]2[CH2:7][CH:1]1[C:6]2([CH3:9])[CH3:10]', opts);
    const at = (m: number) => r.atoms.find((a) => a.map === m)!;
    const L = Math.hypot(at(2).x - at(3).x, at(2).y - at(3).y);
    expect(Math.hypot(at(6).x - at(7).x, at(6).y - at(7).y) / L).toBeGreaterThanOrEqual(0.8);
  });
});
