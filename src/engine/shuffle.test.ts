import { describe, it, expect } from 'vitest';
import { seededShuffle, shuffleRank } from './shuffle';

describe('shuffle', () => {
  const xs = [1, 2, 3, 4, 5, 6, 7];
  it('is deterministic and a permutation', () => {
    expect(seededShuffle(xs, 'p1')).toEqual(seededShuffle(xs, 'p1'));
    expect(seededShuffle(xs, 'p1').slice().sort()).toEqual(xs);
    expect(xs).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
  it('differs across seeds', () => {
    const outs = new Set(['a', 'b', 'c', 'd', 'e'].map((s) => seededShuffle(xs, s).join()));
    expect(outs.size).toBeGreaterThan(1);
  });
  it('shuffleRank never starts in the correct order', () => {
    const items = [{ id: 'a' }, { id: 'b' }];
    const correct = ['a', 'b'];
    for (let i = 0; i < 50; i++) {
      const s = shuffleRank(items, correct, `seed${i}`);
      expect(s.map((x) => x.id)).not.toEqual(correct);
      expect(s.map((x) => x.id).sort()).toEqual(['a', 'b']);
    }
  });
});
