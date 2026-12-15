import type { Problem } from '../engine/types';

export const TYPE_LABELS: Record<Problem['type'], string> = {
  mechanism: 'Mechanism', pick_faster: 'Faster reaction', pick_product: 'Major product', pick_reagents: 'Reagents',
  click_atom: 'Click atom', rank: 'Rank', classify: 'Classify', equilibrium: 'Equilibrium', chair: 'Chair',
  newman: 'Newman', spectro: 'Spectroscopy', explain: 'Explain',
};
export const examLabel = (e: Problem['exam']) => (e === 'final' ? 'Final' : `Midterm ${e}`);

/** One-line metadata strip; an "unverified key" badge marks any problem still flagged needs_review in content. */
export default function ProblemMeta({ problem, showSource = true }: { problem: Problem; showSource?: boolean }) {
  return (
    <div className="meta">
      <span className="badge badge-type">{TYPE_LABELS[problem.type]}</span>
      <span>{examLabel(problem.exam)}</span>
      <span className="pts">{problem.points} pts</span>
      {problem.needs_review && <span className="badge badge-warn" title="This key was not verified against the source.">unverified key</span>}
      {showSource && <span className="source">{problem.source === 'generated' ? 'generated' : problem.source}</span>}
    </div>
  );
}
