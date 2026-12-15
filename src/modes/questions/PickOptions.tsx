import { useMemo, useState } from 'react';
import { useDraft } from './useDraft';
import type { Option } from '../../engine/types';
import { displayOrder } from '../option-order';
import SmilesView, { optionGridClass, optionPlus, optionRowMax } from './SmilesView';
import { optionIndexFromKey, useShortcuts } from '../../ui/shortcuts';

/** Single-choice picker for pick_faster / pick_product / pick_reagents. Options show smiles and/or text. */
export default function PickOptions({
  options, onSubmit, onDraft, locked, header, seed, correctId, shortcuts = false,
}: { options: Option[]; onSubmit: (optionId: string) => void; onDraft?: (optionId: string) => void; locked: boolean; header?: React.ReactNode; seed: string; correctId?: string; shortcuts?: boolean }) {
  const [sel, setSel] = useState<string | null>(null);
  useDraft(sel !== null, () => onDraft?.(sel!), [sel]);
  // Deterministic shuffle so the key is not positionally predictable. Letters shown are display positions.
  const shown = useMemo(() => displayOrder(options, seed), [options, seed]);
  useShortcuts(shortcuts && !locked, (k) => {
    const i = optionIndexFromKey(k, shown.length);
    if (i !== null) { setSel(shown[i].id); return true; }
    if (k === 'enter' && sel) { onSubmit(sel); return true; }
    return false;
  });
  return (
    <div>
      {header}
      <OptionGrid options={shown} sel={sel} correctId={correctId} locked={locked} onPick={setSel} />
      <div className="submit-row">
        <button className="btn btn-primary" disabled={locked || sel === null} onClick={() => sel && onSubmit(sel)}>Submit {shortcuts && <span className="kbd">⏎</span>}</button>
        {shortcuts && !locked && <span className="caption kbd-hint">Press <span className="kbd">1</span>–<span className="kbd">{Math.min(5, shown.length)}</span> to choose</span>}
      </div>
    </div>
  );
}

/** Lettered option cards (radiogroup). `correctId` marks the key after grading; `sel` the student's pick. */
export function OptionGrid({
  options, sel, correctId, locked, onPick, render,
}: {
  options: { id: string; smiles?: string; text?: string }[]; sel: string | null; correctId?: string; locked: boolean;
  onPick: (id: string) => void; render?: (o: { id: string }) => React.ReactNode;
}) {
  return (
    <div role="radiogroup" aria-label="Options" className={optionGridClass(options)}>
      {options.map((o, i) => {
        const key = correctId === o.id;
        const wrong = correctId !== undefined && sel === o.id && !key;
        return (
          <button key={o.id} type="button" role="radio" aria-checked={sel === o.id} disabled={locked} onClick={() => onPick(o.id)}
            data-option={o.id} className={`opt${key ? ' opt-key' : ''}${wrong ? ' opt-wrong' : ''}`}>
            <span className="opt-head">
              <span className="opt-letter">{String.fromCharCode(65 + i)}</span>
              {key && <span className="badge badge-ok">✓ correct answer</span>}
              {wrong && <span className="badge badge-bad">your pick</span>}
            </span>
            {render ? render(o) : (<>
              {o.smiles && <SmilesView smiles={o.smiles} width={220} height={150} rowMax={optionRowMax(options.length)} plus={optionPlus(o, options)} />}
              {o.text && <span className="opt-text">{o.text}</span>}
            </>)}
          </button>
        );
      })}
    </div>
  );
}
