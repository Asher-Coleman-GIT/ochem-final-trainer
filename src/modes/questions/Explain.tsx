import { useState } from 'react';
import { useDraft } from './useDraft';
import type { ExplainProblem } from '../../engine/types';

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
        className="textarea" placeholder="Write your explanation, then reveal the key to self-grade."
      />
      {!revealed ? (
        <p className="submit-row"><button className="btn btn-primary" onClick={() => setRevealed(true)}>Reveal key</button></p>
      ) : (
        <div className="explain-key">
          <h4 className="eyebrow">Key</h4>
          <p data-testid="key-answer" className="measure">{problem.keyAnswer}</p>
          <h4 className="eyebrow">Rubric — check what your answer covered</h4>
          {problem.rubric.map((r, i) => (
            <label key={i} className="check">
              <input type="checkbox" disabled={locked} checked={checked[i]}
                onChange={() => setChecked(checked.map((c, j) => (j === i ? !c : c)))} />
              <span>{r}</span>
            </label>
          ))}
          <p className="submit-row"><button className="btn btn-primary" disabled={locked} onClick={() => onSubmit(checked)}>Submit self-grade</button></p>
        </div>
      )}
    </div>
  );
}
