import type { ChairPos, GradeResult, Problem } from './types';

export type Answer =
  | { type: 'pick'; optionId: string }
  | { type: 'click'; maps: number[] }
  | { type: 'rank'; order: string[] }
  | { type: 'classify'; choices: Record<string, string> }
  | { type: 'equilibrium'; side: 'left' | 'right'; logK: number }
  | { type: 'explain'; checked: boolean[] }
  | { type: 'chair'; chairA: Partial<Record<ChairPos, string>>; chairB: Partial<Record<ChairPos, string>>; moreStable: 'A' | 'B' | 'equal' }
  | { type: 'newman'; optionId: string }
  | { type: 'spectro'; structureId: string; signalToLabel: string[] }
  | { type: 'mechanism'; score: number };

const result = (score: number, feedback: string[] = []): GradeResult => ({ score, correct: score === 1, feedback });

/**
 * Rank partial credit: fraction of ALL item pairs (Kendall-style, not just adjacent pairs) whose
 * relative order in the user's answer matches the key. Items missing from the answer make their pairs wrong.
 */
export function rankScore(correctOrder: string[], order: string[]): number {
  const pos = new Map(order.map((id, i) => [id, i]));
  let total = 0;
  let good = 0;
  for (let i = 0; i < correctOrder.length; i++) {
    for (let j = i + 1; j < correctOrder.length; j++) {
      total++;
      const pi = pos.get(correctOrder[i]);
      const pj = pos.get(correctOrder[j]);
      if (pi !== undefined && pj !== undefined && pi < pj) good++;
    }
  }
  return total === 0 ? 1 : good / total;
}

/** Equilibrium tolerance in log units (inclusive). */
export const LOGK_TOLERANCE = 0.5;

export function grade(p: Problem, a: Answer): GradeResult {
  const mismatch = () => new Error(`answer type mismatch: ${a.type} for ${p.type} problem ${p.id}`);
  switch (p.type) {
    case 'mechanism': {
      if (a.type !== 'mechanism') throw mismatch();
      return result(a.score);
    }
    case 'pick_faster':
    case 'pick_product':
    case 'pick_reagents': {
      if (a.type !== 'pick') throw mismatch();
      return a.optionId === p.correct ? result(1, ['Correct.']) : result(0, [`Incorrect; the answer is ${p.correct}.`]);
    }
    case 'click_atom': {
      if (a.type !== 'click') throw mismatch();
      const sel = new Set(a.maps);
      const key = new Set(p.correct);
      if (p.mode === 'any') {
        const ok = sel.size > 0 && [...sel].every((m) => key.has(m));
        return ok ? result(1, ['Correct.']) : result(0, [sel.size === 0 ? 'Nothing selected.' : 'At least one selected atom is wrong.']);
      }
      const ok = sel.size === key.size && [...sel].every((m) => key.has(m));
      if (ok) return result(1, ['Correct.']);
      const missing = [...key].filter((m) => !sel.has(m)).length;
      const extra = [...sel].filter((m) => !key.has(m)).length;
      return result(0, [`Need all correct atoms: ${missing} missing, ${extra} wrong.`]);
    }
    case 'rank': {
      if (a.type !== 'rank') throw mismatch();
      const s = rankScore(p.correctOrder, a.order);
      return result(s, s === 1 ? ['Correct order.'] : [`${Math.round(s * 100)}% of pairs are in the right relative order.`]);
    }
    case 'classify': {
      if (a.type !== 'classify') throw mismatch();
      const right = p.items.filter((it) => a.choices[it.id] === it.correct).length;
      const wrong = p.items.filter((it) => a.choices[it.id] !== it.correct).map((it) => it.label || it.id);
      return result(p.items.length === 0 ? 1 : right / p.items.length, wrong.length ? [`Check: ${wrong.join(', ')}`] : ['Correct.']);
    }
    case 'equilibrium': {
      if (a.type !== 'equilibrium') throw mismatch();
      if (a.side !== p.correctSide) return result(0, [`Wrong side: equilibrium lies to the ${p.correctSide}.`]);
      const diff = Math.abs(a.logK - p.correctLogK);
      if (diff <= LOGK_TOLERANCE + 1e-9) return result(1, ['Correct.']);
      return result(0.5, [`Correct side, but log K is off by ${diff.toFixed(1)}.`]);
    }
    case 'explain': {
      if (a.type !== 'explain') throw mismatch();
      const n = p.rubric.length;
      const got = p.rubric.filter((_, i) => a.checked[i]).length;
      return result(n === 0 ? 1 : got / n, [`Self-graded: ${got}/${n} rubric items.`]);
    }
    case 'chair':
    case 'newman':
    case 'spectro':
      throw new Error(`grade for ${p.type} not implemented yet`);
  }
}
