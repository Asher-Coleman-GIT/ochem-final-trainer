import { describe, it, expect } from 'vitest';
import { chairGeometry, chairFace, CHAIR_POSITIONS, newmanAngles } from './geometry';
import { ringFlip } from '../engine/grade';
import type { ChairPos } from '../engine/types';

const shoelace = (g: { x: number; y: number }[]) => {
  // SVG coords (y down): positive = clockwise as seen on screen
  let a = 0;
  for (let i = 0; i < 6; i++) { const p = g[i], q = g[(i + 1) % 6]; a += p.x * q.y - q.x * p.y; }
  return a;
};

for (const flipped of [false, true]) {
  describe(`chairGeometry (${flipped ? 'chair B, ring-flipped' : 'chair A'})`, () => {
    const g = chairGeometry(undefined, undefined, flipped);
    it('C1 is the right-hand tip; up in A, down in B; C4 is the left tip', () => {
      expect(Math.max(...g.map((c) => c.x))).toBeCloseTo(g[0].x);
      expect(Math.min(...g.map((c) => c.x))).toBeCloseTo(g[3].x);
      expect(g[0].up).toBe(!flipped);
      expect(g[3].up).toBe(flipped);
    });
    it('numbering is clockwise on screen', () => {
      expect(shoelace(g)).toBeGreaterThan(0);
    });
    it('axial bonds are vertical and alternate (A: up on odd carbons; B: up on even carbons)', () => {
      g.forEach((c, i) => {
        expect(c.ax.x).toBeCloseTo(c.x, 6);
        const upCarbon = flipped ? i % 2 === 1 : i % 2 === 0;
        expect(c.up).toBe(upCarbon);
        expect(c.ax.y < c.y).toBe(upCarbon);
      });
    });
    it('equatorial bond on Ci points along C(i+2)->C(i+1) (parallel to both once-removed bonds, outward)', () => {
      g.forEach((c, i) => {
        const p = g[(i + 1) % 6], q = g[(i + 2) % 6];
        const bx = p.x - q.x, by = p.y - q.y, bl = Math.hypot(bx, by);
        const dx = c.eq.x - c.x, dy = c.eq.y - c.y, dl = Math.hypot(dx, dy);
        expect(dx / dl).toBeCloseTo(bx / bl, 6);
        expect(dy / dl).toBeCloseTo(by / bl, 6);
        const r = g[(i + 5) % 6], s2 = g[(i + 4) % 6];
        expect(Math.abs(dx * (s2.y - r.y) - dy * (s2.x - r.x)) / (dl * Math.hypot(s2.x - r.x, s2.y - r.y))).toBeLessThan(1e-9);
      });
      expect(g[0].eq.x).toBeGreaterThan(g[0].x);
      expect(g[3].eq.x).toBeLessThan(g[3].x);
    });
    it('every tap target is >= 36 px from every other target and from every other ring atom', () => {
      const pts = g.flatMap((c, i) => [{ ...c.ax, own: i }, { ...c.eq, own: i }]);
      for (let i = 0; i < pts.length; i++) {
        for (let j = i + 1; j < pts.length; j++) expect(Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y)).toBeGreaterThanOrEqual(36);
        g.forEach((c, k) => { if (k !== pts[i].own) expect(Math.hypot(pts[i].x - c.x, pts[i].y - c.y)).toBeGreaterThanOrEqual(36); });
      }
    });
  });
}

describe('ring flip A -> B', () => {
  it('ringFlip(pos) keeps every substituent on the same face (up stays up)', () => {
    const A = chairGeometry(), B = chairGeometry(undefined, undefined, true);
    for (const pos of CHAIR_POSITIONS) {
      const flippedPos = Object.keys(ringFlip({ [pos]: 'X' }))[0] as ChairPos;
      expect(chairFace(B, flippedPos)).toBe(chairFace(A, pos));
    }
    // the cis example: 1ax + 2eq are both up in A, and 1eq + 2ax are both up in B
    expect([chairFace(A, '1ax'), chairFace(A, '2eq'), chairFace(B, '1eq'), chairFace(B, '2ax')]).toEqual(['up', 'up', 'up', 'up']);
  });
});

describe('newmanAngles', () => {
  it('staggered: back[j] anti to front[(j+2)%3]; eclipsed: back[j] near front[j]', () => {
    const s = newmanAngles(60);
    for (let j = 0; j < 3; j++) {
      const d = (((s.back[j] - s.front[(j + 2) % 3]) % 360) + 360) % 360;
      expect(d).toBeCloseTo(180);
    }
    const e = newmanAngles(0);
    for (let j = 0; j < 3; j++) expect(Math.abs(e.back[j] - e.front[j])).toBeLessThanOrEqual(20);
  });
});
