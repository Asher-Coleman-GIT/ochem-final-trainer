export type TimerTone = 'normal' | 'warn' | 'danger';
const MIN = 60_000;

/** Exam timer colour: yellow under 10 minutes left, red under 2. */
export function timerTone(msLeft: number): TimerTone {
  if (msLeft < 2 * MIN) return 'danger';
  if (msLeft < 10 * MIN) return 'warn';
  return 'normal';
}

/** Remaining time as m:ss (or h:mm:ss), rounded up to the second, never negative. */
export function formatClock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

export const TIMER_PRESETS: { label: string; minutes: number | null }[] = [
  { label: 'Untimed', minutes: null },
  { label: '50 min', minutes: 50 },
  { label: '75 min', minutes: 75 },
  { label: '120 min', minutes: 120 },
];

export type Pip = 'good' | 'hinted' | 'revealed' | 'missed' | 'done' | 'current' | 'todo';

/** Mechanism step pips: finished steps by result (neutral "done" when feedback is off), current, remaining. */
export function stepPips(
  results: { correct: boolean; hintsUsed: number; revealed: boolean }[],
  idx: number,
  total: number,
  showResults: boolean,
): Pip[] {
  return Array.from({ length: total }, (_, i): Pip => {
    if (i < results.length) {
      if (!showResults) return 'done';
      const r = results[i];
      return r.revealed ? 'revealed' : !r.correct ? 'missed' : r.hintsUsed ? 'hinted' : 'good';
    }
    return i === idx ? 'current' : 'todo';
  });
}

export type FeedbackTone = 'correct' | 'partial' | 'incorrect';
export function feedbackTone(correct: boolean, score: number): FeedbackTone {
  return correct ? 'correct' : score > 0 ? 'partial' : 'incorrect';
}

/** Scroll animation honouring prefers-reduced-motion. */
export function scrollBehavior(reducedMotion: boolean): ScrollBehavior {
  return reducedMotion ? 'auto' : 'smooth';
}

const reduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Scroll an element (or the page top) into view, smoothly unless the user prefers reduced motion. */
export function scrollToId(id: string | null, block: ScrollLogicalPosition = 'start'): void {
  const behavior = scrollBehavior(reduced());
  if (id === null) { window.scrollTo({ top: 0, behavior }); return; }
  document.getElementById(id)?.scrollIntoView({ behavior, block });
}
