import { scoreMechanism } from '../engine/grade-mechanism';
import type { Step } from '../engine/types';

/**
 * Whether MechanismPlayer should report completion now. Completion is reported at most once per
 * problem, and only when the step state actually belongs to the current problem (`runFor`), so a
 * stale `finished` left over from a previous problem prop can never fire onDone.
 */
export function shouldReportDone(s: { finished: boolean; runFor: string; problemId: string; sentFor: string | null }): boolean {
  return s.finished && s.runFor === s.problemId && s.sentFor !== s.problemId;
}

/**
 * Score of a mechanism that was stopped part-way (exam submit / timer): completed steps keep their
 * credit (same rules as scoreMechanism), steps not yet submitted count as 0. `totalSteps` = arrow steps.
 */
export function partialMechanismScore(
  results: { correct: boolean; hintsUsed: number; revealed: boolean }[],
  totalSteps: number,
): number {
  if (totalSteps <= 0 || results.length === 0) return 0;
  const done = results.slice(0, totalSteps);
  const pad = Array.from({ length: totalSteps - done.length }, () => ({ correct: false, hintsUsed: 0, revealed: false }));
  return scoreMechanism([...done, ...pad]);
}

/** A branch taken in a mechanism: `branch` of main-path step `at`. */
export interface MechPath { at: number; branch: number }

/**
 * The steps the player walks: the main path, or — once a branch was matched at step `at` — the main
 * path up to and including `at`, then that branch's steps. Same length either way.
 */
export function pathSteps(steps: Step[], path: MechPath | null): Step[] {
  const b = path ? steps[path.at]?.branches?.[path.branch] : undefined;
  if (!path || !b) return steps;
  return [...steps.slice(0, path.at + 1), ...b.steps];
}
