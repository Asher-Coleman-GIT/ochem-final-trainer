import { useCallback, useEffect, useMemo, useState } from 'react';
import { loadAllProblems } from './engine/content';
import { dueForReview, isEligible, loadState, recordAttempt, saveState, type AppState, type Flag } from './modes/store';
import { RailSlot, useDesktop } from './ui/layout';
import Practice from './modes/Practice';
import Exam from './modes/Exam';
import Review from './modes/Review';
import Audit from './modes/Audit';

const TABS = [
  { id: 'practice', label: 'Practice' },
  { id: 'exam', label: 'Exam' },
  { id: 'review', label: 'Review' },
  { id: 'audit', label: 'Audit' },
] as const;
type Tab = (typeof TABS)[number]['id'];

const tabFromHash = (): Tab => {
  const h = window.location.hash.replace(/^#\/?/, '');
  return (TABS.find((t) => t.id === h)?.id ?? 'practice') as Tab;
};

/** Shared handle on the persisted state that every mode receives. */
export interface Store {
  state: AppState;
  record: (id: string, score: number) => void;
  setFlag: (id: string, flag: Flag | null) => void;
}

export default function App() {
  const problems = useMemo(() => loadAllProblems(), []);
  const [state, setState] = useState<AppState>(() => loadState());
  const [tab, setTab] = useState<Tab>(tabFromHash);
  // Modes stay mounted once visited, so an exam in progress survives a tab switch.
  const [visited, setVisited] = useState<Set<Tab>>(() => new Set([tabFromHash()]));

  useEffect(() => {
    const on = () => {
      const t = tabFromHash();
      setTab(t);
      setVisited((v) => (v.has(t) ? v : new Set(v).add(t)));
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  const update = useCallback((f: (s: AppState) => AppState) => {
    setState((s) => {
      const n = f(s);
      saveState(n);
      return n;
    });
  }, []);
  const store: Store = useMemo(() => ({
    state,
    record: (id, score) => update((s) => recordAttempt(s, id, score, Date.now())),
    setFlag: (id, flag) => update((s) => {
      const flags = { ...s.flags };
      if (flag) flags[id] = flag; else delete flags[id];
      return { ...s, flags };
    }),
  }), [state, update]);

  const desktop = useDesktop();
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const byId = useMemo(() => new Map(problems.map((p) => [p.id, p])), [problems]);
  const counts: Partial<Record<Tab, number>> = {
    review: dueForReview(state, Date.now()).filter((id) => { const p = byId.get(id); return p && isEligible(p, state.flags); }).length,
    audit: problems.filter((p) => (p.source === 'generated' || p.needs_review) && !state.flags[p.id]).length,
  };

  return (
    <div className="shell">
      <aside className="rail" aria-label="App navigation">
        <a className="brand" href="#/practice">
          <span className="brand-mark" aria-hidden="true">C</span>
          <span><span className="brand-title">OChem Final</span><span className="brand-sub">CHEM 2311 · Klein 5e</span></span>
        </a>
        <nav className="nav" aria-label="Modes">
          {TABS.map((t) => (
            <a key={t.id} className="nav-item" href={`#/${t.id}`} aria-current={tab === t.id ? 'page' : undefined}>
              <span>{t.label}</span>
              {counts[t.id] ? <span className="nav-count" aria-label={`${counts[t.id]} ${t.id === 'review' ? 'due' : 'pending'}`}>{counts[t.id]}</span> : null}
            </a>
          ))}
        </nav>
        {desktop && <div className="rail-slot" ref={setSlot} />}
      </aside>
      <RailSlot.Provider value={desktop ? slot : null}>
        <main className="main">
          {visited.has('practice') && <div data-mode="practice" hidden={tab !== 'practice'}><Practice problems={problems} store={store} active={tab === 'practice'} /></div>}
          {visited.has('exam') && <div data-mode="exam" hidden={tab !== 'exam'}><Exam problems={problems} store={store} /></div>}
          {tab === 'review' && <div data-mode="review"><Review problems={problems} store={store} /></div>}
          {tab === 'audit' && <div data-mode="audit"><Audit problems={problems} store={store} /></div>}
        </main>
      </RailSlot.Provider>
    </div>
  );
}
