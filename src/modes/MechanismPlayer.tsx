import { useEffect, useMemo, useRef, useState } from 'react';
import type { Arrow, ElectronSource, MechanismProblem } from '../engine/types';
import { getRDKit, type RDKitModule } from '../engine/rdkit';
import { gradeStep, nextHint, scoreMechanism, arrowKey } from '../engine/grade-mechanism';
import { renderMol, type RenderedMol } from '../render/molsvg';
import { pickTarget, sourceFromTap, arrowFromTap, arrowGeometries, hitArrow, flipPivot } from '../render/interaction';
import { shouldReportDone, partialMechanismScore, pathSteps, type MechPath } from './player-state';
import { useDraft } from './questions/useDraft';
import MoleculeView from '../render/MoleculeView';
import { useFitRowMax } from '../render/useFitRowMax';
import ArrowLayer, { type ArrowTone } from '../render/ArrowLayer';
import Feedback from '../ui/Feedback';
import { stepPips } from '../ui/progress';
import { useShortcuts } from '../ui/shortcuts';

interface StepResult { correct: boolean; hintsUsed: number; revealed: boolean }
type Status = 'drawing' | 'correct' | 'revealed';

const VIEW_W = 360;
const VIEW_H = 260;

const describeSource = (s: ElectronSource, mol: RenderedMol) => {
  const sym = (m: number) => mol.atoms.find((a) => a.map === m)?.symbol ?? '?';
  return s.kind === 'lone_pair' ? `lone pair on ${sym(s.atom)}` : `${sym(s.atoms[0])}–${sym(s.atoms[1])} bond`;
};

