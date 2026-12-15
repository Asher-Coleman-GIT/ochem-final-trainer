import type { RDKitModule } from '../engine/rdkit';
import { parseMapped, lonePairCount, type MolGraph } from '../engine/molgraph';
import { DEPICTION_TEMPLATES, mayMatchTemplate } from './templates';
import { glyphBoxes, bondSegments, drawingProblems, labelSideGlyphs, rectDist, segDist, type Rect, type Seg } from './drawcheck';
import { arrangeFragments, clashScore, relieveClashes, CLASH_GAP, FRAG_GAP, ROW_MARGIN, ROW_MAX_W, type P } from './layout';

export interface RenderedAtom {
  map: number;
  x: number;
  y: number;
  /** Element symbol; dummies (map >= 900) are 'B' (negative: a base) or 'A' (an acid). */
  symbol: string;
  lonePairs: number;
  charge: number;
  /** Pixel centers of the drawn lone-pair dot pairs (length === lonePairs when drawn). */
  lpPos: { x: number; y: number }[];
}
export interface RenderedBond { a: number; b: number; x: number; y: number; order: number }
export interface RenderedMol {
  svg: string; atoms: RenderedAtom[]; bonds: RenderedBond[]; graph: MolGraph; width: number; height: number;
  /** false when the clash-relieved layout would have changed perceived stereo and RDKit's own layout was kept. */
  stereoKept: boolean;
}

export interface RenderOpts {
  width: number; height: number; lonePairs: boolean; bondLength?: number;
  /**
   * Grow the canvas (up to MAX_AUTO_W wide) when the molecule would otherwise be drawn with bonds shorter
   * than MIN_AUTO_BOND px; width/height are then minimums. The view scales it to the screen, and tap
   * targets scale with it (pickTarget's `scale`).
   */
  autoSize?: boolean;
  /** Draw '+' between neighbouring fragments of a row (reactants of one side of a reaction). */
  plus?: boolean;
  /**
   * Wrap the fragment row beyond this many bond lengths (default ROW_MAX_W). Narrow option cards use less;
   * interactive views pass rowMaxForWidth(their CSS width) so phone tap targets stay >= 36 px.
   */
  maxRowWidth?: number;
}
/** Gap between fragments' drawn labels, in bond lengths (LABEL_GAP), and with a '+' between them (PLUS_GAP). */
const LABEL_GAP = 1.2;
const PLUS_GAP = 1.8;

/**
 * Approximate half-width (bond lengths) of each atom's drawn label, in molblock atom order: none for a
 * skeletal carbon, ~0.3 per letter, more for an H count ("CH3", "HO") and a charge sign.
 */
function labelPads(maps: number[], graph: MolGraph): number[] {
  const deg = new Map<number, number>();
  for (const k of graph.bonds.keys()) for (const m of k.split('-').map(Number)) deg.set(m, (deg.get(m) ?? 0) + 1);
  return maps.map((m) => {
    const a = graph.atoms.get(m);
    if (!a) return 0;
    const d = deg.get(m) ?? 0;
    if (a.symbol === 'C' && d >= 2 && a.charge === 0) return 0;
    const letters = a.symbol === '*' ? 1 : a.symbol.length;
    return 0.3 * letters + (a.implicitH > 0 ? (a.implicitH > 1 ? 0.65 : 0.45) : 0) + (a.charge !== 0 ? 0.25 : 0);
  });
}
const MIN_AUTO_BOND = 34;
const MAX_AUTO_W = 620;

const DEFAULT_BOND_PX = 50;

/** atom maps from a V2000 molblock, in atom order (cols 61-63) */
function molblockMaps(mb: string[]): number[] {
  const n = parseInt(mb[3].slice(0, 3), 10);
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push(parseInt(mb[4 + i].slice(60, 63), 10) || 0);
  return out;
}

/** Same molblock with atom-map columns zeroed, so RDKit draws no ":n" labels. */
function stripMaps(mb: string[]): string {
  const n = parseInt(mb[3].slice(0, 3), 10);
  const out = mb.slice();
  for (let i = 0; i < n; i++) {
    const line = out[4 + i];
    if (line.length >= 63) out[4 + i] = line.slice(0, 60) + '  0' + line.slice(63);
  }
  return out.join('\n');
}

