/**
 * Curved-arrow quality checks on a rendered step (pure geometry, no DOM): does each arrowhead land on its
 * intended target, does each tail sit on its intended source, does the curve stay inside the drawing,
 * does it run over unrelated atom labels, and do two arrows of one step cross or end on top of each other.
 * Used by the all-content arrow test (arrow-quality.test.ts).
 */
import type { Arrow } from '../engine/types';
import type { RenderedMol } from './molsvg';
import { glyphBoxes, type Rect } from './drawcheck';
import { arrowTarget, curvesTouch, shaftOffset, smallRingCentroid, sourceKey, HEAD, type ArrowGeom, type Pt } from './interaction';

export interface ArrowCheck {
  /** Arrowhead tip → intended target, in bond lengths. */
  endDist: number;
  /** The atom (atom / new_bond sink) or bond midpoint (bond sink) nearest the tip is the intended one. */
  headOk: boolean;
  /** What the tip is nearest instead (when !headOk). */
  headNearest?: string;
  /** The lone-pair dot pair (or bond midpoint) nearest the tail is the intended source. */
  tailOk: boolean;
  tailNearest?: string;
  /** Part of the curve or arrowhead lies outside the viewBox (px beyond the edge). */
  clipPx: number;
  /** Unrelated atom labels the curve passes over (symbol + map). */
  overLabels: string[];
  /**
   * Angle (degrees) between the head's direction (end tangent) and the vector from the path end to the
   * target centre: 0 = points straight into it; > 90 = the target is behind the head (overshot).
   */
  headAngle: number;
  /**
   * Set when, going along the head's axis from the tip, some other atom comes within HEAD_AXIS_PERP bond
   * lengths of the axis before the target does (or the target never does): the head reads as pointing at
   * (or between it and) that atom. Unlike headAngle this does not follow from how the curve is built.
   */
  headAxisFirst?: string;
  /**
   * Heterolysis (bond A–B → B) only: angle (degrees) between the head's direction and the bond direction
   * A→B. The textbook arc bulges off the bond and lands beside B heading into it roughly along the bond,
   * not hooking back up onto it from below. 0 for other arrows.
   */
  bondApproach: number;
  /**
   * Sideways offset (px) from the head's axis of the curve point 1.3 head-lengths back from the path end.
   * Large when the shaft enters the arrowhead from its side (a tiny hook), which makes the triangle read as
   * pointing somewhere else.
   */
  shaftOffset: number;
  /** Angle (degrees) the curve turns from its start tangent to its end tangent; near 180 = a folded hook. */
  turn: number;
  /** The curve's bending direction changes along it (an S-shape), from the sampled path. */
  inflection: boolean;
  /**
   * Heterolysis of a bond in a <= 4-membered ring only: the arc bulges into the ring (no room there; the
   * head ends up by the ring's other bonds). false otherwise.
   */
  ringInside: boolean;
  /** Heterolysis only: the tip is nearer some other bond's midpoint than its receiving atom. */
  headNearBond?: string;
  /** Heterolysis only: tail distance from the breaking bond's midpoint, in that bond's lengths (else 0). */
  tailMidOffset: number;
}

/** Largest accepted tailMidOffset: the tail visibly sits on the middle of the breaking bond. */
export const TAIL_MID_MAX = 0.3;

/** Largest accepted turn. */
export const TURN_MAX = 165;

/** Largest accepted shaftOffset: well inside the head's half-width. */
export const SHAFT_OFFSET_MAX = HEAD.half * 0.6;

/** Largest accepted bondApproach. */
export const BOND_APPROACH_MAX = 65;

/** Largest accepted headAngle. */
export const HEAD_ANGLE_MAX = 35;
/** headAxisFirst: how close to the head's axis (bond lengths) an atom must be to count as "in its line". */
export const HEAD_AXIS_PERP = 0.3;

const dist = (p: Pt, q: Pt) => Math.hypot(p.x - q.x, p.y - q.y);

export const qpt = (g: ArrowGeom, t: number): Pt => ({
  x: (1 - t) ** 2 * g.start.x + 2 * (1 - t) * t * g.ctrl.x + t * t * g.end.x,
  y: (1 - t) ** 2 * g.start.y + 2 * (1 - t) * t * g.ctrl.y + t * t * g.end.y,
});

