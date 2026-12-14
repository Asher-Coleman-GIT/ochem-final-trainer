import type { Arrow } from './types';
import { bondKey, type MolGraph } from './molgraph';

/**
 * Apply arrows (order-insensitive) to a graph, returning a new graph. Pure.
 * Source bonds are validated against the input graph. Implicit H counts never change.
 */
export function applyArrows(g: MolGraph, arrows: Arrow[]): MolGraph {
  const atoms = new Map([...g.atoms].map(([k, v]) => [k, { ...v }]));
  const delta = new Map<string, number>();
  const bump = (key: string, d: number) => delta.set(key, (delta.get(key) ?? 0) + d);
  const charge = (id: number, d: number) => {
    const a = atoms.get(id);
    if (!a) throw new Error(`arrow references missing atom ${id}`);
    a.charge += d;
  };
  const needAtom = (id: number) => {
    if (!g.atoms.has(id)) throw new Error(`arrow references missing atom ${id}`);
  };
  const needBond = (a: number, b: number) => {
    if (!(g.bonds.get(bondKey(a, b)) ?? 0)) throw new Error(`arrow source bond ${bondKey(a, b)} does not exist`);
  };

  for (const { from, to } of arrows) {
    if (from.kind === 'lone_pair') {
      const A = from.atom;
      needAtom(A);
      if (to.kind === 'atom') throw new Error('lone pair arrow must end in a bond, not an atom');
      const [x, y] = to.atoms;
      if (A !== x && A !== y) throw new Error(`lone pair on atom ${A} cannot form bond ${bondKey(x, y)}`);
      const B = A === x ? y : x;
      needAtom(B);
      if (to.kind === 'bond') needBond(A, B);
      bump(bondKey(A, B), +1);
      charge(A, +1);
      charge(B, -1);
      continue;
    }
    const [s1, s2] = from.atoms;
    needAtom(s1);
    needAtom(s2);
    needBond(s1, s2);
    if (to.kind === 'atom') {
      const B = to.atom;
      if (B !== s1 && B !== s2) throw new Error(`sink atom ${B} is not in source bond ${bondKey(s1, s2)}`);
      const A = B === s1 ? s2 : s1;
      bump(bondKey(A, B), -1);
      charge(A, +1);
      charge(B, -1);
      continue;
    }
    const [t1, t2] = to.atoms;
    needAtom(t1);
    needAtom(t2);
    const shared = [s1, s2].filter((s) => s === t1 || s === t2);
    if (shared.length !== 1) {
      throw new Error(`bond-to-bond arrow ${bondKey(s1, s2)} -> ${bondKey(t1, t2)} needs exactly one shared pivot atom`);
    }
    const Bp = shared[0];
    const A = Bp === s1 ? s2 : s1;
    const C = Bp === t1 ? t2 : t1;
    if (to.kind === 'bond') needBond(Bp, C);
    bump(bondKey(s1, s2), -1);
    bump(bondKey(Bp, C), +1);
    charge(A, +1);
    charge(C, -1);
  }

  const bonds = new Map(g.bonds);
  for (const [k, d] of delta) {
    const order = (bonds.get(k) ?? 0) + d;
    if (order < 0 || order > 3) throw new Error(`bond ${k} would have invalid order ${order}`);
    if (order === 0) bonds.delete(k);
    else bonds.set(k, order);
  }
  return { atoms, bonds };
}
