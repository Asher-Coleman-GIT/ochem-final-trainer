import { useEffect, useMemo, useRef, useState } from 'react';
import type { Problem } from '../engine/types';
import type { Store } from '../App';
import QuestionView from './QuestionView';
import { buildExam } from './exam-builder';

interface Built { problems: Problem[]; totalPoints: number; notice?: string }
type Phase = 'setup' | 'taking' | 'results';

/** Consecutive problems sharing a group key form one numbered multi-part question. */
function questionsOf(ps: Problem[]): { key: string; parts: Problem[] }[] {
  const out: { key: string; parts: Problem[] }[] = [];
  for (const p of ps) {
    const k = p.group ?? p.id;
    const q = out.find((x) => x.key === k);
    if (q) q.parts.push(p); else out.push({ key: k, parts: [p] });
  }
  return out;
}
const partLabel = (i: number, n: number) => (n > 1 ? String.fromCharCode(97 + i) : '');
const fmt = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const round1 = (x: number) => Math.round(x * 10) / 10;

/** Exam: weighted mixed set, optional timer, no feedback until submit, then per-question results. */
export default function Exam({ problems, store }: { problems: Problem[]; store: Store }) {
  const [phase, setPhase] = useState<Phase>('setup');
  const [minutes, setMinutes] = useState('');
  const [exam, setExam] = useState<Built | null>(null);
  const [scores, setScores] = useState<Record<string, number>>({});
  const [deadline, setDeadline] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [examNo, setExamNo] = useState(0);
  const submitted = useRef(false);

  const questions = useMemo(() => (exam ? questionsOf(exam.problems) : []), [exam]);

  const start = () => {
    const built = buildExam(problems, Math.random, store.state.flags);
    setExam(built);
    setScores({});
    submitted.current = false;
    const m = Number(minutes);
    setDeadline(minutes.trim() && m > 0 ? Date.now() + m * 60_000 : null);
    setNow(Date.now());
    setExamNo((n) => n + 1);
    setPhase('taking');
    window.scrollTo(0, 0);
  };

  const submit = () => {
    if (!exam || submitted.current) return;
    submitted.current = true;
    // Unanswered parts count as 0 and go into the review queue.
    for (const p of exam.problems) store.record(p.id, scores[p.id] ?? 0);
    setPhase('results');
    window.scrollTo(0, 0);
  };

  useEffect(() => {
    if (phase !== 'taking' || deadline === null) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [phase, deadline]);
  const timeUp = phase === 'taking' && deadline !== null && now >= deadline;
  useEffect(() => { if (timeUp) submit(); });   // auto-submit when the timer runs out

  if (phase === 'setup' || !exam) {
    return (
      <div className="card">
        <h2 style={{ marginTop: 0, fontSize: 20 }}>Build an exam</h2>
        <p>A mixed set like the real quizzes: 100–150 points, 5–8 multi-part questions, about a third of the points from mechanisms.
          No feedback until you submit. Unverified and flagged problems are left out.</p>
        <div className="filters">
          <label>Timer (minutes, blank = untimed)
            <input type="number" inputMode="numeric" min={1} value={minutes} onChange={(e) => setMinutes(e.target.value)} aria-label="Timer minutes" />
          </label>
        </div>
        <button className="btn primary" onClick={start}>Start exam</button>
      </div>
    );
  }

  const answered = exam.problems.filter((p) => p.id in scores).length;
  const earned = exam.problems.reduce((s, p) => s + (scores[p.id] ?? 0) * p.points, 0);

  if (phase === 'results') {
    return (
      <div>
        <div className="card">
          <h2 style={{ marginTop: 0, fontSize: 20 }}>Results</h2>
          <p style={{ fontSize: 22, margin: '4px 0' }} data-testid="exam-total"><strong>{round1(earned)}</strong> / {exam.totalPoints} pts
            <span className="muted"> ({exam.totalPoints ? Math.round((100 * earned) / exam.totalPoints) : 0}%)</span></p>
          <table className="simple">
            <thead><tr><th>Question</th><th className="num">Score</th><th className="num">Points</th></tr></thead>
            <tbody>
              {questions.map((q, qi) => {
                const pts = q.parts.reduce((s, p) => s + p.points, 0);
                const got = q.parts.reduce((s, p) => s + (scores[p.id] ?? 0) * p.points, 0);
                return <tr key={q.key}><td>Q{qi + 1}</td><td className="num">{pts ? Math.round((100 * got) / pts) : 0}%</td><td className="num">{round1(got)} / {pts}</td></tr>;
              })}
            </tbody>
          </table>
          <div className="row" style={{ marginTop: 10 }}><button className="btn primary" onClick={() => setPhase('setup')}>New exam</button></div>
        </div>
        {questions.map((q, qi) => (
          <div className="card" key={q.key}>
            <h3 style={{ margin: '0 0 6px', fontSize: 17 }}>Question {qi + 1}</h3>
            {q.parts.map((p, i) => {
              const s = scores[p.id];
              const tone = s === undefined ? 'bad' : s === 1 ? 'ok' : s > 0 ? 'warn' : 'bad';
              return (
                <div key={p.id} style={{ borderTop: i ? '1px solid #e5e7eb' : undefined, paddingTop: i ? 8 : 0, marginTop: i ? 8 : 0 }}>
                  <div className="meta">
                    {partLabel(i, q.parts.length) && <strong>({partLabel(i, q.parts.length)})</strong>}
                    <span className={`badge ${tone}`}>{s === undefined ? 'unanswered' : `${Math.round(s * 100)}%`}</span>
                    <span>{round1((s ?? 0) * p.points)} / {p.points} pts</span>
                  </div>
                  <p style={{ whiteSpace: 'pre-wrap', margin: '6px 0' }}>{p.prompt}</p>
                  <p style={{ margin: '6px 0', borderLeft: '4px solid #93c5fd', paddingLeft: 8 }}><strong>Explanation:</strong> {p.explanation}</p>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    );
  }

  return (
    <div>
      <div className="card" style={{ position: 'sticky', top: 88, zIndex: 5 }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span>{exam.totalPoints} pts · {questions.length} questions · answered {answered}/{exam.problems.length}</span>
          {deadline !== null && <span className="timer" aria-live="off">{fmt(deadline - now)}</span>}
        </div>
      </div>
      {exam.notice && <div className="notice" role="note">{exam.notice}</div>}
      {questions.map((q, qi) => (
        <div className="card" key={q.key}>
          <h3 style={{ margin: '0 0 6px', fontSize: 17 }}>Question {qi + 1} <span className="muted" style={{ fontWeight: 400 }}>({q.parts.reduce((s, p) => s + p.points, 0)} pts)</span></h3>
          {q.parts.map((p, i) => (
            <div key={p.id} style={{ borderTop: i ? '1px solid #e5e7eb' : undefined, paddingTop: i ? 8 : 0, marginTop: i ? 8 : 0 }}>
              <div className="meta">
                {partLabel(i, q.parts.length) && <strong>({partLabel(i, q.parts.length)})</strong>}
                <span>{p.points} pts</span>
                {p.id in scores && <span className="badge">answered</span>}
              </div>
              <QuestionView key={`${examNo}:${p.id}`} problem={p} showFeedback={false} onGraded={(r) => setScores((s) => ({ ...s, [p.id]: r.score }))} />
            </div>
          ))}
        </div>
      ))}
      <div className="row">
        <button className="btn primary" onClick={() => {
          if (answered < exam.problems.length && !window.confirm(`${exam.problems.length - answered} part(s) unanswered. Submit anyway?`)) return;
          submit();
        }}>Submit exam</button>
      </div>
    </div>
  );
}
