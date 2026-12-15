import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { getRDKit, type RDKitModule } from '../../engine/rdkit';
import { renderMol, type RenderedMol } from '../../render/molsvg';
import MoleculeView from '../../render/MoleculeView';
import { useFitRowMax } from '../../render/useFitRowMax';

/** Loads RDKit once per component; returns null until ready. */
export function useRDKit(): { rd: RDKitModule | null; error: string | null } {
  const [rd, setRd] = useState<RDKitModule | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { getRDKit().then(setRd, (e) => setError(String(e))); }, []);
  return { rd, error };
}

/**
 * renderMol requires atom maps. Option/reaction SMILES in content are usually unmapped, so give every
 * unmapped atom a fresh map number (via the molblock map column) and re-emit SMILES. Already-mapped
 * input is returned unchanged.
 */
export function ensureMapped(rd: RDKitModule, smiles: string): string {
  const mol = rd.get_mol(smiles, JSON.stringify({ removeHs: false }));
  if (!mol || !mol.is_valid()) { mol?.delete(); return smiles; }
  try {
    const lines = mol.get_molblock().split('\n');
    const n = parseInt(lines[3].slice(0, 3), 10);
    const maps: number[] = [];
    for (let i = 0; i < n; i++) maps.push(parseInt(lines[4 + i].slice(60, 63), 10) || 0);
    if (!maps.includes(0)) return smiles;
    let next = Math.max(0, ...maps.filter((m) => m < 900)) + 1;
    for (let i = 0; i < n; i++) {
      if (maps[i] !== 0) continue;
      const l = lines[4 + i].padEnd(63, ' ');
      lines[4 + i] = l.slice(0, 60) + String(next++).padStart(3, ' ') + l.slice(63);
    }
    const m2 = rd.get_mol(lines.join('\n'), JSON.stringify({ removeHs: false }));
    if (!m2 || !m2.is_valid()) { m2?.delete(); return smiles; }
    // Non-canonical: keep the content's atom (and so fragment) order; renderMol draws fragments in it.
    try { return m2.get_smiles(JSON.stringify({ canonical: false })); } finally { m2.delete(); }
  } finally {
    mol.delete();
  }
}

/**
 * Fragment-row limit for an option card: with 3+ options a card is ~165–215 px wide (laptop) or ~170 px
 * (phone, 2 columns), so a racemic pair (two ~4.5-bond-wide molecules) is stacked rather than drawn at
 * ~19 px bonds; two options get ~420 px cards on a laptop.
 */
export const optionRowMax = (nOptions: number) => (nOptions <= 2 ? 16 : 7);

/** Rough heavy-atom count of a SMILES (bracket atoms, two-letter halogens, organic-subset letters). */
const heavyAtoms = (smi: string) => (smi.replace(/\[[^\]]*\]/g, 'X').match(/Cl|Br|[BCNOSPFIX]|[cnops]/g) ?? []).length;

/** Option grid class: options with a large molecule (>= 20 heavy atoms, e.g. THC) get two cards per row. */
export const optionGridClass = (options: { smiles?: string }[]) =>
  options.some((o) => o.smiles && heavyAtoms(o.smiles) >= 20) ? 'opt-grid opt-grid-wide' : 'opt-grid';

/**
 * '+' between the species of an option that lists reactants/products: its text says "A + B", or it is one
 * side of an equilibrium side pick (options exactly 'left' and 'right'; see displayOrder). Not for a racemate.
 */
export const optionPlus = (o: { id: string; text?: string }, all: { id: string }[]) =>
  / \+ /.test(o.text ?? '') || (all.length === 2 && all.every((x) => x.id === 'left' || x.id === 'right'));

/** Static (non-interactive) structure for a SMILES; `children(mol)` renders an overlay in the same viewBox. */
export default function SmilesView({
  smiles, width = 260, height = 170, lonePairs = false, overlay, maxScale, plus = false, rowMax, fit = false,
}: {
  smiles: string; width?: number; height?: number; lonePairs?: boolean;
  /** Draw '+' between the fragments (reactants of one side of a reaction). */
  plus?: boolean;
  /** Widest fragment row in bond lengths before wrapping (renderMol's maxRowWidth); see optionRowMax. */
  rowMax?: number;
  /** Fit the row width to this view's CSS width (useFitRowMax): for tappable structures (ClickAtom). Overrides rowMax. */
  fit?: boolean;
  /** Cap on enlargement beyond the drawing size (MoleculeView default 1.25). */
  maxScale?: number;
  overlay?: (mol: RenderedMol) => ReactNode;
}) {
  const { rd, error } = useRDKit();
  const [fitRef, fitRowMax] = useFitRowMax<HTMLDivElement>();
  const rowLimit = fit ? fitRowMax : rowMax;
  const mol = useMemo<RenderedMol | string | null>(() => {
    if (!rd) return null;
    // autoSize: a row of fragments or a large/tall molecule (amoxicillin) gets a bigger canvas instead of
    // being shrunk below ~34 px bonds; width/height are minimums.
    try { return renderMol(rd, ensureMapped(rd, smiles), { width, height, lonePairs, plus, maxRowWidth: rowLimit, autoSize: true }); }
    catch (e) { return `Could not render ${smiles}: ${(e as Error).message}`; }
  }, [rd, smiles, width, height, lonePairs, plus, rowLimit]);
  if (error) return <p role="alert">RDKit failed to load: {error}</p>;
  if (!mol) return <p className="caption mol-loading">Loading structure…</p>;
  if (typeof mol === 'string') return <p role="alert">{mol}</p>;
  const view = <MoleculeView mol={mol} maxScale={maxScale}>{overlay?.(mol)}</MoleculeView>;
  return fit ? <div ref={fitRef} className="mol-fit">{view}</div> : view;
}

/** Reaction SMILES "A.B>>C.D" drawn as left side, arrow glyph, right side. */
export function ReactionView({ reaction, arrow = '⇌' }: { reaction: string; arrow?: string }) {
  const [left, right] = reaction.split('>>');
  return (
    <div className="rxn">
      <div className="rxn-mol"><SmilesView smiles={left} width={300} height={170} plus /></div>
      <div className="rxn-arrow" aria-label="equilibrium">{arrow}</div>
      <div className="rxn-mol"><SmilesView smiles={right} width={300} height={170} plus /></div>
    </div>
  );
}
