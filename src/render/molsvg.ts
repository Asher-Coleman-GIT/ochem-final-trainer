import type { RDKitModule } from '../engine/rdkit';
import { parseMapped, lonePairCount, type MolGraph } from '../engine/molgraph';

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
export interface RenderedMol { svg: string; atoms: RenderedAtom[]; bonds: RenderedBond[]; graph: MolGraph; width: number; height: number }

export interface RenderOpts { width: number; height: number; lonePairs: boolean; bondLength?: number }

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
      return `<circle class='lp' cx='${(p.x + dx).toFixed(1)}' cy='${(p.y + dy).toFixed(1)}' r='${r.toFixed(1)}' fill='#222'/>` +
        `<circle class='lp' cx='${(p.x - dx).toFixed(1)}' cy='${(p.y - dy).toFixed(1)}' r='${r.toFixed(1)}' fill='#222'/>`;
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
  try {
    mb = src.get_molblock().split('\n');
  } finally {
    src.delete();
  }
  const maps = molblockMaps(mb);
  const drawMol = rd.get_mol(stripMaps(mb), JSON.stringify({ removeHs: false }));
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
        width: opts.width,
        height: opts.height,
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
  return { svg, atoms, bonds: bondList, graph, width: opts.width, height: opts.height };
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
