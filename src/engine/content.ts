import type { Problem } from './types';

/** Browser-side loader: flattens every content/*.json (each an array of problems). */
export function loadAllProblems(): Problem[] {
  const mods = import.meta.glob('/content/*.json', { eager: true }) as Record<string, { default: Problem[] }>;
  return Object.keys(mods)
    .sort()
    .flatMap((k) => mods[k].default);
}
