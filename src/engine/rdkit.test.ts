import { describe, it, expect } from 'vitest';
import { getRDKit } from './rdkit';

describe('getRDKit', () => {
  it('loads and parses mapped SMILES', async () => {
    const rd = await getRDKit();
    const m = rd.get_mol('[CH3:1][Br:2]', JSON.stringify({ removeHs: false }));
    expect(m && m.is_valid()).toBeTruthy();
    m?.delete();
  });
  it('rejects bad SMILES', async () => {
    const rd = await getRDKit();
    const m = rd.get_mol('C1CC');
    expect(m === null || !m.is_valid()).toBe(true);
    m?.delete();
  });
  it('is memoized', async () => {
    expect(await getRDKit()).toBe(await getRDKit());
  });
});
