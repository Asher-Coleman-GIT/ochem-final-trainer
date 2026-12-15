import { useCallback, useEffect, useMemo, useState } from 'react';
import { loadAllProblems } from './engine/content';
import { dueForReview, isEligible, loadState, recordAttempt, saveState, type AppState } from './modes/store';
import { RailSlot, useDesktop } from './ui/layout';
import Practice from './modes/Practice';
import Exam from './modes/Exam';
import Review from './modes/Review';
import Reactions from './modes/Reactions';
import { parsePracticeFocus } from './engine/reactions';
import ProgressPanel from './ui/ProgressPanel';
import { ThemeCycle } from './ui/ThemeToggle';
import { useTheme } from './ui/theme';

const TABS = [
  { id: 'practice', label: 'Practice' },
  { id: 'exam', label: 'Exam' },
  { id: 'review', label: 'Review' },
  { id: 'reactions', label: 'Reactions' },
] as const;
type Tab = (typeof TABS)[number]['id'];

const tabFromHash = (): Tab => {
  // "#/practice?ids=a,b" → "practice": the query belongs to the mode.
  const h = window.location.hash.replace(/^#\/?/, '').split('?')[0];
  return (TABS.find((t) => t.id === h)?.id ?? 'practice') as Tab;
};

/** Shared handle on the persisted state that every mode receives. */
export interface Store {
  state: AppState;
  record: (id: string, score: number) => void;
}

export default function App() {
  const problems = useMemo(() => loadAllProblems(), []);
  const [state, setState] = useState<AppState>(() => loadState());
  const [tab, setTab] = useState<Tab>(tabFromHash);
  // Modes stay mounted once visited, so an exam in progress survives a tab switch.
  const [visited, setVisited] = useState<Set<Tab>>(() => new Set([tabFromHash()]));
  // Practice opened from a reaction ("#/practice?ids=…&label=…"). Kept while visiting other tabs; a plain
  // "#/practice" (nav link, chip dismiss) clears it.
  const [focus, setFocus] = useState(() => (tabFromHash() === 'practice' ? parsePracticeFocus(window.location.hash) : null));

  useEffect(() => {
    const on = () => {
      const t = tabFromHash();
      setTab(t);
      if (t === 'practice') setFocus(parsePracticeFocus(window.location.hash));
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
  }), [state, update]);

  const desktop = useDesktop();
  const [theme, setTheme] = useTheme();
  // Import: swap in the new state (persisted by `update`). Review/Practice read it from the store, so no reload is needed.
  const applyImported = useCallback((next: AppState) => update(() => next), [update]);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const byId = useMemo(() => new Map(problems.map((p) => [p.id, p])), [problems]);
  const counts: Partial<Record<Tab, number>> = {
    review: dueForReview(state, Date.now()).filter((id) => { const p = byId.get(id); return p && isEligible(p); }).length,
  };

  return (
    <div className="shell">
      <aside className="rail" aria-label="App navigation">
        <div className="brand-row">
          <a className="brand" href="#/practice">
            <span className="brand-mark" aria-hidden="true">C</span>
            <span><span className="brand-title">OChem Final</span><span className="brand-sub">CHEM 2311 · Klein 5e</span></span>
          </a>
          <ThemeCycle theme={theme} onChange={setTheme} />
        </div>
        <nav className="nav" aria-label="Modes">
          {TABS.map((t) => (
            <a key={t.id} className="nav-item" href={`#/${t.id}`} aria-current={tab === t.id ? 'page' : undefined}>
              <span>{t.label}</span>
              {counts[t.id] ? <span className="nav-count" aria-label={`${counts[t.id]} due`}>{counts[t.id]}</span> : null}
            </a>
          ))}
        </nav>
        {desktop && <div className="rail-slot" ref={setSlot} />}
        {desktop && (
          <div className="rail-foot">
            <ProgressPanel state={state} onApply={applyImported} known={byId} />
          </div>
        )}
      </aside>
      <RailSlot.Provider value={desktop ? slot : null}>
        <main className="main">
          {visited.has('practice') && <div data-mode="practice" hidden={tab !== 'practice'}><Practice problems={problems} store={store} active={tab === 'practice'} focus={focus} /></div>}
          {visited.has('exam') && <div data-mode="exam" hidden={tab !== 'exam'}><Exam problems={problems} store={store} /></div>}
          {tab === 'review' && <div data-mode="review"><Review problems={problems} store={store} /></div>}
          {visited.has('reactions') && <div data-mode="reactions" hidden={tab !== 'reactions'}><Reactions active={tab === 'reactions'} /></div>}
          {!desktop && <footer className="main-foot"><ProgressPanel state={state} onApply={applyImported} known={byId} /></footer>}
        </main>
      </RailSlot.Provider>
    </div>
  );
}
