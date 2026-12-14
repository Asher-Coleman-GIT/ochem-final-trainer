import { useState } from 'react';
import type { GradeResult, Problem } from '../engine/types';
import { grade, type Answer } from '../engine/grade';
import MechanismPlayer from './MechanismPlayer';
import PickOptions from './questions/PickOptions';
import ClickAtom from './questions/ClickAtom';
import Rank from './questions/Rank';
import Classify from './questions/Classify';
import Equilibrium from './questions/Equilibrium';
import Explain from './questions/Explain';
import SmilesView from './questions/SmilesView';
import Chair from './questions/Chair';
import Newman from './questions/Newman';
import Spectro from './questions/Spectro';

export interface QuestionViewProps {
  problem: Problem;
  onGraded: (r: GradeResult, a: Answer) => void;
  showFeedback: boolean;
}

/** Renders any problem type, grades the submitted answer, and (if showFeedback) shows feedback + explanation. */
export default function QuestionView({ problem, onGraded, showFeedback }: QuestionViewProps) {
  const [result, setResult] = useState<GradeResult | null>(null);
  const [forId, setForId] = useState(problem.id);
  if (forId !== problem.id) { setForId(problem.id); setResult(null); }
  const locked = result !== null;

  const submit = (a: Answer) => {
    if (locked) return;
    const r = grade(problem, a);
    setResult(r);
    onGraded(r, a);
  };

  let body: React.ReactNode;
  switch (problem.type) {
    case 'mechanism':
      body = <MechanismPlayer problem={problem} immediateFeedback={showFeedback} onDone={(score) => submit({ type: 'mechanism', score })} />;
      break;
    case 'pick_faster':
      body = <PickOptions key={problem.id} seed={problem.id} correctId={locked && showFeedback ? problem.correct : undefined} options={problem.options} locked={locked} onSubmit={(optionId) => submit({ type: 'pick', optionId })} />;
      break;
    case 'pick_product':
      body = (
        <PickOptions key={problem.id} seed={problem.id} correctId={locked && showFeedback ? problem.correct : undefined} options={problem.options} locked={locked} onSubmit={(optionId) => submit({ type: 'pick', optionId })}
          header={<div><SmilesView smiles={problem.reactant} width={300} height={170} /><p style={{ textAlign: 'center' }}>{'↓'} {problem.reagents}</p></div>} />
      );
      break;
    case 'pick_reagents':
      body = (
        <PickOptions key={problem.id} seed={problem.id} correctId={locked && showFeedback ? problem.correct : undefined} options={problem.options} locked={locked} onSubmit={(optionId) => submit({ type: 'pick', optionId })}
          header={<div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', justifyContent: 'center' }}>
            <div style={{ flex: '1 1 140px' }}><SmilesView smiles={problem.start} width={300} height={170} /></div>
            <span style={{ fontSize: 24 }}>{'→'}</span>
            <div style={{ flex: '1 1 140px' }}><SmilesView smiles={problem.target} width={300} height={170} /></div>
          </div>} />
      );
      break;
    case 'click_atom':
      body = <ClickAtom key={problem.id} smiles={problem.smiles} mode={problem.mode} locked={locked} correct={locked && showFeedback ? problem.correct : undefined} onSubmit={(maps) => submit({ type: 'click', maps })} />;
      break;
    case 'rank':
      body = <Rank key={problem.id} seed={problem.id} correctOrder={problem.correctOrder} items={problem.items} direction={problem.direction} locked={locked} onSubmit={(order) => submit({ type: 'rank', order })} />;
      break;
    case 'classify':
      body = <Classify key={problem.id} problem={problem} locked={locked} onSubmit={(choices) => submit({ type: 'classify', choices })} />;
      break;
    case 'equilibrium':
      body = <Equilibrium key={problem.id} problem={problem} locked={locked} onSubmit={(side, logK) => submit({ type: 'equilibrium', side, logK })} />;
      break;
    case 'explain':
      body = <Explain key={problem.id} problem={problem} locked={locked} onSubmit={(checked) => submit({ type: 'explain', checked })} />;
      break;
    case 'chair':
      body = <Chair key={problem.id} problem={problem} locked={locked} reveal={locked && showFeedback} onSubmit={(x) => submit({ type: 'chair', ...x })} />;
      break;
    case 'newman':
      body = <Newman key={problem.id} problem={problem} locked={locked} correctId={locked && showFeedback ? problem.correct : undefined} onSubmit={(optionId) => submit({ type: 'newman', optionId })} />;
      break;
    case 'spectro':
      body = <Spectro key={problem.id} problem={problem} locked={locked} reveal={locked && showFeedback} onSubmit={(structureId, signalToLabel) => submit({ type: 'spectro', structureId, signalToLabel })} />;
      break;
  }

  return (
    <section data-problem={problem.id}>
      <p style={{ whiteSpace: 'pre-wrap' }}>{problem.prompt}</p>
      {body}
      {locked && showFeedback && result && (
        <div role="status" data-testid="feedback" style={{ borderLeft: `4px solid ${result.correct ? '#16a34a' : '#dc2626'}`, paddingLeft: 10, margin: '12px 0' }}>
          <strong>{result.correct ? 'Correct' : result.score > 0 ? 'Partly correct' : 'Incorrect'} ({Math.round(result.score * 100)}%)</strong>
          {result.feedback.map((f, i) => <div key={i}>{f}</div>)}
          <p style={{ marginBottom: 0 }}>{problem.explanation}</p>
        </div>
      )}
    </section>
  );
}
