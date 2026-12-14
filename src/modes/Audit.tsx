import { useMemo, useState } from 'react';
import type { Problem } from '../engine/types';
import type { Store } from '../App';
import ProblemMeta, { TYPE_LABELS } from './ProblemMeta';
import KeyView from './KeyView';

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

  const pager = (
    <div className="row" style={{ justifyContent: 'space-between' }}>
      <button className="btn" disabled={pg === 0} onClick={() => { setPage(pg - 1); window.scrollTo(0, 0); }}>‹ Prev</button>
      <span className="muted">Page {pg + 1} / {pages} · {shown.length} items</span>
      <button className="btn" disabled={pg >= pages - 1} onClick={() => { setPage(pg + 1); window.scrollTo(0, 0); }}>Next ›</button>
    </div>
  );

  return (
    <div>
      <p className="muted" style={{ margin: '6px 0' }} data-testid="audit-summary">
        {items.length} items to audit ({items.filter((p) => p.source === 'generated').length} generated, {items.filter((p) => p.needs_review).length} unverified) ·
        {' '}{count('approved')} approved · {count('flagged')} flagged · {items.length - count('approved') - count('flagged')} pending.
        Flagged items are excluded from Exam and Review; approving an unverified item makes it eligible.
      </p>
      <div className="filters">
        <label>Status
          <select value={status} onChange={sel(setStatus)} aria-label="Status filter">
            <option value="pending">Pending</option><option value="approved">Approved</option>
            <option value="flagged">Flagged</option><option value="all">All</option>
          </select>
        </label>
        <label>Kind
          <select value={kind} onChange={sel(setKind)} aria-label="Kind filter">
            <option value="all">All</option><option value="generated">Generated</option><option value="needs_review">Unverified key</option>
          </select>
        </label>
        <label>Type
          <select value={type} onChange={sel(setType)} aria-label="Type filter">
            <option value="all">All types</option>
            {types.map((t) => <option key={t} value={t}>{TYPE_LABELS[t]}</option>)}
          </select>
        </label>
      </div>
      {pager}
      {slice.map((p) => {
        const f = flags[p.id];
        return (
          <div className="card" key={p.id} data-audit={p.id}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <code style={{ fontSize: 13, wordBreak: 'break-all' }}>{p.id}</code>
              {f && <span className={`badge ${f === 'approved' ? 'ok' : 'bad'}`}>{f}</span>}
            </div>
            <ProblemMeta problem={p} flag={f} />
            <div className="meta">topics: {p.topic.join(', ')}{p.group ? ` · group ${p.group}` : ''} · difficulty {p.difficulty}</div>
            <p style={{ whiteSpace: 'pre-wrap' }}>{p.prompt}</p>
            <KeyView problem={p} />
            <p style={{ borderLeft: '4px solid #93c5fd', paddingLeft: 8 }}><strong>Explanation:</strong> {p.explanation}</p>
            <div className="row">
              <button className={`btn ${f === 'approved' ? 'good' : ''}`} aria-pressed={f === 'approved'} onClick={() => store.setFlag(p.id, f === 'approved' ? null : 'approved')}>
                {f === 'approved' ? '✓ Approved' : 'Approve'}</button>
              <button className={`btn ${f === 'flagged' ? 'bad' : ''}`} aria-pressed={f === 'flagged'} onClick={() => store.setFlag(p.id, f === 'flagged' ? null : 'flagged')}>
                {f === 'flagged' ? '⚑ Flagged' : 'Flag'}</button>
            </div>
          </div>
        );
      })}
      {shown.length > PAGE && pager}
      {shown.length === 0 && <p className="muted">Nothing here.</p>}
    </div>
  );
}
