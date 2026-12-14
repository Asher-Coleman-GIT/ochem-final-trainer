import { useState } from 'react';
import type { Option } from '../../engine/types';
import SmilesView, { btn } from './SmilesView';

/** Reorder with up/down buttons (reliable on phones; no drag library). Initial order = items as given. */
export default function Rank({
  items, direction, onSubmit, locked,
}: { items: Option[]; direction: string; onSubmit: (order: string[]) => void; locked: boolean }) {
  const [order, setOrder] = useState(() => items.map((i) => i.id));
  const byId = new Map(items.map((i) => [i.id, i]));
  const move = (i: number, d: -1 | 1) => setOrder((o) => {
    const j = i + d;
    if (j < 0 || j >= o.length) return o;
    const n = o.slice(); [n[i], n[j]] = [n[j], n[i]]; return n;
  });
  return (
    <div>
      <p style={{ color: '#555', margin: '4px 0' }}>Order the items: <strong>{direction}</strong> at the top.</p>
      <ol style={{ listStyle: 'none', padding: 0, display: 'grid', gap: 6 }}>
        {order.map((id, i) => {
          const o = byId.get(id)!;
          return (
            <li key={id} data-rank-item={id} style={{ display: 'flex', alignItems: 'center', gap: 8, border: '1px solid #aaa', borderRadius: 8, padding: 4 }}>
              <span style={{ width: 24, textAlign: 'center', fontWeight: 600 }}>{i + 1}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                {o.smiles && <SmilesView smiles={o.smiles} width={220} height={110} />}
                {o.text && <div>{o.text}</div>}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <button style={{ ...btn, minHeight: 36, padding: '2px 10px' }} disabled={locked || i === 0} onClick={() => move(i, -1)} aria-label={`Move ${id} up`}>{'▲'}</button>
                <button style={{ ...btn, minHeight: 36, padding: '2px 10px' }} disabled={locked || i === order.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${id} down`}>{'▼'}</button>
              </div>
            </li>
          );
        })}
      </ol>
      <p><button style={btn} disabled={locked} onClick={() => onSubmit(order)}>Submit</button></p>
    </div>
  );
}
