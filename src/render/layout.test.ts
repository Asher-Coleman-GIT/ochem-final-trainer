import { describe, it, expect } from 'vitest';
import { closestNonBonded, relieveClashes, separateFragments, FRAG_GAP } from './layout';

describe('separateFragments', () => {
  it('pushes a reagent packed 0.67 bond lengths from the substrate out to >= FRAG_GAP', () => {
    // C–C–C chain (bond 1.5) and a Br–Br placed 1.0 below its first atom (RDKit's packing)
    const pos = [{ x: 0, y: 0 }, { x: 1.5, y: 0 }, { x: 3, y: 0 }, { x: 0, y: 1 }, { x: 1.3, y: 1.75 }];
    const bonds: [number, number][] = [[0, 1], [1, 2], [3, 4]];
    expect(closestNonBonded(pos, bonds).inter).toBeLessThan(1);
    const out = separateFragments(pos, bonds);
    expect(closestNonBonded(out, bonds).inter).toBeGreaterThanOrEqual(FRAG_GAP - 1e-6);
    // largest fragment does not move; the moved fragment keeps its shape
    expect(out.slice(0, 3)).toEqual(pos.slice(0, 3));
    expect(Math.hypot(out[3].x - out[4].x, out[3].y - out[4].y)).toBeCloseTo(Math.hypot(1.3, 0.75), 6);
  });
  it('leaves a single fragment unchanged', () => {
    const pos = [{ x: 0, y: 0 }, { x: 1.5, y: 0 }];
    expect(separateFragments(pos, [[0, 1]])).toEqual(pos);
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
  it('does nothing when there is no clash', () => {
    const pos = [{ x: 0, y: 0 }, { x: 1.5, y: 0 }, { x: 2.25, y: 1.3 }];
    expect(relieveClashes(pos, [[0, 1], [1, 2]])).toEqual(pos);
  });
});
