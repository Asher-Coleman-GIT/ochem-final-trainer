import { useEffect, useRef } from 'react';

/**
 * Reports a question's current, not-yet-submitted answer upward whenever `deps` (its answer state)
 * change and `ready` is true. Exam mode grades these drafts at submit/timeout for any part the student
 * never explicitly submitted. The callback is read through a ref so a fresh closure from the parent
 * each render cannot cause a report → re-render → report loop.
 */
export function useDraft(ready: boolean, report: () => void, deps: unknown[]): void {
  const ref = useRef(report);
  ref.current = report;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (ready) ref.current(); }, [ready, ...deps]);
}
