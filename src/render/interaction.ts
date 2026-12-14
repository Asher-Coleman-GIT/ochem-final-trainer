import type { Arrow, ElectronSource } from '../engine/types';
import { hitTest } from './molsvg';
import { bondKey, type MolGraph } from '../engine/molgraph';

/** Electropositive elements (metals and boron): a bond to one of these never "keeps" the electrons. */
const ELECTROPOSITIVE = new Set(['Li', 'Na', 'K', 'Mg', 'Al', 'B', 'Cr', 'Zn', 'Cu', 'Pd', 'Os', 'Fe']);

export interface Pt { x: number; y: number }
export interface AtomPos extends Pt { map: number; lonePairs: number; lpPos?: Pt[] }
export interface BondPos extends Pt { a: number; b: number }
export type TapTarget = { kind: 'atom'; map: number } | { kind: 'bond'; atoms: [number, number] };

/** Maximum bond-midpoint tap radius (px); scaled down to 0.3 × the bond's drawn length for short bonds. */
export const BOND_TAP_RADIUS = 14;

/** Minimum atom tap radius in CSS px: an 18 px radius is a 36 px target on screen (CLAUDE.md §7). */
export const ATOM_TAP_RADIUS = 18;

/**
 * Nearest tap target. Atoms use hitTest's radius rule with a minimum radius of 18 on-screen px; a bond
 * midpoint is a candidate within min(14 on-screen px, 0.3 × bond length) and wins only when it is
 * strictly closer than the hit atom center. `scale` = drawing (viewBox) px per on-screen CSS px, so the
 * targets stay finger-sized when the drawing is shrunk to fit a phone (never smaller than at scale 1).
 */
export function pickTarget(atoms: AtomPos[], bonds: BondPos[], x: number, y: number, scale = 1): TapTarget | null {
  const k = Math.max(1, scale);
  const atomMap = hitTest(atoms, x, y, ATOM_TAP_RADIUS * k);
  const atomD = atomMap === null ? Infinity : (() => {
    const a = atoms.find((q) => q.map === atomMap)!;
    return Math.hypot(a.x - x, a.y - y);
  })();
  let best: BondPos | null = null;
  let bestD = Infinity;
  for (const b of bonds) {
    const pa = atoms.find((q) => q.map === b.a);
    const pb = atoms.find((q) => q.map === b.b);
    const len = pa && pb ? Math.hypot(pa.x - pb.x, pa.y - pb.y) : BOND_TAP_RADIUS / 0.3;
    const r = Math.min(BOND_TAP_RADIUS * k, 0.3 * len);
    const d = Math.hypot(b.x - x, b.y - y);
    if (d <= r && d < bestD) { best = b; bestD = d; }
  }
  if (best && bestD < atomD) return { kind: 'bond', atoms: [best.a, best.b] };
  return atomMap === null ? null : { kind: 'atom', map: atomMap };
}

const samePair = (p: [number, number], q: [number, number]) =>
  (p[0] === q[0] && p[1] === q[1]) || (p[0] === q[1] && p[1] === q[0]);

/** Tap with no source selected: atoms select their lone pair, bonds select the bond. */
export function sourceFromTap(t: TapTarget): ElectronSource {
  return t.kind === 'atom' ? { kind: 'lone_pair', atom: t.map } : { kind: 'bond', atoms: t.atoms };
}

/**
 * Second tap: resolve the sink. Returns 'cancel' when the source itself is tapped again.
 *  - lone pair on A: atom C≠A → new_bond [A,C]; bond → bond sink.
 *  - bond A–B: A or B → atom sink (heterolysis); C ∉ {A,B} → new_bond from a pivot P ∈ {A,B} (see
 *    choosePivot; flipPivot gives the other end); bond → bond sink.
 */
export function arrowFromTap(src: ElectronSource, t: TapTarget, atoms: AtomPos[], graph?: MolGraph): Arrow | 'cancel' {
  if (src.kind === 'lone_pair') {
    if (t.kind === 'atom') {
      if (t.map === src.atom) return 'cancel';
      return { from: src, to: { kind: 'new_bond', atoms: [src.atom, t.map] } };
    }
    return { from: src, to: { kind: 'bond', atoms: t.atoms } };
  }
  if (t.kind === 'bond') {
    if (samePair(t.atoms, src.atoms)) return 'cancel';
    return { from: src, to: { kind: 'bond', atoms: t.atoms } };
  }
  const [a, b] = src.atoms;
  if (t.map === a || t.map === b) return { from: src, to: { kind: 'atom', atom: t.map } };
  return { from: src, to: { kind: 'new_bond', atoms: [choosePivot(a, b, t.map, atoms, graph), t.map] } };
}

/**
 * Which end of bond A–B forms the new bond to C:
 *  1. not an end that is already bonded to C (1,2-shifts: the migrating H/C is the pivot);
 *  2. not a metal/boron end (C–MgBr, H–AlH3⁻, C–BR2: electrons go with C or H);
 *  3. otherwise the end drawn nearer to C. The user can switch ends with flipPivot ("other end" button).
 */
function choosePivot(a: number, b: number, c: number, atoms: AtomPos[], graph?: MolGraph): number {
  if (graph) {
    const bonded = (x: number) => (graph.bonds.get(bondKey(x, c)) ?? 0) > 0;
    if (bonded(a) !== bonded(b)) return bonded(a) ? b : a;
    const ep = (x: number) => ELECTROPOSITIVE.has(graph.atoms.get(x)?.symbol ?? '');
    if (ep(a) !== ep(b)) return ep(a) ? b : a;
  }
  const p = (m: number) => atoms.find((x) => x.map === m)!;
  const pc = p(c);
  const da = Math.hypot(p(a).x - pc.x, p(a).y - pc.y);
  const db = Math.hypot(p(b).x - pc.x, p(b).y - pc.y);
  return da <= db ? a : b;
}

