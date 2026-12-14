import { useCallback, useEffect, useMemo, useState } from 'react';
import { loadAllProblems } from './engine/content';
import { loadState, recordAttempt, saveState, type AppState, type Flag } from './modes/store';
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

  return (
    <div className="app">
      <header className="topbar">
        <h1>OChem Final Trainer <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>CHEM 2311</span></h1>
        <nav className="tabs">
          {TABS.map((t) => (
            <a key={t.id} href={`#/${t.id}`} aria-current={tab === t.id ? 'page' : undefined}>{t.label}</a>
          ))}
        </nav>
      </header>
      {visited.has('practice') && <div data-mode="practice" hidden={tab !== 'practice'}><Practice problems={problems} store={store} /></div>}
      {visited.has('exam') && <div data-mode="exam" hidden={tab !== 'exam'}><Exam problems={problems} store={store} /></div>}
      {tab === 'review' && <div data-mode="review"><Review problems={problems} store={store} /></div>}
      {tab === 'audit' && <div data-mode="audit"><Audit problems={problems} store={store} /></div>}
    </div>
  );
}
