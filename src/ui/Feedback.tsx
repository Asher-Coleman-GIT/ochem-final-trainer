import type { ReactNode } from 'react';
import type { FeedbackTone } from './progress';

const ICON: Record<FeedbackTone, string> = { correct: '✓', partial: '◐', incorrect: '✕' };
const TITLE: Record<FeedbackTone, string> = { correct: 'Correct', partial: 'Partly correct', incorrect: 'Incorrect' };

/**
 * The one feedback panel: correct / partial / incorrect with icon, tint, optional score (mono), messages
 * and the explanation in a readable measure. Used by QuestionView, MechanismPlayer and Exam results.
 */
export default function Feedback({
  tone, title, score, messages = [], explanation, children, testId, compact = false,
}: {
  tone: FeedbackTone;
  title?: string;
  /** 0..1; shown as a percentage. */
  score?: number;
  messages?: string[];
  explanation?: ReactNode;
  children?: ReactNode;
  testId?: string;
  compact?: boolean;
}) {
  return (
    <div className={`fb fb-${tone}${compact ? ' fb-compact' : ''}`} role="status" data-testid={testId}>
      <span className="fb-icon" aria-hidden="true">{ICON[tone]}</span>
      <div className="fb-body">
        <div className="fb-head">
          <strong className="fb-title">{title ?? TITLE[tone]}</strong>
          {score !== undefined && <span className="fb-score num">{Math.round(score * 100)}%</span>}
        </div>
        {messages.length > 0 && (
          <ul className="fb-msgs">{messages.map((m, i) => <li key={i}>{m}</li>)}</ul>
        )}
        {children}
        {explanation && <div className="fb-expl"><span className="eyebrow">Explanation</span><p>{explanation}</p></div>}
      </div>
    </div>
  );
}