function molblockGeometry(mb: string[]): { pos: P[]; bonds: [number, number][] } {
  const n = parseInt(mb[3].slice(0, 3), 10);
  const nb = parseInt(mb[3].slice(3, 6), 10);
  const pos: P[] = [];
  for (let i = 0; i < n; i++) pos.push({ x: parseFloat(mb[4 + i].slice(0, 10)), y: parseFloat(mb[4 + i].slice(10, 20)) });
  const bonds: [number, number][] = [];
  for (let j = 0; j < nb; j++) {
    const l = mb[4 + n + j];
    bonds.push([parseInt(l.slice(0, 3), 10) - 1, parseInt(l.slice(3, 6), 10) - 1]);
  }
  return { pos, bonds };
}

function withCoords(mb: string[], pos: P[]): string[] {
  const out = mb.slice();
  pos.forEach((p, i) => {
    const l = out[4 + i];
    out[4 + i] = p.x.toFixed(4).padStart(10) + p.y.toFixed(4).padStart(10) + l.slice(20);
  });
  return out;
}

const isoSmiles = (rd: RDKitModule, mb: string): string | null => {
  const m = rd.get_mol(mb, JSON.stringify({ removeHs: false }));
  if (!m) return null;
  try { return m.is_valid() ? m.get_smiles() : null; } finally { m.delete(); }
};

type Laid = { mb: string[]; stereoKept: boolean; size: { w: number; h: number; L: number }; score: number };

/**
 * Lay fragments out in a row in SMILES order and relieve RDKit's depiction clashes (substituent labels
 * on top of each other; see layout.ts). A relieved layout is used only if the stereo perceived from the moved
 * coordinates (wedges are re-read with them) is unchanged; otherwise the fragment row alone
 * (a translation, stereo-safe), else RDKit's layout. `alt` (lazily computed CoordGen layout) is tried
 * when RDKit's layout still has a bad contact (bridged rings) and used only if clearly better.
 */
function relayout(rd: RDKitModule, mb: string[], alt: () => string[] | null, gap = FRAG_GAP, rowMax = ROW_MAX_W, pad?: number[], labelAware = true): Laid {
  const ref = isoSmiles(rd, mb.join('\n'));
  const best = (m: string[]): Laid | null => {
    const { pos, bonds } = molblockGeometry(m);
    const size = (p: P[]) => {
      const xs = p.map((q) => q.x);
      const ys = p.map((q) => q.y);
      const L = bonds.length ? bonds.reduce((s, [a, b]) => s + Math.hypot(p[a].x - p[b].x, p[a].y - p[b].y), 0) / bonds.length : 1.5;
      return { w: (Math.max(...xs) - Math.min(...xs)) / L, h: (Math.max(...ys) - Math.min(...ys)) / L, L };
    };
    const score = (p: P[]) => clashScore(p, bonds, gap);
    const sep = arrangeFragments(pos, bonds, rowMax, gap, pad);
    const full = arrangeFragments(relieveClashes(sep, bonds, gap, labelAware ? pad : undefined), bonds, rowMax, gap, pad);
    for (const cand of [full, sep]) {
      const out = withCoords(m, cand);
      if (ref !== null && isoSmiles(rd, out.join('\n')) === ref) return { mb: out, stereoKept: true, size: size(cand), score: score(cand) };
    }
    return null;
  };
  const main = best(mb);
  if (main && main.score >= 0.8) return main;
  const a = alt();
  const other = a ? best(a) : null;
  if (other && (!main || other.score > main.score + 0.15)) return other;
  if (main) return main;
  const { pos, bonds } = molblockGeometry(mb);
  const xs = pos.map((q) => q.x);
  const ys = pos.map((q) => q.y);
  return { mb, stereoKept: false, size: { w: (Math.max(...xs) - Math.min(...xs)) / 1.5, h: (Math.max(...ys) - Math.min(...ys)) / 1.5, L: 1.5 }, score: clashScore(pos, bonds, CLASH_GAP) };
}

/** Template query mols, parsed once per RDKit module (they live as long as the page). */
let templateMols: { rd: RDKitModule; mols: ReturnType<RDKitModule['get_mol']>[] } | null = null;

