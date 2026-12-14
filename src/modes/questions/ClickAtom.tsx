import { useState } from 'react';
import { useDraft } from './useDraft';
import { hitTest } from '../../render/molsvg';
import SmilesView, { btn } from './SmilesView';

const W = 360, H = 260;

export default function ClickAtom({
  smiles, mode, onSubmit, onDraft, locked, correct,
}: { smiles: string; mode: 'any' | 'all'; onSubmit: (maps: number[]) => void; onDraft?: (maps: number[]) => void; locked: boolean; correct?: number[] }) {
  const [sel, setSel] = useState<number[]>([]);
  useDraft(sel.length > 0, () => onDraft?.(sel), [sel]);
  const toggle = (m: number) => setSel((s) => (s.includes(m) ? s.filter((x) => x !== m) : mode === 'any' ? [m] : [...s, m]));
  return (
    <div>
      <p style={{ color: '#555', margin: '4px 0' }}>{mode === 'any' ? 'Tap one atom.' : 'Tap every correct atom; tap again to deselect.'}</p>
      <SmilesView
        smiles={smiles} width={W} height={H}
        overlay={(mol) => (
          <svg
            viewBox={`0 0 ${mol.width} ${mol.height}`}
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', touchAction: 'manipulation', cursor: 'pointer' }}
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
                fill={sel.includes(a.map) ? 'rgba(37,99,235,0.35)' : correct?.includes(a.map) ? 'rgba(22,163,74,0.3)' : 'transparent'}
                stroke={sel.includes(a.map) ? '#2563eb' : 'none'} strokeWidth={2}
              />
            ))}
          </svg>
        )}
      />
      <p><button style={btn} disabled={locked || sel.length === 0} onClick={() => onSubmit(sel)}>Submit</button></p>
    </div>
  );
}
