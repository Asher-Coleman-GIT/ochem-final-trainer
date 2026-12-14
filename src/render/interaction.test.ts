import { describe, it, expect } from 'vitest';
import { pickTarget, sourceFromTap, arrowFromTap, arrowGeometry, hitArrow, flipPivot, type AtomPos } from './interaction';
import type { MolGraph } from '../engine/molgraph';
import { arrowKey } from '../engine/grade-mechanism';
import type { Arrow } from '../engine/types';

// O(1) ... C(3)–Br(4) laid out on a line; H(5) on C
const atoms: AtomPos[] = [
  { map: 1, x: 0, y: 0, lonePairs: 3 },
  { map: 3, x: 100, y: 0, lonePairs: 0 },
  { map: 4, x: 150, y: 0, lonePairs: 3 },
  { map: 5, x: 100, y: 50, lonePairs: 0 },
];
const bonds = [
  { a: 3, b: 4, x: 125, y: 0 },
  { a: 3, b: 5, x: 100, y: 25 },
];

describe('pickTarget', () => {
  it('picks a bond near its midpoint, else the atom', () => {
    expect(pickTarget(atoms, bonds, 126, 3)).toEqual({ kind: 'bond', atoms: [3, 4] });
    expect(pickTarget(atoms, bonds, 148, 2)).toEqual({ kind: 'atom', map: 4 });
    expect(pickTarget(atoms, bonds, 50, 100)).toBeNull();
  });
  it('scales the atom tap radius to the on-screen size (scale = viewBox px per CSS px)', () => {
    const lone: AtomPos[] = [{ map: 1, x: 0, y: 0, lonePairs: 3 }];
    // 30 viewBox px away: outside the 18 px minimum at scale 1, inside it when the drawing is shown at half size.
    expect(pickTarget(lone, [], 30, 0)).toBeNull();
    expect(pickTarget(lone, [], 30, 0, 1)).toBeNull();
    expect(pickTarget(lone, [], 30, 0, 2)).toEqual({ kind: 'atom', map: 1 });
    // never shrinks below the unscaled minimum when the drawing is enlarged
    expect(pickTarget(lone, [], 17, 0, 0.5)).toEqual({ kind: 'atom', map: 1 });
  });
});

describe('arrowFromTap (controller sink rules)', () => {
  const lp = sourceFromTap({ kind: 'atom', map: 1 });
  const bd = sourceFromTap({ kind: 'bond', atoms: [3, 4] });
  it('lone pair → atom C makes new_bond [A,C]', () => {
    expect(arrowFromTap(lp, { kind: 'atom', map: 3 }, atoms)).toEqual({ from: { kind: 'lone_pair', atom: 1 }, to: { kind: 'new_bond', atoms: [1, 3] } });
  });
  it('lone pair → bond makes a bond sink', () => {
    expect(arrowFromTap(lp, { kind: 'bond', atoms: [3, 4] }, atoms)).toEqual({ from: lp, to: { kind: 'bond', atoms: [3, 4] } });
  });
  it('tapping the source again cancels', () => {
    expect(arrowFromTap(lp, { kind: 'atom', map: 1 }, atoms)).toBe('cancel');
    expect(arrowFromTap(bd, { kind: 'bond', atoms: [4, 3] }, atoms)).toBe('cancel');
  });
  it('bond A–B → A or B is heterolysis onto that atom', () => {
    expect(arrowFromTap(bd, { kind: 'atom', map: 4 }, atoms)).toEqual({ from: bd, to: { kind: 'atom', atom: 4 } });
  });
  it('bond A–B → C outside uses the nearer of A/B as the pivot', () => {
    const a = arrowFromTap(bd, { kind: 'atom', map: 1 }, atoms);
    expect(a).toEqual({ from: bd, to: { kind: 'new_bond', atoms: [3, 1] } });
  });
  it('bond → other bond is a bond sink', () => {
    expect(arrowFromTap(bd, { kind: 'bond', atoms: [3, 5] }, atoms)).toEqual({ from: bd, to: { kind: 'bond', atoms: [3, 5] } });
  });
  it('the SN2 key arrows are reachable by taps', () => {
    const a1 = arrowFromTap(lp, { kind: 'atom', map: 3 }, atoms);
    const a2 = arrowFromTap(bd, { kind: 'atom', map: 4 }, atoms);
    expect(arrowKey(a1 as never)).toBe('lp:1>new_bond:1,3');
    expect(arrowKey(a2 as never)).toBe('bond:3,4>atom:4');
  });
});

