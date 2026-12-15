import type { NewmanOption } from '../engine/types';
import { newmanAngles } from './geometry';

/**
 * Newman projection. Front carbon = the point where three bonds meet at the centre; back carbon = the
 * circle, with its three bonds starting at the circle edge.
 *
 * Position convention (binding for content; see render/geometry.ts newmanAngles):
 *   front[0] top, front[1] lower-right, front[2] lower-left (clockwise).
 *   Staggered (dihedralOffset 60): back[0] upper-right, back[1] bottom, back[2] upper-left;
 *     back[j] is anti to front[(j+2)%3] (front[0]/back[1], front[1]/back[2], front[2]/back[0]).
 *   Eclipsed (dihedralOffset 0): back[j] eclipses front[j]; drawn rotated a few degrees so it is visible.
 */
const CR = 34;      // back-carbon circle radius
// Staggered: all bonds/labels at one radius. Eclipsed: front bonds shorter and back bonds longer so the
// nearly-overlapping labels separate radially.
const DIMS = {
  60: { front: 62, back: 62, frontLabel: 82, backLabel: 82 },
  0: { front: 50, back: 72, frontLabel: 66, backLabel: 94 },
} as const;

const pt = (deg: number, d: number) => ({ x: d * Math.cos((deg * Math.PI) / 180), y: -d * Math.sin((deg * Math.PI) / 180) });

export default function NewmanSvg({ option, size = 200 }: { option: NewmanOption; size?: number }) {
  const { front, back } = newmanAngles(option.dihedralOffset);
  const d = DIMS[option.dihedralOffset];
  const half = 112;
  const label = (deg: number, dist: number, text: string, key: string, color: string) => {
    const p = pt(deg, dist);
    return (
      <text key={key} x={p.x} y={p.y} dy="0.35em" textAnchor="middle" fontSize={text.length > 4 ? 14 : 18} fontWeight={600} fill={color}>
        {text}
      </text>
    );
  };
  return (
    <svg className="drawing-svg" viewBox={`${-half} ${-half} ${2 * half} ${2 * half}`} width="100%" style={{ maxWidth: size, display: 'block', margin: '0 auto' }}
      role="img" aria-label={`Newman projection, ${option.dihedralOffset === 60 ? 'staggered' : 'eclipsed'}: front ${option.front.join(', ')}; back ${option.back.join(', ')}`}>
      {/* back carbon bonds first (behind the circle) */}
      {back.map((deg, j) => {
        const a = pt(deg, CR), b = pt(deg, d.back);
        return <line key={`b${j}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#4A5568" strokeWidth={2.2} />;
      })}
      <circle cx={0} cy={0} r={CR} fill="#fff" stroke="#1B2230" strokeWidth={2.2} />
      {front.map((deg, i) => {
        const b = pt(deg, d.front);
        return <line key={`f${i}`} x1={0} y1={0} x2={b.x} y2={b.y} stroke="#1B2230" strokeWidth={2.6} />;
      })}
      {back.map((deg, j) => label(deg, d.backLabel, option.back[j], `bl${j}`, '#4A5568'))}
      {front.map((deg, i) => label(deg, d.frontLabel, option.front[i], `fl${i}`, '#1B2230'))}
    </svg>
  );
}
