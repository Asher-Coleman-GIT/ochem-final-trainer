import type { RDKitModule } from '../engine/rdkit';
import { parseMapped, lonePairCount, type MolGraph } from '../engine/molgraph';
import { arrangeFragments, closestNonBonded, relieveClashes, CLASH_GAP, FRAG_GAP, ROW_MAX_W, type P } from './layout';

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
  /** Wrap the fragment row beyond this many bond lengths (default ROW_MAX_W); narrow option cards use less. */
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
function relayout(rd: RDKitModule, mb: string[], alt: () => string[] | null, gap = FRAG_GAP, rowMax = ROW_MAX_W, pad?: number[]): Laid {
  const ref = isoSmiles(rd, mb.join('\n'));
  const best = (m: string[]): Laid | null => {
    const { pos, bonds } = molblockGeometry(m);
    const size = (p: P[]) => {
      const xs = p.map((q) => q.x);
      const ys = p.map((q) => q.y);
      const L = bonds.length ? bonds.reduce((s, [a, b]) => s + Math.hypot(p[a].x - p[b].x, p[a].y - p[b].y), 0) / bonds.length : 1.5;
      return { w: (Math.max(...xs) - Math.min(...xs)) / L, h: (Math.max(...ys) - Math.min(...ys)) / L, L };
    };
    const score = (p: P[]) => { const c = closestNonBonded(p, bonds); return Math.min(c.intra, c.inter * (CLASH_GAP / FRAG_GAP)); };
    const sep = arrangeFragments(pos, bonds, rowMax, gap, pad);
    const full = arrangeFragments(relieveClashes(sep, bonds), bonds, rowMax, gap, pad);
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
  const c = closestNonBonded(pos, bonds);
  const xs = pos.map((q) => q.x);
  const ys = pos.map((q) => q.y);
  return { mb, stereoKept: false, size: { w: (Math.max(...xs) - Math.min(...xs)) / 1.5, h: (Math.max(...ys) - Math.min(...ys)) / 1.5, L: 1.5 }, score: Math.min(c.intra, c.inter) };
}

const TAU = Math.PI * 2;
const angDist = (a: number, b: number) => {
  const d = Math.abs(((a - b) % TAU + TAU) % TAU);
  return Math.min(d, TAU - d);
};

/**
 * Place `n` lone pairs around an atom, away from bonds, the implicit-H label and the charge sign.
 * Angles are in screen space (y down).
 */
function placeLonePairs(
  atom: { x: number; y: number; symbol: string; charge: number; implicitH: number },
  neighbors: { x: number; y: number }[],
  n: number,
  bondPx: number,
): { x: number; y: number }[] {
  if (n <= 0) return [];
  const occupied: number[] = neighbors.map((p) => Math.atan2(p.y - atom.y, p.x - atom.x));
  if (atom.implicitH > 0) {
    // RDKit puts the H label on the side opposite the bonds (left when there are none).
    const meanX = neighbors.reduce((s, p) => s + (p.x - atom.x), 0);
    occupied.push(neighbors.length > 0 && meanX < 0 ? 0 : Math.PI);
  }
  if (atom.charge !== 0) occupied.push(-Math.PI / 4);
  const candidates = Array.from({ length: 24 }, (_, i) => (i * TAU) / 24 - Math.PI / 2);
  const out: { x: number; y: number }[] = [];
  const rx = (atom.symbol.length > 1 ? 0.42 : 0.3) * bondPx;
  const ry = 0.3 * bondPx;
  for (let k = 0; k < n; k++) {
    let best = candidates[0];
    let bestD = -1;
    for (const c of candidates) {
      const d = occupied.length ? Math.min(...occupied.map((o) => angDist(o, c))) : Math.PI;
      if (d > bestD + 1e-9) { best = c; bestD = d; }
    }
    occupied.push(best);
    out.push({ x: atom.x + rx * Math.cos(best), y: atom.y + ry * Math.sin(best) });
  }
  return out;
}

function lonePairDots(atom: { x: number; y: number }, lp: { x: number; y: number }[], bondPx: number): string {
  const r = Math.max(1.6, bondPx * 0.04);
  const sep = bondPx * 0.075;
  return lp
    .map((p) => {
      const a = Math.atan2(p.y - atom.y, p.x - atom.x) + Math.PI / 2;
      const dx = Math.cos(a) * sep;
      const dy = Math.sin(a) * sep;
      return `<circle class='lp' cx='${(p.x + dx).toFixed(1)}' cy='${(p.y + dy).toFixed(1)}' r='${r.toFixed(1)}' fill='#1B2230'/>` +
        `<circle class='lp' cx='${(p.x - dx).toFixed(1)}' cy='${(p.y - dy).toFixed(1)}' r='${r.toFixed(1)}' fill='#1B2230'/>`;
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
  const laid = relayout(rd, stripMaps(mb).split('\n'), () => (cg && molblockMaps(cg).join() === maps.join() ? stripMaps(cg).split('\n') : null), opts.plus ? PLUS_GAP : LABEL_GAP, opts.maxRowWidth ?? ROW_MAX_W, labelPads(maps, graph));
  let width = opts.width;
  let height = opts.height;
  if (opts.autoSize) {
    // Padding of ~1.6 bond lengths around the drawing (RDKit's margins + labels).
    const needW = MIN_AUTO_BOND * (laid.size.w + 1.6);
    width = Math.round(Math.min(MAX_AUTO_W, Math.max(opts.width, needW)));
    const bond = Math.min(bondPx, width / (laid.size.w + 1.6));
    const fit = bond * (laid.size.h + 1.6);
    // A canvas widened for a row of fragments is cut to the row's height (>= 120 px), not padded to opts.height.
    const minH = width > opts.width ? Math.min(opts.height, Math.max(120, fit)) : opts.height;
    height = Math.round(Math.min(width * 1.3, Math.max(minH, fit)));
  }
  const drawMol = rd.get_mol(laid.mb.join('\n'), JSON.stringify({ removeHs: false }));
  if (!drawMol || !drawMol.is_valid()) {
    drawMol?.delete();
    throw new Error(`could not re-read molblock for ${smiles}`);
  }
  let raw: string;
  try {
    const n = drawMol.get_num_atoms();
    const atomLabels: Record<string, string> = {};
    maps.forEach((m, i) => {
      const a = graph.atoms.get(m);
      if (a && a.symbol === '*') atomLabels[String(i)] = a.charge < 0 ? 'B<sup>-</sup>' : 'A';
    });
    raw = drawMol.get_svg_with_highlights(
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
  } finally {
    drawMol.delete();
  }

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

  const atoms: RenderedAtom[] = [];
  let dots = '';
  for (const m of maps) {
    const g = graph.atoms.get(m)!;
    const p = pos.get(m)!;
    const lp = lonePairCount(graph, m);
    const neighbors = bondList
      .filter((b) => b.a === m || b.b === m)
      .map((b) => pos.get(b.a === m ? b.b : b.a)!);
    const symbol = g.symbol === '*' ? (g.charge < 0 ? 'B' : 'A') : g.symbol;
    // Dummy base "B:" draws its pair; the RDKit label already carries its charge sign.
    const lpPos = placeLonePairs({ ...p, symbol, charge: g.charge, implicitH: g.implicitH }, neighbors, lp, drawnBond);
    if (opts.lonePairs) dots += lonePairDots(p, lpPos, drawnBond);
    atoms.push({ map: m, x: p.x, y: p.y, symbol, lonePairs: lp, charge: g.charge, lpPos });
  }
  if (dots) svg = svg.replace(/<\/svg>\s*$/, `<g class='lone-pairs'>${dots}</g></svg>`);
  if (opts.plus) {
    const plus = plusSigns(maps, pos, bondList, graph, drawnBond);
    if (plus) svg = svg.replace(/<\/svg>\s*$/, `<g class='plus-signs'>${plus}</g></svg>`);
  }
  return { svg, atoms, bonds: bondList, graph, width, height, stereoKept: laid.stereoKept };
}

/**
 * '+' between neighbouring fragments of the same row, centred in the gap between their drawn extents
 * (atom labels approximated: a heteroatom/CH3 label reaches ~0.35 bond lengths, an H count ~0.5 more).
 * Fragments are taken in atom order (= SMILES order = left → right, see arrangeFragments).
 */
function plusSigns(maps: number[], pos: Map<number, { x: number; y: number }>, bonds: RenderedBond[], graph: MolGraph, L: number): string {
  const parent = new Map(maps.map((m) => [m, m]));
  const find = (m: number): number => (parent.get(m) === m ? m : find(parent.get(m)!));
  for (const b of bonds) parent.set(find(b.a), find(b.b));
  const deg = new Map<number, number>();
  for (const b of bonds) { deg.set(b.a, (deg.get(b.a) ?? 0) + 1); deg.set(b.b, (deg.get(b.b) ?? 0) + 1); }
  const frags: { x0: number; x1: number; y0: number; y1: number }[] = [];
  const index = new Map<number, number>();
  for (const m of maps) {
    const root = find(m);
    if (!index.has(root)) { index.set(root, frags.length); frags.push({ x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity }); }
    const f = frags[index.get(root)!];
    const p = pos.get(m)!;
    const g = graph.atoms.get(m)!;
    const labelled = g.symbol !== 'C' || (deg.get(m) ?? 0) <= 1;
    const half = labelled ? 0.35 * L : 0;
    const h = labelled && g.implicitH > 0 ? 0.5 * L : 0;
    f.x0 = Math.min(f.x0, p.x - half - h);
    f.x1 = Math.max(f.x1, p.x + half + h);
    f.y0 = Math.min(f.y0, p.y);
    f.y1 = Math.max(f.y1, p.y);
  }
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
