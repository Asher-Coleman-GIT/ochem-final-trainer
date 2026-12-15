import type { Arrow, ElectronSource } from '../engine/types';
import { hitTest, type RenderedMol } from './molsvg';
import { glyphBoxes, type Rect } from './drawcheck';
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

export interface ArrowGeom { start: Pt; end: Pt; ctrl: Pt; d: string }

/**
 * Arrowhead drawn by ArrowLayer's marker (viewBox 10, refX 8, markerWidth 7, stroke 2.2 → 1.54 px/unit):
 * the tip lies `tip` px beyond the path end, the base `back` px behind it, `half` px either side.
 */
export const HEAD = { tip: 3.1, back: 12.3, half: 7.7 };

/**
 * Where an arrow's electrons go: the receiving atom (atom sink), the electrophile of a new bond (the atom
 * not supplying the electrons), or the midpoint of the bond a π bond forms on. `key` identifies it.
 */
export function arrowTarget(arrow: Arrow, atoms: AtomPos[]): { p: Pt; atom?: number; key: string } {
  const p = (m: number): AtomPos => {
    const a = atoms.find((x) => x.map === m);
    if (!a) throw new Error(`arrow references atom ${m} not on screen`);
    return a;
  };
  if (arrow.to.kind === 'atom') return { p: p(arrow.to.atom), atom: arrow.to.atom, key: `a${arrow.to.atom}` };
  const [x, y] = arrow.to.atoms;
  if (arrow.to.kind === 'bond') return { p: mid(p(x), p(y)), key: `b${Math.min(x, y)}-${Math.max(x, y)}` };
  const fromAtoms = arrow.from.kind === 'lone_pair' ? [arrow.from.atom] : arrow.from.atoms;
  const nuc = fromAtoms.includes(x) ? x : fromAtoms.includes(y) ? y : x;
  const elec = nuc === x ? y : x;
  return { p: p(elec), atom: elec, key: `a${elec}` };
}

/**
 * What arrowGeometries needs from a drawing. A RenderedMol can be passed as is (arrowCanvas derives the
 * rest); bare atoms work too (no canvas bounds, labels estimated from lone pairs / symbols).
 */
export interface ArrowCanvas {
  atoms: AtomPos[];
  bonds?: BondPos[];
  /** viewBox size: curves and heads are kept inside it. */
  width?: number;
  height?: number;
  /** Drawn label glyph boxes by atom map: curves keep off them, heads stop at their edge. */
  labels?: Map<number, Rect[]>;
}

const canvasCache = new WeakMap<RenderedMol, ArrowCanvas>();

/** The ArrowCanvas of a rendered molecule (cached per render). */
export function arrowCanvas(mol: RenderedMol): ArrowCanvas {
  let c = canvasCache.get(mol);
  if (!c) {
    const boxes = glyphBoxes(mol.svg);
    const labels = new Map<number, Rect[]>();
    mol.atoms.forEach((a, i) => {
      const b = boxes.get(i);
      if (b?.length) labels.set(a.map, b);
    });
    c = { atoms: mol.atoms, bonds: mol.bonds, width: mol.width, height: mol.height, labels };
    canvasCache.set(mol, c);
  }
  return c;
}

// (Math.sqrt, not Math.hypot: hypot is several times slower in V8 and this runs ~10^5 times per layout)
const dist = (p: Pt, q: Pt) => { const dx = p.x - q.x; const dy = p.y - q.y; return Math.sqrt(dx * dx + dy * dy); };
const inRect = (p: Pt, r: Rect, pad: number) => p.x >= r.x0 - pad && p.x <= r.x1 + pad && p.y >= r.y0 - pad && p.y <= r.y1 + pad;
const bez = (s: Pt, c: Pt, e: Pt, t: number): Pt => ({
  x: (1 - t) ** 2 * s.x + 2 * (1 - t) * t * c.x + t * t * e.x,
  y: (1 - t) ** 2 * s.y + 2 * (1 - t) * t * c.y + t * t * e.y,
});
function segCross(p1: Pt, p2: Pt, q1: Pt, q2: Pt): boolean {
  const o = (a: Pt, b: Pt, c: Pt) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  return o(q1, q2, p1) * o(q1, q2, p2) < 0 && o(p1, p2, q1) * o(p1, p2, q2) < 0;
}

