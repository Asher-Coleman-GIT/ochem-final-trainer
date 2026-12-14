import { describe, it, expect } from 'vitest';
import { chairGeometry, newmanAngles } from './geometry';

describe('chairGeometry', () => {
  const g = chairGeometry();
  it('C1 is the right-hand end carbon and points up; C4 is the left end and points down', () => {
    expect(Math.max(...g.map((c) => c.x))).toBeCloseTo(g[0].x);
    expect(Math.min(...g.map((c) => c.x))).toBeCloseTo(g[3].x);
    expect(g[0].up).toBe(true);
    expect(g[3].up).toBe(false);
  });
  it('numbering is clockwise on screen (C2/C3 front = lower, C5/C6 back = upper)', () => {
    // shoelace in SVG coords (y down): positive area = clockwise as seen on screen
    let a = 0;
    for (let i = 0; i < 6; i++) { const p = g[i], q = g[(i + 1) % 6]; a += p.x * q.y - q.x * p.y; }
    expect(a).toBeGreaterThan(0);
  });
  it('axial bonds are vertical and alternate up/down starting with C1 up', () => {
    g.forEach((c, i) => {
      expect(c.ax.x).toBeCloseTo(c.x, 6);
      const pointsUp = c.ax.y < c.y;
      expect(pointsUp).toBe(i % 2 === 0);
      expect(c.up).toBe(i % 2 === 0);
    });
  });
  it('equatorial bond on Ci points along C(i+2)->C(i+1) (parallel to the ring bonds once removed, outward)', () => {
    // For a real D3d chair, eq(Ci) = -(C(i+1)->C(i+2)) exactly (e.g. eq(C1) = C3->C2 = outward and slightly down).
    g.forEach((c, i) => {
      const p = g[(i + 1) % 6], q = g[(i + 2) % 6];
      const bx = p.x - q.x, by = p.y - q.y, bl = Math.hypot(bx, by);
      const dx = c.eq.x - c.x, dy = c.eq.y - c.y, dl = Math.hypot(dx, dy);
      expect(dx / dl).toBeCloseTo(bx / bl, 6);
      expect(dy / dl).toBeCloseTo(by / bl, 6);
      // also parallel to the other once-removed bond C(i-1)-C(i-2)
      const r = g[(i + 5) % 6], s2 = g[(i + 4) % 6];
      expect(Math.abs(dx * (s2.y - r.y) - dy * (s2.x - r.x)) / (dl * Math.hypot(s2.x - r.x, s2.y - r.y))).toBeLessThan(1e-9);
    });
    // tips: C1 eq points right, C4 eq points left
    expect(g[0].eq.x).toBeGreaterThan(g[0].x);
    expect(g[3].eq.x).toBeLessThan(g[3].x);
  });
  it('the 12 substituent ends are at least 38 px apart (tap targets do not overlap)', () => {
    const pts = g.flatMap((c) => [c.ax, c.eq]);
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++)
      expect(Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y)).toBeGreaterThanOrEqual(38);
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
