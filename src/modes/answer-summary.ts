import type { Option, Problem } from '../engine/types';
import type { Answer } from '../engine/grade';
import { seededShuffle } from '../engine/shuffle';

/** Display letter of an option: options are shown in seededShuffle(options, problem.id) order (PickOptions, Newman, KeyView). */
export function optionLetter(options: { id: string }[], seed: string, id: string): string {
  const i = seededShuffle(options, seed).findIndex((o) => o.id === id);
  return i < 0 ? '?' : String.fromCharCode(65 + i);
}

const MINUS = '−';
const num = (x: number) => (Number.isFinite(x) ? (x < 0 ? `${MINUS}${Math.abs(x)}` : String(x)) : '(none)');
const optLabel = (o: Option | undefined) => o?.text ?? o?.smiles ?? '?';

/** One-line description of what the student answered (Exam results). */
export function answerSummary(p: Problem, a: Answer | undefined): string {
  if (!a) return 'No answer.';
  switch (a.type) {
    case 'pick': {
      const opts = 'options' in p ? (p.options as Option[]) : [];
      const o = opts.find((x) => x.id === a.optionId);
      return `You chose option ${optionLetter(opts, p.id, a.optionId)}${o?.text ? `: ${o.text}` : ''}`;
    }
    case 'newman':
      return `You chose option ${p.type === 'newman' ? optionLetter(p.options, p.id, a.optionId) : '?'}`;
    case 'click':
      return a.maps.length ? `You tapped ${a.maps.length} atom(s) (highlighted in the key below)` : 'Nothing tapped.';
    case 'rank': {
      const items = p.type === 'rank' ? p.items : [];
      const dir = p.type === 'rank' ? ` (${p.direction})` : '';
      return `Your order${dir}: ${a.order.map((id) => optLabel(items.find((i) => i.id === id))).join(' > ')}`;
    }
    case 'classify': {
      const items = p.type === 'classify' ? p.items : [];
      return `You chose: ${items.map((it) => `${it.label || it.id} → ${a.choices[it.id] || '(blank)'}`).join('; ')}`;
    }
    case 'equilibrium':
      return `You chose: favors ${a.side}, log K = ${num(a.logK)}`;
    case 'explain':
      return `Self-graded: ${a.checked.filter(Boolean).length} of ${a.checked.length} rubric items checked`;
    case 'chair':
      return `More stable chair chosen: ${a.moreStable ?? '(none)'}`;
    case 'spectro': {
      const c = p.type === 'spectro' ? p.candidates.find((x) => x.id === a.structureId) : undefined;
      const labels = a.signalToLabel.map((l) => l || '–').join(', ');
      return `You chose: ${c ? (c.text ?? 'a structure').split('.')[0] : '(no structure)'}; signals → ${labels}`;
    }
    case 'mechanism':
      return `Step credit: ${Math.round(a.score * 100)}%`;
  }
}
