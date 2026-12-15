import type { Problem } from './types';

/**
 * Browser-side loader: flattens every problem file in content/ (each an array of problems). Reference
 * files (REFERENCE_FILES in content-files.ts) are excluded here by a negative glob.
 */
export function loadAllProblems(): Problem[] {
  const mods = import.meta.glob(['/content/*.json', '!/content/reactions.json'], { eager: true }) as Record<string, { default: Problem[] }>;
  return Object.keys(mods)
    .sort()
    .flatMap((k) => mods[k].default);
}
