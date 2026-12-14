/**
 * Clash relief for RDKit 2-D depictions (pure geometry, no RDKit).
 *
 * RDKit packs disconnected fragments (substrate, reagent, H–A, B:) about one bond length apart and can
 * place a substituent label on top of another (CBD: the isopropenyl CH3 on the phenol OH). Two moves:
 *  1. fragments are pushed apart (pure translation) until every inter-fragment pair is >= FRAG_GAP bond lengths;
 *  2. inside a fragment, the smaller side of an acyclic bond u–v is rotated about u (or reflected across
 *     the u–v axis) when that increases the closest non-bonded distance, until it is >= CLASH_GAP.
 * Callers must check that stereo perceived from the new coordinates is unchanged (renderMol does).
 */
export interface P { x: number; y: number }

export const FRAG_GAP = 1.5;
export const CLASH_GAP = 1.0;

function meanBond(pos: P[], bonds: [number, number][]): number {
  if (!bonds.length) return 1.5;
  return bonds.reduce((s, [a, b]) => s + Math.hypot(pos[a].x - pos[b].x, pos[a].y - pos[b].y), 0) / bonds.length;
}

function components(n: number, adj: number[][], skip?: [number, number]): number[] {
  const comp = new Array(n).fill(-1);
  let c = 0;
  for (let s = 0; s < n; s++) {
    if (comp[s] >= 0) continue;
    const stack = [s];
    comp[s] = c;
    while (stack.length) {
      const u = stack.pop()!;
      for (const v of adj[u]) {
        if (skip && ((u === skip[0] && v === skip[1]) || (u === skip[1] && v === skip[0]))) continue;
        if (comp[v] < 0) { comp[v] = c; stack.push(v); }
      }
    }
    c++;
  }
  return comp;
}

/** Smallest distance (in bond lengths) between two atoms that are not directly bonded, within each fragment and across fragments. */
export function closestNonBonded(pos: P[], bonds: [number, number][]): { intra: number; inter: number } {
  const L = meanBond(pos, bonds);
  const n = pos.length;
  const adj: number[][] = Array.from({ length: n }, () => []);
  for (const [a, b] of bonds) { adj[a].push(b); adj[b].push(a); }
  const comp = components(n, adj);
  const bonded = new Set(bonds.flatMap(([a, b]) => [`${a},${b}`, `${b},${a}`]));
  let intra = Infinity;
  let inter = Infinity;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (bonded.has(`${i},${j}`)) continue;
      const d = Math.hypot(pos[i].x - pos[j].x, pos[i].y - pos[j].y) / L;
      if (comp[i] === comp[j]) intra = Math.min(intra, d); else inter = Math.min(inter, d);
    }
  }
  return { intra, inter };
}

/** Push fragments apart by translation only. Returns new positions. */
export function separateFragments(pos0: P[], bonds: [number, number][]): P[] {
  const pos = pos0.map((p) => ({ ...p }));
  const n = pos.length;
  const L = meanBond(pos, bonds);
  const adj: number[][] = Array.from({ length: n }, () => []);
  for (const [a, b] of bonds) { adj[a].push(b); adj[b].push(a); }
  const comp = components(n, adj);
  const nc = Math.max(-1, ...comp) + 1;
  if (nc < 2) return pos;
  const members = Array.from({ length: nc }, (_, c) => comp.map((x, i) => (x === c ? i : -1)).filter((i) => i >= 0));
  // Largest fragment stays put; others move away from it (and from each other).
  const order = members.map((m, c) => c).sort((a, b) => members[b].length - members[a].length);
  const centroid = (c: number) => {
    const m = members[c];
    return { x: m.reduce((s, i) => s + pos[i].x, 0) / m.length, y: m.reduce((s, i) => s + pos[i].y, 0) / m.length };
  };
  for (let pass = 0; pass < 60; pass++) {
    let moved = false;
    for (let oi = 1; oi < order.length; oi++) {
      const c = order[oi];
      for (let oj = 0; oj < oi; oj++) {
        const d0 = order[oj];
        let min = Infinity;
        let pi = -1;
        let pj = -1;
        for (const i of members[c]) for (const j of members[d0]) {
          const d = Math.hypot(pos[i].x - pos[j].x, pos[i].y - pos[j].y);
          if (d < min) { min = d; pi = i; pj = j; }
        }
        if (min >= FRAG_GAP * L - 1e-6) continue;
        const a = centroid(d0);
        const b = centroid(c);
        let vx = b.x - a.x;
        let vy = b.y - a.y;
        let vl = Math.hypot(vx, vy);
        if (vl < 1e-6) { vx = pos[pi].x - pos[pj].x; vy = pos[pi].y - pos[pj].y; vl = Math.hypot(vx, vy); }
        if (vl < 1e-6) { vx = 0; vy = -1; vl = 1; }
        const step = Math.max(0.25 * L, FRAG_GAP * L - min);
        for (const i of members[c]) { pos[i].x += (vx / vl) * step; pos[i].y += (vy / vl) * step; }
        moved = true;
      }
    }
    if (!moved) break;
  }
  return pos;
}

