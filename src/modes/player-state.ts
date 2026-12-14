/**
 * Whether MechanismPlayer should report completion now. Completion is reported at most once per
 * problem, and only when the step state actually belongs to the current problem (`runFor`), so a
 * stale `finished` left over from a previous problem prop can never fire onDone.
 */
export function shouldReportDone(s: { finished: boolean; runFor: string; problemId: string; sentFor: string | null }): boolean {
  return s.finished && s.runFor === s.problemId && s.sentFor !== s.problemId;
}
