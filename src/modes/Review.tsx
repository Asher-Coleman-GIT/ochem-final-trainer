import { useMemo, useState } from 'react';
import type { Problem } from '../engine/types';
import type { Store } from '../App';
import QuestionView from './QuestionView';
import ProblemMeta from './ProblemMeta';
import { dueForReview, isEligible, topicAccuracy } from './store';

const when = (ms: number) => {
  const m = Math.round(ms / 60_000);
  if (m < 60) return `${Math.max(1, m)} min`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} h` : `${Math.round(h / 24)} days`;
};

/** Review: Leitner queue of due items (unverified / flagged excluded) plus a per-topic accuracy table. */
export default function Review({ problems, store }: { problems: Problem[]; store: Store }) {
  const { state } = store;
  const byId = useMemo(() => new Map(problems.map((p) => [p.id, p])), [problems]);
  const [now, setNow] = useState(() => Date.now());
  const due = dueForReview(state, now).filter((id) => { const p = byId.get(id); return p && isEligible(p, state.flags); });
  // The problem on screen is pinned, so recording its attempt (which reschedules it) doesn't swap it out mid-feedback.
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [graded, setGraded] = useState(false);
  const current = byId.get(currentId ?? due[0] ?? '');

  const next = () => { setNow(Date.now()); setCurrentId(null); setGraded(false); };

  const upcoming = Object.entries(state.review)
    .filter(([id, r]) => r.due > now && byId.has(id) && isEligible(byId.get(id)!, state.flags))
    .sort((a, b) => a[1].due - b[1].due);

  const acc = Object.entries(topicAccuracy(state, problems)).sort((a, b) => a[1].mean - b[1].mean || b[1].n - a[1].n);
  const total = state.attempts.length;
  const mean = total ? state.attempts.reduce((s, a) => s + a.score, 0) / total : 0;

  return (
    <div>
      <div className="card">
        <h2 style={{ margin: 0, fontSize: 20 }}>Review queue</h2>
        <p className="muted" style={{ margin: '4px 0' }} data-testid="due-count">
          {due.length} due now{upcoming.length ? ` · next of ${upcoming.length} upcoming in ${when(upcoming[0][1].due - now)}` : ''}
        </p>
        {!current ? (
          <p>{total ? 'Nothing due right now. Missed items come back after 10 minutes; correct ones after 1, 3, 7, then 21 days.' : 'No attempts yet. Answer problems in Practice or Exam and missed ones will show up here.'}</p>
        ) : (
          <>
            <ProblemMeta problem={current} flag={state.flags[current.id]} />
            <QuestionView key={`${current.id}@${now}`} problem={current} showFeedback onGraded={(r) => {
              setCurrentId(current.id);
              setGraded(true);
              store.record(current.id, r.score);
            }} />
            <div className="row">
              {graded ? <button className="btn btn-primary" onClick={next}>Next due ›</button>
                : <button className="btn" onClick={() => { setCurrentId(current.id); store.record(current.id, 0); next(); }}>Skip (count as missed)</button>}
            </div>
          </>
        )}
      </div>
      <div className="card">
        <h2 style={{ margin: 0, fontSize: 20 }}>Accuracy by topic</h2>
        <p className="muted" style={{ margin: '4px 0' }}>{total} attempts · overall {Math.round(mean * 100)}% · weakest first</p>
        {acc.length === 0 ? <p className="muted">No data yet.</p> : (
          <table className="simple" data-testid="accuracy-table">
            <thead><tr><th>Topic</th><th className="num">Attempts</th><th className="num">Mean</th></tr></thead>
            <tbody>{acc.map(([t, a]) => (
              <tr key={t}><td>{t}</td><td className="num">{a.n}</td>
                <td className="num" style={{ color: a.mean < 0.6 ? '#b91c1c' : a.mean < 0.85 ? '#92400e' : '#166534' }}>{Math.round(a.mean * 100)}%</td></tr>
            ))}</tbody>
          </table>
        )}
      </div>
    </div>
  );
}
