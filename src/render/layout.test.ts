import { describe, it, expect } from 'vitest';
import { arrangeFragments, closestNonBonded, relieveClashes, FRAG_GAP, ROW_MAX_W } from './layout';
import type { P } from './layout';

type Frag = { atoms: number[] };
const L = 1.5;
/** fragments of a position list: connected components, ordered by lowest atom index */
function frags(n: number, bonds: [number, number][]): Frag[] {
  const parent = Array.from({ length: n }, (_, i) => i);
  const f = (i: number): number => (parent[i] === i ? i : (parent[i] = f(parent[i])));
  for (const [a, b] of bonds) parent[f(a)] = f(b);
  const groups = new Map<number, number[]>();
  for (let i = 0; i < n; i++) { const r = f(i); if (!groups.has(r)) groups.set(r, []); groups.get(r)!.push(i); }
  return [...groups.values()].sort((a, b) => a[0] - b[0]).map((atoms) => ({ atoms }));
}
const box = (pos: P[], atoms: number[]) => {
  const xs = atoms.map((i) => pos[i].x);
  const ys = atoms.map((i) => pos[i].y);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
};
/** a horizontal chain of k atoms starting at (x, y) */
function chain(start: number, k: number, x: number, y: number): { pos: P[]; bonds: [number, number][] } {
  const pos: P[] = [];
  const bonds: [number, number][] = [];
  for (let i = 0; i < k; i++) { pos.push({ x: x + i * L, y }); if (i) bonds.push([start + i - 1, start + i]); }
  return { pos, bonds };
}
function build(parts: { k: number; x: number; y: number }[]) {
  const pos: P[] = [];
  const bonds: [number, number][] = [];
  for (const p of parts) { const c = chain(pos.length, p.k, p.x, p.y); pos.push(...c.pos); bonds.push(...c.bonds); }
  return { pos, bonds };
}