// Key arrows bond(A,B) -> new_bond(P,C) must be drawable: the default pivot P follows chemistry, not just distance.
describe('arrowFromTap pivot choice for bond -> outside atom', () => {
  const graph = (atoms: [number, string][], bonds: [number, number, number][]): MolGraph => ({
    atoms: new Map(atoms.map(([m, symbol]) => [m, { map: m, symbol, charge: 0, implicitH: 0 }])),
    bonds: new Map(bonds.map(([a, b, o]) => [a < b ? `${a}-${b}` : `${b}-${a}`, o])),
  });
  const P = (map: number, x: number, y: number): AtomPos => ({ map, x, y, lonePairs: 0 });
  it('1,2-shift: the end already bonded to the target is not the pivot (H migrates even though C2 is nearer)', () => {
    const g = graph([[1, 'C'], [2, 'C'], [10, 'H']], [[1, 2, 1], [2, 10, 1]]);
    const pos = [P(1, 0, 0), P(2, 50, 0), P(10, 80, 40)];
    expect(arrowFromTap({ kind: 'bond', atoms: [2, 10] }, { kind: 'atom', map: 1 }, pos, g))
      .toEqual({ from: { kind: 'bond', atoms: [2, 10] }, to: { kind: 'new_bond', atoms: [10, 1] } });
  });
  it('organometallic / hydride reagent: electrons go with C or H, never with the metal', () => {
    const g = graph([[4, 'C'], [20, 'C'], [21, 'Mg'], [30, 'H'], [31, 'Al']], [[20, 21, 1], [30, 31, 1]]);
    const pos = [P(4, 0, 0), P(20, 100, 0), P(21, 40, 0), P(30, 100, 50), P(31, 30, 50)];
    expect(arrowFromTap({ kind: 'bond', atoms: [20, 21] }, { kind: 'atom', map: 4 }, pos, g))
      .toEqual({ from: { kind: 'bond', atoms: [20, 21] }, to: { kind: 'new_bond', atoms: [20, 4] } });
    expect(arrowFromTap({ kind: 'bond', atoms: [31, 30] }, { kind: 'atom', map: 4 }, pos, g))
      .toEqual({ from: { kind: 'bond', atoms: [31, 30] }, to: { kind: 'new_bond', atoms: [30, 4] } });
  });
  it('same element, neither bonded to the target: the nearer end (flipPivot switches ends)', () => {
    const g = graph([[1, 'C'], [2, 'C'], [9, 'H']], [[1, 2, 2]]);
    const pos = [P(1, 0, 0), P(2, 50, 0), P(9, 90, 0)];
    const a = arrowFromTap({ kind: 'bond', atoms: [1, 2] }, { kind: 'atom', map: 9 }, pos, g);
    expect(a).toEqual({ from: { kind: 'bond', atoms: [1, 2] }, to: { kind: 'new_bond', atoms: [2, 9] } });
    expect(flipPivot(a as never)).toEqual({ from: { kind: 'bond', atoms: [1, 2] }, to: { kind: 'new_bond', atoms: [1, 9] } });
  });
  it('flipPivot leaves other arrow shapes alone', () => {
    const lpA = { from: { kind: 'lone_pair', atom: 1 }, to: { kind: 'new_bond', atoms: [1, 3] } } as const;
    expect(flipPivot(lpA as never)).toBeNull();
  });
});

