import { useEffect, useMemo, useRef, useState } from 'react';
import { useDraft } from './useDraft';
import type { Option } from '../../engine/types';
import { shuffleRank } from '../../engine/shuffle';
import SmilesView from './SmilesView';

/**
 * Reorder by dragging the handle (pointer events; touch-action none so touch works) or with the
 * up/down buttons as a fallback. Starts in a seeded shuffle that is never the correct order.
 */
export default function Rank({
  items, direction, onSubmit, onDraft, locked, correctOrder, seed,
}: { items: Option[]; direction: string; onSubmit: (order: string[]) => void; onDraft?: (order: string[]) => void; locked: boolean; correctOrder: string[]; seed: string }) {
  const initial = useMemo(() => shuffleRank(items, correctOrder, seed).map((i) => i.id), [items, correctOrder, seed]);
  const [order, setOrder] = useState(initial);
  // Only a reordering the student actually made counts as a draft (never the initial shuffle).
  useDraft(order.join() !== initial.join(), () => onDraft?.(order), [order]);
  const [dragId, setDragId] = useState<string | null>(null);
  const rows = useRef<Map<string, HTMLLIElement>>(new Map());
  const byId = new Map(items.map((i) => [i.id, i]));
  const move = (i: number, d: -1 | 1) => setOrder((o) => {
    const j = i + d;
    if (j < 0 || j >= o.length) return o;
    const n = o.slice(); [n[i], n[j]] = [n[j], n[i]]; return n;
  });
  // Window-level listeners during a drag: robust to React moving the dragged node (which drops pointer capture).
  useEffect(() => {
    if (dragId === null) return;
    const id = dragId;
    const onMove = (e: PointerEvent) => dragMove(id, e.clientY);
    const end = () => setDragId(null);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
    };
  }, [dragId]);
  function dragMove(id: string, clientY: number) {
    setOrder((o) => {
      // Target index = number of other rows whose vertical midpoint is above the pointer.
      const others = o.filter((x) => x !== id);
      let target = 0;
      for (const x of others) {
        const r = rows.current.get(x)?.getBoundingClientRect();
        if (r && clientY > r.top + r.height / 2) target++;
      }
      if (o.indexOf(id) === target) return o;
      const n = others.slice(); n.splice(target, 0, id); return n;
    });
  }
  return (
    <div>
      <p className="caption">Drag the handle (or use the arrows) to order the items: <strong className="rank-dir">{direction}</strong> at the top.</p>
      <ol className="rank-list">
        {order.map((id, i) => {
          const o = byId.get(id)!;
          return (
            <li key={id} data-rank-item={id} ref={(el) => { if (el) rows.current.set(id, el); else rows.current.delete(id); }}
              className={`rank-item${dragId === id ? ' dragging' : ''}`}>
              <button
                type="button" data-drag-handle={id} aria-label={`Drag ${id} to reorder`} disabled={locked}
                className="btn btn-icon btn-ghost rank-handle"
                onPointerDown={(e) => { if (locked) return; e.preventDefault(); setDragId(id); }}
              >{'\u2630'}</button>
              <span className="rank-pos num">{i + 1}</span>
              <div className="rank-body">
                {o.smiles && <div className="rank-mol"><SmilesView smiles={o.smiles} width={220} height={110} /></div>}
                {o.text && <div className="rank-text">{o.text}</div>}
              </div>
              <div className="rank-moves">
                <button className="btn btn-ghost rank-move" disabled={locked || i === 0} onClick={() => move(i, -1)} aria-label={`Move ${id} up`}>{'▲'}</button>
                <button className="btn btn-ghost rank-move" disabled={locked || i === order.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${id} down`}>{'▼'}</button>
              </div>
            </li>
          );
        })}
      </ol>
      <p className="submit-row"><button className="btn btn-primary" disabled={locked} onClick={() => onSubmit(order)}>Submit</button></p>
    </div>
  );
}
