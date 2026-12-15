import { describe, it, expect } from 'vitest';
import { getRDKit } from '../engine/rdkit';
import { renderMol } from './molsvg';
import { glyphBoxes, bondSegments, lonePairDotsOf } from './drawcheck';

describe('drawcheck parses the RDKit SVG it is given', () => {
  // Guards against an RDKit upgrade changing class names / path format and every check passing vacuously.
  it('finds glyphs, bond strokes and lone-pair dots for bromoethane', async () => {
    const rd = await getRDKit();
    const r = renderMol(rd, '[CH3:1][CH2:2][Br:3]', { width: 360, height: 260, lonePairs: true });
    const g = glyphBoxes(r.svg);
    expect(g.size).toBe(2); // CH3 and Br
    expect([...g.values()].flat().length).toBeGreaterThanOrEqual(4);
    const segs = bondSegments(r.svg);
    expect(segs.length).toBeGreaterThanOrEqual(2);
    expect(new Set(segs.map((s) => `${s.a}-${s.b}`)).size).toBe(2);
    expect(lonePairDotsOf(r.svg)).toHaveLength(6);
  });
});