function segPointDist(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  const ex = p.x - a.x - t * dx;
  const ey = p.y - a.y - t * dy;
  return Math.sqrt(ex * ex + ey * ey);
}

/**
 * Sideways distance from the head's axis (the end tangent) of the curve point 1.3 head-lengths back from
 * the end (or of the start, if the curve is shorter).
 */
export function shaftOffset(S: Pt, ctrl: Pt, end: Pt): number {
  const tv = { x: end.x - ctrl.x, y: end.y - ctrl.y };
  const tn = Math.hypot(tv.x, tv.y) || 1;
  const off = (q: Pt) => Math.abs(((q.x - end.x) * tv.y - (q.y - end.y) * tv.x) / tn);
  for (let i = 200; i >= 0; i--) {
    const q = bez(S, ctrl, end, i / 200);
    if (dist(q, end) >= HEAD.back * 1.3) return off(q);
  }
  return off(S);
}

/**
 * Centroid of the smallest ring (<= 4 atoms) containing bond a–b, or null if the bond is in no such ring
 * (bromonium, epoxide, cyclobutane): there is no room for an arc inside one.
 */
export function smallRingCentroid(a: number, b: number, bonds: { a: number; b: number }[], atoms: AtomPos[]): Pt | null {
  const nb = new Map<number, number[]>();
  for (const x of bonds) {
    nb.set(x.a, [...(nb.get(x.a) ?? []), x.b]);
    nb.set(x.b, [...(nb.get(x.b) ?? []), x.a]);
  }
  // shortest path a → b avoiding the a–b bond itself, at most 3 bonds long
  const prev = new Map<number, number>([[a, -1]]);
  let frontier = [a];
  for (let depth = 0; depth < 3 && !prev.has(b); depth++) {
    const next: number[] = [];
    for (const u of frontier) for (const v of nb.get(u) ?? []) {
      if ((u === a && v === b) || prev.has(v)) continue;
      prev.set(v, u);
      next.push(v);
    }
    frontier = next;
  }
  if (!prev.has(b)) return null;
  const ring: number[] = [];
  for (let v = b; v !== -1; v = prev.get(v)!) ring.push(v);
  const ps = ring.map((m) => atoms.find((x) => x.map === m)).filter((x): x is AtomPos => !!x);
  if (!ps.length) return null;
  return { x: ps.reduce((t, q) => t + q.x, 0) / ps.length, y: ps.reduce((t, q) => t + q.y, 0) / ps.length };
}

/** Typical drawn bond length: mean bond length, else the median nearest-neighbour distance, else 50. */
function bondLength(c: ArrowCanvas): number {
  const pos = new Map(c.atoms.map((a) => [a.map, a]));
  const lens = (c.bonds ?? []).flatMap((b) => {
    const p = pos.get(b.a);
    const q = pos.get(b.b);
    const l = p && q ? dist(p, q) : 0;
    return l > 1 ? [l] : [];
  });
  if (lens.length) return lens.reduce((x, y) => x + y, 0) / lens.length;
  const nn = c.atoms.map((a) => Math.min(...c.atoms.filter((b) => b !== a).map((b) => dist(a, b)))).filter((d) => d > 1 && d < Infinity).sort((x, y) => x - y);
  return nn.length ? nn[Math.floor(nn.length / 2)] : 50;
}

interface Cand {
  g: ArrowGeom; cost: number; tip: Pt; samples: Pt[]; target: string; source: string; atoms: Map<number, Pt>;
  /** Bounding box of the samples and the tip (pairCost's early-out). */
  box: { x0: number; y0: number; x1: number; y1: number };
  /** Creation order (orders the pair-cost cache) and the cached pairCost against later candidates. */
  id: number;
  pairs: Map<Cand, number>;
}
const N_SAMPLES = 32;

/**
 * Candidate curves for one arrow, each scored on its own. Every candidate is a quadratic Bézier from the
 * source to a head that stops a fixed distance before the target — the target's label edge plus a margin
 * (atoms), or just short of the midpoint (π onto a bond) — placed on the line from the control point to
 * the target, so the head always points straight into it. Candidates differ in side and in bend, which
 * is a fixed size in bond lengths (never proportional to the arrow's length).
 */
