/**
 * Curved arrows over all content: every arrow set that can be shown on a mechanism step — the key
 * (reveal / KeyView), each accepted alternate, each alternative path's arrows, and the hint prefixes
 * ("Show next arrow" k times) — drawn by the real renderer and arrowGeometries, at the laptop (row 20)
 * and phone (rowMaxForWidth(360) = 8) layouts, plus KeyView's 300×200 branch canvases. Checks
 * (arrowcheck.ts): the arrowhead is nearest its intended target and points into it (a heterolysis head
 * along its bond, the shaft entering the head's base, no folded hook or S-shape;
 * a ring-bond heterolysis arc outside its 3-/4-membered ring, its head nearer its atom than any other bond,
 * its tail within 0.3 bond lengths of the breaking bond's middle), the tail nearest its intended source,
 * nothing is clipped by the viewBox; unrelated labels under a curve and confusing pairs (crossing curves,
 * heads together) are also failures. ARROW_REPORT=<file> writes the measurements as JSON.
 */
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { getRDKit } from '../engine/rdkit';
import { renderMol, type RenderedMol } from './molsvg';
import { ROW_MAX_W, rowMaxForWidth } from './layout';
import { arrowGeometries } from './interaction';
import { checkArrow, meanBondPx, pairProblem, HEAD_ANGLE_MAX, BOND_APPROACH_MAX, SHAFT_OFFSET_MAX, TURN_MAX, TAIL_MID_MAX } from './arrowcheck';
import { glyphBoxes } from './drawcheck';
import { arrowKey } from '../engine/grade-mechanism';
import type { Arrow, MechanismProblem, Problem, Step } from '../engine/types';

const dir = path.resolve(__dirname, '../../content');
const problems = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort()
  .flatMap((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) as Problem[])
  .filter((p): p is MechanismProblem => p.type === 'mechanism');

interface Shown { key: string; smiles: string; arrows: Arrow[]; canvas: { w: number; h: number; rows: number[] } }

const PLAYER = { w: 360, h: 260, rows: [ROW_MAX_W, rowMaxForWidth(360)] };
const BRANCH = { w: 300, h: 200, rows: [ROW_MAX_W] };

/** Every (structure, arrow set) pair the app can draw for a problem. */
function shown(p: MechanismProblem): Shown[] {
  const out: Shown[] = [];
  const add = (s: Step, where: string, canvas: Shown['canvas'], hints: boolean) => {
    if (!s.arrows.length) return;
    out.push({ key: `${where} key`, smiles: s.smiles, arrows: s.arrows, canvas });
    (s.alternates ?? []).forEach((alt, k) => out.push({ key: `${where} alt${k}`, smiles: s.smiles, arrows: alt, canvas }));
    if (hints) for (let k = 1; k < s.arrows.length; k++) out.push({ key: `${where} hint${k}`, smiles: s.smiles, arrows: s.arrows.slice(0, k), canvas });
  };
  p.steps.forEach((s, i) => {
    add(s, `${p.id} step${i + 1}`, PLAYER, true);
    (s.branches ?? []).forEach((b, k) => {
      out.push({ key: `${p.id} step${i + 1} branch${k}`, smiles: s.smiles, arrows: b.arrows, canvas: { ...PLAYER, rows: [...PLAYER.rows] } });
      out.push({ key: `${p.id} step${i + 1} branch${k} (key view)`, smiles: s.smiles, arrows: b.arrows, canvas: BRANCH });
      // after taking a branch the player continues on its steps (with hints); KeyView draws them at 300×200
      b.steps.forEach((bs, j) => {
        add(bs, `${p.id} step${i + 1} branch${k}.${j + 2}`, PLAYER, true);
        add(bs, `${p.id} step${i + 1} branch${k}.${j + 2} (key view)`, BRANCH, false);
      });
    });
  });
  return out;
}

/**
 * Known exceptions: "<problem> step<n> <set> row<r>|<arrowKey>|<check>" → reason. Keep this short; each
 * entry must still fail (stale entries fail the test).
 */
const MCPBA = 'mCPBA "butterfly" on the phone: the 8-bond row stacks the alkene above the peracid (side by side would need < 36 px bonds), so the two long arrows between them must cross the peracid ring arrows / graze the ester O label; every head and tail is on its target';
const EXCEPTIONS: Record<string, string> = {
  'final-alkenes-mcpba-cis-mech step1 key row8|bond:20,21>new_bond:2,20|label': MCPBA,
  'final-alkenes-mcpba-trans-mech step1 key row8|bond:20,21>new_bond:2,20|label': MCPBA,
  'final-alkenes-mcpba-cis-mech step1 key row8|bond:2,3>new_bond:3,20|bond:23,24>new_bond:21,24|pair': MCPBA,
  'final-alkenes-mcpba-cis-mech step1 hint3 row8|bond:2,3>new_bond:3,20|bond:23,24>new_bond:21,24|pair': MCPBA,
  'final-alkenes-mcpba-trans-mech step1 key row8|bond:2,3>new_bond:3,20|bond:23,24>new_bond:21,24|pair': MCPBA,
  'final-alkenes-mcpba-trans-mech step1 hint3 row8|bond:2,3>new_bond:3,20|bond:23,24>new_bond:21,24|pair': MCPBA,
};