export default function MechanismPlayer({
  problem,
  onDone,
  onProgress,
  immediateFeedback,
  shortcuts = false,
  onActivity,
}: {
  problem: MechanismProblem;
  onDone: (score: number) => void;
  /** Called after each completed step with the credit earned so far (remaining steps count 0). */
  onProgress?: (score: number) => void;
  immediateFeedback: boolean;
  /** Keyboard shortcuts (Enter / H / U / Esc); only one player on the page may enable them. */
  shortcuts?: boolean;
  /** Reports whether there is unsubmitted work (arrows drawn / a source selected / steps begun, not finished). */
  onActivity?: (active: boolean) => void;
}) {
  const [rd, setRd] = useState<RDKitModule | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [idx, setIdx] = useState(0);
  const [drawn, setDrawn] = useState<{ arrow: Arrow; tone: ArrowTone }[]>([]);
  const [selected, setSelected] = useState<ElectronSource | null>(null);
  const [feedback, setFeedback] = useState<string[]>([]);
  const [status, setStatus] = useState<Status>('drawing');
  const [hints, setHints] = useState(0);
  const [results, setResults] = useState<StepResult[]>([]);
  // Branch the student took (an accepted alternative path); null = main path.
  const [path, setPath] = useState<MechPath | null>(null);
  // Reveal zeroes the step, so it takes a second, confirming click.
  const [confirmReveal, setConfirmReveal] = useState(false);
  // Which problem the step state above belongs to, and which problem onDone was last reported for.
  const [runFor, setRunFor] = useState(problem.id);
  const sentFor = useRef<string | null>(null);
  // Fragment row width fitted to the bench's CSS width, so phone tap targets stay >= 36 px (CLAUDE.md §7).
  const [benchRef, rowMax] = useFitRowMax<HTMLDivElement>();

  useEffect(() => {
    getRDKit().then(setRd, (e) => setLoadError(String(e)));
  }, []);

  // Reset during render when a different problem is passed in (React discards this render and re-renders
  // with the fresh state before committing, so no effect ever sees the old problem's step state).
  const fresh = runFor === problem.id;
  if (!fresh) {
    setRunFor(problem.id);
    setIdx(0); setDrawn([]); setSelected(null); setFeedback([]); setStatus('drawing'); setHints(0); setResults([]); setPath(null); setConfirmReveal(false);
  }

  const steps = useMemo(() => pathSteps(problem.steps, fresh ? path : null), [problem.steps, path, fresh]);
  const lastIdx = steps.length - 1;
  const finished = fresh && idx >= lastIdx;
  const step = steps[Math.min(fresh ? idx : 0, lastIdx)];

  const mol = useMemo<RenderedMol | string | null>(() => {
    if (!rd) return null;
    try {
      return renderMol(rd, step.smiles, { width: VIEW_W, height: VIEW_H, lonePairs: true, autoSize: true, maxRowWidth: rowMax });
    } catch (e) {
      return `Could not render this step: ${(e as Error).message}`;
    }
  }, [rd, step.smiles, rowMax]);

  const score = finished ? scoreMechanism(results) : 0;
  // Keyboard handler reads the latest closures through this ref (set below once the step has rendered).
  const keyRef = useRef<(k: string) => boolean>(() => false);
  useShortcuts(shortcuts && immediateFeedback && !finished, (k) => keyRef.current(k));
  const active = fresh && !finished && (drawn.length > 0 || selected !== null || results.length > 0);
  const activityRef = useRef(onActivity);
  activityRef.current = onActivity;
  useEffect(() => { activityRef.current?.(active); }, [active]);
  useDraft(fresh && results.length > 0, () => onProgress?.(partialMechanismScore(results, lastIdx)), [results]);
  useEffect(() => {
    if (shouldReportDone({ finished, runFor, problemId: problem.id, sentFor: sentFor.current })) {
      sentFor.current = problem.id;
      onDone(score);
    }
  }, [finished, score, onDone, runFor, problem.id]);

  // The same joint geometry ArrowLayer draws for these arrows, laid out once per (structure, arrow set) for hit-testing.
  const tapGeoms = useMemo(
    () => (mol && typeof mol !== 'string' ? arrowGeometries(drawn.map((d) => d.arrow), mol).flatMap((g, i) => (g ? [{ i, g }] : [])) : []),
    [drawn, mol],
  );

  if (loadError) return <p role="alert">RDKit failed to load: {loadError}</p>;
  if (!mol) return <p>Loading structure renderer…</p>;
  if (typeof mol === 'string') return <p role="alert">{mol}</p>;

  const locked = status !== 'drawing';
  const userArrows = drawn.map((d) => d.arrow);

  // scale = drawing px per on-screen px: tap targets stay >= 36 CSS px however small the drawing is shown.
  const onTap = (x: number, y: number, scale: number) => {
    if (locked || finished) return;
    const target = pickTarget(mol.atoms, mol.bonds, x, y, scale);
    if (!selected) {
      const hit = hitArrow(tapGeoms.map((x) => x.g), x, y, 10 * Math.max(1, scale));
      if (hit !== null) {
        const remove = tapGeoms[hit].i;
        setDrawn(drawn.filter((_, i) => i !== remove));
        return;
      }
      if (target) { setSelected(sourceFromTap(target)); setFeedback([]); }
      return;
    }
    if (!target) { setSelected(null); return; }
    const a = arrowFromTap(selected, target, mol.atoms, mol.graph);
    setSelected(null);
    if (a === 'cancel') return;
    if (drawn.some((d) => arrowKey(d.arrow) === arrowKey(a))) return; // ignore exact duplicates
    setDrawn([...drawn, { arrow: a, tone: 'user' }]);
  };

  const advance = (r: StepResult) => {
    setResults([...results, r]);
    setIdx(idx + 1);
    setDrawn([]); setSelected(null); setFeedback([]); setStatus('drawing'); setHints(0); setConfirmReveal(false);
  };

  const check = () => {
    // The next step's species lets the grader accept symmetry-equivalent / mirror-image depictions.
    const g = gradeStep(userArrows, step, mol.graph, rd ? { rd, next: steps[idx + 1].smiles } : undefined);
    // An accepted alternative path: continue on that branch's intermediates (same number of steps).
    if (g.correct && g.branch !== undefined && !path) setPath({ at: idx, branch: g.branch });
    if (!immediateFeedback) {
      advance({ correct: g.correct, hintsUsed: 0, revealed: false });
      return;
    }
    if (g.correct) {
      setStatus('correct');
      setFeedback(g.branch !== undefined && !path ? ['Correct!', 'This is an accepted alternative path — the mechanism continues from your intermediate.'] : ['Correct!']);
    }
    else setFeedback(g.feedback);
  };

  const hint = () => {
    const h = nextHint(userArrows, step);
    if (!h) {
      setFeedback(['Every key arrow is already drawn — remove the extra arrow(s) and check again.']);
      return;
    }
    setDrawn([...drawn, { arrow: h, tone: 'hint' }]);
    setHints(hints + 1);
    setFeedback([]);
  };

  const reveal = () => {
    setDrawn(step.arrows.map((arrow) => ({ arrow, tone: 'key' as const })));
    setSelected(null);
    setStatus('revealed');
    setConfirmReveal(false);
    setFeedback(step.hint ? [step.hint] : []);
  };

  // A bond → new-bond arrow can start from either end of the bond; let the user switch the last one.
  const last = drawn[drawn.length - 1];
  const flipped = last && last.tone === 'user' ? flipPivot(last.arrow) : null;
  const flip = () => {
    if (!flipped || drawn.some((d) => arrowKey(d.arrow) === arrowKey(flipped))) return;
    setDrawn([...drawn.slice(0, -1), { arrow: flipped, tone: 'user' }]);
  };

  const undo = () => {
    if (selected) { setSelected(null); return; }
    setDrawn(drawn.slice(0, -1));
  };

  const nextLabel = idx + 1 >= lastIdx ? 'Show product' : 'Next step';
  const next = () => advance({ correct: status === 'correct', hintsUsed: hints, revealed: status === 'revealed' });
  keyRef.current = (k) => {
    if (k === 'escape') {
      if (confirmReveal) { setConfirmReveal(false); return true; }
      if (selected) { setSelected(null); return true; }
      return false;
    }
    if (k === 'enter') { if (status === 'drawing') check(); else next(); return true; }
    if (status !== 'drawing') return false;
    if (k === 'h') { hint(); return true; }
    if (k === 'u' || k === 'mod+z') { undo(); return true; }
    return false;
  };

  const pips = stepPips(results, idx, lastIdx, immediateFeedback);
  const kbd = shortcuts && immediateFeedback;
  const fbTone = status === 'correct' ? 'correct' : 'incorrect';
  const fbTitle = status === 'correct' ? undefined : status === 'revealed' ? 'Step revealed · no credit for this step' : 'Not yet';

  return (
    <section className="mech">
      <div className="mech-head">
        <span className="mech-step">
          {finished ? 'Final species' : <>Step <span className="num">{idx + 1}</span> of <span className="num">{lastIdx}</span></>}
          {step.label && !finished ? <span className="mech-label"> · {step.label}</span> : ''}
        </span>
        {lastIdx > 1 && <ol className="pips" aria-label={`Step progress: ${results.length} of ${lastIdx} done`}>
          {pips.map((p, i) => <li key={i} className={`pip pip-${p}`} title={`Step ${i + 1}: ${p}`} />)}
        </ol>}
      </div>
      <div ref={benchRef} className={`bench${status === 'correct' ? ' bench-correct' : status === 'revealed' ? ' bench-revealed' : ''}`}>
        <MoleculeView mol={mol} maxScale={1.8} maxVh={55}>
          <ArrowLayer mol={mol} arrows={drawn} selected={selected} onTap={onTap} />
        </MoleculeView>
      </div>
      {finished ? (
        // Score and explanation are shown once, by QuestionView's feedback, and only when feedback is on (not in Exam).
        <p role="status" className="mech-done">{immediateFeedback ? 'Mechanism complete.' : 'Mechanism submitted.'}</p>
      ) : (
        <>
          <p aria-live="polite" className="mech-caption">
            {selected
              ? <>Selected <strong>{describeSource(selected, mol)}</strong> — tap where the electrons go.{kbd && <span className="kbd-hint"> <span className="kbd">Esc</span> cancels.</span>}</>
              : locked
                ? ''
                : <>Tap a lone pair or bond, then its destination. Tap an arrow to remove it.</>}
          </p>
          <div className="mech-toolbar">
            {status === 'drawing' ? (
              <>
                <button className="btn btn-primary" onClick={check}>{immediateFeedback ? 'Check step' : 'Submit step'}{kbd && <span className="kbd">⏎</span>}</button>
                {immediateFeedback && <button className="btn" onClick={hint}>Show next arrow{kbd && <span className="kbd">H</span>}</button>}
                <button className="btn" onClick={undo} disabled={!selected && drawn.length === 0}>Undo{kbd && <span className="kbd">U</span>}</button>
                {flipped && !selected && (
                  <button className="btn btn-ghost" onClick={flip} title="Make the new bond from the other atom of the bond you started at">Other end of bond</button>
                )}
                <span className="spacer" />
                {immediateFeedback && (confirmReveal ? (
                  <span className="confirm" role="group" aria-label="Confirm reveal">
                    <span className="confirm-q">Reveal step? It scores 0.</span>
                    <button className="btn btn-danger-solid" onClick={reveal}>Yes, reveal</button>
                    <button className="btn btn-ghost" onClick={() => setConfirmReveal(false)}>Cancel</button>
                  </span>
                ) : (
                  <button className="btn btn-danger" onClick={() => setConfirmReveal(true)}>Reveal step</button>
                ))}
              </>
            ) : (
              <button className="btn btn-primary" onClick={next}>{nextLabel} <span aria-hidden="true">›</span>{kbd && <span className="kbd">⏎</span>}</button>
            )}
          </div>
          {feedback.length > 0 && (
            <Feedback compact tone={fbTone} title={fbTitle} messages={feedback[0] === 'Correct!' ? feedback.slice(1) : feedback} />
          )}
        </>
      )}
    </section>
  );
}