function candidates(arrow: Arrow, c: ArrowCanvas, L: number): Cand[] | null {
  const pos = new Map(c.atoms.map((a) => [a.map, a]));
  const need = [...(arrow.from.kind === 'lone_pair' ? [arrow.from.atom] : arrow.from.atoms), ...(arrow.to.kind === 'atom' ? [arrow.to.atom] : arrow.to.atoms)];
  if (need.some((m) => !pos.has(m))) return null;
  const T = arrowTarget(arrow, c.atoms);
  const own = new Set(need);
  const ownPos = new Map(need.map((m) => [m, pos.get(m)! as Pt]));
  const symbolOf = (a: AtomPos) => (a as AtomPos & { symbol?: string }).symbol;
  /** Label boxes of an atom: drawn glyphs when known, else a 0.44 L square for a heteroatom. */
  const rects = (m: number): Rect[] => {
    if (c.labels) return c.labels.get(m) ?? [];
    const a = pos.get(m)!;
    const sym = symbolOf(a);
    const labeled = sym ? sym !== 'C' : a.lonePairs > 0;
    const h = 0.22 * L;
    return labeled ? [{ x0: a.x - h, y0: a.y - h, x1: a.x + h, y1: a.y + h }] : [];
  };
  const sinkAtom = arrow.to.kind === 'atom' ? arrow.to.atom : -1;
  const heterolysis = arrow.from.kind === 'bond' && arrow.from.atoms.includes(sinkAtom);

  // tails
  type Start = { p: Pt; cost: number; side?: number };
  let starts: Start[];
  if (arrow.from.kind === 'lone_pair') {
    const a = pos.get(arrow.from.atom)!;
    const dots = (a.lpPos?.length ? a.lpPos : [a]).slice().sort((p, q) => dist(p, T.p) - dist(q, T.p));
    // the dot pair facing the target, or the next one (penalized) if that lets the curve avoid trouble
    starts = dots.slice(0, 2).map((p, i) => ({ p, cost: i === 0 ? 0 : 3 + (4 * (dist(p, T.p) - dist(dots[0], T.p))) / L }));
  } else {
    const [x, y] = arrow.from.atoms;
    const m = mid(pos.get(x)!, pos.get(y)!);
    // heterolysis tails are placed with their shapes below
    starts = heterolysis ? [] : [{ p: m, cost: 0 }];
  }

  // how far before the target the tip stops
  const tipGap = (u: Pt): number => {
    if (arrow.to.kind === 'bond') return 0.1 * L;
    const rs = rects(T.atom!);
    let exit = 0;
    for (let s = 0; s <= L; s += 0.02 * L) {
      const q = { x: T.p.x - u.x * s, y: T.p.y - u.y * s };
      if (rs.some((r) => inRect(q, r, 1))) exit = s;
    }
    return Math.min(0.7 * L, Math.max(0.22 * L, rs.length ? exit + 0.12 * L : 0));
  };

  const W = c.width;
  const H = c.height;
  const others = c.atoms.filter((a) => !own.has(a.map));
  // each unrelated atom with the box of its label glyphs (or just its centre): a cheap pre-check below
  const othersBox = others.map((a) => {
    const rs = rects(a.map);
    const bx = { x0: a.x, y0: a.y, x1: a.x, y1: a.y };
    for (const r of rs) { bx.x0 = Math.min(bx.x0, r.x0); bx.y0 = Math.min(bx.y0, r.y0); bx.x1 = Math.max(bx.x1, r.x1); bx.y1 = Math.max(bx.y1, r.y1); }
    return [a, bx, rs] as const;
  });
  const bondMids = (c.bonds ?? []).map((b) => ({ p: { x: b.x, y: b.y }, key: `b${Math.min(b.a, b.b)}-${Math.max(b.a, b.b)}` }));
  const segs = (c.bonds ?? []).flatMap((b) => {
    const p = pos.get(b.a);
    const q = pos.get(b.b);
    return p && q ? [{ p: p as Pt, q: q as Pt, key: `b${Math.min(b.a, b.b)}-${Math.max(b.a, b.b)}` }] : [];
  });
  // tail rivals: every atom's lone-pair dots (keyed like sourceKey) and bond midpoints
  const lpDots = c.atoms.flatMap((a) => (a.lpPos ?? []).map((p) => ({ key: `l${a.map}`, p: p as Pt })));
  const srcRivals = [...lpDots, ...bondMids.map((b) => ({ key: b.key, p: b.p }))];
  const srcKey = arrow.from.kind === 'lone_pair' && !(pos.get(arrow.from.atom)!.lpPos?.length) ? '' : sourceKey(arrow);
  const out: Cand[] = [];
  // Shapes to score: tail S, control point, head direction u (the head ends `r` before the target along u).
  type Shape = { S: Pt; ctrl: Pt; u: Pt; r: number; cost: number };
  const shapes: Shape[] = [];
  if (heterolysis) {
    // Textbook heterolysis: a short arc bulging off one side of the bond, landing beside the receiving atom
    // and heading into it at 30–60° to the bond (from the bulge side), never hooking back onto it.
    const [fa, fb] = (arrow.from as { atoms: [number, number] }).atoms;
    const o = pos.get(fa === sinkAtom ? fb : fa)!;
    const bl = Math.max(1, dist(T.p, o));
    const d = { x: (T.p.x - o.x) / bl, y: (T.p.y - o.y) / bl };
    const n = { x: -d.y, y: d.x };
    const m = mid(T.p, o);
    // a bond in a 3- or 4-membered ring: only the outside of the ring has room for the arc
    const ringC = smallRingCentroid(fa, fb, c.bonds ?? [], c.atoms);
    const outside = ringC ? Math.sign((m.x - ringC.x) * n.x + (m.y - ringC.y) * n.y) || 1 : 0;
    for (const side of outside ? [outside] : [1, -1]) for (const sh of [0.05, 0.15, 0.25]) {
      // tail just off the bond's middle on the bulge side, nudged toward the bond's other atom
      const S = { x: m.x - d.x * sh * bl + n.x * side * 0.1 * bl, y: m.y - d.y * sh * bl + n.y * side * 0.1 * bl };
      for (const deg of [50, 40, 60]) for (const k of [0, 0.25, 0.5]) {
        const th = (deg * Math.PI) / 180;
        const u = { x: d.x * Math.cos(th) - n.x * side * Math.sin(th), y: d.y * Math.cos(th) - n.y * side * Math.sin(th) };
        const r = tipGap(u) + HEAD.tip;
        const end = { x: T.p.x - u.x * r, y: T.p.y - u.y * r };
        // control point far enough behind the head that the shaft runs into the head's base
        const back = Math.max(0.55 * L, 2 * HEAD.back) + k * L;
        const ctrl = { x: end.x - u.x * back, y: end.y - u.y * back };
        // ...but not behind the tail along the bond, or the arc folds back on itself
        const fold = -((ctrl.x - S.x) * d.x + (ctrl.y - S.y) * d.y) / bl - 0.05;
        const t0 = { x: ctrl.x - S.x, y: ctrl.y - S.y };
        const turn = (Math.acos(Math.max(-1, Math.min(1, (t0.x * u.x + t0.y * u.y) / (Math.hypot(t0.x, t0.y) || 1)))) * 180) / Math.PI;
        shapes.push({ S, ctrl, u, r, cost: Math.abs(deg - 50) / 10 + 2 * k + 40 * sh + (side === 1 ? 0 : 0.5) + Math.max(0, turn - 145) / 2 + (fold > 0 ? 40 + 100 * fold : 0) });
      }
    }
  } else {
    for (const st of starts) {
      const S = st.p;
      const chord = dist(S, T.p);
      const n = chord > 1e-6 ? { x: -(T.p.y - S.y) / chord, y: (T.p.x - S.x) / chord } : { x: 0, y: -1 };
      const bends = [0.35, 0.6, 0.9, 1.3, ...(chord > 3 * L ? [2, 2.8] : [])];
      const pref = Math.min(0.9, Math.max(0.45, (0.3 * chord) / L));
      for (const side of [1, -1]) {
        for (const k of bends) for (const f of [0.5, 0.3, 0.7]) {
          const h = k * L * side;
          // control point over the chord's middle, or nearer the tail / head (the curve hooks in from a side)
          const m = { x: S.x + (T.p.x - S.x) * f, y: S.y + (T.p.y - S.y) * f };
          const ctrl = { x: m.x + n.x * h, y: m.y + n.y * h };
          const ul = Math.max(1e-6, dist(ctrl, T.p));
          const u = { x: (T.p.x - ctrl.x) / ul, y: (T.p.y - ctrl.y) / ul };
          const r = tipGap(u) + HEAD.tip;
          // the head must stay before the control point, or the curve overshoots and hooks back
          if (ul < r + 0.15 * L) continue;
          shapes.push({ S, ctrl, u, r, cost: st.cost + 2 * Math.abs(k - pref) + (side === 1 ? 0 : 0.5) + (f === 0.5 ? 0 : 1.5) });
        }
      }
    }
  }
  if (!shapes.length) {
    // every candidate was rejected: fall back to a simple arc (bend 0.6 L) from the first tail
    const S = starts[0]?.p ?? mid(T.p, pos.get(need[0])!);
    const chord = Math.max(1e-6, dist(S, T.p));
    const m = mid(S, T.p);
    const ctrl = { x: m.x - ((T.p.y - S.y) / chord) * 0.6 * L, y: m.y + ((T.p.x - S.x) / chord) * 0.6 * L };
    const ul = Math.max(1e-6, dist(ctrl, T.p));
    const u = { x: (T.p.x - ctrl.x) / ul, y: (T.p.y - ctrl.y) / ul };
    shapes.push({ S, ctrl, u, r: Math.min(tipGap(u), 0.5 * ul) + HEAD.tip, cost: 0 });
  }
  for (const sh of shapes) {
    const { S, ctrl, u, r } = sh;
    const end = { x: T.p.x - u.x * r, y: T.p.y - u.y * r };
    const tip = { x: end.x + u.x * HEAD.tip, y: end.y + u.y * HEAD.tip };
    const samples = Array.from({ length: N_SAMPLES + 1 }, (_, i) => bez(S, ctrl, end, i / N_SAMPLES));
    let x0 = tip.x, y0 = tip.y, x1 = tip.x, y1 = tip.y;
    for (const q of samples) { x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); }
    const base = { x: end.x - u.x * HEAD.back, y: end.y - u.y * HEAD.back };
    const head = [tip, { x: base.x - u.y * HEAD.half, y: base.y + u.x * HEAD.half }, { x: base.x + u.y * HEAD.half, y: base.y - u.x * HEAD.half }];

    let cost = sh.cost;
    // the tail must sit nearest its own source: its lone-pair dots, or its bond's midpoint
    const nearestSrc = srcRivals.reduce((best, q) => (dist(q.p, S) < dist(best.p, S) ? q : best), { key: '', p: { x: Infinity, y: Infinity } });
    if (srcKey && nearestSrc.key && nearestSrc.key !== srcKey) cost += 500;
    // no folded hooks: the curve should turn well under 180° from tail to head
    {
      const t0 = { x: ctrl.x - S.x, y: ctrl.y - S.y };
      const turn = (Math.acos(Math.max(-1, Math.min(1, (t0.x * u.x + t0.y * u.y) / (Math.hypot(t0.x, t0.y) || 1)))) * 180) / Math.PI;
      if (turn > 160) cost += 100 + (turn - 160) * 5;
    }
    // the shaft must enter the head through its base: a tight hook makes the triangle read as pointing elsewhere
    if (shaftOffset(S, ctrl, end) > HEAD.half * 0.5) cost += 200;
    // inside the canvas (stroke and arrowhead included)
    if (W !== undefined && H !== undefined) {
      let outPx = 0;
      for (const q of [...samples, ...head]) outPx = Math.max(outPx, 1.5 - q.x, q.x + 1.5 - W, 1.5 - q.y, q.y + 1.5 - H);
      if (outPx > 0) cost += 1000 + 50 * outPx;
    }
    // the tip must be nearer its target than any other atom (or bond midpoint, for a π target)
    const rival = arrow.to.kind === 'bond'
      ? Math.min(...c.atoms.map((a) => dist(a, tip)), ...bondMids.filter((b) => b.key !== T.key).map((b) => dist(b.p, tip)))
      : Math.min(...c.atoms.filter((a) => a.map !== T.atom).map((a) => dist(a, tip)));
    if (rival <= dist(T.p, tip)) cost += 500;
    else if (rival < dist(T.p, tip) + 0.25 * L) cost += 20;
    // unrelated labels and atoms under the curve or the head
    const body = samples.slice(2);
    // (the head triangle reaches at most HEAD.back + HEAD.half beyond the sample box)
    const pad = 0.25 * L + HEAD.back + HEAD.half;
    for (const [a, ab, rs] of othersBox) {
      if (ab.x1 < x0 - pad || ab.x0 > x1 + pad || ab.y1 < y0 - pad || ab.y0 > y1 + pad) continue;
      if (rs.length) {
        const hits = body.filter((q) => rs.some((rr) => inRect(q, rr, 0.12 * L))).length + head.filter((q) => rs.some((rr) => inRect(q, rr, 0.06 * L))).length;
        if (hits) cost += 60 + 2 * hits;
      } else if (body.some((q) => dist(q, a) < 0.22 * L)) cost += 12;
    }
    // crossing drawn bonds (away from the arrow's own ends) reads as "the arrow goes through that molecule"
    // bonds near the curve's box (the head checks below reach 0.12 L + HEAD.back past it)
    const segPad = 0.12 * L + HEAD.back;
    const nearSegs = segs.filter((sg) => !(Math.max(sg.p.x, sg.q.x) < x0 - segPad || Math.min(sg.p.x, sg.q.x) > x1 + segPad || Math.max(sg.p.y, sg.q.y) < y0 - segPad || Math.min(sg.p.y, sg.q.y) > y1 + segPad));
    let crossings = 0;
    for (let i = 0; i < N_SAMPLES; i++) {
      const q = samples[i];
      if (dist(q, S) < 0.35 * L || dist(q, end) < 0.35 * L) continue;
      const q2 = samples[i + 1];
      const sx0 = Math.min(q.x, q2.x), sx1 = Math.max(q.x, q2.x), sy0 = Math.min(q.y, q2.y), sy1 = Math.max(q.y, q2.y);
      for (const sg of nearSegs) {
        if (Math.max(sg.p.x, sg.q.x) < sx0 || Math.min(sg.p.x, sg.q.x) > sx1 || Math.max(sg.p.y, sg.q.y) < sy0 || Math.min(sg.p.y, sg.q.y) > sy1) continue;
        if (segCross(q, q2, sg.p, sg.q)) crossings++;
      }
    }
    cost += 8 * crossings;
    // a head lying on a bond line is ambiguous about which atom it points at
    const headMid = { x: end.x - u.x * HEAD.back * 0.5, y: end.y - u.y * HEAD.back * 0.5 };
    if (nearSegs.some((sg) => sg.key !== T.key && (segPointDist(tip, sg.p, sg.q) < 0.12 * L || segPointDist(headMid, sg.p, sg.q) < 0.12 * L))) cost += 25;
    // nor should it come in along one of the target atom's bonds (it would seem to point at the neighbour)
    if (T.atom !== undefined) {
      const ta = T.atom;
      for (const b of c.bonds ?? []) {
        if (b.a !== ta && b.b !== ta) continue;
        const nb = pos.get(b.a === ta ? b.b : b.a);
        if (!nb) continue;
        const bl = Math.max(1e-6, dist(nb, T.p));
        const cos = (-u.x * (nb.x - T.p.x) - u.y * (nb.y - T.p.y)) / bl;
        if (cos > Math.cos((35 * Math.PI) / 180)) cost += 25;
      }
    }
    // own labels: don't loop back over the source's label or run along the target's
    if (arrow.from.kind === 'lone_pair') {
      const rs = rects(arrow.from.atom);
      if (samples.slice(Math.ceil(N_SAMPLES * 0.2)).some((q) => rs.some((rr) => inRect(q, rr, 0.04 * L)))) cost += 25;
    }
    if (T.atom !== undefined) {
      const rs = rects(T.atom);
      if (samples.slice(0, Math.floor(N_SAMPLES * 0.8)).some((q) => rs.some((rr) => inRect(q, rr, 0.04 * L)))) cost += 25;
    }
    const fx = (v: number) => v.toFixed(1);
    out.push({
      box: { x0, y0, x1, y1 }, id: nextCandId++, pairs: new Map(),
      g: { start: S, end, ctrl, d: `M ${fx(S.x)} ${fx(S.y)} Q ${fx(ctrl.x)} ${fx(ctrl.y)} ${fx(end.x)} ${fx(end.y)}` },
      cost, tip, samples, target: T.key, source: sourceKey(arrow), atoms: ownPos,
    });
  }
  return out;
}