describe('arrangeFragments', () => {
  // RDKit-like input: second fragment placed ABOVE-LEFT of the first, third packed below.
  const { pos, bonds } = build([{ k: 3, x: 0, y: 0 }, { k: 2, x: -4, y: 3 }, { k: 4, x: 1, y: -1 }]);

  it('puts fragments left → right in SMILES order (fragment written first is leftmost)', () => {
    const out = arrangeFragments(pos, bonds);
    const fs = frags(pos.length, bonds).map((f) => box(out, f.atoms));
    expect(fs[0].x1).toBeLessThan(fs[1].x0);
    expect(fs[1].x1).toBeLessThan(fs[2].x0);
  });
  it('centres every fragment on a common baseline', () => {
    const out = arrangeFragments(pos, bonds);
    const cy = frags(pos.length, bonds).map((f) => { const b = box(out, f.atoms); return (b.y0 + b.y1) / 2; });
    for (const y of cy) expect(y).toBeCloseTo(cy[0], 6);
  });
  it('leaves FRAG_GAP bond lengths between neighbouring bounding boxes and no overlap', () => {
    const out = arrangeFragments(pos, bonds);
    const fs = frags(pos.length, bonds).map((f) => box(out, f.atoms));
    for (let i = 1; i < fs.length; i++) expect(fs[i].x0 - fs[i - 1].x1).toBeCloseTo(FRAG_GAP * L, 6);
    expect(closestNonBonded(out, bonds).inter).toBeGreaterThanOrEqual(FRAG_GAP - 1e-6);
  });
  it('moves each fragment by a pure translation (shape and therefore stereo kept)', () => {
    const out = arrangeFragments(pos, bonds);
    for (const f of frags(pos.length, bonds)) {
      const [a0, ...rest] = f.atoms;
      const dx = out[a0].x - pos[a0].x;
      const dy = out[a0].y - pos[a0].y;
      for (const i of rest) { expect(out[i].x - pos[i].x).toBeCloseTo(dx, 9); expect(out[i].y - pos[i].y).toBeCloseTo(dy, 9); }
    }
  });
  it('uses the lowest atom index for order, not fragment size or input position', () => {
    // fragment of atoms {0,4} (bonded across the list) and {1,2,3}: {0,4} comes first.
    const p: P[] = [{ x: 10, y: 0 }, { x: 0, y: 0 }, { x: 1.5, y: 0 }, { x: 3, y: 0 }, { x: 11.5, y: 0 }];
    const b: [number, number][] = [[0, 4], [1, 2], [2, 3]];
    const out = arrangeFragments(p, b);
    expect(Math.max(out[0].x, out[4].x)).toBeLessThan(Math.min(out[1].x, out[2].x, out[3].x));
  });
  it('leaves a single fragment unchanged', () => {
    const p = [{ x: 0, y: 0 }, { x: 1.5, y: 0 }];
    expect(arrangeFragments(p, [[0, 1]])).toEqual(p);
  });
  it('handles single-atom fragments (B:, OH−) in the row', () => {
    const p: P[] = [{ x: 0, y: 0 }, { x: 0.3, y: 0.2 }, { x: 1.5, y: 0 }];
    const out = arrangeFragments(p, [[0, 2]]);
    expect(out[1].x - Math.max(out[0].x, out[2].x)).toBeCloseTo(FRAG_GAP * L, 6);
  });
  it(`wraps into rows (order kept, reading left→right then down) when the row is wider than ROW_MAX_W`, () => {
    // four 6-atom chains: each 5 bond lengths wide; one row would be 4*5 + 3*1.5 = 24.5 > ROW_MAX_W
    const { pos: p, bonds: b } = build([0, 1, 2, 3].map((i) => ({ k: 6, x: 0, y: i * 0.5 })));
    expect(4 * 5 + 3 * FRAG_GAP).toBeGreaterThan(ROW_MAX_W);
    const out = arrangeFragments(p, b);
    const fs = frags(p.length, b).map((f) => box(out, f.atoms));
    // two rows of two, balanced
    expect(fs[0].y0).toBeCloseTo(fs[1].y0, 6);
    expect(fs[2].y0).toBeCloseTo(fs[3].y0, 6);
    expect(fs[0].x1).toBeLessThan(fs[1].x0);
    expect(fs[2].x1).toBeLessThan(fs[3].x0);
    // RDKit y points up: the second row is below the first, with a gap of FRAG_GAP
    expect(fs[0].y0 - fs[2].y1).toBeCloseTo(FRAG_GAP * L, 6);
    // every row fits
    for (const [i, j] of [[0, 1], [2, 3]]) expect((fs[j].x1 - fs[i].x0) / L).toBeLessThanOrEqual(ROW_MAX_W + 1e-9);
    expect(closestNonBonded(out, b).inter).toBeGreaterThanOrEqual(FRAG_GAP - 1e-6);
  });
  it('does not wrap a row that fits', () => {
    const { pos: p, bonds: b } = build([0, 1, 2].map((i) => ({ k: 4, x: 0, y: i })));
    const out = arrangeFragments(p, b);
    const fs = frags(p.length, b).map((f) => box(out, f.atoms));
    expect(new Set(fs.map((f) => f.y0.toFixed(6))).size).toBe(1);
  });
  it('measures the gap from atom labels when per-atom label half-widths are given', () => {
    // CH3–C=O … then H3B–H: the facing ends carry labels 0.9 bond lengths wide
    const { pos: p, bonds: b } = build([{ k: 2, x: 0, y: 0 }, { k: 2, x: 0, y: 2 }]);
    const pad = [0, 0.9, 0.9, 0];
    const out = arrangeFragments(p, b, ROW_MAX_W, 1.2, pad);
    expect((out[2].x - out[1].x) / L).toBeCloseTo(0.9 + 1.2 + 0.9, 6);
  });
  it('a single fragment wider than ROW_MAX_W gets a row of its own', () => {
    const { pos: p, bonds: b } = build([{ k: 3, x: 0, y: 0 }, { k: 20, x: 0, y: 2 }, { k: 3, x: 0, y: 4 }]);
    const out = arrangeFragments(p, b);
    const fs = frags(p.length, b).map((f) => box(out, f.atoms));
    expect(fs[1].y1).toBeLessThan(fs[0].y0);
    expect(fs[2].y1).toBeLessThan(fs[1].y0);
  });
});

