import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Problem } from '../engine/types';
import type { Store } from '../App';
import QuestionView from './QuestionView';
import ProblemMeta, { TYPE_LABELS, examLabel } from './ProblemMeta';
import { firstAttemptRecorder } from './store';
import { RailPortal, useDesktop } from '../ui/layout';
import TopicTiles from '../ui/TopicTiles';
import ShortcutHelp from '../ui/ShortcutHelp';
import { coverage, topicLabel, topicStats } from '../ui/topics';
import { confirmGate, useShortcuts } from '../ui/shortcuts';
import { IconKeyboard, IconNext, IconPrev, IconShuffle } from '../ui/icons';

const EXAMS: Problem['exam'][] = [1, 2, 3, 'final'];

/** Practice: filter by exam / topic / type, immediate feedback, every answer recorded for Review. */
/** Restricts Practice to a fixed set of problem ids (opened from a reaction on the Reactions tab). */
export interface PracticeFocus { ids: string[]; label: string }

export default function Practice({ problems, store, active = true, focus = null }: { problems: Problem[]; store: Store; active?: boolean; focus?: PracticeFocus | null }) {
  const [exam, setExam] = useState('all');
  const [topic, setTopic] = useState('all');
  const [type, setType] = useState('all');
  const [idx, setIdx] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [graded, setGraded] = useState(false);
  // A "view" changes on every navigation / filter change, not on Try again.
  const [view, setView] = useState(0);
  const [help, setHelp] = useState(false);
  // Unsubmitted work on screen: navigation keys then need a second press (buttons still act at once).
  const [work, setWork] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const gate = useRef(confirmGate(3000)).current;
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(null), 3000);
    return () => clearTimeout(t);
  }, [note]);
  const shouldRecord = useRef(firstAttemptRecorder()).current;
  const desktop = useDesktop();

  const topics = useMemo(() => [...new Set(problems.flatMap((p) => p.topic))].sort((a, b) => topicLabel(a).localeCompare(topicLabel(b))), [problems]);
  const types = useMemo(() => [...new Set(problems.map((p) => p.type))].sort(), [problems]);
  const focusKey = focus ? focus.ids.join(',') : '';
  // A new focus starts from the first of its problems with the other filters cleared.
  const [seenFocus, setSeenFocus] = useState(focusKey);
  if (seenFocus !== focusKey) {
    setSeenFocus(focusKey);
    setExam('all'); setTopic('all'); setType('all'); setIdx(0); setView((v) => v + 1); setGraded(false);
  }
  const focusIds = useMemo(() => (focusKey ? new Set(focusKey.split(',')) : null), [focusKey]);
  const list = useMemo(() => {
    const l = problems.filter((p) =>
      (!focusIds || focusIds.has(p.id)) &&
      (exam === 'all' || String(p.exam) === exam) &&
      (topic === 'all' || p.topic.includes(topic)) &&
      (type === 'all' || p.type === type));
    // A reaction's problems come in the order the reaction lists them (worked mechanism / product pick first).
    if (focusKey) {
      const order = focusKey.split(',');
      l.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
    }
    return l;
  }, [problems, exam, topic, type, focusIds, focusKey]);
  const stats = useMemo(() => topicStats(store.state, problems), [store.state, problems]);
  const cov = useMemo(() => coverage(store.state, problems), [store.state, problems]);

  const go = (i: number) => { if (!list.length) return; setIdx(((i % list.length) + list.length) % list.length); setAttempt((a) => a + 1); setView((v) => v + 1); setGraded(false); };
  const random = () => go(Math.floor(Math.random() * list.length));
  const setFilter = (set: (v: string) => void, v: string) => { set(v); setIdx(0); setView((x) => x + 1); setGraded(false); };
  const onFilter = (set: (v: string) => void) => (e: React.ChangeEvent<HTMLSelectElement>) => setFilter(set, e.target.value);
  const pickTopic = (t: string) => setFilter(setTopic, topic === t ? 'all' : t);
  const closeHelp = useCallback(() => setHelp(false), []);

  const guarded = (k: string, label: string, run: () => void) => {
    if (gate(k, work, Date.now()) === 'warn') { setNote(`Submit or clear your answer first — press ${label} again to leave it.`); return; }
    setNote(null);
    run();
  };
  useShortcuts(active, (k) => {
    if (k === 'arrowleft') { guarded(k, '←', () => go(idx - 1)); return true; }
    if (k === 'arrowright') { guarded(k, '→', () => go(idx + 1)); return true; }
    if (k === 'r') { guarded(k, 'R', random); return true; }
    if (k === '?') { setHelp((h) => !h); return true; }
    return false;
  });

  const i = Math.min(idx, list.length - 1);
  const p = list[i];

  const examSelect = (
    <label className="field">Exam
      <select className="select" value={exam} onChange={onFilter(setExam)} aria-label="Exam filter">
        <option value="all">All exams</option>
        {EXAMS.map((e) => <option key={e} value={String(e)}>{examLabel(e)}</option>)}
      </select>
    </label>
  );
  const typeSelect = (
    <label className="field">Question type
      <select className="select" value={type} onChange={onFilter(setType)} aria-label="Type filter">
        <option value="all">All types</option>
        {types.map((t) => <option key={t} value={t}>{TYPE_LABELS[t]}</option>)}
      </select>
    </label>
  );
  const topicSelect = (label: string) => (
    <label className="field">{label}
      <select className="select" value={topic} onChange={onFilter(setTopic)} aria-label="Topic filter">
        <option value="all">All topics</option>
        {topics.map((t) => <option key={t} value={t}>{topicLabel(t)}</option>)}
      </select>
    </label>
  );
  const meter = (
    <div className="meter-wrap" data-testid="coverage">
      <div className="meter-label"><span>Covered <span className="num">{cov.covered} / {cov.total}</span></span>
        <span className="num">{cov.covered ? `${Math.round(cov.firstTry * 100)}% first-try` : '—'}</span></div>
      <div className="meter" role="progressbar" aria-label="Problems covered" aria-valuemin={0} aria-valuemax={cov.total} aria-valuenow={cov.covered}>
        <div className="meter-fill" style={{ width: `${cov.total ? (100 * cov.covered) / cov.total : 0}%` }} />
      </div>
    </div>
  );
  const examsShown = exam === 'all' ? undefined : [(exam === 'final' ? 'final' : Number(exam)) as Problem['exam']];

  const crumbs = ['Practice', type === 'all' ? 'All types' : TYPE_LABELS[type as Problem['type']], exam === 'all' ? 'All exams' : examLabel(examsShown![0])];
  if (topic !== 'all') crumbs.push(topicLabel(topic));
  const filtered = exam !== 'all' || type !== 'all' || topic !== 'all';

  return (
    <div>
      <RailPortal active={active && desktop}>
        <div className="rail-filters">
          <div className="row row-between"><span className="eyebrow">Filters</span>
            {filtered && <button className="btn btn-ghost btn-xs" onClick={() => { setExam('all'); setType('all'); setFilter(setTopic, 'all'); }}>Clear</button>}</div>
          {examSelect}
          {typeSelect}
        </div>
        {meter}
        <TopicTiles compact stats={stats} selected={topic} onPick={pickTopic} exams={examsShown} />
        {topicSelect('Topic')}
      </RailPortal>

      {!desktop && (
        <details className="disclosure filters-disclosure card card-tight">
          <summary>Filters{filtered ? <span className="badge badge-type">{crumbs.slice(1).filter((c) => !c.startsWith('All')).join(' · ')}</span> : null}</summary>
          <div className="filters-grid">
            {examSelect}
            {typeSelect}
            {topicSelect('Topic')}
          </div>
          {meter}
        </details>
      )}

      {focus && (
        <div className="focus-chip" role="status">
          <span>Practising: {focus.label}</span>
          <button type="button" onClick={() => { window.location.hash = '#/practice'; }} aria-label={`Stop practising ${focus.label}; show all problems`} title="Show all problems">×</button>
        </div>
      )}
      <header className="ph">
        <nav className="crumbs" aria-label="Active filters">
          {crumbs.map((c, k) => <span key={k} className={k === 0 ? 'crumb-root' : undefined}>{c}</span>)}
        </nav>
        <div className="ph-controls">
          <span className="counter num" aria-live="polite">{p ? `${i + 1} / ${list.length}` : `0 / 0`}</span>
          <button className="btn btn-icon" onClick={() => go(idx - 1)} disabled={!p} aria-label="Previous problem" title="Previous problem (←)"><IconPrev /></button>
          <button className="btn btn-icon" onClick={() => go(idx + 1)} disabled={!p} aria-label="Next problem" title="Next problem (→)"><IconNext /></button>
          <button className="btn btn-icon" onClick={random} disabled={!p} aria-label="Random problem" title="Random problem (R)"><IconShuffle /></button>
          {note && <span className="toast" role="status">{note}</span>}
          <span className="popover-anchor kbd-hint">
            <button className="btn btn-icon btn-ghost" data-shortcut-toggle aria-expanded={help} onClick={() => setHelp((h) => !h)} aria-label="Keyboard shortcuts" title="Keyboard shortcuts (?)"><IconKeyboard /></button>
            <ShortcutHelp open={help} onClose={closeHelp} />
          </span>
        </div>
      </header>

      {!p ? (
        <div className="card empty">
          <p className="h-sec">No problems match these filters.</p>
          <p className="muted">Try another exam or question type, or clear the topic.</p>
          <button className="btn btn-primary" onClick={() => { setExam('all'); setType('all'); setFilter(setTopic, 'all'); }}>Clear filters</button>
        </div>
      ) : (
        <article className="card problem-card">
          <ProblemMeta problem={p} />
          <QuestionView
            key={`${p.id}#${attempt}`}
            problem={p}
            showFeedback
            shortcuts={active}
            onWork={setWork}
            onGraded={(r) => { if (shouldRecord(`${p.id}@${view}`)) store.record(p.id, r.score); setGraded(true); }}
          />
          {!graded && (
            <div className="after-row skip-row">
              <span className="caption">Skipping doesn't count against you or add it to Review.</span>
              <span className="spacer" />
              <button className="btn" onClick={() => go(idx + 1)} title="Skip to the next problem (→)">Skip <span aria-hidden="true">›</span></button>
            </div>
          )}
          {graded && (
            <div className="after-row">
              <button className="btn" title="Retries are for practice; only your first attempt is recorded for Review." onClick={() => { setAttempt((a) => a + 1); setGraded(false); }}>Try again</button>
              <span className="caption">Only the first attempt counts toward Review.</span>
              <span className="spacer" />
              <button className="btn btn-primary" onClick={() => go(idx + 1)}>Next problem <span aria-hidden="true">›</span></button>
            </div>
          )}
        </article>
      )}
    </div>
  );
}