/** Key of an arrow's source, comparable with arrowTarget keys of bond sinks ("b3-4"). */
export function sourceKey(arrow: Arrow): string {
  if (arrow.from.kind === 'lone_pair') return `l${arrow.from.atom}`;
  const [x, y] = arrow.from.atoms;
  return `b${Math.min(x, y)}-${Math.max(x, y)}`;
}

/**
 * Two curves running within `gap` of each other, unless they form a chain (one arrow's head on the bond
 * the other starts from). Points within `exR` of an atom both arrows involve (`shared`) don't count:
 * arrows of a concerted step meet there by design.
 */
export function curvesTouch(
  a: { samples: Pt[]; target: string; source: string }, b: { samples: Pt[]; target: string; source: string },
  gap: number, shared: Pt[] = [], exR = 0,
): boolean {
  if (a.target === b.source || b.target === a.source) return false;
  const free = (p: Pt) => !shared.some((s) => dist(s, p) < exR);
  const pb = b.samples.filter(free);
  if (!pb.length) return false;
  // points of a farther than `gap` from b's bounding box can't be within `gap` of any b point
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const q of pb) { x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); }
  const g2 = gap * gap;
  for (const p of a.samples) {
    if (p.x < x0 - gap || p.x > x1 + gap || p.y < y0 - gap || p.y > y1 + gap || !free(p)) continue;
    for (const q of pb) {
      const dx = p.x - q.x;
      const dy = p.y - q.y;
      if (dx * dx + dy * dy < g2) return true;
    }
  }
  return false;
}

