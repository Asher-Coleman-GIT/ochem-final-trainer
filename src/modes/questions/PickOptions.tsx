import { useMemo, useState } from 'react';
import { useDraft } from './useDraft';
import type { Option } from '../../engine/types';
import { seededShuffle } from '../../engine/shuffle';
import SmilesView, { btn } from './SmilesView';

/** Single-choice picker for pick_faster / pick_product / pick_reagents. Options show smiles and/or text. */
export default function PickOptions({
  options, onSubmit, onDraft, locked, header, seed, correctId,
}: { options: Option[]; onSubmit: (optionId: string) => void; onDraft?: (optionId: string) => void; locked: boolean; header?: React.ReactNode; seed: string; correctId?: string }) {
  const [sel, setSel] = useState<string | null>(null);
  useDraft(sel !== null, () => onDraft?.(sel!), [sel]);
  // Deterministic shuffle so the key is not positionally predictable. Letters shown are display positions.
  const shown = useMemo(() => seededShuffle(options, seed), [options, seed]);
  return (
    <div>
      {header}
      <div role="radiogroup" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
        {shown.map((o, i) => (
          <button
            key={o.id} role="radio" aria-checked={sel === o.id} disabled={locked} onClick={() => setSel(o.id)}
            data-option={o.id}
            style={{ ...btn, minHeight: 80, textAlign: 'center', background: sel === o.id ? '#dbeafe' : '#fff', borderWidth: sel === o.id ? 2 : 1, borderColor: sel === o.id ? '#2563eb' : '#888' }}
          >
            <div style={{ fontWeight: 600 }}>{String.fromCharCode(65 + i)}{correctId === o.id ? ' (correct answer)' : ''}</div>
            {o.smiles && <SmilesView smiles={o.smiles} width={220} height={150} />}
            {o.text && <div>{o.text}</div>}
          </button>
        ))}
      </div>
      <p><button style={btn} disabled={locked || sel === null} onClick={() => sel && onSubmit(sel)}>Submit</button></p>
    </div>
  );
}
