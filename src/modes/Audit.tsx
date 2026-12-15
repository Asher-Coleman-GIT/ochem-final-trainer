import { useMemo, useState } from 'react';
import type { Problem } from '../engine/types';
import type { Store } from '../App';
import ProblemMeta, { TYPE_LABELS } from './ProblemMeta';
import KeyView from './KeyView';
import { topicLabel } from '../ui/topics';

const PAGE = 8;

/** Audit: every generated or needs_review problem with its key revealed; Approve / Flag persist in `flags`. */
export default function Audit({ problems, store }: { problems: Problem[]; store: Store }) {
  const { flags } = store.state;
  const items = useMemo(() => problems.filter((p) => p.source === 'generated' || p.needs_review), [problems]);
  const [status, setStatus] = useState('pending');
  const [kind, setKind] = useState('all');
  const [type, setType] = useState('all');
  const [page, setPage] = useState(0);

  const shown = items.filter((p) =>
    (status === 'all' || (status === 'pending' ? !flags[p.id] : flags[p.id] === status)) &&
    (kind === 'all' || (kind === 'generated' ? p.source === 'generated' : !!p.needs_review)) &&
    (type === 'all' || p.type === type));
  const pages = Math.max(1, Math.ceil(shown.length / PAGE));
  const pg = Math.min(page, pages - 1);
  const slice = shown.slice(pg * PAGE, pg * PAGE + PAGE);
  const count = (f?: string) => items.filter((p) => flags[p.id] === f).length;
  const types = [...new Set(items.map((p) => p.type))].sort();
  const sel = (set: (v: string) => void) => (e: React.ChangeEvent<HTMLSelectElement>) => { set(e.target.value); setPage(0); };

  const pending = items.length - count('approved') - count('flagged');
  const STATUSES = [
    { id: 'pending', label: 'Unreviewed', n: pending },
    { id: 'approved', label: 'Approved', n: count('approved') },
    { id: 'flagged', label: 'Flagged', n: count('flagged') },
    { id: 'all', label: 'All', n: items.length },
  ];

  const pager = (
    <div className="pager">
      <button className="btn" disabled={pg === 0} onClick={() => { setPage(pg - 1); window.scrollTo(0, 0); }}>‹ Prev</button>
      <span className="caption">Page <span className="num">{pg + 1} / {pages}</span> · <span className="num">{shown.length}</span> items</span>
      <button className="btn" disabled={pg >= pages - 1} onClick={() => { setPage(pg + 1); window.scrollTo(0, 0); }}>Next ›</button>
    </div>
  );

  return (
    <div>
      <h1 className="h-mode">Audit</h1>
      <p className="lede measure" data-testid="audit-summary">
        <span className="num">{items.length}</span> items to check (<span className="num">{items.filter((p) => p.source === 'generated').length}</span> generated, <span className="num">{items.filter((p) => p.needs_review).length}</span> unverified).
        Flagged items are left out of Exam and Review; approving an unverified item makes it eligible.
      </p>
      <div className="audit-filters">
        <div className="chips" role="group" aria-label="Status filter">
          {STATUSES.map((st) => (
            <button key={st.id} type="button" className="chip" aria-pressed={status === st.id} onClick={() => { setStatus(st.id); setPage(0); }}>
              {st.label} <span className="num">{st.n}</span>
            </button>
          ))}
        </div>
        <div className="audit-selects">
          <label className="field">Kind
            <select className="select" value={kind} onChange={sel(setKind)} aria-label="Kind filter">
              <option value="all">All</option><option value="generated">Generated</option><option value="needs_review">Unverified key</option>
            </select>
          </label>
          <label className="field">Type
            <select className="select" value={type} onChange={sel(setType)} aria-label="Type filter">
              <option value="all">All types</option>
              {types.map((t) => <option key={t} value={t}>{TYPE_LABELS[t]}</option>)}
            </select>
          </label>
        </div>
      </div>
      {shown.length > 0 && pager}
      {slice.map((p) => {
        const f = flags[p.id];
        return (
          <article className={`card audit-item audit-${f ?? 'pending'}`} key={p.id} data-audit={p.id}>
            <div className="audit-head">
              <code className="audit-id">{p.id}</code>
              <span className={`badge ${f === 'approved' ? 'badge-ok' : f === 'flagged' ? 'badge-bad' : ''}`}>{f === 'approved' ? '✓ approved' : f === 'flagged' ? '⚑ flagged' : 'unreviewed'}</span>
            </div>
            <ProblemMeta problem={p} flag={f} />
            <div className="caption audit-topics">{p.topic.map(topicLabel).join(' · ')}{p.group ? ` · group ${p.group}` : ''} · difficulty <span className="num">{p.difficulty}</span></div>
            <p className="prompt">{p.prompt}</p>
            <div className="audit-key">
              <span className="eyebrow">Key</span>
              <KeyView problem={p} />
            </div>
            <div className="fb-expl audit-expl"><span className="eyebrow">Explanation</span><p>{p.explanation}</p></div>
            <div className="after-row">
              <button className={`btn ${f === 'approved' ? 'btn-good' : ''}`} aria-pressed={f === 'approved'} onClick={() => store.setFlag(p.id, f === 'approved' ? null : 'approved')}>
                {f === 'approved' ? '✓ Approved' : 'Approve'}</button>
              <button className={`btn ${f === 'flagged' ? 'btn-bad' : ''}`} aria-pressed={f === 'flagged'} onClick={() => store.setFlag(p.id, f === 'flagged' ? null : 'flagged')}>
                {f === 'flagged' ? '⚑ Flagged' : 'Flag'}</button>
              {f && <span className="caption">Click again to undo.</span>}
            </div>
          </article>
        );
      })}
      {shown.length > PAGE && pager}
      {shown.length === 0 && <div className="card"><p className="h-sec">Nothing here.</p><p className="muted">{status === 'pending' ? 'Every item in this view has been reviewed.' : 'No items match these filters.'}</p></div>}
    </div>
  );
}
