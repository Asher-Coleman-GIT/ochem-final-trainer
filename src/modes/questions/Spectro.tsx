import { useMemo, useState } from 'react';
import { useDraft } from './useDraft';
import type { SpectroProblem } from '../../engine/types';
import { seededShuffle } from '../../engine/shuffle';
import SmilesView, { btn } from './SmilesView';

const cell = { border: '1px solid #ccc', padding: '4px 8px', textAlign: 'left' } as const;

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
      <div style={{ margin: '6px 0' }}>
        <div><strong>Formula:</strong> {problem.formula}</div>
        {problem.ms && <div><strong>MS:</strong> {problem.ms}</div>}
        {problem.c13 && <div><strong>¹³C NMR (ppm):</strong> {problem.c13.join(', ')}</div>}
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ borderCollapse: 'collapse', fontSize: 15, margin: '6px 0' }} aria-label="1H NMR data">
          <thead><tr><th style={cell}>¹H δ (ppm)</th><th style={cell}>Mult.</th><th style={cell}>Integ.</th>{sel && <th style={cell}>Assign</th>}</tr></thead>
          <tbody>
            {problem.h1.map((s, i) => (
              <tr key={i}>
                <td style={cell}>{s.shift}</td><td style={cell}>{s.mult}</td><td style={cell}>{s.integ}</td>
                {sel && (
                  <td style={cell}>
                    <select data-signal={i} disabled={locked} value={map[i]} aria-label={`assign signal at ${s.shift} ppm`}
                      onChange={(e) => setMap(map.map((m, j) => (j === i ? e.target.value : m)))} style={{ minHeight: 40, fontSize: 16 }}>
                      <option value="" disabled>…</option>
                      {problem.hLabels.map((l) => <option key={l} value={l}>{l}</option>)}
                    </select>
                    {reveal && map[i] !== problem.signalToLabel[i] && <span style={{ color: '#dc2626', marginLeft: 6 }}>key: {problem.signalToLabel[i]}</span>}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p style={{ margin: '6px 0' }}>Pick the structure{sel ? ', then assign each ¹H signal to a labeled H.' : '.'}</p>
      <div role="radiogroup" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
        {shown.map((o, i) => (
          <button key={o.id} role="radio" aria-checked={sel === o.id} disabled={locked} onClick={() => setSel(o.id)} data-option={o.id}
            style={{ ...btn, minHeight: 80, background: sel === o.id ? '#dbeafe' : '#fff', borderWidth: sel === o.id ? 2 : 1, borderColor: sel === o.id ? '#2563eb' : '#888' }}>
            <div style={{ fontWeight: 600 }}>{String.fromCharCode(65 + i)}{reveal && problem.correct === o.id ? ' (correct answer)' : ''}</div>
            {o.smiles && <SmilesView smiles={o.smiles} width={220} height={150} />}
            {o.text && <div style={{ whiteSpace: 'pre-wrap', fontSize: 14 }}>{o.text}</div>}
          </button>
        ))}
      </div>
      <p><button style={btn} disabled={locked || !complete} onClick={() => sel && onSubmit(sel, map)}>Submit</button></p>
    </div>
  );
}