export interface ArrowRow {
  key: string; row: number; arrow: string; endDist: number; headOk: boolean; headNearest?: string;
  tailOk: boolean; tailNearest?: string; clipPx: number; overLabels: string[]; headAngle: number; bondApproach: number; shaftOffset: number; turn: number; inflection: boolean; ringInside: boolean; headNearBond?: string; tailMidOffset: number;
}

describe('curved arrows over all content', () => {
  it('every head nearest its target, head pointing into its target, every tail nearest its source, nothing clipped, no label under a curve, no confusing pairs', async () => {
    const rd = await getRDKit();
    const rows: ArrowRow[] = [];
    const pairs: { key: string; row: number; a: string; b: string; problem: string }[] = [];
    const cache = new Map<string, RenderedMol>();
    for (const p of problems) {
      for (const s of shown(p)) {
        for (const row of s.canvas.rows) {
          const ck = `${s.smiles}|${s.canvas.w}|${s.canvas.h}|${row}`;
          let mol = cache.get(ck);
          if (!mol) {
            mol = renderMol(rd, s.smiles, { width: s.canvas.w, height: s.canvas.h, lonePairs: true, autoSize: true, maxRowWidth: row });
            cache.set(ck, mol);
          }
          const L = meanBondPx(mol);
          const labels = glyphBoxes(mol.svg);
          const geoms = arrowGeometries(s.arrows, mol).map((g) => g!);
          s.arrows.forEach((a, i) => {
            const c = checkArrow(mol!, a, geoms[i], L, labels);
            rows.push({ key: s.key, row, arrow: arrowKey(a), ...c });
          });
          for (let i = 0; i < s.arrows.length; i++) for (let j = i + 1; j < s.arrows.length; j++) {
            const pr = pairProblem(mol, s.arrows[i], geoms[i], s.arrows[j], geoms[j], L);
            if (pr) pairs.push({ key: s.key, row, a: arrowKey(s.arrows[i]), b: arrowKey(s.arrows[j]), problem: pr });
          }
        }
      }
    }
    if (process.env.ARROW_REPORT) fs.writeFileSync(process.env.ARROW_REPORT, JSON.stringify({ rows, pairs }, null, 1));
    expect(rows.length).toBeGreaterThan(500);
    const failing = new Map<string, string>();
    for (const r of rows) {
      const id = `${r.key} row${r.row}|${r.arrow}`;
      if (!r.headOk) failing.set(`${id}|head`, `head nearest ${r.headNearest} (${r.endDist.toFixed(2)} bonds from target)`);
      if (r.headAngle > HEAD_ANGLE_MAX) failing.set(`${id}|dir`, `head points ${r.headAngle.toFixed(0)}° off its target`);
      if (r.bondApproach > BOND_APPROACH_MAX) failing.set(`${id}|approach`, `heterolysis head comes in ${r.bondApproach.toFixed(0)}° off the bond`);
      if (r.shaftOffset > SHAFT_OFFSET_MAX) failing.set(`${id}|shaft`, `shaft enters the head ${r.shaftOffset.toFixed(1)} px off its axis`);
      if (r.turn > TURN_MAX) failing.set(`${id}|turn`, `curve folds back (turns ${r.turn.toFixed(0)}°)`);
      if (r.inflection) failing.set(`${id}|inflection`, 'S-shaped curve');
      if (r.ringInside) failing.set(`${id}|ring`, 'heterolysis arc inside a 3-/4-membered ring');
      if (r.headNearBond) failing.set(`${id}|headbond`, `heterolysis head nearer ${r.headNearBond} than its atom`);
      if (r.tailMidOffset > TAIL_MID_MAX) failing.set(`${id}|tailmid`, `heterolysis tail ${r.tailMidOffset.toFixed(2)} bonds from the breaking bond's middle`);
      if (!r.tailOk) failing.set(`${id}|tail`, `tail nearest ${r.tailNearest}`);
      if (r.clipPx > 0.5) failing.set(`${id}|clip`, `clipped by ${r.clipPx.toFixed(1)} px`);
      if (r.overLabels.length) failing.set(`${id}|label`, `passes over ${r.overLabels.join(', ')}`);
    }
    for (const q of pairs) failing.set(`${q.key} row${q.row}|${q.a}|${q.b}|pair`, q.problem);
    const fails = [...failing].filter(([k]) => !(k in EXCEPTIONS)).map(([k, v]) => `${k}: ${v}`);
    expect(fails.join('\n')).toBe('');
    // listed exceptions must still be real (remove them once they pass)
    expect(Object.keys(EXCEPTIONS).filter((k) => !failing.has(k))).toEqual([]);
  }, 600000);
});
