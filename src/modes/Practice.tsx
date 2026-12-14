import { useMemo, useState } from 'react';
import type { Problem } from '../engine/types';
import type { Store } from '../App';
import QuestionView from './QuestionView';
import ProblemMeta, { TYPE_LABELS, examLabel } from './ProblemMeta';

const EXAMS: Problem['exam'][] = [1, 2, 3, 'final'];

/** Practice: filter by exam / topic / type, immediate feedback, every answer recorded for Review. */
export default function Practice({ problems, store }: { problems: Problem[]; store: Store }) {
  const [exam, setExam] = useState('all');
  const [topic, setTopic] = useState('all');
  const [type, setType] = useState('all');
  const [idx, setIdx] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [graded, setGraded] = useState(false);

  const topics = useMemo(() => [...new Set(problems.flatMap((p) => p.topic))].sort(), [problems]);
  const types = useMemo(() => [...new Set(problems.map((p) => p.type))].sort(), [problems]);
  const list = useMemo(() => problems.filter((p) =>
    (exam === 'all' || String(p.exam) === exam) &&
    (topic === 'all' || p.topic.includes(topic)) &&
    (type === 'all' || p.type === type)), [problems, exam, topic, type]);

  const go = (i: number) => { setIdx(((i % list.length) + list.length) % list.length); setAttempt((a) => a + 1); setGraded(false); };
  const onFilter = (set: (v: string) => void) => (e: React.ChangeEvent<HTMLSelectElement>) => { set(e.target.value); setIdx(0); setGraded(false); };

  const p = list[Math.min(idx, list.length - 1)];
  return (
    <div>
      <div className="filters">
        <label>Exam
          <select value={exam} onChange={onFilter(setExam)} aria-label="Exam filter">
            <option value="all">All exams</option>
            {EXAMS.map((e) => <option key={e} value={String(e)}>{examLabel(e)}</option>)}
          </select>
        </label>
        <label>Topic
          <select value={topic} onChange={onFilter(setTopic)} aria-label="Topic filter">
            <option value="all">All topics</option>
            {topics.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
        <label>Type
          <select value={type} onChange={onFilter(setType)} aria-label="Type filter">
            <option value="all">All types</option>
            {types.map((t) => <option key={t} value={t}>{TYPE_LABELS[t]}</option>)}
          </select>
        </label>
      </div>
      {!p ? (
        <p className="muted">No problems match these filters.</p>
      ) : (
        <>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <span className="muted">Problem {Math.min(idx, list.length - 1) + 1} of {list.length}</span>
            <div className="row">
              <button className="btn" onClick={() => go(idx - 1)} aria-label="Previous problem">‹ Prev</button>
              <button className="btn" onClick={() => go(Math.floor(Math.random() * list.length))}>Random</button>
              <button className="btn" onClick={() => go(idx + 1)} aria-label="Next problem">Next ›</button>
            </div>
          </div>
          <div className="card">
            <ProblemMeta problem={p} flag={store.state.flags[p.id]} />
            <QuestionView
              key={`${p.id}#${attempt}`}
              problem={p}
              showFeedback
              onGraded={(r) => { store.record(p.id, r.score); setGraded(true); }}
            />
            {graded && (
              <div className="row">
                <button className="btn" onClick={() => { setAttempt((a) => a + 1); setGraded(false); }}>Try again</button>
                <button className="btn primary" onClick={() => go(idx + 1)}>Next problem ›</button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
