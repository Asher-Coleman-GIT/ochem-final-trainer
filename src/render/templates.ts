/**
 * 2-D depiction templates for ring systems RDKit lays out badly.
 *
 * RDKit (and CoordGen) draw the bridged bicyclic terpenes of the α-pinene → 2,6-dibromobornane problem
 * (Quiz 3 Q5c) with the one-carbon bridge across the middle of the ring, so the gem-dimethyl CH3 labels
 * land on top of each other and on ring bonds. These templates give the usual textbook perspective
 * instead: pinane as a hexagon with the CMe2 bridge folded out above it, bornane as a "house" (front
 * bridge and CMe2 bridge outside, back bridge inside). renderMol aligns a molecule to the first template
 * that is a substructure of it (RDKit generate_aligned_coords) and keeps that layout only if the stereo it
 * implies is unchanged. Only molecules with >= 2 rings and >= 9 heavy atoms are tried (see mayMatchTemplate).
 *
 * Ring bonds are "any" bonds (V2000 type 8), so a template also matches alkenes, bromonium ions, etc.
 * Coordinates are in RDKit's units (bond length ~1.5). Templates are tried in order: most specific first.
 */
type A = [symbol: string, x: number, y: number];
type B = [a: number, b: number, type: number];

const ANY = 8;
const SINGLE = 1;
const S = 1.5;

function molblock(atoms: A[], bonds: B[]): string {
  const lines = ['', '  depiction template', '', `${String(atoms.length).padStart(3)}${String(bonds.length).padStart(3)}  0  0  0  0  0  0  0  0999 V2000`];
  for (const [s, x, y] of atoms) {
    lines.push(`${(x * S).toFixed(4).padStart(10)}${(y * S).toFixed(4).padStart(10)}    0.0000 ${s.padEnd(3)} 0  0  0  0  0  0  0  0  0  0  0  0`);
  }
  for (const [a, b, t] of bonds) lines.push(`${String(a).padStart(3)}${String(b).padStart(3)}${String(t).padStart(3)}  0`);
  lines.push('M  END');
  return lines.join('\n');
}

/** 6,6-dimethylbicyclo[3.1.1]heptane: hexagon C1 C2 C3 C4 C5 C7, CMe2 (C6) bridging C1/C5 from above. */
const PINANE = molblock(
  [['C', -0.866, 0.5], ['C', -0.866, -0.5], ['C', 0, -1], ['C', 0.866, -0.5], ['C', 0.866, 0.5], ['C', 0, 1.0], ['C', 0, 1.9], ['C', -0.8, 2.5], ['C', 0.8, 2.5]],
  [[1, 2, ANY], [2, 3, ANY], [3, 4, ANY], [4, 5, ANY], [5, 6, ANY], [6, 1, ANY], [1, 7, ANY], [5, 7, ANY], [7, 8, SINGLE], [7, 9, SINGLE]],
);

/**
 * 7,7-dimethylbicyclo[2.2.1]heptane as a "house": C1 (left) and C4 (right) bridgeheads, front bridge C2–C3
 * along the bottom, back bridge C6–C5 inside, CMe2 (C7) on top.
 */
const BORNANE_CORE: A[] = [['C', -1.0, 0.15], ['C', -0.6, -1.2], ['C', 0.6, -1.2], ['C', 1.0, 0.15], ['C', 0.55, -0.55], ['C', -0.2, -0.6], ['C', 0, 1.0], ['C', -0.8, 1.6], ['C', 0.8, 1.6]];
const BORNANE_BONDS: B[] = [[1, 2, ANY], [2, 3, ANY], [3, 4, ANY], [4, 5, ANY], [5, 6, ANY], [6, 1, ANY], [1, 7, ANY], [4, 7, ANY], [7, 8, SINGLE], [7, 9, SINGLE]];
/** + C1 methyl (out to the left) and a C2 substituent (down-left, off the front bridge). */
const BORNANE_1ME_2BR: [A[], B[]] = [[...BORNANE_CORE, ['C', -1.95, 0.4], ['Br', -1.45, -1.95]], [...BORNANE_BONDS, [1, 10, SINGLE], [2, 11, SINGLE]]];
/**
 * + a C6 substituent on the back bridge, hanging down (behind the front bridge, as perspective drawings and
 * the Quiz 3 key draw 2,6-dibromobornane: both Br down, away from the CMe2 bridge). Up into the roof would
 * read as syn to the bridge.
 */
const BORNANE_1ME_2BR_6BR: [A[], B[]] = [[...BORNANE_1ME_2BR[0], ['Br', 0.15, -1.8]], [...BORNANE_1ME_2BR[1], [6, 12, SINGLE]]];

export const DEPICTION_TEMPLATES: string[] = [
  molblock(...BORNANE_1ME_2BR_6BR),
  molblock(...BORNANE_1ME_2BR),
  molblock(BORNANE_CORE, BORNANE_BONDS),
  PINANE,
];

/** Smallest molecule a template can match: two rings, nine heavy atoms (pinane / bornane cores). */
export function mayMatchTemplate(heavyAtoms: number, rings: number): boolean {
  return rings >= 2 && heavyAtoms >= 9;
}
