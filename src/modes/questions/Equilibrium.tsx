import { useId, useState } from 'react';
import { useDraft } from './useDraft';
import type { EquilibriumProblem } from '../../engine/types';
import { ReactionView } from './SmilesView';
import { parseLogK, toggleSign } from './logk';

export default function Equilibrium({
  problem, onSubmit, onDraft, locked,
}: { problem: EquilibriumProblem; onSubmit: (side: 'left' | 'right', logK: number) => void; onDraft?: (side: 'left' | 'right', logK: number) => void; locked: boolean }) {
  const [side, setSide] = useState<'left' | 'right' | null>(null);
  const [text, setText] = useState('');
  const labelId = useId();
  const logK = parseLogK(text);
  const valid = Number.isFinite(logK);
  // A side with no (or an unparseable) log K is drafted with NaN: side credit only.
  useDraft(side !== null, () => onDraft?.(side!, valid ? logK : NaN), [side, text]);
  return (
    <div>
      <ReactionView reaction={problem.reaction} />
      <p className="pka-line">pKa of left-side acid <strong className="num">{problem.pKaLeft}</strong> · right-side acid <strong className="num">{problem.pKaRight}</strong></p>
      <div role="radiogroup" aria-label="Equilibrium side" className="choice-row choice-row-fill">
        {(['left', 'right'] as const).map((s) => (
          <button key={s} type="button" role="radio" aria-checked={side === s} disabled={locked} onClick={() => setSide(s)} className="btn choice">
            {s === 'left' ? '← ' : ''}Favors {s}{s === 'right' ? ' →' : ''}
          </button>
        ))}
      </div>
      {/* Not a <label>: it would wrap the ± button, so clicking the caption would flip the sign. */}
      <div className="logk-row">
        <span id={labelId}>log<sub>10</sub> K <span className="caption">(signed: + right / − left)</span></span>
        <span className="logk-input">
        {/* iOS decimal keypads have no minus key: the ± button flips the sign; U+2212 / dashes are accepted too. */}
        <button type="button" aria-label="Toggle sign" disabled={locked} onClick={() => setText(toggleSign(text))}
          className="btn btn-icon">±</button>
        <input
          type="text" inputMode="decimal" value={text} disabled={locked} onChange={(e) => setText(e.target.value)}
          aria-labelledby={labelId} className="input num logk-field"
        />
        </span>
      </div>
      {text.trim() !== '' && !valid && <p role="alert" className="field-error">Enter a number, e.g. −3 or 2.5.</p>}
      <p className="submit-row"><button className="btn btn-primary" disabled={locked || side === null || !valid} onClick={() => side && onSubmit(side, logK)}>Submit</button></p>
    </div>
  );
}
