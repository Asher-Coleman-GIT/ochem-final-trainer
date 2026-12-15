import { useId, useMemo, type PointerEvent } from 'react';
import type { Arrow, ElectronSource } from '../engine/types';
import type { RenderedMol } from './molsvg';
import { arrowGeometries } from './interaction';

export type ArrowTone = 'user' | 'hint' | 'key';
// Design tokens (index.css): user = nitrogen blue, hint = sulfur (darkened for line contrast), key = chlorine green.
const COLORS: Record<ArrowTone, string> = { user: '#2B50C8', hint: '#B58600', key: '#23935A' };

/**
 * Transparent SVG overlay in the RDKit drawing's coordinate space. Draws curved arrows and the current
 * source selection, and reports taps converted to SVG pixel coordinates.
 */
export default function ArrowLayer({
  mol,
  arrows,
  selected,
  onTap,
}: {
  mol: RenderedMol;
  arrows: { arrow: Arrow; tone: ArrowTone }[];
  selected: ElectronSource | null;
  /** Omit for a read-only (non-interactive) overlay, e.g. an answer-key view. */
  /** x, y in drawing (viewBox) px; scale = drawing px per on-screen CSS px. */
  onTap?: (x: number, y: number, scale: number) => void;
}) {
  // Marker ids must be unique per instance: several layers can share one page (Exam results).
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const markerId = (t: ArrowTone) => `head-${t}-${uid}`;
  const handle = (e: PointerEvent<SVGSVGElement>) => {
    if (!onTap) return;
    const r = e.currentTarget.getBoundingClientRect();
    onTap(((e.clientX - r.left) * mol.width) / r.width, ((e.clientY - r.top) * mol.height) / r.height, mol.width / r.width);
  };
  const atom = (m: number) => mol.atoms.find((a) => a.map === m);
  // Laid out together (sides chosen so arrows don't cross); MechanismPlayer hit-tests the same geometry.
  // Memoized on the arrows' content, not the array: callers such as KeyView build a fresh array every render.
  const arrowsKey = JSON.stringify(arrows.map((a) => a.arrow));
  const geoms = useMemo(() => arrowGeometries(arrows.map((a) => a.arrow), mol), [arrowsKey, mol]);

  let selection = null;
  if (selected?.kind === 'lone_pair') {
    const a = atom(selected.atom);
    if (a) {
      const pts = a.lpPos.length ? a.lpPos : [a];
      selection = pts.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={a.lpPos.length ? 8 : 16} fill="rgba(43,80,200,0.18)" stroke="#2B50C8" strokeWidth={1.5} />);
    }
  } else if (selected?.kind === 'bond') {
    const a = atom(selected.atoms[0]);
    const b = atom(selected.atoms[1]);
    if (a && b) selection = <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="rgba(43,80,200,0.22)" strokeWidth={14} strokeLinecap="round" />;
  }

  return (
    <svg
      viewBox={`0 0 ${mol.width} ${mol.height}`}
      className="overlay-svg"
      style={{ cursor: onTap ? 'pointer' : 'default', pointerEvents: onTap ? 'auto' : 'none' }}
      onPointerUp={onTap ? handle : undefined}
      role={onTap ? 'application' : 'img'}
      aria-label={onTap ? 'Arrow-pushing canvas: tap a lone pair or bond, then where the electrons go' : 'Curved arrows'}
    >
      <defs>
        {(Object.keys(COLORS) as ArrowTone[]).map((t) => (
          <marker key={t} id={markerId(t)} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" fill={COLORS[t]} />
          </marker>
        ))}
      </defs>
      {/* invisible anchors: atom / bond-midpoint positions (used by browser tests and for debugging) */}
      {mol.atoms.map((a) => <circle key={`a${a.map}`} data-atom={a.map} cx={a.x} cy={a.y} r={0.5} fill="none" />)}
      {mol.bonds.map((b) => <circle key={`b${b.a}-${b.b}`} data-bond={`${b.a}-${b.b}`} cx={b.x} cy={b.y} r={0.5} fill="none" />)}
      {selection}
      {arrows.map(({ tone }, i) => {
        const g = geoms[i];
        return g && <path key={i} d={g.d} fill="none" stroke={COLORS[tone]} strokeWidth={2.2} markerEnd={`url(#${markerId(tone)})`} />;
      })}
    </svg>
  );
}
