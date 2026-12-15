import { seededShuffle } from '../engine/shuffle';

const SIDE_RANK: Record<string, number> = { left: 0, right: 1 };

/**
 * Order in which options are shown (and lettered). Options are shuffled with a per-problem seed, except
 * an equilibrium "which side is favored" pair (ids exactly 'left' and 'right'): the left side is always
 * shown first (option A, left card), so it is not drawn on the right of the page.
 */
export function displayOrder<T extends { id: string }>(options: T[], seed: string): T[] {
  if (options.length === 2 && options.every((o) => o.id in SIDE_RANK) && options[0].id !== options[1].id) {
    return options.slice().sort((a, b) => SIDE_RANK[a.id] - SIDE_RANK[b.id]);
  }
  return seededShuffle(options, seed);
}
