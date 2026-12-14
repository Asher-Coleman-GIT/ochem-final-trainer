import type { ReactNode } from 'react';
import type { RenderedMol } from './molsvg';

/**
 * RDKit SVG scaled to the container width, with an optional overlay (e.g. ArrowLayer) that shares the
 * same viewBox so overlay coordinates equal RDKit pixel coordinates.
 */
export default function MoleculeView({ mol, children }: { mol: RenderedMol; children?: ReactNode }) {
  // Make RDKit's fixed-size svg responsive.
  const svg = mol.svg.replace(/width='[\d.]+px' height='[\d.]+px'/, "width='100%' height='100%'");
  return (
    <div
      className="molecule-view"
      style={{ position: 'relative', width: '100%', maxWidth: mol.width * 1.6, aspectRatio: `${mol.width} / ${mol.height}`, margin: '0 auto' }}
    >
      <div style={{ position: 'absolute', inset: 0 }} dangerouslySetInnerHTML={{ __html: svg }} />
      {children}
    </div>
  );
}
