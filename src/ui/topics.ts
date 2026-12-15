import type { Problem } from '../engine/types';
import { isEligible, type AppState } from '../modes/store';

/** Raw topic tag → human label, where title-casing the tag would read wrong. */
const LABELS: Record<string, string> = {
  'a-values': 'A-values',
  'acid-base': 'Acid–base',
  'anti-markovnikov': 'Anti-Markovnikov',
  ario: 'ARIO (acidity)',
  cip: 'CIP priorities',
  'cis-trans': 'Cis / trans',
  e1: 'E1',
  e2: 'E2',
  'edg-ewg': 'EDG vs EWG',
  grignard: 'Grignard',
  hbr: 'HBr',
  'hbr-addition': 'HBr addition',
  'hcl-addition': 'HCl addition',
  hofmann: 'Hofmann',
  'homo-lumo': 'HOMO / LUMO',
  huckel: 'Hückel’s rule',
  'hydroboration-oxidation': 'Hydroboration–oxidation',
  'intramolecular-sn2': 'Intramolecular SN2',
  ir: 'IR',
  jones: 'Jones oxidation',
  lialh4: 'LiAlH₄',
  lindlar: 'Lindlar',
  markovnikov: 'Markovnikov',
  'mass-spec': 'Mass spec',
  mcpba: 'mCPBA',
  'mo-theory': 'MO theory',
  'myo-inositol': 'myo-Inositol',
  nabh4: 'NaBH₄',
  nmr: 'NMR',
  oso4: 'OsO₄',
  pbr3: 'PBr₃',
  pka: 'pKa',
  'r-s': 'R / S',
  sn1: 'SN1',
  sn2: 'SN2',
  'sn2-prime': 'SN2′',
  swern: 'Swern oxidation',
  zaitsev: 'Zaitsev',
  'carbocation-rearrangement': 'Carbocation shifts',
  'kinetic-isotope-effect': 'Kinetic isotope effect',
  'dissolving-metal-reduction': 'Na / NH₃ reduction',
  'stereo-relationships': 'Stereo relationships',
  'structure-determination': 'Structure from data',
  'protonation-site': 'Protonation site',
  'acid-catalyzed-hydration': 'Acid-catalyzed hydration',
};

/** Periodic-table-style symbols for the course topics shown as tiles. */
const SYMBOLS: Record<string, string> = {
  // Midterm 1
  resonance: 'Rs', pka: 'pK', acidity: 'Ac', basicity: 'Bs', equilibrium: 'Eq', ario: 'AR', 'protonation-site': 'Pr',
  hybridization: 'Hy', 'mo-theory': 'MO', aromaticity: 'Ar', enamine: 'En', induction: 'In',
  // Midterm 2
  chair: 'Ch', conformation: 'Cf', newman: 'Nw', 'a-values': 'Av', 'anomeric-effect': 'An', 'stereo-relationships': 'St',
  'r-s': 'RS', meso: 'Ms', 'optical-activity': 'Op', nmr: 'Nm', 'mass-spec': 'MS', 'structure-determination': 'Sd',
  // Midterm 3
  sn1: 'S1', sn2: 'S2', e1: 'E1', e2: 'E2', rates: 'Rt', 'carbocation-rearrangement': 'Cr', 'hydride-shift': 'Hs',
  zaitsev: 'Za', hofmann: 'Hf', 'anti-periplanar': 'Ap', halonium: 'Hl', 'kinetic-isotope-effect': 'KI', cannabinoids: 'Cb',
  // Final reactions
  'hydroboration-oxidation': 'Hb', 'hbr-addition': 'HX', 'acid-catalyzed-hydration': 'AH', halohydrin: 'Hh',
  epoxides: 'Ep', mcpba: 'mC', hydrogenation: 'H2', lindlar: 'Li', 'dissolving-metal-reduction': 'Na', ozonolysis: 'O3',
  oso4: 'Os', 'alkyne-hydration': 'Ah', acetylide: 'Ay', tosylate: 'Ts', pbr3: 'PB', dehydration: 'Dh', jones: 'Jo',
  swern: 'Sw', grignard: 'Gr', nabh4: 'NB', lialh4: 'LA', tautomerization: 'Tt',
};

export interface TileBlock { exam: Problem['exam']; title: string; topics: string[] }

