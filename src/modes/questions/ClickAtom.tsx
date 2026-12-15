import { useState } from 'react';
import { useDraft } from './useDraft';
import { hitTest } from '../../render/molsvg';
import SmilesView from './SmilesView';

const W = 360, H = 260;

export default function ClickAtom({
  smiles, mode, onSubmit, onDraft, locked, correct,
}: { smiles: string; mode: 'any' | 'all'; onSubmit: (maps: number[]) => void; onDraft?: (maps: number[]) => void; locked: boolean; correct?: number[] }) {
  const [sel, setSel] = useState<number[]>([]);
  useDraft(sel.length > 0, () => onDraft?.(sel), [sel]);
  const toggle = (m: number) => setSel((s) => (s.includes(m) ? s.filter((x) => x !== m) : mode === 'any' ? [m] : [...s, m]));
  return (
    <div>
      <p className="caption key-hide">{mode === 'any' ? 'Tap one atom.' : 'Tap every correct atom; tap again to deselect.'}</p>
      <SmilesView
        smiles={smiles} width={W} height={H} fit
        overlay={(mol) => (
          <svg
            viewBox={`0 0 ${mol.width} ${mol.height}`}
            className="overlay-svg" style={{ cursor: locked ? 'default' : 'pointer' }}
            onPointerUp={(e) => {
              if (locked) return;
              const r = e.currentTarget.getBoundingClientRect();
              const x = ((e.clientX - r.left) / r.width) * mol.width;
              const y = ((e.clientY - r.top) / r.height) * mol.height;
              // Radius in viewBox px so the on-screen target is >= 36 px even when the svg is scaled down.
              const scale = mol.width / r.width;
              const m = hitTest(mol.atoms.filter((a) => a.map > 0), x, y, 20 * Math.max(1, scale));
              if (m !== null) toggle(m);
            }}
            role="application" aria-label="Tap an atom"
          >
            {mol.atoms.filter((a) => a.map > 0).map((a) => (
              <circle
                key={a.map} data-atom={a.map} cx={a.x} cy={a.y} r={16}
                className={sel.includes(a.map) ? 'atom-sel' : correct?.includes(a.map) ? 'atom-key' : 'atom-none'}
                strokeWidth={2}
              />
            ))}
          </svg>
        )}
      />
      <p className="submit-row"><button className="btn btn-primary" disabled={locked || sel.length === 0} onClick={() => onSubmit(sel)}>Submit</button></p>
    </div>
  );
}
