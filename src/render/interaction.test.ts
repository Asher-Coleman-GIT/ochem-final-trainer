import { describe, it, expect } from 'vitest';
import { pickTarget, sourceFromTap, arrowFromTap, arrowGeometry, arrowGeometries, hitArrow, flipPivot, HEAD, type AtomPos, type ArrowGeom } from './interaction';
import type { MolGraph } from '../engine/molgraph';
import { arrowKey } from '../engine/grade-mechanism';
import type { Arrow } from '../engine/types';
import { isProblemFile } from '../engine/content-files';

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
    const mid = { x: 0.25 * g.start.x + 0.5 * g.ctrl.x + 0.25 * g.end.x, y: 0.25 * g.start.y + 0.5 * g.ctrl.y + 0.25 * g.end.y };
    expect(hitArrow([g], mid.x, mid.y)).toBe(0);
    expect(hitArrow([g], g.start.x, g.start.y)).toBeNull();
  });
});

// Geometry rules (display only): heads stop a fixed distance before their target, whatever the arrow's length.
describe('arrowGeometries', () => {
  const L = 50;
  const A = (map: number, x: number, y: number, lonePairs = 0): AtomPos => ({ map, x, y, lonePairs });
  const tipOf = (g: { end: { x: number; y: number }; ctrl: { x: number; y: number } }) => {
    const n = Math.hypot(g.end.x - g.ctrl.x, g.end.y - g.ctrl.y);
    return { x: g.end.x + ((g.end.x - g.ctrl.x) / n) * HEAD.tip, y: g.end.y + ((g.end.y - g.ctrl.y) / n) * HEAD.tip };
  };
  const pts = (g: ArrowGeom) => Array.from({ length: 41 }, (_, i) => {
    const t = i / 40;
    return { x: (1 - t) ** 2 * g.start.x + 2 * (1 - t) * t * g.ctrl.x + t * t * g.end.x, y: (1 - t) ** 2 * g.start.y + 2 * (1 - t) * t * g.ctrl.y + t * t * g.end.y };
  });
  // nucleophile O(1) at the left of a wide row, electrophile C(3) bonded to Br(4) six bond lengths away
  const far = [A(1, 40, 130, 3), A(2, 40 + L, 130), A(3, 40 + 6 * L, 130), A(4, 40 + 7 * L, 130, 3)];
  const farBonds = [{ a: 1, b: 2, x: 40 + L / 2, y: 130 }, { a: 3, b: 4, x: 40 + 6.5 * L, y: 130 }];
  const canvas = { atoms: far, bonds: farBonds, width: 460, height: 260 };
  const sn2: Arrow = { from: { kind: 'lone_pair', atom: 1 }, to: { kind: 'new_bond', atoms: [1, 3] } };

  it('new_bond: the head stops a fixed short distance before a far electrophile (not a fraction of the length)', () => {
    const [g] = arrowGeometries([sn2], canvas);
    const tip = tipOf(g!);
    const d = Math.hypot(tip.x - far[2].x, tip.y - far[2].y);
    expect(d).toBeGreaterThan(0.1 * L);
    expect(d).toBeLessThan(0.45 * L);
  });
  it('the arrowhead points into its target (end tangent aims at the atom)', () => {
    const [g] = arrowGeometries([sn2], canvas);
    const t = { x: g!.end.x - g!.ctrl.x, y: g!.end.y - g!.ctrl.y };
    const v = { x: far[2].x - g!.end.x, y: far[2].y - g!.end.y };
    const cos = (t.x * v.x + t.y * v.y) / Math.hypot(t.x, t.y) / Math.hypot(v.x, v.y);
    expect(cos).toBeGreaterThan(0.99);
  });
  it('bend is capped in bond lengths, not proportional to the arrow length', () => {
    const [g] = arrowGeometries([sn2], canvas);
    const bulge = Math.max(...pts(g!).map((p) => Math.abs(p.y - 130)));
    expect(bulge).toBeLessThan(1.5 * L);
  });
  it('stays inside the canvas: an arrow along the top edge bends down, not out', () => {
    const top = { atoms: far.map((a) => ({ ...a, y: 20 })), bonds: farBonds.map((b) => ({ ...b, y: 20 })), width: 460, height: 260 };
    const top2 = { ...top, atoms: top.atoms, bonds: top.bonds };
    for (const c of [top2, { ...top2, atoms: top2.atoms.map((a) => ({ ...a, y: 240 })), bonds: top2.bonds.map((b) => ({ ...b, y: 240 })) }]) {
      const [g] = arrowGeometries([sn2], c);
      for (const p of pts(g!)) {
        expect(p.y).toBeGreaterThanOrEqual(1);
        expect(p.y).toBeLessThanOrEqual(259);
      }
    }
  });
  it('bends away from an unrelated atom label lying beside the straight path', () => {
    const blocker = A(9, 40 + 3 * L, 130 - 0.5 * L, 3);
    const c = { ...canvas, atoms: [...far, blocker] };
    const g = arrowGeometries([sn2], c)[0]!;
    const near = Math.min(...pts(g).map((p) => Math.hypot(p.x - blocker.x, p.y - blocker.y)));
    expect(near).toBeGreaterThan(0.45 * L);
  });
  it('atom sink (heterolysis): the head lands nearest the leaving atom', () => {
    const lg: Arrow = { from: { kind: 'bond', atoms: [3, 4] }, to: { kind: 'atom', atom: 4 } };
    const g = arrowGeometries([sn2, lg], canvas)[1]!;
    const tip = tipOf(g);
    const ds = far.map((a) => Math.hypot(a.x - tip.x, a.y - tip.y));
    expect(ds.indexOf(Math.min(...ds))).toBe(3);
  });
  it('heterolysis: a short arc off the bond, head beside the leaving atom heading into it along the bond', () => {
    const lg: Arrow = { from: { kind: 'bond', atoms: [3, 4] }, to: { kind: 'atom', atom: 4 } };
    for (const c of [canvas, { ...canvas, atoms: far.map((a) => ({ ...a, y: 20 })), bonds: farBonds.map((b) => ({ ...b, y: 20 })) }]) {
      const g = arrowGeometries([lg], c)[0]!;
      const T = c.atoms[3];
      const tv = { x: g.end.x - g.ctrl.x, y: g.end.y - g.ctrl.y };
      const ang = (v: { x: number; y: number }) => (Math.acos(Math.min(1, (tv.x * v.x + tv.y * v.y) / Math.hypot(tv.x, tv.y) / Math.hypot(v.x, v.y))) * 180) / Math.PI;
      expect(ang({ x: T.x - g.end.x, y: T.y - g.end.y })).toBeLessThan(35); // points into Br
      expect(ang({ x: 1, y: 0 })).toBeLessThan(65); // C→Br direction, not hooking up from below
      const side = Math.sign(g.ctrl.y - T.y);
      expect(side).not.toBe(0);
      expect(Math.sign(g.end.y - T.y)).toBe(side); // head on the side the arc bulges to
      expect(g.end.x).toBeLessThan(T.x); // not past the atom
      for (const p of pts(g)) expect(p.y).toBeGreaterThan(0);
    }
  });
  it('heterolysis of a 3-membered-ring bond arcs outside the ring (bromonium C–Br⁺ → Br⁺)', () => {
    // C1 (100,100), C2 (150,100), Br3 (125,57): ring centroid above the C–C bond
    const ring = { atoms: [A(1, 100, 100), A(2, 150, 100), A(3, 125, 57, 2)], bonds: [{ a: 1, b: 2, x: 125, y: 100 }, { a: 1, b: 3, x: 112.5, y: 78.5 }, { a: 2, b: 3, x: 137.5, y: 78.5 }], width: 300, height: 220 };
    const g = arrowGeometries([{ from: { kind: 'bond', atoms: [1, 3] }, to: { kind: 'atom', atom: 3 } }], ring)[0]!;
    const centroid = { x: 125, y: 85.7 };
    const n = { x: -(57 - 100), y: 125 - 100 }; // normal of C1→Br
    const sideOf = (p: { x: number; y: number }) => Math.sign((p.x - 112.5) * n.x + (p.y - 78.5) * n.y);
    expect(sideOf(g.ctrl)).toBe(-sideOf(centroid));
  });
  it('two arrows of one step do not cross', () => {
    const lg: Arrow = { from: { kind: 'bond', atoms: [3, 4] }, to: { kind: 'atom', atom: 4 } };
    const [g1, g2] = arrowGeometries([sn2, lg], canvas);
    const p = pts(g1!), q = pts(g2!);
    const cross = (a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }, d: { x: number; y: number }) => {
      const o = (p1: typeof a, p2: typeof a, p3: typeof a) => (p2.x - p1.x) * (p3.y - p1.y) - (p2.y - p1.y) * (p3.x - p1.x);
      return o(c, d, a) * o(c, d, b) < 0 && o(a, b, c) * o(a, b, d) < 0;
    };
    let n = 0;
    for (let i = 0; i < 40; i++) for (let j = 0; j < 40; j++) if (cross(p[i], p[i + 1], q[j], q[j + 1])) n++;
    expect(n).toBe(0);
  });
  it('hitArrow uses the same joint geometry the layer draws', () => {
    const geoms = arrowGeometries([sn2], canvas).map((g) => g!);
    const m = pts(geoms[0])[20];
    expect(hitArrow(geoms, m.x, m.y)).toBe(0);
  });
  it('an arrow to an atom that is not drawn gives null (the layer skips it)', () => {
    const bad: Arrow = { from: { kind: 'lone_pair', atom: 1 }, to: { kind: 'new_bond', atoms: [1, 77] } };
    expect(arrowGeometries([bad, sn2], canvas)[0]).toBeNull();
    expect(arrowGeometries([bad, sn2], canvas)[1]).not.toBeNull();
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

describe('arrowGeometries cost (laid out on every tap and render: it must stay interactive)', async () => {
  const fs = await import('fs');
  const path = await import('path');
  const { getRDKit } = await import('../engine/rdkit');
  const { renderMol } = await import('./molsvg');
  const dir = path.resolve(__dirname, '../../content');
  const steps = fs.readdirSync(dir).filter(isProblemFile)
    .flatMap((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) as import('../engine/types').Problem[])
    .flatMap((p) => (p.type === 'mechanism' ? p.steps.map((s, i) => ({ id: `${p.id} step${i + 1}`, ...s })) : []))
    .filter((s) => s.arrows.length);
  const opts = (row: number) => ({ width: 360, height: 260, lonePairs: true, autoSize: true, maxRowWidth: row });

  it('the slowest content steps lay out cold (fresh drawing, nothing cached) in under 60 ms on average', async () => {
    const rd = await getRDKit();
    // cold time of every step at the phone and laptop rows, then re-time the slowest few to average out noise
    const cold = (smiles: string, arrows: Arrow[], row: number) => {
      const mol = renderMol(rd, smiles, opts(row));
      const t0 = performance.now();
      arrowGeometries(arrows, mol);
      return performance.now() - t0;
    };
    const first = steps.flatMap((s) => [8, 20].map((row) => ({ s, row, ms: cold(s.smiles, s.arrows, row) })));
    const slowest = first.sort((a, b) => b.ms - a.ms).slice(0, 5);
    const avg = slowest.map(({ s, row }) => {
      const runs = [0, 1, 2].map(() => cold(s.smiles, s.arrows, row));
      return { id: `${s.id} row${row}`, ms: runs.reduce((t, x) => t + x, 0) / runs.length };
    });
    const worst = avg.reduce((a, b) => (b.ms > a.ms ? b : a));
    expect(worst.ms, `${worst.id} took ${worst.ms.toFixed(1)} ms`).toBeLessThan(60);
  }, 120000);

  it('adding a fifth arrow to a laid-out step only scores the new arrow (under 60 ms), and caching never changes the layout', async () => {
    const rd = await getRDKit();
    const big = steps.reduce((a, b) => (b.smiles.length > a.smiles.length ? b : a));
    const mol = renderMol(rd, big.smiles, opts(8));
    const lp = mol.atoms.filter((a) => a.lonePairs > 0);
    // up to three lone pair → new bond arrows (to atoms across the drawing), the rest bond heterolyses
    const lpArrows = lp.slice(0, 3).map((a, i): Arrow => ({ from: { kind: 'lone_pair', atom: a.map }, to: { kind: 'new_bond', atoms: [a.map, mol.atoms[(i * 7 + 3) % mol.atoms.length].map] } }))
      .filter((a) => a.to.kind === 'new_bond' && a.to.atoms[0] !== a.to.atoms[1]);
    const arrows: Arrow[] = [
      ...lpArrows,
      ...mol.bonds.slice(0, 5 - lpArrows.length).map((b): Arrow => ({ from: { kind: 'bond', atoms: [b.a, b.b] }, to: { kind: 'atom', atom: b.b } })),
    ];
    expect(arrows).toHaveLength(5);
    // best of three fresh drawings, so one GC pause can't fail the timing
    let bestMs = Infinity;
    for (let run = 0; run < 3; run++) {
      const m = renderMol(rd, big.smiles, opts(8));
      for (let k = 1; k < 5; k++) arrowGeometries(arrows.slice(0, k), m);
      const t0 = performance.now();
      arrowGeometries(arrows, m);
      bestMs = Math.min(bestMs, performance.now() - t0);
    }
    expect(bestMs).toBeLessThan(60);
    for (let k = 1; k < 5; k++) arrowGeometries(arrows.slice(0, k), mol);
    const incremental = arrowGeometries(arrows, mol);
    // same answer as a cold layout on a fresh drawing, and as a repeat call
    const fresh = arrowGeometries(arrows, renderMol(rd, big.smiles, opts(8)));
    expect(incremental.map((g) => g?.d)).toEqual(fresh.map((g) => g?.d));
    expect(arrowGeometries(arrows, mol).map((g) => g?.d)).toEqual(fresh.map((g) => g?.d));
    // and the arrow order still matters only through the layout, not the cache
    const reversed = arrowGeometries([...arrows].reverse(), renderMol(rd, big.smiles, opts(8)));
    expect(arrowGeometries([...arrows].reverse(), mol).map((g) => g?.d)).toEqual(reversed.map((g) => g?.d));
  }, 120000);
});

describe('arrowGeometries on degenerate drawings', () => {
  it('never throws and still draws an arrow when atoms coincide', () => {
    const pts: AtomPos[] = [
      { map: 1, x: 50, y: 50, lonePairs: 2 },
      { map: 2, x: 50, y: 50, lonePairs: 0 },
      { map: 3, x: 50.5, y: 50, lonePairs: 0 },
    ];
    const arrows: Arrow[] = [
      { from: { kind: 'lone_pair', atom: 1 }, to: { kind: 'new_bond', atoms: [1, 2] } },
      { from: { kind: 'bond', atoms: [2, 3] }, to: { kind: 'atom', atom: 3 } },
      { from: { kind: 'bond', atoms: [2, 3] }, to: { kind: 'bond', atoms: [1, 2] } },
    ];
    const gs = arrowGeometries(arrows, { atoms: pts, bonds: [{ a: 1, b: 2, x: 50, y: 50 }, { a: 2, b: 3, x: 50.25, y: 50 }] });
    for (const g of gs) {
      expect(g).not.toBeNull();
      expect(g!.d).not.toMatch(/NaN|Infinity/);
    }
  });
});
