import type { ChairPos } from '../engine/types';
import { chairGeometry, CHAIR_POSITIONS } from './geometry';

/**
 * Chair-cyclohexane drawing with 12 labeled tap targets (one axial + one equatorial per carbon).
 *
 * Numbering/geometry convention (full statement in render/geometry.ts):
 *   Both chairs: C1 = right-hand tip carbon, numbering clockwise as drawn; axial bonds vertical.
 *   flipped=false (chair A): C1 tip points UP; axial up on C1/C3/C5, down on C2/C4/C6.
 *   flipped=true  (chair B, ring-flipped): every pucker inverts, so B is drawn as the textbook "other
 *   chair" (x-mirror of A): C1 tip is the low foot (DOWN carbon); axial up on C2/C4/C6.
 *
 * Ring flip: each substituent stays on its carbon and on its face (up stays up) but swaps ax <-> eq,
 * e.g. "1ax" (up) in chair A is "1eq" in chair B (still up, since C1 is a down carbon in B). Content
 * must satisfy chairB === ringFlip(chairA) (engine/grade.ts); the content validator checks it.
 */
const SCALE = 105, BOND = 50, PAD = 22;
const HIT_R = 19; // 38 px diameter at 1:1 scale (the SVG renders at ~1:1 on a 390 px phone)

function layout(flipped: boolean) {
  const G = chairGeometry(SCALE, BOND, flipped);
  const xs = G.flatMap((c) => [c.x, c.ax.x, c.eq.x]);
  const ys = G.flatMap((c) => [c.y, c.ax.y, c.eq.y]);
  const minX = Math.min(...xs) - PAD, minY = Math.min(...ys) - PAD;
  const W = Math.max(...xs) + PAD - minX, H = Math.max(...ys) + PAD - minY;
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
  return { G, minX, minY, W, H, CLABEL };
}
const LAYOUTS = { A: layout(false), B: layout(true) };

export default function ChairSvg({
  placements, onPick, highlight, title, flipped = false,
}: {
  /** true = draw the ring-flipped chair (chair B); see header. */
  flipped?: boolean;
  placements: Partial<Record<ChairPos, string>>;
  onPick?: (pos: ChairPos) => void;
  highlight?: Partial<Record<ChairPos, 'ok' | 'bad'>>;
  title?: string;
}) {
  const { G, minX, minY, W, H, CLABEL } = flipped ? LAYOUTS.B : LAYOUTS.A;
  return (
    <svg className="drawing-svg" viewBox={`${minX} ${minY} ${W} ${H}`} width="100%" style={{ maxWidth: W, display: 'block', margin: '0 auto', touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }}
      role="group" aria-label={title ?? 'chair cyclohexane'}>
      {/* ring */}
      <polygon points={G.map((c) => `${c.x},${c.y}`).join(' ')} fill="none" stroke="#1B2230" strokeWidth={2.5} strokeLinejoin="round" />
      {G.map((c, i) => {
        const p = CLABEL[i];
        return <text key={`n${c.n}`} x={p.x} y={p.y} dy="0.35em" fontSize={11} fill="#5E6778" textAnchor="middle" pointerEvents="none">C{c.n}</text>;
      })}
      {CHAIR_POSITIONS.map((pos) => {
        const c = G[Number(pos[0]) - 1];
        const end = pos.endsWith('ax') ? c.ax : c.eq;
        const label = placements[pos];
        const hl = highlight?.[pos];
        const stroke = hl === 'ok' ? '#23935A' : hl === 'bad' ? '#D23240' : label ? '#2B50C8' : '#A3ACBA';
        return (
          <g key={pos} data-pos={pos} onClick={onPick ? () => onPick(pos) : undefined}
            style={{ cursor: onPick ? 'pointer' : 'default' }} role={onPick ? 'button' : undefined}
            aria-label={`C${pos[0]} ${pos.endsWith('ax') ? 'axial' : 'equatorial'}${label ? `: ${label}` : ''}`}>
            <line x1={c.x} y1={c.y} x2={end.x} y2={end.y} stroke="#1B2230" strokeWidth={1.8} />
            <circle cx={end.x} cy={end.y} r={HIT_R} fill={hl === 'ok' ? '#E5F2EB' : hl === 'bad' ? '#FAE6E8' : label ? '#E6EAF8' : '#fff'} fillOpacity={label ? 1 : 0.7}
              stroke={stroke} strokeWidth={label || hl ? 2 : 1} strokeDasharray={label ? undefined : '3 3'} />
            <text x={end.x} y={end.y} dy="0.35em" textAnchor="middle" pointerEvents="none"
              fontSize={label ? (label.length > 3 ? 10 : 13) : 10} fontWeight={label ? 700 : 400} fill={label ? '#1B2230' : '#7A8394'}>
              {label ?? pos}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
