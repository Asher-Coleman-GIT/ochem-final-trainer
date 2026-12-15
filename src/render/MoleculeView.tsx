import type { ReactNode } from 'react';
import type { RenderedMol } from './molsvg';

/**
 * RDKit SVG scaled to the container width, with an optional overlay (e.g. ArrowLayer) that shares the
 * same viewBox so overlay coordinates equal RDKit pixel coordinates. `maxScale` caps the enlargement
 * (×drawing size) and `maxVh` the height as a share of the viewport, so a large canvas still fits on screen.
 */
export default function MoleculeView({ mol, children, maxScale = 1.25, maxVh }: { mol: RenderedMol; children?: ReactNode; maxScale?: number; maxVh?: number }) {
  // Make RDKit's fixed-size svg responsive.
  const svg = mol.svg.replace(/width='[\d.]+px' height='[\d.]+px'/, "width='100%' height='100%'");
  const capW = `${Math.round(mol.width * maxScale)}px`;
  const maxWidth = maxVh ? `min(${capW}, calc(${maxVh}vh * ${(mol.width / mol.height).toFixed(4)}))` : capW;
  return (
    <div className="molecule-view" style={{ maxWidth, aspectRatio: `${mol.width} / ${mol.height}` }}>
      <div className="molecule-svg" dangerouslySetInnerHTML={{ __html: svg }} />
      {children}
    </div>
  );
}
