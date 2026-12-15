import type { Arrow, Step } from './types';
import { lonePairCount, type MolGraph } from './molgraph';
import type { RDKitModule } from './rdkit';
import { equivalentOutcome } from './equivalence';

const pair = (p: [number, number]) => (p[0] < p[1] ? `${p[0]},${p[1]}` : `${p[1]},${p[0]}`);

/** Canonical string for an arrow: bond atom order is ignored, source/sink direction is kept. */
export function arrowKey(a: Arrow): string {
  const f = a.from.kind === 'lone_pair' ? `lp:${a.from.atom}` : `bond:${pair(a.from.atoms)}`;
  const t = a.to.kind === 'atom' ? `atom:${a.to.atom}` : `${a.to.kind}:${pair(a.to.atoms)}`;
  return `${f}>${t}`;
}

const MSG_NO_ELECTRONS = 'Arrows start at electrons — a lone pair or a bond — not at an atom.';
const MSG_BACKWARDS = 'This arrow points backwards: electrons flow from the nucleophile (electron-rich) to the electrophile.';
const MSG_PROTON = 'Missing the proton-transfer arrow: show the bond to H breaking / forming.';
const MSG_HYDRIDE = 'Missing the hydride-transfer arrow: show the C–H (or B–H/Al–H) bond moving to the electrophile.';

function counts(arrows: Arrow[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const a of arrows) m.set(arrowKey(a), (m.get(arrowKey(a)) ?? 0) + 1);
  return m;
}

function diff(user: Map<string, number>, key: Map<string, number>): { missing: number; extra: number } {
  let missing = 0;
  let extra = 0;
  for (const k of new Set([...user.keys(), ...key.keys()])) {
    const u = user.get(k) ?? 0;
    const w = key.get(k) ?? 0;
    if (w > u) missing += w - u;
    else extra += u - w;
  }
  return { missing, extra };
}

/** Swap nucleophile/electrophile for lone_pair -> new_bond arrows; null if not that shape. */
function reversedKey(a: Arrow): string | null {
  if (a.from.kind !== 'lone_pair' || a.to.kind !== 'new_bond') return null;
  const [x, y] = a.to.atoms;
  if (a.from.atom !== x && a.from.atom !== y) return null;
  const other = a.from.atom === x ? y : x;
  return arrowKey({ from: { kind: 'lone_pair', atom: other }, to: { kind: 'new_bond', atoms: [other, a.from.atom] } });
}

function involvesH(a: Arrow, g: MolGraph): boolean {
  const atoms: number[] = [];
  if (a.from.kind === 'bond') atoms.push(...a.from.atoms);
  if (a.to.kind !== 'atom') atoms.push(...a.to.atoms);
  return atoms.some((m) => g.atoms.get(m)?.symbol === 'H');
}

/**
 * Grade one step. Arrows are compared as an order-insensitive set against the key and its alternates.
 * When `ctx` (RDKit + the next step's SMILES) is given and the literal comparison fails, an answer that
 * uses symmetry-equivalent atoms or a mirror-image depiction is still accepted if it replays to the next
 * step's species (see equivalentOutcome). A step's `branches` are accepted the same way (literal match, or
 * an equivalent outcome against the branch's first step); `branch` then names the branch that matched.
 * Feedback for wrong answers is always computed against the main key.
 */
/** Hydride arrow: H moves WITH the bonding pair, i.e. a bond X–H pivots on H into a bond H–Y. */
function isHydride(a: Arrow, g: MolGraph): boolean {
  if (a.from.kind !== 'bond' || a.to.kind === 'atom') return false;
  const to = a.to.atoms;
  return a.from.atoms.some((m) => g.atoms.get(m)?.symbol === 'H' && to.includes(m));
}

export function gradeStep(
  user: Arrow[],
  step: Step,
  g: MolGraph,
  ctx?: { rd: RDKitModule; next: string },
): { correct: boolean; feedback: string[]; missing: number; extra: number; branch?: number } {
  const uc = counts(user);
  const candidates = [step.arrows, ...(step.alternates ?? [])];
  let best = candidates[0];
  let bd = diff(uc, counts(best));
  for (const c of candidates.slice(1)) {
    const d = diff(uc, counts(c));
    if (d.missing + d.extra < bd.missing + bd.extra) { best = c; bd = d; }
  }
  if (bd.missing === 0 && bd.extra === 0) return { correct: true, feedback: [], ...bd };
  // A branch (different, non-isomorphic intermediate) is tried only after the main key and alternates.
  const branches = step.branches ?? [];
  const lit = branches.findIndex((b) => { const d = diff(uc, counts(b.arrows)); return d.missing === 0 && d.extra === 0; });
  if (lit >= 0) return { correct: true, feedback: [], missing: 0, extra: 0, branch: lit };
  if (ctx && equivalentOutcome(ctx.rd, step.smiles, g, user, candidates, ctx.next)) {
    return { correct: true, feedback: [], missing: 0, extra: 0 };
  }
  if (ctx) {
    const eq = branches.findIndex((b) => b.steps.length > 0 && equivalentOutcome(ctx.rd, step.smiles, g, user, [b.arrows], b.steps[0].smiles));
    if (eq >= 0) return { correct: true, feedback: [], missing: 0, extra: 0, branch: eq };
  }

  const feedback: string[] = [];
  const keyKeys = new Set(best.map(arrowKey));
  const userKeys = new Set(uc.keys());

  if (user.some((a) => a.from.kind === 'lone_pair' && lonePairCount(g, a.from.atom) === 0)) feedback.push(MSG_NO_ELECTRONS);
  if (user.some((a) => { const r = reversedKey(a); return r !== null && keyKeys.has(r) && !keyKeys.has(arrowKey(a)); })) {
    feedback.push(MSG_BACKWARDS);
  }
  const missingH = best.filter((a) => involvesH(a, g) && !userKeys.has(arrowKey(a)));
  if (missingH.some((a) => isHydride(a, g))) feedback.push(MSG_HYDRIDE);
  if (missingH.some((a) => !isHydride(a, g))) feedback.push(MSG_PROTON);
  if (feedback.length === 0) feedback.push(`Not quite — ${bd.missing} arrow(s) missing, ${bd.extra} extra.`);
  return { correct: false, feedback, ...bd };
}

export function scoreMechanism(stepResults: { correct: boolean; hintsUsed: number; revealed: boolean }[]): number {
  if (stepResults.length === 0) return 0;
  const total = stepResults.reduce((s, r) => {
    if (r.revealed || !r.correct) return s;
    return s + Math.max(0.25, 1 - 0.25 * r.hintsUsed);
  }, 0);
  return total / stepResults.length;
}

/** First key arrow the user has not drawn (null when all are drawn). */
export function nextHint(user: Arrow[], step: Step): Arrow | null {
  const drawn = new Set(user.map(arrowKey));
  return step.arrows.find((a) => !drawn.has(arrowKey(a))) ?? null;
}
