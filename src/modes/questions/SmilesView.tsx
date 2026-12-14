import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { getRDKit, type RDKitModule } from '../../engine/rdkit';
import { renderMol, type RenderedMol } from '../../render/molsvg';
import MoleculeView from '../../render/MoleculeView';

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
    try { return m2.get_smiles(); } finally { m2.delete(); }
  } finally {
    mol.delete();
  }
}

/** Static (non-interactive) structure for a SMILES; `children(mol)` renders an overlay in the same viewBox. */
export default function SmilesView({
  smiles, width = 260, height = 170, lonePairs = false, overlay,
}: {
  smiles: string; width?: number; height?: number; lonePairs?: boolean;
  overlay?: (mol: RenderedMol) => ReactNode;
}) {
  const { rd, error } = useRDKit();
  const mol = useMemo<RenderedMol | string | null>(() => {
    if (!rd) return null;
    try { return renderMol(rd, ensureMapped(rd, smiles), { width, height, lonePairs }); }
    catch (e) { return `Could not render ${smiles}: ${(e as Error).message}`; }
  }, [rd, smiles, width, height, lonePairs]);
  if (error) return <p role="alert">RDKit failed to load: {error}</p>;
  if (!mol) return <p style={{ color: '#666' }}>Loading structure…</p>;
  if (typeof mol === 'string') return <p role="alert">{mol}</p>;
  return <MoleculeView mol={mol}>{overlay?.(mol)}</MoleculeView>;
}

/** Reaction SMILES "A.B>>C.D" drawn as left side, arrow glyph, right side. */
export function ReactionView({ reaction, arrow = '⇌' }: { reaction: string; arrow?: string }) {
  const [left, right] = reaction.split('>>');
  return (
    <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'center', gap: 4 }}>
      <div style={{ flex: '1 1 140px', minWidth: 140 }}><SmilesView smiles={left} width={300} height={170} /></div>
      <div style={{ fontSize: 28 }} aria-label="equilibrium">{arrow}</div>
      <div style={{ flex: '1 1 140px', minWidth: 140 }}><SmilesView smiles={right} width={300} height={170} /></div>
    </div>
  );
}

export const btn = { minHeight: 44, minWidth: 44, padding: '8px 14px', fontSize: 16, borderRadius: 8, border: '1px solid #888', background: '#f4f4f4', cursor: 'pointer' } as const;