/** Tip, base corners of the drawn arrowhead (SVG marker in ArrowLayer: HEAD sizes in px). */
export function headTriangle(g: ArrowGeom): [Pt, Pt, Pt] {
  const dx = g.end.x - g.ctrl.x;
  const dy = g.end.y - g.ctrl.y;
  const n = Math.hypot(dx, dy) || 1;
  const u = { x: dx / n, y: dy / n };
  const tip = { x: g.end.x + u.x * HEAD.tip, y: g.end.y + u.y * HEAD.tip };
  const base = { x: g.end.x - u.x * HEAD.back, y: g.end.y - u.y * HEAD.back };
  return [tip, { x: base.x - u.y * HEAD.half, y: base.y + u.x * HEAD.half }, { x: base.x + u.y * HEAD.half, y: base.y - u.x * HEAD.half }];
}

export function meanBondPx(mol: Pick<RenderedMol, 'atoms' | 'bonds'>): number {
  const lens = mol.bonds.map((b) => {
    const p = mol.atoms.find((a) => a.map === b.a)!;
    const q = mol.atoms.find((a) => a.map === b.b)!;
    return Math.hypot(p.x - q.x, p.y - q.y);
  }).filter((l) => l > 1);
  return lens.length ? lens.reduce((x, y) => x + y, 0) / lens.length : 50;
}

const inRect = (p: Pt, r: Rect, pad: number) => p.x >= r.x0 - pad && p.x <= r.x1 + pad && p.y >= r.y0 - pad && p.y <= r.y1 + pad;

/** Atoms the arrow is about: its source atom(s) and its sink atom(s). */
export function arrowAtoms(a: Arrow): number[] {
  const from = a.from.kind === 'lone_pair' ? [a.from.atom] : a.from.atoms;
  const to = a.to.kind === 'atom' ? [a.to.atom] : a.to.atoms;
  return [...from, ...to];
}

