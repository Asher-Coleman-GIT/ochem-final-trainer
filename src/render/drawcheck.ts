/**
 * Drawing-quality checks on a rendered molecule SVG (pure string parsing, no DOM): lone-pair dots on top
 * of atom labels or bonds, atom labels on top of each other, and labels on top of bonds they are not
 * part of. Used by the all-content drawing test; renderMol uses the same glyph parser to place dots.
 */
export interface Rect { x0: number; y0: number; x1: number; y1: number }
export interface Seg { a: number; b: number; p: { x: number; y: number }; q: { x: number; y: number } }
export interface Dot { x: number; y: number; r: number }

const nums = (d: string) => (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);

/** Bounding box of every glyph path RDKit draws for an atom label (class='atom-i'), by molblock atom index. */
export function glyphBoxes(svg: string): Map<number, Rect[]> {
  const out = new Map<number, Rect[]>();
  for (const m of svg.matchAll(/<path class='atom-(\d+)' d='([^']*)'/g)) {
    const v = nums(m[2]);
    if (v.length < 2) continue;
    const xs = v.filter((_, i) => i % 2 === 0);
    const ys = v.filter((_, i) => i % 2 === 1);
    const r = { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
    const i = Number(m[1]);
    if (!out.has(i)) out.set(i, []);
    out.get(i)!.push(r);
  }
  return out;
}

/** Drawn bond strokes (lines and wedge outlines) as segments, tagged with the bond's two atom indices. */
export function bondSegments(svg: string): Seg[] {
  const out: Seg[] = [];
  for (const m of svg.matchAll(/<path class='bond-\d+ atom-(\d+) atom-(\d+)' d='([^']*)'/g)) {
    const v = nums(m[3]);
    const pts: { x: number; y: number }[] = [];
    for (let i = 0; i + 1 < v.length; i += 2) pts.push({ x: v[i], y: v[i + 1] });
    for (let i = 1; i < pts.length; i++) out.push({ a: Number(m[1]), b: Number(m[2]), p: pts[i - 1], q: pts[i] });
  }
  return out;
}

export function lonePairDotsOf(svg: string): Dot[] {
  return [...svg.matchAll(/<circle class='lp' cx='([-\d.]+)' cy='([-\d.]+)' r='([-\d.]+)'/g)].map((m) => ({ x: +m[1], y: +m[2], r: +m[3] }));
}

/**
 * The glyphs of an atom label beside its element symbol (H, H₂, charge): all but the glyph on (or nearest)
 * the atom position and, for a two-letter symbol, the letter touching it.
 */
export function labelSideGlyphs(atom: { x: number; y: number; symbol?: string }, glyphs: Rect[]): Rect[] {
  if (!glyphs.length) return [];
  const main = glyphs.reduce((b, g) => (rectDist(atom.x, atom.y, g) < rectDist(atom.x, atom.y, b) ? g : b));
  // a two-letter symbol's other letter touches the one on the atom position, on either side ("Br", "Os")
  const gapX = (g: Rect) => Math.max(g.x0 - main.x1, main.x0 - g.x1);
  const second = (atom.symbol?.length ?? 1) > 1
    ? glyphs.filter((g) => g !== main && gapX(g) < 0.3 * (main.y1 - main.y0) && g.y1 > main.y0 && g.y0 < main.y1)
      .sort((a, b) => gapX(a) - gapX(b))[0]
    : undefined;
  return glyphs.filter((g) => g !== main && g !== second);
}

/** Distance from a point to a rectangle (0 inside). */
export function rectDist(x: number, y: number, r: Rect): number {
  const dx = Math.max(r.x0 - x, 0, x - r.x1);
  const dy = Math.max(r.y0 - y, 0, y - r.y1);
  return Math.hypot(dx, dy);
}

export function segDist(x: number, y: number, s: { p: { x: number; y: number }; q: { x: number; y: number } }): number {
  const vx = s.q.x - s.p.x;
  const vy = s.q.y - s.p.y;
  const l2 = vx * vx + vy * vy;
  const t = l2 ? Math.max(0, Math.min(1, ((x - s.p.x) * vx + (y - s.p.y) * vy) / l2)) : 0;
  return Math.hypot(x - (s.p.x + t * vx), y - (s.p.y + t * vy));
}

const overlap = (a: Rect, b: Rect, slack: number) =>
  a.x0 < b.x1 - slack && b.x0 < a.x1 - slack && a.y0 < b.y1 - slack && b.y0 < a.y1 - slack;

function segHitsRect(s: Seg, r: Rect): boolean {
  // sample along the segment (labels are big relative to the sampling step)
  const n = Math.max(2, Math.ceil(Math.hypot(s.q.x - s.p.x, s.q.y - s.p.y) / 1.5));
  for (let i = 0; i <= n; i++) {
    const x = s.p.x + ((s.q.x - s.p.x) * i) / n;
    const y = s.p.y + ((s.q.y - s.p.y) * i) / n;
    if (x > r.x0 && x < r.x1 && y > r.y0 && y < r.y1) return true;
  }
  return false;
}

