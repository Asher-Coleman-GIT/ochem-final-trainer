import type { Problem } from '../engine/types';
import { isEligible, type Flag } from './store';

export const EXAM_RULES = { minPts: 100, maxPts: 150, minGroups: 5, maxGroups: 8, minMech: 0.25, maxMech: 0.4 };

interface Group { key: string; problems: Problem[]; pts: number; mech: number; order: number }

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
 * 25–40% of points from mechanisms. Excludes flagged items and unapproved needs_review items.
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
    if (!g) map.set(key, (g = { key, problems: [], pts: 0, mech: 0, order: i }));
    g.problems.push(p);
    g.pts += p.points;
    if (p.type === 'mechanism') g.mech += p.points;
  });
  const groups = [...map.values()];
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
    let sel = pool.slice(0, k);
    let pen = penalty(sel);
    for (let it = 0; it < ITERS && pen > 0; it++) {
      const rest = groups.filter((g) => !sel.includes(g));
      const moves: Group[][] = [];
      if (rest.length) moves.push([...sel, pick(rest)]);
      if (sel.length > 1) { const drop = pick(sel); moves.push(sel.filter((g) => g !== drop)); }
      if (rest.length && sel.length) { const drop = pick(sel); moves.push([...sel.filter((g) => g !== drop), pick(rest)]); }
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