/** Upper bound of pairCost (80 heads + 80 crossing/touching + 2 × 15 heads on curves), with margin. */
const PAIR_MAX = 200;
/** Cost of drawing two chosen candidates together: crossing curves, heads on top of each other. */
function pairCost(a: Cand, b: Cand, L: number): number {
  // Every term below needs the two curves (tips included) within max(0.4 L, HEAD.half) of each other:
  // farther apart than that, the cost is exactly 0.
  const gap = Math.max(0.4 * L, HEAD.half) + 1;
  if (a.box.x0 - b.box.x1 > gap || b.box.x0 - a.box.x1 > gap || a.box.y0 - b.box.y1 > gap || b.box.y0 - a.box.y1 > gap) return 0;
  let cost = 0;
  const tipD = dist(a.tip, b.tip);
  if (tipD < 0.4 * L) cost += a.target === b.target ? 20 : 80;
  const ends = [a.g.start, a.g.end, b.g.start, b.g.end];
  const near = (p: Pt) => ends.some((e) => dist(e, p) < 0.3 * L);
  let crossed = false;
  for (let i = 0; i < N_SAMPLES && !crossed; i++) {
    const p = a.samples[i];
    const q = a.samples[i + 1];
    // a segment entirely outside b's box crosses nothing of b
    if (Math.max(p.x, q.x) < b.box.x0 || Math.min(p.x, q.x) > b.box.x1 || Math.max(p.y, q.y) < b.box.y0 || Math.min(p.y, q.y) > b.box.y1) continue;
    for (let j = 0; j < N_SAMPLES; j++) {
      if (segCross(p, q, b.samples[j], b.samples[j + 1]) && !near(p) && !near(b.samples[j])) { crossed = true; break; }
    }
  }
  if (crossed) cost += 60;
  else if (curvesTouch(a, b, 0.25 * L, [...a.atoms].filter(([m]) => b.atoms.has(m)).map(([, p]) => p), 0.6 * L)) cost += 80;
  // a head sitting on the other arrow's curve
  if (b.samples.slice(0, -3).some((q) => dist(q, a.tip) < HEAD.half)) cost += 15;
  if (a.samples.slice(0, -3).some((q) => dist(q, b.tip) < HEAD.half)) cost += 15;
  return cost;
}

