import { useRef, useState } from 'react';
import type { AppState } from '../modes/store';
import { exportEnvelope, exportFilename, mergeStates, parseProgressFile, problemCount } from '../modes/progress-io';

type Pending = { state: AppState; fileName: string };

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const describe = (s: AppState) => `${plural(problemCount(s), 'problem')}, ${plural(s.attempts.length, 'attempt')}`;

/** Quiet "Your progress" section: export to a JSON file, import from one (replace or merge, with a confirm step). */
export default function ProgressPanel({ state, onApply }: { state: AppState; onApply: (next: AppState) => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);

  const doExport = () => {
    const blob = new Blob([JSON.stringify(exportEnvelope(state), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = exportFilename();
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    setError(null);
    setNote(`Saved ${a.download}.`);
  };

  const onFile = async (f: File | undefined) => {
    if (fileRef.current) fileRef.current.value = ''; // allow choosing the same file again
    if (!f) return;
    setNote(null);
    let text: string;
    try { text = await f.text(); } catch { setPending(null); setError('Could not read that file. Nothing was changed.'); return; }
    const r = parseProgressFile(text);
    if (!r.ok) { setPending(null); setError(`${r.error} Nothing was changed.`); return; }
    setError(null);
    setPending({ state: r.state, fileName: f.name });
  };

  const apply = (mode: 'replace' | 'merge') => {
    if (!pending) return;
    const next = mode === 'replace' ? pending.state : mergeStates(state, pending.state);
    onApply(next);
    setNote(mode === 'replace' ? `Replaced this browser's progress (now ${describe(next)}).` : `Merged (now ${describe(next)}).`);
    setPending(null);
  };

  return (
    <section className="progress-panel" aria-labelledby="progress-h">
      <h2 id="progress-h" className="eyebrow">Your progress</h2>
      <div className="row">
        <button type="button" className="btn btn-ghost btn-xs" onClick={doExport}>Export progress</button>
        <button type="button" className="btn btn-ghost btn-xs" onClick={() => fileRef.current?.click()}>Import progress</button>
        <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => void onFile(e.target.files?.[0])} aria-label="Progress file to import" />
      </div>
      <p className="caption progress-help">Saved in this browser only. Export to move it to another device.</p>
      {error && <p className="field-error" role="alert">{error}</p>}
      {note && <p className="caption progress-note" role="status">{note}</p>}
      {pending && (
        <div className="progress-confirm" role="group" aria-label="Confirm import">
          <p><strong>{pending.fileName}</strong> has {describe(pending.state)}.<br />This browser has {describe(state)}.</p>
          <p className="caption"><strong>Replace</strong> overwrites this browser's progress. <strong>Merge</strong> keeps both: all attempts, and for each problem the review schedule from whichever side practised it last.</p>
          <div className="row">
            <button type="button" className="btn btn-danger-solid btn-xs" onClick={() => apply('replace')}>Replace</button>
            <button type="button" className="btn btn-primary btn-xs" onClick={() => apply('merge')}>Merge</button>
            <button type="button" className="btn btn-ghost btn-xs" onClick={() => setPending(null)}>Cancel</button>
          </div>
        </div>
      )}
    </section>
  );
}
