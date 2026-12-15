import { useState } from 'react';
import { useDraft } from './useDraft';
import type { ClassifyProblem } from '../../engine/types';
import SmilesView from './SmilesView';

export default function Classify({
  problem, onSubmit, onDraft, locked,
}: { problem: ClassifyProblem; onSubmit: (choices: Record<string, string>) => void; onDraft?: (choices: Record<string, string>) => void; locked: boolean }) {
  const [choices, setChoices] = useState<Record<string, string>>({});
  useDraft(Object.keys(choices).length > 0, () => onDraft?.(choices), [choices]);
  const complete = problem.items.every((it) => choices[it.id]);
  return (
    <div>
      {problem.smiles && (
        <div className="mol-row">
          {problem.smiles.map((s, i) => <div key={i} className="mol-cell"><SmilesView smiles={s} width={300} height={200} /></div>)}
        </div>
      )}
      {problem.items.map((it) => (
        <label key={it.id} className="classify-row">
          <span className="classify-label">{it.label}</span>
          <select
            data-item={it.id} disabled={locked} value={choices[it.id] ?? ''}
            onChange={(e) => setChoices({ ...choices, [it.id]: e.target.value })}
            className="select classify-select"
          >
            <option value="" disabled>Choose…</option>
            {it.choices.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
      ))}
      <p className="submit-row"><button className="btn btn-primary" disabled={locked || !complete} onClick={() => onSubmit(choices)}>Submit</button></p>
    </div>
  );
}
