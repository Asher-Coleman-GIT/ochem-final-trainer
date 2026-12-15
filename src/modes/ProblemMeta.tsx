import type { Problem } from '../engine/types';
import type { Flag } from './store';

export const TYPE_LABELS: Record<Problem['type'], string> = {
  mechanism: 'Mechanism', pick_faster: 'Faster reaction', pick_product: 'Major product', pick_reagents: 'Reagents',
  click_atom: 'Click atom', rank: 'Rank', classify: 'Classify', equilibrium: 'Equilibrium', chair: 'Chair',
  newman: 'Newman', spectro: 'Spectroscopy', explain: 'Explain',
};
export const examLabel = (e: Problem['exam']) => (e === 'final' ? 'Final' : `Midterm ${e}`);

/** One-line metadata strip with the "unverified key" badge for needs_review items not yet approved. */
export default function ProblemMeta({ problem, flag, showSource = true }: { problem: Problem; flag?: Flag; showSource?: boolean }) {
  return (
    <div className="meta">
      <span className="badge badge-type">{TYPE_LABELS[problem.type]}</span>
      <span>{examLabel(problem.exam)}</span>
      <span className="pts">{problem.points} pts</span>
      {problem.needs_review && flag !== 'approved' && <span className="badge badge-warn" title="This key was not verified against the source; check it in Audit.">unverified key</span>}
      {flag === 'flagged' && <span className="badge badge-bad">flagged</span>}
      {showSource && <span className="source">{problem.source === 'generated' ? 'generated' : problem.source}</span>}
    </div>
  );
}
