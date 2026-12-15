import { useEffect, useMemo, useRef, useState } from 'react';
import type { Problem } from '../engine/types';
import type { Store } from '../App';
import QuestionView from './QuestionView';
import ProblemMeta from './ProblemMeta';
import { dueForReview, isEligible, topicAccuracy } from './store';
import TopicTiles from '../ui/TopicTiles';
import { accuracyTone, missedInTopic, topicLabel, topicStats } from '../ui/topics';
import { confirmGate } from '../ui/shortcuts';
import { scrollToId } from '../ui/progress';

const when = (ms: number) => {
  const m = Math.round(ms / 60_000);
  if (m < 60) return `${Math.max(1, m)} min`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} h` : `${Math.round(h / 24)} days`;
};

/**
 * Review: Leitner queue of due items (unverified / flagged excluded), per-topic accuracy as element tiles
 * (click a tile to work through that topic's missed items), and the accuracy table under a disclosure.
 */
export default function Review({ problems, store }: { problems: Problem[]; store: Store }) {
  const { state } = store;
  const byId = useMemo(() => new Map(problems.map((p) => [p.id, p])), [problems]);
  const [now, setNow] = useState(() => Date.now());
  const due = dueForReview(state, now).filter((id) => { const p = byId.get(id); return p && isEligible(p, state.flags); });
  // Session: null = overview; 'due' = the Leitner queue; a topic tag = that topic's missed items.
  const [session, setSession] = useState<null | 'due' | { topic: string }>(null);
  // Topic sessions walk each missed item once (a skipped / still-missed item would otherwise come straight back).
  const [seen, setSeen] = useState<Set<string>>(() => new Set());
  // The problem on screen is pinned, so recording its attempt (which reschedules it) doesn't swap it out mid-feedback.
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [graded, setGraded] = useState(false);
  // A tile click would drop an unsubmitted answer: it then needs a second click on the same tile.
  const [work, setWork] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const gate = useRef(confirmGate(3000)).current;
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(null), 3000);
    return () => clearTimeout(t);
  }, [note]);

  const topic = session && session !== 'due' ? session.topic : null;
  const queue = topic ? missedInTopic(state, problems, topic).filter((id) => !seen.has(id)) : due;
  const current = session ? byId.get(currentId ?? queue[0] ?? '') : undefined;

  const next = () => {
    if (current) setSeen((s) => new Set(s).add(current.id));
    setNow(Date.now()); setCurrentId(null); setGraded(false);
  };
  const begin = (s: 'due' | { topic: string }) => { setSession(s); setSeen(new Set()); setCurrentId(null); setGraded(false); setNow(Date.now()); };
  const stop = () => { setSession(null); setCurrentId(null); setGraded(false); setNow(Date.now()); };

  const upcoming = Object.entries(state.review)
    .filter(([id, r]) => r.due > now && byId.has(id) && isEligible(byId.get(id)!, state.flags))
    .sort((a, b) => a[1].due - b[1].due);

  const stats = useMemo(() => topicStats(state, problems), [state, problems]);
  const acc = Object.entries(topicAccuracy(state, problems)).sort((a, b) => a[1].mean - b[1].mean || b[1].n - a[1].n);
  const total = state.attempts.length;
  const mean = total ? state.attempts.reduce((s, a) => s + a.score, 0) / total : 0;

  return (
    <div>
      <h1 className="h-mode">Review</h1>

      {session === null ? (
        <div className="card due-hero">
          <div className="due-figure">
            <span className="big-figure display" aria-hidden="true">{due.length}</span>
            <div>
              <p className="h-sec" data-testid="due-count">{due.length} due now</p>
              <p className="caption">{upcoming.length ? `Next of ${upcoming.length} upcoming in ${when(upcoming[0][1].due - now)}.` : 'Nothing scheduled after this.'}
                {' '}Missed items return after 10 minutes; correct ones after 1, 3, 7, then 21 days.</p>
            </div>
          </div>
          {due.length > 0 ? (
            <button className="btn btn-primary btn-lg" onClick={() => begin('due')}>Start review</button>
          ) : (
            <p className="empty-note">{total ? 'Nothing is due. Practice a topic below to fill your review queue.' : 'Nothing is due yet. Answer problems in Practice or Exam; anything you miss shows up here.'}
              {' '}<a href="#/practice">Go to Practice</a></p>
          )}
        </div>
      ) : (
        <div className="card review-session">
          <div className="row row-between session-head">
            <span className="eyebrow" data-testid="due-count">
              {topic ? `Missed · ${topicLabel(topic)} · ${queue.length} left` : `Due now · ${due.length} left`}
            </span>
            <button className="btn btn-ghost btn-xs" onClick={stop}>Back to overview</button>
          </div>
          {!current ? (
            <div className="session-empty">
              <p className="h-sec">{topic ? `No more missed ${topicLabel(topic)} items.` : 'Queue cleared.'}</p>
              <p className="muted">{topic ? 'Everything you missed in this topic has had another go. Practice it to find new gaps.' : 'Nothing else is due right now. Nice work.'}</p>
              <button className="btn btn-primary" onClick={stop}>Back to overview</button>
            </div>
          ) : (
            <>
              <ProblemMeta problem={current} flag={state.flags[current.id]} />
              <QuestionView key={`${current.id}@${now}`} problem={current} showFeedback shortcuts onWork={setWork} onGraded={(r) => {
                setCurrentId(current.id);
                setGraded(true);
                store.record(current.id, r.score);
              }} />
              <div className="after-row">
                {graded ? <><span className="spacer" /><button className="btn btn-primary" onClick={next}>{topic ? 'Next missed' : 'Next due'} <span aria-hidden="true">›</span></button></>
                  : <button className="btn btn-ghost" onClick={() => { setCurrentId(current.id); store.record(current.id, 0); next(); }}>Skip (count as missed)</button>}
              </div>
            </>
          )}
        </div>
      )}

      <section className="card">
        <div className="row row-between section-head">
          <div>
            <h2 className="h-sec">Accuracy by topic</h2>
            <p className="caption"><span className="num">{total}</span> attempts · overall <span className="num">{Math.round(mean * 100)}%</span> · click a tile to retry its missed items</p>
          </div>
          <div className="tile-legend" aria-hidden="true">
            <span><i className="t-none" />untouched</span><span><i className="t-weak" />&lt; 60%</span><span><i className="t-mid" />60–84%</span><span><i className="t-strong" />≥ 85%</span>
          </div>
        </div>
        <TopicTiles stats={stats} selected={topic ?? undefined} onPick={(t) => {
          if (gate(`tile:${t}`, work && !!current, Date.now()) === 'warn') { setNote('Submit or skip the current question first — click the tile again to leave it.'); return; }
          setNote(null); setWork(false); begin({ topic: t }); scrollToId(null);
        }} />
        {note && <p className="toast" role="status">{note}</p>}
        <details className="disclosure table-disclosure">
          <summary>Show table (all {acc.length} tagged topics)</summary>
          {acc.length === 0 ? <p className="muted">No data yet.</p> : (
            <table className="simple" data-testid="accuracy-table">
              <thead><tr><th>Topic</th><th className="num">Attempts</th><th className="num">Mean</th></tr></thead>
              <tbody>{acc.map(([t, a]) => (
                <tr key={t}><td>{topicLabel(t)}</td><td className="num">{a.n}</td>
                  <td className={`num tone-${accuracyTone(a.mean)}`}>{Math.round(a.mean * 100)}%</td></tr>
              ))}</tbody>
            </table>
          )}
        </details>
      </section>
    </div>
  );
}