describe('relieveClashes', () => {
  it('rotates a terminal substituent off a non-bonded neighbour', () => {
    // a—b—c—d chain with e on b; d curled back so it sits 0.5 bond lengths from e.
    const pos = [
      { x: 0, y: 0 },      // 0 a
      { x: 1.5, y: 0 },    // 1 b
      { x: 2.25, y: 1.3 }, // 2 c
      { x: 1.5, y: 2.6 },  // 3 d (terminal)
      { x: 1.5, y: 1.85 }, // 4 e on b... deliberately close to d
    ];
    const bonds: [number, number][] = [[0, 1], [1, 2], [2, 3], [1, 4]];
    const before = closestNonBonded(pos, bonds).intra;
    const out = relieveClashes(pos, bonds);
    const after = closestNonBonded(out, bonds).intra;
    expect(before).toBeLessThan(0.6);
    expect(after).toBeGreaterThan(before + 0.3);
    // bond lengths preserved
    for (const [a, b] of bonds) {
      expect(Math.hypot(out[a].x - out[b].x, out[a].y - out[b].y)).toBeCloseTo(Math.hypot(pos[a].x - pos[b].x, pos[a].y - pos[b].y), 6);
    }
  });
  it('never bends a CH2 of a chain to near-linear (RDKit then labels that carbon "C")', () => {
    // RDKit's layout of 2-methylpentan-3-ol with explicit H on C3 (NaBH4 mechanism): the ethyl CH3 (0) and
    // the isopropyl CH3 (8) are 1.3 bond lengths apart; swinging CH3 0 about CH2 1 made C0–C1–C2 ≈ 165°.
    const pos: P[] = [
      { x: 0.0, y: 0.0 }, { x: 1.299, y: 0.75 }, { x: 2.5981, y: 0.0 }, { x: 3.8971, y: -0.75 }, { x: 3.3481, y: 1.299 },
      { x: 4.8481, y: 1.299 }, { x: 1.8481, y: -1.299 }, { x: 2.5981, y: -2.5981 }, { x: 0.3481, y: -1.299 },
    ];
    const bonds: [number, number][] = [[0, 1], [1, 2], [2, 3], [2, 4], [4, 5], [2, 6], [6, 7], [6, 8]];
    const out = relieveClashes(pos, bonds, 1.2);
    for (let c = 0; c < pos.length; c++) {
      const nb = bonds.filter((b) => b.includes(c)).map((b) => (b[0] === c ? b[1] : b[0]));
      if (nb.length !== 2) continue;
      const [a, b] = nb.map((i) => out[i]);
      const o = out[c];
      const cos = ((a.x - o.x) * (b.x - o.x) + (a.y - o.y) * (b.y - o.y)) / (Math.hypot(a.x - o.x, a.y - o.y) * Math.hypot(b.x - o.x, b.y - o.y));
      expect(Math.acos(cos) * 180 / Math.PI, `angle at ${c}`).toBeLessThanOrEqual(155);
    }
  });
  it('keeps a linear (alkyne) atom linear', () => {
    // C–C≡C–C drawn linear; a crowding ring atom near the terminal methyl must not bend the alkyne.
    const pos: P[] = [{ x: 0, y: 0 }, { x: 1.5, y: 0 }, { x: 3, y: 0 }, { x: 4.5, y: 0 }, { x: 4.5, y: 0.4 }, { x: 6, y: 0.4 }, { x: 6, y: -1 }];
    const bonds: [number, number][] = [[0, 1], [1, 2], [2, 3], [4, 5], [5, 6], [6, 4]];
    const out = relieveClashes(pos, bonds);
    for (const i of [1, 2]) {
      const a = out[i - 1], c = out[i], b = out[i + 1];
      const cos = ((a.x - c.x) * (b.x - c.x) + (a.y - c.y) * (b.y - c.y)) / (Math.hypot(a.x - c.x, a.y - c.y) * Math.hypot(b.x - c.x, b.y - c.y));
      expect(cos).toBeLessThan(-0.999);
    }
  });
  it('does nothing when there is no clash', () => {
    const pos = [{ x: 0, y: 0 }, { x: 1.5, y: 0 }, { x: 2.25, y: 1.3 }];
    expect(relieveClashes(pos, [[0, 1], [1, 2]])).toEqual(pos);
  });
});

describe('rowMaxForWidth', () => {
  it('fits the row to the displayed width so a bond stays >= 36 CSS px', async () => {
    const { rowMaxForWidth } = await import('./layout');
    expect(rowMaxForWidth(360)).toBe(8); // phone: 360/36 − 1.6 margin
    expect(rowMaxForWidth(860)).toBe(ROW_MAX_W); // laptop: unchanged, capped at ROW_MAX_W
    expect(rowMaxForWidth(775)).toBe(ROW_MAX_W);
    expect(rowMaxForWidth(100)).toBeGreaterThanOrEqual(5); // never below a usable floor
    expect(rowMaxForWidth(0)).toBe(ROW_MAX_W); // not measured yet
  });
});

describe('clashScore', () => {
  it('measures inter-fragment contacts against the gap actually used, so a correct 1.2 gap is not a clash', async () => {
    const { clashScore } = await import('./layout');
    // two ethanes laid out with a 1.2 bond-length gap between plain carbons
    const p: P[] = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2.2, y: 0 }, { x: 3.2, y: 0 }];
    const b: [number, number][] = [[0, 1], [2, 3]];
    expect(clashScore(p, b, 1.2)).toBeCloseTo(1, 5);
    expect(clashScore(p, b, 1.2)).toBeGreaterThanOrEqual(0.8);
    expect(clashScore(p, b, 2.4)).toBeCloseTo(0.5, 5); // half the intended gap is a clash
  });
  it('relieveClashes takes the gap in use and leaves a correctly spaced row alone', () => {
    const p: P[] = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1.5, y: Math.sqrt(3) / 2 }, { x: 2.7, y: Math.sqrt(3) / 2 }, { x: 3.7, y: Math.sqrt(3) / 2 }];
    const b: [number, number][] = [[0, 1], [1, 2], [3, 4]];
    expect(relieveClashes(p, b, 1.2)).toEqual(p);
  });
});
