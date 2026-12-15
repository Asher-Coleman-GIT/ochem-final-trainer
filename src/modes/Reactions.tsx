import { useMemo, useRef, useState } from 'react';
import reactionsData from '../../content/reactions.json';
import SmilesView from './questions/SmilesView';
import { practiceHref, searchReactions, type ReactionEntry } from '../engine/reactions';
import { useShortcuts } from '../ui/shortcuts';

const REACTIONS = reactionsData as ReactionEntry[];
/** Groups in the sheet's order (first appearance in reactions.json). */
const GROUPS = [...new Set(REACTIONS.map((r) => r.group))];
const COVER_KEY = 'ochem-final-trainer/reactions-cover';

const OUTCOME_FIELDS = [
  ['regio', 'Regio'],
  ['stereo', 'Stereo'],
  ['intermediate', 'Intermediate'],
  ['notes', 'Notes'],
] as const;

/** Reaction reference: the instructor's sheet as a searchable list, each row linking into Practice. */
export default function Reactions({ active = true }: { active?: boolean }) {
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState('all');
  const [cover, setCover] = useState(() => localStorage.getItem(COVER_KEY) === '1');
  const [revealed, setRevealed] = useState<Set<string>>(() => new Set());
  const search = useRef<HTMLInputElement>(null);

  useShortcuts(active, (k) => {
    if (k === '/') { search.current?.focus(); search.current?.select(); return true; }
    if (k === 'escape' && document.activeElement === search.current && query) { setQuery(''); return true; }
    return false;
  });

  const hits = useMemo(() => searchReactions(REACTIONS, query), [query]);
  const shown = group === 'all' ? hits : hits.filter((r) => r.group === group);
  const countIn = (g: string) => hits.filter((r) => r.group === g).length;
  const toggleCover = () => {
    const next = !cover;
    setCover(next);
    setRevealed(new Set());
    localStorage.setItem(COVER_KEY, next ? '1' : '0');
  };
  const reveal = (id: string) => setRevealed((s) => new Set(s).add(id));

  return (
    <div className="rx-page">
      <header className="ph rx-head">
        <div>
          <h1 className="h-mode">Reactions</h1>
          <p className="caption rx-sub">Every reaction on the instructor's sheet (ALL_REACTIONS_ANSWERS), with its own example.</p>
        </div>
      </header>

      <div className="rx-tools card card-tight">
        <div className="rx-search-row">
          <label className="rx-search">
            <span className="sr-only">Search reactions</span>
            <input ref={search} className="input" type="search" value={query} onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name, reagent, alias (mCPBA, Lindlar, Swern…)" aria-label="Search reactions" />
            {!query && <span className="kbd rx-kbd" aria-hidden="true">/</span>}
          </label>
          <label className="rx-cover">
            <input type="checkbox" checked={cover} onChange={toggleCover} />
            <span>Cover outcomes</span>
          </label>
        </div>
        <div className="chips" role="group" aria-label="Filter by section">
          <button type="button" className="chip" aria-pressed={group === 'all'} onClick={() => setGroup('all')}>All <span className="num">{hits.length}</span></button>
          {GROUPS.map((g) => (
            <button key={g} type="button" className="chip" aria-pressed={group === g} onClick={() => setGroup(group === g ? 'all' : g)}>
              {g} <span className="num">{countIn(g)}</span>
            </button>
          ))}
        </div>
        <p className="caption rx-count" aria-live="polite">
          {shown.length} of {REACTIONS.length} reactions{query.trim() ? ` matching “${query.trim()}”` : ''}
          {cover ? ' · tap a covered product to reveal it' : ''}
        </p>
      </div>

      {shown.length === 0 && (
        <div className="card empty">
          <p className="h-sec">No reactions match.</p>
          <p className="muted">Try a reagent (PBr3, OsO4), a name (Swern, Zaitsev), or clear the search.</p>
          <button className="btn btn-primary" onClick={() => { setQuery(''); setGroup('all'); }}>Clear search</button>
        </div>
      )}

      {GROUPS.filter((g) => shown.some((r) => r.group === g)).map((g) => (
        <section key={g} className="rx-group" aria-labelledby={`rx-g-${g}`}>
          <h2 className="eyebrow rx-group-title" id={`rx-g-${g}`}>{g}</h2>
          {shown.filter((r) => r.group === g).map((r) => (
            <ReactionRow key={r.id} r={r} covered={cover && !revealed.has(r.id)} onReveal={() => reveal(r.id)} />
          ))}
        </section>
      ))}
    </div>
  );
}

function ReactionRow({ r, covered, onReveal }: { r: ReactionEntry; covered: boolean; onReveal: () => void }) {
  const [substrate, product] = r.example.split('>>');
  const fields = OUTCOME_FIELDS.filter(([k]) => r[k]);
  return (
    <article className="card rx-row" data-reaction={r.id}>
      <div className="rx-info">
        <div className="rx-title-row">
          <h3 className="rx-name">{r.name}</h3>
          {r.needs_review && <span className="badge badge-warn">needs review</span>}
        </div>
        <p className="rx-reagents">{r.reagents}</p>
        {fields.length > 0 && (
          covered ? (
            <p className="caption rx-hidden-note">Regio / stereo / notes hidden.</p>
          ) : (
            <dl className="rx-fields">
              {fields.map(([k, label]) => (
                <div key={k} className="rx-field"><dt>{label}</dt><dd>{r[k]}</dd></div>
              ))}
            </dl>
          )
        )}
        <div className="rx-foot">
          <a className="btn btn-xs" href={practiceHref(r)} title={`Practise the ${r.problems.length} problems for this reaction`}>
            Practice <span className="num">{r.problems.length}</span>
          </a>
          <span className="caption">{r.source.replace('ALL_REACTIONS_ANSWERS ', 'sheet ')}</span>
        </div>
      </div>
      <div className="rx-draw" aria-label={`Example: ${r.name}`}>
        <div className="rx-mol"><SmilesView smiles={substrate} width={190} height={130} maxScale={1} plus /></div>
        <div className="rx-arrow" aria-hidden="true">→</div>
        <div className="rx-mol">
          {covered ? (
            <button type="button" className="rx-cover-box" onClick={onReveal} aria-label={`Reveal the product of ${r.name}`}>
              <span className="rx-q" aria-hidden="true">?</span>
              <span className="caption">Tap to reveal</span>
            </button>
          ) : (
            <SmilesView smiles={product} width={190} height={130} maxScale={1} plus />
          )}
        </div>
      </div>
    </article>
  );
}
