/**
 * Phone tap targets (CLAUDE.md §7): every mechanism step and click_atom structure in content/, laid out for
 * a 390 px phone (molecule shown in a 360 CSS px container, 844 px tall viewport), must keep atoms
 * >= 36 CSS px apart (hitTest's target is half the nearest-atom distance either side). A few single
 * molecules are wider than 360/36 bond lengths and can't reach that without scrolling; they are listed
 * in EXCEPTIONS with a reason and must still stay >= 30 CSS px (the minimum before row wrapping existed),
 * or, for a bond RDKit itself draws foreshortened, at its measured value.
 */
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { getRDKit } from '../engine/rdkit';
import { renderMol, type RenderedMol } from './molsvg';
import { rowMaxForWidth } from './layout';
import { ensureMapped } from '../modes/questions/SmilesView';
import type { Problem, Step } from '../engine/types';

const PHONE_CSS_W = 360;
const PHONE_VH = 844;

/** CSS px per drawing px, as MoleculeView sizes it: min(container, width × maxScale, maxVh share of the viewport). */
function cssScale(mol: RenderedMol, maxScale: number, maxVh?: number): number {
  let shown = Math.min(PHONE_CSS_W, mol.width * maxScale);
  if (maxVh) shown = Math.min(shown, (maxVh / 100) * PHONE_VH * (mol.width / mol.height));
  return shown / mol.width;
}

function nearest(mol: RenderedMol): number {
  let mn = Infinity;
  const a = mol.atoms;
  for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) mn = Math.min(mn, Math.hypot(a[i].x - a[j].x, a[i].y - a[j].y));
  return mn;
}

const problems: Problem[] = fs
  .readdirSync(path.resolve(__dirname, '../../content'))
  .filter((f) => f.endsWith('.json'))
  .sort()
  .flatMap((f) => JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../content', f), 'utf8')) as Problem[]);

function allSteps(steps: Step[]): Step[] {
  return steps.flatMap((s) => [s, ...(s.branches ?? []).flatMap((b) => b.steps)]);
}

const WIDE = 'one molecule wider than 360/36 − 1.6 ≈ 8.4 bond lengths: wrapping cannot help, so bonds stay ~30–35 CSS px';
const SHORT = "RDKit draws a bridged/crowded bond foreshortened (pre-existing; unchanged by row layout)";
/**
 * Key → [reason, floor in CSS px]. Keys are problem ids, with "#k" (k-th distinct step, branches included)
 * for mechanisms. The floor is 30 (the minimum before row wrapping) except for foreshortened bonds, whose
 * floor is their measured value (identical before this layout change).
 */
const EXCEPTIONS: Record<string, [string, number]> = {
  'q3key-p2-q2b#0': [`Δ9-THC + H–A: ${WIDE}`, 30],
  'q3key-p2-q2b#1': [`Δ9-THC cation: ${WIDE}`, 30],
  'q3key-p2-q2b#2': [`Δ8-THC: ${WIDE}`, 30],
  'q3key-p3-q3b#0': [`C9-bromo THC: ${WIDE}`, 30],
  'q3key-p3-q3b#1': [`C9-bromo THC phenoxide: ${WIDE}`, 30],
  'q3key-p3-q3b#2': [`Δ9-THC: ${WIDE}`, 30],
  'q3key-p2-q2a#2': [`CBD → THC cyclization: ${WIDE}`, 30],
  'q3key-p2-q2a#3': [`Δ9-THC: ${WIDE}`, 30],
  'final-alcohols-e2-hofmann-mech#0': [`tosylate: ${WIDE}`, 30],
  'final-alcohols-tscl-mech#2': [`tosylate + pyridinium: ${WIDE}`, 30],
  'pq3-p9-q6-1#1': [`allylic tosylate: ${WIDE}`, 30],
  'q3key-p5-q5c#2': [`α-pinene bicycle: ${WIDE}`, 30],
  'q3key-p5-q5c#3': [`bornane bicycle: ${WIDE}`, 30],
  'q3key-p5-q5c#0': [`α-pinene: the gem-dimethyl bridge C6–C9 bond. ${SHORT}`, 18],
  'q3key-p5-q5c#1': [`bromonium of α-pinene: the C6–C10 bridge bond. ${SHORT}`, 18],
  'q3key-p2-q2a#0': [`CBD: the C20–C22 bond. ${SHORT}`, 23],
  'q3key-p2-q2a#1': [`CBD cation: same bond. ${SHORT}`, 23],
  'q2key-p3-q1-acidh': [`warfarin with explicit H: the side-chain C=O. ${SHORT}`, 21],
};

describe('phone tap targets (360 CSS px)', () => {
  it('every mechanism step and click_atom structure keeps atoms >= 36 CSS px apart', async () => {
    const rd = await getRDKit();
    const rowMax = rowMaxForWidth(PHONE_CSS_W);
    const results: { key: string; css: number }[] = [];
    for (const p of problems) {
      if (p.type === 'mechanism') {
        // MechanismPlayer: 360×260 canvas, autoSize, MoleculeView maxScale 1.8, maxVh 55.
        const seen = new Set<string>();
        allSteps(p.steps).forEach((s, i) => {
          if (seen.has(s.smiles)) return;
          seen.add(s.smiles);
          const mol = renderMol(rd, s.smiles, { width: 360, height: 260, lonePairs: true, autoSize: true, maxRowWidth: rowMax });
          results.push({ key: `${p.id}#${i}`, css: nearest(mol) * cssScale(mol, 1.8, 55) });
        });
      } else if (p.type === 'click_atom') {
        // ClickAtom → SmilesView: 360×260, autoSize, MoleculeView default maxScale 1.25.
        const mol = renderMol(rd, ensureMapped(rd, p.smiles), { width: 360, height: 260, lonePairs: false, autoSize: true, maxRowWidth: rowMax });
        results.push({ key: p.id, css: nearest(mol) * cssScale(mol, 1.25) });
      }
    }
    expect(results.length).toBeGreaterThan(200);
    const small = results.filter((r) => r.css < 36 && !(r.key in EXCEPTIONS));
    const belowFloor = results.filter((r) => r.css < (EXCEPTIONS[r.key]?.[1] ?? 30));
    const fmt = (rs: typeof results) => rs.map((r) => `${r.key} ${r.css.toFixed(1)}`).join('\n');
    if (process.env.PHONE_REPORT) console.log(fmt([...results].sort((a, b) => a.css - b.css).slice(0, 40)));
    expect(fmt(small)).toBe('');
    expect(fmt(belowFloor)).toBe('');
    // listed exceptions must still be real (remove them once they pass)
    const stale = Object.keys(EXCEPTIONS).filter((k) => (results.find((r) => r.key === k)?.css ?? 99) >= 36);
    expect(stale).toEqual([]);
  }, 300000);
});
