import type { RDKitModule } from './rdkit';

export interface GAtom {
  map: number;
  symbol: string;
  charge: number;
  /** Implicit H count (explicit [H:n] neighbor atoms are separate graph nodes). */
  implicitH: number;
  /** Mass number; absent/0 = natural abundance. */
  isotope?: number;
}
export interface MolGraph {
  atoms: Map<number, GAtom>;
  /** key "a-b" with a<b; value = kekulized bond order 1|2|3 */
  bonds: Map<string, number>;
}

const SYMBOLS: Record<number, string> = {
  0: '*', 1: 'H', 3: 'Li', 5: 'B', 6: 'C', 7: 'N', 8: 'O', 9: 'F', 11: 'Na', 12: 'Mg', 13: 'Al',
  14: 'Si', 15: 'P', 16: 'S', 17: 'Cl', 19: 'K', 24: 'Cr', 26: 'Fe', 29: 'Cu', 30: 'Zn', 35: 'Br',
  46: 'Pd', 53: 'I', 76: 'Os',
};

export function bondKey(a: number, b: number): string {
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}

interface JsonAtom { z?: number; isotope?: number; impHs?: number; chg?: number }
interface JsonBond { bo?: number; atoms: [number, number] }

/**
 * Parse an atom-mapped SMILES into a graph. Explicit mapped [H:n] atoms are kept as nodes.
 * Every atom (heavy or explicit H) must carry a unique map number.
 */
export function parseMapped(rd: RDKitModule, smiles: string): MolGraph {
  const mol = rd.get_mol(smiles, JSON.stringify({ removeHs: false }));
  if (!mol || !mol.is_valid()) {
    mol?.delete();
    throw new Error(`invalid SMILES: ${smiles}`);
  }
  try {
    // get_json omits atom-map numbers; the V2000 molblock carries them (cols 61-63) in the same atom order.
    const mb = mol.get_molblock().split('\n');
    const nAtoms = parseInt(mb[3].slice(0, 3), 10);
    const maps: number[] = [];
    for (let i = 0; i < nAtoms; i++) maps.push(parseInt(mb[4 + i].slice(60, 63), 10) || 0);

    const json = JSON.parse(mol.get_json());
    const m = json.molecules[0];
    const defaults = json.defaults;
    const jAtoms: JsonAtom[] = m.atoms;
    const jBonds: JsonBond[] = m.bonds ?? [];
    if (jAtoms.length !== nAtoms) throw new Error('atom count mismatch between molblock and json');

    const atoms = new Map<number, GAtom>();
    jAtoms.forEach((a, i) => {
      const z = a.z ?? defaults.atom.z;
      const symbol = SYMBOLS[z];
      if (symbol === undefined) throw new Error(`unsupported element Z=${z}`);
      const map = maps[i];
      if (!map) {
        throw new Error(
          symbol === 'H' ? `unmapped explicit H (atom index ${i}) in ${smiles}` : `unmapped heavy atom ${symbol} (atom index ${i}) in ${smiles}`,
        );
      }
      if (atoms.has(map)) throw new Error(`duplicate map ${map}`);
      const atom: GAtom = {
        map,
        symbol,
        charge: a.chg ?? defaults.atom.chg,
        implicitH: a.impHs ?? defaults.atom.impHs,
      };
      const iso = a.isotope ?? defaults.atom.isotope ?? 0;
      if (iso) atom.isotope = iso;
      atoms.set(map, atom);
    });

    const bonds = new Map<string, number>();
    for (const b of jBonds) {
      const bo = b.bo ?? defaults.bond.bo;
      bonds.set(bondKey(maps[b.atoms[0]], maps[b.atoms[1]]), bo);
    }
    return { atoms, bonds };
  } finally {
    mol.delete();
  }
}

export function totalCharge(g: MolGraph): number {
  let t = 0;
  for (const a of g.atoms.values()) t += a.charge;
  return t;
}

const fmtCharge = (c: number) => (c > 0 ? `+${c}` : `${c}`);

/** Differences between `a` (actual) and `b` (expected). Empty array means identical. */
export function diffGraphs(a: MolGraph, b: MolGraph): string[] {
  const out: string[] = [];
  const ids = new Set([...a.atoms.keys(), ...b.atoms.keys()]);
  for (const id of [...ids].sort((x, y) => x - y)) {
    const x = a.atoms.get(id);
    const y = b.atoms.get(id);
    if (!x || !y) {
      out.push(`atom map ${id} ${x ? 'unexpected' : 'missing'}`);
      continue;
    }
    if (x.symbol !== y.symbol) out.push(`atom ${id} element: expected ${y.symbol}, got ${x.symbol}`);
    if ((x.isotope ?? 0) !== (y.isotope ?? 0)) out.push(`atom ${id} isotope: expected ${y.isotope ?? 0}, got ${x.isotope ?? 0}`);
    if (x.charge !== y.charge) out.push(`atom ${id} charge: expected ${fmtCharge(y.charge)}, got ${fmtCharge(x.charge)}`);
    if (x.implicitH !== y.implicitH) out.push(`implicit H count changed on atom map ${id}`);
  }
  const keys = new Set([...a.bonds.keys(), ...b.bonds.keys()]);
  const sorted = [...keys].sort((p, q) => {
    const [p1, p2] = p.split('-').map(Number);
    const [q1, q2] = q.split('-').map(Number);
    return p1 - q1 || p2 - q2;
  });
  for (const k of sorted) {
    const x = a.bonds.get(k) ?? 0;
    const y = b.bonds.get(k) ?? 0;
    if (x !== y) out.push(`bond ${k}: expected order ${y}, got ${x}`);
  }
  return out;
}

const VALENCE_E: Record<string, number> = {
  H: 1, Li: 1, Na: 1, K: 1, Mg: 2, B: 3, Al: 3, Cr: 6, C: 4, Si: 4, N: 5, P: 5, O: 6, S: 6, F: 7, Cl: 7, Br: 7, I: 7,
};

/** Lone pairs on an atom: (valence e- − bond orders − charge − implicit H) / 2, floored at 0. */
export function lonePairCount(g: MolGraph, map: number): number {
  const a = g.atoms.get(map);
  if (!a || a.symbol === 'H') return 0;
  if (a.symbol === '*') return a.charge < 0 ? 1 : 0;
  const ve = VALENCE_E[a.symbol];
  if (ve === undefined) return 0;
  let bo = 0;
  for (const [k, v] of g.bonds) {
    const [x, y] = k.split('-').map(Number);
    if (x === map || y === map) bo += v;
  }
  return Math.max(0, Math.floor((ve - bo - a.charge - a.implicitH) / 2));
}
