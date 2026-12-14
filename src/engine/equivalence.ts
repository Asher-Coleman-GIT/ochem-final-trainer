import type { RDKitModule } from './rdkit';
import type { Arrow } from './types';
import type { MolGraph } from './molgraph';
import { applyArrows } from './arrows';

/**
 * Write a graph as an atom-mapped SMILES: every atom is a bracket atom (element, implicit H, charge, map)
 * and every bond is a ring-closure pair, atoms joined with '.'. No stereo (the graph has none).
 */
export function graphToSmiles(g: MolGraph): string {
  const ids = [...g.atoms.keys()].sort((a, b) => a - b);
  const closures = new Map<number, string[]>(ids.map((id) => [id, []]));
  let n = 0;
  const label = (k: number) => (k < 10 ? String(k) : k < 100 ? `%${k}` : `%(${k})`);
  for (const [key, order] of g.bonds) {
    const [a, b] = key.split('-').map(Number);
    const sym = order === 2 ? '=' : order === 3 ? '#' : '';
    const l = label(++n);
    closures.get(a)?.push(sym + l);
    closures.get(b)?.push(sym + l);
  }
  return ids
    .map((id) => {
      const a = g.atoms.get(id)!;
      const h = a.implicitH > 0 ? `H${a.implicitH > 1 ? a.implicitH : ''}` : '';
      const c = a.charge === 0 ? '' : `${a.charge > 0 ? '+' : '-'}${Math.abs(a.charge) > 1 ? Math.abs(a.charge) : ''}`;
      return `[${a.isotope ? a.isotope : ''}${a.symbol}${h}${c}:${id}]${closures.get(id)!.join('')}`;
    })
    .join('.');
}

const stripMaps = (s: string) => s.replace(/:(\d+)\]/g, ']');
const stripStereo = (s: string) => s.replace(/@+/g, '').replace(/[/\\]/g, '');

/**
 * Sorted canonical SMILES of every fragment (dummies included), atom maps and stereo removed.
 * Returns null when the SMILES does not parse.
 */
export function speciesKey(rd: RDKitModule, smiles: string): string[] | null {
  // Parse the whole system at once: graphToSmiles bonds atoms with ring closures across '.'.
  const m = rd.get_mol(stripStereo(stripMaps(smiles)));
  if (!m) return null;
  try {
    if (!m.is_valid()) return null;
    return m.get_smiles().split('.').sort();
  } finally {
    m.delete();
  }
}

/**
 * Symmetry class of an atom in a (mapped) SMILES: canonical SMILES of the whole system with only that
 * atom keeping a map number. Stereo is retained, so stereo-distinct atoms (e.g. diastereotopic H's
 * drawn with explicit stereo) get different classes.
 */
function atomClass(rd: RDKitModule, smiles: string, map: number): string {
  const only = smiles.replace(/:(\d+)\]/g, (_, n) => (Number(n) === map ? ':1]' : ']'));
  const m = rd.get_mol(only, JSON.stringify({ removeHs: false }));
  if (!m) return `?${map}`;
  try {
    return m.get_smiles();
  } finally {
    m.delete();
  }
}

function touched(arrows: Arrow[]): number[] {
  const s = new Set<number>();
  for (const a of arrows) {
    if (a.from.kind === 'lone_pair') s.add(a.from.atom);
    else a.from.atoms.forEach((x) => s.add(x));
    if (a.to.kind === 'atom') s.add(a.to.atom);
    else a.to.atoms.forEach((x) => s.add(x));
  }
  return [...s];
}

/**
 * Whether `user` is an equivalent depiction of one of the `candidates` (key arrows + alternates):
 *  - same number of arrows as that candidate (no canceling extras),
 *  - the atoms it touches are the same multiset of symmetry classes (stereo-aware) as the candidate's,
 *  - applying it to `g` gives the next step's species up to isomorphism (maps and stereo ignored; charges
 *    and H counts compared). Arrows that cannot be replayed are never equivalent.
 */
export function equivalentOutcome(
  rd: RDKitModule,
  stepSmiles: string,
  g: MolGraph,
  user: Arrow[],
  candidates: Arrow[][],
  nextSmiles: string,
): boolean {
  let result: MolGraph;
  try {
    result = applyArrows(g, user);
  } catch {
    return false;
  }
  const classCache = new Map<number, string>();
  const cls = (m: number) => {
    if (!classCache.has(m)) classCache.set(m, atomClass(rd, stepSmiles, m));
    return classCache.get(m)!;
  };
  const sig = (arrows: Arrow[]) => touched(arrows).map(cls).sort().join('\n');
  const userSig = sig(user);
  if (!candidates.some((c) => c.length === user.length && sig(c) === userSig)) return false;
  const want = speciesKey(rd, nextSmiles);
  const have = speciesKey(rd, graphToSmiles(result));
  return want !== null && have !== null && want.join('.') === have.join('.');
}
