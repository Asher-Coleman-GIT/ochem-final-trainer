import { useEffect, useMemo, useRef, useState } from 'react';
import type { Problem } from '../engine/types';
import type { Store } from '../App';
import QuestionView from './QuestionView';
import { buildExam, EXAM_RULES } from './exam-builder';
import { finalizeExamScores, type ScoreSource } from './exam-scoring';
import { grade, type Answer } from '../engine/grade';
import KeyView from './KeyView';
import { answerSummary } from './answer-summary';
import { isEligible } from './store';
import Feedback from '../ui/Feedback';
import { TIMER_PRESETS, feedbackTone, formatClock, timerTone } from '../ui/progress';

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
const round1 = (x: number) => Math.round(x * 10) / 10;

/** Exam: weighted mixed set, optional timer, no feedback until submit, then per-question results. */
export default function Exam({ problems, store }: { problems: Problem[]; store: Store }) {
  const [phase, setPhase] = useState<Phase>('setup');
  const [minutes, setMinutes] = useState('');
  const [custom, setCustom] = useState(false);
  const [exam, setExam] = useState<Built | null>(null);
  // `checked`: results of an explicit Submit; `drafts`: current unsubmitted answers (see QuestionView onDraft).
  const [checked, setChecked] = useState<Record<string, number>>({});
  const [drafts, setDrafts] = useState<Record<string, Answer>>({});
  // The submitted answer of each explicitly submitted part (shown in the results next to the key).
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [final, setFinal] = useState<Record<string, { score: number; from: ScoreSource }>>({});
  const [deadline, setDeadline] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [examNo, setExamNo] = useState(0);
  const submitted = useRef(false);

  const questions = useMemo(() => (exam ? questionsOf(exam.problems) : []), [exam]);

  const start = () => {
    const built = buildExam(problems, Math.random, store.state.flags);
    setExam(built);
    setChecked({}); setDrafts({}); setAnswers({}); setFinal({});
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
    // Every part is graded from its current state: explicit submit, else the draft as it stands
    // (picked-but-unsubmitted option, completed mechanism steps), else 0. All go to the review queue.
    const f = finalizeExamScores(exam.problems, checked, drafts);
    setFinal(f);
    for (const p of exam.problems) store.record(p.id, f[p.id].score);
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

  const R = EXAM_RULES;
  const eligible = useMemo(() => problems.filter((p) => isEligible(p, store.state.flags)), [problems, store.state.flags]);

  if (phase === 'setup' || !exam) {
    const presetOn = (m: number | null) => !custom && (m === null ? !minutes.trim() : Number(minutes) === m);
    return (
      <div className="exam-setup">
        <h1 className="h-mode">Exam</h1>
        <p className="lede measure">A mixed set weighted like the real quizzes. No feedback until you submit; then every part is scored and missed items go to Review.</p>
        <div className="card">
          <dl className="stat-row">
            <div><dt>Questions</dt><dd className="num">{R.minGroups}–{R.maxGroups}</dd><span className="caption">multi-part</span></div>
            <div><dt>Points</dt><dd className="num">{R.minPts}–{R.maxPts}</dd><span className="caption">total</span></div>
            <div><dt>Mechanisms</dt><dd className="num">{Math.round(R.minMech * 100)}–{Math.round(R.maxMech * 100)}%</dd><span className="caption">of points</span></div>
            <div><dt>Pool</dt><dd className="num">{eligible.length}</dd><span className="caption">eligible problems</span></div>
          </dl>
          <p className="caption">Unverified and flagged problems are left out (approve them in Audit to include them).</p>
          <hr className="divider" />
          <div className="field-block">
            <span className="eyebrow" id="timer-label">Timer</span>
            <div className="seg" role="group" aria-labelledby="timer-label">
              {TIMER_PRESETS.map((t) => (
                <button key={t.label} type="button" aria-pressed={presetOn(t.minutes)} onClick={() => { setCustom(false); setMinutes(t.minutes === null ? '' : String(t.minutes)); }}>{t.label}</button>
              ))}
              <button type="button" aria-pressed={custom} onClick={() => setCustom(true)}>Custom</button>
            </div>
            {custom && (
              <label className="custom-min">
                <input className="input num" type="number" inputMode="numeric" min={1} value={minutes} onChange={(e) => setMinutes(e.target.value)} aria-label="Timer minutes" autoFocus />
                <span className="muted">minutes</span>
              </label>
            )}
          </div>
          <div className="submit-row">
            <button className="btn btn-primary btn-lg" onClick={start}>Start exam</button>
            <span className="caption">{minutes.trim() && Number(minutes) > 0 ? `${Number(minutes)} min, auto-submits at 0:00` : 'Untimed'}</span>
          </div>
        </div>
      </div>
    );
  }
  const answered = exam.problems.filter((p) => p.id in checked).length;
  const drafted = exam.problems.filter((p) => !(p.id in checked) && p.id in drafts).length;
  const blank = exam.problems.length - answered - drafted;
  const score = (id: string) => final[id]?.score ?? 0;
  const earned = exam.problems.reduce((s, p) => s + score(p.id) * p.points, 0);

  if (phase === 'results') {
    const pct = exam.totalPoints ? Math.round((100 * earned) / exam.totalPoints) : 0;
    return (
      <div>
        <h1 className="h-mode">Results</h1>
        <div className="card results-hero">
          <div className="score-block">
            <p className="big-score" data-testid="exam-total"><span className="display">{round1(earned)}</span><span className="big-score-of"> / {exam.totalPoints} pts</span></p>
            <p className={`big-pct num tone-${pct >= 85 ? 'strong' : pct >= 60 ? 'mid' : 'weak'}`}>{pct}%</p>
          </div>
          <table className="simple results-table">
            <thead><tr><th>Question</th><th className="num">Score</th><th className="num">Points</th></tr></thead>
            <tbody>
              {questions.map((q, qi) => {
                const pts = q.parts.reduce((s, p) => s + p.points, 0);
                const got = q.parts.reduce((s, p) => s + score(p.id) * p.points, 0);
                const qp = pts ? Math.round((100 * got) / pts) : 0;
                return <tr key={q.key}><td><a href={`#exam-r-${qi}`} onClick={(e) => { e.preventDefault(); document.getElementById(`exam-r-${qi}`)?.scrollIntoView({ behavior: 'smooth' }); }}>Q{qi + 1}</a></td>
                  <td className={`num tone-${qp >= 85 ? 'strong' : qp >= 60 ? 'mid' : 'weak'}`}>{qp}%</td><td className="num">{round1(got)} / {pts}</td></tr>;
              })}
            </tbody>
          </table>
          <div className="submit-row"><button className="btn btn-primary" onClick={() => setPhase('setup')}>New exam</button></div>
        </div>
        {questions.map((q, qi) => (
          <section className="card" key={q.key} id={`exam-r-${qi}`}>
            <h2 className="q-title">Question {qi + 1}</h2>
            {q.parts.map((p, i) => {
              const fin = final[p.id];
              const s = fin && fin.from !== 'none' ? fin.score : undefined;
              const a = answers[p.id] ?? drafts[p.id];
              let fb: string[] = [];
              try { if (a) fb = grade(p, a).feedback; } catch { fb = []; }
              const lbl = partLabel(i, q.parts.length);
              return (
                <div key={p.id} className="part">
                  <div className="meta">
                    {lbl && <strong className="part-label">({lbl})</strong>}
                    <span className="pts">{round1((s ?? 0) * p.points)} / {p.points} pts</span>
                    {fin?.from === 'draft' && <span className="badge" title="Not submitted; graded as it stood at the end (mechanisms: completed steps only).">graded unsubmitted</span>}
                  </div>
                  <p className="prompt">{p.prompt}</p>
                  <div data-testid="your-answer">
                    <Feedback compact tone={s === undefined ? 'incorrect' : feedbackTone(s === 1, s)} title={s === undefined ? 'Unanswered' : undefined} score={s}
                      messages={[`${answerSummary(p, a)}`, ...fb.filter((f) => f !== 'Correct.' && f !== 'Incorrect.')]} explanation={p.explanation} />
                  </div>
                  <details className="disclosure key-disclosure" open={p.type !== 'mechanism'}>
                    <summary>Answer key</summary>
                    <KeyView problem={p} chosen={a?.type === 'pick' ? a.optionId : undefined} />
                  </details>
                </div>
              );
            })}
          </section>
        ))}
      </div>
    );
  }

  const left = deadline === null ? null : deadline - now;
  const qState = (q: { parts: Problem[] }) => {
    const done = q.parts.filter((p) => p.id in checked).length;
    const touched = q.parts.filter((p) => p.id in checked || p.id in drafts).length;
    return done === q.parts.length ? 'answered' : touched ? 'partial' : 'unanswered';
  };
  const confirmSubmit = () => {
    const warn = [
      blank ? `${blank} part(s) have no answer and will score 0.` : '',
      drafted ? `${drafted} part(s) were not submitted and will be graded as they stand (mechanisms: completed steps only).` : '',
    ].filter(Boolean).join('\n');
    if (warn && !window.confirm(`${warn}\nSubmit the exam?`)) return;
    submit();
  };

  return (
    <div className="exam-taking">
      <div className="exam-bar" role="region" aria-label="Exam status">
        <div className="exam-bar-info">
          <span className="exam-bar-title">Exam</span>
          <span className="caption"><span className="num">{exam.totalPoints}</span> pts · <span className="num">{answered}/{exam.problems.length}</span> parts submitted</span>
        </div>
        <ol className="qnav" aria-label="Questions">
          {questions.map((q, qi) => {
            const st = qState(q);
            return (
              <li key={q.key}>
                <button type="button" className={`qpip qpip-${st}`} aria-label={`Question ${qi + 1}: ${st}`} title={`Question ${qi + 1}: ${st}`}
                  onClick={() => document.getElementById(`exam-q-${qi}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>{qi + 1}</button>
              </li>
            );
          })}
        </ol>
        {left !== null && <span className={`timer timer-${timerTone(left)}`} aria-live="off" aria-label="Time left">{formatClock(left)}</span>}
        <button className="btn btn-primary" onClick={confirmSubmit}>Submit exam</button>
      </div>
      {exam.notice && <div className="notice" role="note">{exam.notice}</div>}
      {questions.map((q, qi) => (
        <section className="card exam-q" key={q.key} id={`exam-q-${qi}`}>
          <h2 className="q-title">Question {qi + 1} <span className="pts muted">{q.parts.reduce((s, p) => s + p.points, 0)} pts</span></h2>
          {q.parts.map((p, i) => (
            <div key={p.id} className="part">
              <div className="meta">
                {partLabel(i, q.parts.length) && <strong className="part-label">({partLabel(i, q.parts.length)})</strong>}
                <span className="pts">{p.points} pts</span>
                {p.id in checked ? <span className="badge badge-type">submitted</span> : p.id in drafts ? <span className="badge badge-warn">in progress</span> : null}
              </div>
              <QuestionView key={`${examNo}:${p.id}`} problem={p} showFeedback={false} onGraded={(r, a) => { setChecked((s) => ({ ...s, [p.id]: r.score })); setAnswers((s) => ({ ...s, [p.id]: a })); }}
                onDraft={(a) => setDrafts((d) => ({ ...d, [p.id]: a }))} />
            </div>
          ))}
        </section>
      ))}
      <div className="submit-row exam-end">
        <button className="btn btn-primary btn-lg" onClick={confirmSubmit}>Submit exam</button>
        <span className="caption">{blank ? `${blank} part(s) still blank` : 'Every part has an answer'}</span>
      </div>
    </div>
  );
}