export interface DrawingProblems {
  /** a lone-pair dot touching an atom label glyph (any atom) */
  dotOnLabel: number;
  /** a lone-pair dot touching a bond stroke */
  dotOnBond: number;
  /** two atoms' label glyphs overlapping */
  labelOnLabel: number;
  /** a label glyph crossed by a bond not attached to that atom, or by one of its own bonds (beyond the label's edge) */
  labelOnBond: number;
  /** labels of two atoms neither bonded nor geminal closer than LABEL_CROWD bond lengths (CH3 over CH3, "OH HO"); needs bondPx */
  labelCrowd: number;
  /** a bond leaving an atom through the H of its own label ("NH⁺" with the chain under the H); needs atoms */
  bondIntoLabel: number;
}

/** Closest two unbonded atoms' labels may come, in bond lengths (the closest in content otherwise is ~0.4). */
export const LABEL_CROWD = 0.3;

/**
 * Count drawing defects. `gap` is the clearance (px) a dot needs from glyphs and bonds; `bondPx` (the
 * drawn bond length) enables the labelCrowd check.
 */
export function drawingProblems(
  svg: string,
  gap = 0.5,
  bondPx?: number,
  atoms?: { x: number; y: number; symbol: string }[],
): DrawingProblems {
  const glyphs = glyphBoxes(svg);
  const segs = bondSegments(svg);
  const dots = lonePairDotsOf(svg);
  const all = [...glyphs.values()].flat();
  let dotOnLabel = 0;
  let dotOnBond = 0;
  for (const d of dots) {
    if (all.some((r) => rectDist(d.x, d.y, r) < d.r + gap)) dotOnLabel++;
    if (segs.some((s) => segDist(d.x, d.y, s) < d.r + gap)) dotOnBond++;
  }
  let labelOnLabel = 0;
  let labelCrowd = 0;
  const bonded = new Set(segs.flatMap((sg) => [`${sg.a},${sg.b}`, `${sg.b},${sg.a}`]));
  const nbrs = new Map<number, Set<number>>();
  for (const sg of segs) for (const [u, v] of [[sg.a, sg.b], [sg.b, sg.a]]) { if (!nbrs.has(u)) nbrs.set(u, new Set()); nbrs.get(u)!.add(v); }
  // bonded or geminal (1,3) labels sit close by construction (the O's of a phosphate)
  const near = (i: number, j: number) => bonded.has(`${i},${j}`) || [...(nbrs.get(i) ?? [])].some((k) => nbrs.get(k)?.has(j));
  const ids = [...glyphs.keys()];
  const boxGap = (a: Rect, b: Rect) => Math.hypot(Math.max(a.x0 - b.x1, b.x0 - a.x1, 0), Math.max(a.y0 - b.y1, b.y0 - a.y1, 0));
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const ga = glyphs.get(ids[i])!;
      const gb = glyphs.get(ids[j])!;
      if (ga.some((a) => gb.some((b) => overlap(a, b, 0.5)))) labelOnLabel++;
      else if (bondPx && !near(ids[i], ids[j]) && ga.some((a) => gb.some((b) => boxGap(a, b) < LABEL_CROWD * bondPx))) labelCrowd++;
    }
  }
  let labelOnBond = 0;
  for (const [i, rs] of glyphs) {
    const shrunk = rs.map((r) => ({ x0: r.x0 + 0.5, y0: r.y0 + 0.5, x1: r.x1 - 0.5, y1: r.y1 - 0.5 }));
    // RDKit stops an atom's own bonds at its label; one running into it (into the H of "NH⁺") is a defect too
    const inner = rs.map((r) => ({ x0: r.x0 + 1.5, y0: r.y0 + 1.5, x1: r.x1 - 1.5, y1: r.y1 - 1.5 }));
    if (segs.some((s) => (s.a !== i && s.b !== i ? shrunk : inner).some((r) => segHitsRect(s, r)))) labelOnBond++;
  }
  let bondIntoLabel = 0;
  if (atoms) {
    const bondPairs = new Set(segs.map((sg) => `${Math.min(sg.a, sg.b)},${Math.max(sg.a, sg.b)}`));
    for (const [i, rs] of glyphs) {
      const c = atoms[i];
      if (!c) continue;
      // the H letters only (as tall as the symbol); RDKit tucks charge signs and subscripts beside bonds on purpose
      const mainH = Math.max(...rs.map((r) => r.y1 - r.y0));
      const side = labelSideGlyphs(c, rs).filter((g) => g.y1 - g.y0 >= 0.8 * mainH);
      const dirs = [...bondPairs].map((k) => k.split(',').map(Number)).filter(([a, b]) => a === i || b === i)
        .map(([a, b]) => atoms[a === i ? b : a]).filter((o): o is { x: number; y: number; symbol: string } => !!o)
        .map((o) => Math.atan2(o.y - c.y, o.x - c.x));
      const hit = side.some((g) => {
        const t = Math.atan2((g.y0 + g.y1) / 2 - c.y, (g.x0 + g.x1) / 2 - c.x);
        return dirs.some((d) => { const x = Math.abs(((t - d) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI); return x < Math.PI / 6; });
      });
      if (hit) bondIntoLabel++;
    }
  }
  return { dotOnLabel, dotOnBond, labelOnLabel, labelOnBond, labelCrowd, bondIntoLabel };
}
