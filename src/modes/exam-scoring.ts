import type { Problem } from '../engine/types';
import { grade, type Answer } from '../engine/grade';

export type ScoreSource = 'checked' | 'draft' | 'none';

/**
 * Final exam scores at submit time (manual or timer). For each problem: the score from an explicit
 * Submit/Check if there is one; otherwise its current draft answer (an option picked but not submitted,
 * a partly finished mechanism's completed-step credit, …) graded as if submitted; otherwise 0.
 */
export function finalizeExamScores(
  problems: Problem[],
  checked: Record<string, number>,
  drafts: Record<string, Answer>,
): Record<string, { score: number; from: ScoreSource }> {
  const out: Record<string, { score: number; from: ScoreSource }> = {};
  for (const p of problems) {
    if (p.id in checked) { out[p.id] = { score: checked[p.id], from: 'checked' }; continue; }
    const d = drafts[p.id];
    if (d) {
      try { out[p.id] = { score: grade(p, d).score, from: 'draft' }; continue; } catch { /* type mismatch → 0 */ }
    }
    out[p.id] = { score: 0, from: 'none' };
  }
  return out;
}