/**
 * Closest non-bonded contact in bond lengths. Contacts between different fragments count as
 * d × CLASH_GAP / FRAG_GAP, so a move that relieves one clash by pushing a substituent into another
 * fragment (a reagent, B:, H–A) is not an improvement.
 */
function contactScore(pos: P[], bonded: Set<string>, comp: number[], L: number): number {
  let min = Infinity;
  for (let i = 0; i < pos.length; i++) {
    for (let j = i + 1; j < pos.length; j++) {
      if (bonded.has(`${i},${j}`)) continue;
      let d = Math.hypot(pos[i].x - pos[j].x, pos[i].y - pos[j].y) / L;
      if (comp[i] !== comp[j]) d *= CLASH_GAP / FRAG_GAP;
      min = Math.min(min, d);
    }
  }
  return min;
}

/** Rotate / reflect substituents about acyclic bonds to relieve close contacts inside a fragment. */
export function relieveClashes(pos0: P[], bonds: [number, number][]): P[] {
  let pos = pos0.map((p) => ({ ...p }));
  const n = pos.length;
  const L = meanBond(pos, bonds);
  const adj: number[][] = Array.from({ length: n }, () => []);
  for (const [a, b] of bonds) { adj[a].push(b); adj[b].push(a); }
  const comp = components(n, adj);
  const bonded = new Set(bonds.flatMap(([a, b]) => [`${a},${b}`, `${b},${a}`]));
  const all = Array.from({ length: n }, (_, i) => i);
  // For every acyclic bond, the smaller side (as seen from the other end).
  const sides: { pivot: number; head: number; atoms: number[] }[] = [];
  for (const [a, b] of bonds) {
    const cut = components(n, adj, [a, b]);
    if (cut[a] === cut[b]) continue; // ring bond
    const sa = all.filter((i) => cut[i] === cut[a]);
    const sb = all.filter((i) => cut[i] === cut[b]);
    if (sb.length <= sa.length) sides.push({ pivot: a, head: b, atoms: sb });
    else sides.push({ pivot: b, head: a, atoms: sa });
  }
  const ANGLES = [15, -15, 30, -30, 45, -45, 60, -60].map((d) => (d * Math.PI) / 180);
  let score = contactScore(pos, bonded, comp, L);
  for (let pass = 0; pass < 6 && score < CLASH_GAP; pass++) {
    let best: { pos: P[]; score: number } | null = null;
    for (const s of sides) {
      const o = pos[s.pivot];
      const cands: P[][] = ANGLES.map((t) => {
        const c = Math.cos(t);
        const si = Math.sin(t);
        const np = pos.slice();
        for (const i of s.atoms) {
          const dx = pos[i].x - o.x;
          const dy = pos[i].y - o.y;
          np[i] = { x: o.x + c * dx - si * dy, y: o.y + si * dx + c * dy };
        }
        return np;
      });
      // reflection across the pivot–head axis
      const h = pos[s.head];
      const ax = h.x - o.x;
      const ay = h.y - o.y;
      const al = Math.hypot(ax, ay) || 1;
      const ux = ax / al;
      const uy = ay / al;
      const refl = pos.slice();
      for (const i of s.atoms) {
        const dx = pos[i].x - o.x;
        const dy = pos[i].y - o.y;
        const dot = dx * ux + dy * uy;
        refl[i] = { x: o.x + 2 * dot * ux - dx, y: o.y + 2 * dot * uy - dy };
      }
      cands.push(refl);
      for (const np of cands) {
        const sc = contactScore(np, bonded, comp, L);
        if (sc > score + 0.02 && (!best || sc > best.score + 1e-9)) best = { pos: np, score: sc };
      }
    }
    if (!best) break;
    pos = best.pos;
    score = best.score;
  }
  return pos;
}
