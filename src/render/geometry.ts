import type { ChairPos } from '../engine/types';

/**
 * Chair cyclohexane template drawn by the textbook rules: axial bonds exactly vertical, equatorial
 * bonds exactly parallel to the ring bonds once removed (see chairGeometry).
 *
 * Convention (binding for content):
 * - C1 is the right-hand end carbon, which points UP. Numbering runs clockwise as drawn:
 *   C1 right end (up) -> C2 front-right (down) -> C3 front-left (up) -> C4 left end (down)
 *   -> C5 back-left (up) -> C6 back-right (down).
 * - Each carbon has one axial and one equatorial position. Axial is vertical and points the same way as
 *   the carbon's pucker: C1/C3/C5 axial = up, C2/C4/C6 axial = down. The equatorial bond on that carbon
 *   points outward (in 3D also slightly toward the opposite face).
 * - A ring flip keeps every substituent on the same carbon and on the same face (up stays up) but swaps
 *   axial <-> equatorial. The flipped chair is drawn with this SAME template and numbering, so
 *   "1ax" in chair A becomes "1eq" in chair B (see ringFlip in engine/grade.ts).
 */
export interface ChairCarbon { n: number; x: number; y: number; up: boolean; ax: { x: number; y: number }; eq: { x: number; y: number } }

/**
 * Textbook-style chair drawing (Klein's drawing rules), not a photographic projection: the ring is a
 * centrosymmetric hexagon with three pairs of parallel bonds (C1–C2 ∥ C4–C5, C2–C3 ∥ C5–C6,
 * C3–C4 ∥ C6–C1). C2/C3 form the front (lower) long bond, C5/C6 the back (upper) one; C1 is the
 * right-hand tip pointing up, C4 the left-hand tip pointing down.
 *   axial      = exactly vertical; up on C1/C3/C5, down on C2/C4/C6.
 *   equatorial = parallel to the ring bonds once removed, pointing away from the ring:
 *                eq(Ci) has direction C(i+2)→C(i+1) (for a real D3d chair this is exactly the
 *                tetrahedral equatorial direction, by symmetry).
 * Screen coordinates: x right, y DOWN (SVG), origin at ring centre. `scale` = px per unit, `bondLen`
 * = drawn substituent bond length (px). Template proportions were chosen so the 12 tap targets stay
 * ≥ 38 px apart and the drawing fits a 390 px phone screen.
 */
export function chairGeometry(scale = 100, bondLen = 56): ChairCarbon[] {
  const T = { a: 1.05, b: 0.25, p: 0.3, q: 0.4, m: 0.5, n: 0.05 };
  const ring = [[T.a, -T.b], [T.p, T.q], [-T.m, T.n], [-T.a, T.b], [-T.p, -T.q], [T.m, -T.n]]
    .map(([x, y], i) => ({ x: x * scale, y: y * scale, up: i % 2 === 0 }));
  return ring.map((c, i) => {
    const p = ring[(i + 1) % 6], q = ring[(i + 2) % 6];
    const dx = p.x - q.x, dy = p.y - q.y, l = Math.hypot(dx, dy);
    return {
      n: i + 1, x: c.x, y: c.y, up: c.up,
      ax: { x: c.x, y: c.y + (c.up ? -bondLen : bondLen) },
      eq: { x: c.x + (dx / l) * bondLen, y: c.y + (dy / l) * bondLen },
    };
  });
}

export const CHAIR_POSITIONS: ChairPos[] = ([1, 2, 3, 4, 5, 6] as const).flatMap((n) => [`${n}ax`, `${n}eq`] as ChairPos[]);

/**
 * Newman projection bond angles, in degrees, math convention (0 = right/3 o'clock, 90 = up), going
 * clockwise with index. Convention (binding for content):
 * - front[i] sits at 90 − 120·i: front[0] top, front[1] lower-right, front[2] lower-left.
 * - back[j] sits at 90 − dihedralOffset − 120·j. Staggered (60): back[0] upper-right, back[1] bottom,
 *   back[2] upper-left, so back[j] is anti (180°) to front[(j+2)%3] and gauche to the other two
 *   (e.g. front[0] and back[1] are anti). Eclipsed (0): back[j] eclipses front[j] (drawn with a small
 *   visual offset so it stays visible).
 */
export const ECLIPSED_VISUAL_OFFSET = 20;
export function newmanAngles(dihedralOffset: 0 | 60): { front: number[]; back: number[] } {
  const off = dihedralOffset === 0 ? ECLIPSED_VISUAL_OFFSET : dihedralOffset;
  return {
    front: [0, 1, 2].map((i) => 90 - 120 * i),
    back: [0, 1, 2].map((j) => 90 - off - 120 * j),
  };
}
