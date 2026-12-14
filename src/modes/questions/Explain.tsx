import { useState } from 'react';
import { useDraft } from './useDraft';
import type { ExplainProblem } from '../../engine/types';
import { btn } from './SmilesView';

/** Free-text answer, then reveal key + rubric checklist; the self-graded checklist is submitted. */
export default function Explain({ problem, onSubmit, onDraft, locked }: { problem: ExplainProblem; onSubmit: (checked: boolean[]) => void; onDraft?: (checked: boolean[]) => void; locked: boolean }) {
  const [text, setText] = useState('');
  const [revealed, setRevealed] = useState(false);
  const [checked, setChecked] = useState<boolean[]>(() => problem.rubric.map(() => false));
  useDraft(revealed, () => onDraft?.(checked), [checked]);
  return (
    <div>
      <textarea
        value={text} onChange={(e) => setText(e.target.value)} disabled={revealed} rows={5} aria-label="Your explanation"
        style={{ width: '100%', fontSize: 16, boxSizing: 'border-box' }}
      />
      {!revealed ? (
        <p><button style={btn} onClick={() => setRevealed(true)}>Reveal key</button></p>
      ) : (
        <div>
          <h4>Key</h4>
          <p data-testid="key-answer">{problem.keyAnswer}</p>
          <h4>Rubric: check what your answer covered</h4>
          {problem.rubric.map((r, i) => (
            <label key={i} style={{ display: 'flex', gap: 8, alignItems: 'center', minHeight: 44 }}>
              <input type="checkbox" disabled={locked} checked={checked[i]} style={{ width: 24, height: 24 }}
                onChange={() => setChecked(checked.map((c, j) => (j === i ? !c : c)))} />
              <span>{r}</span>
            </label>
          ))}
          <p><button style={btn} disabled={locked} onClick={() => onSubmit(checked)}>Submit self-grade</button></p>
        </div>
      )}
    </div>
  );
}
