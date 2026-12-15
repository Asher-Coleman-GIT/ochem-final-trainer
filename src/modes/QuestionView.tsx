import { useEffect, useRef, useState } from 'react';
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
import Feedback from '../ui/Feedback';
import { feedbackTone } from '../ui/progress';

export interface QuestionViewProps {
  problem: Problem;
  onGraded: (r: GradeResult, a: Answer) => void;
  showFeedback: boolean;
  /**
   * Exam mode: receives the current, not-yet-submitted answer whenever it changes (an option picked but
   * not submitted, a partly finished mechanism's completed-step credit, …) so it can be graded at
   * submit/timeout. Practice/Review leave it out.
   */
  onDraft?: (a: Answer) => void;
  /** Enable keyboard shortcuts (Practice / Review only; Exam shows many questions at once). */
  shortcuts?: boolean;
  /** Whether the student has unsubmitted work here (an answer drafted, arrows drawn); false once graded. */
  onWork?: (hasWork: boolean) => void;
}

/** Renders any problem type, grades the submitted answer, and (if showFeedback) shows feedback + explanation. */
export default function QuestionView({ problem, onGraded, showFeedback, onDraft, shortcuts = false, onWork }: QuestionViewProps) {
  const [result, setResult] = useState<GradeResult | null>(null);
  const [forId, setForId] = useState(problem.id);
  const [drafted, setDrafted] = useState(false);
  if (forId !== problem.id) { setForId(problem.id); setResult(null); setDrafted(false); }
  const locked = result !== null;
  const [mechActive, setMechActive] = useState(false);
  const hasWork = !locked && (drafted || mechActive);
  const workRef = useRef(onWork);
  workRef.current = onWork;
  useEffect(() => { workRef.current?.(hasWork); }, [hasWork]);
  useEffect(() => () => workRef.current?.(false), []);

  const submit = (a: Answer) => {
    if (locked) return;
    const r = grade(problem, a);
    setResult(r);
    onGraded(r, a);
  };

  const draft = (a: Answer) => { if (!locked) { setDrafted(true); onDraft?.(a); } };
  const pickDraft = (optionId: string) => draft({ type: 'pick', optionId });
  const keys = shortcuts && !locked;

  let body: React.ReactNode;
  switch (problem.type) {
    case 'mechanism':
      body = <MechanismPlayer problem={problem} shortcuts={shortcuts} onActivity={setMechActive} immediateFeedback={showFeedback} onProgress={(score) => draft({ type: 'mechanism', score })} onDone={(score) => submit({ type: 'mechanism', score })} />;
      break;
    case 'pick_faster':
      body = <PickOptions key={problem.id} shortcuts={keys} onDraft={pickDraft} seed={problem.id} correctId={locked && showFeedback ? problem.correct : undefined} options={problem.options} locked={locked} onSubmit={(optionId) => submit({ type: 'pick', optionId })} />;
      break;
    case 'pick_product':
      body = (
        <PickOptions key={problem.id} shortcuts={keys} onDraft={pickDraft} seed={problem.id} correctId={locked && showFeedback ? problem.correct : undefined} options={problem.options} locked={locked} onSubmit={(optionId) => submit({ type: 'pick', optionId })}
          header={<div className="rxn rxn-vertical"><div className="rxn-mol"><SmilesView smiles={problem.reactant} width={300} height={170} plus /></div><p className="rxn-reagents"><span aria-hidden="true">↓</span> {problem.reagents}</p></div>} />
      );
      break;
    case 'pick_reagents':
      body = (
        <PickOptions key={problem.id} shortcuts={keys} onDraft={pickDraft} seed={problem.id} correctId={locked && showFeedback ? problem.correct : undefined} options={problem.options} locked={locked} onSubmit={(optionId) => submit({ type: 'pick', optionId })}
          header={<div className="rxn">
            <div className="rxn-mol"><SmilesView smiles={problem.start} width={300} height={170} /></div>
            <span className="rxn-arrow" aria-label="to">{'→'}</span>
            <div className="rxn-mol"><SmilesView smiles={problem.target} width={300} height={170} /></div>
          </div>} />
      );
      break;
    case 'click_atom':
      body = <ClickAtom key={problem.id} onDraft={(maps) => draft({ type: 'click', maps })} smiles={problem.smiles} mode={problem.mode} locked={locked} correct={locked && showFeedback ? problem.correct : undefined} onSubmit={(maps) => submit({ type: 'click', maps })} />;
      break;
    case 'rank':
      body = <Rank key={problem.id} onDraft={(order) => draft({ type: 'rank', order })} seed={problem.id} correctOrder={problem.correctOrder} items={problem.items} direction={problem.direction} locked={locked} onSubmit={(order) => submit({ type: 'rank', order })} />;
      break;
    case 'classify':
      body = <Classify key={problem.id} onDraft={(choices) => draft({ type: 'classify', choices })} problem={problem} locked={locked} onSubmit={(choices) => submit({ type: 'classify', choices })} />;
      break;
    case 'equilibrium':
      body = <Equilibrium key={problem.id} onDraft={(side, logK) => draft({ type: 'equilibrium', side, logK })} problem={problem} locked={locked} onSubmit={(side, logK) => submit({ type: 'equilibrium', side, logK })} />;
      break;
    case 'explain':
      body = <Explain key={problem.id} onDraft={(checked) => draft({ type: 'explain', checked })} problem={problem} locked={locked} onSubmit={(checked) => submit({ type: 'explain', checked })} />;
      break;
    case 'chair':
      body = <Chair key={problem.id} onDraft={(x) => draft({ type: 'chair', ...x })} problem={problem} locked={locked} reveal={locked && showFeedback} onSubmit={(x) => submit({ type: 'chair', ...x })} />;
      break;
    case 'newman':
      body = <Newman key={problem.id} shortcuts={keys} onDraft={(optionId) => draft({ type: 'newman', optionId })} problem={problem} locked={locked} correctId={locked && showFeedback ? problem.correct : undefined} onSubmit={(optionId) => submit({ type: 'newman', optionId })} />;
      break;
    case 'spectro':
      body = <Spectro key={problem.id} onDraft={(structureId, signalToLabel) => draft({ type: 'spectro', structureId, signalToLabel })} problem={problem} locked={locked} reveal={locked && showFeedback} onSubmit={(structureId, signalToLabel) => submit({ type: 'spectro', structureId, signalToLabel })} />;
      break;
  }

  return (
    <section data-problem={problem.id}>
      <p className="prompt">{problem.prompt}</p>
      {body}
      {locked && showFeedback && result && (
        <Feedback testId="feedback" tone={feedbackTone(result.correct, result.score)} score={result.score}
          messages={result.feedback} explanation={problem.explanation} />
      )}
    </section>
  );
}
