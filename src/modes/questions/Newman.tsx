import { useMemo, useState } from 'react';
import { useDraft } from './useDraft';
import type { NewmanProblem } from '../../engine/types';
import { seededShuffle } from '../../engine/shuffle';
import NewmanSvg from '../../render/NewmanSvg';
import { OptionGrid } from './PickOptions';
import { optionIndexFromKey, useShortcuts } from '../../ui/shortcuts';

/** Pick the requested Newman projection from rendered options (seeded shuffle; letters are display positions). */
export default function Newman({
  problem, onSubmit, onDraft, locked, correctId, shortcuts = false,
}: { problem: NewmanProblem; onSubmit: (optionId: string) => void; onDraft?: (optionId: string) => void; locked: boolean; correctId?: string; shortcuts?: boolean }) {
  const [sel, setSel] = useState<string | null>(null);
  useDraft(sel !== null, () => onDraft?.(sel!), [sel]);
  const shown = useMemo(() => seededShuffle(problem.options, problem.id), [problem.options, problem.id]);
  useShortcuts(shortcuts && !locked, (k) => {
    const i = optionIndexFromKey(k, shown.length);
    if (i !== null) { setSel(shown[i].id); return true; }
    if (k === 'enter' && sel) { onSubmit(sel); return true; }
    return false;
  });
  return (
    <div>
      <OptionGrid options={shown} sel={sel} correctId={correctId} locked={locked} onPick={setSel}
        render={(o) => <NewmanSvg option={shown.find((x) => x.id === o.id)!} size={190} />} />
      <div className="submit-row">
        <button className="btn btn-primary" disabled={locked || sel === null} onClick={() => sel && onSubmit(sel)}>Submit {shortcuts && <span className="kbd">⏎</span>}</button>
      </div>
    </div>
  );
}
