import { useState } from 'react';
import { useDraft } from './useDraft';
import type { EquilibriumProblem } from '../../engine/types';
import { ReactionView, btn } from './SmilesView';

export default function Equilibrium({
  problem, onSubmit, onDraft, locked,
}: { problem: EquilibriumProblem; onSubmit: (side: 'left' | 'right', logK: number) => void; onDraft?: (side: 'left' | 'right', logK: number) => void; locked: boolean }) {
  const [side, setSide] = useState<'left' | 'right' | null>(null);
  const [text, setText] = useState('');
  const logK = Number(text);
  const valid = text.trim() !== '' && Number.isFinite(logK);
  // A side with no (or an unparseable) log K is drafted with NaN: side credit only.
  useDraft(side !== null, () => onDraft?.(side!, valid ? logK : NaN), [side, text]);
  return (
    <div>
      <ReactionView reaction={problem.reaction} />
      <p>pKa of left-side acid: <strong>{problem.pKaLeft}</strong>; right-side acid: <strong>{problem.pKaRight}</strong>.</p>
      <div role="radiogroup" style={{ display: 'flex', gap: 8 }}>
        {(['left', 'right'] as const).map((s) => (
          <button key={s} role="radio" aria-checked={side === s} disabled={locked} onClick={() => setSide(s)}
            style={{ ...btn, flex: 1, background: side === s ? '#dbeafe' : '#fff', borderColor: side === s ? '#2563eb' : '#888' }}>
            Favors {s}
          </button>
        ))}
      </div>
      <label style={{ display: 'block', margin: '10px 0' }}>
        log<sub>10</sub> K (signed, + right / − left):{' '}
        <input
          type="text" inputMode="decimal" value={text} disabled={locked} onChange={(e) => setText(e.target.value)}
          aria-label="log K" style={{ minHeight: 44, fontSize: 16, width: 100 }}
        />
      </label>
      <button style={btn} disabled={locked || side === null || !valid} onClick={() => side && onSubmit(side, logK)}>Submit</button>
    </div>
  );
}
