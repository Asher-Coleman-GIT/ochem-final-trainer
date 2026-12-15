import { describe, it, expect } from 'vitest';
import { displayOrder } from './option-order';
import { seededShuffle } from '../engine/shuffle';
import { optionLetter } from './answer-summary';

describe('displayOrder', () => {
  it('shows an equilibrium side pick as Left side (A, left card) then Right side (B, right card)', () => {
    // with this seed seededShuffle puts 'right' first
    const opts = [{ id: 'left' }, { id: 'right' }];
    expect(seededShuffle(opts, 'pq1key-p3-q3a').map((o) => o.id)).toEqual(['right', 'left']);
    expect(displayOrder(opts, 'pq1key-p3-q3a').map((o) => o.id)).toEqual(['left', 'right']);
    expect(displayOrder([{ id: 'right' }, { id: 'left' }], 'x').map((o) => o.id)).toEqual(['left', 'right']);
    expect(optionLetter(opts, 'pq1key-p3-q3a', 'left')).toBe('A');
  });
  it('shuffles every other option set as before (an option merely named "right" is not a side)', () => {
    const opts = [{ id: 'right' }, { id: 'wrong' }, { id: 'diol' }, { id: 'cleave' }];
    expect(displayOrder(opts, 's')).toEqual(seededShuffle(opts, 's'));
  });
});

describe('option card sizing', () => {
  it('uses two-per-row cards when an option is a large molecule (THC) and stacks racemic pairs in narrow cards', async () => {
    const { optionGridClass, optionRowMax, optionPlus } = await import('./questions/SmilesView');
    expect(optionGridClass([{ smiles: 'CCCCCc1cc(O)c2c(c1)OC(C)(C)[C@@H]1CCC(C)=C[C@@H]21' }, { smiles: 'CCO' }])).toContain('opt-grid-wide');
    expect(optionGridClass([{ smiles: 'CC[C@@H](Br)[C@@H](C)Br.CC[C@H](Br)[C@H](C)Br' }, {}])).toBe('opt-grid');
    expect(optionRowMax(4)).toBeLessThan(optionRowMax(2));
    const four = [{ id: 'right' }, { id: 'wrong' }, { id: 'diol' }, { id: 'cleave' }];
    expect(optionPlus({ id: 'cleave', text: 'acetaldehyde + propanal' }, four)).toBe(true);
    expect(optionPlus({ id: 'right', text: 'racemic cis-2-ethyl-3-methyloxirane' }, four)).toBe(false);
    expect(optionPlus({ id: 'left', text: 'Left side' }, [{ id: 'left' }, { id: 'right' }])).toBe(true);
  });
});
