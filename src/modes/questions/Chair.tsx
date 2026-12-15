import { useState } from 'react';
import { useDraft } from './useDraft';
import type { ChairPos, ChairProblem } from '../../engine/types';
import ChairSvg from '../../render/ChairSvg';
import SmilesView from './SmilesView';

type Placements = Partial<Record<ChairPos, string>>;

/**
 * Chair question: pick a substituent label, tap a position to place it (tap a filled position to clear
 * it). Chair A = as drawn; chair B = the ring-flipped chair, drawn as the mirror-image "other chair" with
 * C1 still at the right-hand tip (now pointing down). A ring flip keeps each group on its carbon and face
 * but swaps ax <-> eq. Then choose the more stable chair.
 */
export default function Chair({
  problem, onSubmit, onDraft, locked, reveal,
}: {
  problem: ChairProblem; locked: boolean; reveal: boolean;
  onSubmit: (a: { chairA: Placements; chairB: Placements; moreStable: 'A' | 'B' | 'equal' }) => void;
  onDraft?: (a: { chairA: Placements; chairB: Placements; moreStable: 'A' | 'B' | 'equal' | null }) => void;
}) {
  const [sel, setSel] = useState<string>(problem.substituents[0] ?? '');
  const [a, setA] = useState<Placements>({});
  const [b, setB] = useState<Placements>({});
  const [stable, setStable] = useState<'A' | 'B' | 'equal' | null>(null);
  useDraft(Object.keys(a).length > 0 || Object.keys(b).length > 0 || stable !== null, () => onDraft?.({ chairA: a, chairB: b, moreStable: stable }), [a, b, stable]);

  const toggle = (cur: Placements, set: (p: Placements) => void) => (pos: ChairPos) => {
    if (locked) return;
    const next = { ...cur };
    if (next[pos]) delete next[pos];
    else if (sel) next[pos] = sel;
    set(next);
  };
  const hl = (key: Placements, ans: Placements) => {
    if (!reveal) return undefined;
    const out: Partial<Record<ChairPos, 'ok' | 'bad'>> = {};
    for (const pos of new Set([...Object.keys(key), ...Object.keys(ans)]) as Set<ChairPos>) out[pos] = key[pos] === ans[pos] ? 'ok' : 'bad';
    return out;
  };
  const keyText = (p: Placements) => Object.entries(p).map(([k, v]) => `${v} ${k}`).join(', ') || '(none)';
  const chairBox = (name: string, sub: string, cur: Placements, set: (p: Placements) => void, key: Placements) => (
    <div className="chair-box" data-chair={name}>
      <div className="chair-title">Chair {name} <span className="muted">({sub})</span></div>
      <ChairSvg flipped={name === 'B'} placements={cur} onPick={locked ? undefined : toggle(cur, set)} highlight={hl(key, cur)} title={`Chair ${name}`} />
      {reveal && <div className="caption center">Key: <span className="mono">{keyText(key)}</span></div>}
    </div>
  );

  return (
    <div>
      <SmilesView smiles={problem.smiles} width={260} height={150} />
      <div role="radiogroup" aria-label="substituent to place" className="choice-row">
        <span className="choice-label">Place</span>
        {problem.substituents.map((s) => (
          <button key={s} type="button" role="radio" aria-checked={sel === s} disabled={locked} onClick={() => setSel(s)} className="btn choice">{s}</button>
        ))}
      </div>
      <p className="caption measure">Tap a position to place the selected group; tap it again to clear. Chair B is the ring-flipped chair: each group stays on the same carbon and the same face (up stays up), but axial and equatorial swap.</p>
      <div className="chair-pair">
        {chairBox('A', 'as drawn', a, setA, problem.chairA)}
        {chairBox('B', 'after ring flip', b, setB, problem.chairB)}
      </div>
      <div role="radiogroup" aria-label="more stable chair" className="choice-row">
        <span className="choice-label">More stable</span>
        {(['A', 'B', 'equal'] as const).map((s) => (
          <button key={s} type="button" role="radio" aria-checked={stable === s} disabled={locked} onClick={() => setStable(s)} data-stable={s}
            className={`btn choice${reveal && problem.moreStable === s ? ' choice-key' : ''}`}>
            {s === 'equal' ? 'Equal' : `Chair ${s}`}{reveal && problem.moreStable === s ? ' ✓ correct answer' : ''}
          </button>
        ))}
      </div>
      <p className="submit-row"><button className="btn btn-primary" disabled={locked || stable === null} onClick={() => stable && onSubmit({ chairA: a, chairB: b, moreStable: stable })}>Submit</button></p>
    </div>
  );
}