/**
 * Curved (quadratic) paths for the arrows drawn together on one step, in the drawing's pixel space.
 * Each arrow's side and bend are chosen from a few candidates to keep the curve and head inside the
 * canvas, off unrelated atoms and labels, and (jointly) not crossing the step's other arrows; heads stop
 * a fixed distance before their target and point into it. null for an arrow whose atoms are not drawn.
 * ArrowLayer draws, and hitArrow tests, these same geometries.
 */
// Per canvas (arrowCanvas caches one per RenderedMol): each arrow's scored candidates, and each finished layout.
const candCache = new WeakMap<ArrowCanvas, Map<string, Cand[] | null>>();
const layoutCache = new WeakMap<ArrowCanvas, Map<string, (ArrowGeom | null)[]>>();
let nextCandId = 0;

export function arrowGeometries(arrows: Arrow[], canvasOrMol: ArrowCanvas | RenderedMol): (ArrowGeom | null)[] {
  const c = 'svg' in canvasOrMol ? arrowCanvas(canvasOrMol) : canvasOrMol;
  const L = bondLength(c);
  // Candidates depend only on the arrow and the canvas, and pairCost only on the two candidates: both are
  // cached on the canvas, so adding an arrow (or re-rendering the same set) scores only what is new.
  let cache = candCache.get(c);
  if (!cache) candCache.set(c, (cache = new Map()));
  let done = layoutCache.get(c);
  if (!done) layoutCache.set(c, (done = new Map()));
  const setKey = JSON.stringify(arrows.map((a) => [a.from, a.to]));
  const hit = done.get(setKey);
  if (hit) return hit.slice();
  const cands = arrows.map((a) => {
    const key = JSON.stringify([a.from, a.to]);
    if (!cache!.has(key)) cache!.set(key, candidates(a, c, L));
    const cs = cache!.get(key)!;
    return cs && cs.length ? cs : null; // (no candidates at all: draw nothing rather than crash)
  });
  const pick: number[] = cands.map(() => 0);
  // A candidate's total is its own cost plus at most PAIR_MAX per other arrow, so one whose own cost exceeds
  // the arrow's cheapest by more than that can never be the (first) minimum: skip it. Output is unchanged.
  const others = cands.filter(Boolean).length - 1;
  const live = cands.map((cs) => {
    if (!cs) return [];
    const min = Math.min(...cs.map((x) => x.cost));
    return cs.flatMap((x, k) => (x.cost > min + PAIR_MAX * others ? [] : [k]));
  });
  const pair = (i: number, k: number, j: number, l: number) => {
    // pairCost is symmetric: store it once, on the candidate created first
    let a = cands[i]![k];
    let b = cands[j]![l];
    if (a.id > b.id) [a, b] = [b, a];
    let v = a.pairs.get(b);
    if (v === undefined) { v = pairCost(a, b, L); a.pairs.set(b, v); }
    return v;
  };
  const total = (i: number, k: number) => {
    let s = cands[i]![k].cost;
    cands.forEach((cs, j) => { if (j !== i && cs && pick[j] >= 0) s += pair(i, k, j, pick[j]); });
    return s;
  };
  // greedy in drawing order, then a few rounds of improving one arrow at a time
  cands.forEach((cs, i) => { pick[i] = -1; });
  cands.forEach((cs, i) => {
    if (!cs) return;
    let best = 0;
    let bestCost = Infinity;
    for (const k of live[i]) { const t = total(i, k); if (t < bestCost) { bestCost = t; best = k; } }
    pick[i] = best;
  });
  for (let round = 0; round < 3; round++) {
    let changed = false;
    cands.forEach((cs, i) => {
      if (!cs) return;
      let best = pick[i];
      let bestCost = total(i, best);
      for (const k of live[i]) { const t = total(i, k); if (t < bestCost - 1e-9) { bestCost = t; best = k; } }
      if (best !== pick[i]) { pick[i] = best; changed = true; }
    });
    if (!changed) break;
  }
  const result = cands.map((cs, i) => (cs ? cs[pick[i]].g : null));
  done.set(setKey, result);
  return result.slice();
}

/** Curved path for a single arrow (arrowGeometries with no other arrows). Throws if an atom is not drawn. */
export function arrowGeometry(arrow: Arrow, canvas: AtomPos[] | ArrowCanvas | RenderedMol): ArrowGeom {
  const g = arrowGeometries([arrow], Array.isArray(canvas) ? { atoms: canvas } : canvas)[0];
  if (!g) throw new Error('arrow references an atom not on screen');
  return g;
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

