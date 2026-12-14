import { useMemo, useState } from 'react';
import { useDraft } from './useDraft';
import type { NewmanProblem } from '../../engine/types';
import { seededShuffle } from '../../engine/shuffle';
import NewmanSvg from '../../render/NewmanSvg';
import { btn } from './SmilesView';

/** Pick the requested Newman projection from rendered options (seeded shuffle; letters are display positions). */
export default function Newman({
  problem, onSubmit, onDraft, locked, correctId,
}: { problem: NewmanProblem; onSubmit: (optionId: string) => void; onDraft?: (optionId: string) => void; locked: boolean; correctId?: string }) {
  const [sel, setSel] = useState<string | null>(null);
  useDraft(sel !== null, () => onDraft?.(sel!), [sel]);
  const shown = useMemo(() => seededShuffle(problem.options, problem.id), [problem.options, problem.id]);
  return (
    <div>
      <div role="radiogroup" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
        {shown.map((o, i) => (
          <button key={o.id} role="radio" aria-checked={sel === o.id} disabled={locked} onClick={() => setSel(o.id)} data-option={o.id}
            style={{ ...btn, padding: 6, background: sel === o.id ? '#dbeafe' : '#fff', borderWidth: sel === o.id ? 2 : 1, borderColor: sel === o.id ? '#2563eb' : '#888' }}>
            <div style={{ fontWeight: 600 }}>{String.fromCharCode(65 + i)}{correctId === o.id ? ' (correct answer)' : ''}</div>
            <NewmanSvg option={o} size={190} />
          </button>
        ))}
      </div>
      <p><button style={btn} disabled={locked || sel === null} onClick={() => sel && onSubmit(sel)}>Submit</button></p>
    </div>
  );
}
