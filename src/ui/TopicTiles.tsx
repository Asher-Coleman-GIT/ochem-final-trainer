import { TILE_BLOCKS, accuracyTone, tileAriaLabel, topicLabel, topicSymbol, type TopicStat } from './topics';
import type { Problem } from '../engine/types';

/**
 * Periodic-table-style topic grid. Each tile: attempted/total top-left (like an atomic number), symbol,
 * name (full size only), accuracy at the bottom (like atomic mass); fill encodes accuracy.
 */
export default function TopicTiles({
  stats, selected, onPick, compact = false, exams,
}: {
  stats: Record<string, TopicStat>;
  selected?: string;
  onPick: (topic: string) => void;
  compact?: boolean;
  /** Only show these exam blocks (default all). */
  exams?: Problem['exam'][];
}) {
  const blocks = TILE_BLOCKS.filter((b) => !exams || exams.includes(b.exam))
    .map((b) => ({ ...b, topics: b.topics.filter((t) => (stats[t]?.total ?? 0) > 0) }))
    .filter((b) => b.topics.length);
  return (
    <div className={`tiles${compact ? ' tiles-compact' : ''}`}>
      {blocks.map((b) => (
        <section key={String(b.exam)} className="tile-block" aria-label={b.title}>
          <h3 className="eyebrow">{b.title}</h3>
          <div className="tile-grid">
            {b.topics.map((t) => {
              const st = stats[t];
              const tone = accuracyTone(st.mean);
              return (
                <button key={t} type="button" className={`tile t-${tone}`} aria-pressed={selected === t}
                  aria-label={tileAriaLabel(t, st)} title={tileAriaLabel(t, st)} onClick={() => onPick(t)} data-topic={t}>
                  <span className="tile-num">{st.attempted}<span className="tile-of">/{st.total}</span></span>
                  <span className="tile-sym">{topicSymbol(t)}</span>
                  {!compact && <span className="tile-name">{topicLabel(t)}</span>}
                  <span className="tile-acc">{st.mean === undefined ? '—' : `${Math.round(st.mean * 100)}%`}</span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