/** Tile grid blocks, like the blocks of the periodic table. */
export const TILE_BLOCKS: TileBlock[] = [
  { exam: 1, title: 'Midterm 1', topics: ['resonance', 'pka', 'acidity', 'basicity', 'equilibrium', 'ario', 'protonation-site', 'hybridization', 'mo-theory', 'aromaticity', 'enamine', 'induction'] },
  { exam: 2, title: 'Midterm 2', topics: ['chair', 'conformation', 'newman', 'a-values', 'anomeric-effect', 'stereo-relationships', 'r-s', 'meso', 'optical-activity', 'nmr', 'mass-spec', 'structure-determination'] },
  { exam: 3, title: 'Midterm 3', topics: ['sn1', 'sn2', 'e1', 'e2', 'rates', 'carbocation-rearrangement', 'hydride-shift', 'zaitsev', 'hofmann', 'anti-periplanar', 'halonium', 'kinetic-isotope-effect', 'cannabinoids'] },
  { exam: 'final', title: 'Final reactions', topics: ['hydroboration-oxidation', 'hbr-addition', 'acid-catalyzed-hydration', 'halohydrin', 'epoxides', 'mcpba', 'hydrogenation', 'lindlar', 'dissolving-metal-reduction', 'ozonolysis', 'oso4', 'alkyne-hydration', 'acetylide', 'tosylate', 'pbr3', 'dehydration', 'jones', 'swern', 'grignard', 'nabh4', 'lialh4', 'tautomerization'] },
];

const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

export function topicLabel(tag: string): string {
  return LABELS[tag] ?? cap(tag.replace(/-/g, ' '));
}

export function topicSymbol(tag: string): string {
  if (SYMBOLS[tag]) return SYMBOLS[tag];
  const letters = tag.replace(/[^a-z0-9]/gi, '');
  return cap(letters.slice(0, 2).toLowerCase());
}

export type AccuracyTone = 'none' | 'weak' | 'mid' | 'strong';
/** Tile fill: untouched / < 60 % / < 85 % / ≥ 85 % (same bands as the old accuracy table colours). */
export function accuracyTone(mean: number | undefined): AccuracyTone {
  if (mean === undefined) return 'none';
  return mean < 0.6 ? 'weak' : mean < 0.85 ? 'mid' : 'strong';
}

export interface TopicStat { total: number; attempted: number; mean: number | undefined }

/** Per topic: problems in the bank, distinct problems attempted, mean score over all attempts. */
export function topicStats(s: AppState, problems: Problem[]): Record<string, TopicStat> {
  const byId = new Map(problems.map((p) => [p.id, p]));
  const out: Record<string, TopicStat & { sum: number; n: number; seen: Set<string> }> = {};
  const get = (t: string) => (out[t] ??= { total: 0, attempted: 0, mean: undefined, sum: 0, n: 0, seen: new Set() });
  for (const p of problems) for (const t of p.topic) get(t).total++;
  for (const a of s.attempts) {
    const p = byId.get(a.id);
    if (!p) continue;
    for (const t of p.topic) {
      const e = get(t);
      e.sum += a.score;
      e.n++;
      e.seen.add(a.id);
    }
  }
  return Object.fromEntries(Object.entries(out).map(([t, e]) => [t, { total: e.total, attempted: e.seen.size, mean: e.n ? e.sum / e.n : undefined }]));
}

/** Distinct problems attempted, bank size, and the share of attempted problems whose first attempt was fully correct. */
export function coverage(s: AppState, problems: Problem[]): { covered: number; total: number; firstTry: number } {
  const ids = new Set(problems.map((p) => p.id));
  const first = new Map<string, number>();
  for (const a of [...s.attempts].sort((x, y) => x.at - y.at)) if (ids.has(a.id) && !first.has(a.id)) first.set(a.id, a.score);
  const covered = first.size;
  const good = [...first.values()].filter((x) => x >= 1).length;
  return { covered, total: ids.size, firstTry: covered ? good / covered : 0 };
}

export function tileAriaLabel(tag: string, st: TopicStat): string {
  const base = `${topicLabel(tag)}: ${st.attempted} of ${st.total} attempted`;
  return st.mean === undefined ? base : `${base}, ${Math.round(st.mean * 100)}% correct`;
}

/** Eligible problems in `topic` whose latest attempt scored below full credit, most recent miss first. */
export function missedInTopic(s: AppState, problems: Problem[], topic: string): string[] {
  const inTopic = new Map(problems.filter((p) => p.topic.includes(topic) && isEligible(p, s.flags)).map((p) => [p.id, p]));
  const latest = new Map<string, { score: number; at: number }>();
  for (const a of s.attempts) {
    if (!inTopic.has(a.id)) continue;
    const prev = latest.get(a.id);
    if (!prev || a.at >= prev.at) latest.set(a.id, { score: a.score, at: a.at });
  }
  return [...latest.entries()].filter(([, l]) => l.score < 1).sort((x, y) => y[1].at - x[1].at).map(([id]) => id);
}