export function checkArrow(mol: RenderedMol, arrow: Arrow, g: ArrowGeom, bondPx = meanBondPx(mol), labels = glyphBoxes(mol.svg)): ArrowCheck {
  const atom = (m: number) => mol.atoms.find((a) => a.map === m)!;
  const sym = (m: number) => `${atom(m).symbol}${m}`;
  const [tip] = headTriangle(g);

  // head
  const target = arrowTarget(arrow, mol.atoms);
  const endDist = dist(tip, target.p) / bondPx;
  type Cand = { name: string; p: Pt };
  const atomCands: Cand[] = mol.atoms.map((a) => ({ name: sym(a.map), p: a }));
  const bondCands: Cand[] = mol.bonds.map((b) => ({ name: `bond ${sym(b.a)}-${sym(b.b)}`, p: b }));
  const nearest = (p: Pt, cands: Cand[]) => cands.reduce((best, c) => (dist(c.p, p) < dist(best.p, p) ? c : best));
  let headOk: boolean;
  let headNearest: string | undefined;
  if (arrow.to.kind === 'bond') {
    const [x, y] = arrow.to.atoms;
    const want = bondCands.find((c) => c.name === `bond ${sym(x)}-${sym(y)}` || c.name === `bond ${sym(y)}-${sym(x)}`);
    const n = nearest(tip, [...atomCands, ...bondCands]);
    headOk = !!want && n.name === want.name;
    if (!headOk) headNearest = n.name;
  } else {
    const n = nearest(tip, atomCands);
    headOk = n.name === sym(target.atom!);
    if (!headOk) headNearest = n.name;
  }

  // tail: lone-pair dots and bond midpoints compete (an atom without drawn dots competes by its center)
  const lpCands: Cand[] = mol.atoms.flatMap((a) => (a.lpPos.length ? a.lpPos.map((p) => ({ name: `lp ${sym(a.map)}`, p })) : []));
  let tailOk: boolean;
  let tailNearest: string | undefined;
  if (arrow.from.kind === 'lone_pair') {
    const src = atom(arrow.from.atom);
    const cands = src.lpPos.length ? [...lpCands, ...bondCands] : [...lpCands, ...bondCands, ...atomCands];
    const n = nearest(g.start, cands);
    tailOk = n.name === (src.lpPos.length ? `lp ${sym(src.map)}` : sym(src.map));
    if (!tailOk) tailNearest = n.name;
  } else {
    const [x, y] = arrow.from.atoms;
    const n = nearest(g.start, [...lpCands, ...bondCands]);
    tailOk = n.name === `bond ${sym(x)}-${sym(y)}` || n.name === `bond ${sym(y)}-${sym(x)}`;
    if (!tailOk) tailNearest = n.name;
  }

  // clipping: curve samples (stroke half-width) and the arrowhead triangle
  let clipPx = 0;
  const out = (p: Pt, pad: number) => Math.max(0, pad - p.x, p.x + pad - mol.width, pad - p.y, p.y + pad - mol.height);
  for (let i = 0; i <= 50; i++) clipPx = Math.max(clipPx, out(qpt(g, i / 50), 1.1));
  for (const p of headTriangle(g)) clipPx = Math.max(clipPx, out(p, 0));

  // unrelated labels under the curve (the middle part: the ends sit at their own atoms by design)
  const own = new Set(arrowAtoms(arrow));
  const overLabels: string[] = [];
  mol.atoms.forEach((a, i) => {
    if (own.has(a.map)) return;
    const boxes = labels.get(i);
    if (!boxes?.length) return;
    for (let k = 1; k < 50; k++) {
      const p = qpt(g, k / 50);
      if (boxes.some((r) => inRect(p, r, 1))) { overLabels.push(sym(a.map)); return; }
    }
  });
  const tv = { x: g.end.x - g.ctrl.x, y: g.end.y - g.ctrl.y };
  const wv = { x: target.p.x - g.end.x, y: target.p.y - g.end.y };
  const cosA = (tv.x * wv.x + tv.y * wv.y) / ((Math.hypot(tv.x, tv.y) * Math.hypot(wv.x, wv.y)) || 1);
  const headAngle = (Math.acos(Math.max(-1, Math.min(1, cosA))) * 180) / Math.PI;
  // along the axis ray from the tip: the first point within HEAD_AXIS_PERP of it must be the target
  let headAxisFirst: string | undefined;
  {
    const tn = Math.hypot(tv.x, tv.y) || 1;
    const u = { x: tv.x / tn, y: tv.y / tn };
    const onAxis = (p: Pt) => {
      const along = (p.x - tip.x) * u.x + (p.y - tip.y) * u.y;
      const perp = Math.abs((p.x - tip.x) * u.y - (p.y - tip.y) * u.x);
      return along > 0 && perp < HEAD_AXIS_PERP * bondPx ? along : Infinity;
    };
    const tAlong = onAxis(target.p);
    let first: { name: string; along: number } | null = null;
    for (const a of mol.atoms) {
      if (a.map === target.atom) continue;
      const along = onAxis(a);
      if (along < tAlong && (!first || along < first.along)) first = { name: sym(a.map), along };
    }
    if (first) headAxisFirst = first.name;
    else if (tAlong === Infinity) headAxisFirst = 'nothing';
  }
  let bondApproach = 0;
  if (arrow.from.kind === 'bond' && arrow.to.kind === 'atom' && arrow.from.atoms.includes(arrow.to.atom)) {
    const t = atom(arrow.to.atom);
    const o = atom(arrow.from.atoms[0] === t.map ? arrow.from.atoms[1] : arrow.from.atoms[0]);
    const dv = { x: t.x - o.x, y: t.y - o.y };
    const c = (tv.x * dv.x + tv.y * dv.y) / ((Math.hypot(tv.x, tv.y) * Math.hypot(dv.x, dv.y)) || 1);
    bondApproach = (Math.acos(Math.max(-1, Math.min(1, c))) * 180) / Math.PI;
  }
  const shaft = shaftOffset(g.start, g.ctrl, g.end);
  const sv = { x: g.ctrl.x - g.start.x, y: g.ctrl.y - g.start.y };
  const cosT = (sv.x * tv.x + sv.y * tv.y) / ((Math.hypot(sv.x, sv.y) * Math.hypot(tv.x, tv.y)) || 1);
  const turn = (Math.acos(Math.max(-1, Math.min(1, cosT))) * 180) / Math.PI;
  // inflection: sign changes of the turn between consecutive sampled segments
  const sp = Array.from({ length: 41 }, (_, i) => qpt(g, i / 40));
  let sgn = 0;
  let inflection = false;
  for (let i = 1; i < sp.length - 1; i++) {
    const cr = (sp[i].x - sp[i - 1].x) * (sp[i + 1].y - sp[i].y) - (sp[i].y - sp[i - 1].y) * (sp[i + 1].x - sp[i].x);
    if (Math.abs(cr) < 1e-3) continue;
    if (sgn && Math.sign(cr) !== sgn) inflection = true;
    sgn = Math.sign(cr);
  }
  let ringInside = false;
  let headNearBond: string | undefined;
  let tailMidOffset = 0;
  if (arrow.from.kind === 'bond' && arrow.to.kind === 'atom' && arrow.from.atoms.includes(arrow.to.atom)) {
    const [a, b] = arrow.from.atoms;
    const pa = atom(a);
    const pb = atom(b);
    const m = { x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 };
    const rc = smallRingCentroid(a, b, mol.bonds, mol.atoms);
    if (rc) {
      const n = { x: -(pb.y - pa.y), y: pb.x - pa.x };
      ringInside = Math.sign((g.ctrl.x - m.x) * n.x + (g.ctrl.y - m.y) * n.y) === Math.sign((rc.x - m.x) * n.x + (rc.y - m.y) * n.y);
    }
    const dT = dist(tip, target.p);
    const own = (x: { a: number; b: number }) => (x.a === a && x.b === b) || (x.a === b && x.b === a);
    const rival = mol.bonds.filter((x) => !own(x)).find((x) => dist(tip, x) < dT);
    if (rival) headNearBond = `bond ${sym(rival.a)}-${sym(rival.b)}`;
    tailMidOffset = dist(g.start, m) / Math.max(1, dist(pa, pb));
  }
  return { endDist, headOk, headNearest, tailOk, tailNearest, clipPx, overLabels, headAngle, headAxisFirst, bondApproach, shaftOffset: shaft, turn, inflection, ringInside, headNearBond, tailMidOffset };
}

