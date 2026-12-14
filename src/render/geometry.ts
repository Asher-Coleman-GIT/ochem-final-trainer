import type { ChairPos } from '../engine/types';

/**
 * Chair cyclohexane drawings, by the textbook rules: axial bonds exactly vertical, equatorial bonds
 * exactly parallel to the ring bonds once removed (see chairGeometry).
 *
 * Convention (binding for content):
 * - Both chairs: C1 is the right-hand tip carbon and numbering runs clockwise as drawn.
 * - Chair A ("as drawn"): C1 tip points UP. C1 right tip (up) -> C2 front-right (down) -> C3 (up)
 *   -> C4 left tip (down) -> C5 (up) -> C6 (down). Axial up on C1/C3/C5, down on C2/C4/C6.
 * - Chair B (the ring-flipped chair): in a ring flip every carbon's pucker inverts, so B is drawn as the
 *   textbook "other chair" (x-mirror of A) with C1 at the right-hand tip, which is now the low "foot"
 *   and a DOWN carbon. Axial up on C2/C4/C6, down on C1/C3/C5.
 * - Each carbon has one axial and one equatorial position; the equatorial bond points outward and in 3D
 *   slightly toward the face opposite its axial bond. So "up face" = axial on an up carbon or
 *   equatorial on a down carbon.
 * - A ring flip keeps every substituent on the same carbon AND the same face (up stays up) but swaps
 *   axial <-> equatorial: "1ax" (up) in chair A is "1eq" in chair B, still on the up face, because C1 is
 *   a down carbon in B. Content must satisfy chairB === ringFlip(chairA) (engine/grade.ts).
 */
export interface ChairCarbon { n: number; x: number; y: number; up: boolean; ax: { x: number; y: number }; eq: { x: number; y: number } }

/**
 * Template slots S1..S6 (normalized, y DOWN): a real chair projection (centrosymmetric, three pairs of
 * parallel ring bonds). S1 right tip (up), S2 front-right (down), S3 (up), S4 left tip (down), S5 (up), S6 (down).
 */
const SLOTS: [number, number][] = [[1.019, -0.366], [0.729, 0.533], [-0.289, 0.055], [-1.019, 0.366], [-0.729, -0.533], [0.289, -0.055]];

/**
 * @param flipped false = chair A (C1..C6 on slots S1..S6); true = chair B, the ring-flipped chair:
 *   the x-mirror of the template with C1..C6 on mirrored slots S4,S3,S2,S1,S6,S5 (C1 = right tip, down;
 *   still clockwise because mirroring and reversing the order cancel).
 *   axial      = exactly vertical; up on up carbons.
 *   equatorial = eq(Ci) has direction C(i+2)→C(i+1), i.e. parallel to the ring bonds once removed and
 *                pointing outward (for a real D3d chair this is exactly the tetrahedral equatorial direction).
 * Screen coordinates: x right, y DOWN (SVG), origin at ring centre. `scale` = px per unit, `bondLen`
 * = drawn substituent bond length (px).
 */
export function chairGeometry(scale = 105, bondLen = 50, flipped = false): ChairCarbon[] {
  const slots = SLOTS.map(([x, y], i) => ({ x: x * scale, y: y * scale, up: i % 2 === 0 }));
  const ring = flipped ? [3, 2, 1, 0, 5, 4].map((k) => ({ ...slots[k], x: -slots[k].x })) : slots;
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

/** Which face ('up' | 'down') a position's substituent is on in a given chair drawing. */
export function chairFace(g: ChairCarbon[], pos: ChairPos): 'up' | 'down' {
  const c = g[Number(pos[0]) - 1];
  const axial = pos.endsWith('ax');
  return c.up === axial ? 'up' : 'down';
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
