import { useState } from 'react';
import { useDraft } from './useDraft';
import type { ClassifyProblem } from '../../engine/types';
import SmilesView, { btn } from './SmilesView';

export default function Classify({
  problem, onSubmit, onDraft, locked,
}: { problem: ClassifyProblem; onSubmit: (choices: Record<string, string>) => void; onDraft?: (choices: Record<string, string>) => void; locked: boolean }) {
  const [choices, setChoices] = useState<Record<string, string>>({});
  useDraft(Object.keys(choices).length > 0, () => onDraft?.(choices), [choices]);
  const complete = problem.items.every((it) => choices[it.id]);
  return (
    <div>
      {problem.smiles && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
          {problem.smiles.map((s, i) => <div key={i} style={{ flex: '1 1 200px' }}><SmilesView smiles={s} width={300} height={200} /></div>)}
        </div>
      )}
      {problem.items.map((it) => (
        <label key={it.id} style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '8px 0', flexWrap: 'wrap' }}>
          <span style={{ flex: '1 1 140px' }}>{it.label}</span>
          <select
            data-item={it.id} disabled={locked} value={choices[it.id] ?? ''}
            onChange={(e) => setChoices({ ...choices, [it.id]: e.target.value })}
            style={{ minHeight: 44, fontSize: 16, flex: '1 1 160px' }}
          >
            <option value="" disabled>Choose…</option>
            {it.choices.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
      ))}
      <p><button style={btn} disabled={locked || !complete} onClick={() => onSubmit(choices)}>Submit</button></p>
    </div>
  );
}