function sharedAtoms(mol: RenderedMol, a: Arrow, b: Arrow): Pt[] {
  const bs = new Set(arrowAtoms(b));
  return arrowAtoms(a).filter((m) => bs.has(m)).map((m) => mol.atoms.find((x) => x.map === m)!);
}

function segX(p1: Pt, p2: Pt, q1: Pt, q2: Pt): boolean {
  const c = (a: Pt, b: Pt, d: Pt) => (b.x - a.x) * (d.y - a.y) - (b.y - a.y) * (d.x - a.x);
  const d1 = c(q1, q2, p1), d2 = c(q1, q2, p2), d3 = c(p1, p2, q1), d4 = c(p1, p2, q2);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

/**
 * Two arrows of one step that confuse the eye: their curves cross (away from a point they share, e.g. a
 * head and the next arrow's tail on the same bond), run within 0.2 bond lengths of each other (unless
 * they chain: one's head on the bond the other starts from; or near an atom both involve), or their heads end within 0.35 bond lengths
 * of each other while pointing at different targets.
 */
export function pairProblem(mol: RenderedMol, a: Arrow, ga: ArrowGeom, b: Arrow, gb: ArrowGeom, bondPx = meanBondPx(mol)): string | null {
  const ta = arrowTarget(a, mol.atoms);
  const tb = arrowTarget(b, mol.atoms);
  const [tipA] = headTriangle(ga);
  const [tipB] = headTriangle(gb);
  if (ta.key !== tb.key && dist(tipA, tipB) < 0.35 * bondPx) return 'heads together';
  const ends = [ga.start, ga.end, gb.start, gb.end];
  const N = 40;
  const pa = Array.from({ length: N + 1 }, (_, i) => qpt(ga, i / N));
  const pb = Array.from({ length: N + 1 }, (_, i) => qpt(gb, i / N));
  const near = (p: Pt) => ends.some((e) => dist(e, p) < 0.3 * bondPx);
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      if (segX(pa[i], pa[i + 1], pb[j], pb[j + 1]) && !near(pa[i]) && !near(pb[j])) return 'curves cross';
    }
  }
  if (curvesTouch({ samples: pa, target: ta.key, source: sourceKey(a) }, { samples: pb, target: tb.key, source: sourceKey(b) }, 0.2 * bondPx, sharedAtoms(mol, a, b), 0.6 * bondPx)) return 'curves touch';
  return null;
}
