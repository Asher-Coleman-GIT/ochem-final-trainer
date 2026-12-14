import type { ChairPos } from '../engine/types';
import { chairGeometry, CHAIR_POSITIONS } from './geometry';

/**
 * Fixed chair-cyclohexane template with 12 labeled tap targets (one axial + one equatorial per carbon).
 *
 * Numbering/geometry convention (see render/geometry.ts for the full statement):
 *   C1 = right-hand end carbon, pointing UP; numbering clockwise as drawn (C2 front-right, C3 front-left,
 *   C4 left end, C5 back-left, C6 back-right). Axial bonds are vertical: up on C1/C3/C5, down on C2/C4/C6.
 *
 * Ring flip: the flipped chair (chair B in a ChairProblem) is drawn with this SAME template and the
 * SAME numbering. A ring flip keeps each substituent on its carbon and face but swaps ax <-> eq, so a
 * group at "1ax" (up) in chair A sits at "1eq" in chair B. Content must satisfy
 * chairB === ringFlip(chairA) (engine/grade.ts); the content validator checks it.
 */
const SCALE = 100, BOND = 56, PAD = 22;
const G = chairGeometry(SCALE, BOND);
const xs = G.flatMap((c) => [c.x, c.ax.x, c.eq.x]);
const ys = G.flatMap((c) => [c.y, c.ax.y, c.eq.y]);
const minX = Math.min(...xs) - PAD, minY = Math.min(...ys) - PAD;
const W = Math.max(...xs) + PAD - minX, H = Math.max(...ys) + PAD - minY;
const HIT_R = 19; // 38 px diameter at 1:1 scale (the SVG renders at ~1:1 on a 390 px phone)
/** Carbon-number label: placed in the middle of the widest angular gap between the carbon's four bonds. */
const CLABEL = G.map((c, i) => {
  const angs = [G[(i + 1) % 6], G[(i + 5) % 6], c.ax, c.eq].map((q) => Math.atan2(q.y - c.y, q.x - c.x)).sort((x, y) => x - y);
  let best = 0, mid = 0;
  angs.forEach((t, k) => {
    const next = k === angs.length - 1 ? angs[0] + 2 * Math.PI : angs[k + 1];
    if (next - t > best) { best = next - t; mid = (t + next) / 2; }
  });
  return { x: c.x + Math.cos(mid) * 15, y: c.y + Math.sin(mid) * 15 };
});

export default function ChairSvg({
  placements, onPick, highlight, title,
}: {
  placements: Partial<Record<ChairPos, string>>;
  onPick?: (pos: ChairPos) => void;
  highlight?: Partial<Record<ChairPos, 'ok' | 'bad'>>;
  title?: string;
}) {
  return (
    <svg viewBox={`${minX} ${minY} ${W} ${H}`} width="100%" style={{ maxWidth: W, display: 'block', margin: '0 auto', touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }}
      role="group" aria-label={title ?? 'chair cyclohexane'}>
      {/* ring */}
      <polygon points={G.map((c) => `${c.x},${c.y}`).join(' ')} fill="none" stroke="#111" strokeWidth={2.5} strokeLinejoin="round" />
      {G.map((c, i) => {
        const p = CLABEL[i];
        return <text key={`n${c.n}`} x={p.x} y={p.y} dy="0.35em" fontSize={11} fill="#6b7280" textAnchor="middle" pointerEvents="none">C{c.n}</text>;
      })}
      {CHAIR_POSITIONS.map((pos) => {
        const c = G[Number(pos[0]) - 1];
        const end = pos.endsWith('ax') ? c.ax : c.eq;
        const label = placements[pos];
        const hl = highlight?.[pos];
        const stroke = hl === 'ok' ? '#16a34a' : hl === 'bad' ? '#dc2626' : label ? '#2563eb' : '#9ca3af';
        return (
          <g key={pos} data-pos={pos} onClick={onPick ? () => onPick(pos) : undefined}
            style={{ cursor: onPick ? 'pointer' : 'default' }} role={onPick ? 'button' : undefined}
            aria-label={`C${pos[0]} ${pos.endsWith('ax') ? 'axial' : 'equatorial'}${label ? `: ${label}` : ''}`}>
            <line x1={c.x} y1={c.y} x2={end.x} y2={end.y} stroke="#111" strokeWidth={1.8} />
            <circle cx={end.x} cy={end.y} r={HIT_R} fill={label ? '#eff6ff' : '#fff'} fillOpacity={label ? 1 : 0.7}
              stroke={stroke} strokeWidth={label || hl ? 2 : 1} strokeDasharray={label ? undefined : '3 3'} />
            <text x={end.x} y={end.y} dy="0.35em" textAnchor="middle" pointerEvents="none"
              fontSize={label ? (label.length > 3 ? 10 : 13) : 10} fontWeight={label ? 700 : 400} fill={label ? '#111' : '#9ca3af'}>
              {label ?? pos}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
