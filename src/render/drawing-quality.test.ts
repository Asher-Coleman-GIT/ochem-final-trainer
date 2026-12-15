/**
 * Drawing quality over all content: every mechanism step (lone pairs on, as MechanismPlayer and KeyView
 * draw them) and every other structure (options, click_atom, reactants, …), at the phone (8) and laptop
 * (ROW_MAX_W) fragment-row widths. Checks (drawcheck.ts):
 *  - no lone-pair dot on any atom label glyph or bond stroke;
 *  - no two atom labels overlapping, or stacked closer than LABEL_CROWD bond lengths (α-pinene's CH3s);
 *  - no label crossed by a bond that is not its own, and no bond leaving through its atom's own H ("NH⁺");
 *  - no stray "C" label: RDKit labels a two-bond carbon only when its bonds are near-linear, which for a
 *    carbon without a triple bond or cumulated double bonds means the layout bent a chain open.
 */
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { getRDKit } from '../engine/rdkit';
import { renderMol } from './molsvg';
import { drawingProblems, glyphBoxes } from './drawcheck';
import { ROW_MAX_W } from './layout';
import { ensureMapped } from '../modes/questions/SmilesView';
import type { Problem, Step } from '../engine/types';
import { isProblemFile } from '../engine/content-files';

const dir = path.resolve(__dirname, '../../content');
const problems: Problem[] = fs.readdirSync(dir).filter(isProblemFile).sort()
  .flatMap((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) as Problem[]);

const allSteps = (steps: Step[]): Step[] => steps.flatMap((s) => [s, ...(s.branches ?? []).flatMap((b) => allSteps(b.steps))]);

/** Every structure in a problem: mechanism steps (with lone pairs) and any other SMILES field. */
function structures(p: Problem): { key: string; smiles: string; lonePairs: boolean }[] {
  const out: { key: string; smiles: string; lonePairs: boolean }[] = [];
  if (p.type === 'mechanism') {
    const seen = new Set<string>();
    allSteps(p.steps).forEach((s, i) => {
      if (!seen.has(s.smiles)) { seen.add(s.smiles); out.push({ key: `${p.id}#${i}`, smiles: s.smiles, lonePairs: true }); }
    });
  }
  const walk = (o: unknown, at: string) => {
    if (!o || typeof o !== 'object') return;
    for (const [k, v] of Object.entries(o)) {
      if (k === 'steps') continue;
      if (typeof v === 'string' && ['smiles', 'reactant', 'start', 'target', 'product'].includes(k)) out.push({ key: `${p.id}${at}.${k}`, smiles: v, lonePairs: false });
      else if (k === 'smiles' && Array.isArray(v)) v.forEach((s, i) => out.push({ key: `${p.id}.smiles[${i}]`, smiles: String(s), lonePairs: false }));
      else walk(v, `${at}.${k}`);
    }
  };
  walk(p, '');
  return out;
}


describe('drawing quality over all content', () => {
  it('no lone pair on a label or bond, no overlapping labels, no label under a foreign bond, no stray C', async () => {
    const rd = await getRDKit();
    const bad: string[] = [];
    let n = 0;
    for (const p of problems) {
      for (const s of structures(p)) {
        for (const rowMax of [8, ROW_MAX_W]) {
          const mol = renderMol(rd, ensureMapped(rd, s.smiles), { width: 360, height: 260, lonePairs: s.lonePairs, autoSize: true, maxRowWidth: rowMax });
          n++;
          const lens = mol.bonds.map((b) => {
            const p = mol.atoms.find((a) => a.map === b.a)!;
            const q = mol.atoms.find((a) => a.map === b.b)!;
            return Math.hypot(p.x - q.x, p.y - q.y);
          });
          const bondPx = lens.length ? lens.reduce((x, y) => x + y, 0) / lens.length : undefined;
          const d = drawingProblems(mol.svg, 0.5, bondPx, mol.atoms);
          const glyphs = glyphBoxes(mol.svg);
          const strayC = mol.atoms.filter((a, i) => {
            if (a.symbol !== 'C' || a.charge !== 0 || !glyphs.has(i)) return false;
            const bs = mol.bonds.filter((b) => b.a === a.map || b.b === a.map);
            return bs.length >= 2 && !bs.some((b) => b.order === 3) && bs.filter((b) => b.order === 2).length < 2;
          }).length;
          const issues = { ...d, strayC };
          const list = Object.entries(issues).filter(([, v]) => v > 0);
          if (list.length) bad.push(`${s.key} (row ${rowMax}): ${list.map(([k, v]) => `${k}=${v}`).join(' ')}`);
        }
      }
    }
    expect(n).toBeGreaterThan(1000);
    expect(bad.join('\n')).toBe('');
  }, 300000);
});