describe('arrowGeometry / hitArrow', () => {
  it('draws a curve and is tappable along its middle only', () => {
    const g = arrowGeometry({ from: { kind: 'lone_pair', atom: 1 }, to: { kind: 'new_bond', atoms: [1, 3] } }, atoms);
    expect(g.d.startsWith('M ')).toBe(true);
    expect(g.end.x).toBeCloseTo(70);
    const mid = { x: 0.25 * g.start.x + 0.5 * g.ctrl.x + 0.25 * g.end.x, y: 0.25 * g.start.y + 0.5 * g.ctrl.y + 0.25 * g.end.y };
    expect(hitArrow([g], mid.x, mid.y)).toBe(0);
    expect(hitArrow([g], g.start.x, g.start.y)).toBeNull();
  });
});

describe('SN2 demo solved by taps on the real render (Node smoke test of the player logic)', () => {
  it('two taps per arrow reproduce the key and grade correct', async () => {
    const { getRDKit } = await import('../engine/rdkit');
    const { renderMol } = await import('./molsvg');
    const { gradeStep } = await import('../engine/grade-mechanism');
    const demo = (await import('../../content/demo.json')).default[0] as unknown as import('../engine/types').MechanismProblem;
    const rd = await getRDKit();
    const step = demo.steps[0];
    const mol = renderMol(rd, step.smiles, { width: 360, height: 260, lonePairs: true });
    const at = (m: number) => mol.atoms.find((a) => a.map === m)!;
    const tap = (x: number, y: number) => pickTarget(mol.atoms, mol.bonds, x, y)!;
    // arrow 1: tap O (selects its lone pair), then tap C
    const a1 = arrowFromTap(sourceFromTap(tap(at(1).x, at(1).y)), tap(at(3).x + 3, at(3).y - 3), mol.atoms) as Arrow;
    // arrow 2: tap the C–Br bond midpoint, then Br
    const b = mol.bonds.find((x) => x.a === 3 && x.b === 4)!;
    const a2 = arrowFromTap(sourceFromTap(tap(b.x + 2, b.y + 2)), tap(at(4).x, at(4).y), mol.atoms) as Arrow;
    expect(gradeStep([a2, a1], step, mol.graph).correct).toBe(true);
    // a backwards arrow (C → O) gets the specific message
    const wrong = arrowFromTap(sourceFromTap(tap(at(3).x, at(3).y)), tap(at(1).x, at(1).y), mol.atoms) as Arrow;
    expect(gradeStep([wrong, a2], step, mol.graph).feedback.join(' ')).toMatch(/backwards|electrons/);
    // geometry exists for every key arrow
    for (const k of step.arrows) expect(arrowGeometry(k, mol.atoms).d).toMatch(/^M /);
  });
});

describe('pickTarget: atoms keep their nearest-center targets (review fix)', () => {
  it('atoms 20 px apart: tap 4 px from A returns atom A, not the bond', () => {
    const at: AtomPos[] = [{ map: 1, x: 100, y: 100, lonePairs: 0 }, { map: 2, x: 120, y: 100, lonePairs: 0 }];
    const bd = [{ a: 1, b: 2, x: 110, y: 100 }];
    expect(pickTarget(at, bd, 104, 100)).toEqual({ kind: 'atom', map: 1 });
  });
  const at50: AtomPos[] = [{ map: 1, x: 0, y: 0, lonePairs: 0 }, { map: 2, x: 50, y: 0, lonePairs: 0 }];
  const bd50 = [{ a: 1, b: 2, x: 25, y: 0 }];
  it('50 px bond: tap at the midpoint returns the bond', () => {
    expect(pickTarget(at50, bd50, 25, 0)).toEqual({ kind: 'bond', atoms: [1, 2] });
  });
  it('50 px bond: tap 12 px from an atom along the bond returns the atom', () => {
    expect(pickTarget(at50, bd50, 12, 0)).toEqual({ kind: 'atom', map: 1 });
    expect(pickTarget(at50, bd50, 38, 0)).toEqual({ kind: 'atom', map: 2 });
  });
});
