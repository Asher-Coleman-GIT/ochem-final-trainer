import type { Problem } from '../engine/types';
import { isEligible, type Flag } from './store';

export const EXAM_RULES = { minPts: 100, maxPts: 150, minGroups: 5, maxGroups: 8, minMech: 0.25, maxMech: 0.4 };

interface Group { key: string; problems: Problem[]; pts: number; mech: number; order: number; families: string[] }

/**
 * Printed order of a part within its group: explicit `part`, else page / question / part letter / rest
 * parsed from `source` ("Quiz_3_Key p3 Q3a", "Quizzaam_3_Practice p7-8 Q5b", "Quiz_2_KEY p4 Q1a (why)",
 * "… p9 Q6 step 2"). Unparseable sources keep bank order (the sort is stable).
 */
export function comparePartOrder(a: Problem, b: Problem): number {
  const key = (p: Problem) => {
    const m = /\bp(\d+)(?:-\d+)?\s+Q(\d+)([a-z]?)(?![a-z])(.*)$/i.exec(p.source ?? '');
    return {
      part: p.part ?? Infinity,
      page: m ? Number(m[1]) : Infinity,
      q: m ? Number(m[2]) : Infinity,
      letter: m ? m[3].toLowerCase() : '',
      rest: m ? m[4].trim() : '',
    };
  };
  const x = key(a);
  const y = key(b);
  if (x.part !== y.part) return x.part < y.part ? -1 : 1;
  if (x.page !== y.page) return x.page < y.page ? -1 : 1;
  if (x.q !== y.q) return x.q < y.q ? -1 : 1;
  if (x.letter !== y.letter) return x.letter < y.letter ? -1 : 1;
  if (x.rest !== y.rest) {
    if (x.rest === '' || y.rest === '') return x.rest === '' ? -1 : 1;
    // "step 1" / "series 2": numbered sub-parts; any other annotation keeps bank order.
    const nx = /(\d+)\s*$/.exec(x.rest);
    const ny = /(\d+)\s*$/.exec(y.rest);
    if (nx && ny) return Number(nx[1]) - Number(ny[1]);
  }
  return 0;
}

const R = EXAM_RULES;

/** 0 when the selection satisfies every rule; otherwise a weighted distance (count ≫ points ≫ mechanism share). */
function penalty(sel: Group[]): number {
  const n = sel.length;
  const pts = sel.reduce((s, g) => s + g.pts, 0);
  const mech = sel.reduce((s, g) => s + g.mech, 0);
  const share = pts > 0 ? mech / pts : 0;
  const out = (v: number, lo: number, hi: number) => (v < lo ? lo - v : v > hi ? v - hi : 0);
  return out(n, R.minGroups, R.maxGroups) * 1000 + out(pts, R.minPts, R.maxPts) * 10 + out(share, R.minMech, R.maxMech) * 100;
}

/**
 * Picks 5–8 groups (problems sharing `group` = one multi-part question) totalling 100–150 points with
 * 25–40% of points from mechanisms. Excludes flagged items and unapproved needs_review items, never
 * picks two groups that share a `family` (e.g. a reaction-sheet mechanism and its pick_product), and
 * lists each group's parts in printed order (comparePartOrder).
 * Randomised local search (restarts + add/remove/swap moves), deterministic for a given rng; if no
 * selection satisfies every rule, returns the best one found plus a `notice`. Never loops forever.
 */
export function buildExam(
  problems: Problem[],
  rng: () => number,
  flags: Record<string, Flag>,
): { problems: Problem[]; totalPoints: number; notice?: string } {
  const map = new Map<string, Group>();
  problems.forEach((p, i) => {
    if (!isEligible(p, flags)) return;
    const key = p.group ?? p.id;
    let g = map.get(key);
    if (!g) map.set(key, (g = { key, problems: [], pts: 0, mech: 0, order: i, families: [] }));
    g.problems.push(p);
    if (p.family && !g.families.includes(p.family)) g.families.push(p.family);
    g.pts += p.points;
    if (p.type === 'mechanism') g.mech += p.points;
  });
  const groups = [...map.values()];
  for (const g of groups) g.problems.sort(comparePartOrder);
  // Two groups clash when they share a family (they would give each other's answer away).
  const clash = (a: Group, b: Group) => a !== b && a.families.some((f) => b.families.includes(f));
  const fits = (sel: Group[], g: Group) => !sel.some((s) => clash(s, g));
  if (groups.length === 0) return { problems: [], totalPoints: 0, notice: 'No eligible problems (all flagged or awaiting review in Audit).' };

  const pick = <T>(xs: T[]) => xs[Math.floor(rng() * xs.length) % xs.length];
  let best: Group[] = [];
  let bestPen = Infinity;
  const RESTARTS = 40;
  const ITERS = 400;
  for (let r = 0; r < RESTARTS && bestPen > 0; r++) {
    // random start: 5–8 random distinct groups (or all of them if fewer)
    const pool = groups.slice();
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    const k = Math.min(pool.length, R.minGroups + Math.floor(rng() * (R.maxGroups - R.minGroups + 1)));
    let sel: Group[] = [];
    for (const g of pool) { if (sel.length >= k) break; if (fits(sel, g)) sel.push(g); }
    let pen = penalty(sel);
    for (let it = 0; it < ITERS && pen > 0; it++) {
      const rest = groups.filter((g) => !sel.includes(g));
      const moves: Group[][] = [];
      const addable = rest.filter((g) => fits(sel, g));
      if (addable.length) moves.push([...sel, pick(addable)]);
      if (sel.length > 1) { const drop = pick(sel); moves.push(sel.filter((g) => g !== drop)); }
      if (rest.length && sel.length) {
        const drop = pick(sel);
        const kept = sel.filter((g) => g !== drop);
        const swappable = rest.filter((g) => fits(kept, g));
        if (swappable.length) moves.push([...kept, pick(swappable)]);
      }
      for (const m of moves) {
        const p = penalty(m);
        if (p <= pen) { sel = m; pen = p; }
      }
    }
    if (pen < bestPen) { best = sel; bestPen = pen; }
  }

  best.sort((a, b) => a.order - b.order);
  const out = best.flatMap((g) => g.problems);
  const totalPoints = out.reduce((s, p) => s + p.points, 0);
  if (bestPen === 0) return { problems: out, totalPoints };
  const mech = out.filter((p) => p.type === 'mechanism').reduce((s, p) => s + p.points, 0);
  const pct = totalPoints ? Math.round((100 * mech) / totalPoints) : 0;
  return {
    problems: out,
    totalPoints,
    notice: `Not enough eligible problems for a full exam (target ${R.minPts}–${R.maxPts} pts, ${R.minGroups}–${R.maxGroups} questions, ` +
      `${R.minMech * 100}–${R.maxMech * 100}% mechanism points). Best set found: ${totalPoints} pts, ${best.length} questions, ${pct}% mechanism.`,
  };
}
