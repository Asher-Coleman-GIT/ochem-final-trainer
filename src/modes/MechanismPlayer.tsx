import { useEffect, useMemo, useRef, useState } from 'react';
import type { Arrow, ElectronSource, MechanismProblem } from '../engine/types';
import { getRDKit, type RDKitModule } from '../engine/rdkit';
import { gradeStep, nextHint, scoreMechanism, arrowKey } from '../engine/grade-mechanism';
import { renderMol, type RenderedMol } from '../render/molsvg';
import { pickTarget, sourceFromTap, arrowFromTap, arrowGeometry, hitArrow, flipPivot } from '../render/interaction';
import { shouldReportDone, partialMechanismScore, pathSteps, type MechPath } from './player-state';
import { useDraft } from './questions/useDraft';
import MoleculeView from '../render/MoleculeView';
import ArrowLayer, { type ArrowTone } from '../render/ArrowLayer';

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
}: {
  problem: MechanismProblem;
  onDone: (score: number) => void;
  /** Called after each completed step with the credit earned so far (remaining steps count 0). */
  onProgress?: (score: number) => void;
  immediateFeedback: boolean;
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
  // Which problem the step state above belongs to, and which problem onDone was last reported for.
  const [runFor, setRunFor] = useState(problem.id);
  const sentFor = useRef<string | null>(null);

  useEffect(() => {
    getRDKit().then(setRd, (e) => setLoadError(String(e)));
  }, []);

  // Reset during render when a different problem is passed in (React discards this render and re-renders
  // with the fresh state before committing, so no effect ever sees the old problem's step state).
  const fresh = runFor === problem.id;
  if (!fresh) {
    setRunFor(problem.id);
    setIdx(0); setDrawn([]); setSelected(null); setFeedback([]); setStatus('drawing'); setHints(0); setResults([]); setPath(null);
  }

  const steps = useMemo(() => pathSteps(problem.steps, fresh ? path : null), [problem.steps, path, fresh]);
  const lastIdx = steps.length - 1;
  const finished = fresh && idx >= lastIdx;
  const step = steps[Math.min(fresh ? idx : 0, lastIdx)];

  const mol = useMemo<RenderedMol | string | null>(() => {
    if (!rd) return null;
    try {
      return renderMol(rd, step.smiles, { width: VIEW_W, height: VIEW_H, lonePairs: true, autoSize: true });
    } catch (e) {
      return `Could not render this step: ${(e as Error).message}`;
    }
  }, [rd, step.smiles]);

  const score = finished ? scoreMechanism(results) : 0;
  useDraft(fresh && results.length > 0, () => onProgress?.(partialMechanismScore(results, lastIdx)), [results]);
  useEffect(() => {
    if (shouldReportDone({ finished, runFor, problemId: problem.id, sentFor: sentFor.current })) {
      sentFor.current = problem.id;
      onDone(score);
    }
  }, [finished, score, onDone, runFor, problem.id]);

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
      const geoms = drawn.flatMap((d, i) => {
        try { return [{ i, g: arrowGeometry(d.arrow, mol.atoms) }]; } catch { return []; }
      });
      const hit = hitArrow(geoms.map((x) => x.g), x, y, 10 * Math.max(1, scale));
      if (hit !== null) {
        const remove = geoms[hit].i;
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
    setDrawn([]); setSelected(null); setFeedback([]); setStatus('drawing'); setHints(0);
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

  const btn = { minHeight: 44, padding: '0 14px', fontSize: 16 } as const;

  return (
    <section className="mechanism-player">
      <p style={{ margin: '4px 0', color: '#555' }}>
        {finished ? 'Final species' : `Step ${idx + 1} of ${lastIdx}`}
        {step.label && !finished ? ` · ${step.label}` : ''}
      </p>
      <MoleculeView mol={mol}>
        <ArrowLayer mol={mol} arrows={drawn} selected={selected} onTap={onTap} />
      </MoleculeView>
      {finished ? (
        // Score and explanation are shown once, by QuestionView's feedback, and only when feedback is on (not in Exam).
        <div role="status">
          <p><strong>{immediateFeedback ? 'Mechanism complete.' : 'Mechanism submitted.'}</strong></p>
        </div>
      ) : (
        <>
          <p aria-live="polite" style={{ minHeight: '1.5em', margin: '6px 0' }}>
            {selected
              ? `Selected ${describeSource(selected, mol)} — tap where the electrons go (tap it again to cancel).`
              : locked
                ? ''
                : 'Tap an atom (its lone pair) or a bond to start an arrow. Tap an arrow to remove it.'}
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {status === 'drawing' ? (
              <>
                <button style={btn} onClick={check}>{immediateFeedback ? 'Check step' : 'Submit step'}</button>
                {immediateFeedback && <button style={btn} onClick={hint}>Show next arrow</button>}
                {immediateFeedback && <button style={btn} onClick={reveal}>Reveal step</button>}
                <button style={btn} onClick={undo} disabled={!selected && drawn.length === 0}>Undo</button>
                {flipped && !selected && (
                  <button style={btn} onClick={flip} title="Make the new bond from the other atom of the bond you started at">Other end of bond</button>
                )}
              </>
            ) : (
              <button
                style={btn}
                onClick={() => advance({ correct: status === 'correct', hintsUsed: hints, revealed: status === 'revealed' })}
              >
                {idx + 1 >= lastIdx ? 'Show product' : 'Next step'}
              </button>
            )}
          </div>
          {feedback.length > 0 && (
            <ul role="status" style={{ color: status === 'correct' ? '#15803d' : '#b91c1c', paddingLeft: 18 }}>
              {feedback.map((f, i) => <li key={i}>{f}</li>)}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