/** The same bond → new_bond arrow with the other end of the source bond as the pivot; null for other shapes. */
export function flipPivot(arrow: Arrow): Arrow | null {
  if (arrow.from.kind !== 'bond' || arrow.to.kind !== 'new_bond') return null;
  const [s1, s2] = arrow.from.atoms;
  const [t1, t2] = arrow.to.atoms;
  const pivot = [t1, t2].find((x) => x === s1 || x === s2);
  if (pivot === undefined) return null;
  const c = pivot === t1 ? t2 : t1;
  if (c === s1 || c === s2) return null;
  return { from: arrow.from, to: { kind: 'new_bond', atoms: [pivot === s1 ? s2 : s1, c] } };
}

const mid = (p: Pt, q: Pt): Pt => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
const lerp = (p: Pt, q: Pt, t: number): Pt => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });

export interface ArrowGeom { start: Pt; end: Pt; ctrl: Pt; d: string }

/** Curved (quadratic) path for an arrow, in the molecule's pixel space. */
export function arrowGeometry(arrow: Arrow, atoms: AtomPos[]): ArrowGeom {
  const p = (m: number): AtomPos => {
    const a = atoms.find((x) => x.map === m);
    if (!a) throw new Error(`arrow references atom ${m} not on screen`);
    return a;
  };
  let start: Pt;
  if (arrow.from.kind === 'lone_pair') {
    const a = p(arrow.from.atom);
    start = a.lpPos && a.lpPos.length ? a.lpPos[0] : a;
    if (arrow.to.kind !== 'atom') {
      // Use the lone pair facing the partner atom.
      const other = arrow.to.atoms[0] === a.map ? arrow.to.atoms[1] : arrow.to.atoms[0];
      const o = atoms.find((x) => x.map === other);
      if (o && a.lpPos && a.lpPos.length > 1) {
        start = a.lpPos.reduce((best, q) => (Math.hypot(q.x - o.x, q.y - o.y) < Math.hypot(best.x - o.x, best.y - o.y) ? q : best));
      }
    }
  } else {
    start = mid(p(arrow.from.atoms[0]), p(arrow.from.atoms[1]));
  }
  let end: Pt;
  if (arrow.to.kind === 'atom' && arrow.from.kind === 'bond' && arrow.from.atoms.includes(arrow.to.atom)) {
    // Heterolysis: arc from the bond's middle around to the receiving atom, off to one side of the bond.
    const t = p(arrow.to.atom);
    const o = p(arrow.from.atoms[0] === t.map ? arrow.from.atoms[1] : arrow.from.atoms[0]);
    const L = Math.max(1, Math.hypot(t.x - o.x, t.y - o.y));
    const n = { x: -(t.y - o.y) / L, y: (t.x - o.x) / L };
    start = { x: start.x + n.x * 0.12 * L, y: start.y + n.y * 0.12 * L };
    end = { x: t.x + n.x * 0.32 * L, y: t.y + n.y * 0.32 * L };
  } else if (arrow.to.kind === 'atom') {
    const target = p(arrow.to.atom);
    end = lerp(target, start, Math.min(0.4, 14 / Math.max(1, Math.hypot(target.x - start.x, target.y - start.y))));
  } else if (arrow.to.kind === 'bond') {
    end = mid(p(arrow.to.atoms[0]), p(arrow.to.atoms[1]));
  } else {
    // new bond: point between the two atoms, closer to the electrophile (the atom not supplying electrons)
    const [x, y] = arrow.to.atoms;
    const fromAtoms = arrow.from.kind === 'lone_pair' ? [arrow.from.atom] : arrow.from.atoms;
    const nuc = fromAtoms.includes(x) ? x : fromAtoms.includes(y) ? y : x;
    const elec = nuc === x ? y : x;
    end = lerp(p(nuc), p(elec), 0.7);
  }
  const len = Math.hypot(end.x - start.x, end.y - start.y);
  const bend = Math.max(16, len * 0.35);
  const m = mid(start, end);
  const nx = len ? -(end.y - start.y) / len : 0;
  const ny = len ? (end.x - start.x) / len : -1;
  const ctrl = { x: m.x + nx * bend, y: m.y + ny * bend };
  const f = (n: number) => n.toFixed(1);
  return { start, end, ctrl, d: `M ${f(start.x)} ${f(start.y)} Q ${f(ctrl.x)} ${f(ctrl.y)} ${f(end.x)} ${f(end.y)}` };
}

const qpt = (g: ArrowGeom, t: number): Pt => ({
  x: (1 - t) ** 2 * g.start.x + 2 * (1 - t) * t * g.ctrl.x + t * t * g.end.x,
  y: (1 - t) ** 2 * g.start.y + 2 * (1 - t) * t * g.ctrl.y + t * t * g.end.y,
});

/** Index of the arrow whose middle section (t in 0.2..0.8) passes within `tol` px of (x,y). */
export function hitArrow(geoms: ArrowGeom[], x: number, y: number, tol = 12): number | null {
  let best: number | null = null;
  let bestD = Infinity;
  geoms.forEach((g, i) => {
    for (let t = 0.2; t <= 0.8001; t += 0.05) {
      const q = qpt(g, t);
      const d = Math.hypot(q.x - x, q.y - y);
      if (d <= tol && d < bestD) { best = i; bestD = d; }
    }
  });
  return best;
}
