import { useCallback, useState } from 'react';
import { loadAllProblems } from './engine/content';
import type { MechanismProblem } from './engine/types';
import MechanismPlayer from './modes/MechanismPlayer';

const DEMO_ID = 'demo-sn2-ch3br-oh';

export default function App() {
  const [demo] = useState(
    () => loadAllProblems().find((p): p is MechanismProblem => p.type === 'mechanism' && p.id === DEMO_ID) ?? null,
  );
  const [score, setScore] = useState<number | null>(null);
  const onDone = useCallback((s: number) => setScore(s), []);
  return (
    <main style={{ maxWidth: 640, margin: '0 auto', padding: '8px 12px', fontFamily: 'system-ui, sans-serif' }}>
      <h1 style={{ fontSize: 22, margin: '8px 0' }}>OChem Final Trainer</h1>
      {demo ? (
        <>
          <p>{demo.prompt}</p>
          <MechanismPlayer problem={demo} onDone={onDone} immediateFeedback />
          {score !== null && <p data-testid="final-score">Recorded score: {Math.round(score * 100)}%</p>}
        </>
      ) : (
        <p role="alert">Demo problem {DEMO_ID} not found in content/.</p>
      )}
    </main>
  );
}