/** The molecule laid out on the first matching depiction template (templates.ts), as a molblock; null if none matches. */
function templated(rd: RDKitModule, mb: string[]): string[] | null {
  // cheap gate: heavy atoms and ring count (bonds − atoms + fragments) from the molblock
  const n = parseInt(mb[3].slice(0, 3), 10);
  const { bonds } = molblockGeometry(mb);
  const heavy = mb.slice(4, 4 + n).filter((l) => l.slice(31, 34).trim() !== 'H').length;
  const parent = Array.from({ length: n }, (_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (const [a, b] of bonds) parent[find(a)] = find(b);
  const frags = new Set(parent.map((_, i) => find(i))).size;
  if (!mayMatchTemplate(heavy, bonds.length - n + frags)) return null;
  if (templateMols?.rd !== rd) templateMols = { rd, mols: DEPICTION_TEMPLATES.map((t) => rd.get_mol(t)) };
  for (const q of templateMols.mols) {
    if (!q) continue;
    const m = rd.get_mol(mb.join('\n'), JSON.stringify({ removeHs: false }));
    try {
      if (!m || !m.is_valid()) continue;
      const res = m.generate_aligned_coords(q, JSON.stringify({ useCoordGen: false, acceptFailure: false }));
      if (res && res !== '{}') return m.get_molblock().split('\n');
    } finally {
      m?.delete();
    }
  }
  return null;
}

const TAU = Math.PI * 2;
const angDist = (a: number, b: number) => {
  const d = Math.abs(((a - b) % TAU + TAU) % TAU);
  return Math.min(d, TAU - d);
};

/** Dot radius and the half-distance between the two dots of a pair, for a drawn bond length. */
const dotRadius = (bondPx: number) => Math.max(1.6, bondPx * 0.04);
// half the centre distance of a pair's dots; at small bond lengths the dots would otherwise touch
const dotSep = (bondPx: number) => Math.max(bondPx * 0.075, dotRadius(bondPx) * 1.6);
/** The two dot centres of a pair centred at distance t along angle a from (x, y). */
function pairDots(x: number, y: number, a: number, t: number, bondPx: number): [P, P] {
  const cx = x + t * Math.cos(a);
  const cy = y + t * Math.sin(a);
  const dx = -Math.sin(a) * dotSep(bondPx);
  const dy = Math.cos(a) * dotSep(bondPx);
  return [{ x: cx + dx, y: cy + dy }, { x: cx - dx, y: cy - dy }];
}

/**
 * Place `n` lone pairs around an atom, outside its drawn label and away from bonds. Angles are in
 * screen space (y down).
 *
 * `glyphs` are the boxes of the label RDKit actually drew for this atom ("Br", "OH", "NH₂", the charge sign,
 * H subscripts; see drawcheck.glyphBoxes). In each of 36 directions a pair is pushed out until both dots
 * clear every glyph box by a margin. Pairs then go where they are farthest (in angle) from bonds and the
 * pairs already placed, penalised when the rest of the label (H, H₂, charge) pushes them away from the
 * element symbol, when they would sit on another atom's label or any bond (`obstacles`), or crowd a pair
 * already placed.
 */
export function placeLonePairs(
  atom: { x: number; y: number; symbol?: string },
  glyphs: Rect[],
  neighbors: { x: number; y: number }[],
  n: number,
  bondPx: number,
  obstacles: { rects: Rect[]; segs: Seg[] } = { rects: [], segs: [] },
): { x: number; y: number }[] {
  if (n <= 0) return [];
  const r = dotRadius(bondPx);
  const margin = Math.max(2, bondPx * 0.06);
  const own = glyphs.length ? glyphs : [{ x0: atom.x - 0.15 * bondPx, y0: atom.y - 0.2 * bondPx, x1: atom.x + 0.15 * bondPx, y1: atom.y + 0.2 * bondPx }];
  // The element symbol's glyph is the one on (or nearest) the atom position; H, H₂ and charge glyphs sit
  // beside it and mark their direction as taken, like a bond.
  const main = own.reduce((b, g) => (rectDist(atom.x, atom.y, g) < rectDist(atom.x, atom.y, b) ? g : b));
  const occupied: number[] = neighbors.map((p) => Math.atan2(p.y - atom.y, p.x - atom.x));
  for (const g of labelSideGlyphs(atom, glyphs)) occupied.push(Math.atan2((g.y0 + g.y1) / 2 - atom.y, (g.x0 + g.x1) / 2 - atom.x));
  if (n === 4 && neighbors.length === 0) return ionSlots(atom, own, main, occupied, bondPx, margin);
  const clearOf = (d: P[], rects: Rect[], m: number) => d.every((q) => rects.every((g) => rectDist(q.x, q.y, g) >= r + m));
  // Pairs keep at least ~0.6 of the symbol's height from its centre even beside a narrow glyph ("I", "l"),
  // so four pairs do not swamp a one-stroke letter.
  const tStart = Math.max(0.2 * bondPx, 0.6 * (main.y1 - main.y0));
  const pushOut = (a: number, rects: Rect[]) => {
    let t = tStart;
    while (t < 1.2 * bondPx && !clearOf(pairDots(atom.x, atom.y, a, t, bondPx), rects, margin)) t += 0.5;
    return t;
  };
  const N = 36;
  const cands = Array.from({ length: N }, (_, i) => {
    const a = (i * TAU) / N - Math.PI / 2;
    const t = pushOut(a, own);
    const dots = pairDots(atom.x, atom.y, a, t, bondPx);
    const blocked = !clearOf(dots, obstacles.rects, margin) || dots.some((q) => obstacles.segs.some((sg) => segDist(q.x, q.y, sg) < r + margin));
    // how far the rest of the label (H, H₂, charge) pushes the pair beyond the element symbol
    return { a, t, beside: t - pushOut(a, [main]), dots, blocked };
  });
  const tMin = Math.min(...cands.map((c) => c.t));
  const out: { x: number; y: number }[] = [];
  const placed: P[] = [];
  for (let k = 0; k < n; k++) {
    let best = cands[0];
    let bestS = -Infinity;
    for (const c of cands) {
      const sep = occupied.length ? Math.min(...occupied.map((o) => angDist(o, c.a))) : Math.PI;
      const crowd = c.dots.some((q) => placed.some((d) => Math.hypot(q.x - d.x, q.y - d.y) < 3 * dotSep(bondPx)));
      const s = sep - (3 * c.beside + 0.8 * (c.t - tMin)) / bondPx - (c.blocked ? 3 : 0) - (crowd ? 1.5 : 0);
      if (s > bestS + 1e-9) { best = c; bestS = s; }
    }
    occupied.push(best.a);
    placed.push(...best.dots);
    out.push({ x: atom.x + best.t * Math.cos(best.a), y: atom.y + best.t * Math.sin(best.a) });
  }
  return out;
}

/**
 * An isolated ion with four pairs (I⁻, Br⁻, Cl⁻): top / right / bottom / left slots, turned (by up to 40°)
 * so the charge sign falls between two slots, at >= 0.75 of the symbol's height, clear of the label.
 * A free-form placement packs eight dots into an irregular ring that reads badly on a phone.
 */
function ionSlots(atom: P, own: Rect[], main: Rect, taken: number[], bondPx: number, margin: number): P[] {
  const r = dotRadius(bondPx);
  let turn = 0;
  let bestSep = -1;
  for (let deg = -40; deg <= 40; deg += 5) {
    const t = (deg * Math.PI) / 180;
    const slots = [0, 1, 2, 3].map((k) => t - Math.PI / 2 + (k * Math.PI) / 2);
    const sep = taken.length ? Math.min(...taken.flatMap((o) => slots.map((a) => angDist(o, a)))) : Math.PI;
    if (sep > bestSep + 1e-9 || (Math.abs(sep - bestSep) < 1e-9 && Math.abs(deg) < Math.abs((turn * 180) / Math.PI))) { bestSep = sep; turn = t; }
  }
  // and far enough out that neighbouring pairs (90° apart) are >= 1.1 × a pair's own dot spacing apart
  const t0 = Math.max(0.75 * (main.y1 - main.y0), dotSep(bondPx) * (1 + 1.1 * Math.SQRT2));
  const angles = [0, 1, 2, 3].map((k) => turn - Math.PI / 2 + (k * Math.PI) / 2);
  const dist = angles.map((a) => {
    let t = t0;
    while (t < 1.5 * bondPx && !pairDots(atom.x, atom.y, a, t, bondPx).every((q) => own.every((g) => rectDist(q.x, q.y, g) >= r + margin))) t += 0.5;
    return t;
  });
  // one radius for all four, so the pairs form a regular cross
  const t = Math.max(...dist);
  return angles.map((a) => ({ x: atom.x + t * Math.cos(a), y: atom.y + t * Math.sin(a) }));
}

function lonePairDots(atom: { x: number; y: number }, lp: { x: number; y: number }[], bondPx: number): string {
  const r = dotRadius(bondPx);
  return lp
    .map((p) => {
      const a = Math.atan2(p.y - atom.y, p.x - atom.x);
      const t = Math.hypot(p.x - atom.x, p.y - atom.y);
      return pairDots(atom.x, atom.y, a, t, bondPx)
        .map((q) => `<circle class='lp' cx='${q.x.toFixed(1)}' cy='${q.y.toFixed(1)}' r='${r.toFixed(1)}' fill='#1B2230'/>`)
        .join('');
    })
    .join('');
}

/**
 * Render an atom-mapped SMILES to SVG with RDKit and return atom/bond pixel coordinates in the SVG's
 * coordinate space. Map numbers are kept for identity but not drawn.
 *
 * Atom centers come from RDKit's own drawing: every atom is highlighted with a transparent circle
 * (atomHighlightsAreCircles centers the circle on the atom position), the circles are parsed and then
 * stripped from the output.
 */
export function renderMol(rd: RDKitModule, smiles: string, opts: RenderOpts): RenderedMol {
  const bondPx = opts.bondLength ?? DEFAULT_BOND_PX;
  const graph = parseMapped(rd, smiles);
  const src = rd.get_mol(smiles, JSON.stringify({ removeHs: false }));
  if (!src || !src.is_valid()) {
    src?.delete();
    throw new Error(`invalid SMILES: ${smiles}`);
  }
  let mb: string[];
  let coordgen: string[] | null = null;
  try {
    mb = src.get_molblock().split('\n');
    try { coordgen = src.get_new_coords(true).split('\n'); } catch { coordgen = null; }
  } finally {
    src.delete();
  }
  const maps = molblockMaps(mb);
  const cg = coordgen;
  const gap = opts.plus ? PLUS_GAP : LABEL_GAP;
  const rowMax = opts.maxRowWidth ?? ROW_MAX_W;
  const pads = labelPads(maps, graph);
  // A depiction template (templates.ts) wins when one matches and the stereo it implies is unchanged.
  const tpl = templated(rd, mb);
  const layout = (labelAware: boolean): Laid => {
    if (tpl && molblockMaps(tpl).join() === maps.join()) {
      const t = stripMaps(tpl).split('\n');
      const ref = isoSmiles(rd, stripMaps(mb));
      const r = ref !== null && isoSmiles(rd, t.join('\n')) === ref ? relayout(rd, t, () => null, gap, rowMax, pads, labelAware) : null;
      if (r?.stereoKept) return r;
    }
    return relayout(rd, stripMaps(mb).split('\n'), () => (cg && molblockMaps(cg).join() === maps.join() ? stripMaps(cg).split('\n') : null), gap, rowMax, pads, labelAware);
  };
  const atomLabels: Record<string, string> = {};
  maps.forEach((m, i) => {
    const a = graph.atoms.get(m);
    if (a && a.symbol === '*') atomLabels[String(i)] = a.charge < 0 ? 'B<sup>-</sup>' : 'A';
  });
  const draw = (laid: Laid) => {
    let width = opts.width;
    let height = opts.height;
    if (opts.autoSize) {
      // Padding of ~1.6 bond lengths around the drawing (RDKit's margins + labels).
      const needW = MIN_AUTO_BOND * (laid.size.w + ROW_MARGIN);
      width = Math.round(Math.min(MAX_AUTO_W, Math.max(opts.width, needW)));
      const bond = Math.min(bondPx, width / (laid.size.w + ROW_MARGIN));
      const fit = bond * (laid.size.h + ROW_MARGIN);
      // A canvas widened for a row of fragments is cut to the row's height (>= 120 px), not padded to opts.height.
      const minH = width > opts.width ? Math.min(opts.height, Math.max(120, fit)) : opts.height;
      height = Math.round(Math.min(width * 1.3, Math.max(minH, fit)));
    }
    const drawMol = rd.get_mol(laid.mb.join('\n'), JSON.stringify({ removeHs: false }));
    if (!drawMol || !drawMol.is_valid()) {
      drawMol?.delete();
      throw new Error(`could not re-read molblock for ${smiles}`);
    }
    try {
      const n = drawMol.get_num_atoms();
      const raw = drawMol.get_svg_with_highlights(
        JSON.stringify({
          width,
          height,
          atoms: Array.from({ length: n }, (_, i) => i),
          bonds: [],
          atomHighlightsAreCircles: true,
          highlightColour: [1, 1, 1, 0],
          fixedBondLength: bondPx,
          explicitMethyl: true,
          atomLabels,
          clearBackground: false,
        }),
      );
      return { laid, raw, width, height };
    } finally {
      drawMol.delete();
    }
  };
  /** Label defects RDKit's drawing of a layout has (labels on labels or bonds, a bond out through an H). */
  const defects = (raw: string) => {
    const centers: { x: number; y: number; symbol: string }[] = [];
    for (const m of raw.matchAll(/<ellipse cx='([-\d.]+)' cy='([-\d.]+)'[^>]*class='atom-(\d+)'[^>]*\/>/g)) {
      centers[Number(m[3])] = { x: Number(m[1]), y: Number(m[2]), symbol: graph.atoms.get(maps[Number(m[3])])?.symbol ?? '' };
    }
    const d = drawingProblems(raw, 0.5, undefined, centers);
    return d.labelOnLabel + d.labelOnBond + d.bondIntoLabel;
  };
  // Label-aware clash relief (layout.ts) moves substituents by estimated label boxes; RDKit decides where
  // the H of "NH⁺" actually goes. If the drawing shows a label defect, try the plain relief, then CoordGen's
  // depiction, and keep whichever draws with the fewest. The defects depend on the fragment row width
  // (maxRowWidth), so crossing the phone/laptop breakpoint can switch a molecule between these candidates
  // and change its internal layout, not just its fragment row.
  let drawn = draw(layout(true));
  let bad = defects(drawn.raw);
  const alternatives: (() => Laid | null)[] = [
    () => layout(false),
    // CoordGen's depiction, when RDKit's own still has a defect (stereo checked by relayout as usual)
    () => {
      if (tpl || !cg || molblockMaps(cg).join() !== maps.join()) return null;
      const r = relayout(rd, stripMaps(cg).split('\n'), () => null, gap, rowMax, pads);
      return r.stereoKept && isoSmiles(rd, r.mb.join('\n')) === isoSmiles(rd, stripMaps(mb)) ? r : null;
    },
  ];
  for (const alt of alternatives) {
    if (bad === 0) break;
    const l = alt();
    if (!l) continue;
    const d = draw(l);
    const n = defects(d.raw);
    if (n < bad) { drawn = d; bad = n; }
  }
  const { raw, width, height } = drawn;
  const laid = drawn.laid;

  const pos = new Map<number, { x: number; y: number }>();
  for (const m of raw.matchAll(/<ellipse cx='([-\d.]+)' cy='([-\d.]+)'[^>]*class='atom-(\d+)'[^>]*\/>/g)) {
    pos.set(maps[Number(m[3])], { x: Number(m[1]), y: Number(m[2]) });
  }
  let svg = raw.replace(/<ellipse[^>]*class='atom-\d+'[^>]*\/>\s*/g, '').replace(/<\?xml[^>]*\?>\s*/, '');
  if (pos.size !== maps.length) throw new Error(`renderMol: found ${pos.size} atom centers, expected ${maps.length}`);

  // Actual drawn bond length (RDKit shrinks below fixedBondLength for big molecules).
  const bondList: RenderedBond[] = [];
  for (const [k, order] of graph.bonds) {
    const [a, b] = k.split('-').map(Number);
    const pa = pos.get(a)!;
    const pb = pos.get(b)!;
    bondList.push({ a, b, x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2, order });
  }
  const lens = bondList.map((b) => {
    const pa = pos.get(b.a)!;
    const pb = pos.get(b.b)!;
    return Math.hypot(pa.x - pb.x, pa.y - pb.y);
  });
  const drawnBond = lens.length ? lens.reduce((s, x) => s + x, 0) / lens.length : bondPx;

  // The label glyphs RDKit drew (by molblock atom index) and the bond strokes: dots go outside both.
  const glyphs = glyphBoxes(raw);
  const strokes = bondSegments(raw);
  const atoms: RenderedAtom[] = [];
  let dots = '';
  for (const [idx, m] of maps.entries()) {
    const g = graph.atoms.get(m)!;
    const p = pos.get(m)!;
    const lp = lonePairCount(graph, m);
    const neighbors = bondList
      .filter((b) => b.a === m || b.b === m)
      .map((b) => pos.get(b.a === m ? b.b : b.a)!);
    const symbol = g.symbol === '*' ? (g.charge < 0 ? 'B' : 'A') : g.symbol;
    // Dummy base "B:" draws its pair; the RDKit label already carries its charge sign.
    const others = { rects: [...glyphs].filter(([i]) => i !== idx).flatMap(([, rs]) => rs), segs: strokes };
    const lpPos = placeLonePairs({ ...p, symbol }, glyphs.get(idx) ?? [], neighbors, lp, drawnBond, others);
    if (opts.lonePairs) dots += lonePairDots(p, lpPos, drawnBond);
    atoms.push({ map: m, x: p.x, y: p.y, symbol, lonePairs: lp, charge: g.charge, lpPos });
  }
  if (dots) svg = svg.replace(/<\/svg>\s*$/, `<g class='lone-pairs'>${dots}</g></svg>`);
  if (opts.plus) {
    const plus = plusSigns(maps, pos, bondList, labelPads(maps, graph), drawnBond);
    if (plus) svg = svg.replace(/<\/svg>\s*$/, `<g class='plus-signs'>${plus}</g></svg>`);
  }
  return { svg, atoms, bonds: bondList, graph, width, height, stereoKept: laid.stereoKept };
}

/**
 * '+' between neighbouring fragments of the same row, centred in the gap between their drawn extents
 * (atom label half-widths from labelPads, the same estimate arrangeFragments spaced the row with).
 * Fragments are taken in atom order (= SMILES order = left → right, see arrangeFragments).
 */
function plusSigns(maps: number[], pos: Map<number, { x: number; y: number }>, bonds: RenderedBond[], pads: number[], L: number): string {
  const parent = new Map(maps.map((m) => [m, m]));
  const find = (m: number): number => (parent.get(m) === m ? m : find(parent.get(m)!));
  for (const b of bonds) parent.set(find(b.a), find(b.b));
  const frags: { x0: number; x1: number; y0: number; y1: number }[] = [];
  const index = new Map<number, number>();
  maps.forEach((m, i) => {
    const root = find(m);
    if (!index.has(root)) { index.set(root, frags.length); frags.push({ x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity }); }
    const f = frags[index.get(root)!];
    const p = pos.get(m)!;
    const half = pads[i] * L;
    f.x0 = Math.min(f.x0, p.x - half);
    f.x1 = Math.max(f.x1, p.x + half);
    f.y0 = Math.min(f.y0, p.y);
    f.y1 = Math.max(f.y1, p.y);
  });
  const size = Math.max(14, 0.55 * L);
  let out = '';
  for (let i = 1; i < frags.length; i++) {
    const a = frags[i - 1];
    const b = frags[i];
    if (b.x0 <= a.x1 || b.y0 > a.y1 + 1 || a.y0 > b.y1 + 1) continue; // next row
    const cx = (a.x1 + b.x0) / 2;
    const cy = ((a.y0 + a.y1) / 2 + (b.y0 + b.y1) / 2) / 2;
    out += `<text class='plus' x='${cx.toFixed(1)}' y='${cy.toFixed(1)}' text-anchor='middle' dominant-baseline='central' font-size='${size.toFixed(0)}' font-family='sans-serif' fill='#1B2230'>+</text>`;
  }
  return out;
}

/**
 * Nearest atom center within its tap radius: max(minRadius, half the distance to its nearest
 * neighbor atom). Ties go to the nearest atom. Returns the atom map or null.
 */
export function hitTest(
  atoms: { map: number; x: number; y: number }[],
  x: number,
  y: number,
  minRadius = 18,
): number | null {
  let best: number | null = null;
  let bestD = Infinity;
  for (const a of atoms) {
    let nn = Infinity;
    for (const b of atoms) if (b !== a) nn = Math.min(nn, Math.hypot(a.x - b.x, a.y - b.y));
    const radius = Math.max(minRadius, nn === Infinity ? minRadius : nn / 2);
    const d = Math.hypot(a.x - x, a.y - y);
    if (d <= radius && d < bestD) { best = a.map; bestD = d; }
  }
  return best;
}
