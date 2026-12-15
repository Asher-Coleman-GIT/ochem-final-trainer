import { describe, expect, it } from 'vitest';
import type { Arrow } from '../engine/types';
import type { RenderedMol } from './molsvg';
import { checkArrow, HEAD_ANGLE_MAX } from './arrowcheck';
import { HEAD, type ArrowGeom, type Pt } from './interaction';

// A hand-built drawing (bond length 40 px): N1 feeds a lone pair to C2, which has H3 beside it.
const L = 40;
const atom = (map: number, symbol: string, x: number, y: number, lpPos: Pt[] = []) =>
  ({ map, symbol, x, y, lonePairs: lpPos.length ? 1 : 0, charge: 0, lpPos });
const mol = {
  svg: '', width: 400, height: 300, stereoKept: true, graph: undefined,
  atoms: [atom(1, 'N', 100, 150, [{ x: 92, y: 140 }]), atom(2, 'C', 200, 150), atom(3, 'H', 200 - 0.03 * L, 150 - 0.48 * L)],
  bonds: [{ a: 2, b: 3, x: 200 - 0.015 * L, y: 150 - 0.24 * L, order: 1 }],
} as unknown as RenderedMol;
const arrow: Arrow = { from: { kind: 'lone_pair', atom: 1 }, to: { kind: 'new_bond', atoms: [1, 2] } };

/** A curve from the N lone pair whose head tip sits at `tip`, its axis pointing along `deg` (0 = +x, y down). */
function geomWithHead(tip: Pt, deg: number): ArrowGeom {
  const u = { x: Math.cos((deg * Math.PI) / 180), y: Math.sin((deg * Math.PI) / 180) };
  const end = { x: tip.x - u.x * HEAD.tip, y: tip.y - u.y * HEAD.tip };
  const ctrl = { x: end.x - u.x * 1.2 * L, y: end.y - u.y * 1.2 * L };
  const start = { x: 92, y: 140 };
  return { start, ctrl, end, d: `M ${start.x} ${start.y} Q ${ctrl.x} ${ctrl.y} ${end.x} ${end.y}` };
}
const check = (g: ArrowGeom) => checkArrow(mol, arrow, g, L, new Map());

describe('checkArrow head direction', () => {
  it('accepts a head aimed straight at its target', () => {
    const r = check(geomWithHead({ x: 200 - 0.3 * L, y: 150 }, 0));
    expect(r.headOk).toBe(true);
    expect(r.headAngle).toBeLessThan(1);
    expect(r.headAxisFirst).toBeUndefined();
  });

  it('rejects a head aimed at another atom', () => {
    // tip beside C2, but the axis runs up at H3
    const r = check(geomWithHead({ x: 200 - 0.05 * L, y: 150 - 0.3 * L }, -90));
    expect(r.headAngle).toBeGreaterThan(HEAD_ANGLE_MAX);
    expect(r.headAxisFirst).toBe('H3');
  });

  it('rejects a head that is nearest its target and within the angle limit but whose axis runs into a neighbour first', () => {
    // tip 0.39 L from C2 and 0.41 L from H3; C2 is 30° off the axis, but the axis passes H3 (0.28 L off it)
    // before it reaches C2: the head reads as pointing between the two.
    const tip = { x: 200 - 0.33 * L, y: 150 - 0.2 * L };
    const r = check(geomWithHead(tip, 0));
    expect(r.headOk).toBe(true);
    expect(r.headAngle).toBeLessThan(HEAD_ANGLE_MAX);
    expect(r.headAxisFirst).toBe('H3');
  });
});
