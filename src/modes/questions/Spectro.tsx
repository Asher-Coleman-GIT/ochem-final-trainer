import { useMemo, useState } from 'react';
import { useDraft } from './useDraft';
import type { SpectroProblem } from '../../engine/types';
import { seededShuffle } from '../../engine/shuffle';
import SmilesView, { optionRowMax } from './SmilesView';
import { OptionGrid } from './PickOptions';

/**
 * Spectroscopy: show formula / MS / 13C / 1H data, pick the structure from shuffled candidates, then
 * assign each 1H signal to an H label (Ha, Hb, ...). The labels are given on the candidates via their
 * `text` (rendered under the structure). Mapping dropdowns appear only after a structure is picked.
 * Content convention (enforced by the validator): EVERY candidate's `text` labels EVERY entry of
 * `hLabels`, so labels on only the correct candidate cannot give the answer away.
 */
export default function Spectro({
  problem, onSubmit, onDraft, locked, reveal,
}: { problem: SpectroProblem; locked: boolean; reveal: boolean; onSubmit: (structureId: string, signalToLabel: string[]) => void; onDraft?: (structureId: string, signalToLabel: string[]) => void }) {
  const [sel, setSel] = useState<string | null>(null);
  const [map, setMap] = useState<string[]>(() => problem.h1.map(() => ''));
  useDraft(sel !== null || map.some(Boolean), () => onDraft?.(sel ?? '', map), [sel, map]);
  const shown = useMemo(() => seededShuffle(problem.candidates, problem.id), [problem.candidates, problem.id]);
  const complete = sel !== null && map.every((m) => m);
  return (
    <div>
      <dl className="data-list">
        <div><dt>Formula</dt><dd className="mono">{problem.formula}</dd></div>
        {problem.ms && <div><dt>MS</dt><dd className="mono">{problem.ms}</dd></div>}
        {problem.c13 && <div><dt>¹³C NMR (ppm)</dt><dd className="mono">{problem.c13.join(', ')}</dd></div>}
      </dl>
      <div className="table-scroll">
        <table className="simple nmr" aria-label="1H NMR data">
          <thead><tr><th className="num">¹H δ (ppm)</th><th>Mult.</th><th className="num">Integ.</th>{sel && <th>Assign</th>}</tr></thead>
          <tbody>
            {problem.h1.map((s, i) => (
              <tr key={i}>
                <td className="num">{s.shift}</td><td>{s.mult}</td><td className="num">{s.integ}</td>
                {sel && (
                  <td>
                    <select data-signal={i} disabled={locked} value={map[i]} aria-label={`assign signal at ${s.shift} ppm`}
                      onChange={(e) => setMap(map.map((m, j) => (j === i ? e.target.value : m)))} className="select nmr-select">
                      <option value="" disabled>…</option>
                      {problem.hLabels.map((l) => <option key={l} value={l}>{l}</option>)}
                    </select>
                    {reveal && map[i] !== problem.signalToLabel[i] && <span className="key-miss">key: {problem.signalToLabel[i]}</span>}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="caption">Pick the structure{sel ? ', then assign each ¹H signal to a labeled H.' : '.'}</p>
      <OptionGrid options={shown} sel={sel} correctId={reveal ? problem.correct : undefined} locked={locked} onPick={setSel}
        render={(o) => {
          const c = shown.find((x) => x.id === o.id)!;
          return (<>
            {c.smiles && <SmilesView smiles={c.smiles} width={220} height={150} rowMax={optionRowMax(problem.candidates.length)} />}
            {c.text && <span className="opt-text opt-pre">{c.text}</span>}
          </>);
        }} />
      <p className="submit-row"><button className="btn btn-primary" disabled={locked || !complete} onClick={() => sel && onSubmit(sel, map)}>Submit</button></p>
    </div>
  );
}
